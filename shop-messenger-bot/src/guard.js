// 🛡️ حارس الردود: يراجع الرد قبل ما يوصل للزبون (سعر غالط، توصيل مجاني، تخفيض ماشي كاين) ويصلّحو
// يخدم ورا "7. التحقق من الرد": الأسعار الصحيحة هي اللي في الجدول برك
// أدوات صغيرة (نفسهم تاع lib.js)
function str(v) { return v === undefined || v === null ? '' : String(v).trim(); }
function normAr(s) {
  return str(s).toLowerCase().replace(/[ً-ْـ]/g, '').replace(/[أإآٱ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي')
    .replace(/^ال/, '').replace(/\s+/g, ' ').trim();
}
function fmtDA(n) { return Math.round(n).toLocaleString('fr-FR').replace(/\s/g, ','); }
function findByName(list, key, q) {
  const n = normAr(q); if (!n) return null;
  return list.find((x) => normAr(x[key]) === n) || list.find((x) => normAr(x[key]).includes(n) || n.includes(normAr(x[key]))) || null;
}
const v7 = $input.first().json;
const ctx = $('5. تجهيز السياق').first().json;
const FR = ctx.lang === 'fr';
const L = (ar, fr) => (FR ? fr : ar);
const GUARD = [];
function guardReply(t) {
  t = String(t || ''); if (!t.trim()) return t;
  const prods = ctx.products || []; const dl = ctx.delivery || [];
  const storeTxt = Object.values(ctx.store || {}).join(' ');
  const ok = new Set();
  prods.forEach((p) => { [p.price, p.old_price].forEach((x) => x && ok.add(x)); });
  dl.forEach((d) => { [d.office, d.home].forEach((x) => x && ok.add(x)); });
  const minOffice = Math.min(...dl.map((d) => d.office).filter((x) => x > 0));
  const known = ctx.last && ctx.last.wilaya ? findByName(dl, 'wilaya', ctx.last.wilaya) : null;
  const FREE = /(ال)?توصيل\s*(راهو\s*|هو\s*)?(مجاني|مجانا|مجانية|بلاش|فابور|بالمجان|gratuit)|livraison\s*(est\s*)?gratuite?|free\s*delivery|بلا\s*(سومة|سعر)\s*(ال)?توصيل/i;
  const PROMO = /تخفيض|تخفيضات|برومو|بروموسيون|promo|remise|solde|réduction|\d{1,2}\s*%/i;
  const freeOk = dl.some((d) => d.office === 0 && d.home === 0 && d.wilaya) && /مجان|gratuit/i.test(storeTxt) || /توصيل\s*مجان|livraison gratuite/i.test(storeTxt);
  const promoOk = prods.some((p) => p.old_price > p.price) || /تخفيض|promo|remise|solde/i.test(storeTxt);
  const PRICE = /(\d{1,3}(?:[,.\s]\d{3})+|\d{3,6})\s*(دج|دينار|da\b|dzd|د\.ج)/gi;
  const parts = t.split(/(?<=[.!؟?\n])\s*/u);
  const keep = [];
  for (let sent of parts) {
    if (FREE.test(sent) && !freeOk) {
      const w = known && known.office ? known : null;
      const fix = w ? L(`التوصيل لـ${w.wilaya}: للمكتب ${fmtDA(w.office)} دج، وللدار ${fmtDA(w.home)} دج.`, `Livraison ${w.wilaya} : bureau ${fmtDA(w.office)} DA, domicile ${fmtDA(w.home)} DA.`)
        : Number.isFinite(minOffice) ? L(`التوصيل ماشي مجاني، سومتو حسب الولاية (للمكتب من ${fmtDA(minOffice)} دج).`, `La livraison n'est pas gratuite, elle dépend de la wilaya (à partir de ${fmtDA(minOffice)} DA).`) : '';
      GUARD.push('free_delivery'); if (fix) keep.push(fix); continue;
    }
    if (PROMO.test(sent) && !promoOk && !/(كان|au lieu)/.test(sent)) { GUARD.push('promo'); continue; }
    let bad = false;
    sent = sent.replace(PRICE, (m, num, cur, off, whole) => {
      const n = Number(String(num).replace(/[,.\s]/g, ''));
      // المنتج مذكور في نفس الجزء من الجملة (بين الفواصل): السعر لازم يكون تاعو (ولا القديم، ولا مع التوصيل)
      // جملة فيها زوج منتجات ("السنيكرز بـ 6,500 والسكيت بـ 4,800") كل سعر يتحاسب مع المنتج اللي قبلو
      const cut = Math.max(...['،', ',', '؛', ';'].map((c) => whole.lastIndexOf(c, off)));
      const clause = whole.slice(cut + 1, off + m.length);
      const nameHit = (p, s) => { const nm = normAr(p.name); const w = nm.split(' '); return normAr(s).includes(nm) || (w.length > 1 && w.slice(1).join(' ').length >= 6 && normAr(s).includes(w.slice(1).join(' '))); };
      const inS = (s) => prods.filter((p) => (p.code && new RegExp(`(^|[^A-Z0-9])${p.code}([^0-9]|$)`, 'i').test(s)) || nameHit(p, s));
      const inC = inS(clause);
      const named = inC.length ? inC : inS(sent);
      if (named.length === 1 && named[0].price) {
        const P = named[0];
        const mult = Array.from({ length: 20 }, (_, i) => P.price * (i + 1));
        if (n === P.old_price || mult.includes(n) || dl.some((d) => mult.some((x) => n === x + d.office || n === x + d.home)) || dl.some((d) => n === d.office || n === d.home)) return m;
        GUARD.push(`price ${n}→${P.price}`); return `${fmtDA(P.price)} ${cur}`;
      }
      if (ok.has(n)) return m;
      bad = true; return m;
    });
    if (bad) { GUARD.push('unknown_price'); continue; }
    keep.push(sent);
  }
  const res = keep.reduce((a, x) => a + (a && !/\n$/.test(a) ? ' ' : '') + x, '').replace(/[ \t]{2,}/g, ' ').trim();
  return res || L('سمحلي، خليني نتأكدلك من هذي المعلومة 🙏 واش تحب تعرف بالضبط؟', 'Je vérifie cette information pour vous 🙏 Que souhaitez-vous savoir exactement ?');
}
let reply = str(v7.reply);
// الزبون اعترض على الملخص (راك غالط، كيفاه، c'est faux…) والمساعد سقسى توضيح بلا ما يتبدّل حتى حاجة في الطلبية
// → ما نعاودوش نفس الملخص 📋 (كان يبان كلي البوت ما سمعش)، نبعثو سؤال المساعد
let OBJ = null;
{
  const P = ctx.pending; const R = v7.row || {};
  let aiR = '';
  try {
    const raw = String(($('6. المساعد الذكي').first().json || {}).output || '');
    const m = raw.replace(/```(?:json)?/gi, '').match(/\{[\s\S]*\}/);
    aiR = str(m ? (JSON.parse(m[0]) || {}).reply : '');
  } catch (e) { aiR = ''; }
  const ut = str(ctx.user_text);
  const K = { 'الزبون': 'name', 'الولاية': 'wilaya', 'البلدية': 'commune', 'العنوان': 'address', 'نوع_التوصيل': 'dtype', 'المقاس': 'size', 'اللون': 'color', 'الكمية': 'qty', 'المجموع': 'total' };
  const digits = (x) => str(x).replace(/\D/g, '').replace(/^213/, '0');
  const same = P && Object.keys(K).every((c) => normAr(str(R[c])) === normAr(str(P[K[c]]))) && digits(R['الهاتف']) === digits(P.phone) && normAr(str(R['المنتج'])) === normAr(str(P.product));
  if (P && v7.action === 'draft_order' && v7.write === 'order' && /^📋/u.test(reply) && same && /[؟?]/.test(aiR) && !/📋|\d\s*(دج|da)/i.test(aiR)
    && !/طوطال|توتال|المجموع|الكل|en tout|total|شحال|قداه|قداش|سومة|combien|prix|ملخص|résumé|recap/i.test(ut)) OBJ = aiR;
}
if (OBJ) return [{ json: { ...v7, action: 'none', write: 'none', row: undefined, image_url: '', reply: guardReply(OBJ), notify: '', guard: ['objection: no repeated summary'] } }];
// الزبون قال «نحب نبدل» على طلبية مؤكدة بلا ما يقول واش → الكود خرّج «✏️ بعد التعديل» وما تبدّل والو (تعديل: بلا تبديل)
// ما نبعثوش نفس الطلبية كأنها تبدلت ولا نردّوها «تستنى التأكيد»: نسقسيو واش يحب يبدّل، ونخليو المسودة تاع التعديل باش القيمة الجاية تتطبق على نفس الطلبية
{
  const R0 = v7.row || {};
  if (v7.write === 'order' && v7.action === 'draft_order' && /^✏️/u.test(reply) && /تعديل: بلا تبديل/.test(str(R0['ملاحظات']))) {
    const id = str(R0['رقم_الطلبية']);
    const o = { product: str(R0['المنتج']), size: str(R0['المقاس']), color: str(R0['اللون']), qty: str(R0['الكمية']), wilaya: str(R0['الولاية']), name: str(R0['الزبون']), phone: str(R0['الهاتف']), commune: str(R0['البلدية']), address: str(R0['العنوان']), dtype: /مكتب/.test(str(R0['نوع_التوصيل'])) ? 'office' : 'home', mod_of: id };
    const q = L(`واش تحب تبدّل في الطلبية ${id} بالضبط؟ المقاس، اللون، الموديل، الولاية، التوصيل ولا العنوان؟`, `Que voulez-vous modifier exactement dans la commande ${id} ? Taille, couleur, modèle, wilaya, livraison ou adresse ?`);
    return [{ json: { ...v7, action: 'none', write: 'none', row: undefined, image_url: '', notify: '', reply: q, state: { ...(v7.state || {}), draft: { t: Date.now(), o } }, guard: ['modify_no_value: ask what'] } }];
  }
}
// الملخص 📋 والتعديل ✏️ والتأكيد ✅ يحسبهم الكود من الجدول: ما نمسوهمش (لا الأسعار، لا الإيموجي، لا الكلمات)
const coded = /📋|✅|✏️/u.test(reply);
if (reply && !coded) reply = guardReply(reply);

// ===== كيما الإنسان =====
let msg = {}; try { msg = $('4. نص الرسالة').first().json || {}; } catch (e) { msg = {}; }
// فوكال صامت ولا ما تفهمش ([صامت]/[غير واضح]/ما قدرناش نسمعوها): الكود يجاوب، ما نخليوش المساعد يخمّن ولا يبدّل الطلبية
{
  const ut0 = String(ctx.user_text || '');
  const body = ut0.replace(/^🎤\s*\([^)]*\):\s*/u, '').replace(/\[(صامت|غير واضح|silence|inaudible)\]/giu, '').replace(/[\s.،,!؟?…\-]+/g, '');
  const voiceBad = /^🎤/u.test(ut0) && (/ما قدرناش نسمعوها/u.test(ut0) || /\[(صامت|غير واضح|silence|inaudible)\]/iu.test(ut0) && body.length < 3);
  if (voiceBad) {
    reply = L('سمحلي خويا، الفوكال ما سمعتهاش مليح 🙏 تقدر تعاودها ولا تكتبهالي؟', "Désolé, je n'ai pas bien entendu le vocal 🙏 Vous pouvez le renvoyer ou l'écrire ?");
    v7.action = 'none'; v7.write = 'none'; v7.row = undefined; v7.image_url = ''; v7.notify = '';
    if (v7.state && msg.state) v7.state = { ...v7.state, draft: msg.state.draft || null }; // الطلبية الجزئية ترجع كيما كانت قبل الفوكال
    GUARD.push('voice_unclear');
  }
}
// ===== ما نبدّلوش الطلبية ولا نأكدوها بلا ما نكونو متأكدين =====
{
  let aiA = ''; let aiR2 = '';
  try { const raw = String(($('6. المساعد الذكي').first().json || {}).output || ''); const m = raw.replace(/```(?:json)?/gi, '').match(/\{[\s\S]*\}/); const o = m ? JSON.parse(m[0]) || {} : {}; aiA = str(o.action); aiR2 = str(o.reply); } catch (e) { aiA = ''; }
  const ut1 = String(ctx.user_text || '').replace(/^🎤\s*\([^)]*\):\s*/u, '').trim();
  const lastQ = String(msg.last_q || ((msg.state || {}).lastq) || '');
  const keepDraft = () => { if (v7.state && msg.state) v7.state = { ...v7.state, draft: msg.state.draft || null }; };
  // 1) «واه/صاي/ok» على سؤال فيه زوج خيارات («بني 44 ولا موديل آخر بالأبيض؟») → ما نعرفوش واش اختار: نسقسيو، ما نأكدوش
  const BARE_YES = /^(واه|وah|ايه|إيه|ايوا|إيوه|نعم|صاي|ساي|صحيت|مليح|اوكي|أوكي|ok|okay|oui|ouais|wah|wa?ih|eyh|sah|d'?accord|dac|c'?est\s*bon|يه|هيه)[\s!.،,👍🙏]*$/iu;
  const ALT = /\s(ولا|وإلا|والا|wla|wela|ou|or)\s/iu;
  const ASKCONF = /نأكد|ناكد|تأكد|تاكد|نأكدو|نكونفيرمي|confirm/iu;
  if (v7.action === 'confirm_order' && BARE_YES.test(ut1) && ALT.test(lastQ) && !ASKCONF.test(lastQ) && !/^📋|^✏️/u.test(lastQ)) {
    reply = L('سمحلي خويا، باش ما نغلطكش 🙏 قولي بالضبط واش تختار: ', 'Pour ne pas me tromper 🙏 dites-moi exactement votre choix : ') + lastQ.replace(/^(سمحلي|معليش|حقك علينا)[^،,.]*[،,.]\s*/u, '');
    v7.action = 'none'; v7.write = 'none'; v7.row = undefined; v7.notify = ''; keepDraft();
    GUARD.push('ambiguous_yes: not confirmed');
  }
  // 2) الزبون طلب يشوف السلعة («بعثلي كامل الموديلات»، «زيد بعث»، «montre-moi») والمساعد ما طلبش تبديل → نوريو برك، ما نمسوش الطلبية
  const BROWSE = /(كامل|قاع|ga3|tous|toutes)\s*(لي|ال|les)?\s*(موديل|موديلات|السلعة|سلعة|المنتجات|الصبابط|صباط|modèles?|produits|articles)|زيد\s*(بعث|ابعث|ورّي|وري|صور)|ورّيني|وريني|نشوفهم|نشوف\s*(الموديلات|السلعة|واش\s*عندك)|بعث(لي)?\s*(صور|تصاور|الموديلات|موديلات|لي\s*موديل)|واش\s*(عندكم|كاين)\s*(من\s*)?(موديل|موديلات|سلعة)|montre|envoie[\s-]*(moi)?\s*(les\s*)?(photos?|modèles?)|autres\s*modèles|wrini|warini|b3atli\s*(tsawer|les)/iu;
  if (aiA === 'none' && v7.write === 'order' && v7.action === 'draft_order' && BROWSE.test(ut1)) {
    reply = guardReply(aiR2) || L('هاو، شوف واش يعجبك وقولي 👇', 'Voilà, dites-moi ce qui vous plaît 👇');
    v7.action = 'none'; v7.write = 'none'; v7.row = undefined; v7.notify = ''; keepDraft();
    GUARD.push('browse: order unchanged');
  }
}
// ما فهمش مرتين ورا بعض (الزبون قال «راك غالط/ما فهمتنيش/قلتلك»، ولا البوت قال «ما فهمتكش») → يحبس ويبعث للتاجر
// كيما بياع حقيقي: كي ما يكونش متأكد ما يكمّلش يخمّن، يعيط لصاحب الحانوت
let st7 = v7.state || null; let act = v7.action; let write = v7.write; let row = v7.row;
{
  const OBJ_RE = /غالط|غلطت|ما\s*فهمت(ني|نيش|يني|ينيش)|مافهمت(ني|نيش)|ما\s*راك(ش)?\s*فاهم|ماراكش\s*فاهم|ماشي\s*(هكا|هكذا|هذا|هاذا|هادا|هاذي|هادي|واش\s*قلت)|مشي\s*(هكا|هذا|هادا)|قلت\s*لك|قتلك|قلتلك|قلتهالك|عاودتهالك|واش\s*بيك|راك\s*تخلط|c'?est\s*faux|pas\s*(ça|ca)\b|tu\s*(ne\s*)?comprends?\s*pas|t'?as\s*pas\s*compris|n'?importe\s*quoi|ghalet|ghalt|ma\s*fhamt(ni|nich)|mafhamtnich|machi\s*(haka|hka|hadi|hada)|9otlek|9oltlek|goultlek|9ottlek|مشكل\s*معاك|مشكلة\s*معاك|بروبلام|probl[eè]me\s*avec\s*(toi|vous)|ما\s*سقسيتني(ش)?|مسقسيتني(ش)?|شكون\s*قالك|منين\s*جبت(ها|و|ه)?|(ا)?سمع\s*مليح|اقرا\s*مليح|ركّز|ركز\s*معايا|راك\s*تعاود|ما\s*تفهمش|ma\s*tfhamch|tu\s*m'?[ée]coutes?\s*pas|qui\s*t'?a\s*dit/iu;
  const BOT_LOST = /ما\s*سمعتهاش|ما\s*فهمت(ك|كش|ش)|مافهمت(ك|كش|ش)|ما\s*فهمتش\s*مليح|ما\s*سمعتكش|عاودلي|je\s*n'?ai\s*pas\s*(bien\s*)?compris|pas\s*bien\s*compris|vous\s*pouvez\s*r[ée]p[ée]ter/iu;
  const clean = (x) => String(x || '').replace(/^🎤\s*\([^)]*\):\s*/u, '').replace(/(ما\s*)?(كاش|كانش|كاين\s*حتى|ماكاش|ماكانش|ماشي|حتى|pas\s*de|aucun|no)\s*(بروبلام|مشكل|مشكلة|probl[eè]me|problem)/giu, ' ');
  const hx = ((st7 || {}).hist || {}).x || [];
  const nowU = clean(ctx.user_text); const prevU = clean(hx.length >= 2 ? hx[hx.length - 2] : '');
  const lastBot = String(msg.last_q || ((msg.state || {}).lastq) || '');
  const hoT = Number((st7 || {}).handoff_t || 0);
  const lostNow = OBJ_RE.test(nowU) || BOT_LOST.test(reply);
  const lostBefore = OBJ_RE.test(prevU) || BOT_LOST.test(lastBot);
  if (lostNow && lostBefore && write !== 'order' && act !== 'handoff' && act !== 'confirm_order' && act !== 'cancel_order' && Date.now() - hoT > 30 * 60e3) {
    const known = ctx.last || (st7 || {}).profile || {};
    act = 'handoff'; write = 'handoff';
    st7 = { ...(st7 || {}), handoff_t: Date.now() };
    const now = ctx.now ? `${ctx.now.date} ${ctx.now.time}` : '';
    row = { 'التاريخ': now, 'القناة': 'مسنجر', 'معرف_المحادثة': ctx.psid, 'الاسم': known.name || '', 'الهاتف': known.phone || '', 'السبب': 'البوت ما فهمش الزبون (مرتين)', 'رسالة_الزبون': String(ctx.user_text || '').slice(0, 500), 'الحالة': 'جديد' };
    reply = L('سمحلي خويا، ما حبيتش نغلطك 🙏 خليني نعيطلك لصاحب الحانوت يكمل معاك هو، ما يطولش.', 'Désolé, je ne veux pas me tromper 🙏 Je transmets au responsable, il vous répond très vite.');
    v7.notify = `🙋 البوت ما فهمش الزبون (مرتين ورا بعض) — كمّل معاه انت\nرسالتو: ${String(ctx.user_text || '').slice(0, 300)}${known.phone ? `\n📞 ${known.name || ''} ${known.phone}` : ''}`;
    GUARD.push('auto_handoff: lost twice');
  }
}
// الزبون طلب لون/مقاس ما كاينش في المنتج والكود راهو يسقسي على اللون/المقاس: نقولولو بصراحة "ما كانش" قبل القائمة (كيما البياع)
{
  const dP = str((((v7.state || {}).draft || {}).o || {}).product);
  const P = dP && (ctx.products || []).find((p) => normAr(dP).includes(normAr(p.name)) || (p.code && new RegExp(`(^|[^A-Z0-9])${p.code}([^0-9]|$)`, 'i').test(dP)));
  const askC = /^(باش نكملو الطلبية: )?واش من لون تحب؟/u.test(reply) || /^Quelle couleur \?/.test(reply);
  const askS = /^(باش نكملو الطلبية: )?واش من مقاس تلبس/u.test(reply) || /^Quelle taille/.test(reply);
  if (P && (askC || askS)) {
    const NEGW = /(^|[^\p{L}])(مشي|ماشي|ماشيش|ماهيش|ماهوش|موش|مش|بلاصة|بلاصت|عوض|عوّض|machi|mashi|pas|plutot que|au lieu de|instead of|not)\s+((?:تع|تاع|في|من|ل|à|a|au|de|du|en|la|le)\s+)?[^\s،,.!؟?]+/giu;
    const ut = ' ' + String(msg.user_text || '').replace(/^🎤\s*\([^)]*\):\s*/u, '').replace(NEGW, '$1 ').toLowerCase() + ' ';
    const CA = { 'أسود': 'كحل|كحلة|كحلا|k7el|k7al|noir|black', 'أبيض': 'بيض|بيضا|بيضاء|byed|byad|blanc|white', 'بني': 'قهوي|مارون|بوني|marron|brun|brown|bonni', 'أزرق': 'زرق|زرقا|bleu|blue', 'رمادي': 'gris|grey|gray|رمادية', 'أخضر': 'خضر|خضرا|vert|green', 'أحمر': 'حمر|حمرا|rouge|red', 'بيج': 'beige', 'كحلي': 'marine|navy', 'زيتي': 'kaki|olive|كاكي', 'عنابي': 'bordeaux|بوردو' };
    const saidC = (k) => normAr(ut).includes(normAr(k)) || new RegExp(CA[k], 'i').test(ut);
    const hasC = (k) => (P.colors || []).some((c) => normAr(c).includes(normAr(k)) || normAr(k).includes(normAr(c)));
    const pName = str(P.name);
    const NA = (what) => L(`${what} ما كانش في ${pName} 🙏`, `${what} n'est pas disponible pour ${pName} 🙏`);
    if (askC && !(P.colors || []).some((c) => saidC(Object.keys(CA).find((k) => normAr(k) === normAr(c)) || '') || normAr(ut).includes(normAr(c)))) {
      const noC = Object.keys(CA).filter((k) => !hasC(k) && saidC(k));
      if (noC.length) { reply = reply.replace(/^باش نكملو الطلبية: /u, ''); reply = NA(L('اللون ' + noC[0], 'La couleur ' + noC[0])) + '\n' + reply; GUARD.push('na_color'); }
    }
    if (askS) {
      const num = (P.sizes || []).some((z) => /^\d+$/.test(z));
      const RE = num ? /(^|\D)(3[4-9]|4[0-8])(?=\D|$)/g : /(^|[^a-z])(xxl|xl|xs|s|m|l)(?=[^a-z]|$)/gi;
      const got = [...new Set([...ut.matchAll(RE)].map((x) => x[2].toUpperCase()))];
      const noS = got.filter((z) => !(P.sizes || []).some((y) => normAr(y) === normAr(z)));
      if (noS.length && noS.length === got.length) { reply = reply.replace(/^باش نكملو الطلبية: /u, ''); reply = NA(L('مقاس ' + noS.join(' و'), 'La taille ' + noS.join('/'))) + '\n' + reply; GUARD.push('na_size'); }
    }
  }
}
const ARZ = msg.script === 'lat';
// "ما نعرفش" طبيعية: بلاصة "وصّلت طلبك للمسؤول" → "خليني نتأكد ونرجعلك"
if (!coded) {
  reply = reply
    .replace(/وص[ّ]?لت\s*(طلبك|سؤالك)\s*للمسؤول[،,]?\s*يتواصل معاك في أقرب وقت( إن شاء الله)?/u, ARZ ? 'khalini nt2aked w nrj3lek f a9rab wa9t' : 'خليني نتأكد ونرجعلك في أقرب وقت إن شاء الله')
    .replace(/نوص[ّ]?ل\s*(سؤالك|طلبك)\s*للمسؤول/u, 'نتأكد ونرجعلك')
    .replace(/المسؤول راهو على بالو، يتواصل معاك إن شاء الله/u, 'راني على بالي، نرجعلك غير نتأكد إن شاء الله');
}
// 🇩🇿 دارجة جزائرية (قواعد skill DarijaDZ): كلمات فصحى/مغربية/تونسية/مصرية/شامية → الكلمة الجزائرية، بالكود بلا ما نعتمدو على المساعد
// كلمات كاملة برك (مع و/ف ملصقة)، وماشي في الردود الفرنسية ولا العربيزي ولا الملخصات اللي يكتبها الكود
if (!coded && !FR && !ARZ && reply) {
  const AR = '\\u0621-\\u064A\\u0660-\\u0669\\u066E-\\u06D3';
  const TN = '[\\u064B\\u064C\\u064D]?'; // تنوين اختياري (جداً/جدا)
  const DZ = [
    ['تم\\s+(?:إلغاء|الغاء)', 'لغيتلك'], ['تم\\s+(?:تأكيد|تاكيد)', 'أكدتلك'], ['لا\\s+يوجد', 'ما كانش'], ['لا\\s+أعرف|لا\\s+اعرف', 'ما نعرفش'], ['شكرا' + TN + '\\s+جزيلا' + TN, 'يعطيك الصحة بزاف'], ['من\\s+فضلك', 'الله يخليك'], ['كيف\\s+حالك', 'واش راك'],
    ['سوف', 'راح'], ['الآن', 'درك'], ['جدا' + TN, 'بزاف'], ['أيضا' + TN + '|ايضا' + TN, 'ثاني'], ['فقط', 'برك'], ['ربما', 'بالاك'],
    ['يجب|ينبغي', 'لازم'], ['أريد|اريد', 'نحب'], ['تريد|تريدين', 'تحب'], ['تريدون', 'تحبو'], ['أستطيع|استطيع', 'نقدر'], ['تستطيع|يمكنك|بإمكانك|بامكانك', 'تقدر'], ['يمكننا|بإمكاننا', 'نقدرو'],
    ['يوجد|توجد', 'كاين'], ['ليس|ليست', 'ماشي'], ['الذي|التي|الذين', 'اللي'], ['لأن|لان|لأنه|لأنها', 'خاطر'], ['عندما', 'كي'], ['لكن|لكنّ', 'بصح'],
    ['ماذا', 'واش'], ['لماذا', 'علاه'], ['متى', 'وقتاش'], ['أين', 'وين'], ['نعم', 'واه'], ['حسنا' + TN, 'مليح'], ['نحن', 'حنا'],
    ['دائما' + TN, 'ديما'], ['قليلا' + TN, 'شوية'], ['كثيرا' + TN, 'بزاف'], ['انتظر|إنتظر', 'استنى'], ['غدا' + '[\\u064B]', 'غدوة'], ['أمس', 'البارح'],
    ['نرسل', 'نبعث'], ['نرسلها', 'نبعثها'], ['أرسل\\s+لي|ارسل\\s+لي', 'ابعثلي'],
    ['ديال', 'تاع'], ['ديالك', 'تاعك'], ['ديالي', 'تاعي'], ['ديالو', 'تاعو'], ['دابا', 'درك'], ['واخا', 'صح'], ['عافاك|عفاك', 'الله يخليك'], ['مكاينش|ماكاينش', 'ما كانش'],
    ['فين', 'وين'], ['زوين', 'شاب'], ['زوينة', 'شابة'], ['برشا', 'بزاف'], ['مافماش|ماثماش', 'ما كانش'], ['فمّا|فما', 'كاين'], ['يعيشك', 'يعطيك الصحة'], ['شنية|شنوة', 'واش'],
    ['باهي', 'مليح'], ['توّا|توا', 'درك'], ['عايز|عاوز', 'حاب'], ['عايزة|عاوزة', 'حابة'], ['دلوقتي', 'درك'], ['كده|كدا', 'هكا'], ['أوي', 'بزاف'], ['بتاع', 'تاع'], ['بتاعك', 'تاعك'],
    ['هيك', 'هكا'], ['كتير', 'بزاف'], ['منيح', 'مليح'], ['منيحة', 'مليحة'], ['هلق|هلأ', 'درك'], ['بكام', 'بشحال'], ['عشان|علشان', 'باش'], ['وايد', 'بزاف'],
  ];
  const before = reply;
  // "هل" في بداية السؤال: نحيوها (هل تحب؟ → تحب؟)
  reply = reply.replace(new RegExp(`(^|[^${AR}])هل\\s+`, 'gu'), '$1');
  for (const [w, to] of DZ) {
    reply = reply.replace(new RegExp(`(^|[^${AR}])([وف]?)(?:${w})(?=$|[^${AR}])`, 'gu'), (m, a, p) => a + p + to);
  }
  if (reply !== before) GUARD.push('darija_dz');
}
// تفاعل برك (👍 على رسالة عادية): رد قصير كيما الإنسان
if (msg.reaction_only && v7.action === 'none' && reply.length > 40) reply = ARZ ? '🙏' : 'مرحبا بيك 🙏';
// الإيموجي: الزبون ما يستعملش → وحدة على الأكثر (في الختام)
if (!coded && msg.kind === 'text' && !msg.emoji && !msg.reaction) {
  const EM = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]\uFE0F?/gu;
  const all = reply.match(EM) || [];
  if (all.length > 1) { let k = 0; reply = reply.replace(EM, (e) => (++k === all.length ? e : '')).replace(/[ \t]{2,}/g, ' ').replace(/ +([،,.!؟?])/g, '$1').trim(); }
}
// ملخص قصير للمسؤول في تيليغرام كي يتحول ليه الزبون: واش حاب، وين، وآخر رسائلو
let notify = v7.notify || '';
if (/^🙋/u.test(notify)) {
  const st = v7.state || {}; const d = ((st.draft || {}).o) || {}; const pr = st.profile || {};
  const lines = [];
  const want = [d.product, d.size && 'مقاس ' + d.size, d.color, d.qty && Number(d.qty) > 1 && '× ' + d.qty].filter(Boolean).join(' ');
  if (want) lines.push(`🛍️ حاب: ${want}`);
  const where = [d.wilaya || pr.wilaya, d.commune || pr.commune, d.dtype === 'home' ? 'للدار' : d.dtype === 'office' ? 'للمكتب' : ''].filter(Boolean).join('، ');
  if (where) lines.push(`📍 ${where}`);
  if (ctx.pending) lines.push(`📋 عندو طلبية تستنى التأكيد ${ctx.pending.id}`);
  const hx = ((st.hist || {}).x || []).slice(-4, -1).map((x) => '• ' + String(x).replace(/\s+/g, ' ').slice(0, 90));
  if (hx.length) lines.push('💬 قبل:\n' + hx.join('\n'));
  if (lines.length) notify += '\n— ملخص —\n' + lines.join('\n');
}
return [{ json: { ...v7, action: act, write, row, ...(st7 ? { state: st7 } : {}), reply, notify, ...(GUARD.length ? { guard: GUARD } : {}) } }];
