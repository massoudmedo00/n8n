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
  const FRW = /(^|[^a-zà-ÿ])(bonjour|bonsoir|salut|je|j'|vous|votre|svp|s'il|merci|combien|prix|livraison|commande[rz]?|voudrais|veux|est|pour|avec|taille|couleur|oui|non|adresse|disponible|domicile|bureau|annule[rz]?|de|du|des|cité|rue|quartier|logements)(?![a-zà-ÿ])/i;
  const ARABIZI = /(^|[^a-z])(slm|salam|salem|chhal|ch7al|chehal|wach|wech|kach|kayen|kayn|nheb|n7eb|bghit|rani|raki|mlih|sahit|saha|khouya|khoya|labas|wesh|bsah|nchallah|inchallah)(?![a-z])|[a-z][2379][a-z]/i;
  if (ar >= lat && ar > 0) return 'ar';
  if (ARABIZI.test(t)) return 'ar';
  if (lat > ar && FRW.test(t)) return 'fr';
  return ''; // ما بانتش (أسماء، أرقام، ok…) → نخليو لغة المحادثة
}
const said = m.kind === 'audio' ? (geminiText('🎤 تفريغ الصوت') || '') : String(m.text || '');
// نتفكرو لغة كل زبون (24 ساعة) باش رسالة فيها غير اسم ورقم ما تقلبش اللغة
let SD = {}; try { SD = $getWorkflowStaticData('global'); } catch (e) { SD = {}; }
const LG = SD.langs || (SD.langs = {});
for (const k of Object.keys(LG)) if (Date.now() - (LG[k].t || 0) > 864e5) delete LG[k];
// فوكال بالدارجة مخلوط بالفرنسية (taille, couleur…) يبقى دارجة إذا فيه كلام عربي
const det = m.kind === 'audio' && (said.match(/[\u0600-\u06FF]/g) || []).length >= 6 ? 'ar' : detectLang(said);
const lang = det || (LG[m.psid] || {}).l || 'ar';
if (m.psid) LG[m.psid] = { l: lang, t: Date.now() };
return [{ json: { ...m, user_text: userText.slice(0, 1500), lang } }];
