/* ==========================================================================
   مِنهاج — الواجهات
   كل شاشة دالة تُرجع HTML، ثم تُربط أحداثها بعد الإدراج.
   ========================================================================== */

import {
  DB, save, dayKey, addDays, keyToDate, daysBetween, toMin, toHHMM,
  fmtDur, num, uid, today, exportJSON, importJSON, reset, seed,
  DAY_NAMES, DAY_SHORT, MONTHS,
} from './store.js';

import {
  review, dueCards, retentionOf, retrievability,
  habitScore, habitStreak, habitsToday, toggleHabit,
  planFor, buildPlan, slotDone, nowNext, stats, utilization,
} from './engine.js';

/* ---------- أدوات ---------- */

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

/** تهريب النص قبل إدراجه في HTML */
export const h = s => String(s ?? '').replace(/[&<>"']/g,
  c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const CHECK = '<svg viewBox="0 0 24 24"><path d="m4 12 6 6L20 6"/></svg>';

export function toast(msg, kind = '') {
  const host = $('#toast-host');
  const el = document.createElement('div');
  el.className = `toast ${kind}`;
  el.textContent = msg;
  host.appendChild(el);
  setTimeout(() => {
    el.classList.add('out');
    setTimeout(() => el.remove(), 260);
  }, 2300);
}

export function buzz(ms = 12) {
  try { navigator.vibrate?.(ms); } catch { /* غير مدعوم */ }
}

/* ---------- الأوراق المنبثقة ---------- */

let sheetOnClose = null;

export function openSheet(html, onMount) {
  const host = $('#sheet-host');
  const body = $('#sheet-body');
  body.innerHTML = html;
  host.hidden = false;
  $('#sheet').classList.remove('closing');
  onMount?.(body);
  return body;
}

export function closeSheet() {
  const host = $('#sheet-host');
  if (host.hidden) return;
  const sheet = $('#sheet');
  sheet.classList.add('closing');
  setTimeout(() => {
    host.hidden = true;
    $('#sheet-body').innerHTML = '';
    sheetOnClose?.();
    sheetOnClose = null;
  }, 230);
}

export function onSheetClose(fn) { sheetOnClose = fn; }

/* ---------- عناصر مشتركة ---------- */

function ring(pct, label, color = 'var(--accent)') {
  const R = 42, C = 2 * Math.PI * R;
  const off = C * (1 - Math.max(0, Math.min(1, pct)));
  return `
    <div class="ring">
      <svg viewBox="0 0 100 100">
        <circle class="bg" cx="50" cy="50" r="${R}"></circle>
        <circle class="fg" cx="50" cy="50" r="${R}" stroke="${color}"
                stroke-dasharray="${C.toFixed(1)}" stroke-dashoffset="${off.toFixed(1)}"></circle>
      </svg>
      <div class="ring-mid">
        <div class="ring-val">${num(Math.round(pct * 100))}٪</div>
        <div class="ring-lbl">${h(label)}</div>
      </div>
    </div>`;
}

function empty(icon, title, sub) {
  return `<div class="empty">${icon}
    <div class="empty-title">${h(title)}</div>
    <div class="empty-sub">${sub}</div></div>`;
}

const ICON_EMPTY = '<svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="17" rx="3"/><path d="M8 2v4M16 2v4M3 10h18"/></svg>';

/* ==========================================================================
   شاشة · اليوم
   ========================================================================== */

const KIND_LABEL = { task: 'مهمة', learn: 'تعلّم', habit: 'عادة', fixed: 'موعد ثابت', break: 'استراحة' };

export function viewToday() {
  const t = dayKey();
  const plan = planFor(t);
  const mins = new Date().getHours() * 60 + new Date().getMinutes();
  const { current, next } = nowNext(plan, mins);

  /* بطاقة الآن */
  let nowCard;
  if (current) {
    const left = current.start + current.mins - mins;
    const pct = Math.max(0, Math.min(1, (mins - current.start) / current.mins));
    nowCard = `
      <div class="now-card">
        <div class="now-label"><span class="now-dot"></span>الآن · متبقٍ ${fmtDur(left)}</div>
        <div class="now-title">${h(current.title)}</div>
        <div class="now-meta">${num(toHHMM(current.start))} — ${num(toHHMM(current.start + current.mins))}
          · ${KIND_LABEL[current.kind]}</div>
        <div class="now-bar"><i style="width:${(pct * 100).toFixed(0)}%"></i></div>
      </div>`;
  } else if (next) {
    nowCard = `
      <div class="now-card idle">
        <div class="now-label" style="color:var(--text-faint)">وقت فراغ</div>
        <div class="now-title">${h(next.title)}</div>
        <div class="now-meta">يبدأ ${num(toHHMM(next.start))} · بعد ${fmtDur(next.start - mins)}</div>
      </div>`;
  } else {
    nowCard = `
      <div class="now-card idle">
        <div class="now-label" style="color:var(--ok)">✓ خلصت</div>
        <div class="now-title">ما بقي شي اليوم</div>
        <div class="now-meta">استرح — رجعت لك طاقتك لبكرة</div>
      </div>`;
  }

  /* الجدول */
  const done = plan.slots.filter(s => s.kind !== 'break' && slotDone(s, t)).length;
  const total = plan.slots.filter(s => s.kind !== 'break').length;

  const rows = plan.slots.map(s => {
    const isDone = slotDone(s, t);
    const isCur = current && s.id === current.id;
    const late = !isDone && s.start + s.mins < mins;
    const toggleable = s.kind === 'task' || s.kind === 'habit';

    return `
      <div class="slot ${isDone ? 'done' : ''} ${isCur ? 'current' : ''}" data-kind="${s.kind}">
        <span class="slot-time tnum">${num(toHHMM(s.start))}</span>
        <div class="slot-body" data-slot="${s.id}">
          <div class="slot-main">
            <div class="slot-name">${h(s.title)}</div>
            <div class="slot-sub">
              <span>${fmtDur(s.mins)}</span>
              ${late ? '<span class="badge danger">فات وقته</span>' : ''}
              ${s.kind === 'learn' ? '<span class="badge learn">مراجعة</span>' : ''}
              ${s.kind === 'fixed' ? '<span class="badge warn">ثابت</span>' : ''}
              ${s.kind === 'break' ? '<span class="badge">استراحة</span>' : ''}
            </div>
          </div>
          ${toggleable
            ? `<button class="check ${isDone ? 'on' : ''}" data-toggle="${s.id}"
                       aria-label="إنجاز">${CHECK}</button>`
            : s.kind === 'learn'
              ? `<button class="btn btn-sm" data-go="learn">ابدأ</button>` : ''}
        </div>
      </div>`;
  }).join('');

  const dateObj = new Date();
  const sub = `${DAY_NAMES[dateObj.getDay()]} ${num(dateObj.getDate())} ${MONTHS[dateObj.getMonth()]}`;

  return {
    title: 'اليوم',
    sub: total ? `${sub} · ${num(done)} من ${num(total)}` : sub,
    html: `
      ${nowCard}

      <div class="section" style="margin-top:18px">
        <div class="section-head">
          <h2>الجدول</h2>
          <span class="spacer"></span>
          <button class="btn btn-sm btn-ghost" id="replan">إعادة الجدولة</button>
        </div>
        ${total
          ? `<div class="timeline">${rows}</div>`
          : empty(ICON_EMPTY, 'يومك فاضي',
              'أضف مهامك من تبويب <b>التخطيط</b> ثم اضغط «إعادة الجدولة»<br>وبيرتّب لك اليوم تلقائياً.')}
      </div>

      <button class="btn btn-block mt" id="focus-btn">
        <svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>
        جلسة تركيز
      </button>`,
    mount() {
      $('#replan')?.addEventListener('click', () => {
        planFor(t, true); save(); buzz(); toast('رتّبت يومك من جديد'); render();
      });
      $('#focus-btn')?.addEventListener('click', openFocus);

      $$('[data-toggle]').forEach(btn => {
        btn.addEventListener('click', e => {
          e.stopPropagation();
          const slot = DB.plan.slots.find(s => s.id === btn.dataset.toggle);
          if (!slot) return;

          if (slot.kind === 'task') {
            const task = DB.tasks.find(x => x.id === slot.refId);
            if (!task) return;
            task.done = !task.done;
            task.doneAt = task.done ? Date.now() : null;
            today().tasksDone += task.done ? 1 : -1;
          } else {
            const habit = DB.habits.find(x => x.id === slot.refId);
            if (!habit) return;
            toggleHabit(habit);
          }
          save(); buzz(); render();
        });
      });

      $$('[data-go]').forEach(b =>
        b.addEventListener('click', () => go(b.dataset.go)));
    },
  };
}

/* ==========================================================================
   شاشة · التخطيط
   ========================================================================== */

const PRIO = { 1: 'منخفضة', 2: 'متوسطة', 3: 'عالية' };
const ENERGY = { hi: 'تركيز عالٍ', lo: 'خفيفة', any: 'أي وقت' };

export function viewPlan() {
  const t = dayKey();
  const pending = DB.tasks.filter(x => !x.done);
  const doneList = DB.tasks.filter(x => x.done);

  const taskRow = task => {
    const overdue = task.deadline && task.deadline < t;
    const dueSoon = task.deadline && daysBetween(t, task.deadline) <= 1;
    return `
      <div class="card" data-task="${task.id}">
        <div class="flex">
          <button class="check ${task.done ? 'on' : ''}" data-done="${task.id}"
                  aria-label="إنجاز">${CHECK}</button>
          <div class="slot-main">
            <div class="slot-name" style="${task.done ? 'text-decoration:line-through;opacity:.55' : ''}">
              ${h(task.title)}</div>
            <div class="slot-sub">
              <span>${fmtDur(task.mins)}</span>
              <span>·</span>
              <span>${ENERGY[task.energy]}</span>
              ${task.prio === 3 ? '<span class="badge danger">عالية</span>' : ''}
              ${task.deadline
                ? `<span class="badge ${overdue ? 'danger' : dueSoon ? 'warn' : ''}">
                     ${overdue ? 'متأخرة' : `${num(daysBetween(t, task.deadline))} يوم`}</span>` : ''}
            </div>
          </div>
          <button class="icon-btn" data-del-task="${task.id}" aria-label="حذف">
            <svg viewBox="0 0 24 24"><path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6"/></svg>
          </button>
        </div>
      </div>`;
  };

  const fixedRow = f => `
    <div class="card">
      <div class="flex">
        <div class="slot-main">
          <div class="slot-name">${h(f.title)}</div>
          <div class="slot-sub">
            <span class="tnum">${num(f.start)}</span><span>·</span><span>${fmtDur(f.mins)}</span>
            <span>·</span><span>${f.days.map(d => DAY_SHORT[d]).join(' ')}</span>
          </div>
        </div>
        <button class="icon-btn" data-del-fixed="${f.id}" aria-label="حذف">
          <svg viewBox="0 0 24 24"><path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6"/></svg>
        </button>
      </div>
    </div>`;

  return {
    title: 'التخطيط',
    sub: `${num(pending.length)} مهمة بانتظارك`,
    html: `
      <button class="btn btn-primary btn-block" id="do-plan">
        <svg viewBox="0 0 24 24"><path d="M12 3v18M3 12h18"/></svg>
        رتّب يومي تلقائياً
      </button>
      <p class="hint center mt">يوزّع مهامك على فراغات يومك — الصعبة في ساعات ذروتك.</p>

      <div class="section mt-lg">
        <div class="section-head">
          <h2>المهام</h2><span class="spacer"></span>
          <span class="count">${num(pending.length)}</span>
        </div>
        ${pending.length ? pending.map(taskRow).join('')
          : empty(ICON_EMPTY, 'ما فيه مهام', 'اضغط زر <b>+</b> تحت عشان تضيف أول مهمة.')}
      </div>

      <div class="section">
        <div class="section-head">
          <h2>المواعيد الثابتة</h2><span class="spacer"></span>
          <button class="btn btn-sm btn-ghost" id="add-fixed">إضافة</button>
        </div>
        ${DB.fixed.length ? DB.fixed.map(fixedRow).join('')
          : '<p class="hint center" style="padding:14px">محاضرات، دوام، مواعيد متكررة — الجدولة تحترمها ولا تزاحمها.</p>'}
      </div>

      ${doneList.length ? `
        <div class="section">
          <div class="section-head">
            <h2>اكتملت اليوم</h2><span class="spacer"></span>
            <span class="count">${num(doneList.length)}</span>
          </div>
          ${doneList.map(taskRow).join('')}
        </div>` : ''}`,
    mount() {
      $('#do-plan').addEventListener('click', () => {
        planFor(dayKey(), true); save(); buzz(20);
        toast('رتّبت يومك — شوف تبويب اليوم', 'ok');
        go('today');
      });
      $('#add-fixed').addEventListener('click', sheetFixed);

      $$('[data-done]').forEach(b => b.addEventListener('click', () => {
        const task = DB.tasks.find(x => x.id === b.dataset.done);
        task.done = !task.done;
        task.doneAt = task.done ? Date.now() : null;
        today().tasksDone += task.done ? 1 : -1;
        save(); buzz(); render();
      }));

      $$('[data-del-task]').forEach(b => b.addEventListener('click', () => {
        DB.tasks = DB.tasks.filter(x => x.id !== b.dataset.delTask);
        if (DB.plan) DB.plan.slots = DB.plan.slots.filter(s => s.refId !== b.dataset.delTask);
        save(); render(); toast('انحذفت');
      }));

      $$('[data-del-fixed]').forEach(b => b.addEventListener('click', () => {
        DB.fixed = DB.fixed.filter(x => x.id !== b.dataset.delFixed);
        save(); render(); toast('انحذف');
      }));
    },
  };
}

/* ==========================================================================
   شاشة · التعلّم
   ========================================================================== */

export function viewLearn() {
  const due = dueCards();
  const overall = retentionOf(DB.cards);

  const subjectCard = sub => {
    const cards = DB.cards.filter(c => c.subjectId === sub.id);
    const subDue = dueCards(sub.id).length;
    const ret = retentionOf(cards);
    const color = ret >= 0.9 ? 'var(--ok)' : ret >= 0.75 ? 'var(--learn)' : 'var(--warn)';
    return `
      <div class="card">
        <div class="flex" style="margin-bottom:10px">
          <b style="font-size:14.5px">${h(sub.title)}</b>
          <span class="spacer"></span>
          ${subDue ? `<span class="badge warn">${num(subDue)} مستحقة</span>`
                   : '<span class="badge ok">محدّثة</span>'}
          <button class="icon-btn" data-del-sub="${sub.id}" aria-label="حذف">
            <svg viewBox="0 0 24 24"><path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6"/></svg>
          </button>
        </div>
        <div class="bar"><i style="width:${(ret * 100).toFixed(0)}%;background:${color}"></i></div>
        <div class="flex tiny faint" style="margin-top:7px">
          <span>${num(Math.round(ret * 100))}٪ تثبيت</span>
          <span class="spacer"></span>
          <span>${num(cards.length)} بطاقة</span>
        </div>
        <div class="btn-row mt">
          <button class="btn btn-sm" data-add-card="${sub.id}">+ بطاقة</button>
          ${subDue ? `<button class="btn btn-sm btn-primary" data-study="${sub.id}">ذاكر</button>` : ''}
        </div>
      </div>`;
  };

  return {
    title: 'التعلّم',
    sub: due.length ? `${num(due.length)} بطاقة مستحقة` : 'ما فيه مراجعات اليوم',
    html: `
      <div class="card center" style="padding:18px">
        ${ring(overall, 'تثبيت', 'var(--learn)')}
        <p class="muted tiny mt" style="line-height:1.7">
          ${DB.cards.length
            ? `احتمال تذكّرك للمادة اليوم.<br>هدفك ${num(Math.round(DB.settings.retention * 100))}٪ —
               ${due.length ? `راجع ${num(due.length)} بطاقة ترجع له.` : 'أنت فوقه، أحسنت.'}`
            : 'أضف مادة وبطاقات وبيبدأ التطبيق يحسب متى تنسى كل معلومة.'}
        </p>
        ${due.length ? '<button class="btn btn-primary btn-block mt" id="study-all">ابدأ المراجعة</button>' : ''}
      </div>

      <div class="section mt-lg">
        <div class="section-head">
          <h2>المواد</h2><span class="spacer"></span>
          <button class="btn btn-sm btn-ghost" id="add-sub">إضافة مادة</button>
        </div>
        ${DB.subjects.length ? DB.subjects.map(subjectCard).join('')
          : empty(ICON_EMPTY, 'ما فيه مواد',
              'أضف مادة — رياضيات، لغة، أي شي تبي تحفظه<br>وبيجدول لك مراجعاتها بذكاء.')}
      </div>

      <div class="card mt" style="background:var(--learn-soft);border-color:var(--learn)">
        <b class="tiny" style="color:var(--learn)">كيف يشتغل؟</b>
        <p class="tiny muted" style="margin-top:6px;line-height:1.75">
          كل بطاقة يتتبّع لها ثباتاً وصعوبة، ويحسب متى راح ينزل احتمال تذكّرك لها تحت
          ${num(Math.round(DB.settings.retention * 100))}٪ — ويراجعك قبلها بالضبط.
          يعني مراجعات أقل ونسيان أقل.
        </p>
      </div>`,
    mount() {
      $('#add-sub').addEventListener('click', sheetSubject);
      $('#study-all')?.addEventListener('click', () => startStudy(null));
      $$('[data-study]').forEach(b =>
        b.addEventListener('click', () => startStudy(b.dataset.study)));
      $$('[data-add-card]').forEach(b =>
        b.addEventListener('click', () => sheetCard(b.dataset.addCard)));
      $$('[data-del-sub]').forEach(b => b.addEventListener('click', () => {
        const id = b.dataset.delSub;
        DB.subjects = DB.subjects.filter(s => s.id !== id);
        DB.cards = DB.cards.filter(c => c.subjectId !== id);
        save(); render(); toast('انحذفت المادة وبطاقاتها');
      }));
    },
  };
}

/* ---------- جلسة المراجعة ---------- */

const GRADES = [
  { g: 1, label: 'نسيت', color: 'var(--danger)' },
  { g: 2, label: 'صعبة', color: 'var(--warn)' },
  { g: 3, label: 'جيدة', color: 'var(--accent)' },
  { g: 4, label: 'سهلة', color: 'var(--ok)' },
];

function startStudy(subjectId) {
  let queue = dueCards(subjectId);
  if (!queue.length) return toast('ما فيه بطاقات مستحقة');

  let idx = 0, shown = false, reviewed = 0;

  const draw = () => {
    if (idx >= queue.length) {
      openSheet(`
        <div class="center" style="padding:26px 8px">
          <div style="font-size:44px">✓</div>
          <h3 class="sheet-title" style="margin-top:12px">خلّصت المراجعة</h3>
          <p class="muted">راجعت ${num(reviewed)} بطاقة. رجع بكرة وبيكون فيه دفعة جديدة.</p>
          <button class="btn btn-primary btn-block mt-lg" id="fin">تمام</button>
        </div>`, body => {
        $('#fin', body).addEventListener('click', () => { closeSheet(); render(); });
      });
      save();
      return;
    }

    const card = queue[idx];
    const sub = DB.subjects.find(s => s.id === card.subjectId);

    openSheet(`
      <div class="flex tiny faint" style="margin-bottom:14px">
        <span>${h(sub?.title || 'بطاقة')}</span>
        <span class="spacer"></span>
        <span>${num(idx + 1)} / ${num(queue.length)}</span>
      </div>
      <div class="bar" style="margin-bottom:20px">
        <i style="width:${(idx / queue.length * 100).toFixed(0)}%;background:var(--learn)"></i>
      </div>

      <div class="card" style="min-height:110px;display:grid;place-items:center;text-align:center">
        <div style="font-size:17px;font-weight:600;line-height:1.6">${h(card.front)}</div>
      </div>

      ${shown ? `
        <div class="card" style="background:var(--learn-soft);border-color:var(--learn);
                                 text-align:center;margin-top:9px">
          <div style="font-size:15px;line-height:1.7">${h(card.back)}</div>
        </div>
        <p class="hint center mt">كيف كانت عليك؟</p>
        <div class="btn-row mt">
          ${GRADES.map(x => `
            <button class="btn btn-sm" data-grade="${x.g}"
                    style="border-color:${x.color};color:${x.color};flex-direction:column;gap:2px">
              ${x.label}
            </button>`).join('')}
        </div>`
      : `<button class="btn btn-primary btn-block mt-lg" id="reveal">اعرض الجواب</button>`}

      <button class="btn btn-ghost btn-block mt" id="quit">إنهاء الجلسة</button>`,
    body => {
      $('#reveal', body)?.addEventListener('click', () => { shown = true; draw(); });
      $('#quit', body).addEventListener('click', () => { save(); closeSheet(); render(); });
      $$('[data-grade]', body).forEach(b => b.addEventListener('click', () => {
        review(card, +b.dataset.grade);
        reviewed++;
        today().cardsDone++;
        save();            // بعد كل بطاقة لا بعد الجلسة — حتى لا تضيع بإغلاق مفاجئ
        idx++; shown = false;
        buzz(); draw();
      }));
    });
  };

  draw();
}

/* ==========================================================================
   شاشة · العادات
   ========================================================================== */

export function viewHabits() {
  const t = dayKey();
  const todays = habitsToday();
  const doneCount = todays.filter(x => x.log[t]).length;
  const avg = DB.habits.length
    ? DB.habits.reduce((a, x) => a + habitScore(x), 0) / DB.habits.length : 0;
  const bestStreak = DB.habits.length ? Math.max(...DB.habits.map(habitStreak)) : 0;

  const habitCard = habit => {
    const score = habitScore(habit);
    const isDone = !!habit.log[t];
    const active = habit.days.includes(new Date().getDay());
    const cls = score >= 0.85 ? 'ok' : score >= 0.6 ? 'habit' : 'warn';

    // آخر ٧ أيام، من الأقدم للأحدث
    const week = [];
    for (let i = 6; i >= 0; i--) {
      const k = addDays(t, -i);
      const wd = keyToDate(k).getDay();
      week.push({ k, wd, on: !!habit.log[k], scheduled: habit.days.includes(wd), isToday: i === 0 });
    }

    return `
      <div class="card">
        <div class="flex" style="margin-bottom:11px">
          <div class="slot-main">
            <div class="slot-name">${h(habit.title)}</div>
            <div class="slot-sub">
              ${habit.time ? `<span class="tnum">${num(habit.time)}</span><span>·</span>` : ''}
              <span>${habit.days.length === 7 ? 'يومياً' : `${num(habit.days.length)} أيام بالأسبوع`}</span>
              ${habit.note ? `<span>·</span><span>${h(habit.note)}</span>` : ''}
            </div>
          </div>
          <span class="badge ${cls}">${num(Math.round(score * 100))}٪</span>
          ${active
            ? `<button class="check ${isDone ? 'on' : ''}" data-hb="${habit.id}"
                       aria-label="إنجاز">${CHECK}</button>`
            : '<span class="badge">مو اليوم</span>'}
        </div>
        <div class="hgrid">
          ${week.map(d => `
            <div class="hcell ${d.on ? 'on' : ''} ${d.isToday ? 'today' : ''}
                        ${d.scheduled ? '' : 'future'}"
                 data-hcell="${habit.id}" data-day="${d.k}">${DAY_SHORT[d.wd]}</div>`).join('')}
        </div>
        <div class="flex tiny faint mt">
          <span>سلسلة ${num(habitStreak(habit))} يوم</span>
          <span class="spacer"></span>
          <button class="btn btn-sm btn-ghost" data-del-habit="${habit.id}">حذف</button>
        </div>
      </div>`;
  };

  return {
    title: 'العادات',
    sub: todays.length ? `${num(doneCount)} من ${num(todays.length)} اليوم` : 'ما فيه عادات اليوم',
    html: `
      <div class="grid-2">
        <div class="stat">
          <div class="stat-val" style="color:var(--habit)">${num(Math.round(avg * 100))}٪</div>
          <div class="stat-lbl">متوسط الدرجة</div>
        </div>
        <div class="stat">
          <div class="stat-val" style="color:var(--ok)">${num(bestStreak)}</div>
          <div class="stat-lbl">أطول سلسلة</div>
        </div>
      </div>

      <div class="section mt-lg">
        <div class="section-head"><h2>عاداتك</h2></div>
        ${DB.habits.length ? DB.habits.map(habitCard).join('')
          : empty(ICON_EMPTY, 'ما فيه عادات',
              'اضغط <b>+</b> وأضف عادة تبي تثبّتها.<br>حتى شي بسيط — المهم تكرّره.')}
      </div>

      <div class="card" style="background:var(--habit-soft);border-color:var(--habit)">
        <b class="tiny" style="color:var(--habit)">ليش درجة مو سلسلة؟</b>
        <p class="tiny muted" style="margin-top:6px;line-height:1.75">
          السلسلة تصفّر لو فوّت يوم واحد، وهذا يحبّط ويخلّيك تترك. الدرجة تنزل بالتدريج
          وترجع بالتدريج — تعكس التزامك الحقيقي على المدى الطويل.
          اضغط أي يوم بالشبكة تعدّله بأثر رجعي.
        </p>
      </div>`,
    mount() {
      $$('[data-hb]').forEach(b => b.addEventListener('click', () => {
        const habit = DB.habits.find(x => x.id === b.dataset.hb);
        toggleHabit(habit); save(); buzz(); render();
      }));

      $$('[data-hcell]').forEach(c => c.addEventListener('click', () => {
        const habit = DB.habits.find(x => x.id === c.dataset.hcell);
        const k = c.dataset.day;
        if (!habit.days.includes(keyToDate(k).getDay())) return;
        if (k > dayKey()) return;               // لا تسجيل للمستقبل
        toggleHabit(habit, k); save(); buzz(); render();
      }));

      $$('[data-del-habit]').forEach(b => b.addEventListener('click', () => {
        DB.habits = DB.habits.filter(x => x.id !== b.dataset.delHabit);
        save(); render(); toast('انحذفت');
      }));
    },
  };
}

/* ==========================================================================
   شاشة · التقدّم
   ========================================================================== */

export function viewStats() {
  const week = stats(7);
  const util = utilization();
  const maxFocus = Math.max(60, ...week.map(d => d.focusMins));

  const totalTasks = week.reduce((a, d) => a + d.tasksDone, 0);
  const totalCards = week.reduce((a, d) => a + d.cardsDone, 0);
  const totalFocus = week.reduce((a, d) => a + d.focusMins, 0);
  const avgHabit = DB.habits.length
    ? DB.habits.reduce((a, x) => a + habitScore(x), 0) / DB.habits.length : 0;

  return {
    title: 'التقدّم',
    sub: 'آخر ٧ أيام',
    html: `
      <div class="card center" style="padding:18px">
        ${ring(util.pct, 'استغلال الوقت')}
        <p class="muted tiny mt">
          ${fmtDur(util.doneMins)} منجزة من ${fmtDur(util.planMins)} مخطّطة اليوم
        </p>
      </div>

      <div class="grid-3 mt">
        <div class="stat">
          <div class="stat-val">${num(totalTasks)}</div>
          <div class="stat-lbl">مهمة</div>
        </div>
        <div class="stat">
          <div class="stat-val" style="color:var(--learn)">${num(totalCards)}</div>
          <div class="stat-lbl">بطاقة</div>
        </div>
        <div class="stat">
          <div class="stat-val" style="color:var(--habit)">${num(Math.round(avgHabit * 100))}٪</div>
          <div class="stat-lbl">عادات</div>
        </div>
      </div>

      <div class="section mt-lg">
        <div class="section-head">
          <h2>ساعات التركيز</h2><span class="spacer"></span>
          <span class="count">${fmtDur(totalFocus)}</span>
        </div>
        <div class="card">
          <div class="chart">
            ${week.map(d => `
              <div class="chart-col">
                <div class="chart-bar" style="height:${(d.focusMins / maxFocus * 100).toFixed(0)}%"></div>
                <span class="chart-lbl">${DAY_SHORT[d.wd]}</span>
              </div>`).join('')}
          </div>
        </div>
      </div>

      <div class="section">
        <div class="section-head"><h2>عاداتك</h2></div>
        ${DB.habits.length ? DB.habits.map(x => {
          const s = habitScore(x);
          const color = s >= 0.85 ? 'var(--ok)' : s >= 0.6 ? 'var(--habit)' : 'var(--warn)';
          return `
            <div class="card">
              <div class="flex tiny" style="margin-bottom:7px">
                <b>${h(x.title)}</b><span class="spacer"></span>
                <span style="color:${color};font-weight:700">${num(Math.round(s * 100))}٪</span>
              </div>
              <div class="bar"><i style="width:${(s * 100).toFixed(0)}%;background:${color}"></i></div>
            </div>`;
        }).join('') : '<p class="hint center" style="padding:14px">ما فيه عادات بعد.</p>'}
      </div>`,
    mount() {},
  };
}

/* ==========================================================================
   الأوراق — الإضافة والتعديل
   ========================================================================== */

export function sheetTask() {
  openSheet(`
    <h3 class="sheet-title">مهمة جديدة</h3>
    <div class="field">
      <label>وش المهمة؟</label>
      <input class="input" id="f-title" placeholder="مثال: مراجعة الفصل الثالث" autofocus>
    </div>
    <div class="field">
      <label>كم تاخذ وقت؟</label>
      <div class="chips" id="f-mins">
        ${[15, 25, 45, 60, 90, 120].map((m, i) =>
          `<button class="chip ${i === 2 ? 'on' : ''}" data-v="${m}">${fmtDur(m)}</button>`).join('')}
      </div>
    </div>
    <div class="field">
      <label>الأولوية</label>
      <div class="chips" id="f-prio">
        ${[1, 2, 3].map(p =>
          `<button class="chip ${p === 2 ? 'on' : ''}" data-v="${p}">${PRIO[p]}</button>`).join('')}
      </div>
    </div>
    <div class="field">
      <label>تحتاج تركيز؟</label>
      <div class="chips" id="f-energy">
        ${Object.entries(ENERGY).map(([k, v], i) =>
          `<button class="chip ${i === 2 ? 'on' : ''}" data-v="${k}">${v}</button>`).join('')}
      </div>
      <p class="hint">«تركيز عالٍ» يحطها بساعات ذروتك تلقائياً.</p>
    </div>
    <div class="field">
      <label>موعد نهائي (اختياري)</label>
      <input class="input" id="f-deadline" type="date">
    </div>
    <div class="btn-row mt-lg">
      <button class="btn btn-ghost" data-close>إلغاء</button>
      <button class="btn btn-primary" id="f-save">إضافة</button>
    </div>`,
  body => {
    const pick = id => {
      const wrap = $(id, body);
      wrap.addEventListener('click', e => {
        const chip = e.target.closest('.chip');
        if (!chip) return;
        $$('.chip', wrap).forEach(c => c.classList.remove('on'));
        chip.classList.add('on');
      });
      return () => $('.chip.on', wrap)?.dataset.v;
    };
    const getMins = pick('#f-mins'), getPrio = pick('#f-prio'), getEnergy = pick('#f-energy');

    $('#f-save', body).addEventListener('click', () => {
      const title = $('#f-title', body).value.trim();
      if (!title) return toast('اكتب اسم المهمة', 'danger');
      DB.tasks.push({
        id: uid(), title,
        mins: +getMins() || 45,
        prio: +getPrio() || 2,
        energy: getEnergy() || 'any',
        deadline: $('#f-deadline', body).value || null,
        done: false, doneAt: null, createdAt: Date.now(), sched: null,
      });
      save(); closeSheet(); buzz(); toast('انضافت', 'ok'); render();
    });
  });
}

export function sheetHabit() {
  openSheet(`
    <h3 class="sheet-title">عادة جديدة</h3>
    <div class="field">
      <label>وش العادة؟</label>
      <input class="input" id="f-title" placeholder="مثال: قراءة ٢٠ صفحة" autofocus>
    </div>
    <div class="field">
      <label>أي أيام؟</label>
      <div class="chips" id="f-days">
        ${DAY_NAMES.map((n, i) =>
          `<button class="chip on" data-v="${i}">${n}</button>`).join('')}
      </div>
    </div>
    <div class="field">
      <label>وقت التذكير (اختياري)</label>
      <input class="input" id="f-time" type="time">
      <p class="hint">لو حطيت وقت، بيظهر بجدول يومك تلقائياً.</p>
    </div>
    <div class="field">
      <label>ملاحظة (اختياري)</label>
      <input class="input" id="f-note" placeholder="مثال: بعد العشاء">
    </div>
    <div class="btn-row mt-lg">
      <button class="btn btn-ghost" data-close>إلغاء</button>
      <button class="btn btn-primary" id="f-save">إضافة</button>
    </div>`,
  body => {
    $('#f-days', body).addEventListener('click', e => {
      const chip = e.target.closest('.chip');
      if (chip) chip.classList.toggle('on');
    });

    $('#f-save', body).addEventListener('click', () => {
      const title = $('#f-title', body).value.trim();
      if (!title) return toast('اكتب اسم العادة', 'danger');
      const days = $$('#f-days .chip.on', body).map(c => +c.dataset.v);
      if (!days.length) return toast('اختر يوم على الأقل', 'danger');
      DB.habits.push({
        id: uid(), title, days,
        time: $('#f-time', body).value || '',
        note: $('#f-note', body).value.trim(),
        log: {},
      });
      save(); closeSheet(); buzz(); toast('انضافت', 'ok'); render();
    });
  });
}

export function sheetSubject() {
  openSheet(`
    <h3 class="sheet-title">مادة جديدة</h3>
    <div class="field">
      <label>اسم المادة</label>
      <input class="input" id="f-title" placeholder="مثال: الفيزياء — الفصل الأول" autofocus>
    </div>
    <div class="btn-row mt-lg">
      <button class="btn btn-ghost" data-close>إلغاء</button>
      <button class="btn btn-primary" id="f-save">إضافة</button>
    </div>`,
  body => {
    $('#f-save', body).addEventListener('click', () => {
      const title = $('#f-title', body).value.trim();
      if (!title) return toast('اكتب اسم المادة', 'danger');
      DB.subjects.push({ id: uid(), title });
      save(); closeSheet(); buzz(); toast('انضافت', 'ok'); render();
    });
  });
}

export function sheetCard(subjectId) {
  if (!DB.subjects.length) return toast('أضف مادة أول', 'danger');
  const sid = subjectId || DB.subjects[0].id;

  openSheet(`
    <h3 class="sheet-title">بطاقة جديدة</h3>
    <div class="field">
      <label>المادة</label>
      <div class="select-wrap">
        <select class="select" id="f-sub">
          ${DB.subjects.map(s =>
            `<option value="${s.id}" ${s.id === sid ? 'selected' : ''}>${h(s.title)}</option>`).join('')}
        </select>
      </div>
    </div>
    <div class="field">
      <label>السؤال</label>
      <textarea class="textarea" id="f-front" placeholder="وش وظيفة بروتوكول DNS؟" autofocus></textarea>
    </div>
    <div class="field">
      <label>الجواب</label>
      <textarea class="textarea" id="f-back" placeholder="يحوّل أسماء النطاقات إلى عناوين IP"></textarea>
    </div>
    <div class="btn-row mt-lg">
      <button class="btn btn-ghost" data-close>إلغاء</button>
      <button class="btn btn-primary" id="f-save">إضافة</button>
    </div>`,
  body => {
    $('#f-save', body).addEventListener('click', () => {
      const front = $('#f-front', body).value.trim();
      const back = $('#f-back', body).value.trim();
      if (!front || !back) return toast('اكتب السؤال والجواب', 'danger');
      DB.cards.push({
        id: uid(), subjectId: $('#f-sub', body).value,
        front, back, due: dayKey(), S: 0, D: 0, reps: 0, lapses: 0, last: null,
      });
      save(); closeSheet(); buzz(); toast('انضافت', 'ok'); render();
    });
  });
}

export function sheetFixed() {
  openSheet(`
    <h3 class="sheet-title">موعد ثابت</h3>
    <div class="field">
      <label>وش هو؟</label>
      <input class="input" id="f-title" placeholder="مثال: محاضرة الشبكات" autofocus>
    </div>
    <div class="field">
      <label>أي أيام؟</label>
      <div class="chips" id="f-days">
        ${DAY_NAMES.map((n, i) => `<button class="chip" data-v="${i}">${n}</button>`).join('')}
      </div>
    </div>
    <div class="grid-2">
      <div class="field">
        <label>يبدأ</label>
        <input class="input" id="f-start" type="time" value="09:00">
      </div>
      <div class="field">
        <label>المدة (دقيقة)</label>
        <input class="input" id="f-mins" type="number" value="60" min="5" step="5">
      </div>
    </div>
    <div class="btn-row mt-lg">
      <button class="btn btn-ghost" data-close>إلغاء</button>
      <button class="btn btn-primary" id="f-save">إضافة</button>
    </div>`,
  body => {
    $('#f-days', body).addEventListener('click', e => {
      const chip = e.target.closest('.chip');
      if (chip) chip.classList.toggle('on');
    });

    $('#f-save', body).addEventListener('click', () => {
      const title = $('#f-title', body).value.trim();
      if (!title) return toast('اكتب اسم الموعد', 'danger');
      const days = $$('#f-days .chip.on', body).map(c => +c.dataset.v);
      if (!days.length) return toast('اختر يوم على الأقل', 'danger');
      DB.fixed.push({
        id: uid(), title, days,
        start: $('#f-start', body).value || '09:00',
        mins: +$('#f-mins', body).value || 60,
      });
      save(); closeSheet(); buzz(); toast('انضاف', 'ok'); render();
    });
  });
}

/* ==========================================================================
   جلسة التركيز
   ========================================================================== */

let focusTimer = null;

export function openFocus() {
  const len = DB.settings.focusLen * 60;
  let left = len, running = false, onBreak = false;

  const paint = () => {
    const m = Math.floor(left / 60), s = left % 60;
    const el = $('#focus-time');
    if (el) el.textContent = `${num(String(m).padStart(2, '0'))}:${num(String(s).padStart(2, '0'))}`;
    const st = $('#focus-state');
    if (st) st.textContent = onBreak ? 'استراحة' : running ? 'تركيز — لا تفتح شي ثاني' : 'جاهز';
  };

  const stop = () => { clearInterval(focusTimer); focusTimer = null; running = false; };

  const tick = () => {
    left--;
    if (left <= 0) {
      stop();
      buzz([200, 100, 200]);
      if (!onBreak) {
        today().focusMins += DB.settings.focusLen;
        save();
        toast('خلصت الجلسة — خذ استراحة', 'ok');
        onBreak = true; left = DB.settings.breakLen * 60;
      } else {
        toast('انتهت الاستراحة — ارجع');
        onBreak = false; left = len;
      }
    }
    paint();
  };

  onSheetClose(stop);

  openSheet(`
    <div class="focus-wrap">
      <div class="focus-time tnum" id="focus-time">${num(String(DB.settings.focusLen).padStart(2, '0'))}:٠٠</div>
      <div class="focus-state" id="focus-state">جاهز</div>
      <div class="btn-row">
        <button class="btn btn-primary" id="f-toggle">ابدأ</button>
        <button class="btn btn-ghost" id="f-reset">صفّر</button>
      </div>
      <p class="hint mt-lg">
        ${num(DB.settings.focusLen)} دقيقة تركيز، ثم ${num(DB.settings.breakLen)} دقائق استراحة.
        الوقت يُحسب في تقدّمك تلقائياً.
      </p>
    </div>`,
  body => {
    paint();
    $('#f-toggle', body).addEventListener('click', e => {
      if (running) { stop(); e.target.textContent = 'كمّل'; }
      else { running = true; focusTimer = setInterval(tick, 1000); e.target.textContent = 'وقّف'; }
      paint();
    });
    $('#f-reset', body).addEventListener('click', () => {
      stop(); onBreak = false; left = len;
      $('#f-toggle', body).textContent = 'ابدأ';
      paint();
    });
  });
}

/* ==========================================================================
   الإعدادات
   ========================================================================== */

export function openSettings() {
  const s = DB.settings;

  openSheet(`
    <h3 class="sheet-title">الإعدادات</h3>

    <div class="section-head"><h2>يومك</h2></div>
    <div class="grid-2">
      <div class="field"><label>يبدأ</label>
        <input class="input" id="s-start" type="time" value="${s.dayStart}"></div>
      <div class="field"><label>ينتهي</label>
        <input class="input" id="s-end" type="time" value="${s.dayEnd}"></div>
    </div>
    <div class="grid-2">
      <div class="field"><label>ذروة طاقتك من</label>
        <input class="input" id="s-peak-a" type="time" value="${s.peakStart}"></div>
      <div class="field"><label>إلى</label>
        <input class="input" id="s-peak-b" type="time" value="${s.peakEnd}"></div>
    </div>
    <p class="hint">المهام اللي تحتاج تركيز عالٍ تنحط بهذي الفترة تلقائياً.</p>

    <div class="divider"></div>

    <div class="section-head"><h2>التركيز</h2></div>
    <div class="grid-2">
      <div class="field"><label>طول الجلسة (د)</label>
        <input class="input" id="s-focus" type="number" min="10" max="120" step="5" value="${s.focusLen}"></div>
      <div class="field"><label>الاستراحة (د)</label>
        <input class="input" id="s-break" type="number" min="3" max="30" step="1" value="${s.breakLen}"></div>
    </div>

    <div class="divider"></div>

    <div class="section-head"><h2>التعلّم</h2></div>
    <div class="field">
      <label>نسبة التثبيت المستهدفة — ${num(Math.round(s.retention * 100))}٪</label>
      <input type="range" id="s-ret" min="75" max="97" value="${Math.round(s.retention * 100)}"
             style="width:100%;accent-color:var(--learn)">
      <p class="hint">أعلى = تذكّر أفضل لكن مراجعات أكثر. ٩٠٪ مناسبة لأغلب الناس.</p>
    </div>

    <div class="divider"></div>

    <div class="row">
      <div class="row-main">
        <div class="row-title">الإشعارات</div>
        <div class="row-sub">تنبيه قبل كل بند بـ${num(s.notifyLead)} دقائق</div>
      </div>
      <button class="switch ${s.notify ? 'on' : ''}" id="s-notify" aria-label="الإشعارات"></button>
    </div>
    <div class="row">
      <div class="row-main">
        <div class="row-title">الوضع الفاتح</div>
        <div class="row-sub">مناسب للنهار</div>
      </div>
      <button class="switch ${s.theme === 'light' ? 'on' : ''}" id="s-theme" aria-label="الوضع الفاتح"></button>
    </div>
    <div class="row">
      <div class="row-main">
        <div class="row-title">أرقام عربية</div>
        <div class="row-sub">٠١٢٣ بدل 0123</div>
      </div>
      <button class="switch ${s.arabicDigits ? 'on' : ''}" id="s-digits" aria-label="أرقام عربية"></button>
    </div>

    <div class="divider"></div>

    <div class="section-head"><h2>بياناتك</h2></div>
    <p class="hint" style="margin-bottom:12px">
      كل شي محفوظ بجوالك فقط. لا سيرفر ولا حساب — احفظ نسخة كل فترة.
    </p>
    <div class="btn-row">
      <button class="btn btn-sm" id="s-export">حفظ نسخة</button>
      <button class="btn btn-sm" id="s-import">استرجاع</button>
    </div>
    <input type="file" id="s-file" accept="application/json,.json" hidden>

    <div class="btn-row mt">
      <button class="btn btn-sm btn-ghost" id="s-seed">بيانات تجريبية</button>
      <button class="btn btn-sm btn-danger" id="s-reset">مسح الكل</button>
    </div>

    <p class="hint center mt-lg" style="opacity:.6">مِنهاج · إصدار ١٫٠</p>`,
  body => {
    const num_ = id => $(id, body);

    /* الحقول الزمنية والرقمية */
    const bind = (id, key, transform = v => v) => {
      num_(id).addEventListener('change', e => {
        s[key] = transform(e.target.value);
        save();
        if (['dayStart', 'dayEnd', 'peakStart', 'peakEnd'].includes(key)) {
          planFor(dayKey(), true); save();
        }
      });
    };
    bind('#s-start', 'dayStart');
    bind('#s-end', 'dayEnd');
    bind('#s-peak-a', 'peakStart');
    bind('#s-peak-b', 'peakEnd');
    bind('#s-focus', 'focusLen', v => Math.max(10, +v || 50));
    bind('#s-break', 'breakLen', v => Math.max(3, +v || 10));

    num_('#s-ret').addEventListener('input', e => {
      s.retention = +e.target.value / 100;
      e.target.previousElementSibling.textContent =
        `نسبة التثبيت المستهدفة — ${num(e.target.value)}٪`;
      save();
    });

    /* المفاتيح */
    num_('#s-notify').addEventListener('click', async e => {
      if (!s.notify) {
        const ok = await requestNotifications();
        if (!ok) return toast('ما أعطيت إذن الإشعارات', 'danger');
      }
      s.notify = !s.notify;
      e.target.classList.toggle('on', s.notify);
      save();
      toast(s.notify ? 'الإشعارات شغّالة' : 'الإشعارات مطفية');
    });

    num_('#s-theme').addEventListener('click', e => {
      s.theme = s.theme === 'light' ? 'dark' : 'light';
      e.target.classList.toggle('on', s.theme === 'light');
      applyTheme(); save();
    });

    num_('#s-digits').addEventListener('click', e => {
      s.arabicDigits = !s.arabicDigits;
      e.target.classList.toggle('on', s.arabicDigits);
      save(); render();
    });

    /* البيانات */
    num_('#s-export').addEventListener('click', () => {
      const blob = new Blob([exportJSON()], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `minhaj-${dayKey()}.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      toast('انحفظت النسخة', 'ok');
    });

    num_('#s-import').addEventListener('click', () => num_('#s-file').click());
    num_('#s-file').addEventListener('change', async e => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        importJSON(await file.text());
        applyTheme(); closeSheet(); render();
        toast('رجعت بياناتك', 'ok');
      } catch {
        toast('الملف مو صالح', 'danger');
      }
    });

    num_('#s-seed').addEventListener('click', () => {
      if (!confirm('بيستبدل بياناتك الحالية ببيانات تجريبية. متأكد؟')) return;
      seed(); closeSheet(); render(); toast('جهّزت بيانات تجريبية', 'ok');
    });

    num_('#s-reset').addEventListener('click', () => {
      if (!confirm('بينمسح كل شي نهائياً ولا فيه رجعة. متأكد؟')) return;
      reset(); applyTheme(); closeSheet(); render(); toast('انمسح كل شي');
    });
  });
}

/* ---------- الإشعارات ---------- */

export async function requestNotifications() {
  if (!('Notification' in window)) return false;
  if (Notification.permission === 'granted') return true;
  if (Notification.permission === 'denied') return false;
  return (await Notification.requestPermission()) === 'granted';
}

/* ---------- الثيم ---------- */

export function applyTheme() {
  document.documentElement.dataset.theme = DB.settings.theme;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.content = DB.settings.theme === 'light' ? '#f6f7fb' : '#0b0d14';
}

/* ---------- خطّافات يملؤها app.js ---------- */

export let render = () => {};
export let go = () => {};
export function wire(fns) { render = fns.render; go = fns.go; }
