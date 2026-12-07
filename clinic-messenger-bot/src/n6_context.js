// 6. تجهيز السياق: معلومات العيادة + الأوقات المتاحة + مواعيد هذا المريض فقط
// إذا فشلت قراءة الشيت، فرع «رد: عطل تقني» راه بعث رسالة الاعتذار → نحبسو هنا بلا ما نكمّلو (alwaysOutputData يطلّع عنصر فارغ)
const readFailed = ['5أ. قراءة معلومات العيادة', '5ب. قراءة المواعيد'].some((n) => {
  try { return $(n).all(1).length > 0; } catch (e) { return false; }
});
if (readFailed) return [];
const m = $('4. نص الرسالة').first().json;
const clinicRows = sheetRows($('5أ. قراءة معلومات العيادة').all());
const appts = sheetRows($('5ب. قراءة المواعيد').all());
// ملفات المرضى (ورقة Patients): إذا تعذّرت قراءتها نكمل بدونها
let patientFiles = [];
try { patientFiles = sheetRows($('5ج. قراءة ملفات المرضى').all()).filter((r) => !r.error && str(r['رقم_الملف'])); } catch (e) { patientFiles = []; }

if (!clinicRows.length || !('النوع' in clinicRows[0]) || !('القيمة' in clinicRows[0])) {
  throw new Error('ورقة Clinic فارغة أو أسماء الأعمدة غير صحيحة. المطلوب: النوع | الاسم | القيمة | الشرح');
}
if (appts.length && (!(COL.id in appts[0]) || !(COL.chat in appts[0]) || !(COL.status in appts[0]))) {
  throw new Error('ورقة Appointments: أسماء الأعمدة غير صحيحة. راجع القالب.');
}

const { settings, services, images } = parseClinic(clinicRows);
const now = nowParts(m.timezone || 'Africa/Algiers');
const nowKey = now.date + ' ' + now.time;

// مواعيد هذا المريض (حسب معرّف محادثته في مسنجر)
const mine = appts.filter((a) => str(a[COL.chat]) === m.psid);
const upcoming = mine
  .filter((a) => str(a[COL.status]) === ACTIVE && slotKey(a[COL.date], a[COL.time]) >= nowKey)
  .sort((a, b) => slotKey(a[COL.date], a[COL.time]).localeCompare(slotKey(b[COL.date], b[COL.time])))
  .map((a) => ({
    id: str(a[COL.id]), date: normDate(a[COL.date]), time: normTime(a[COL.time]),
    service: str(a[COL.service]), name: str(a[COL.name]), phone: normPhone(a[COL.phone]),
  }));
const last = mine[mine.length - 1] || {};
// الأشخاص اللي عندهم ملف من هذا الحساب (الأم تقدر تحجز لروحها ولولادها)
const myFiles = patientFiles.filter((f) => str(f['معرف_المحادثة']) === m.psid)
  .sort((a, b) => str(b['آخر_موعد']).localeCompare(str(a['آخر_موعد'])));
const lastFile = myFiles[0] || {};
const knownName = str(lastFile['الاسم']) || str(last[COL.name]);
const knownPhone = validPhone(lastFile['الهاتف']) ? normPhone(lastFile['الهاتف']) : (validPhone(last[COL.phone]) ? normPhone(last[COL.phone]) : '');

const free = computeFreeSlots(settings, appts, now);

