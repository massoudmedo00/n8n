// ✍️ رسالة المتابعة: زبون كان مهتم (طلبية ما كملتش ولا ملخص يستنى التأكيد) وسكت. نبعثولو رسالة وحدة برك،
// داخل 24 ساعة من آخر رسالة تاعو (قانون مسنجر)، وبعدها صاحب المتجر يعيطلو (📞)
const out = [];
for (const it of $input.all()) {
  const psid = String(it.json.psid || ''); if (!psid) continue;
  let s = it.json.state; if (typeof s === 'string') { try { s = JSON.parse(s); } catch (e) { s = {}; } } s = s || {};
  const FR = s.lang === 'fr';
  const o = (s.draft && s.draft.o) || {};
  const prod = String(o.product || '').replace(/^[A-Za-z]{1,3}\s?-?\d{1,3}\s*[·\-:]\s*/, '').trim();
  const pending = /📋/u.test(String(s.lastq || ''));
  let text = '';
  if (pending) text = FR ? 'Bonjour 😊 votre commande est prête, il ne manque que votre confirmation. On vous l\'envoie ?' : 'السلام خويا 😊 الطلبية تاعك واجدة، نستناو غير التأكيد تاعك. نبعثوهالك؟';
  else if (prod) text = FR ? `Bonjour 😊 vous êtes toujours intéressé par ${prod} ? Je suis là si vous avez une question.` : `السلام خويا 😊 مازال حاب ${prod}؟ إذا عندك أي سؤال راني هنا.`;
  if (!text) continue;
  out.push({ json: { psid, text, kind: pending ? 'pending' : 'draft', fu_t: Date.now() } });
}
return out;
