// اختبار منطق تجهيز السياق والتحقق بدون n8n
const fs = require('fs'); const path = require('path');
const T = JSON.parse(fs.readFileSync(path.join(__dirname, '../template/sheet_template.json'), 'utf8'));
const LIB = fs.readFileSync(path.join(__dirname, '../src/lib.js'), 'utf8');
const ctxCode = LIB + fs.readFileSync(path.join(__dirname, '../src/context.js'), 'utf8');
const valCode = LIB + fs.readFileSync(path.join(__dirname, '../src/validate.js'), 'utf8');
const guardCode = LIB + fs.readFileSync(path.join(__dirname, '../src/guard.js'), 'utf8');
const rows = (tab) => { const [h, ...r] = T[tab]; return r.map((x) => ({ json: Object.fromEntries(h.map((k, i) => [k, x[i]])) })); };
let orders = [];
let LANG = 'ar'; let FAIL = ''; let MSG = {}; let STATE = null; const SDG = {}; const gsd = () => SDG;
function run(text, aiOut, rawOut) {
  const nodes = {
    '⚙️ الإعدادات': [{ json: { psid: 'P1', timezone: 'Africa/Algiers', ...(STATE ? { state: STATE } : {}) } }], 'رسالة واحدة': [{ json: { psid: 'P1', text } }], '4. نص الرسالة': [{ json: { user_text: text, lang: LANG, ...MSG } }],
    'قراءة إعدادات المتجر': rows('Store'), 'قراءة المنتجات': rows('Products'), 'قراءة أسعار التوصيل': rows('Delivery'),
    'قراءة الطلبيات': orders.length ? orders.map((o) => ({ json: o })) : [{ json: {} }],
  };
  const $ = (n) => ({ all: (b) => (b ? (n === FAIL ? [{ json: { error: '503' } }] : []) : nodes[n]), first: () => nodes[n][0] });
  const c = new Function('$', '$input', ctxCode)($, { all: () => [] });
  if (!c.length) return null;
  nodes['5. تجهيز السياق'] = c;
  const v0 = new Function('$', '$input', '$getWorkflowStaticData', valCode)($, { first: () => ({ json: { output: rawOut !== undefined ? rawOut : JSON.stringify(aiOut) } }) }, gsd)[0].json;
  nodes['6. المساعد الذكي'] = [{ json: { output: rawOut !== undefined ? rawOut : JSON.stringify(aiOut) } }];
  const v = new Function('$', '$input', guardCode)($, { first: () => ({ json: v0 }) })[0].json;
  if (v.write === 'order') { const i = orders.findIndex((o) => o['رقم_الطلبية'] === v.row['رقم_الطلبية']); if (i >= 0) Object.assign(orders[i], v.row); else orders.push({ ...v.row }); }
  return v;
}
let ok = 0, bad = 0; const check = (c, m) => { if (c) ok++; else { bad++; console.log('❌', m); } if (process.env.V) console.log(c ? '✅' : '', m); };
let v = run('بشحال الصباط', { reply: 'السنيكرز بـ 6500 دج', action: 'none' });
check(v.write === 'none' && v.reply.includes('6500'), 'plain reply');
v = run('نحب S03 الأبيض مقاس 42 للدار في وهران', { action: 'draft_order', reply: '', order: { product: 'S03', size: '42', color: 'ابيض', wilaya: 'وهران', delivery_type: 'home', name: 'محمد بن علي', phone: '0555 12 34 56', commune: 'بئر الجير' } });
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
v = run('2 هودي رمادي M للمكتب', { action: 'draft_order', order: { product: 'هودي', size: 'M', color: 'رمادي', qty: 2, wilaya: 'الجزائر', delivery_type: 'office', name: 'محمد بن علي', phone: '0555123456', commune: 'باب الزوار' } });
check(v.row && v.row['المجموع'] === 3500 * 2 + 400 && v.row['العنوان'] === '', 'office qty2 ' + (v.row && v.row['المجموع']));
v = run('جاكيت M', { action: 'draft_order', order: { product: 'V04', size: 'M', color: 'بني', wilaya: 'تمنراست', delivery_type: 'office', name: 'م', phone: '123' } });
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
v = run('V04 مقاس M', { action: 'draft_order', order: { product: 'V04', size: 'M', color: 'بني', wilaya: '16', delivery_type: 'office', name: 'سارة ب', phone: '0661223344', commune: 'القبة' } });
v = run('واه', { action: 'confirm_order' });
check(v.notify.includes('🛒') && v.notify.includes('0661223344'), 'notify on confirm: ' + v.notify);
SDG.handoffs = {};
v = run('واه', { action: 'handoff', reason: 'جملة' });
check(v.notify.includes('🙋'), 'notify handoff');
// المساعد نسى المكتب والبلدية (حالة حقيقية من التجريب): الطلبية الجزئية محفوظة
orders = []; SDG.profiles = {}; SDG.handoffs = {}; LANG = 'ar';
v = run('نحب نطلب العطر الرجالي، انا في باتنة نستلمو من المكتب، جاكيت مقاس M', { action: 'draft_order', order: { product: 'V04', size: 'M', color: 'بني', wilaya: 'باتنة', delivery_type: 'office' } });
check(v.write === 'none' && v.reply.includes('الاسم'), 'partial asks name: ' + v.reply);
v = run('محمد بن علي، 0661 22 33 44، بلدية باتنة', { action: 'none', reply: 'اعطيني البلدية والعنوان', order: { product: 'جاكيت بومبر', wilaya: 'باتنة', delivery_type: 'home', name: 'محمد بن علي', phone: '0661 22 33 44' } });
check(v.write === 'order' && v.row['نوع_التوصيل'] === 'مكتب' && v.row['البلدية'] === 'باتنة' && v.row['المجموع'] === 7500 + 450, 'keeps office + commune from text: ' + JSON.stringify(v.row || v.reply));
check(!SDG.drafts['P1'], 'draft cleared after summary');
v = run('حبيت نبدل للدار', { action: 'draft_order', order: { address: 'حي 500 مسكن' } });
check(v.write === 'order' && v.row['نوع_التوصيل'] === 'دار' && !/حبيت/.test(''), 'switch to home (حبيت not misread): ' + JSON.stringify(v.row || v.reply));
// ===== متجر الملابس: مقاس/لون نفد، رمز المنتج، صورة اللون مع الملخص =====
orders = []; SDG.profiles = {}; SDG.handoffs = {};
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
orders = []; SDG.profiles = {}; SDG.handoffs = {}; LANG = 'fr';
v = run('Je veux la veste taille L', { action: 'draft_order', order: { product: 'V04', size: 'L', color: 'بني', wilaya: 'Alger', delivery_type: 'domicile' } });
check(/nom et prénom/.test(v.reply), 'fr ask name: ' + v.reply);
v = run('Karim Benali, 0661 22 33 44, Kouba, cité 5 juillet bt 3', { action: 'draft_order', order: { product: 'V04', size: 'L', color: 'بني', wilaya: '16', delivery_type: 'home', name: 'Karim Benali', phone: '0661 22 33 44', commune: 'Kouba', address: 'cité 5 juillet bt 3' } });
check(v.write === 'order' && /Votre commande/.test(v.reply) && /On confirme/.test(v.reply), 'fr summary: ' + v.reply);
// المساعد قال "confirmée" بلا action → نأكدو بصح
v = run('oui', { reply: 'Parfait, votre commande est confirmée ✅', action: 'none' });
check(v.write === 'order' && v.row['الحالة'] === 'مؤكدة' && /confirmée/.test(v.reply), 'fr claim→confirm: ' + v.write);
LANG = 'ar';
// ادعاء تأكيد بلا طلبية خلاص → ما نكذبوش
orders = []; SDG.profiles = {}; SDG.handoffs = {};
v = run('واه', { reply: 'تم تأكيد طلبيتك ✅', action: 'none' });
check(v.write === 'none' && !/تم تأكيد/.test(v.reply), 'false confirm claim removed: ' + v.reply);
// ادعاء إلغاء مع طلبية معلقة
run('V04 M', { action: 'draft_order', order: { product: 'V04', size: 'M', color: 'بني', wilaya: '16', delivery_type: 'office', name: 'سارة ب', phone: '0661223344', commune: 'القبة' } });
v = run('ألغيها من فضلك', { reply: 'تم إلغاء طلبيتك', action: 'none' });
check(v.write === 'order' && v.row['الحالة'] === 'ملغاة' && /^لغيتلك الطلبية/.test(v.reply) && !/تم/.test(v.reply), 'cancel claim→cancel: ' + v.reply);
orders = []; SDG.profiles = {}; SDG.handoffs = {};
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

