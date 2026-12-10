// 5. تجهيز السياق: نجمع المتجر + المنتجات + التوصيل + طلبيات هذا الزبون، ونكتبها للمساعد
// إذا وحدة من القراءات فشلت (503/حدّ Google) فرع الخطأ يرد على الزبون → نوقفو هنا باش ما يتبعثش ردّين
// 🗄️ الكاش (الإعدادات + المنتجات + التوصيل من Postgres) إذا كان جديد؛ وإلا القراءة من الجدول
const CACHE = (() => { try { const d = $('🗄️ كاش الجداول').first().json.data; return d && d.products ? d : null; } catch (e) { return null; } })();
const readFailed = (CACHE ? ['قراءة الطلبيات'] : ['قراءة إعدادات المتجر', 'قراءة المنتجات', 'قراءة أسعار التوصيل', 'قراءة الطلبيات']).some((n) => {
  try { return $(n).all(1).length > 0; } catch (e) { return false; }
});
if (readFailed) return [];
const rowsOf = (n, k) => (CACHE ? (CACHE[k] || []).map((j) => ({ json: j })) : $(n).all());
const cfg = $('⚙️ الإعدادات').first().json;
const now = nowParts(cfg.timezone || 'Africa/Algiers');
const store = {};
for (const r of sheetRows(rowsOf('قراءة إعدادات المتجر', 'store'))) if (str(r['الاسم'])) store[str(r['الاسم'])] = str(r['القيمة']);

const products = sheetRows(rowsOf('قراءة المنتجات', 'products')).filter((r) => str(r['المنتج'])).map((r) => {
  const sizes = expandSizes(r['المقاسات']); const colors = splitList(r['الألوان']);
  return {
    code: str(r['الرمز']).toUpperCase(), name: str(r['المنتج']), category: str(r['الفئة']), gender: str(r['الجنس']),
    price: toNum(r['السعر']), old_price: toNum(r['السعر_القديم']), sizes, colors,
    out: parseOut(r['غير_متوفر'], sizes, colors),
    available: !/^(لا|no|0|false|نفد|غير متوفر)$/i.test(str(r['متوفر'])),
    material: str(r['الخامة']), desc: str(r['الوصف']), fit: str(r['ملاحظة_المقاس']),
    image: urlsIn(r['الصورة'])[0] || '', color_images: colorImages(r['صور_الألوان']),
  };
});
const delivery = sheetRows(rowsOf('قراءة أسعار التوصيل', 'delivery')).filter((r) => str(r['الولاية'])).map((r) => ({
  code: str(r['الرقم']), wilaya: str(r['الولاية']), office: toNum(r['سعر_المكتب']), home: toNum(r['سعر_الدار']),
}));
const myOrders = sheetRows($('قراءة الطلبيات').all())
  .filter((r) => str(r[COL.chat]) === cfg.psid)
  .map((r) => ({ id: str(r[COL.id]), status: str(r[COL.status]), created: str(r[COL.created]), product: str(r[COL.product]), size: str(r[COL.size]), color: str(r[COL.color]), qty: str(r[COL.qty]), total: str(r[COL.total]), name: str(r[COL.name]), phone: str(r[COL.phone]), wilaya: str(r[COL.wilaya]), commune: str(r[COL.commune]), address: str(r[COL.address]), dtype: str(r[COL.dtype]), notes: str(r[COL.notes]) }));
const pending = [...myOrders].reverse().find((o) => o.status === ST.pending) || null;
const last = myOrders[myOrders.length - 1] || null;

// نص الرسالة بعد تفريغ الصوت أو وصف الصورة
const msg = $('4. نص الرسالة').first().json;
const userText = str(msg.user_text) || '[رسالة بدون نص]';
const lang = msg.lang === 'fr' ? 'fr' : 'ar';

const lines = [];
lines.push(lang === 'fr' ? '## لغة الرد: الزبون كتب بالفرنسية → جاوبو بالفرنسية البسيطة (حتى الأسئلة).'
  : msg.script === 'lat' ? '## لغة الرد: الزبون كتب بالدارجة بالحروف اللاتينية (عربيزي) → جاوبو بنفس الطريقة: دارجة بالحروف اللاتينية كيما يكتبو الجزائريين (salam khoya, kayen, chhal, mlih, 3andna...). الأرقام والأسعار عادي.'
  : '## لغة الرد: دارجة جزائرية بالحروف العربية (إلا إذا الزبون كان يهدر بالفرنسية في هذه المحادثة).');
