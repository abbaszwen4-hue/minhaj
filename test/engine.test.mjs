/* اختبار محرّك مِنهاج — يشغّل الخوارزميات فعلياً ويتحقّق من نتائجها */

// بديل localStorage في بيئة Node
const mem = new Map();
globalThis.localStorage = {
  getItem: k => mem.get(k) ?? null,
  setItem: (k, v) => mem.set(k, v),
  removeItem: k => mem.delete(k),
};

const S = new URL('../www/js/', import.meta.url).href;
const store = await import(S + 'store.js');
const eng = await import(S + 'engine.js');

let pass = 0, fail = 0;
const ok = (name, cond, extra = '') => {
  if (cond) { pass++; console.log(`  ✓ ${name}`); }
  else { fail++; console.log(`  ✗ ${name}  ${extra}`); }
};

// ملاحظة: لا نفكّك DB — reset() يعيد إسنادها، والتفكيك يلتقط مرجعاً قديماً.
// نصل إليها دائماً عبر store.DB.
const { dayKey, addDays, daysBetween, toMin, toHHMM, fmtDur, uid } = store;

console.log('\n— أدوات التاريخ والوقت —');
ok('dayKey يعطي YYYY-MM-DD', /^\d{4}-\d{2}-\d{2}$/.test(dayKey()));
ok('addDays +7 ثم -7 يرجع للأصل', addDays(addDays('2026-08-01', 7), -7) === '2026-08-01');
ok('يعبر حدود الشهر', addDays('2026-08-31', 1) === '2026-09-01', addDays('2026-08-31', 1));
ok('يعبر حدود السنة', addDays('2026-12-31', 1) === '2027-01-01', addDays('2026-12-31', 1));
ok('daysBetween صحيح', daysBetween('2026-08-01', '2026-08-15') === 14);
ok('toMin/toHHMM متعاكسان', toHHMM(toMin('08:30')) === '08:30');
ok('toMin("00:00") = 0', toMin('00:00') === 0);

store.DB.settings.arabicDigits = false;
ok('fmtDur(95) = ساعة و35 د', fmtDur(95) === 'ساعة و35 د', fmtDur(95));
ok('fmtDur(120) = ساعتين', fmtDur(120) === 'ساعتين', fmtDur(120));
ok('fmtDur(45) = 45 د', fmtDur(45) === '45 د', fmtDur(45));

console.log('\n— التكرار المتباعد FSRS —');
const mkCard = () => ({ id: uid(), subjectId: 'x', front: 'س', back: 'ج',
                        due: dayKey(), S: 0, D: 0, reps: 0, lapses: 0, last: null });

// بطاقة جديدة بكل تقدير
const firsts = [1, 2, 3, 4].map(g => { const c = mkCard(); eng.review(c, g); return c; });
ok('الثبات يزيد مع التقدير', firsts.every((c, i) => i === 0 || c.S > firsts[i - 1].S),
   firsts.map(c => c.S.toFixed(2)).join(' < '));
ok('الصعوبة تنقص مع التقدير', firsts.every((c, i) => i === 0 || c.D < firsts[i - 1].D),
   firsts.map(c => c.D.toFixed(2)).join(' > '));
ok('الصعوبة داخل [1,10]', firsts.every(c => c.D >= 1 && c.D <= 10));
ok('"نسيت" يعيدها لليوم نفسه', firsts[0].due === dayKey(), firsts[0].due);
ok('"سهلة" تؤجّلها أكثر من "جيدة"',
   daysBetween(dayKey(), firsts[3].due) > daysBetween(dayKey(), firsts[2].due),
   `سهلة=${daysBetween(dayKey(), firsts[3].due)}ي جيدة=${daysBetween(dayKey(), firsts[2].due)}ي`);

