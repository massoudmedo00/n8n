// 5. التحقق من رد المساعد: لا يُنفَّذ أي إجراء إلا إذا كان صحيحاً 100%
const msg = $('1. قراءة الرسالة').first().json;
const ctx = $('3. تجهيز السياق').first().json;
const inp = $input.first().json;

const TECH_ERROR = 'عذراً 🙏 عندنا مشكل تقني صغير. أحد موظفي العيادة سيتواصل معك في أقرب وقت.';
let ai = null;
let rawText = '';
if (!inp.error) {
  rawText = typeof inp.text === 'string' ? inp.text : JSON.stringify(inp.text ?? inp.output ?? inp);
  try {
    const m = rawText.match(/\{[\s\S]*\}/);
    ai = JSON.parse(m ? m[0] : rawText);
  } catch (e) { ai = null; }
}

let out;
if (ai && typeof ai === 'object' && typeof ai.reply === 'string' && ai.reply.trim()) {
  out = {
    action: ['none', 'book', 'cancel', 'reschedule', 'handoff'].includes(ai.action) ? ai.action : 'none',
    reply: ai.reply.trim().slice(0, 1500),
    date: normDate(ai.date), time: normTime(ai.time),
    patient_name: cleanText(ai.patient_name, 60),
    service: cleanText(ai.service, 60),
    old_booking_id: cleanText(ai.booking_id, 40),
    reason: cleanText(ai.reason, 200),
  };
} else if (!inp.error && rawText && !/^\s*[{[]/.test(rawText)) {
  out = { action: 'none', reply: rawText.trim().slice(0, 1500) }; // ردّ نصي عادي بدون JSON
} else {
  out = { action: 'handoff', reply: TECH_ERROR, reason: 'خطأ تقني في المساعد الذكي: ' + cleanText(inp.error?.message || inp.error || 'رد غير مفهوم', 150) };
}

const freeSet = new Set();
(ctx.free_slots || []).forEach((d) => d.times.forEach((t) => freeSet.add(d.date + ' ' + t)));
const suggest = firstSlots(ctx.free_slots || [], 4);
const suggestTxt = suggest.length ? 'الأوقات المتاحة القريبة:\n' + suggest.map((s) => '• ' + s).join('\n') : 'لا توجد أوقات متاحة حالياً.';
const findMine = (id) => (ctx.patient_appts || []).find((a) => a.id === id);

out.status_updates = [];
if (out.action === 'book' || out.action === 'reschedule') {
  const old = out.action === 'reschedule' ? findMine(out.old_booking_id) : null;
  if (!out.patient_name && old) out.patient_name = cleanText(old.name, 60);
  if (!out.service && old) out.service = cleanText(old.service, 60);
  if (!out.patient_name) out.patient_name = cleanText(ctx.known_name, 60);
  if (out.action === 'reschedule' && !old) {
    out = { action: 'none', reply: 'لم أجد هذا الموعد في مواعيدك القادمة. هل يمكنك تحديد الموعد الذي تريد تغييره؟', status_updates: [] };
  } else if (!freeSet.has(out.date + ' ' + out.time)) {
    out = { action: 'none', reply: 'عذراً، هذا الوقت غير متاح. ' + suggestTxt + '\nأي وقت يناسبك؟', status_updates: [] };
  } else if (out.patient_name.length < 2) {
    out = { action: 'none', reply: 'من فضلك، ما هو الاسم الكامل للمريض حتى أسجل الموعد؟', status_updates: [] };
  } else {
    out.booking_id = 'B' + Date.now().toString(36).toUpperCase() + Math.random().toString(36).slice(2, 6).toUpperCase();
    out.append_values = [
      out.booking_id, out.date, out.time, out.patient_name, msg.phone, out.service, ACTIVE,
      `${ctx.now.date} ${ctx.now.time}`,
      out.action === 'reschedule' ? `واتساب - بدل الموعد ${out.old_booking_id}` : 'واتساب',
    ];
  }
} else if (out.action === 'cancel') {
  const a = findMine(out.old_booking_id);
  if (!a) {
    out = { action: 'none', reply: 'لم أجد هذا الموعد في مواعيدك القادمة. هل يمكنك تحديد الموعد الذي تريد إلغاءه؟', status_updates: [] };
  } else {
    out.status_updates = [{ range: `Appointments!G${a.row}`, values: [['ملغى']] }];
  }
} else if (out.action === 'handoff') {
  out.handoff_values = [
    `${ctx.now.date} ${ctx.now.time}`, msg.phone, cleanText(ctx.known_name || msg.wa_name, 60),
    out.reason || 'طلب التحدث مع موظف', cleanText(msg.text, 500), 'جديد',
  ];
  const staff = normPhone(ctx.settings?.staff_phone);
  out.staff_phone = staff;
  out.staff_text = `🔔 مريض يحتاج تواصل\nالهاتف: +${msg.phone}\nالاسم: ${cleanText(ctx.known_name || msg.wa_name, 60) || '-'}\nالسبب: ${out.handoff_values[3]}\nرسالته: ${cleanText(msg.text, 300)}`;
}
return [{ json: out }];
