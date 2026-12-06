// اختبار منطق تجهيز السياق والتحقق بدون n8n
const fs = require('fs'); const path = require('path');
const T = JSON.parse(fs.readFileSync(path.join(__dirname, '../template/sheet_template.json'), 'utf8'));
const LIB = fs.readFileSync(path.join(__dirname, '../src/lib.js'), 'utf8');
const ctxCode = LIB + fs.readFileSync(path.join(__dirname, '../src/context.js'), 'utf8');
const valCode = LIB + fs.readFileSync(path.join(__dirname, '../src/validate.js'), 'utf8');
const rows = (tab) => { const [h, ...r] = T[tab]; return r.map((x) => ({ json: Object.fromEntries(h.map((k, i) => [k, x[i]])) })); };
let orders = [];
function run(text, aiOut) {
  const nodes = {
    '⚙️ الإعدادات': [{ json: { psid: 'P1', timezone: 'Africa/Algiers' } }], 'رسالة واحدة': [{ json: { psid: 'P1', text } }], '4. نص الرسالة': [{ json: { user_text: text } }],
    'قراءة إعدادات المتجر': rows('Store'), 'قراءة المنتجات': rows('Products'), 'قراءة أسعار التوصيل': rows('Delivery'),
    'قراءة الطلبيات': orders.length ? orders.map((o) => ({ json: o })) : [{ json: {} }],
  };
  const $ = (n) => ({ all: () => nodes[n], first: () => nodes[n][0] });
  nodes['5. تجهيز السياق'] = new Function('$', '$input', ctxCode)($, { all: () => [] });
  const v = new Function('$', '$input', valCode)($, { first: () => ({ json: { output: JSON.stringify(aiOut) } }) })[0].json;
  if (v.write === 'order') { const i = orders.findIndex((o) => o['رقم_الطلبية'] === v.row['رقم_الطلبية']); if (i >= 0) Object.assign(orders[i], v.row); else orders.push({ ...v.row }); }
  return v;
}
let ok = 0, bad = 0; const check = (c, m) => { if (c) ok++; else { bad++; console.log('❌', m); } };
let v = run('بشحال الصباط', { reply: 'الصباط بـ 4500 دج', action: 'none' });
check(v.write === 'none' && v.reply.includes('4500'), 'plain reply');
v = run('...', { action: 'draft_order', reply: '', order: { product: 'الصباط', size: '42', color: 'ابيض', wilaya: 'وهران', delivery_type: 'home', name: 'محمد بن علي', phone: '0555 12 34 56', commune: 'بئر الجير' } });
check(v.reply.includes('العنوان'), 'asks address for home: ' + v.reply);
v = run('...', { action: 'draft_order', order: { product: 'صباط رياضي', size: '42', color: 'أبيض', wilaya: '31', delivery_type: 'دار', name: 'محمد بن علي', phone: '0555123456', commune: 'بئر الجير', address: 'حي النور رقم 12' } });
check(v.write === 'order' && v.row['المجموع'] === 4500 + 750 && v.row['الولاية'] === 'وهران', 'draft total ' + JSON.stringify(v.row));
console.log(v.reply);
const id1 = v.row['رقم_الطلبية'];
v = run('بدلها لـ 43', { action: 'draft_order', order: { size: '43' } });
check(v.write === 'order' && v.row['رقم_الطلبية'] === id1 && v.row['المقاس'] === '43', 'update same pending id');
v = run('واه أكد', { action: 'confirm_order', reply: '' });
check(v.row['الحالة'] === 'مؤكدة' && v.reply.includes(id1), 'confirm');
v = run('واه', { action: 'confirm_order' });
check(v.write === 'none', 'no double confirm');
v = run('نحب قميص', { action: 'draft_order', order: { product: 'قميص', size: 'L' } });
check(v.write === 'none' && v.reply.includes('ما راهوش متوفر'), 'unavailable');
v = run('ساعة', { action: 'draft_order', order: { product: 'ساعة رجالية', color: 'ذهبي', qty: 2, wilaya: 'الجزائر', delivery_type: 'office', name: 'محمد بن علي', phone: '0555123456', commune: 'باب الزوار' } });
check(v.row && v.row['المجموع'] === 6200 * 2 + 400 && v.row['العنوان'] === '', 'office qty2 ' + (v.row && v.row['المجموع']));
v = run('x', { action: 'draft_order', order: { product: 'عطر', wilaya: 'تمنراست', delivery_type: 'office', name: 'م', phone: '123' } });
check(v.write === 'none' && v.reply.includes('الاسم'), 'bad name');
v = run('x', { action: 'cancel_order' });
check(v.row && v.row['الحالة'] === 'ملغاة', 'cancel');
v = run('نحب نهدر مع واحد', { action: 'handoff', reason: 'يحب يهدر مع المسؤول', reply: '' });
check(v.write === 'handoff' && v.row['السبب'], 'handoff');
// صورة المنتج + إشعار التاجر
T.Products[0].push('الصورة'); T.Products[1].push('https://example.com/shoe.jpg');
v = run('ورّيني الصباط', { reply: 'هاو الصباط الرياضي 👇 بـ 4500 دج', action: 'none', show_product: 'صباط رياضي' });
check(v.image_url === 'https://example.com/shoe.jpg', 'product image ' + v.image_url);
v = run('x', { action: 'draft_order', order: { product: 'عطر', wilaya: '16', delivery_type: 'office', name: 'سارة ب', phone: '0661223344', commune: 'القبة' } });
v = run('واه', { action: 'confirm_order' });
check(v.notify.includes('🛒') && v.notify.includes('0661223344'), 'notify on confirm: ' + v.notify);
v = run('واه', { action: 'handoff', reason: 'جملة' });
check(v.notify.includes('🙋'), 'notify handoff');
const b = new Function('$', '$input', valCode)((n) => ({ first: () => ({ json: { psid: 'P1', products: [], delivery: [], my_orders: [], now: { date: '', time: '' }, store: {} } }) }), { first: () => ({ json: { error: 'x' } }) })[0].json;
check(b.reply.includes('ضغط'), 'busy on AI error');
console.log(`\n${ok} ✅  ${bad} ❌`);
