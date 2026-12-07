// 11. تجهيز الإرسال: النص النهائي + صورة (إن وُجدت) + هل نرد بالصوت؟
const m = $('6. تجهيز السياق').first().json;
const v = $('8. التحقق من الرد').first().json;
const c = $('10. فحص التعارض');
const conflict = c.isExecuted ? c.first().json : null;
let text = String(conflict ? conflict.final_reply : v.reply);

// إذا فشل تحديث حالة موعد في الجدول (بعد كل المحاولات)، لا نرسل للمريض شيئاً غير صحيح
const upd = $('9ج. تحديث حالة المواعيد');
const updFailed = upd.isExecuted && upd.all().some((i) => i.json && i.json.error);
const FR = m.lang === 'fr';
if (updFailed) {
  if (v.action === 'cancel') text = FR ? 'Désolé 🙏 un souci technique m\'empêche d\'annuler maintenant. Réessayez dans une minute ou appelez la clinique.' : 'سمحلي 🙏 صرا مشكل تقني وما قدرتش نلغي موعدك دُرك. عاود بعد دقيقة ولا عيّط للعيادة.';
  else if (conflict && conflict.outcome === 'conflict') text = FR ? 'Désolé 🙏 un souci technique m\'empêche de vérifier votre rendez-vous. La clinique vous appellera pour confirmer.' : 'سمحلي 🙏 صرا مشكل تقني وما قدرتش نتأكد من تسجيل موعدك. العيادة تعيطلك باش تأكدلك.';
  else if (v.action === 'reschedule') text += FR ? '\n(Je n\'ai pas pu annuler l\'ancien rendez-vous, la clinique vous appellera.)' : '\n(ملاحظة: ما قدرتش نلغي موعدك القديم وحدي، العيادة تعيطلك.)';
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
