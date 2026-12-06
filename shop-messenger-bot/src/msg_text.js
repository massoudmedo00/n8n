// 4. نص الرسالة النهائي اللي يقراه المساعد (بعد تفريغ الصوت ولا وصف الصورة)
const m = $('3. نوع المحتوى').first().json;
const geminiText = (name) => {
  const n = $(name);
  if (!n.isExecuted) return null;
  const j = n.first().json || {};
  if (j.error) return '';
  return (j.content?.parts || []).map((p) => p.text || '').join(' ').trim();
};
let userText = String(m.text || '').trim();
if (m.kind === 'audio') {
  const t = geminiText('🎤 تفريغ الصوت');
  userText = t ? `🎤 (رسالة صوتية من الزبون): ${t}` : '🎤 (الزبون بعث رسالة صوتية وما قدرناش نسمعوها، اطلب منو يعاودها ولا يكتب)';
} else if (m.kind === 'image') {
  const t = geminiText('🖼️ قراءة الصورة');
  userText = `🖼️ (الزبون بعث صورة) ${t ? 'فيها: ' + t : 'ما قدرناش نقراوها'}${m.text ? ' — ومعاها النص: ' + m.text : ''}`;
} else if (m.kind === 'sticker') {
  userText = '👍';
} else if (m.kind === 'other') {
  userText = `(الزبون بعث ملف من نوع "${m.att_type || 'غير معروف'}" ما نقدروش نقراوه. اطلب منو يكتب ولا يبعث صورة)`;
}
return [{ json: { ...m, user_text: userText.slice(0, 1500) } }];