// نسق الزبون: كيما يهدرو معاك هدر (الطول والإيموجي)
const nw = Number(msg.words) || 0;
if (msg.reaction_only) lines.push('## الزبون دار تفاعل برك: جاوب بكلمة ولا جوج (مثلاً «🙏» ولا «مرحبا بيك»)، بلا أسئلة وبلا معلومات جديدة.');
else if (nw && nw <= 4 && !/📋/u.test(str((cfg.state || {}).lastq))) lines.push(`## طول الرد: الزبون كتب ${nw} كلمات برك → جاوب قصير كيفو (جملة وحدة، ولا جوج إذا لازم معلومة).`);
if (msg.kind === 'text' && !msg.emoji && !msg.reaction) lines.push('## الإيموجي: الزبون ما يستعملش الإيموجي → ما تستعملش ولا وحدة، ولا وحدة برك في الختام.');
lines.push(`\n## معلومات المتجر`);
lines.push(`- التاريخ والوقت الآن: ${now.date} ${now.time}`);
for (const [k, v] of Object.entries(store)) if (v && !/telegram/i.test(k)) lines.push(`- ${k}: ${v}`);
lines.push(`\n## المنتجات (لا تذكر أي منتج أو سعر خارج هذه القائمة)`);
const outTxt = (p) => p.out.map((o) => [o.size, o.color].filter(Boolean).join(' ')).join('، ');
for (const p of products) {
  const tag = [p.category, p.gender].filter(Boolean).join('/');
  const pics = Object.keys(p.color_images);
  lines.push(`- ${p.code ? p.code + ' · ' : ''}${p.name}${tag ? ' [' + tag + ']' : ''} | ${fmtDA(p.price)} دج${p.old_price > p.price ? ` (كان ${fmtDA(p.old_price)})` : ''}`
    + ` | المقاسات: ${p.sizes.join('، ') || '—'} | الألوان: ${p.colors.join('، ') || '—'}`
    + ` | ${p.available ? 'متوفر' : 'غير متوفر حالياً'}${p.available && p.out.length ? ' (نفد: ' + outTxt(p) + ')' : ''}`
    + `${p.material ? ' | الخامة: ' + p.material : ''}${p.desc ? ' | ' + p.desc : ''}${p.fit && !/^المقاس عادي$/.test(p.fit) ? ' | ملاحظة المقاس: ' + p.fit : ''}`
    + `${p.image || pics.length ? ' | 📷 عندو صورة' + (pics.length ? ' (ألوان بالصورة: ' + pics.join('، ') + ')' : '') : ''}`);
}
lines.push(`\n## أسعار التوصيل (الولاية: للمكتب / للدار)`);
lines.push(delivery.map((d) => `${d.code ? d.code + '-' : ''}${d.wilaya}: ${d.office ? fmtDA(d.office) : '—'} / ${d.home ? fmtDA(d.home) : '—'}`).join(' • '));
lines.push(`\n## هذا الزبون`);
const st0 = cfg.state || {};
const prof = st0.profile || {};
const known = last || (prof.name || prof.wilaya ? prof : null);
if (known) lines.push(`- معروف من قبل: الاسم ${known.name || '?'}، الهاتف ${known.phone || '?'}، الولاية ${known.wilaya || '?'}، البلدية ${known.commune || '?'}`);
// يتفكر الزبون من نهار لنهار: رجع بعد غياب → يسلم عليه كيما واحد يعرفو
const lastSeen = Number((st0.hist || {}).t || st0.t || 0);
if (known && lastSeen && Date.now() - lastSeen > 12 * 3600e3) {
  const first = str(known.name).split(/\s+/)[0];
  const days = Math.max(1, Math.round((Date.now() - lastSeen) / 864e5));
  lines.push(`- رجع بعد ${days} يوم: سلّم عليه كيما واحد تعرفو${first ? ` وناديه باسمو (${first})` : ''}${known.wilaya ? `، وإذا حب يطلب اقترح عليه نفس المعلومات كيما المرة اللي فاتت (${known.wilaya}${known.commune ? '، ' + known.commune : ''}) بلا ما تعاود تسقسيه عليهم كامل` : ''}.`);
}
if (pending) lines.push(`- عندو طلبية تنتظر التأكيد ${pending.id}: ${pending.product} ${pending.size} ${pending.color} × ${pending.qty} = ${pending.total} دج (${pending.wilaya}، ${pending.dtype})`);
const recent = myOrders.filter((o) => o.status !== ST.pending).slice(-3);
for (const o of recent) lines.push(`- طلبية سابقة ${o.id} (${o.status}) ${o.created}: ${o.product} = ${o.total} دج`);
if (!myOrders.length) lines.push('- زبون جديد، ما عندو حتى طلبية.');

return [{ json: {
  psid: cfg.psid, user_text: userText, lang, script: msg.script || 'ar', reaction_only: !!msg.reaction_only, context: lines.join('\n'), now, store, products, delivery,
  pending, last, my_orders: myOrders,
} }];
