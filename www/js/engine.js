/* ==========================================================================
   مِنهاج — المحرّك
   ثلاث خوارزميات: التكرار المتباعد، درجة العادة، الجدولة التلقائية.
   ========================================================================== */

import { DB, dayKey, addDays, daysBetween, keyToDate, toMin, toHHMM, uid } from './store.js';

/* ==========================================================================
   ١ · التكرار المتباعد — FSRS
   يبني نموذجاً لذاكرتك من ثلاثة عناصر:
     S (الثبات)   — كم يوم تصمد المعلومة قبل ما تنساها
     D (الصعوبة)  — كم هي عسيرة عليك أنت تحديداً
     R (الاسترجاع) — احتمال تذكّرك لها الآن
   ========================================================================== */

// الأوزان الافتراضية لـ FSRS-5، مُدرّبة على أكثر من ٧٠٠ مليون مراجعة
const W = [
  0.40255, 1.18385, 3.173, 15.69105, 7.1949, 0.5345, 1.4604, 0.0046,
  1.54575, 0.1192, 1.01925, 1.9395, 0.11, 0.29605, 2.2698, 0.2315,
  2.9898, 0.51655, 0.6621,
];

const DECAY = -0.5;
const FACTOR = 19 / 81;

const clampD = d => Math.min(10, Math.max(1, d));
const clampS = s => Math.min(36500, Math.max(0.01, s));

/** احتمال التذكّر بعد t يوم من آخر مراجعة */
export function retrievability(S, t) {
  if (!S || S <= 0) return 0;
  return Math.pow(1 + FACTOR * Math.max(0, t) / S, DECAY);
}

/** الفترة التي يهبط عندها الاسترجاع إلى نسبة التثبيت المستهدفة */
function interval(S, retention) {
  const days = (S / FACTOR) * (Math.pow(retention, 1 / DECAY) - 1);
  return Math.min(36500, Math.max(1, Math.round(days)));
}

const initS = g => clampS(W[g - 1]);
const initD = g => clampD(W[4] - Math.exp(W[5] * (g - 1)) + 1);

/** الثبات الجديد بعد إجابة صحيحة */
function stabilityOnSuccess(S, D, R, g) {
  const hard = g === 2 ? W[15] : 1;
  const easy = g === 4 ? W[16] : 1;
  const gain = Math.exp(W[8]) * (11 - D) * Math.pow(S, -W[9])
             * (Math.exp(W[10] * (1 - R)) - 1) * hard * easy;
  return clampS(S * (1 + gain));
}

/** الثبات الجديد بعد نسيان — ينهار لكنه لا يعود للصفر */
function stabilityOnLapse(S, D, R) {
  const s = W[11] * Math.pow(D, -W[12]) * (Math.pow(S + 1, W[13]) - 1) * Math.exp(W[14] * (1 - R));
  return clampS(Math.min(s, S));
}

/**
 * يراجع بطاقة ويحدّث موعدها القادم.
 * @param {object} card البطاقة (تُعدّل مباشرة)
 * @param {1|2|3|4} grade  ١ نسيت · ٢ صعبة · ٣ جيدة · ٤ سهلة
 */
export function review(card, grade) {
  const t = dayKey();
  const isNew = !card.reps || !card.last;

  if (isNew) {
    card.S = initS(grade);
    card.D = initD(grade);
    card.reps = 1;
    card.lapses = grade === 1 ? 1 : 0;
  } else {
    const elapsed = Math.max(0, daysBetween(card.last, t));
    const R = retrievability(card.S, elapsed);

    // تحديث الصعوبة مع ارتداد نحو المتوسط حتى لا تتطرّف مع الوقت
    let D = card.D - W[6] * (grade - 3);
    D = card.D + (D - card.D) * (10 - card.D) / 9;
    card.D = clampD(W[7] * initD(4) + (1 - W[7]) * D);

    card.S = grade === 1
      ? stabilityOnLapse(card.S, card.D, R)
      : stabilityOnSuccess(card.S, card.D, R, grade);

    card.reps++;
    if (grade === 1) card.lapses++;
  }

  card.last = t;
  // النسيان يعيدها لنفس اليوم بدل تأجيلها
  card.due = grade === 1 ? t : addDays(t, interval(card.S, DB.settings.retention));
  return card;
}

/** البطاقات المستحقة اليوم أو ما قبله */
export function dueCards(subjectId = null) {
  const t = dayKey();
  return DB.cards.filter(c =>
    (!subjectId || c.subjectId === subjectId) && (!c.due || c.due <= t)
  );
}

