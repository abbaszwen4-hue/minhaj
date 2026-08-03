/* اختبار واجهات مِنهاج — يشغّل التطبيق كاملاً داخل DOM حقيقي */

import { JSDOM } from 'jsdom';
import { readFileSync } from 'fs';

const APP = new URL('../dist/minhaj.html', import.meta.url).pathname;

let pass = 0, fail = 0;
const ok = (name, cond, extra = '') => {
  if (cond) { pass++; console.log(`  ✓ ${name}`); }
  else { fail++; console.log(`  ✗ ${name}  ${extra}`); }
};

const errors = [];

const dom = new JSDOM(readFileSync(APP, 'utf8'), {
  runScripts: 'dangerously',
  pretendToBeVisual: true,
  url: 'https://localhost/',
});

const { window } = dom;
window.addEventListener('error', e => errors.push(`error: ${e.message}`));
window.addEventListener('unhandledrejection', e => errors.push(`rejection: ${e.reason}`));
const origErr = window.console.error;
window.console.error = (...a) => { errors.push(`console.error: ${a.join(' ')}`); origErr(...a); };

// انتظار انتهاء الإقلاع
await new Promise(r => setTimeout(r, 700));

const doc = window.document;
const $ = s => doc.querySelector(s);
const $$ = s => [...doc.querySelectorAll(s)];
const click = el => el?.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));

console.log('\n— الإقلاع —');
ok('لا أخطاء أثناء التحميل', errors.length === 0, errors.join(' | '));
ok('الشريط العلوي ظهر', !$('#topbar').hidden);
ok('شريط التبويبات ظهر', !$('#tabbar').hidden);
ok('العنوان "اليوم"', $('#view-title').textContent === 'اليوم', $('#view-title').textContent);
ok('الثيم مطبَّق', ['dark', 'light'].includes(doc.documentElement.dataset.theme));
ok('البيانات التجريبية حُمّلت', window.localStorage.getItem('minhaj.v1') !== null);

console.log('\n— شاشة اليوم —');
ok('بطاقة الآن موجودة', !!$('.now-card'));
ok('الجدول فيه بنود', $$('.slot').length > 0, `${$$('.slot').length} بند`);
ok('فيه أزرار إنجاز', $$('.check').length > 0);
ok('الأوقات معروضة', $$('.slot-time').length > 0);

// إنجاز مهمة يقلب حالتها
const before = $$('.slot.done').length;
const btn = $$('[data-toggle]')[0];
if (btn) {
  click(btn);
  await new Promise(r => setTimeout(r, 60));
  ok('الضغط على الإنجاز يغيّر الحالة', $$('.slot.done').length !== before,
     `${before} → ${$$('.slot.done').length}`);
} else {
  ok('الضغط على الإنجاز يغيّر الحالة', false, 'ما فيه زر قابل للإنجاز');
}

console.log('\n— التنقّل بين الشاشات —');
const tabs = [
  ['plan',   'التخطيط'],
  ['learn',  'التعلّم'],
  ['habits', 'العادات'],
  ['stats',  'التقدّم'],
  ['today',  'اليوم'],
];
for (const [route, title] of tabs) {
  errors.length = 0;
  click($(`.tab[data-route="${route}"]`));
  await new Promise(r => setTimeout(r, 90));
  ok(`${title}: يُرسم بلا أخطاء`,
     $('#view-title').textContent === title && errors.length === 0,
     `${$('#view-title').textContent} ${errors.join('|')}`);
  ok(`${title}: المحتوى غير فارغ`, $('#view').innerHTML.length > 200,
     `${$('#view').innerHTML.length} حرف`);
}

console.log('\n— التخطيط —');
click($('.tab[data-route="plan"]'));
await new Promise(r => setTimeout(r, 90));
ok('زر الترتيب التلقائي موجود', !!$('#do-plan'));
ok('المهام معروضة', $$('[data-task]').length > 0, `${$$('[data-task]').length} مهمة`);
errors.length = 0;
click($('#do-plan'));
await new Promise(r => setTimeout(r, 120));
ok('الترتيب التلقائي يشتغل بلا أخطاء', errors.length === 0, errors.join('|'));
ok('ينقلك لشاشة اليوم', $('#view-title').textContent === 'اليوم');

console.log('\n— نموذج إضافة مهمة —');
errors.length = 0;
click($('#fab'));
await new Promise(r => setTimeout(r, 90));
ok('الورقة انفتحت', !$('#sheet-host').hidden);
ok('فيها حقل العنوان', !!$('#f-title'));
ok('فيها خيارات المدة', $$('#f-mins .chip').length === 6);

