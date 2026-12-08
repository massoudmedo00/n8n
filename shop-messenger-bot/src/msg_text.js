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
// لغة الزبون: نقراو النص الأصلي (ماشي المقدمة بالعربية): فرنسية ولا دارجة (حتى Arabizi = دارجة)
function detectLang(t) {
  t = String(t || '');
  const lat = (t.match(/[a-zàâçéèêëîïôûùüÿœ]/gi) || []).length; const ar = (t.match(/[\u0600-\u06FF]/g) || []).length;
  const FRW = /(^|[^a-zà-ÿ])(bonjour|bonsoir|salut|je|j'|vous|votre|svp|s'il|merci|combien|prix|livraison|commande[rz]?|voudrais|veux|est|pour|avec|taille|couleur|oui|non|adresse|disponible|domicile|bureau|annule[rz]?)(?![a-zà-ÿ])/i;
  const ARABIZI = /(^|[^a-z])(slm|salam|salem|chhal|ch7al|chehal|wach|wech|kach|kayen|kayn|nheb|n7eb|bghit|rani|raki|mlih|sahit|saha|khouya|khoya|labas|wesh|bsah|nchallah|inchallah)(?![a-z])|[a-z][2379][a-z]/i;
  return lat > ar && FRW.test(t) && !ARABIZI.test(t) ? 'fr' : 'ar';
}
const said = m.kind === 'audio' ? (geminiText('🎤 تفريغ الصوت') || '') : String(m.text || '');
return [{ json: { ...m, user_text: userText.slice(0, 1500), lang: detectLang(said) } }];