/** متوسط احتمال التذكّر عبر مجموعة بطاقات — مؤشر «التثبيت» */
export function retentionOf(cards) {
  const seen = cards.filter(c => c.last && c.S);
  if (!seen.length) return 0;
  const t = dayKey();
  const sum = seen.reduce((a, c) => a + retrievability(c.S, daysBetween(c.last, t)), 0);
  return sum / seen.length;
}

/* ==========================================================================
   ٢ · درجة العادة
   بديل السلسلة الهشّة: متوسط متحرك أسّي. يوم فائت ينزل الدرجة قليلاً
   بدل ما يصفّرها، والالتزام يرفعها بالتدريج.
   ========================================================================== */

/** درجة من ٠ إلى ١ محسوبة على آخر ٩٠ يوماً */
export function habitScore(habit) {
  const freq = (habit.days?.length || 7) / 7;
  // نصف العمر ~١٣ يوماً معدّلاً بتكرار العادة
  const mult = Math.pow(0.5, Math.sqrt(freq) / 13);

  let score = 0;
  const t = dayKey();
  for (let i = 89; i >= 0; i--) {
    const k = addDays(t, -i);
    if (!habit.days.includes(keyToDate(k).getDay())) continue;
    score = score * mult + (habit.log[k] ? (1 - mult) : 0);
  }
  return Math.min(1, score);
}

/** أطول سلسلة متصلة حتى اليوم — للعرض فقط، ليست أساس التقييم */
export function habitStreak(habit) {
  let n = 0;
  const t = dayKey();
  for (let i = 0; i < 365; i++) {
    const k = addDays(t, -i);
    if (!habit.days.includes(keyToDate(k).getDay())) continue;
    if (habit.log[k]) n++;
    else if (i > 0) break;          // اليوم الحالي لا يكسر السلسلة قبل انتهائه
  }
  return n;
}

export function habitsToday() {
  const wd = new Date().getDay();
  return DB.habits.filter(h => h.days.includes(wd));
}

export function toggleHabit(habit, k = dayKey()) {
  if (habit.log[k]) delete habit.log[k];
  else habit.log[k] = 1;
}

/* ==========================================================================
   ٣ · الجدولة التلقائية
   تبني يومك من المواعيد الثابتة والعادات والمراجعة والمهام، وتوزّع
   المهام الصعبة على ساعات ذروتك والخفيفة على ما دونها.
   ========================================================================== */

/** ترتيب المهام: الموعد النهائي أولاً، ثم الأولوية، ثم الأقصر */
function taskWeight(task) {
  const t = dayKey();
  let w = task.prio * 100;
  if (task.deadline) {
    const left = daysBetween(t, task.deadline);
    w += left <= 0 ? 1000 : left === 1 ? 500 : left <= 3 ? 250 : 80;
  }
  w -= task.mins / 60;              // عند التساوي، الأقصر أولاً
  return w;
}

/** هل الفترة [a, a+len) تتقاطع مع أي بند محجوز؟ */
function overlaps(blocks, a, len) {
  return blocks.some(b => a < b.start + b.mins && b.start < a + len);
}

/** أول فراغ يتّسع لـ len دقيقة ابتداءً من `from` */
function findGap(blocks, from, until, len) {
  const sorted = [...blocks].sort((x, y) => x.start - y.start);
  let cur = from;
  for (const b of sorted) {
    if (b.start + b.mins <= cur) continue;
    if (b.start - cur >= len) return cur;
    cur = Math.max(cur, b.start + b.mins);
  }
  return cur + len <= until ? cur : null;
}

/**
 * يبني جدول اليوم كاملاً.
 * @returns {{date:string, slots:Array}}
 */
