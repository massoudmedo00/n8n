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
// 👍 ❤️ على رسالة: على الملخص 📋 = موافقة (تأكيد الطلبية)؛ على رسالة أخرى = الزبون راضي برك
const replied = String(m.reply_text || '').trim();
const pendingSummary = /📋/u.test(replied) || (!replied && /📋/u.test(String((m.state || {}).lastq || '')));
let reactionOnly = false;
if (m.reaction) {
  if (pendingSummary) userText = `واه ${m.reaction}`;
  else { userText = `(الزبون دار ${m.reaction} على رسالتك${replied ? ': «' + replied.slice(0, 120) + '»' : ''}. ما سقسى حتى حاجة)`; reactionOnly = true; }
} else if (replied && userText) {
  // الزبون رد على رسالة معينة (swipe reply): نقولو للمساعد على واش راهو يجاوب
  userText = `${userText}\n(الزبون راهو يرد على رسالتك: «${replied.slice(0, 160)}»)`;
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
let det = m.kind === 'audio' && (said.match(/[\u0600-\u06FF]/g) || []).length >= 6 ? 'ar' : detectLang(said);
// نبدلو للفرنسية غير إذا كاين جملة فرنسية (je, vous, c'est, pour…)، ماشي كلمات سلعة برك (taille, noir, livraison…)
const prevL = (LG[m.psid] || {}).l || (m.state || {}).lang || '';
const FR_SENT = /(^|[^a-zà-ÿ])(bonjour|bonsoir|salut|je|j'|vous|votre|vos|svp|s'il|merci|combien|voudrais|veux|voulez|est|c'est|pour|avec|oui|non|mais|quel|quelle|quand|comment|pouvez|peux|avez|ai|suis|mon|ma|mes|le|la|les|un|une)(?![a-zà-ÿ])/gi;
if (det === 'fr' && prevL && prevL !== 'fr' && new Set((said.match(FR_SENT) || []).map((w) => w.trim().toLowerCase())).size < 2) det = '';
const lang = det || prevL || 'ar';
if (m.psid) LG[m.psid] = { l: lang, t: Date.now() };
// نسق الزبون (باش البوت يهدر كيفو): عربيزي؟ إيموجي؟ قداش يكتب؟
const raw = String(m.text || '').trim();
const arN = (raw.match(/[\u0600-\u06FF]/g) || []).length; const latN = (raw.match(/[a-z]/gi) || []).length;
const ARZ = /(^|[^a-z])(slm|salam|salem|chhal|ch7al|chehal|chal|wach|wech|kach|kayen|kayn|kayna|nheb|n7eb|bghit|rani|raki|mlih|sahit|saha|khouya|khoya|khti|labas|wesh|bsah|nchallah|inchallah|3andkom|ndir|nchri|dork|drk|mazal|ana|nta|nti|hada|hadi|bach|ki|wela|wla)(?![a-z])|[a-z][2379][a-z]/i;
const script = lang !== 'fr' && m.kind === 'text' && arN === 0 && latN >= 3 && ARZ.test(raw) ? 'lat' : 'ar';
const emoji = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u.test(raw);
const words = raw ? raw.split(/\s+/).length : 0;
return [{ json: { ...m, user_text: userText.slice(0, 1500), lang, script, emoji, words, reaction_only: reactionOnly } }];
