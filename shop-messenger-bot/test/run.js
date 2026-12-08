// اختبار منطق تجهيز السياق والتحقق بدون n8n
const fs = require('fs'); const path = require('path');
const T = JSON.parse(fs.readFileSync(path.join(__dirname, '../template/sheet_template.json'), 'utf8'));
const LIB = fs.readFileSync(path.join(__dirname, '../src/lib.js'), 'utf8');
const ctxCode = LIB + fs.readFileSync(path.join(__dirname, '../src/context.js'), 'utf8');
const valCode = LIB + fs.readFileSync(path.join(__dirname, '../src/validate.js'), 'utf8');
const rows = (tab) => { const [h, ...r] = T[tab]; return r.map((x) => ({ json: Object.fromEntries(h.map((k, i) => [k, x[i]])) })); };
let orders = [];
let LANG = 'ar'; let FAIL = ''; const SDG = {}; const gsd = () => SDG;
function run(text, aiOut, rawOut) {
  const nodes = {
    '⚙️ الإعدادات': [{ json: { psid: 'P1', timezone: 'Africa/Algiers' } }], 'رسالة واحدة': [{ json: { psid: 'P1', text } }], '4. نص الرسالة': [{ json: { user_text: text, lang: LANG } }],
    'قراءة إعدادات المتجر': rows('Store'), 'قراءة المنتجات': rows('Products'), 'قراءة أسعار التوصيل': rows('Delivery'),
    'قراءة الطلبيات': orders.length ? orders.map((o) => ({ json: o })) : [{ json: {} }],
  };
  const $ = (n) => ({ all: (b) => (b ? (n === FAIL ? [{ json: { error: '503' } }] : []) : nodes[n]), first: () => nodes[n][0] });
  const c = new Function('$', '$input', ctxCode)($, { all: () => [] });
  if (!c.length) return null;
  nodes['5. تجهيز السياق'] = c;
  const v = new Function('$', '$input', '$getWorkflowStaticData', valCode)($, { first: () => ({ json: { output: rawOut !== undefined ? rawOut : JSON.stringify(aiOut) } }) }, gsd)[0].json;
  if (v.write === 'order') { const i = orders.findIndex((o) => o['رقم_الطلبية'] === v.row['رقم_الطلبية']); if (i >= 0) Object.assign(orders[i], v.row); else orders.push({ ...v.row }); }
  return v;
}
let ok = 0, bad = 0; const check = (c, m) => { if (c) ok++; else { bad++; console.log('❌', m); } };
let v = run('بشحال الصباط', { reply: 'السنيكرز بـ 6500 دج', action: 'none' });
check(v.write === 'none' && v.reply.includes('6500'), 'plain reply');
v = run('...', { action: 'draft_order', reply: '', order: { product: 'S03', size: '42', color: 'ابيض', wilaya: 'وهران', delivery_type: 'home', name: 'محمد بن علي', phone: '0555 12 34 56', commune: 'بئر الجير' } });
check(v.reply.includes('العنوان'), 'asks address for home: ' + v.reply);
v = run('...', { action: 'draft_order', order: { product: 'S03 سنيكرز جلد', size: '42', color: 'أبيض', wilaya: '31', delivery_type: 'دار', name: 'محمد بن علي', phone: '0555123456', commune: 'بئر الجير', address: 'حي النور رقم 12' } });
check(v.write === 'order' && v.row['المجموع'] === 6500 + 750 && v.row['الولاية'] === 'وهران', 'draft total ' + JSON.stringify(v.row));
console.log(v.reply);
const id1 = v.row['رقم_الطلبية'];
v = run('بدلها لـ 43', { action: 'draft_order', order: { size: '43' } });
check(v.write === 'order' && v.row['رقم_الطلبية'] === id1 && v.row['المقاس'] === '43', 'update same pending id');
v = run('واه أكد', { action: 'confirm_order', reply: '' });
check(v.row['الحالة'] === 'مؤكدة' && v.reply.includes(id1), 'confirm');
v = run('واه', { action: 'confirm_order' });
check(v.write === 'none', 'no double confirm');
v = run('نحب قميص', { action: 'draft_order', order: { product: 'صندالة', size: '40' } });
check(v.write === 'none' && v.reply.includes('ما راهوش متوفر'), 'unavailable');
v = run('ساعة', { action: 'draft_order', order: { product: 'هودي', size: 'M', color: 'رمادي', qty: 2, wilaya: 'الجزائر', delivery_type: 'office', name: 'محمد بن علي', phone: '0555123456', commune: 'باب الزوار' } });
check(v.row && v.row['المجموع'] === 3500 * 2 + 400 && v.row['العنوان'] === '', 'office qty2 ' + (v.row && v.row['المجموع']));
v = run('x', { action: 'draft_order', order: { product: 'V04', size: 'M', color: 'بني', wilaya: 'تمنراست', delivery_type: 'office', name: 'م', phone: '123' } });
check(v.write === 'none' && v.reply.includes('الاسم'), 'bad name');
v = run('x', { action: 'cancel_order' });
check(v.row && v.row['الحالة'] === 'ملغاة', 'cancel');
v = run('نحب نهدر مع واحد', { action: 'handoff', reason: 'يحب يهدر مع المسؤول', reply: '' });
check(v.write === 'handoff' && v.row['السبب'], 'handoff');
// صورة المنتج + إشعار التاجر
v = run('ورّيني S03', { reply: 'هاو السنيكرز 👇 بـ 6500 دج', action: 'none', show_product: 'S03' });
check(/1549298916/.test(v.image_url), 'product image by code ' + v.image_url);
v = run('ورّيني الأبيض', { reply: 'هاو الأبيض 👇', action: 'none', show_product: 'سنيكرز جلد', show_color: 'ابيض' });
check(/1460353581641/.test(v.image_url), 'colour image ' + v.image_url);
v = run('x', { action: 'draft_order', order: { product: 'V04', size: 'M', color: 'بني', wilaya: '16', delivery_type: 'office', name: 'سارة ب', phone: '0661223344', commune: 'القبة' } });
v = run('واه', { action: 'confirm_order' });
check(v.notify.includes('🛒') && v.notify.includes('0661223344'), 'notify on confirm: ' + v.notify);
v = run('واه', { action: 'handoff', reason: 'جملة' });
check(v.notify.includes('🙋'), 'notify handoff');
// المساعد نسى المكتب والبلدية (حالة حقيقية من التجريب): الطلبية الجزئية محفوظة
orders = []; LANG = 'ar';
v = run('نحب نطلب العطر الرجالي، انا في باتنة نستلمو من المكتب', { action: 'draft_order', order: { product: 'V04', size: 'M', color: 'بني', wilaya: 'باتنة', delivery_type: 'office' } });
check(v.write === 'none' && v.reply.includes('الاسم'), 'partial asks name: ' + v.reply);
v = run('محمد بن علي، 0661 22 33 44، بلدية باتنة', { action: 'none', reply: 'اعطيني البلدية والعنوان', order: { product: 'جاكيت بومبر', wilaya: 'باتنة', delivery_type: 'home', name: 'محمد بن علي', phone: '0661 22 33 44' } });
check(v.write === 'order' && v.row['نوع_التوصيل'] === 'مكتب' && v.row['البلدية'] === 'باتنة' && v.row['المجموع'] === 7500 + 450, 'keeps office + commune from text: ' + JSON.stringify(v.row || v.reply));
check(!SDG.drafts['P1'], 'draft cleared after summary');
v = run('حبيت نبدل للدار', { action: 'draft_order', order: { address: 'حي 500 مسكن' } });
check(v.write === 'order' && v.row['نوع_التوصيل'] === 'دار' && !/حبيت/.test(''), 'switch to home (حبيت not misread): ' + JSON.stringify(v.row || v.reply));
// ===== متجر الملابس: مقاس/لون نفد، رمز المنتج، صورة اللون مع الملخص =====
orders = [];
v = run('S01 مقاس 45', { action: 'draft_order', order: { product: 'S01', size: '45', color: 'أحمر' } });
check(v.write === 'none' && /نفد/.test(v.reply) && /40/.test(v.reply), 'sold-out size: ' + v.reply);
v = run('V01 XXL أسود', { action: 'draft_order', order: { product: 'تيشورت قطن بازيك', size: 'XXL', color: 'أسود' } });
check(v.write === 'none' && /نفد/.test(v.reply) && /أبيض/.test(v.reply) && !/أسود،/.test(v.reply.split('كاين')[1] || ''), 'sold-out variant suggests colours: ' + v.reply);
v = run('V01 XL أسود', { action: 'draft_order', order: { product: 'V01', size: 'xl', color: 'اسود', wilaya: '16', delivery_type: 'office', name: 'أمين ك', phone: '0770112233', commune: 'القبة' } });
check(v.write === 'order' && v.row['المنتج'] === 'V01 · تيشورت قطن بازيك' && /1618354691373/.test(v.image_url) && v.row['المجموع'] === 1500 + 400, 'code order + colour photo: ' + JSON.stringify(v.row || v.reply) + v.image_url);
v = run('واه', { action: 'confirm_order' });
check(v.row['الحالة'] === 'مؤكدة', 'confirm code order');
v = run('V03 مقاس 38 أسود', { action: 'draft_order', order: { product: 'سروال جين', size: '38', color: 'أسود' } });
check(/نفد/.test(v.reply) && /أزرق/.test(v.reply), 'jeans 38 black out: ' + v.reply);
const b = new Function('$', '$input', valCode)((n) => ({ first: () => ({ json: { psid: 'P1', products: [], delivery: [], my_orders: [], now: { date: '', time: '' }, store: {} } }) }), { first: () => ({ json: { error: 'x' } }) }, gsd)[0].json;
check(b.reply.includes('ضغط'), 'busy on AI error');