export function buildPlan(date = dayKey()) {
  const s = DB.settings;
  const dayStart = toMin(s.dayStart);
  const dayEnd = toMin(s.dayEnd);
  const peakA = toMin(s.peakStart);
  const peakB = toMin(s.peakEnd);
  const wd = keyToDate(date).getDay();

  const slots = [];

  // (أ) المواعيد الثابتة — غير قابلة للإزاحة
  DB.fixed.filter(f => f.days.includes(wd)).forEach(f => {
    slots.push({ id: uid(), kind: 'fixed', refId: f.id, title: f.title,
                 start: toMin(f.start), mins: f.mins });
  });

  // (ب) العادات في أوقاتها المحدّدة
  DB.habits.filter(h => h.days.includes(wd) && h.time).forEach(h => {
    const start = toMin(h.time);
    if (overlaps(slots, start, 20)) return;   // لا نزاحم موعداً ثابتاً
    slots.push({ id: uid(), kind: 'habit', refId: h.id, title: h.title, start, mins: 20 });
  });

  // (ج) المراجعة المتباعدة — تُحجز مبكراً لأنها تفقد قيمتها بالتأجيل
  const due = dueCards().length;
  if (due) {
    const mins = Math.min(60, Math.max(10, Math.round(due * 0.75)));
    const at = findGap(slots, Math.max(dayStart, peakA), dayEnd, mins);
    if (at !== null) {
      slots.push({ id: uid(), kind: 'learn', refId: null,
                   title: `مراجعة متباعدة — ${due} بطاقة`, start: at, mins });
    }
  }

  // (د) المهام — الصعبة تُجرَّب في الذروة أولاً
  const pending = DB.tasks.filter(t => !t.done)
                          .sort((a, b) => taskWeight(b) - taskWeight(a));

  let sinceBreak = 0;
  for (const task of pending) {
    let at = null;

    if (task.energy === 'hi') {
      at = findGap(slots, Math.max(dayStart, peakA), Math.min(dayEnd, peakB), task.mins);
    }
    if (at === null) at = findGap(slots, dayStart, dayEnd, task.mins);
    if (at === null) continue;      // ما بقي فراغ يسعها اليوم

    slots.push({ id: uid(), kind: 'task', refId: task.id, title: task.title,
                 start: at, mins: task.mins });

    // استراحة بعد تراكم عمل متواصل
    sinceBreak += task.mins;
    if (sinceBreak >= s.breakEvery) {
      const bAt = findGap(slots, at + task.mins, dayEnd, s.breakLen);
      if (bAt !== null) {
        slots.push({ id: uid(), kind: 'break', refId: null,
                     title: 'استراحة', start: bAt, mins: s.breakLen });
      }
      sinceBreak = 0;
    }
  }

  slots.sort((a, b) => a.start - b.start);
  return { date, slots };
}

/** الجدول المحفوظ لليوم، ويُبنى تلقائياً إن لم يوجد */
export function planFor(date = dayKey(), rebuild = false) {
  if (rebuild || !DB.plan || DB.plan.date !== date) {
    DB.plan = buildPlan(date);
  }
  return DB.plan;
}

/** هل اكتمل هذا البند؟ يُقرأ من مصدره الأصلي لا من نسخة في الجدول */
export function slotDone(slot, date = dayKey()) {
  if (slot.kind === 'task') return !!DB.tasks.find(t => t.id === slot.refId)?.done;
  if (slot.kind === 'habit') return !!DB.habits.find(h => h.id === slot.refId)?.log[date];
  if (slot.kind === 'learn') return dueCards().length === 0;
  return !!slot.done;
}

/** البند الجاري الآن، والقادم بعده */
export function nowNext(plan, mins = new Date().getHours() * 60 + new Date().getMinutes()) {
  const live = plan.slots.filter(s => s.kind !== 'break');
  const current = live.find(s => mins >= s.start && mins < s.start + s.mins && !slotDone(s));
  const next = live.find(s => s.start > mins && !slotDone(s));
  return { current, next };
}

/* ==========================================================================
   ٤ · الإحصاءات
   ========================================================================== */

export function stats(days = 7) {
  const t = dayKey();
  const out = [];
  for (let i = days - 1; i >= 0; i--) {
    const k = addDays(t, -i);
    const d = DB.days[k] || { focusMins: 0, tasksDone: 0, cardsDone: 0, planned: 0 };
    out.push({ key: k, wd: keyToDate(k).getDay(), ...d });
  }
  return out;
}

/** نسبة استغلال الوقت اليوم: المنجز فعلياً ÷ المخطّط */
export function utilization(date = dayKey()) {
  const plan = DB.plan?.date === date ? DB.plan : buildPlan(date);
  const live = plan.slots.filter(s => s.kind !== 'break');
  if (!live.length) return { pct: 0, doneMins: 0, planMins: 0 };

  const planMins = live.reduce((a, s) => a + s.mins, 0);
  const doneMins = live.filter(s => slotDone(s, date)).reduce((a, s) => a + s.mins, 0);
  return { pct: planMins ? doneMins / planMins : 0, doneMins, planMins };
}
