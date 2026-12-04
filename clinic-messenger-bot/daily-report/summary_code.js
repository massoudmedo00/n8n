// ملخص حجوزات اليوم للطبيب — يقرأ الإعدادات والمواعيد ويجهّز رسالة تيليغرام واحدة
const TZ = 'Africa/Algiers';
const str = (v) => (v === undefined || v === null ? '' : String(v).trim());
const esc = (s) => str(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// الإعدادات من ورقة Clinic
const settings = {};
for (const it of $('قراءة إعدادات العيادة').all()) {
  const r = it.json;
  if (str(r['الاسم'])) settings[str(r['الاسم'])] = str(r['القيمة']);
}
const chatId = settings.doctor_telegram_chat_id || str($('⚙️ الإعدادات').first().json.chat_id);
if (!chatId || chatId.startsWith('ضع')) {
  throw new Error('ما كاينش doctor_telegram_chat_id في ورقة Clinic. زيد سطر: إعداد | doctor_telegram_chat_id | رقم المحادثة');
}

// تاريخ اليوم وغدوة بتوقيت الجزائر بصيغة YYYY-MM-DD
const fmt = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
const today = fmt(new Date());
const tomorrow = fmt(new Date(Date.now() + 24 * 3600 * 1000));

// توحيد صيغة التاريخ (نص، أو رقم تسلسلي من Google Sheets، أو d/m/yyyy)
function normDate(v) {
  if (typeof v === 'number' && v > 30000) {
    return new Date(Math.round((v - 25569) * 86400 * 1000)).toISOString().slice(0, 10);
  }
  const s = str(v);
  let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/);
  if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  return s;
}
function normTime(v) {
  if (typeof v === 'number' && v < 1) {
    const mins = Math.round(v * 1440);
    return `${String(Math.floor(mins / 60)).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')}`;
  }
  const m = str(v).match(/^(\d{1,2}):(\d{2})/);
  return m ? `${m[1].padStart(2, '0')}:${m[2]}` : str(v);
}

const rows = $input.all().map((i) => i.json).filter((r) => str(r['رقم_الحجز']) || str(r['اسم_المريض']));
const ACTIVE = 'مؤكد';
const isActive = (r) => str(r['الحالة']) === ACTIVE;
const todayAll = rows.filter((r) => normDate(r['التاريخ']) === today);
const todayList = todayAll.filter(isActive).sort((a, b) => normTime(a['الساعة']).localeCompare(normTime(b['الساعة'])));
const cancelled = todayAll.filter((r) => str(r['الحالة']).startsWith('ملغى')).length;
const tomorrowCount = rows.filter((r) => normDate(r['التاريخ']) === tomorrow && isActive(r)).length;

const dayName = new Intl.DateTimeFormat('ar-DZ', { timeZone: TZ, weekday: 'long' }).format(new Date());
const clinic = settings.clinic_name || 'العيادة';

let text = `🩺 <b>${esc(clinic)}</b>\n📅 حجوزات اليوم: ${esc(dayName)} ${today}\n\n`;
if (!todayList.length) {
  text += 'ما كاين حتى موعد مؤكد اليوم.\n';
} else {
  todayList.forEach((r, i) => {
    const phone = str(r['الهاتف']);
    const service = str(r['الخدمة']);
    text += `${i + 1}. <b>${esc(normTime(r['الساعة']))}</b> — ${esc(r['اسم_المريض'] || 'بدون اسم')}`;
    if (service) text += ` · ${esc(service)}`;
    if (phone) text += `\n     📞 ${esc(phone)}`;
    text += '\n';
  });
}
text += `\n✅ المجموع: <b>${todayList.length}</b> موعد`;
if (cancelled) text += `\n❌ ملغاة اليوم: ${cancelled}`;
text += `\n🔜 غدوة: ${tomorrowCount} موعد`;

return [{ json: { chat_id: chatId, text, today, total: todayList.length } }];
