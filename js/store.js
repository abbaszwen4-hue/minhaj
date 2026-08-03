/* ==========================================================================
   مِنهاج — طبقة البيانات
   كل شي يُحفظ محلياً في المتصفح. لا سيرفر، لا حساب، لا إنترنت.
   ========================================================================== */

const KEY = 'minhaj.v1';

/* ---------- أدوات التاريخ ---------- */

export const DAY_NAMES = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
export const DAY_SHORT = ['ح', 'ن', 'ث', 'ر', 'خ', 'ج', 'س'];
export const MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو',
                       'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];

/** مفتاح اليوم بصيغة YYYY-MM-DD بالتوقيت المحلي (لا UTC — يسبب انزياح يوم) */
export function dayKey(d = new Date()) {
  const p = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function keyToDate(k) {
  const [y, m, d] = k.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function addDays(k, n) {
  const d = keyToDate(k);
  d.setDate(d.getDate() + n);
  return dayKey(d);
}

/** فرق الأيام بين مفتاحين (b - a) */
export function daysBetween(a, b) {
  return Math.round((keyToDate(b) - keyToDate(a)) / 86400000);
}

/** "08:30" → 510 دقيقة من منتصف الليل */
export function toMin(hhmm) {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

/** 510 → "08:30" */
export function toHHMM(mins) {
  const m = ((Math.round(mins) % 1440) + 1440) % 1440;
  const p = n => String(n).padStart(2, '0');
  return `${p(Math.floor(m / 60))}:${p(m % 60)}`;
}

/** صياغة مدة بالعربي: 95 → "ساعة و35 د" */
export function fmtDur(mins) {
  const h = Math.floor(mins / 60), m = Math.round(mins % 60);
  if (!h) return `${num(m)} د`;
  const hp = h === 1 ? 'ساعة' : h === 2 ? 'ساعتين' : h <= 10 ? `${num(h)} ساعات` : `${num(h)} ساعة`;
  return m ? `${hp} و${num(m)} د` : hp;
}

/* ---------- الأرقام العربية ---------- */

const AR_DIGITS = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];

/** يحوّل الأرقام لعربية-هندية حسب الإعداد */
export function num(v) {
  const s = String(v);
  if (!DB.settings.arabicDigits) return s;
  return s.replace(/[0-9]/g, d => AR_DIGITS[+d]);
}

/* ---------- المعرّفات ---------- */

let seq = 0;
export const uid = () => `${Date.now().toString(36)}${(seq++).toString(36)}${Math.random().toString(36).slice(2, 6)}`;

/* ---------- الحالة الافتراضية ---------- */

function defaults() {
  return {
    v: 1,
    settings: {
      name: '',
      dayStart: '06:30',
      dayEnd: '23:00',
      peakStart: '08:00',
      peakEnd: '12:00',
      focusLen: 50,        // طول جلسة التركيز بالدقائق
      breakLen: 10,        // طول الاستراحة
      breakEvery: 100,     // استراحة بعد كل كم دقيقة عمل
      notify: false,
      notifyLead: 5,       // ينبّهك قبل الموعد بكم دقيقة
      theme: 'dark',
      arabicDigits: true,
      retention: 0.9,      // نسبة التثبيت المستهدفة في التعلّم
      onboarded: false,
    },
    tasks: [],     // {id,title,mins,prio,energy,deadline,done,doneAt,createdAt,sched}
    fixed: [],     // {id,title,days[],start,mins}
    habits: [],    // {id,title,note,days[],time,log{}}
    subjects: [],  // {id,title}
    cards: [],     // {id,subjectId,front,back,due,S,D,reps,lapses,last}
    days: {},      // {"YYYY-MM-DD": {focusMins,tasksDone,cardsDone,planned}}
    plan: null,    // {date, slots[]}
  };
}

/* ---------- التحميل والحفظ ---------- */

export let DB = defaults();

/** يدمج الافتراضيات مع المحفوظ — يمنع الانهيار عند إضافة حقول جديدة لاحقاً */
function merge(saved) {
  const base = defaults();
  if (!saved || typeof saved !== 'object') return base;
  return {
    ...base,
    ...saved,
    settings: { ...base.settings, ...(saved.settings || {}) },
    days: saved.days || {},
  };
}

export function load() {
  try {
    const raw = localStorage.getItem(KEY);
    DB = merge(raw ? JSON.parse(raw) : null);
  } catch (e) {
    console.warn('تعذّرت قراءة البيانات المحفوظة، بدأنا من جديد.', e);
    DB = defaults();
  }
  return DB;
}

let saveTimer = null;
export function save() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(DB));
    } catch (e) {
      console.error('فشل الحفظ — قد تكون مساحة التخزين ممتلئة.', e);
    }
  }, 120);
}

/** حفظ فوري — للحظات الحرجة مثل الإغلاق */
export function saveNow() {
  clearTimeout(saveTimer);
  try { localStorage.setItem(KEY, JSON.stringify(DB)); } catch (e) { /* تجاهل */ }
}

export function reset() {
  DB = defaults();
  saveNow();
}

/* ---------- سجل اليوم ---------- */