// ===== محادثة حقيقية (8 ديسمبر): مقاس مخترع، "واه" بلا ملخص، المجموع من المساعد =====
SDG.hist = {}; SDG.drafts = {}; LANG = 'ar';
orders = [{ 'رقم_الطلبية': 'DOLD', 'الحالة': 'مؤكدة', 'معرف_المحادثة': 'P1', 'الولاية': 'باتنة', 'الزبون': 'ميدو', 'الهاتف': '0558585858', 'البلدية': 'باتنة', 'المنتج': 'S01 · صباط', 'المجموع': '6350' }];
v = run('جاكيتات ابعثلي نشوف', { reply: 'عندنا جاكيت بومبر شاب بزاف بـ 7,500 دج، قماش مقاوم للريح. نحطلك تشوفو؟', action: 'none', show_product: 'V04' });
check(/شباب بزاف/.test(v.reply) && /هاو تصويرتو/.test(v.reply) && !/نحطلك/.test(v.reply) && /مقاس/.test(v.reply) && /1591047139829/.test(v.image_url), 'photo wording: ' + v.reply);
v = run('واه للدار', { action: 'draft_order', order: { product: 'V04 جاكيت بومبر', size: 'M', color: 'بني', wilaya: 'باتنة', delivery_type: 'home', name: 'ميدو', phone: '0558585858', commune: 'باتنة' } });
check(v.write === 'none' && /مقاس/.test(v.reply) && /M، L، XL/.test(v.reply), 'invented size rejected → asks size: ' + v.reply);
v = run('قولي شحال تجي طوطال', { reply: 'المجموع يجي 8,250 دج. نحطو الطلبية؟', action: 'none', order: { product: 'V04 جاكيت بومبر', size: 'M', wilaya: 'باتنة', delivery_type: 'home' } });
check(v.write === 'none' && /7,500 \+ 750/.test(v.reply) && /8,250 دج/.test(v.reply) && /مقاس/.test(v.reply) && !/8,250 دج\. نحطو/.test(v.reply), 'total question handled by code (full total before size): ' + v.reply);
v = run('ميديوم', { action: 'draft_order', order: { product: 'V04', size: 'M', wilaya: 'باتنة', delivery_type: 'home' } });
check(v.write === 'none' && /العنوان/.test(v.reply), 'size alias ميديوم accepted, asks address: ' + v.reply);
v = run('قولي شحال تجي طوطال', { reply: '', action: 'none' });
check(/7,500 \+ 750/.test(v.reply) && /8,250/.test(v.reply) && /العنوان/.test(v.reply), 'total with delivery from code: ' + v.reply);
v = run('واه', { action: 'confirm_order', reply: 'تم تأكيد الطلبية تاعك بنجاح', order: { product: 'V04 جاكيت بومبر', size: 'M', wilaya: 'باتنة', delivery_type: 'home' } });
check(v.write === 'none' && !/DOLD/.test(v.reply) && /العنوان/.test(v.reply), 'confirm without summary → keeps collecting (no old order): ' + v.reply);
v = run('حي 20 أوت رقم 5', { action: 'draft_order', order: { address: 'حي 20 أوت رقم 5' } });
check(v.write === 'order' && v.row['المقاس'] === 'M' && v.row['المجموع'] === 7500 + 750 && /📋/.test(v.reply), 'summary after address: ' + JSON.stringify(v.row || v.reply));
v = run('واه', { action: 'confirm_order' });
check(v.write === 'order' && v.row['الحالة'] === 'مؤكدة' && orders.some((o) => o['الحالة'] === 'مؤكدة' && o['رقم_الطلبية'] !== 'DOLD'), 'new order confirmed & saved');
v = run('عندكم تيشورت؟', { reply: 'واش راك مهتم بيها؟ تحب نبعثولها لك؟', action: 'none' });
check(/عجبك/.test(v.reply) && /نبعثوهالك/.test(v.reply), 'wording filter: ' + v.reply);
// ===== تجارب حية (9 ديسمبر): ترحيب مكرر، "هاو تصويرتو" فيها كلام زايد =====
SDG.hist = {}; SDG.drafts = {}; orders = []; SDG.profiles = {}; SDG.handoffs = {};
v = run('سلام عليكم', { reply: 'وعليكم السلام خويا، مرحبا بيك. واش راك تحوس؟', action: 'none' });
check(/مرحبا بيك/.test(v.reply), 'first greeting kept: ' + v.reply);
v = run('لبسة', { reply: 'مرحبا بيك، عندنا تيشورتات وجاكيتات. واش تحب تشوف؟', action: 'none' });
check(!/مرحبا/.test(v.reply) && /^عندنا تيشورتات/.test(v.reply), 'no repeated welcome: ' + v.reply);
v = run('جاكيتات', { reply: 'هاو تصويرتو دايما شباب\n، جاكيت بومبر بـ 7,500 دج. واش من مقاس تلبس؟', action: 'none', show_product: 'V04' });
check(v.reply === 'جاكيت بومبر بـ 7,500 دج، هاو تصويرتو 👇 واش من مقاس تلبس؟', 'clean photo phrase: ' + v.reply);
v = run('سنيكرز', { reply: 'هاو تصويرتو 👇 سنيكرز جلد بـ 6,500 دج، واش من مقاس تلبس؟', action: 'none', show_product: 'S03' });
check(/6,500/.test(v.reply) && /سنيكرز جلد/.test(v.reply) && /هاو تصويرتو 👇 واش من مقاس/.test(v.reply), 'photo phrase keeps price: ' + v.reply);
LANG = 'fr'; SDG.hist = {}; SDG.drafts = {};
v = run('Bonjour, vous avez des sneakers en cuir blanc ? c\'est combien', { reply: 'Oui,C\'est le S03 سنيكرز جلد بـ 6,500 دج (كان 7,500). واش من مقاس تلبس؟', action: 'none', show_product: 'S03 · سنيكرز جلد', show_color: 'أبيض' });
check(/6,500 DA/.test(v.reply) && /au lieu de 7,500/.test(v.reply) && /Quelle taille/.test(v.reply) && !/واش|دج|كان/.test(v.reply), 'French reply rebuilt (no Arabic sentence): ' + v.reply);
LANG = 'ar';
SDG.hist = {}; SDG.drafts = {}; orders = []; SDG.profiles = {}; SDG.handoffs = {};
v = run('نحب نطلب تيشورت V01 كحلة مقاس XXL', { reply: 'خويا العزيز، التيشورت راهو نفد. تحب نزيدو نشوفو لون واحد آخر؟', action: 'none', order: { product: 'V01 · تيشورت قطن بازيك', size: 'XXL', color: 'أسود' } });
check(v.write === 'none' && /نفد/.test(v.reply) && /في مقاس XXL كاين/.test(v.reply) && !/العزيز/.test(v.reply), 'buy intent → code handles sold-out with exact alternatives: ' + v.reply);
SDG.hist = {}; SDG.drafts = {}; orders = []; SDG.profiles = {}; SDG.handoffs = {};
v = run('نحب نطلب تيشورت V01 كحلة مقاس XXL', { reply: 'مرحبا بيك خويا، تيشورت V01 نفد، تحب نقترح عليك لون واحد آخر؟', action: 'none', order: { product: '', size: '', color: '' } });
check(v.write === 'none' && /XXL أسود نفد/.test(v.reply) && /في مقاس XXL كاين/.test(v.reply), 'buy intent with empty order → product/size/colour from text: ' + v.reply);
SDG.drafts = {}; SDG.hist = {};
v = run('طولي 1.80 ووزني 80 كيلو واش من مقاس ناخذ في الهودي', { reply: 'مقاس L يجيك مريح. تحب رمادي ولا أبيض؟', action: 'none', order: { product: 'V05 هودي (سويت)', size: 'L' } });
check(v.write === 'none' && /مقاس L يجيك/.test(v.reply), 'size advice question is not a buy order: ' + v.reply);

// ===== محادثة حقيقية (طاهر): 40 بالكلام، "البوني"، والمساعد يبدّل 40 → 41 =====
SDG.drafts = {}; SDG.hist = {}; orders = []; SDG.profiles = {}; SDG.handoffs = {}; LANG = 'ar';
const O = (x) => ({ product: 'S03 · سنيكرز جلد', qty: 1, wilaya: 'الجزائر', delivery_type: 'home', name: 'طاهر', commune: 'بئر خادم', address: 'بئر خادم', ...x });
v = run('🎤 (رسالة صوتية من الزبون): صحاية بعثلي الكولار البوني الاسم نتاعي طاهر من ولاية الجزائر على الحي الخادم', { action: 'draft_order', reply: '', order: O({ size: '', color: 'بني' }) });
check(/مقاس/.test(v.reply) && !/لون/.test(v.reply), 'البوني = بني, asks size only: ' + v.reply);
v = run('🎤 (رسالة صوتية من الزبون): ربعي ربعين يا خويا ربعين بزاف لي انا صاي ربعين وشحال قولي شحال توصيل', { action: 'draft_order', reply: '', order: O({ size: '40', color: 'بني' }) });
check(/40 بني نفد/.test(v.reply) && /أبيض/.test(v.reply) && /41/.test(v.reply) && /7,100/.test(v.reply), 'ربعين = 40 → sold out with both choices + total: ' + v.reply);
v = run('🎤 (رسالة صوتية من الزبون): يا 40', { action: 'draft_order', reply: '', order: O({ size: '41', color: 'بني' }) });
check(/40 بني نفد/.test(v.reply) && !/واش من مقاس/.test(v.reply), 'AI said 41 but customer said 40: ' + v.reply);
v = run('الأبيض', { action: 'draft_order', reply: '', order: O({ size: '', color: 'أبيض' }) });
check(/الهاتف|رقم/.test(v.reply) && !/واش من مقاس/.test(v.reply), 'keeps 40 from before, white ok → asks phone: ' + v.reply);
v = run('quarante-deux', { reply: 'ok', action: 'none' });
check(SDG.hist.P1.x.slice(-1)[0] === '42', 'French number words: ' + SDG.hist.P1.x.slice(-1)[0]);

// ===== التأكيد بعد الملخص: الكود يفهم "ناكد/نعم/صاي/ouais..." حتى إذا المساعد ما فهمش =====
const mkPending = () => { SDG.drafts = {}; SDG.hist = {}; orders = []; SDG.profiles = {}; SDG.handoffs = {}; LANG = 'ar';
  return run('S03 أبيض 42 للدار في وهران، محمد بن علي 0555123456 بلدية بئر الجير حي النور 12', { action: 'draft_order', order: { product: 'S03', size: '42', color: 'أبيض', wilaya: 'وهران', delivery_type: 'home', name: 'محمد بن علي', phone: '0555123456', commune: 'بئر الجير', address: 'حي النور 12' } }); };
for (const [txt, ai, want] of [
  ['ناكد', { action: 'none', reply: 'واش تحب نزيدك؟' }, true],
  ['نعم', { action: 'none', reply: 'مليح' }, true],
  ['🎤 (رسالة صوتية من الزبون): واه ناكدها خويا', { action: 'none', reply: '' }, true],
  ['صاي أكدها', { action: 'draft_order', order: { product: 'S03', size: '42', color: 'أبيض' } }, true],
  ["ouais c'est bon", { action: 'none', reply: 'ok' }, true],
  ['ماشي مشكل', { action: 'none', reply: '' }, true],
  ['لا استنى', { action: 'confirm_order', reply: 'تم تأكيد الطلبية' }, false],
  ['لا بدلها لـ 43', { action: 'draft_order', order: { size: '43' } }, false],
  ['نعم بصح بدّل المقاس 43', { action: 'draft_order', order: { size: '43' } }, false],
  ['ألغيها', { action: 'cancel_order' }, false],
]) {
  mkPending();
  v = run(txt, ai);
  const ok1 = want ? (v.action === 'confirm_order' && v.row && v.row['الحالة'] === 'مؤكدة' && /🛒/.test(v.notify)) : v.action !== 'confirm_order';
  check(ok1, `confirm "${txt}" → ${v.action} ${v.reply.slice(0, 60)}`);
}
// صياغة: كلمات فصحى/غريبة تتبدّل
SDG.hist = {}; SDG.drafts = {}; orders = []; SDG.profiles = {}; SDG.handoffs = {};
v = run('S03 بني 40', { action: 'none', reply: 'هل تريد مقاس آخر؟ S03 بني مقاس 40 خلاص كلياً من السلعة. واش يساعدك؟' });
check(!/هل|تريد|خلاص كلياً|يساعدك/.test(v.reply) && /نفد/.test(v.reply) && /يناسبك/.test(v.reply), 'Darja wording: ' + v.reply);

