// 3. تجهيز السياق: نحوّل بيانات Google Sheets إلى معلومات يفهمها المساعد
const msg = $('1. قراءة الرسالة').first().json;
const ranges = $input.first().json.valueRanges || [];
const [settingsR, servicesR, apptsR, convR] = ranges.map((r) => r.values || []);

const apptHeader = (apptsR[0] || []).map((x) => String(x).trim());
if (APPT_HEADERS.some((h, i) => apptHeader[i] !== h)) {
  throw new Error('ورقة Appointments: يجب أن تكون الأعمدة بهذا الترتيب: ' + APPT_HEADERS.join(' | '));
}
const convHeader = (convR[0] || []).map((x) => String(x).trim());
if (CONV_HEADERS.some((h, i) => convHeader[i] !== h)) {
  throw new Error('ورقة Conversations: يجب أن تكون الأعمدة بهذا الترتيب: ' + CONV_HEADERS.join(' | '));
}

const settings = parseSettings(settingsR);
const services = (servicesR || []).slice(1).filter((r) => r && r[0])
  .map((r) => ({ name: String(r[0]).trim(), price: String(r[1] ?? '').trim(), notes: String(r[2] ?? '').trim() }));
const appts = rowsToObjects(apptsR);
const now = nowParts(msg.timezone);
const nowKey = now.date + ' ' + now.time;
const myPhone = normPhone(msg.phone);

// المحادثة السابقة + منع معالجة نفس الرسالة مرتين
const convs = rowsToObjects(convR);
const conv = convs.find((c) => normPhone(c['الهاتف']) === myPhone) || null;
if (conv && msg.msg_id && conv['آخر_رسالة'] === msg.msg_id) return [];
let history = [];
try { history = JSON.parse(conv?.['المحادثة'] || '[]'); } catch (e) { history = []; }
if (!Array.isArray(history)) history = [];

// مواعيد هذا المريض فقط (لا يرى مواعيد غيره أبداً)
const mine = appts.filter((a) => normPhone(a[COL.phone]) === myPhone);
const upcoming = mine
  .filter((a) => a[COL.status] === ACTIVE && slotKey(a[COL.date], a[COL.time]) >= nowKey)
  .sort((a, b) => slotKey(a[COL.date], a[COL.time]).localeCompare(slotKey(b[COL.date], b[COL.time])))
  .map((a) => ({
    id: a[COL.id], date: normDate(a[COL.date]), time: normTime(a[COL.time]),
    service: a[COL.service], name: a[COL.name], row: a._row,
  }));
const knownName = (mine.length ? mine[mine.length - 1][COL.name] : '') || '';

const free = computeFreeSlots(settings, appts, now);

const lines = [];
lines.push(`الآن: ${dayName(now.date)} ${now.date} الساعة ${now.time} (توقيت الجزائر).`);
lines.push('', 'معلومات العيادة:');
const info = [
  ['الاسم', settings.clinic_name], ['العنوان', settings.address], ['الهاتف', settings.phone],
  ['أيام العمل', settings.working_days],
  ['ساعات العمل', settings.open_time && `${settings.open_time} إلى ${settings.close_time}`],
  ['الاستراحة', settings.break_start && `${settings.break_start} إلى ${settings.break_end}`],
  ['معلومات إضافية', settings.extra_info],
];
info.forEach(([k, v]) => { if (v) lines.push(`- ${k}: ${cleanText(v, 500)}`); });
lines.push('', 'الخدمات والأسعار:');
if (services.length) services.forEach((s) => lines.push(`- ${cleanText(s.name, 80)}: ${cleanText(s.price, 40)}${s.notes ? ' (' + cleanText(s.notes, 120) + ')' : ''}`));
else lines.push('- (غير محددة)');
lines.push('', 'الأوقات المتاحة للحجز (لا تقترح أي وقت خارج هذه القائمة):');
if (free.length) free.forEach((d) => lines.push(`- ${d.day} ${d.date}: ${d.times.join('، ')}`));
else lines.push('- لا توجد أوقات متاحة حالياً');
lines.push('', 'مواعيد هذا المريض القادمة:');
if (upcoming.length) upcoming.forEach((a) => lines.push(`- [${a.id}] ${dayName(a.date)} ${a.date} الساعة ${a.time} — ${cleanText(a.service, 60) || 'بدون خدمة محددة'} — باسم ${cleanText(a.name, 60)}`));
else lines.push('- لا توجد');
lines.push('', `اسم المريض في واتساب: ${cleanText(msg.wa_name, 60) || 'غير معروف'}`);
lines.push(`الاسم المسجل في مواعيد سابقة: ${cleanText(knownName, 60) || 'لا يوجد'}`);
lines.push('', 'المحادثة السابقة:');
if (history.length) history.forEach((h) => lines.push(`${h.r === 'p' ? 'المريض' : 'أنت'}: ${cleanText(h.t, 600)}`));
else lines.push('(أول رسالة من هذا المريض)');
lines.push('', 'رسالة المريض الجديدة:', cleanText(msg.text, 1000));

return [{
  json: {
    prompt: lines.join('\n'),
    now,
    settings,
    free_slots: free,
    patient_appts: upcoming,
    known_name: knownName,
    conv_row: conv ? conv._row : 0,
    history,
  },
}];
