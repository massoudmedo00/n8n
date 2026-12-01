// ===== مكتبة مشتركة (تُنسخ تلقائياً داخل عُقد الكود) =====
const AR_DAYS = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
const COL = {
  id: 'رقم_الحجز', date: 'التاريخ', time: 'الساعة', name: 'اسم_المريض', phone: 'الهاتف',
  service: 'الخدمة', status: 'الحالة', created: 'تاريخ_التسجيل', notes: 'ملاحظات',
  channel: 'القناة', chat: 'معرف_المحادثة',
};
const ACTIVE = 'مؤكد';
const CHANNEL = 'مسنجر';

function normAr(s) { return String(s || '').trim().replace(/[أإآ]/g, 'ا').replace(/ة$/, 'ه'); }
function nowParts(tz) {
  const p = {};
  new Intl.DateTimeFormat('en-CA', {
    timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hour12: false,
  }).formatToParts(new Date()).forEach((x) => { p[x.type] = x.value; });
  const hour = p.hour === '24' ? '00' : p.hour;
  return { date: `${p.year}-${p.month}-${p.day}`, time: `${hour}:${p.minute}`, minutes: Number(hour) * 60 + Number(p.minute) };
}
function addDays(dateStr, n) {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}
function weekdayIdx(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}
function toMin(t) {
  const m = /^(\d{1,2})[:h.](\d{2})/.exec(String(t || '').trim());
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}
function fromMin(n) { return String(Math.floor(n / 60)).padStart(2, '0') + ':' + String(n % 60).padStart(2, '0'); }
function normTime(t) { const n = toMin(t); return n == null ? String(t ?? '').trim() : fromMin(n); }
function normDate(s) {
  s = String(s ?? '').trim();
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s);
  if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(s); // صيغة جزائرية يوم/شهر/سنة
  if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  return s;
}
function normPhone(p) {
  let d = String(p ?? '').replace(/\D/g, '');
  if (d.startsWith('00213')) d = d.slice(2);
  if (d.startsWith('213')) d = '0' + d.slice(3);
  return d;
}
function validPhone(p) { return /^0[2-7]\d{7,8}$/.test(normPhone(p)); }
function cleanText(s, max) { return String(s ?? '').replace(/[\r\n\t]+/g, ' ').replace(/[{}]/g, '').trim().slice(0, max); }
function dayName(date) { return AR_DAYS[weekdayIdx(date)]; }
function slotKey(date, time) { return normDate(date) + ' ' + normTime(time); }
function str(v) { return v === undefined || v === null ? '' : String(v).trim(); }

// صفوف عقدة Google Sheets → كائنات (نتجاهل العنصر الفارغ الناتج عن Always Output Data)
function sheetRows(items) {
  return (items || []).map((i) => i.json || {}).filter((r) => r && Object.keys(r).some((k) => k !== 'row_number' && str(r[k]) !== ''));
}

// ورقة Clinic: إعدادات + خدمات + صور
function parseClinic(rows) {
  const settings = {}; const services = []; const images = {};
  for (const r of rows) {
    const type = normAr(r['النوع']); const name = str(r['الاسم']); const value = str(r['القيمة']);
    if (!name) continue;
    if (type === normAr('إعداد')) settings[name] = value;
    else if (type === normAr('خدمة')) services.push({ name, price: value, notes: str(r['الشرح']) });
    else if (type === normAr('صورة') && /^https?:\/\//.test(value)) images[name] = value;
  }
  return { settings, services, images };
}

// حساب الأوقات المتاحة انطلاقاً من إعدادات العيادة والمواعيد المؤكدة
function computeFreeSlots(settings, appts, now) {
  const days = String(settings.working_days || '').split(/[,،\s]+/).map(normAr).filter(Boolean);
  const open = toMin(settings.open_time) ?? 8 * 60;
  const close = toMin(settings.close_time) ?? 16 * 60;
  const bs = toMin(settings.break_start);
  const be = toMin(settings.break_end);
  const step = Math.max(5, parseInt(settings.slot_minutes, 10) || 30);
  const ahead = Math.min(30, Math.max(1, parseInt(settings.days_ahead, 10) || 7));
  const notice = Math.max(0, parseInt(settings.min_notice_minutes, 10) || 60);
  const closed = new Set(String(settings.closed_dates || '').split(/[,،\s]+/).map(normDate).filter(Boolean));
  const taken = new Set(appts.filter((a) => str(a[COL.status]) === ACTIVE).map((a) => slotKey(a[COL.date], a[COL.time])));
  const out = [];
  for (let i = 0; i < ahead; i++) {
    const date = addDays(now.date, i);
    const day = dayName(date);
    if (days.length && !days.includes(normAr(day))) continue;
    if (closed.has(date)) continue;
    const times = [];
    for (let t = open; t + step <= close; t += step) {
      if (bs != null && be != null && t < be && t + step > bs) continue;
      if (i === 0 && t < now.minutes + notice) continue;
      const tm = fromMin(t);
      if (!taken.has(date + ' ' + tm)) times.push(tm);
    }
    if (times.length) out.push({ date, day, times });
  }
  return out;
}
function firstSlots(free, n) {
  const res = [];
  for (const d of free) for (const t of d.times) { if (res.length < n) res.push(`${d.day} ${d.date} على ${t}`); }
  return res;
}