// ===== محادثة حقيقية (9 ديسمبر): سؤال وسط الطلبية، تكرار نفس السؤال، "لدار" تضيع =====
SDG.hist = {}; SDG.drafts = {}; SDG.lastq = {}; orders = []; SDG.profiles = {}; SDG.handoffs = {}; LANG = 'ar';
const say = (t, ai) => { const r = run(t, ai); SDG.lastq.P1 = { q: r.reply, t: Date.now() }; return r; };
const S02 = { product: 'S02 · صباط سكيت كلاسيك', size: '40', color: 'أسود' };
say('خويا خصني صباط رياضي مقياس 40 للون اسود', { action: 'none', reply: 'كاين S02 صباط سكيت كلاسيك بـ 4,800 دج. واش قلت؟' });
v = say('عجبني هذا', { action: 'draft_order', order: S02 });
check(/ولاية/.test(v.reply), 'asks wilaya: ' + v.reply);
v = say('وهران usto', { action: 'draft_order', order: { ...S02, wilaya: 'وهران', commune: 'الأسطو' } });
check(/للمكتب/.test(v.reply) && /للدار/.test(v.reply), 'asks office/home: ' + v.reply);
v = say('ايسطو', { action: 'draft_order', order: { ...S02, wilaya: 'وهران', commune: 'الأسطو' } });
check(/^باش نكملو الطلبية/.test(v.reply), 'same question not repeated like a robot: ' + v.reply);
v = say('لا لمكتب', { action: 'draft_order', order: { ...S02, wilaya: 'وهران', commune: 'الأسطو', delivery_type: 'office' } });
check(/الاسم/.test(v.reply), 'office → asks name: ' + v.reply);
v = say('واش من مكتب', { action: 'draft_order', reply: 'نبعثوها لمكتب شركة التوصيل في الأسطو، الموزع يعيطلك قبل.', order: { ...S02, wilaya: 'وهران', commune: 'الأسطو', delivery_type: 'office' } });
check(/مكتب شركة التوصيل/.test(v.reply) && /الاسم/.test(v.reply), 'answers the question then asks name: ' + v.reply);
v = say('لدار', { action: 'draft_order', order: { ...S02, wilaya: 'وهران', commune: 'الأسطو', delivery_type: 'office' } });
check(/الاسم/.test(v.reply) && SDG.drafts.P1.o.dtype === 'home', 'switch to home kept: ' + v.reply);
v = say('اسم قتلك حمداوي اللقب هواوي رقم 0567983456', { action: 'draft_order', order: { ...S02, wilaya: 'وهران', commune: 'الأسطو', delivery_type: 'office', name: 'حمداوي هواوي', phone: '0567983456' } });
check(v.write === 'none' && /العنوان/.test(v.reply), 'home → asks address (not office summary): ' + v.reply);
v = say('حي 500 مسكن', { action: 'draft_order', order: { ...S02, wilaya: 'وهران', commune: 'الأسطو', delivery_type: 'office', name: 'حمداوي هواوي', phone: '0567983456', address: 'حي 500 مسكن' } });
check(v.write === 'order' && v.row['نوع_التوصيل'] === 'دار' && v.row['سعر_التوصيل'] === 750 && /للدار/.test(v.reply), 'summary home 750: ' + JSON.stringify(v.row || v.reply));
check(v.state && v.state.profile && v.state.profile.phone === '0567983456', 'state returned for Postgres');
// التحويل للمسؤول: مرة وحدة برك في 30 دقيقة
SDG.handoffs = {};
v = run('كيسموه المسؤول تاعك', { action: 'handoff', reason: 'يسقسي على اسم المسؤول', reply: '' });
check(v.write === 'handoff', 'first handoff written');
v = run('ما اسمه', { action: 'handoff', reason: 'اسم المسؤول', reply: 'راني وصلتلو كل كلامك ودرك يتواصل معاك.' });
check(v.write === 'none' && !v.notify && /على بالي/.test(v.reply), 'second handoff not spammed: ' + v.reply);
// بعد الإلغاء: المعلومات تبقى (ما يعاودش يسقسي على الولاية)
SDG.drafts = {}; SDG.profiles = {}; orders = [];
run('نحب S02 40 أسود وهران', { action: 'draft_order', order: { ...S02, wilaya: 'وهران', commune: 'الأسطو', name: 'حمداوي هواوي', phone: '0567983456' } });
run('نأنيلي كوموند', { action: 'cancel_order' });
v = run('أكدولي الطلبية', { action: 'draft_order', order: S02 });
check(!/ولاية/.test(v.reply) && /للمكتب/.test(v.reply), 'after cancel keeps wilaya: ' + v.reply);
// 🛡️ حارس الردود
SDG.drafts = {}; orders = [];
v = run('التوصيل بشحال؟', { reply: 'مرحبا خويا، التوصيل مجاني لكل الولايات! واش من مقاس تلبس؟', action: 'none' });
check(!/مجاني لكل/.test(v.reply) && /ماشي مجاني/.test(v.reply) && /مقاس/.test(v.reply) && v.guard.includes('free_delivery'), 'guard: free delivery corrected: ' + v.reply);
v = run('شحال S02؟', { reply: 'S02 صباط سكيت كلاسيك بـ 3,500 دج، يجي مليح.', action: 'none' });
check(/4,800 دج/.test(v.reply) && !/3,500/.test(v.reply), 'guard: wrong product price fixed: ' + v.reply);
v = run('عندكم شاشية؟', { reply: 'كاين شاشية صوف بـ 2,100 دج.\nواش من لون؟', action: 'none' });
check(!/2,100/.test(v.reply) && /لون/.test(v.reply) && v.guard.includes('unknown_price'), 'guard: invented price dropped: ' + v.reply);
v = run('شحال S02؟', { reply: 'S02 بـ 4,800 دج.', action: 'none' });
check(v.reply === 'S02 بـ 4,800 دج.' && !v.guard, 'guard: correct price untouched');
v = run('شحال 2 حبات S02 للمكتب؟', { reply: 'S02: 9,600 + 400 توصيل للمكتب = 10,000 دج.', action: 'none' });
check(/9,600/.test(v.reply) && /10,000/.test(v.reply) && !v.guard, 'guard: qty totals untouched: ' + v.reply);

// ===== مهارات "كيما الإنسان" =====
{
  orders = []; SDG.profiles = {}; SDG.handoffs = {}; SDG.drafts = {}; SDG.hist = {}; LANG = 'ar';
  run('السلام', { reply: 'وعليكم السلام', action: 'none' });
  run('عندكم S02 مقاس 42؟', { reply: 'كاين', action: 'none' });
  let h = run('عندكم ضمان؟', { action: 'handoff', reason: 'ضمان', reply: '' });
  check(/خليني نتأكد ونرجعلك/.test(h.reply) && !/المسؤول/.test(h.reply), 'human "I don\'t know": ' + h.reply);
  check(/— ملخص —/.test(h.notify) && /💬 قبل/.test(h.notify) && /S02/i.test(h.notify), 'handoff summary in telegram: ' + h.notify);
  SDG.handoffs = {};
  MSG = { kind: 'text', emoji: false };
  h = run('كاين؟', { reply: 'واه كاين 👍 مرحبا بيك 🙏 واش من مقاس؟ 😊', action: 'none' });
  check((h.reply.match(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu) || []).length === 1, 'max one emoji when customer uses none: ' + h.reply);
  MSG = { kind: 'text', reaction: '👍', reaction_only: true };
  h = run('(الزبون دار 👍)', { reply: 'يعطيك الصحة خويا، إذا حبيت تشوف موديلات أخرى راني هنا ونعاونك', action: 'none' });
  check(h.reply === 'مرحبا بيك 🙏', 'reaction only → short reply: ' + h.reply);
  MSG = { script: 'lat', words: 3, kind: 'text' };
  STATE = { hist: { t: Date.now() - 3 * 864e5, x: ['salam'] }, profile: { name: 'عبد القادر بن علي', wilaya: 'وهران', commune: 'السانية', phone: '0555000000' } };
  const nodesC = { '⚙️ الإعدادات': [{ json: { psid: 'P9', timezone: 'Africa/Algiers', state: STATE } }], '4. نص الرسالة': [{ json: { user_text: 'slm khoya kayen?', lang: 'ar', ...MSG } }],
    'قراءة إعدادات المتجر': rows('Store'), 'قراءة المنتجات': rows('Products'), 'قراءة أسعار التوصيل': rows('Delivery'), 'قراءة الطلبيات': [{ json: {} }] };
  const cc = new Function('$', '$input', ctxCode)((n) => ({ all: (b) => (b ? [] : nodesC[n]), first: () => nodesC[n][0] }), { all: () => [] })[0].json;
  check(/عربيزي/.test(cc.context) && /طول الرد/.test(cc.context) && /رجع بعد 3 يوم/.test(cc.context) && /عبد/.test(cc.context) && /السانية/.test(cc.context), 'context: arabizi + short + returning customer');
  MSG = {}; STATE = null;
  // 4. نص الرسالة: 👍 على الملخص = واه، عربيزي، رد على رسالة
  const SHIM = fs.readFileSync(path.join(__dirname, '../src/state_shim.js'), 'utf8');
  const mt = (m3) => new Function('$', SHIM + fs.readFileSync(path.join(__dirname, '../src/msg_text.js'), 'utf8'))((n) => ({ first: () => ({ json: n === '3. نوع المحتوى' ? m3 : {} }), isExecuted: false }))[0].json;
  let r = mt({ psid: 'P1', kind: 'text', text: '👍', reaction: '👍', reply_text: '📋 الطلبية تاعك: ... نأكدو؟', state: {} });
  check(/^واه/.test(r.user_text) && !r.reaction_only, '👍 on summary = yes: ' + r.user_text);
  r = mt({ psid: 'P1', kind: 'text', text: '❤️', reaction: '❤️', reply_text: 'مرحبا بيك خويا', state: {} });
  check(r.reaction_only && /دار ❤️/.test(r.user_text), 'reaction on normal msg: ' + r.user_text);
  r = mt({ psid: 'P1', kind: 'text', text: 'slm khoya chhal hadi', state: {} });
  check(r.script === 'lat' && r.words === 4 && !r.emoji, 'arabizi detected: ' + JSON.stringify({ s: r.script, w: r.words }));
  r = mt({ psid: 'P1', kind: 'text', text: 'Mohamed Ali', state: {} });
  check(r.script === 'ar', 'plain latin name is not arabizi');
  r = mt({ psid: 'P1', kind: 'text', text: 'هذي', reply_text: 'كاين الأبيض والكحل', state: {} });
  check(/راهو يرد على رسالتك: «كاين الأبيض والكحل»/.test(r.user_text), 'swipe reply context: ' + r.user_text);
  // 1. فرز الرسائل: echo بوت/إنسان/أوتوماتيكي، تفاعل، رد
  const sp = (msgs) => new Function('$input', fs.readFileSync(path.join(__dirname, '../src/split_messages.js'), 'utf8'))({ all: () => [{ json: { body: { entry: [{ id: 'PG', messaging: msgs }] } } }] }).map((x) => x.json);
  const o = sp([
    { sender: { id: 'PG' }, recipient: { id: 'C1' }, message: { is_echo: true, mid: 'e1', text: 'سلام', metadata: 'bot' } },
    { sender: { id: 'PG' }, recipient: { id: 'C1' }, message: { is_echo: true, mid: 'e2', text: 'واه كاين خويا', app_id: 263902037430900 } },
    { sender: { id: 'PG' }, recipient: { id: 'C2' }, message: { is_echo: true, mid: 'e3', text: 'مرحبًا، نشكرك على تواصلك معنا.' } },
    { sender: { id: 'C1' }, recipient: { id: 'PG' }, timestamp: 5, reaction: { mid: 'e1', action: 'react', emoji: '👍', reaction: 'like' } },
    { sender: { id: 'C1' }, recipient: { id: 'PG' }, timestamp: 6, reaction: { mid: 'e1', action: 'react', emoji: '😡', reaction: 'angry' } },
    { sender: { id: 'C1' }, recipient: { id: 'PG' }, message: { mid: 'm9', text: 'هذي', reply_to: { mid: 'e2' } } },
  ]);
  check(o.length === 4 && o[0].echo === 'bot' && o[1].echo === 'human' && o[1].psid === 'C1' && o[2].reaction === '👍' && o[2].reply_to === 'e1' && o[3].reply_to === 'e2', 'split: echoes/reactions/replies ' + JSON.stringify(o.map((x) => x.echo || x.reaction || x.reply_to)));
}

