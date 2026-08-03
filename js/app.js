/* ==========================================================================
   مِنهاج — نقطة البداية
   ========================================================================== */

import { DB, load, saveNow, dayKey, toHHMM, seed } from './store.js';
import { planFor, slotDone } from './engine.js';
import {
  $, $$, wire, applyTheme, toast, buzz, closeSheet, openSettings,
  viewToday, viewPlan, viewLearn, viewHabits, viewStats,
  sheetTask, sheetHabit, sheetCard, requestNotifications,
} from './ui.js';

/* ---------- الشاشات ---------- */

const VIEWS = {
  today:  viewToday,
  plan:   viewPlan,
  learn:  viewLearn,
  habits: viewHabits,
  stats:  viewStats,
};

let route = 'today';

/* الاسمان مختلفان عن render/go في ui.js عمداً — لئلا يتصادما عند
   تجميع الملفات في نطاق واحد للنسخة أحادية الملف. */

/** يعيد رسم الشاشة الحالية */
function renderApp() {
  const build = VIEWS[route] || VIEWS.today;
  const view = build();

  $('#view-title').textContent = view.title;
  $('#view-sub').textContent = view.sub || '';
  $('#view').innerHTML = view.html;
  $('#view').scrollTop = 0;

  view.mount?.();

  $$('.tab').forEach(t => t.classList.toggle('on', t.dataset.route === route));
  $('#fab').hidden = route === 'stats';
}

/** ينتقل لشاشة أخرى */
function goApp(next) {
  if (next === route) return;
  route = next;
  buzz(8);
  renderApp();
}

// تسليم الدالتين لـ ui.js حتى تستطيع الشاشات إعادة الرسم والتنقّل
wire({ render: renderApp, go: goApp });

/* ---------- زر الإضافة ---------- */

function onAdd() {
  switch (route) {
    case 'learn':  return sheetCard();
    case 'habits': return sheetHabit();
    default:       return sheetTask();
  }
}

/* ---------- الإشعارات ---------- */

let notifyTimers = [];

/** يلغي كل التنبيهات المجدولة */
function clearNotifications() {
  notifyTimers.forEach(clearTimeout);
  notifyTimers = [];
}

/**
 * يجدول تنبيهات اليوم المتبقية.
 * ملاحظة: هذا يشتغل ما دام التطبيق مفتوحاً أو في الخلفية القريبة.
 * التنبيه الموثوق والتطبيق مقفول تماماً يحتاج نسخة APK.
 */
function scheduleNotifications() {
  clearNotifications();
  // window.Notification لا Notification — الأخير يرمي ReferenceError
  // في البيئات التي لا تعرّفه أصلاً، وoptional chaining لا يحمي منه.
  if (!DB.settings.notify || window.Notification?.permission !== 'granted') return;

  const plan = planFor();
  const now = new Date();
  const mins = now.getHours() * 60 + now.getMinutes();
  const lead = DB.settings.notifyLead;

  plan.slots
    .filter(s => s.kind !== 'break' && !slotDone(s))
    .forEach(s => {
      const at = s.start - lead;
      if (at <= mins) return;

      const delay = (at - mins) * 60000 - now.getSeconds() * 1000;
      if (delay <= 0 || delay > 12 * 3600 * 1000) return;   // حد أقصى ١٢ ساعة

      notifyTimers.push(setTimeout(() => {
        try {
          new window.Notification(s.title, {
            body: `يبدأ ${toHHMM(s.start)} — بعد ${lead} دقائق`,
            icon: 'icons/icon-192.png',
            badge: 'icons/icon-192.png',
            tag: s.id,
            dir: 'rtl',
            lang: 'ar',
          });
          buzz([120, 60, 120]);
        } catch { /* المتصفح رفض */ }
      }, delay));
    });
}

/* ---------- ساعة الخلفية ---------- */

let lastDay = dayKey();

/** يحدّث بطاقة «الآن» ويكتشف تغيّر اليوم */
function heartbeat() {
  const k = dayKey();

  if (k !== lastDay) {                 // عبرنا منتصف الليل
    lastDay = k;
    planFor(k, true);
    saveNow();
    scheduleNotifications();
    renderApp();
    return;
  }

  if (route === 'today' && $('#sheet-host').hidden) renderApp();
}

/* ---------- التهيئة ---------- */

function boot() {
  load();

  // أول تشغيل: نجهّز مثالاً حياً بدل شاشة فاضية
  if (!DB.settings.onboarded) {
    seed();
    DB.settings.onboarded = true;
    saveNow();
  }

  applyTheme();
  planFor();
  renderApp();

  // إظهار الواجهة بعد أن يجهز كل شي
  $('#topbar').hidden = false;
  $('#view').hidden = false;
  $('#tabbar').hidden = false;
  $('#fab').hidden = false;
  setTimeout(() => {
    $('#splash').classList.add('gone');
    setTimeout(() => $('#splash').remove(), 500);
  }, 260);

  /* الأحداث */
  $$('.tab').forEach(t => t.addEventListener('click', () => goApp(t.dataset.route)));
  $('#fab').addEventListener('click', onAdd);
  $('#btn-menu').addEventListener('click', openSettings);
  $('#btn-search').addEventListener('click', () => {
    toast('اضغط + عشان تضيف بسرعة');
  });

  // إغلاق الأوراق
  document.addEventListener('click', e => {
    if (e.target.closest('[data-close]') || e.target.classList.contains('sheet-backdrop')) {
      closeSheet();
    }
  });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') closeSheet();
  });

  // سحب الورقة للأسفل لإغلاقها
  let dragY = 0;
  const sheet = $('#sheet');
  sheet.addEventListener('touchstart', e => { dragY = e.touches[0].clientY; }, { passive: true });
  sheet.addEventListener('touchend', e => {
    const dy = e.changedTouches[0].clientY - dragY;
    if (dy > 90 && $('#sheet-body').scrollTop <= 0) closeSheet();
  }, { passive: true });

  /* الإشعارات والساعة */
  if (DB.settings.notify) requestNotifications().then(scheduleNotifications);
  setInterval(heartbeat, 20000);

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      heartbeat();
      scheduleNotifications();
    }
  });

  window.addEventListener('pagehide', saveNow);
  window.addEventListener('beforeunload', saveNow);

  /* عامل الخدمة — يخلّي التطبيق يشتغل أوفلاين */
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    navigator.serviceWorker.register('sw.js').catch(() => { /* بيئة لا تدعمه */ });
  }
}

// الوحدات مؤجّلة فتعمل قبل DOMContentLoaded، أما السكربت العادي في نهاية
// الصفحة فقد يعمل بعده — نغطّي الحالتين.
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', boot);
} else {
  boot();
}
