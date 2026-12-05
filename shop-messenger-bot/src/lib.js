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
function fmtDA(n) { return Math.round(n).toLocaleString('fr-FR').replace(/ | /g, ','); }
function splitList(v) { return str(v).split(/[,،/|]+/).map((x) => x.trim()).filter(Boolean); }
// البحث عن عنصر بالاسم بشكل متسامح (يقبل جزء من الاسم)
function findByName(list, key, q) {
  const n = normAr(q); if (!n) return null;
  return list.find((x) => normAr(x[key]) === n) || list.find((x) => normAr(x[key]).includes(n) || n.includes(normAr(x[key]))) || null;
}
