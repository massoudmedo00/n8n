// ===== مكتبة مشتركة (تُنسخ تلقائياً داخل عُقد الكود) =====
const AR_DAYS = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
const COL = {
  id: 'رقم_الحجز', date: 'التاريخ', time: 'الساعة', name: 'اسم_المريض', phone: 'الهاتف',
  service: 'الخدمة', status: 'الحالة', created: 'تاريخ_التسجيل', notes: 'ملاحظات',
};
const APPT_HEADERS = [COL.id, COL.date, COL.time, COL.name, COL.phone, COL.service, COL.status, COL.created, COL.notes];
const CONV_HEADERS = ['الهاتف', 'الاسم', 'المحادثة', 'آخر_رسالة', 'آخر_تحديث'];
const ACTIVE = 'مؤكد';
const HISTORY_SIZE = 12;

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
function normTime(t) { const n = toMin(t); return n == null ? String(t || '').trim() : fromMin(n); }
function normDate(s) {
  s = String(s || '').trim();
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s);
  if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(s); // صيغة جزائرية يوم/شهر/سنة
  if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  return s;
}
function normPhone(p) { return String(p || '').replace(/\D/g, ''); }
function cleanText(s, max) { return String(s || '').replace(/[\r\n\t]+/g, ' ').replace(/[{}]/g, '').trim().slice(0, max); }
function dayName(date) { return AR_DAYS[weekdayIdx(date)]; }

function rowsToObjects(values) {
  if (!values || !values.length) return [];
  const h = values[0].map((x) => String(x).trim());
  return values.slice(1).map((r, i) => {
    const o = { _row: i + 2 };
    h.forEach((k, j) => { o[k] = r[j] !== undefined && r[j] !== null ? String(r[j]).trim() : ''; });
    return o;
  });
}
function parseSettings(values) {
  const s = {};
  (values || []).slice(1).forEach((r) => { if (r && r[0]) s[String(r[0]).trim()] = String(r[1] ?? '').trim(); });
  return s;
}
function slotKey(date, time) { return normDate(date) + ' ' + normTime(time); }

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
  const taken = new Set(appts.filter((a) => a[COL.status] === ACTIVE).map((a) => slotKey(a[COL.date], a[COL.time])));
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