// مراجعات متتالية ناجحة توسّع الفترة
const c = mkCard();
const spans = [];
for (let i = 0; i < 6; i++) {
  eng.review(c, 3);
  spans.push(daysBetween(c.last, c.due));
  c.last = c.due;                       // نتظاهر أننا راجعنا في موعدها
}
ok('الفترات تتوسّع مع التكرار', spans.every((v, i) => i === 0 || v >= spans[i - 1]),
   spans.join(' → '));
ok('الثبات يبقى موجباً ومحدوداً', c.S > 0 && c.S < 36500, `S=${c.S.toFixed(1)}`);

// النسيان ينهار بالثبات لكن لا يصفّره
const c2 = mkCard();
for (let i = 0; i < 5; i++) { eng.review(c2, 4); c2.last = c2.due; }
const before = c2.S;
eng.review(c2, 1);
ok('النسيان يخفض الثبات', c2.S < before, `${before.toFixed(1)} → ${c2.S.toFixed(1)}`);
ok('النسيان لا يصفّر الثبات', c2.S > 0);
ok('عدّاد الانتكاسات يزيد', c2.lapses === 1);

// الاسترجاع يتناقص مع الزمن
const r0 = eng.retrievability(10, 0), r5 = eng.retrievability(10, 5), r50 = eng.retrievability(10, 50);
ok('الاسترجاع يبدأ عند 1', Math.abs(r0 - 1) < 1e-9, r0.toFixed(4));
ok('الاسترجاع يتناقص', r0 > r5 && r5 > r50, `${r0.toFixed(2)} > ${r5.toFixed(2)} > ${r50.toFixed(2)}`);
ok('الاسترجاع يبقى في [0,1]', [r0, r5, r50].every(v => v >= 0 && v <= 1));

console.log('\n— درجة العادة —');
const t = dayKey();
const mkHabit = (fill) => {
  const hb = { id: uid(), title: 'ع', days: [0,1,2,3,4,5,6], time: '', note: '', log: {} };
  for (let i = 0; i < 90; i++) if (fill(i)) hb.log[addDays(t, -i)] = 1;
  return hb;
};
const perfect = eng.habitScore(mkHabit(() => true));
const never = eng.habitScore(mkHabit(() => false));
const half = eng.habitScore(mkHabit(i => i % 2 === 0));
ok('الالتزام الكامل ≈ 1', perfect > 0.97, perfect.toFixed(3));
ok('الترك الكامل = 0', never === 0);
ok('النصف بين الطرفين', half > 0.3 && half < 0.7, half.toFixed(3));

// الادعاء الجوهري: يوم واحد فائت ينزل الدرجة قليلاً فقط
const missOne = eng.habitScore(mkHabit(i => i !== 0));
const drop = perfect - missOne;
ok('يوم فائت واحد ينزلها < 8 نقاط', drop < 0.08, `نزلت ${(drop * 100).toFixed(1)} نقطة`);
ok('السلسلة تنكسر بينما الدرجة تصمد',
   eng.habitStreak(mkHabit(i => i !== 1)) === 1 && missOne > 0.9,
   `درجة=${(missOne * 100).toFixed(0)}٪`);

console.log('\n— الجدولة التلقائية —');
store.reset();
Object.assign(store.DB.settings, {
  dayStart: '07:00', dayEnd: '22:00',
  peakStart: '08:00', peakEnd: '12:00',
  breakEvery: 100, breakLen: 10,
});

const wd = new Date().getDay();
store.DB.fixed = [{ id: uid(), title: 'محاضرة', days: [wd], start: '11:00', mins: 60 }];
store.DB.habits = [{ id: uid(), title: 'رياضة', days: [wd], time: '07:00', note: '', log: {} }];
store.DB.tasks = [
  { id: uid(), title: 'صعبة أ', mins: 90, prio: 3, energy: 'hi', deadline: null, done: false, createdAt: 1, sched: null },
  { id: uid(), title: 'صعبة ب', mins: 60, prio: 2, energy: 'hi', deadline: null, done: false, createdAt: 2, sched: null },
  { id: uid(), title: 'خفيفة',  mins: 30, prio: 1, energy: 'lo', deadline: null, done: false, createdAt: 3, sched: null },
];

