// ===== أدوات مشتركة (بوت المتجر) =====
const COL = {
  id: 'رقم_الطلبية', created: 'التاريخ', name: 'الزبون', phone: 'الهاتف', wilaya: 'الولاية', commune: 'البلدية',
  address: 'العنوان', dtype: 'نوع_التوصيل', product: 'المنتج', size: 'المقاس', color: 'اللون', qty: 'الكمية',
  price: 'سعر_المنتج', delivery: 'سعر_التوصيل', total: 'المجموع', status: 'الحالة', channel: 'القناة', chat: 'معرف_المحادثة', notes: 'ملاحظات',
};
const ST = { pending: 'تنتظر التأكيد', confirmed: 'مؤكدة', cancelled: 'ملغاة' };
const CHANNEL = 'مسنجر';
function str(v) { return v === undefined || v === null ? '' : String(v).trim(); }
function normAr(s) {
  return str(s).toLowerCase().replace(/[ً-ْـ]/g, '').replace(/[أإآٱ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي')
    .replace(/^ال/, '').replace(/\s+/g, ' ').trim();
}
function toNum(v) { const n = parseFloat(String(v ?? '').replace(/[^\d.]/g, '')); return Number.isFinite(n) ? n : 0; }
function normPhone(p) {
  let d = String(p || '').replace(/[٠-٩]/g, (c) => '٠١٢٣٤٥٦٧٨٩'.indexOf(c)).replace(/\D/g, '');
  if (d.startsWith('00213')) d = '0' + d.slice(5); else if (d.startsWith('213')) d = '0' + d.slice(3);
  if (d.length === 9 && /^[567]/.test(d)) d = '0' + d;
  return d;
}
function validPhone(p) { return /^0[567]\d{8}$/.test(p) || /^0[2-4]\d{7}$/.test(p); }
function sheetRows(items) {
  return items.map((i) => i.json || {}).filter((r) => Object.keys(r).some((k) => k !== 'row_number' && str(r[k]) !== ''));
}
function nowParts(tz) {
  const p = {};
  new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false })
    .formatToParts(new Date()).forEach((x) => { p[x.type] = x.value; });
  return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour === '24' ? '00' : p.hour}:${p.minute}` };
}
function fmtDA(n) { return Math.round(n).toLocaleString('fr-FR').replace(/\s/g, ','); }
function splitList(v) { return str(v).split(/[,،/|]+/).map((x) => x.trim()).filter(Boolean); }
// البحث عن عنصر بالاسم بشكل متسامح (يقبل جزء من الاسم)
function findByName(list, key, q) {
  const n = normAr(q); if (!n) return null;
  return list.find((x) => normAr(x[key]) === n) || list.find((x) => normAr(x[key]).includes(n) || n.includes(normAr(x[key]))) || null;
}
// أسماء الولايات بالحروف اللاتينية (الزبون اللي يكتب بالفرنسية) → رقم الولاية
const WILAYA_FR = ['adrar', 'chlef', 'laghouat', 'oum el bouaghi', 'batna', 'bejaia', 'biskra', 'bechar', 'blida', 'bouira', 'tamanrasset', 'tebessa',
  'tlemcen', 'tiaret', 'tizi ouzou', 'alger', 'djelfa', 'jijel', 'setif', 'saida', 'skikda', 'sidi bel abbes', 'annaba', 'guelma', 'constantine', 'medea',
  'mostaganem', 'msila', 'mascara', 'ouargla', 'oran', 'el bayadh', 'illizi', 'bordj bou arreridj', 'boumerdes', 'el tarf', 'tindouf', 'tissemsilt', 'el oued',
  'khenchela', 'souk ahras', 'tipaza', 'mila', 'ain defla', 'naama', 'ain temouchent', 'ghardaia', 'relizane', 'timimoun', 'bordj badji mokhtar',
  'ouled djellal', 'beni abbes', 'in salah', 'in guezzam', 'touggourt', 'djanet', 'el mghair', 'el meniaa'];
function wilayaCode(q) {
  const t = str(q).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z ]/g, ' ').replace(/\s+/g, ' ').trim()
    .replace(/^(wilaya de |wilaya d |w )/, '').replace(/^algiers$|^dzayer$|^dzair$/, 'alger');
  if (!t) return 0;
  const i = WILAYA_FR.indexOf(t);
  if (i >= 0) return i + 1;
  const j = WILAYA_FR.findIndex((w) => w.replace(/ /g, '') === t.replace(/ /g, ''));
  return j >= 0 ? j + 1 : 0;
}
// ===== متجر صبابط وملابس =====
// المقاسات: "40-44" ولا "36-41" تتوسع لـ 40,41,42..؛ "S,M,L" تبقى كيما هي
function expandSizes(v) {
  const out = [];
  for (const t of splitList(v)) {
    const m = /^(\d{2})\s*[-–]\s*(\d{2})$/.exec(t);
    if (m && Number(m[2]) >= Number(m[1]) && Number(m[2]) - Number(m[1]) <= 15) { for (let i = Number(m[1]); i <= Number(m[2]); i++) out.push(String(i)); } else out.push(t);
  }
  return out;
}
function urlsIn(v) { return (str(v).match(/https?:\/\/\S+/g) || []).map((u) => u.replace(/[,،]+$/, '')); }
// صور الألوان: "أسود=https://... أبيض=https://..."
function colorImages(v) {
  const out = {}; const re = /([^\s=,،|]+(?:\s[^\s=,،|]+)?)\s*=\s*(https?:\/\/\S+)/g; let m;
  while ((m = re.exec(str(v)))) out[m[1].trim()] = m[2].replace(/[,،]+$/, '');
  return out;
}
// اللي نفد: "44 أحمر، 40، بيج" → [{size:'44',color:'أحمر'},{size:'40'},{color:'بيج'}]
function parseOut(v, sizes, colors) {
  return splitList(v).map((t) => {
    const parts = t.split(/[\s\-_/]+/).filter(Boolean);
    const o = {};
    for (const p of parts) {
      const s = sizes.find((x) => normAr(x) === normAr(p)); if (s) { o.size = s; continue; }
      const c = colors.find((x) => normAr(x) === normAr(p)); if (c) o.color = c;
    }
    if (!o.size && !o.color) { const c = colors.find((x) => normAr(x) === normAr(t)); if (c) o.color = c; }
    return o;
  }).filter((o) => o.size || o.color);
}
function isOut(p, size, color) {
  return (p.out || []).some((o) => (!o.size || o.size === size) && (!o.color || o.color === color));
}
function productImage(p, color) {
  if (!p) return '';
  const ci = p.color_images || {};
  const k = color && Object.keys(ci).find((x) => normAr(x) === normAr(color));
  return (k && ci[k]) || p.image || '';
}
// نلقاو المنتج بالرمز (S01) ولا بالاسم
function findProduct(list, q) {
  const s = str(q); if (!s) return null;
  const codes = s.toUpperCase().match(/[A-Z]{1,3}\s?-?\d{1,3}/g) || [];
  for (const c of codes) { const p = list.find((x) => x.code && x.code.toUpperCase().replace(/[\s-]/g, '') === c.replace(/[\s-]/g, '')); if (p) return p; }
  return findByName(list, 'name', s.replace(/^[A-Za-z]{1,3}\s?-?\d{1,3}\s*[·\-:]\s*/, ''));
}
