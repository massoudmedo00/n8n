// 11. تجهيز الإرسال: النص النهائي + صورة (إن وُجدت) + هل نرد بالصوت؟
const m = $('6. تجهيز السياق').first().json;
const v = $('8. التحقق من الرد').first().json;
const c = $('10. فحص التعارض');
const conflict = c.isExecuted ? c.first().json : null;
let text = String(conflict ? conflict.final_reply : v.reply);

// إذا فشل تحديث حالة موعد في الجدول (بعد كل المحاولات)، لا نرسل للمريض شيئاً غير صحيح
const upd = $('9ج. تحديث حالة المواعيد');
const updFailed = upd.isExecuted && upd.all().some((i) => i.json && i.json.error);
if (updFailed) {
  if (v.action === 'cancel') text = 'عذراً 🙏 بسبب مشكل تقني لم نتمكن من إلغاء موعدك الآن. حاول مرة أخرى بعد قليل، أو اتصل بالعيادة.';
  else if (conflict && conflict.outcome === 'conflict') text = 'عذراً 🙏 بسبب مشكل تقني لم نتمكن من التأكد من موعدك. سيتواصل معك موظف العيادة للتأكيد.';
  else if (v.action === 'reschedule') text += '\n(ملاحظة: لم نتمكن من إلغاء موعدك القديم تلقائياً، سيتواصل معك موظف العيادة.)';
}
const voiceOn = ['true', 'yes', 'نعم', '1'].includes(String(m.voice_replies || '').trim().toLowerCase());
return [{
  json: {
    psid: m.psid,
    final_text: text.slice(0, 1900),
    image_url: conflict && conflict.outcome !== 'booked' ? '' : (v.image_url || ''),
    voice: Boolean(m.voice_in && voiceOn),
    tts_text: text.replace(/[•*_#]/g, '').slice(0, 700),
    tts_model: m.tts_model,
    tts_voice: m.tts_voice,
  },
}];
