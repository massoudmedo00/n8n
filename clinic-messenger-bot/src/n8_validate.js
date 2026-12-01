// 8. التحقق من رد المساعد: لا يُنفَّذ أي إجراء إلا إذا كان صحيحاً 100%
const ctx = $('6. تجهيز السياق').first().json;
const inp = $input.first().json;

const TECH_ERROR = 'عذراً 🙏 عندنا مشكل تقني صغير. أحد موظفي العيادة سيتواصل معك في أقرب وقت.';
let ai = null;
let rawText = '';
if (!inp.error) {
  rawText = typeof inp.output === 'string' ? inp.output : JSON.stringify(inp.output ?? inp.text ?? '');
  try {
    const mm = rawText.match(/\{[\s\S]*\}/);
    ai = JSON.parse(mm ? mm[0] : rawText);
  } catch (e) { ai = null; }
}

let out;
if (ai && typeof ai === 'object' && typeof ai.reply === 'string' && ai.reply.trim()) {
  out = {
    action: ['none', 'book', 'cancel', 'reschedule', 'handoff'].includes(ai.action) ? ai.action : 'none',
    reply: ai.reply.trim().slice(0, 1900),
    date: normDate(ai.date), time: normTime(ai.time),
    patient_name: cleanText(ai.patient_name, 60),
    patient_phone: normPhone(ai.patient_phone),
    service: cleanText(ai.service, 60),
    old_booking_id: cleanText(ai.booking_id, 40),
    reason: cleanText(ai.reason, 200),
    image: cleanText(ai.image, 40),
  };
} else if (!inp.error && rawText && !/^\s*[{[]/.test(rawText)) {
  out = { action: 'none', reply: rawText.trim().slice(0, 1900) }; // ردّ نصي عادي بدون JSON
} else {
  out = { action: 'handoff', reply: TECH_ERROR, reason: 'خطأ تقني في المساعد الذكي: ' + cleanText(inp.error?.message || inp.error || 'رد غير مفهوم', 150) };
}

const freeSet = new Set();
(ctx.free_slots || []).forEach((d) => d.times.forEach((t) => freeSet.add(d.date + ' ' + t)));
const suggest = firstSlots(ctx.free_slots || [], 4);
const suggestTxt = suggest.length ? 'الأوقات المتاحة القريبة:\n' + suggest.map((s) => '• ' + s).join('\n') : 'لا توجد أوقات متاحة حالياً.';
const findMine = (id) => (ctx.patient_appts || []).find((a) => a.id === id);
const stamp = `${ctx.now.date} ${ctx.now.time}`;
const deny = (reply) => ({ action: 'none', reply });

if (out.action === 'book' || out.action === 'reschedule') {
  const old = out.action === 'reschedule' ? findMine(out.old_booking_id) : null;
  out.patient_name = out.patient_name || (old && old.name) || ctx.known_name || '';
  out.patient_phone = validPhone(out.patient_phone) ? out.patient_phone : ((old && validPhone(old.phone) && old.phone) || ctx.known_phone || '');
  out.service = out.service || (old && old.service) || '';
  if (out.action === 'reschedule' && !old) {
    out = deny('لم أجد هذا الموعد في مواعيدك القادمة. هل يمكنك تحديد الموعد الذي تريد تغييره؟');
  } else if (!freeSet.has(out.date + ' ' + out.time)) {
    out = deny('عذراً، هذا الوقت غير متاح. ' + suggestTxt + '\nأي وقت يناسبك؟');
  } else if (cleanText(out.patient_name, 60).length < 2) {
    out = deny('من فضلك، ما هو الاسم الكامل للمريض حتى أسجل الموعد؟');
  } else if (!validPhone(out.patient_phone)) {
    out = deny('من فضلك، أرسل لي رقم هاتفك (مثال: 0661234567) حتى تتواصل معك العيادة عند الحاجة.');
  } else {
    out.booking_id = 'B' + Date.now().toString(36).toUpperCase() + Math.random().toString(36).slice(2, 6).toUpperCase();
    // نفس أسماء أعمدة ورقة Appointments (عقدة Google Sheets تربطها تلقائياً)
    Object.assign(out, {
      [COL.id]: out.booking_id, [COL.date]: out.date, [COL.time]: out.time, [COL.name]: out.patient_name,
      [COL.phone]: out.patient_phone, [COL.service]: out.service, [COL.status]: ACTIVE, [COL.created]: stamp,
      [COL.notes]: out.action === 'reschedule' ? `بدل الموعد ${out.old_booking_id}` : '',
      [COL.channel]: CHANNEL, [COL.chat]: ctx.psid,
    });
  }
} else if (out.action === 'cancel') {
  const a = findMine(out.old_booking_id);
  if (!a) out = deny('لم أجد هذا الموعد في مواعيدك القادمة. هل يمكنك تحديد الموعد الذي تريد إلغاءه؟');
  else out.status_items = [{ [COL.id]: a.id, [COL.status]: 'ملغى' }];
} else if (out.action === 'handoff') {
  // نفس أسماء أعمدة ورقة Handoffs
  Object.assign(out, {
    'التاريخ': stamp, 'القناة': CHANNEL, 'معرف_المحادثة': ctx.psid,
    'الاسم': cleanText(ctx.known_name, 60), 'الهاتف': ctx.known_phone || normPhone(out.patient_phone),
    'السبب': out.reason || 'طلب التحدث مع موظف', 'رسالة_المريض': cleanText(ctx.user_text, 500),
    'رابط_المرفق': ctx.att_url || '', 'الحالة': 'جديد',
  });
}
out.image_url = (ctx.images || {})[out.image || ''] || '';
out.status_items = out.status_items || [];
return [{ json: out }];