// 🎓 التدريب / 📚 الأسلوب / 🔁 المتابعة / 📞 قائمة الاتصال
{
  const code = (f) => fs.readFileSync(path.join(__dirname, '../src/' + f), 'utf8');
  const exec = (f, nodesMap, input) => new Function('$', '$input', code(f))((n) => ({ first: () => (nodesMap[n] || [])[0], all: () => nodesMap[n] || [] }), { first: () => input[0], all: () => input });
  const PAGE = '111'; const msg = (from, t, i) => ({ message: t, from: { id: from }, created_time: '2026-01-0' + i });
  const conv = (u) => ({ participants: { data: [{ id: PAGE }, { id: u }] }, messages: { data: [
    msg(PAGE, 'هاو تصويرتو 👇', 5), msg(PAGE, 'مرحبا بيك خويا 🌹 كاين، تحب مقاس؟', 4), msg(u, 'السلام عندكم S02؟', 3), msg(PAGE, 'بصحتك خويا 🙏', 2), msg(u, 'يعطيك الصحة', 1)] } });
  let r = exec('train_prep.js', {}, [{ json: { data: ['u1', 'u2', 'u3', 'u4'].map(conv) } }])[0].json;
  check(r.convs === 4 && r.owner_msgs === 8 && r.bot_skipped === 4 && r.enough && /صاحب المتجر: مرحبا بيك خويا/.test(r.text) && !/هاو تصويرتو/.test(r.text) && /زبون: السلام/.test(r.text), 'train_prep: ' + JSON.stringify({ ...r, text: r.text.slice(0, 80) }));
  check(!exec('train_prep.js', {}, [{ json: { data: [conv('u1')] } }])[0].json.enough, 'train_prep: not enough');
  {
    const aiConv = { participants: { data: [{ id: PAGE }, { id: 'u9' }] }, messages: { data: [msg(PAGE, 'سنيكرز بـ 6,500 دج. نحطو الطلبية؟', 2), msg('u9', 'شحال؟', 1)] } };
    const autoConv = { participants: { data: [{ id: PAGE }, { id: 'u8' }] }, messages: { data: [msg(PAGE, 'متوسط ختي', 3), msg(PAGE, 'مرحبًا، نشكرك على تواصلك معنا.', 2), msg('u8', 'هل يمكنني الدردشة مع شخص ما؟', 1), msg('u8', 'القطيفة رقيقة؟', 1)] } };
    const r2 = exec('train_prep.js', {}, [{ json: { data: ['u1', 'u2', 'u3'].map(conv).concat([aiConv, autoConv]) } }])[0].json;
    check(r2.ai_convs === 1 && r2.convs === 4 && !/6,500/.test(r2.text) && !/نشكرك|الدردشة مع شخص/.test(r2.text) && /متوسط ختي/.test(r2.text), 'train_prep: AI convs + FB auto replies removed ' + JSON.stringify({ ...r2, text: '' }));
  }
  {
    const refCode = 'const REF = ' + fs.readFileSync(path.join(__dirname, '../src/ref_convs.json'), 'utf8') + ';\n' + code('train_prep.js');
    const r3 = new Function('$', '$input', refCode)(() => ({}), { first: () => ({ json: { data: [] } }) })[0].json;
    check(r3.ref_convs >= 50 && r3.enough && r3.convs === 0 && /بائع: /.test(r3.text) && /ثانياً/.test(r3.text) && !/أولاً/.test(r3.text), 'train_prep: reference convs alone are enough ' + r3.ref_convs);
    const refs = JSON.parse(fs.readFileSync(path.join(__dirname, '../src/ref_convs.json'), 'utf8'));
    check(refs.every((c) => Array.isArray(c) && c.length >= 1 && c.every((l) => /^[زب]: /.test(l))) && !refs.flat().some((l) => /0[567]\d{8}|تخفيض\]/.test(l)), 'ref_convs: format ok, no phones/discount promises');
  }
  {
    const convB = { participants: { data: [{ id: PAGE }, { id: 'u7' }] }, messages: { data: [
      { id: 'b1', message: 'سنيكرز بـ 6,500 دج. نحطو الطلبية؟', from: { id: PAGE } }, { id: 'h1', message: 'واه خويا كاين، تجي تشوفها', from: { id: PAGE } }, { id: 'c1', message: 'شحال؟', from: { id: 'u7' } }] } };
    const rb = new Function('$', '$input', code('train_prep.js'))((n) => ({ first: () => (n === '🎓 محادثات الصفحة' ? { json: { data: ['u1', 'u2', 'u3'].map(conv).concat([convB]) } } : undefined) }), { first: () => ({ json: { mids: ['b1'] } }) })[0].json;
    check(rb.convs === 4 && rb.ai_convs === 0 && !/6,500/.test(rb.text) && /تجي تشوفها/.test(rb.text), 'train_prep: recorded bot msgs skipped, owner reply kept ' + JSON.stringify({ ...rb, text: '' }));
  }
  const g = { candidates: [{ content: { parts: [{ text: '```json\n' + JSON.stringify({ style: 'يسلم بـ«مرحبا بيك خويا» ويستعمل 🌹. السعر 4,800 دج.', phrases: ['مرحبا بيك خويا', 'عيطلي 0555123456'], faq: [{ q: 'شحال S02؟', a: 'بـ 4800 دج خويا' }, { q: 'توصلو لوهران؟', a: 'واه نوصلو لكل الولايات' }], avoid: ['حضرتك'] }) + '\n```' }] } }] };
  r = exec('train_save.js', { '🎓 تجهيز المحادثات': [{ json: { convs: 4, owner_msgs: 8 } }] }, [{ json: g }])[0].json;
  check(r.ok && /مرحبا بيك خويا/.test(r.style) && !/4,?800/.test(r.style) && !/0555/.test(r.style) && /توصلو لوهران/.test(r.style) && r.faq === 2, 'train_save: ' + r.style);
  check(!exec('train_save.js', { '🎓 تجهيز المحادثات': [{ json: {} }] }, [{ json: { candidates: [] } }])[0].json.ok, 'train_save: empty');
  {
    const bad = '{"style": "يهدر بالدارجة وينادي خويا", "phrases": ["مرحبا بيك خويا", "راني هنا"], "faq": [{"q": "وين المحل؟", "a": "مرحبا بيك تشرفنا"}, "q": "كيفاش نخلص؟", "a": "عند الاستلام"}, "q": "توصلو؟", "a": "نعم للمكتب ولا للدار"}], "avoid": ["الفصحى"]}';
    const rb = exec('train_save.js', { '🎓 تجهيز المحادثات': [{ json: { convs: 4, owner_msgs: 8 } }] }, [{ json: { candidates: [{ content: { parts: [{ text: bad }] } }] } }])[0].json;
    check(rb.ok && rb.faq === 3 && rb.phrases === 2 && /الفصحى/.test(rb.style), 'train_save: broken faq JSON repaired ' + JSON.stringify(rb));
    const worse = '{"style": "يهدر بالدارجة وينادي خويا ويختم بمرحبا", "phrases": ["مرحبا بيك"], "faq": [{"q": "وين؟", "a": "هنا"} "q": "شحال؟" "a": "من الجدول"}]';
    const rw = exec('train_save.js', { '🎓 تجهيز المحادثات': [{ json: { convs: 4, owner_msgs: 8 } }] }, [{ json: { candidates: [{ content: { parts: [{ text: worse }] } }] } }])[0].json;
    check(rw.ok && rw.phrases === 1 && rw.faq >= 1, 'train_save: field-by-field fallback ' + JSON.stringify(rw));
  }
  r = exec('style_merge.js', { '5. تجهيز السياق': [{ json: { context: 'CTX', user_text: 'x' } }] }, [{ json: { style: '- طريقة الهدرة: قصيرة' } }])[0].json;
  check(r.user_text === 'x' && /^CTX\n\n## أسلوب صاحب المتجر/.test(r.context) && /قصيرة/.test(r.context), 'style_merge adds style');
  r = exec('style_merge.js', { '5. تجهيز السياق': [{ json: { context: 'CTX' } }] }, [{ json: { error: 'relation "bot_kb" does not exist' } }])[0].json;
  check(r.context === 'CTX', 'style_merge: no table → unchanged');
  // 🧠 موديل المحادثة اللي باقيلو حصة اليوم
  check(r.chat_model === 'gemini-3.5-flash', 'model pick: DB error → default primary');
  r = exec('style_merge.js', { '5. تجهيز السياق': [{ json: { context: 'CTX' } }] }, [{ json: { style: null, chat_model: 'gemini-3-flash-preview' } }])[0].json;
  check(r.chat_model === 'gemini-3-flash-preview' && r.context === 'CTX', 'model pick: passes chosen model, no style → unchanged');
  r = exec('style_merge.js', { '5. تجهيز السياق': [{ json: { context: 'CTX' } }] }, [{ json: { chat_model: "x'; drop" } }])[0].json;
  check(r.chat_model === 'gemini-3.5-flash', 'model pick: junk value → default');
  {
    const wf = JSON.parse(require('fs').readFileSync(require('path').join(__dirname, '..', 'workflow.json'), 'utf8'));
    const g = (n) => wf.nodes.find((x) => x.name === n);
    check(/chat_model/.test(g('Gemini (أساسي)').parameters.modelName) && /gemini-3\.5-flash-lite/.test(g('Gemini Lite (احتياطي)').parameters.modelName), 'model pick: primary is dynamic, fallback stays lite');
    const q = g('📚 أسلوب صاحب المتجر').parameters.query;
    const nx = (n, i = 0) => ((wf.connections[n] || {}).main || [])[i]?.map((c) => c.node) || [];
    check(nx('7. التحقق من الرد').join() === '🛡️ حارس الردود,🧠 الموديل فشل؟' && nx('🧠 الموديل فشل؟')[0] === '🧠 نخليوه ساعة' && !nx('🧠 الموديل فشل؟', 1).length, 'model pick: failure marks model, main path untouched');
    check(/isExecuted/.test(JSON.stringify(g('🧠 الموديل فشل؟').parameters)) && /skip_until/.test(g('🧠 نخليوه ساعة').parameters.query) && /skip_until/.test(q) && g('🧠 نخليوه ساعة').onError === 'continueRegularOutput', 'model pick: skip for an hour after failure');
    check(/gemini-3\.5-flash', \d+, 1\)/.test(q) && /gemini-3-flash-preview', \d+, 2\)/.test(q) && /AS style/.test(q) && /America\/Los_Angeles/.test(q), 'model pick: SQL orders models and keeps style');
  }
  const st = (o) => ({ json: { psid: 'P9', state: JSON.stringify(o) } });
  let f = exec('followup.js', {}, [st({ draft: { o: { product: 'S02 · صباط سكيت كلاسيك' } }, lastq: 'واش من مقاس؟' }), st({ lastq: '📋 ملخص الطلبية\nنأكدو الطلبية؟', lang: 'fr' }), st({ lastq: 'سلام' })]);
  check(f.length === 2 && /مازال حاب صباط سكيت كلاسيك؟/.test(f[0].json.text) && f[0].json.kind === 'draft' && f[1].json.kind === 'pending' && /confirmation/.test(f[1].json.text), 'followup: ' + f.map((x) => x.json.text).join(' | '));
  const rows = [{ json: { psid: '1', state: { t: 1796856255099, fu_kind: 'draft', draft: { o: { product: 'S02 · صباط سكيت كلاسيك', wilaya: 'وهران', phone: '0555123456' } } } } }, { json: { psid: '2', state: { fu_kind: 'pending', profile: { phone: '0666000000' } } } }];
  f = exec('call_list.js', { '📞 زبائن ما ردوش': rows }, [{ json: { first_name: 'Abd', last_name: 'Kader' } }, { json: { error: 'x' } }])[0].json;
  check(f.ids.join() === '1,2' && /Abd Kader — 📞 0555123456/.test(f.text) && /طلبية تستنى التأكيد/.test(f.text) && /وهران/.test(f.text), 'call_list: ' + f.text);
  check(exec('call_list.js', { '📞 زبائن ما ردوش': [] }, []).length === 0, 'call_list: empty');
}