const plan = eng.buildPlan(t);
ok('بنى جدولاً غير فارغ', plan.slots.length > 0, `${plan.slots.length} بند`);

// لا تداخل بين أي بندين
let clash = null;
const sorted = [...plan.slots].sort((a, b) => a.start - b.start);
for (let i = 1; i < sorted.length; i++) {
  if (sorted[i].start < sorted[i - 1].start + sorted[i - 1].mins) {
    clash = `${sorted[i - 1].title}(${toHHMM(sorted[i - 1].start)}+${sorted[i - 1].mins}) ↔ ${sorted[i].title}(${toHHMM(sorted[i].start)})`;
    break;
  }
}
ok('لا تداخل بين البنود', !clash, clash || '');

const fixedSlot = plan.slots.find(s => s.kind === 'fixed');
ok('الموعد الثابت في وقته', fixedSlot && fixedSlot.start === toMin('11:00'),
   fixedSlot ? toHHMM(fixedSlot.start) : 'مفقود');

ok('كل البنود داخل حدود اليوم',
   plan.slots.every(s => s.start >= toMin('07:00') && s.start + s.mins <= toMin('22:00')));

const hi = plan.slots.filter(s => s.kind === 'task' && s.title.startsWith('صعبة'));
ok('المهام الصعبة في نافذة الذروة',
   hi.length > 0 && hi.some(s => s.start >= toMin('08:00') && s.start < toMin('12:00')),
   hi.map(s => `${s.title}@${toHHMM(s.start)}`).join(' '));

ok('العادة ذات الوقت ظهرت', plan.slots.some(s => s.kind === 'habit'));
ok('البنود مرتّبة زمنياً',
   plan.slots.every((s, i) => i === 0 || s.start >= plan.slots[i - 1].start));

// جدول مزدحم لا ينهار
store.DB.tasks = Array.from({ length: 40 }, (_, i) => ({
  id: uid(), title: `مهمة ${i}`, mins: 60, prio: 2, energy: 'any',
  deadline: null, done: false, createdAt: i, sched: null,
}));
const big = eng.buildPlan(t);
ok('يتعامل مع الزحام بلا تجاوز',
   big.slots.every(s => s.start + s.mins <= toMin('22:00')),
   `جدول ${big.slots.length} بند`);

console.log('\n— الحفظ والاسترجاع —');
store.reset();
store.seed();
const n1 = { tasks: store.DB.tasks.length, habits: store.DB.habits.length,
             cards: store.DB.cards.length };
const dump = store.exportJSON();
store.reset();
ok('المسح يفرّغ البيانات', store.DB.tasks.length === 0);
store.importJSON(dump);
ok('الاستيراد يرجّع كل شي',
   store.DB.tasks.length === n1.tasks && store.DB.habits.length === n1.habits
   && store.DB.cards.length === n1.cards,
   JSON.stringify({ ...n1, بعد: store.DB.tasks.length }));
ok('يرفض ملفاً تالفاً', (() => {
  try { store.importJSON('{{{'); return false; } catch { return true; }
})());

// البيانات التجريبية تعطي درجات واقعية
const scores = store.DB.habits.map(hb => eng.habitScore(hb));
ok('البيانات التجريبية تعطي درجات واقعية',
   scores.every(s => s > 0.2 && s < 1), scores.map(s => (s * 100).toFixed(0) + '٪').join(' '));
ok('البيانات التجريبية فيها بطاقات مستحقة', eng.dueCards().length > 0,
   `${eng.dueCards().length} بطاقة`);

console.log(`\n${'─'.repeat(46)}`);
console.log(`  نجح ${pass} · فشل ${fail}`);
process.exit(fail ? 1 : 0);