// ===== جديد: فشل القراءة يوقف السياق (ما يتبعثش ردّين) =====
FAIL = 'قراءة المنتجات'; check(run('x', { reply: 'y' }) === null, 'read failure stops pipeline'); FAIL = '';
// JSON فيه سطر جديد خام وسط النص + وسط اسم المفتاح
v = run('ساعة', null, '{"reply": "ماشي\n متوفرة عندنا هذي، بصح كاين ساعة رجالية", "\naction": "none", "show_product": "ساعة رجالية"}');
check(v.reply === 'ماشي متوفرة عندنا هذي، بصح كاين ساعة رجالية' && v.action === 'none', 'raw newline repaired: ' + JSON.stringify(v.reply));
// JSON مكسور كامل: نستخرجو الحقول
v = run('x', null, '{"reply": "مرحبا", "action": "handoff", "reason": "جملة", "order": {"product": "عطر"');
check(v.action === 'handoff' && v.write === 'handoff', 'broken json fields: ' + v.action);
// الفرنسية: أسئلة وملخص بالفرنسية
orders = []; LANG = 'fr';
v = run('Je veux la montre', { action: 'draft_order', order: { product: 'V04', size: 'L', color: 'بني', wilaya: 'Alger', delivery_type: 'domicile' } });
check(/nom et prénom/.test(v.reply), 'fr ask name: ' + v.reply);
v = run('Karim Benali, 0661 22 33 44, Kouba, cité 5 juillet bt 3', { action: 'draft_order', order: { product: 'V04', size: 'L', color: 'بني', wilaya: '16', delivery_type: 'home', name: 'Karim Benali', phone: '0661 22 33 44', commune: 'Kouba', address: 'cité 5 juillet bt 3' } });
check(v.write === 'order' && /Votre commande/.test(v.reply) && /On confirme/.test(v.reply), 'fr summary: ' + v.reply);
// المساعد قال "confirmée" بلا action → نأكدو بصح
v = run('oui', { reply: 'Parfait, votre commande est confirmée ✅', action: 'none' });
check(v.write === 'order' && v.row['الحالة'] === 'مؤكدة' && /confirmée/.test(v.reply), 'fr claim→confirm: ' + v.write);
LANG = 'ar';
// ادعاء تأكيد بلا طلبية خلاص → ما نكذبوش
orders = [];
v = run('واه', { reply: 'تم تأكيد طلبيتك ✅', action: 'none' });
check(v.write === 'none' && !/تم تأكيد/.test(v.reply), 'false confirm claim removed: ' + v.reply);
// ادعاء إلغاء مع طلبية معلقة
run('x', { action: 'draft_order', order: { product: 'V04', size: 'M', color: 'بني', wilaya: '16', delivery_type: 'office', name: 'سارة ب', phone: '0661223344', commune: 'القبة' } });
v = run('ألغيها من فضلك', { reply: 'تم إلغاء طلبيتك', action: 'none' });
check(v.write === 'order' && v.row['الحالة'] === 'ملغاة', 'cancel claim→cancel');
orders = [];
v = run('x', { reply: 'ما فهمتش الصورة، شنو تبغى بالضبط؟ عندنا برشا حوايج، واش تبي تشوف؟', action: 'none' });
check(v.reply === 'ما فهمتش الصورة، واش تحب بالضبط؟ عندنا بزاف حوايج، واش تحب تشوف؟', 'dialect filter: ' + v.reply);
v = run('x', { reply: 'نبيعو صباط شنوع تحب؟ الشنوة', action: 'none' });
check(v.reply.startsWith('نبيعو صباط واش تحب'), 'dialect keeps words: ' + v.reply);
// كشف اللغة (msg_text)
const msgCode = fs.readFileSync(path.join(__dirname, '../src/msg_text.js'), 'utf8');
const MSD = {};
const lang = (text, psid = 'X' + Math.random()) => new Function('$', '$getWorkflowStaticData', msgCode)((n) => ({ first: () => ({ json: { text, kind: 'text', psid } }), isExecuted: false }), () => MSD)[0].json.lang;
check(lang('Bonjour je veux la montre', 'Q1') === 'fr' && lang('Karim Bensalah, 0770 11 22 33', 'Q1') === 'fr', 'lang sticks to conversation (names only)');
check(lang('Karim Bensalah, 0770 11 22 33', 'Q2') === 'ar' && lang('محمد، 0661', 'Q1') === 'ar', 'ambiguous new → ar; arabic switches');
check(lang("Bonjour, c'est combien la livraison pour Oran svp ?") === 'fr', 'lang fr');
check(lang('slm chhal sabat') === 'ar' && lang('wach kayen taille 42') === 'ar', 'arabizi → ar');
check(lang('شحال الصباط') === 'ar' && lang('42') === 'ar', 'lang ar');
console.log(`\n${ok} ✅  ${bad} ❌`);
