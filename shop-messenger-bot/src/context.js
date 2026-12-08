// 5. تجهيز السياق: نجمع المتجر + المنتجات + التوصيل + طلبيات هذا الزبون، ونكتبها للمساعد
// إذا وحدة من القراءات فشلت (503/حدّ Google) فرع الخطأ يرد على الزبون → نوقفو هنا باش ما يتبعثش ردّين
const readFailed = ['قراءة إعدادات المتجر', 'قراءة المنتجات', 'قراءة أسعار التوصيل', 'قراءة الطلبيات'].some((n) => {
  try { return $(n).all(1).length > 0; } catch (e) { return false; }
});
if (readFailed) return [];
const cfg = $('⚙️ الإعدادات').first().json;
const now = nowParts(cfg.timezone || 'Africa/Algiers');
const store = {};
for (const r of sheetRows($('قراءة إعدادات المتجر').all())) if (str(r['الاسم'])) store[str(r['الاسم'])] = str(r['القيمة']);

const products = sheetRows($('قراءة المنتجات').all()).filter((r) => str(r['المنتج'])).map((r) => ({
  name: str(r['المنتج']), price: toNum(r['السعر']), sizes: splitList(r['المقاسات']), colors: splitList(r['الألوان']),
  available: !/^(لا|no|0|false|نفد|غير متوفر)$/i.test(str(r['متوفر'])), desc: str(r['الوصف']), image: str(r['الصورة']),
}));
const delivery = sheetRows($('قراءة أسعار التوصيل').all()).filter((r) => str(r['الولاية'])).map((r) => ({
  code: str(r['الرقم']), wilaya: str(r['الولاية']), office: toNum(r['سعر_المكتب']), home: toNum(r['سعر_الدار']),
}));
const myOrders = sheetRows($('قراءة الطلبيات').all())
  .filter((r) => str(r[COL.chat]) === cfg.psid)
  .map((r) => ({ id: str(r[COL.id]), status: str(r[COL.status]), created: str(r[COL.created]), product: str(r[COL.product]), size: str(r[COL.size]), color: str(r[COL.color]), qty: str(r[COL.qty]), total: str(r[COL.total]), name: str(r[COL.name]), phone: str(r[COL.phone]), wilaya: str(r[COL.wilaya]), commune: str(r[COL.commune]), address: str(r[COL.address]), dtype: str(r[COL.dtype]) }));
const pending = [...myOrders].reverse().find((o) => o.status === ST.pending) || null;
const last = myOrders[myOrders.length - 1] || null;

// نص الرسالة بعد تفريغ الصوت أو وصف الصورة
const msg = $('4. نص الرسالة').first().json;
const userText = str(msg.user_text) || '[رسالة بدون نص]';
const lang = msg.lang === 'fr' ? 'fr' : 'ar';

const lines = [];
lines.push(lang === 'fr' ? '## لغة الرد: الزبون كتب بالفرنسية → جاوبو بالفرنسية البسيطة (حتى الأسئلة).' : '## لغة الرد: دارجة جزائرية بالحروف العربية (إلا إذا الزبون كان يهدر بالفرنسية في هذه المحادثة).');
lines.push(`\n## معلومات المتجر`);
lines.push(`- التاريخ والوقت الآن: ${now.date} ${now.time}`);
for (const [k, v] of Object.entries(store)) if (v && !/telegram/i.test(k)) lines.push(`- ${k}: ${v}`);
lines.push(`\n## المنتجات (لا تذكر أي منتج أو سعر خارج هذه القائمة)`);
for (const p of products) lines.push(`- ${p.name} | ${fmtDA(p.price)} دج | المقاسات: ${p.sizes.join('، ') || '—'} | الألوان: ${p.colors.join('، ') || '—'} | ${p.available ? 'متوفر' : 'غير متوفر حالياً'}${p.desc ? ' | ' + p.desc : ''}${p.image ? ' | 📷 عندو صورة' : ''}`);
lines.push(`\n## أسعار التوصيل (الولاية: للمكتب / للدار)`);
lines.push(delivery.map((d) => `${d.code ? d.code + '-' : ''}${d.wilaya}: ${d.office ? fmtDA(d.office) : '—'} / ${d.home ? fmtDA(d.home) : '—'}`).join(' • '));
lines.push(`\n## هذا الزبون`);
if (last) lines.push(`- معروف من قبل: الاسم ${last.name || '?'}، الهاتف ${last.phone || '?'}، الولاية ${last.wilaya || '?'}، البلدية ${last.commune || '?'}`);
if (pending) lines.push(`- عندو طلبية تنتظر التأكيد ${pending.id}: ${pending.product} ${pending.size} ${pending.color} × ${pending.qty} = ${pending.total} دج (${pending.wilaya}، ${pending.dtype})`);
const recent = myOrders.filter((o) => o.status !== ST.pending).slice(-3);
for (const o of recent) lines.push(`- طلبية سابقة ${o.id} (${o.status}) ${o.created}: ${o.product} = ${o.total} دج`);
if (!myOrders.length) lines.push('- زبون جديد، ما عندو حتى طلبية.');

return [{ json: {
  psid: cfg.psid, user_text: userText, lang, context: lines.join('\n'), now, store, products, delivery,
  pending, last, my_orders: myOrders,
} }];