// تعديل طلبية مؤكدة: نفس الرقم + "تمام بدلتها" + إشعار تعديل (ماشي طلبية جديدة)
{
  orders = []; LANG = 'ar'; FAIL = ''; MSG = {}; STATE = null; for (const k of Object.keys(SDG)) delete SDG[k];
  const full = { product: 'S03 سنيكرز جلد', color: 'أبيض', wilaya: 'وهران', delivery_type: 'home', name: 'أحمد بن يوسف', phone: '0555123456', commune: 'بئر الجير', address: 'حي النور عمارة 5' };
  let v = run('بالأبيض مقاس 42', { action: 'draft_order', order: { product: 'S03', size: '42', color: 'أبيض', wilaya: 'وهران', delivery_type: 'home' } });
  v = run('استنى، بدلها 43 خير', { action: 'draft_order', order: { product: 'S03', size: '43', color: 'أبيض', wilaya: 'وهران', delivery_type: 'home' } });
  check(/^تمام، بدلتها: المقاس 43/.test(v.reply) && /الاسم/.test(v.reply), 'ack size change while collecting: ' + v.reply);
  v = run('أحمد بن يوسف 0555123456 بئر الجير حي النور عمارة 5', { action: 'draft_order', order: { ...full, size: '43' } });
  const id0 = v.row['رقم_الطلبية'];
  v = run('واه أكدها', { action: 'confirm_order' });
  check(v.row['الحالة'] === 'مؤكدة' && orders.length === 1, 'confirmed first');
  v = run('استنى، بدلها 42 خير', { action: 'none', reply: 'تمام خويا بدلتها' });
  check(v.write === 'order' && v.row['رقم_الطلبية'] === id0 && v.row['المقاس'] === '42' && /تعديل: المقاس 43 → 42/.test(v.row['ملاحظات']), 'modify confirmed keeps id: ' + JSON.stringify(v.row));
  check(/^تمام، بدلتها: المقاس 42/.test(v.reply) && /✏️ طلبيتك بعد التعديل/.test(v.reply) && orders.length === 1, 'modify summary: ' + v.reply);
  v = run('واه باينة هذي', { action: 'confirm_order' });
  check(v.row['رقم_الطلبية'] === id0 && /✏️ الزبون عدّل الطلبية/.test(v.notify) && /المقاس 43 → 42/.test(v.notify) && /التعديل/.test(v.reply) && orders.length === 1, 'modify notify: ' + v.notify);
  // «نحب نبدل» بلا ما يقول واش (عدة صيغ): ما نبعثوش نفس الطلبية كأنها تبدلت، نسقسيو واش يبدّل؛ ومن بعد القيمة الجديدة تتطبق
  for (const [t, ai] of [['باغي نبدل', { action: 'none', reply: 'واش حبيت تبدّل بالضبط؟' }], ['نحب نغير الطلبية', { action: 'draft_order', order: {} }], ['je veux modifier', { action: 'none', reply: '' }], ['بدلها', { action: 'confirm_order' }]]) {
    for (const k of Object.keys(SDG)) if (k !== 'orders') delete SDG[k];
    const n0 = orders.length; const st0 = orders.find((o) => o['رقم_الطلبية'] === id0)['الحالة'];
    v = run(t, ai);
    check(v.write === 'none' && /واش تحب تبدّل في الطلبية/.test(v.reply) && !/بعد التعديل|📋/.test(v.reply) && orders.length === n0 && orders.find((o) => o['رقم_الطلبية'] === id0)['الحالة'] === st0 && v.state.draft.o.mod_of === id0, `modify w/o value asks what (${t}): ` + v.reply);
  }
  SDG.drafts = { P1: v.state.draft }; // الحالة تتحفظ في Postgres وترجع في الرسالة الجاية
  v = run('مقاس 44', { action: 'none', reply: '' }); // حتى كي المساعد ما يفهمش
  check(v.write === 'order' && v.row['رقم_الطلبية'] === id0 && v.row['المقاس'] === '44' && /المقاس 42 → 44/.test(v.row['ملاحظات']) && !/بلا تبديل/.test(v.row['ملاحظات']), 'modify after asking applies value: ' + JSON.stringify(v.row));
  // الحارس ما يمسّش ملخص التعديل ✏️ (الإيموجي 👤 📍 💵 يبقاو) حتى كي الزبون ما يستعملش الإيموجي
  { const m0 = MSG; MSG = { kind: 'text', emoji: false, script: 'ar' }; v = run('واه بصح بدلها 43', { action: 'draft_order', order: { size: '43' } }); MSG = m0;
    check(/^تمام، بدلتها: المقاس 43/.test(v.reply) && /✏️ طلبيتك بعد التعديل/.test(v.reply) && /👤/.test(v.reply) && /📍/.test(v.reply) && /💵/.test(v.reply), 'guard keeps ✏️ summary emojis: ' + v.reply); }
  v = run('واه أكدها', { action: 'confirm_order' });
  v = run('نقدر نبدل إذا ما جاش المقاس؟', { action: 'none', reply: 'إيه التبديل مقبول خلال 3 أيام' });
  check(v.write === 'none' && /التبديل/.test(v.reply), 'exchange question is not a modification: ' + v.reply);
  v = run('نحب واحد آخر بني مقاس 44', { action: 'draft_order', order: { ...full, size: '44', color: 'بني' } });
  check(v.write === 'order' && v.row['رقم_الطلبية'] !== id0, 'second order is new');
}
// فوكال صامت ولا ما تفهمش: الكود يطلب يعاودها، والطلبية ما تتبدلش حتى لو المساعد خمّن
{
  orders = []; LANG = 'ar'; FAIL = ''; MSG = {}; STATE = null; for (const k of Object.keys(SDG)) delete SDG[k];
  const full = { product: 'S03 سنيكرز جلد', size: '43', color: 'بني', wilaya: 'وهران', delivery_type: 'office', name: 'سمير بن علي', phone: '0555123456', commune: 'السانيا', address: '' };
  let v = run('سنيكرز جلد بني 43 وهران السانيا للمكتب سمير بن علي 0555123456', { action: 'draft_order', order: full });
  const id0 = v.row && v.row['رقم_الطلبية'];
  for (const t of ['🎤 (رسالة صوتية من الزبون): [صامت]', '🎤 (رسالة صوتية من الزبون): [غير واضح]', '🎤 (رسالة صوتية من الزبون): [صامت].', '🎤 (الزبون بعث رسالة صوتية وما قدرناش نسمعوها، اطلب منو يعاودها ولا يكتب)']) {
    v = run(t, { action: 'draft_order', reply: '', order: { ...full, wilaya: 'سطيف', commune: 'العلمة' } });
    check(v.write === 'none' && /الفوكال ما سمعتهاش/.test(v.reply) && !/📋|سطيف/.test(v.reply), 'unclear voice → ask to repeat, no order change [' + t + ']: ' + v.reply);
  }
  check(orders.find((o) => o['رقم_الطلبية'] === id0)['الولاية'] === 'وهران', 'order wilaya unchanged after silent voices');
  // فوكال واضح فيه [غير واضح] في كلمة وحدة برك → يتعامل عادي
  v = run('🎤 (رسالة صوتية من الزبون): بدلها لسطيف [غير واضح] العلمة', { action: 'draft_order', order: { ...full, wilaya: 'سطيف', commune: 'العلمة' } });
  check(!/الفوكال ما سمعتهاش/.test(v.reply), 'partly unclear voice still handled: ' + v.reply);
  // جوج فوكالات ما تسمعوش ورا بعض → تحويل لصاحب الحانوت
  MSG = { last_q: 'سمحلي خويا، الفوكال ما سمعتهاش مليح 🙏 تقدر تعاودها ولا تكتبهالي؟' };
  v = run('🎤 (رسالة صوتية من الزبون): [صامت]', { action: 'none', reply: 'واش حبيت؟' });
  check(v.write === 'handoff', 'two unclear voices → handoff: ' + v.write + ' ' + v.reply);
  MSG = {};
}
// ما فهمش مرتين ورا بعض → تحويل أوتوماتيكي للتاجر (بلا ما يستنى المساعد يقرر)
{
  const reset = () => { orders = []; LANG = 'ar'; FAIL = ''; MSG = {}; STATE = null; for (const k of Object.keys(SDG)) delete SDG[k]; };
  const AI = (reply) => ({ action: 'none', reply });
  for (const [a, b] of [
    ['راك غالط خويا', 'قلتلك البني ماشي الأسود'],
    ["c'est faux", "non tu comprends pas, j'ai dit marron"],
    ['ghalet khouya', '9otlek machi haka'],
    ['🎤 (رسالة صوتية من الزبون): ما فهمتنيش', '🎤 (رسالة صوتية من الزبون): واش بيك قلت لك وهران'],
  ]) {
    reset();
    let v = run('سلام، عندكم سنيكرز؟', AI('واه كاين سنيكرز جلد. واش من مقاس تلبس؟'));
    v = run(a, AI('سمحلي خويا، واش تحب بالضبط؟'));
    check(v.write !== 'handoff' && !/صاحب الحانوت/.test(v.reply), 'one objection: no handoff yet [' + a + ']: ' + v.reply);
    v = run(b, AI('سمحلي، تقصد البني؟'));
    check(v.write === 'handoff' && v.action === 'handoff' && /البوت ما فهمش/.test(v.row['السبب']) && /^🙋/.test(v.notify) && /(صاحب الحانوت|responsable)/.test(v.reply) && v.state.handoff_t > 0, 'two objections in a row → auto handoff [' + b + ']: ' + v.reply);
  }
  // البوت قال «ما فهمتكش» والزبون عاود → تحويل
  reset();
  let v = run('bunny bunny', AI('سمحلي خويا، ما فهمتكش مليح. واش تقصد؟'));
  check(v.write !== 'handoff', 'bot lost once: no handoff');
  MSG = { last_q: 'سمحلي خويا، ما فهمتكش مليح. واش تقصد؟' };
  v = run('قلتلك البني', AI('فهمتك، البني؟'));
  check(v.write === 'handoff', 'bot said it did not understand + customer insists → handoff: ' + v.reply);
  // كلام عادي ورا اعتراض واحد ما يحوّلش
  reset();
  v = run('راك غالط', AI('سمحلي، واش تحب؟'));
  v = run('نحب سنيكرز جلد بني 43', AI('مليح. لأي ولاية؟'));
  check(v.write !== 'handoff', 'objection then normal message: no handoff');
  // ديجا محوّل في آخر 30 دقيقة → ما نعاودوش
  reset(); SDG.handoffs = { P1: Date.now() - 5 * 60e3 };
  v = run('راك غالط', AI('سمحلي؟'));
  v = run('قلتلك ماشي هكا', AI('سمحلي؟'));
  check(v.write !== 'handoff', 'already handed off recently: no second handoff');
}
// تذمّر/ضجر الزبون (مشكل معاك، بروبلام، شكون قالك، ما سقسيتنيش...) مرتين ورا بعض → تحويل؛ «ماكاش مشكل» ماشي اعتراض
{
  const reset = () => { orders = []; LANG = 'ar'; FAIL = ''; MSG = {}; STATE = null; for (const k of Object.keys(SDG)) delete SDG[k]; };
  const AI = (reply) => ({ action: 'none', reply });
  for (const [a, b] of [['والله مشكل معاك', 'بروبلام يا خويا'], ['مسقسيتنيش قع على مقاس و لون', 'شكون قالك نلبس 43'], ['problème avec toi', "qui t'a dit 43"], ['ma tfhamch', 'sma3 mli7 9otlek']]) {
    reset();
    run('سلام، عندكم سنيكرز؟', AI('واه كاين. واش من مقاس؟'));
    run(a, AI('سمحلي خويا؟'));
    const v = run(b, AI('سمحلي؟'));
    check(v.write === 'handoff', 'frustration twice → handoff [' + b + ']: ' + v.reply);
  }
  for (const t of ['ماكاش مشكل خويا', 'pas de problème', 'حتى مشكل']) {
    reset();
    run('راك غالط', AI('سمحلي، واش تحب؟'));
    const v = run(t, AI('مليح، واش من مقاس؟'));
    check(v.write !== 'handoff', 'no-problem phrase is not an objection [' + t + ']');
  }
}
// «واه» على سؤال فيه زوج خيارات ما يأكدش الطلبية؛ «واه» على «نأكدو الطلبية؟» يأكد
{
  orders = []; LANG = 'ar'; FAIL = ''; MSG = {}; STATE = null; for (const k of Object.keys(SDG)) delete SDG[k];
  const full = { product: 'S03 سنيكرز جلد', size: '43', color: 'بني', wilaya: 'وهران', delivery_type: 'office', name: 'سمير بن علي', phone: '0555123456', commune: 'السانيا', address: '' };
  let v = run('سنيكرز جلد بني 43 وهران السانيا للمكتب سمير بن علي 0555123456', { action: 'draft_order', order: full });
  const id0 = v.row && v.row['رقم_الطلبية'];
  for (const [yes, q] of [['واه', 'معليش خويا، سامحني. نحطوهولك بني مقاس 44 ولا تحب نشوفلك موديل واحد آخر بالأبيض؟'], ['ok', 'تحب البني ولا الأسود؟'], ['oui', 'Bureau ou domicile ?'], ['wah', 'S03 wla S05?'], ['صاي 👍', 'نخليه 43 وإلا نبدلو 44؟']]) {
    MSG = { last_q: q };
    v = run(yes, { action: 'confirm_order', reply: '' });
    check(v.write !== 'order' && v.action !== 'confirm_order' && /بالضبط|exactement/.test(v.reply), 'bare yes to either/or question → no confirm [' + yes + ' / ' + q + ']: ' + v.reply);
    check(orders.find((o) => o['رقم_الطلبية'] === id0)['الحالة'] !== 'مؤكدة', 'order still not confirmed');
  }
  MSG = { last_q: 'نأكدو الطلبية؟' };
  v = run('واه', { action: 'confirm_order', reply: '' });
  check(v.action === 'confirm_order', 'yes to confirm question still confirms: ' + v.reply);
}
// الزبون طلب يشوف الموديلات وسط طلبية → نوريو، الطلبية ما تتبدلش
{
  orders = []; LANG = 'ar'; FAIL = ''; MSG = {}; STATE = null; for (const k of Object.keys(SDG)) delete SDG[k];
  const full = { product: 'S03 سنيكرز جلد', size: '43', color: 'بني', wilaya: 'وهران', delivery_type: 'office', name: 'سمير بن علي', phone: '0555123456', commune: 'السانيا', address: '' };
  let v = run('سنيكرز جلد بني 43 وهران السانيا للمكتب سمير بن علي 0555123456', { action: 'draft_order', order: full });
  const id0 = v.row && v.row['رقم_الطلبية'];
  for (const t of ['ولا بعثلي كامل لي موديل نشوفهم و نقولك', 'زيد بعث', 'وريني واش عندكم', 'montre-moi les autres modèles', 'b3atli tsawer']) {
    v = run(t, { action: 'none', reply: 'هاو صباط كلاسيك جلد 👇', order: { ...full, product: 'S05 صباط كلاسيك جلد', color: 'بني' }, show_product: 'S05 صباط كلاسيك جلد' });
    check(v.write === 'none' && !/📋|✏️/.test(v.reply), 'browse request mid-order → no order change [' + t + ']: ' + v.reply);
  }
  check(orders.find((o) => o['رقم_الطلبية'] === id0)['المنتج'].includes('S03'), 'order product unchanged after browsing');
  // تبديل صريح مازال يخدم
  v = run('بدلها 44', { action: 'draft_order', order: { ...full, size: '44' } });
  check(v.write === 'order' && /44/.test(v.reply), 'explicit change still applies: ' + v.reply);
}
// الزبون اعترض على الملخص (راك غالط/ماشي هكا/c'est faux) والمساعد سقسى توضيح بلا ما يبدل والو → ما نعاودوش نفس الملخص
{
  orders = []; LANG = 'ar'; FAIL = ''; MSG = {}; STATE = null; for (const k of Object.keys(SDG)) delete SDG[k];
  const full = { product: 'S03 سنيكرز جلد', size: '43', color: 'بني', wilaya: 'وهران', delivery_type: 'office', name: 'سمير بن علي', phone: '0555123456', commune: 'باب الزوار', address: '' };
  let v = run('سمير بن علي 0555123456 وهران باب الزوار للمكتب بني 43', { action: 'draft_order', order: full });
  check(/📋/.test(v.reply), 'objection setup: summary shown');
  for (const [txt, q, ord] of [
    ['راك غالط كيفاه وهران و باب زوار', 'سمحلي خويا، وين نبعثوهالك بالضبط: وهران ولا الجزائر العاصمة؟', { ...full, wilaya: '', commune: '' }],
    ["non c'est faux, Bab Ezzouar c'est pas Oran", 'سمحلي، وهران ولا الجزائر؟', { ...full, wilaya: '' }],
    ['ghalet khouya machi hakka', 'سمحلي خويا، واش لازم نصلحو في الطلبية؟', full],
    ['🎤 (رسالة صوتية من الزبون): ماشي هكا خويا', 'سمحلي، واش نبدلو؟', { ...full, commune: '' }],
  ]) {
    v = run(txt, { action: 'draft_order', reply: q, order: ord });
    check(v.write === 'none' && !/📋/.test(v.reply) && v.reply === q, 'objection → AI clarifying question, no repeated summary [' + txt + ']: ' + v.reply);
  }
  // تبديل حقيقي يبقى يعطي ملخص جديد
  v = run('بدل الولاية للجزائر', { action: 'draft_order', reply: 'تمام؟', order: { ...full, wilaya: 'الجزائر' } });
  check(/بدلتها: الولاية الجزائر/.test(v.reply) && /بلدية في الجزائر/.test(v.reply), 'real change after objection is applied (asks new commune): ' + v.reply);
  v = run('باب الزوار', { action: 'draft_order', reply: 'صحيت؟', order: { ...full, wilaya: 'الجزائر' } });
  check(v.write === 'order' && v.row['الولاية'] === 'الجزائر' && /📋/.test(v.reply), 'new summary after fix: ' + v.reply);
  v = run('شحال الطوطال؟', { action: 'draft_order', reply: 'واش؟', order: { ...full, wilaya: 'الجزائر' } });
  check(/📋/.test(v.reply) && /6,900/.test(v.reply), 'total question still shows summary: ' + v.reply);
}
// قاعدة عامة: أي تبديل (توصيل، ولاية، هاتف…) يتفهم من الكلام حتى إذا المساعد ما رجع والو، ويتقال "تمام بدلتها"
{
  orders = []; LANG = 'ar'; FAIL = ''; MSG = {}; STATE = null; for (const k of Object.keys(SDG)) delete SDG[k];
  const full = { product: 'S03 سنيكرز جلد', size: '42', color: 'أبيض', wilaya: 'وهران', delivery_type: 'home', name: 'أحمد بن يوسف', phone: '0555123456', commune: 'بئر الجير', address: 'حي النور عمارة 5' };
  let v = run('بالأبيض مقاس 42 لوهران للدار', { action: 'draft_order', order: { product: 'S03', size: '42', color: 'أبيض', wilaya: 'وهران', delivery_type: 'home' } });
  v = run('استنى، بدل التوصيل للمكتب خير', { action: 'none', reply: '' });
  check(/^تمام، بدلتها: التوصيل للمكتب/.test(v.reply), 'ack dtype change while collecting (AI silent): ' + v.reply);
  v = run('ديرها للدار', { action: 'none', reply: '' });
  v = run('أحمد بن يوسف 0555123456 بئر الجير حي النور عمارة 5', { action: 'draft_order', order: full });
  const id0 = v.row['رقم_الطلبية'];
  v = run('استنى، بدل للمكتب', { action: 'none', reply: 'واش تحب تبدل؟' });
  check(v.write === 'order' && v.row['رقم_الطلبية'] === id0 && v.row['نوع_التوصيل'] === 'مكتب' && /^تمام، بدلتها: التوصيل للمكتب/.test(v.reply) && /📋/.test(v.reply), 'pending dtype change: ' + v.reply);
  v = run('صاي بصح بدل الولاية للجزائر', { action: 'none', reply: '' });
  check(v.write === 'none' && /^تمام، بدلتها: الولاية الجزائر/.test(v.reply) && /بلدية في الجزائر/.test(v.reply) && !/بئر الجير|تم تأكيد/.test(v.reply), 'pending wilaya change: not confirmed, old commune dropped, asks new commune: ' + v.reply);
  // البلدية/العنوان الجداد + ولاية قديمة منفية ("مشي تع وهران") → الولاية تبقى الجزائر
  v = run('البلدية باب الزوار، العنوان حي 5 جويلية رقم 12 مشي تع وهران', { action: 'draft_order', reply: 'سمحلي خويا', order: { ...full, wilaya: 'وهران', commune: 'باب الزوار', address: 'حي 5 جويلية رقم 12' } });
  check(v.write === 'order' && v.row['الولاية'] === 'الجزائر' && v.row['البلدية'] === 'باب الزوار' && /باب الزوار/.test(v.reply) && !/بدلتها: الولاية وهران/.test(v.reply), 'negated wilaya ignored + new location: ' + v.reply);
  v = run('قداش الطوطال كامل؟', { action: 'draft_order', order: { ...full, wilaya: 'الجزائر', commune: 'باب الزوار', address: 'حي 5 جويلية رقم 12' } });
  check(!/بدلتها/.test(v.reply) && /الجزائر/.test(v.reply), 'total question: no false change ack: ' + v.reply);
  v = run('بدل الرقم 0661234567', { action: 'none', reply: '' });
  check(v.write === 'order' && v.row['الهاتف'] === '0661234567' && /بدلتها: الهاتف 0661234567/.test(v.reply), 'pending phone change: ' + v.reply);
  v = run('واه', { action: 'none' });
  check(v.row && v.row['الحالة'] === 'مؤكدة', 'confirm after changes');
  v = run('بدل التوصيل للدار', { action: 'none', reply: '' });
  check(v.write === 'none' && /^تمام، بدلتها: التوصيل للدار/.test(v.reply) && /العنوان/.test(v.reply), 'modify dtype asks address: ' + v.reply);
  v = run('حي النور عمارة 5', { action: 'draft_order', order: { address: 'حي النور عمارة 5' } });
  check(v.write === 'order' && v.row['رقم_الطلبية'] === id0 && /التوصيل مكتب → دار/.test(v.row['ملاحظات']) && /✏️/.test(v.reply), 'modify confirmed dtype: ' + JSON.stringify(v.row) + ' | ' + v.reply);
}
// قاعدة عامة: الولاية تبدلت → البلدية والعنوان تاع الولاية القديمة يتنحاو (حتى كي المساعد يعاودهم)، وكي يعطيهم مع الولاية يتقبلو
{
  orders = []; LANG = 'ar'; FAIL = ''; MSG = {}; STATE = null; for (const k of Object.keys(SDG)) delete SDG[k];
  const full = { product: 'S03 سنيكرز جلد', size: '42', color: 'أبيض', wilaya: 'وهران', delivery_type: 'office', name: 'أحمد بن يوسف', phone: '0555123456', commune: 'بئر الجير', address: '' };
  let v = run('أحمد بن يوسف 0555123456 بئر الجير، مقاس 42 أبيض لوهران للمكتب', { action: 'draft_order', order: full });
  check(v.write === 'order' && v.row['البلدية'] === 'بئر الجير', 'loc: first summary');
  v = run('changez la wilaya pour Constantine svp', { action: 'draft_order', order: { ...full, wilaya: 'قسنطينة' } });
  check(v.write === 'none' && !/بئر الجير/.test(v.reply) && /(بلدية|commune)/.test(v.reply), 'loc: french wilaya change drops old commune (AI echoes it): ' + v.reply);
  v = run('بلدية الخروب', { action: 'none', reply: '' });
  check(v.write === 'order' && v.row['الولاية'] === 'قسنطينة' && v.row['البلدية'] === 'الخروب', 'loc: new commune after reset, AI silent: ' + JSON.stringify(v.row));
  v = run('لا ديرها لوهران بلدية السانية', { action: 'draft_order', order: { ...full, wilaya: 'وهران', commune: 'السانية' } });
  check(v.write === 'order' && v.row['الولاية'] === 'وهران' && v.row['البلدية'] === 'السانية' && /الولاية وهران/.test(v.reply) && /البلدية السانية/.test(v.reply), 'loc: wilaya + commune in same message accepted: ' + v.reply);
}
// قاعدة عامة: الكلمة بعد النفي (ماشي/مشي/بلاصة/pas) ماهيش اختيار الزبون — توصيل، مقاس
{
  orders = []; LANG = 'ar'; FAIL = ''; MSG = {}; STATE = null; for (const k of Object.keys(SDG)) delete SDG[k];
  let v = run('S03 بالأبيض مقاس 42 لوهران', { action: 'draft_order', order: { product: 'S03', size: '42', color: 'أبيض', wilaya: 'وهران' } });
  v = run('للدار بلاصة المكتب', { action: 'none', reply: '' });
  check(SDG.drafts[Object.keys(SDG.drafts)[0]].o.dtype === 'home', 'negation: home instead of office: ' + v.reply);
  v = run('ماشي 42، 43', { action: 'none', reply: '' });
  check(/المقاس 43/.test(v.reply), 'negation: size after ماشي: ' + v.reply);
}
// قاعدة عامة: ما نعاودوش نسقسيو على مقاس/لون قالو الزبون في رسالة قبل (حتى كي المساعد ينساه)
{
  orders = []; LANG = 'ar'; FAIL = ''; MSG = {}; STATE = null; for (const k of Object.keys(SDG)) delete SDG[k];
  let v = run('سلام، عندكم صباط أبيض رجالي؟', { action: 'none', reply: 'كاين S03' });
  v = run('مليح نديه، مقاس 42', { action: 'draft_order', order: { product: 'S03' } });
  check(!/واش من لون/.test(v.reply) && /ولاية/.test(v.reply), 'colour from earlier message: ' + v.reply);
  v = run('واش كاين مقاس 44؟', { action: 'none', reply: 'كاين' });
  v = run('لوهران', { action: 'draft_order', order: { product: 'S03', wilaya: 'وهران' } });
  check(/مقاس 42/.test(JSON.stringify(SDG.drafts)) || !/واش من مقاس/.test(v.reply), 'size question stays from saved draft: ' + v.reply);
}
// قاعدة عامة: المساعد جاوب وطلب معلومات والكود يسقسي حتى هو → سؤال واحد برك
{
  orders = []; LANG = 'ar'; FAIL = ''; MSG = {}; STATE = null; for (const k of Object.keys(SDG)) delete SDG[k];
  let v = run('S03 بالأبيض مقاس 42', { action: 'draft_order', order: { product: 'S03', size: '42', color: 'أبيض' } });
  v = run('وهران، للمكتب. وقتاش توصل؟', { action: 'draft_order', reply: 'توصلك من 24 لـ 72 ساعة. عطينا اسمك الكامل ورقم هاتفك باش نكملو؟', order: { product: 'S03', size: '42', color: 'أبيض', wilaya: 'وهران', delivery_type: 'office' } });
  check(/24/.test(v.reply) && (v.reply.match(/اسم/g) || []).length === 1, 'no duplicated question: ' + v.reply);
}
// "صحيت / saha / يعطيك الصحة" = شكراً، ماشي تأكيد
{
  orders = []; LANG = 'ar'; FAIL = ''; MSG = {}; STATE = null; for (const k of Object.keys(SDG)) delete SDG[k];
  const full = { product: 'S03 سنيكرز جلد', size: '42', color: 'أبيض', wilaya: 'وهران', delivery_type: 'office', name: 'أحمد بن يوسف', phone: '0555123456', commune: 'بئر الجير' };
  let v = run('أحمد بن يوسف 0555123456 بئر الجير مقاس 42 أبيض لوهران للمكتب', { action: 'draft_order', order: full });
  for (const th of ['صحيت', 'saha khouya', 'صحا']) { v = run(th, { action: 'none', reply: 'الله يسلمك' }); check(!(v.row && v.row['الحالة'] === 'مؤكدة'), 'thanks is not confirm: ' + th); }
  v = run('صح أكدها', { action: 'none' });
  check(v.row && v.row['الحالة'] === 'مؤكدة', 'real confirm still works');
}
// لغة المحادثة: كلمات سلعة فرنسية (فوكال ولا كتابة) ما تقلبش زبون الدارجة للفرنسية
{
  const SD2 = {};
  const lg = (said, psid, kind = 'text', state = {}) => new Function('$', '$getWorkflowStaticData', msgCode)((n) => ({
    first: () => ({ json: n === '🎤 تفريغ الصوت' ? { content: { parts: [{ text: said }] } } : { text: kind === 'text' ? said : '', kind, psid, att_type: kind === 'audio' ? 'audio' : '', state } }),
    isExecuted: n === '🎤 تفريغ الصوت' && kind === 'audio' }), () => SD2)[0].json.lang;
  check(lg('سلام خويا واش كاين صبابط', 'L1') === 'ar', 'darja start');
  for (const [t, k] of [['sneakers noir taille 42', 'audio'], ['goutilet classique, noir', 'audio'], ['noir taille 42', 'text'], ['livraison domicile', 'text'], ['couleur marron pointure 43', 'audio']]) check(lg(t, 'L1', k) === 'ar', `product words keep darja (${k}): ${t}`);
  check(lg('je veux la taille 42 svp', 'L1', 'audio') === 'fr', 'real french sentence switches');
  check(lg('noir taille 42', 'L2', 'audio', { lang: 'ar' }) === 'ar', 'saved state lang used when memory empty');
  check(lg('Bonjour, la livraison pour Oran ?', 'L3') === 'fr' && lg('noir taille 42', 'L3') === 'fr', 'french customer stays french');
}
// الرد بالصوت: ماشي للملخص، يتطفى بالإعداد، والمهمة تحمل وقت البداية والرسائل المبعوثة
{
  const spCode = fs.readFileSync(path.join(__dirname, '../src/send_prep.js'), 'utf8');
  const sp = (reply, kind, store = {}) => new Function('$', '$input', '$getWorkflowStaticData', spCode)((n) => ({ first: () => ({ json: {
    '🛡️ حارس الردود': { reply, write: 'none', psid: 'V1', action: 'none' }, '⚙️ الإعدادات': {}, '5. تجهيز السياق': { store },
    '4. نص الرسالة': { kind, lang: 'ar' } }[n] || {} }) }), { first: () => ({ json: {} }) }, () => ({}))[0].json.voice;
  check(sp('كاين الأسود في 42. نحجزهولك؟', 'audio') === true, 'voice reply for voice note');
  check(sp('كاين الأسود في 42', 'text') === false, 'no voice for text');
  check(sp('📋 الطلبية تاعك:\n• صباط 42\n💵 المجموع: 5,300 دج\nنأكدو؟', 'audio') === false, 'summary stays text only');
  check(sp('كاين الأسود في 42', 'audio', { 'الرد_بالصوت': 'لا' }) === false, 'voice off by setting');
  const jobCode = fs.readFileSync(path.join(__dirname, '../src/tts_job.js'), 'utf8');
  const sent = { '10. إرسال الرد': 'm_a', '10ب. الرسالة 2': 'm_b' };
  const job = new Function('$', jobCode)((n) => ({ isExecuted: !!sent[n] || n === '3. نوع المحتوى', all: () => [{ json: { message_id: sent[n] } }],
    first: () => ({ json: n === '9. تجهيز الإرسال' ? { psid: 'V1', tts_text: 'x' } : { started_ms: '1796911269451' } }) }))[0].json;
  check(job.tts_job && job.started_ms === 1796911269451 && job.sent_mids === 'm_a,m_b', 'tts job carries start time + sent mids: ' + JSON.stringify(job));
  const B = fs.readFileSync(path.join(__dirname, '../build.js'), 'utf8');
  check(/'🔊 تحويل الرد لصوت': \{ main: m\('🔊 مازال في وقتو؟'\) \}/.test(B) && /bot_inbox i WHERE i.psid/.test(B) && /interval '150 seconds'/.test(B), 'stale voice is dropped before sending');
}
// لون/مقاس ما كاينش في المنتج: البوت يقولها بصراحة (كيما البياع) قبل ما يسقسي — كل الصيغ
{
  for (const [t, c] of [['سنيكرز جلد أسود 43', 'أسود'], ['couleur noir taille 43', 'أسود'], ['بالكحلة مقاس 43', 'أسود'], ['نحبو أحمر 43', 'أحمر']]) {
    orders = []; LANG = 'ar'; FAIL = ''; MSG = {}; STATE = null; for (const k of Object.keys(SDG)) delete SDG[k];
    const v = run(t, { action: 'draft_order', reply: '', order: { product: 'S03 · سنيكرز جلد', size: '43', color: 'أسود' } });
    check(v.write === 'none' && new RegExp('اللون ' + c + ' ما كانش في سنيكرز جلد').test(v.reply) && /واش من لون تحب؟ كاين: .*أبيض/.test(v.reply), `unavailable colour explained (${t}): ` + v.reply);
  }
  orders = []; MSG = {}; STATE = null; for (const k of Object.keys(SDG)) delete SDG[k];
  let v = run('S03 أبيض مقاس 47', { action: 'draft_order', reply: '', order: { product: 'S03', size: '47', color: 'أبيض' } });
  check(/مقاس 47 ما كانش/.test(v.reply) && /42/.test(v.reply) && /واش من مقاس/.test(v.reply), 'unavailable size explained: ' + v.reply);
  v = run('S03 بالأبيض مقاس 42', { action: 'draft_order', reply: '', order: { product: 'S03', size: '42', color: 'أبيض' } });
  check(!/ما كانش/.test(v.reply), 'available choice: no false "not available": ' + v.reply);
  // الحارس: جملة فيها زوج منتجات، كل سعر يتحاسب مع المنتج تاعو
  for (const k of Object.keys(SDG)) delete SDG[k]; orders = [];
  v = run('noir sneakers', { reply: 'هاو سنيكرز جلد بـ 6,500 دج، وهاو سكيت كلاسيك بالأسود بـ 4,800 دج. واش رايك؟', action: 'none' });
  check(/6,500/.test(v.reply) && /4,800/.test(v.reply) && !v.guard, 'guard: two products in one sentence keep their prices: ' + v.reply);
  v = run('noir sneakers', { reply: 'سنيكرز جلد بـ 6,500 دج، وسكيت كلاسيك بـ 3,000 دج.', action: 'none' });
  check(/4,800/.test(v.reply) && !/3,000/.test(v.reply), 'guard: wrong price of 2nd product still fixed: ' + v.reply);
}
{
  // الفوكال: سلسلة 3 موديلات (حصص مستقلة) قبل ما نستسلمو
  const wf = JSON.parse(require('fs').readFileSync(require('path').join(__dirname, '..', 'workflow.json'), 'utf8'));
  const nx = (n, i = 0) => ((wf.connections[n] || {}).main || [])[i]?.map((c) => c.node) || [];
  const url = (n) => (wf.nodes.find((x) => x.name === n) || { parameters: {} }).parameters.url || '';
  check(nx('الصوت فشل؟')[0] === 'Gemini 3: الصوت' && nx('الصوت فشل؟', 1)[0] === '🎤 تفريغ الصوت', 'voice: primary fail → gemini-3');
  check(nx('Gemini 3: الصوت')[0] === 'الصوت فشل 2؟' && nx('الصوت فشل 2؟')[0] === 'Gemini احتياطي: الصوت' && nx('الصوت فشل 2؟', 1)[0] === '🎤 تفريغ الصوت', 'voice: gemini-3 fail → lite, ok → text');
  check(/gemini-3-flash-preview:/.test(url('Gemini 3: الصوت')) && !/gemini-3\.5-flash:/.test(url('Gemini 3: الصوت')), 'voice: middle tier uses a separate-quota model');
}
{
  // 🇩🇿 دارجة جزائرية (DarijaDZ): كلمات فصحى/مغربية/تونسية/مصرية/شامية تتبدل بالكود، بلا ما نكسرو الدارجة الصحيحة
  const sv = { L: LANG, M: MSG, S: STATE }; LANG = 'ar'; MSG = { kind: 'text', emoji: true }; STATE = null; SDG.hist = {}; SDG.drafts = {}; SDG.handoffs = {};
  const dz = (txt) => run('شحال', { reply: txt, action: 'none' });
  const cases = [
    ['هل تريد مقاس 42؟ يوجد الأبيض فقط الآن', ['تحب مقاس 42', 'كاين الأبيض برك درك'], ['هل', 'تريد', 'يوجد', 'فقط', 'الآن']],
    ['سوف نرسل لك الطلبية، لكن التوصيل يطول قليلاً', ['نبعث', 'بصح', 'شوية'], ['سوف', 'لكن', 'قليلاً']],
    ['هادي ديالك، دابا نبعثوها واخا؟', ['تاعك', 'درك', 'صح؟'], ['ديالك', 'دابا', 'واخا']],
    ['عندنا برشا موديلات، فما الأبيض وباهي توا', ['بزاف', 'كاين الأبيض', 'مليح', 'درك'], ['برشا', 'فما', 'باهي', 'توا']],
    ['عايز مقاس ايه؟ كده أحسن أوي', ['حاب', 'هكا', 'بزاف'], ['عايز', 'كده', 'أوي']],
    ['هيك بيكون منيح كتير', ['هكا', 'مليح', 'بزاف'], ['هيك', 'منيح', 'كتير']],
    ['الصباط جميل جداً وأيضاً متوفر في 43، لماذا ما تجربش؟', ['بزاف', 'وثاني', 'علاه'], ['جداً', 'أيضاً', 'لماذا']],
    ['لا يوجد الأحمر لأن نفد، متى تحب نبعثو؟', ['ما كانش', 'خاطر', 'وقتاش'], ['يوجد', 'لأن', 'متى']],
  ];
  for (const [inp, must, mustNot] of cases) {
    const r = dz(inp).reply;
    check(must.every((x) => r.includes(x)) && mustNot.every((x) => !new RegExp(`(^|[^\\u0621-\\u064A])[وف]?${x}([^\\u0621-\\u064A]|$)`, 'u').test(r)), 'darija_dz: ' + inp + ' → ' + r);
  }
  // الدارجة الصحيحة ما تتبدلش (كيف كيف، الغدا، شحال، كاين، وين، أسماء السلع)
  for (const ok2 of ['واش راك خويا، كاين الأبيض والأسود كيف كيف السومة', 'شحال تلبس؟ نبعثولك غدوة إن شاء الله', 'هاو السنيكرز جلد 👇 بـ 6500 دج', 'وين تحب نبعثوهولك، للدار ولا للمكتب؟']) {
    const r = dz(ok2); check(r.reply === ok2 && !(r.guard || []).includes('darija_dz'), 'darija_dz: valid Darija untouched: ' + r.reply);
  }
  // الفرنسية والعربيزي ما يتمسوش
  LANG = 'fr'; let r = dz('Bonjour, oui la taille 42 est disponible'); check(r.reply === 'Bonjour, oui la taille 42 est disponible', 'darija_dz: French untouched');
  LANG = 'ar'; MSG = { script: 'lat', kind: 'text' }; r = dz('salam khoya, kayen 42'); check(r.reply === 'salam khoya, kayen 42', 'darija_dz: Arabizi untouched');
  LANG = sv.L; MSG = sv.M; STATE = sv.S;
}
console.log(`\n${ok} ✅  ${bad} ❌`);
