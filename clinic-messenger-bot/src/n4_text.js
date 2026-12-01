// 4. نص الرسالة النهائي الذي يقرؤه المساعد (بعد تفريغ الصوت أو وصف الصورة)
const m = $('3. نوع المحتوى').first().json;
const geminiText = (name) => {
  const n = $(name);
  if (!n.isExecuted) return null;
  const j = n.first().json || {};
  if (j.error) return '';
  return (j.content?.parts || []).map((p) => p.text || '').join(' ').trim();
};
let userText = m.text;
if (m.kind === 'audio') {
  const t = geminiText('🎤 تفريغ الصوت');
  userText = t ? `🎤 (رسالة صوتية من المريض): ${t}` : '🎤 (أرسل المريض رسالة صوتية لكن لم نتمكن من سماعها، اطلب منه إعادتها أو الكتابة)';
} else if (m.kind === 'image') {
  const t = geminiText('🖼️ قراءة الصورة');
  userText = `🖼️ (أرسل المريض صورة) ${t ? 'محتواها: ' + t : 'لم نتمكن من قراءتها'}${m.text ? ' — ومعها النص: ' + m.text : ''}`;
} else if (m.kind === 'sticker') {
  userText = '👍';
} else if (m.kind === 'other') {
  userText = `(أرسل المريض ملفاً من نوع "${m.att_type || 'غير معروف'}" لا نستطيع قراءته. اطلب منه الكتابة أو إرسال صوت أو صورة)`;
}
return [{ json: { ...m, user_text: cleanText(userText, 1500), voice_in: m.kind === 'audio' } }];