const L = [];
L.push('==================== بيانات حقيقية من نظام العيادة ====================');
L.push(`الآن: ${dayName(now.date)} ${now.date} الساعة ${now.time} (توقيت الجزائر).`);
L.push('', 'معلومات العيادة:');
[
  ['الاسم', settings.clinic_name], ['العنوان', settings.address], ['الهاتف', settings.phone],
  ['أيام العمل', settings.working_days],
  ['ساعات العمل', settings.open_time && `${settings.open_time} إلى ${settings.close_time}`],
  ['الاستراحة', settings.break_start && `${settings.break_start} إلى ${settings.break_end}`],
  ['معلومات إضافية', settings.extra_info],
].forEach(([k, v]) => { if (v) L.push(`- ${k}: ${cleanText(v, 500)}`); });
L.push('', 'الخدمات والأسعار:');
if (services.length) services.forEach((s) => L.push(`- ${cleanText(s.name, 80)}: ${cleanText(s.price, 40)}${s.notes ? ' (' + cleanText(s.notes, 120) + ')' : ''}`));
else L.push('- (غير محددة)');
L.push('', 'صور يمكنك إرسالها (ضع اسمها في الحقل image):');
L.push(Object.keys(images).length ? '- ' + Object.keys(images).join('، ') : '- لا توجد');
L.push('', 'الأوقات المتاحة للحجز (لا تقترح أي وقت خارج هذه القائمة):');
if (free.length) free.forEach((d) => L.push(`- ${d.day} ${d.date}: ${d.times.join('، ')}`));
else L.push('- لا توجد أوقات متاحة حالياً');
L.push('', 'مواعيد هذا المريض القادمة (هذه هي الحقيقة حتى لو قالت المحادثة غير ذلك):');
if (upcoming.length) upcoming.forEach((a) => L.push(`- [${a.id}] ${dayName(a.date)} ${a.date} الساعة ${a.time} — ${cleanText(a.service, 60) || 'بدون خدمة محددة'} — باسم ${cleanText(a.name, 60)}`));
else L.push('- لا توجد');
L.push('', 'ملفات المرضى المسجلة من هذا الحساب (لا تسأله إنشاء ملف، الملف يُنشأ تلقائياً عند الحجز):');
if (myFiles.length) myFiles.slice(0, 5).forEach((f) => L.push(`- ${cleanText(f['الاسم'], 60)} — ${normPhone(f['الهاتف'])} — آخر موعد: ${str(f['آخر_موعد']) || '-'}`));
else L.push('- لا يوجد (مريض جديد)');
L.push('إذا كان عنده ملف واحد فاستعمل اسمه وهاتفه مباشرة واسأله فقط هل الموعد له. إذا كانت عدة ملفات اسأله لمن الموعد.');
L.push('', `الاسم المسجل سابقاً: ${cleanText(knownName, 60) || 'لا يوجد'}`);
L.push(`رقم الهاتف المسجل سابقاً: ${knownPhone || 'لا يوجد'}`);
// لغة الرسالة: نحددوها بالكود باش النموذج ما يغلطش
const ut = String(m.user_text || '').toLowerCase();
const FR = /\b(je|j'|vous|bonjour|bonsoir|merci|rendez|rdv|voudrais|veux|pour|mon|ma|mes|fils|fille|demain|matin|apr[eè]s|c'est|est-ce|combien|prix|consultation|docteur|oui|non|svp|s'il|annul\w*|annuler)\b/g;
const frHits = (ut.match(FR) || []).length;
const lang = !/[\u0600-\u06FF]/.test(ut) && frHits >= 2 ? 'fr' : 'ar';
L.push('', lang === 'fr'
  ? 'لغة الرد: الشخص كتب بالفرنسية ← اكتب reply بالفرنسية البسيطة كامل (Bonjour, rendez-vous, samedi à 9h...).'
  : 'لغة الرد: الدارجة الجزائرية بالحروف العربية.');

return [{
  json: {
    ...m,
    context: L.join('\n'),
    now,
    settings,
    images,
    free_slots: free,
    patient_appts: upcoming,
    known_name: knownName,
    known_phone: knownPhone,
    lang,
    patient_files: myFiles.map((f) => ({ id: str(f['رقم_الملف']), name: str(f['الاسم']), phone: normPhone(f['الهاتف']), created: str(f['تاريخ_الإنشاء']), count: Number(f['عدد_المواعيد']) || 0 })),
  },
}];