export function today(k = dayKey()) {
  if (!DB.days[k]) DB.days[k] = { focusMins: 0, tasksDone: 0, cardsDone: 0, planned: 0 };
  return DB.days[k];
}

/* ---------- التصدير والاستيراد ---------- */

export function exportJSON() {
  return JSON.stringify(DB, null, 2);
}

export function importJSON(text) {
  const parsed = JSON.parse(text);
  if (!parsed || typeof parsed !== 'object') throw new Error('الملف ليس نسخة صالحة');
  DB = merge(parsed);
  saveNow();
}

/* ---------- بيانات البداية ---------- */

/** جدول أوّلي يوضّح إمكانيات التطبيق — يُحذف بالكامل من الإعدادات */
export function seed() {
  const t = dayKey();

  DB.subjects = [
    { id: uid(), title: 'شبكات الحاسب' },
    { id: uid(), title: 'الإنجليزية — مفردات' },
  ];

  const [net, eng] = DB.subjects;
  const mk = (subjectId, front, back, dueOffset, S, D) => ({
    id: uid(), subjectId, front, back,
    due: addDays(t, dueOffset), S, D, reps: 3, lapses: 0, last: addDays(t, -2),
  });

  DB.cards = [
    mk(net.id, 'وش وظيفة بروتوكول DNS؟', 'يحوّل أسماء النطاقات (example.com) إلى عناوين IP رقمية.', 0, 4.2, 5.1),
    mk(net.id, 'الفرق بين TCP و UDP؟', 'TCP يضمن الوصول والترتيب لكنه أبطأ. UDP أسرع بلا ضمان — مناسب للبث والألعاب.', 0, 3.1, 6.4),
    mk(net.id, 'وش يعني عنوان IP خاص (Private)؟', 'عنوان يُستخدم داخل الشبكة المحلية فقط ولا يُوجّه عبر الإنترنت، مثل 192.168.x.x', 0, 5.8, 4.2),
    mk(net.id, 'وش هي الطبقات السبع في نموذج OSI؟', 'فيزيائية، ربط البيانات، الشبكة، النقل، الجلسة، التقديم، التطبيق.', 1, 8.4, 6.9),
    mk(eng.id, 'Diligent', 'مُجتهد، مثابر — يعمل بعناية وإصرار.', 0, 2.9, 5.5),
    mk(eng.id, 'Resilient', 'مَرِن، صامد — يتعافى بسرعة من الصعوبات.', 0, 3.6, 4.8),
    mk(eng.id, 'Consistency', 'الاتساق، الاستمرارية — الثبات على الأداء نفسه.', 2, 9.1, 3.9),
  ];

  DB.habits = [
    { id: uid(), title: 'قراءة ٢٠ صفحة', note: 'بعد العشاء', days: [0,1,2,3,4,5,6], time: '21:00', log: {} },
    { id: uid(), title: 'رياضة ٣٠ دقيقة', note: '', days: [0,1,2,3,4], time: '07:00', log: {} },
    { id: uid(), title: 'مراجعة الأذكار', note: 'صباحاً ومساءً', days: [0,1,2,3,4,5,6], time: '06:45', log: {} },
  ];

  // سجل سابق يعطي درجات عادات واقعية من أول فتح
  const pattern = [1,1,1,0,1,1,1, 1,0,1,1,1,0,1, 1,1,1,1,0,1,1];
  DB.habits.forEach((h, hi) => {
    for (let i = 1; i <= 21; i++) {
      const k = addDays(t, -i);
      const wd = keyToDate(k).getDay();
      if (!h.days.includes(wd)) continue;
      if (pattern[(i + hi * 3) % pattern.length]) h.log[k] = 1;
    }
  });

  DB.tasks = [
    { id: uid(), title: 'عمل عميق: مشروع التخرج', mins: 90, prio: 3, energy: 'hi',
      deadline: addDays(t, 3), done: false, createdAt: Date.now(), sched: null },
    { id: uid(), title: 'حل تمارين الفصل الرابع', mins: 45, prio: 2, energy: 'hi',
      deadline: addDays(t, 1), done: false, createdAt: Date.now(), sched: null },
    { id: uid(), title: 'ترتيب الملفات والملاحظات', mins: 25, prio: 1, energy: 'lo',
      deadline: null, done: false, createdAt: Date.now(), sched: null },
    { id: uid(), title: 'الرد على الإيميلات', mins: 20, prio: 2, energy: 'lo',
      deadline: null, done: false, createdAt: Date.now(), sched: null },
  ];

  DB.fixed = [
    { id: uid(), title: 'محاضرة الشبكات', days: [0, 2, 4], start: '11:00', mins: 60 },
  ];

  // أسبوع سابق من الإحصاءات
  [52, 74, 41, 88, 66, 95, 28].forEach((pct, i) => {
    const k = addDays(t, -(7 - i));
    DB.days[k] = {
      focusMins: Math.round(pct * 4.2),
      tasksDone: Math.round(pct / 14),
      cardsDone: Math.round(pct / 3.6),
      planned: 480,
    };
  });

  save();
}