$('#f-title').value = 'مهمة اختبارية';
click($$('#f-mins .chip')[4]);          // 90 دقيقة
click($$('#f-prio .chip')[2]);          // أولوية عالية
click($('#f-save'));
await new Promise(r => setTimeout(r, 350));
const saved = JSON.parse(window.localStorage.getItem('minhaj.v1'));
const added = saved.tasks.find(t => t.title === 'مهمة اختبارية');
ok('المهمة انحفظت', !!added);
ok('المدة انحفظت صح', added?.mins === 90, String(added?.mins));
ok('الأولوية انحفظت صح', added?.prio === 3, String(added?.prio));
ok('الورقة انسكرت', $('#sheet-host').hidden);
ok('لا أخطاء', errors.length === 0, errors.join('|'));

console.log('\n— التحقق من المدخلات —');
click($('#fab'));
await new Promise(r => setTimeout(r, 90));
const countBefore = JSON.parse(window.localStorage.getItem('minhaj.v1')).tasks.length;
click($('#f-save'));                     // بلا عنوان
await new Promise(r => setTimeout(r, 120));
ok('يرفض مهمة بلا عنوان',
   JSON.parse(window.localStorage.getItem('minhaj.v1')).tasks.length === countBefore);
ok('يعرض تنبيهاً', $$('.toast').length > 0);
click($('[data-close]'));
await new Promise(r => setTimeout(r, 300));

console.log('\n— جلسة المراجعة —');
errors.length = 0;
click($('.tab[data-route="learn"]'));
await new Promise(r => setTimeout(r, 90));
ok('حلقة التثبيت ظهرت', !!$('.ring'));
ok('المواد معروضة', $('#view').textContent.includes('شبكات'));

if ($('#study-all')) {
  click($('#study-all'));
  await new Promise(r => setTimeout(r, 120));
  ok('جلسة المراجعة انفتحت', !$('#sheet-host').hidden);
  ok('زر عرض الجواب موجود', !!$('#reveal'));

  click($('#reveal'));
  await new Promise(r => setTimeout(r, 90));
  ok('الجواب انعرض', $$('[data-grade]').length === 4);

  const cardsBefore = JSON.parse(window.localStorage.getItem('minhaj.v1')).cards;
  const firstCard = cardsBefore.find(c => !c.due || c.due <= new Date().toISOString().slice(0, 10));
  click($$('[data-grade]')[2]);          // "جيدة"
  await new Promise(r => setTimeout(r, 400));
  const after = JSON.parse(window.localStorage.getItem('minhaj.v1')).cards
                    .find(c => c.id === firstCard.id);
  ok('التقييم حدّث موعد البطاقة', after && after.due > firstCard.due,
     `${firstCard.due} → ${after?.due}`);
  ok('الثبات ازداد', after && after.S > 0, `S=${after?.S?.toFixed(2)}`);
  ok('لا أخطاء في المراجعة', errors.length === 0, errors.join('|'));

  click($('#quit'));
  await new Promise(r => setTimeout(r, 300));
} else {
  ok('جلسة المراجعة', false, 'ما فيه بطاقات مستحقة');
}

console.log('\n— العادات —');
errors.length = 0;
click($('.tab[data-route="habits"]'));
await new Promise(r => setTimeout(r, 90));
ok('شبكة الأسبوع ظهرت', $$('.hcell').length > 0, `${$$('.hcell').length} خلية`);
ok('الدرجات معروضة', $('#view').textContent.includes('٪'));

const hb = $$('[data-hb]')[0];
if (hb) {
  const wasOn = hb.classList.contains('on');
  click(hb);
  await new Promise(r => setTimeout(r, 150));
  ok('تبديل العادة يشتغل', $$('[data-hb]')[0].classList.contains('on') !== wasOn);
}
ok('لا أخطاء', errors.length === 0, errors.join('|'));

console.log('\n— الإعدادات —');
errors.length = 0;
click($('#btn-menu'));
await new Promise(r => setTimeout(r, 120));
ok('الإعدادات انفتحت', !$('#sheet-host').hidden);
ok('فيها إعدادات اليوم', !!$('#s-start') && !!$('#s-end'));
ok('فيها منزلق التثبيت', !!$('#s-ret'));

click($('#s-theme'));
await new Promise(r => setTimeout(r, 120));
ok('تبديل الثيم يشتغل', doc.documentElement.dataset.theme === 'light',
   doc.documentElement.dataset.theme);
click($('#s-theme'));
await new Promise(r => setTimeout(r, 120));
ok('يرجع للداكن', doc.documentElement.dataset.theme === 'dark');

click($('#s-digits'));
await new Promise(r => setTimeout(r, 200));
ok('تبديل الأرقام العربية يشتغل', errors.length === 0, errors.join('|'));

console.log('\n— السلامة العامة —');
ok('لا أخطاء متراكمة في النهاية', errors.length === 0, errors.join(' | '));
const finalState = JSON.parse(window.localStorage.getItem('minhaj.v1'));
ok('البيانات محفوظة وسليمة',
   Array.isArray(finalState.tasks) && Array.isArray(finalState.habits)
   && Array.isArray(finalState.cards) && !!finalState.settings);

console.log(`\n${'─'.repeat(46)}`);
console.log(`  نجح ${pass} · فشل ${fail}`);
dom.window.close();
process.exit(fail ? 1 : 0);
