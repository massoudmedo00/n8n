// 7. التحقق من رد المساعد: الأسعار والمجموع يحسبهم الكود، ماشي الذكاء الاصطناعي
const ctx = $('5. تجهيز السياق').first().json;
const inp = $input.first().json;
const FR = ctx.lang === 'fr';
const L = (ar, fr) => (FR ? fr : ar);
const BUSY = L('سمحلي 🙏 عندي ضغط صغير دُرك. عاود ابعثلي رسالتك بعد دقيقة وراني معاك.',
  'Désolé 🙏 petit souci de notre côté. Renvoyez votre message dans une minute svp.');

let ai = null; let raw = '';
if (!inp.error) {
  raw = typeof inp.output === 'string' ? inp.output : JSON.stringify(inp.output ?? inp.text ?? '');
  const cleaned = raw.replace(/```(?:json)?/gi, '').trim();
  const mm = cleaned.match(/\{[\s\S]*\}/);
  const body = mm ? mm[0] : cleaned;
  // Gemini ساعات يحط سطر جديد خام وسط النص ولا وسط اسم المفتاح → نصلّحو قبل القراءة
  let fixed = ''; let inStr = false;
  for (let i = 0; i < body.length; i++) {
    const ch = body[i];
    if (inStr && ch === '\\') { fixed += ch + (body[i + 1] || ''); i++; continue; }
    if (ch === '"') inStr = !inStr;
    if (inStr && (ch === '\n' || ch === '\r' || ch === '\t')) { fixed += ch === '\t' ? ' ' : '\\n'; continue; }
    fixed += ch;
  }
  const clean = (o) => (o && typeof o === 'object' && !Array.isArray(o) ? Object.fromEntries(Object.entries(o).map(([k, v]) => [k.replace(/\s|\\n/g, ''), clean(v)])) : o);
  try { ai = clean(JSON.parse(fixed)); } catch (e) {
    // JSON مكسور: نستخرجو كل حقل وحدو
    const get = (k) => {
      const r = new RegExp('"(?:\\s|\\\\n)*' + k + '(?:\\s|\\\\n)*"\\s*:\\s*"((?:[^"\\\\]|\\\\.)*)"').exec(fixed);
      if (!r) return '';
      try { return JSON.parse('"' + r[1] + '"'); } catch (e2) { return r[1]; }
    };
    const reply = get('reply'); const act = get('action');
    if (reply || act) {
      ai = { reply, action: act || 'none', reason: get('reason'), show_product: get('show_product'), show_color: get('show_color'), order: {} };
      ['product', 'size', 'color', 'qty', 'wilaya', 'delivery_type', 'name', 'phone', 'commune', 'address'].forEach((k) => { const v = get(k); if (v) ai.order[k] = v; });
    }
  }
}
if (!ai && !inp.error && raw.trim() && !/^\s*[{[]/.test(raw)) ai = { reply: raw.trim(), action: 'none' };
if (!ai || typeof ai !== 'object') return [{ json: { psid: ctx.psid, action: 'none', write: 'none', reply: BUSY } }];

// Gemini يدخّل أحياناً سطر جديد وسط الجملة ("ماشي\n متوفرة") → نصلّحو
function fixNL(t) {
  return String(t || '')
    .replace(/(\d)\s*\n\s*:(\d)/g, '$1:$2')
    .replace(/(^|\s)([\u0600-\u06FF])\n(?=[\u0600-\u06FF])/g, '$1$2')
    .replace(/([^\n.!?؟:،,\u2600-\u27BF\uD83C-\uDBFF\uDC00-\uDFFF])[ \t]*\n[ \t]*(?=\S)/g, '$1 ');
}

const ACTIONS = ['none', 'draft_order', 'confirm_order', 'cancel_order', 'handoff'];
let action = ACTIONS.includes(ai.action) ? ai.action : 'none';
// كلمات ماشي جزائرية (النموذج ساعات يخلطها) → مقابلها بالدارجة
const AR = '\u0600-\u06FF';
const DIALECT = [
  [new RegExp(`شنو(ع)?(?![${AR}])|شني(ة)?(?![${AR}])`, 'g'), 'واش'],
  [new RegExp(`(^|[^${AR}])(تبغى|تبغي|تبي)(?![${AR}])`, 'g'), '$1تحب'], [new RegExp(`(^|[^${AR}])(نبغى|نبغي|نبي)(?![${AR}])`, 'g'), '$1نحب'],
  [/برشا|هلبة/g, 'بزاف'], [new RegExp(`(^|[^${AR}])ياسر(?![${AR}])`, 'g'), '$1بزاف'], [/باهي/g, 'مليح'],
  [new RegExp(`(^|[^${AR}])(توا|دابا)(?![${AR}])`, 'g'), '$1درك'], [/عايز/g, 'حاب'], [/ديالك/g, 'تاعك'],
  // صياغة ثقيلة ولا غالطة → دارجة طبيعية
  [/شاب(ة)? بزاف/g, 'شباب بزاف'], [/نبعثولها لك|نبعثهالك لك/g, 'نبعثوهالك'], [/راك مهتم بيها|راك مهتم بيه|مهتم بيها|مهتم بيه/g, 'عجبك'],
  [/\s*بنجاح/g, ''], [/عزيزي العميل|عزيزتي|حضرتك/g, 'خويا'], [/يرجى|الرجاء/g, 'من فضلك'], [/حنا متجرنا/g, 'متجرنا'], [/خويا العزيز|يا العزيز/g, 'خويا'],
  // كلمات فصحى ولا غريبة شفناها في محادثات حقيقية → دارجة
  [/خلاص\s*كلي[اًا]*\s*من\s*السلعة|خلاص\s*من\s*السلعة|كمل\s*من\s*السلعة|نفذ\s*من\s*المخزون|غير متوفر حالياً?/g, 'نفد'],
  [/واش\s*يساعدك/g, 'واش يناسبك'], [/بكل سرور/g, 'على راسي'], [/لا تتردد/g, 'ما تحشمش'], [/شكرا[ًا]?\s*لك|شكرا[ًا]?\s*على\s*ثقتك/g, 'يعطيك الصحة'],
  [/نعتذر|عذر[اً]+|آسف(ين)?/g, 'سمحلي'], [/(^|[\s،.!؟])هل\s+/g, '$1'], [/سوف\s+/g, ''], [/تريد/g, 'تحب'], [/بإمكانك|يمكنك/g, 'تقدر'],
  [new RegExp(`(^|[^${AR}])الآن(?![${AR}])`, 'g'), '$1درك'], [new RegExp(`(^|[^${AR}])فقط(?![${AR}])`, 'g'), '$1برك'], [new RegExp(`(^|[^${AR}])جد[اً]+(?![${AR}])`, 'g'), '$1بزاف'],
  [new RegExp(`(^|[^${AR}])ماذا(?![${AR}])`, 'g'), '$1واش'], [new RegExp(`(^|[^${AR}])لماذا(?![${AR}])`, 'g'), '$1علاه'], [/نرسل\s*لك|نرسلها\s*لك/g, 'نبعثلك'], [/سنرسل/g, 'نبعثو'],
];
const dz = (t) => DIALECT.reduce((acc, [re, to]) => acc.replace(re, to), t);
let reply = dz(fixNL(str(ai.reply)).replace(/\*\*/g, '')).replace(/[ \t]+([،,.!؟?])/g, '$1').slice(0, 1900);
const stamp = `${ctx.now.date} ${ctx.now.time}`;
// الأرقام بالكلام (ربعين، زوج و ربعين، quarante-deux) → أرقام، باش المقاس يتفهم حتى من الفوكال
const NUM_U = [[/واحد|وحدة|un/, 1], [/زوج|جوج|اثنين|إثنين|deux/, 2], [/تلاتة|ثلاثة|تلاثة|trois/, 3], [/ربعة|اربعة|أربعة|quatre/, 4], [/خمسة|خمسا|cinq/, 5], [/ستة|سته|six/, 6], [/سبعة|سبعا|sept/, 7], [/تمنية|ثمانية|تمانية|huit/, 8], [/تسعة|تسعا|neuf/, 9]];
const NUM_T = [[/تلاثين|ثلاثين|trente/, 30], [/ربعين|اربعين|أربعين|quarante/, 40]];
function numWords(t) {
  const U = NUM_U.map(([r]) => r.source).join('|'); const T = NUM_T.map(([r]) => r.source).join('|');
  const val = (w, L) => (L.find(([r]) => new RegExp(`^(${r.source})$`).test(w)) || [, 0])[1];
  return String(t)
    .replace(new RegExp(`(^|[^\\p{L}])(${U})\\s*(?:و|ou|et|-)?\\s*(${T})(?![\\p{L}])`, 'giu'), (m, a, u, d) => a + (val(d, NUM_T) + val(u, NUM_U)))
    .replace(new RegExp(`(^|[^\\p{L}])(${T})(?:[- ]et[- ]un|[- ](${U}))?(?![\\p{L}])`, 'giu'), (m, a, d, u) => a + (val(d, NUM_T) + (u ? val(u, NUM_U) : /et.un/.test(m) ? 1 : 0)));
}
const userT = numWords(str(ctx.user_text).toLowerCase());
// قاعدة عامة: الكلمة اللي جات بعد نفي/بدل (مشي تع وهران، ماشي للمكتب، بلاصة 42، pas à Oran) ماشي هي اللي حب الزبون → نحيوها قبل ما نقراو الولاية/التوصيل/المقاس/اللون
const NEGW = /(^|[^\p{L}])(مشي|ماشي|ماشيش|ماهيش|ماهوش|موش|مش|بلاصة|بلاصت|بلاصت|عوض|عوّض|machi|mashi|pas|plutot que|au lieu de|instead of|not)\s+((?:تع|تاع|في|من|ل|à|a|au|de|du|en|la|le)\s+)?((?:سيدي|عين|برج|ام|أم|بني|sidi|ain|bordj|oum|beni|el)\s+)?[^\s،,.!؟?]+/giu;
const posT = (x) => String(x).replace(NEGW, '$1 ');
const userP = posT(userT);

// المساعد يقول "تم التأكيد/الإلغاء" بلا ما يدير الإجراء → نصلّحو حسب حالة الطلبية الحقيقية
const YES = /(^|[^\p{L}])(نعم|ايه|إيه|ايوه|إيوه|اه|آه|واه|وه|يه|أكد|اكد|أكّد|اكّد|نأكد|ناكد|نأكدو|ناكدو|نأكّدو|أكدها|اكدها|أكّدها|أكدهالي|اكدهالي|نأكدها|ناكدها|كونفيرمي|كونفرمي|كونفيرماها|صح|صاي|أكيد|اكيد|مريقل|مليح|خلاص|ماشي مشكل|ok|okay|oki|oui|ouais|ouai|wah|wih|ih|iyeh|eyh|ey|sayi|say|cbon|c'?est bon|d'?accord|dakor|yes|yep|confirm\w*|valide[rz]?|go)(?![\p{L}])/iu;
// "لا / ماشي / استنى" = ما يأكدش (بصح "ماشي مشكل" = موافق)
const NO = /(^|[^\p{L}])(لا|لالا|لالة|لاّ|non|nn|no|nope|ماشي(?!\s*مشكل)|مانيش|ماناش|ما نحبش|منحبش|ما حبيتش|بلاش|حبس|استنى|اصبر|ستنى|attend\w*|pas encore)(?![\p{L}])/iu;
const CHANGE = /بدل|بدّل|نبدل|غيّر|بدلها|change|modif|زيد|نقّص|نقص|بلاصة|بلاصت|عوض|عوّض/iu;
const CANCEL_WORD = /ألغي|الغي|لغي|نلغي|بطّل|بطل|annul/u;
const CONFIRM_CLAIM = /تم\s*(تأكيد|تاكيد)|تأكدت|راهي\s*مؤكدة|confirmée|est confirmé/i;
const CANCEL_CLAIM = /تم\s*(إلغاء|الغاء)|تلغات|ألغيت|annulée|est annulé/i;
if (action === 'none' && ctx.pending) {
  if (CONFIRM_CLAIM.test(reply) && YES.test(userT) && !CANCEL_WORD.test(userT)) action = 'confirm_order';
  else if (CANCEL_CLAIM.test(reply) && CANCEL_WORD.test(userT)) action = 'cancel_order';
}
// المساعد نسى draft_order وهو يجمع معلومات طلبية معلقة → نكملو الطلبية (هكذا الملخص والأسئلة يخرجو صحاح)
// الطلبية اللي مازال ما كملتش (قبل الملخص) نحفظوها هنا، ماشي غير في ذاكرة المساعد اللي ساعات تنسى (مثلاً المكتب/الدار)
let SD = {}; try { SD = $getWorkflowStaticData('global'); } catch (e) { SD = {}; }
const drafts = SD.drafts || (SD.drafts = {});
for (const k of Object.keys(drafts)) if (Date.now() - (drafts[k].t || 0) > 864e5) delete drafts[k];
const saved = (drafts[ctx.psid] || {}).o || {};
// الولاية تبدلت والزبون مازال ما عطاش البلدية/العنوان الجداد → الطلبية المعلقة القديمة ما تغلبش (البلدية والعنوان تاع الولاية القديمة ما يرجعوش)
const withLoc = (p) => (p && str(saved.locw) ? { ...p, wilaya: saved.locw, commune: str(saved.commune), address: str(saved.address) } : p);
// واش قال الزبون بصح (آخر رسائلو): باش ما نقبلوش مقاس ولا لون اخترعو المساعد
const HIST = SD.hist || (SD.hist = {});
for (const k of Object.keys(HIST)) if (Date.now() - (HIST[k].t || 0) > 864e5) delete HIST[k];
const H = HIST[ctx.psid] || (HIST[ctx.psid] = { t: 0, x: [] });
if (userT && H.x[H.x.length - 1] !== userT) H.x.push(userT.slice(0, 300));
if (H.x.length > 15) H.k = Math.max(0, (H.k || 0) - (H.x.length - 15)); H.x = H.x.slice(-15); H.t = Date.now();
const histT = ' ' + H.x.join(' \n ').toLowerCase() + ' ';
// ما نعاودوش "مرحبا بيك" في كل رسالة: الترحيب مرة وحدة في أول المحادثة
if (H.x.length > 1 && !/سلام|صباح|مساء|salut|bonjour|bonsoir|slm|salam/i.test(userT)) {
  reply = reply.replace(/^\s*(يا\s*)?(مرحبا|أهلا|اهلا|أهلين)(\s*و\s*سهلا)?(\s*بيك)?(\s*(خويا|في متجرنا|عندنا))*\s*[،,.!]*\s*/u, '').replace(/^\s*Bienvenue[^,.!]*[,.!]\s*/i, '') || reply;
}
const SIZE_ALIAS = { S: 'سمول|سمال|small', M: 'ميديوم|ميديم|مديوم|medium', L: 'لارج|large', XL: 'اكس ?ال|إكس ?إل|اكسال|x ?l', XXL: '2 ?xl|xxl|اكس ?اكس ?ال|دوبل اكس' };
function saidSize(sz, txt = histT) {
  const s = str(sz).toUpperCase(); if (!s) return false;
  if (/^\d+$/.test(s)) return new RegExp(`(^|\\D)${s}(\\D|$)`).test(txt);
  const alt = SIZE_ALIAS[s] ? '|' + SIZE_ALIAS[s] : '';
  return new RegExp(`(^|[^a-z\\u0600-\\u06FF])(${s.toLowerCase()}${alt})($|[^a-z\\u0600-\\u06FF])`, 'i').test(txt);
}
const COLOR_ALIAS = { 'أسود': 'كحل|كحلة|كحلا|k7el|k7al|noir|black', 'أبيض': 'بيض|بيضا|بيضاء|byed|byad|blanc|white', 'بني': 'قهوي|مارون|بوني|marron|brun|brown|bonni', 'أزرق': 'زرق|زرقا|bleu|blue', 'أزرق داكن': 'زرق غامق|بلو مارين|bleu fonc', 'أزرق فاتح': 'زرق فاتح|bleu clair', 'رمادي': 'gris|grey|gray|رمادية', 'أخضر': 'خضر|خضرا|vert|green', 'أحمر': 'حمر|حمرا|rouge|red', 'بيج': 'beige', 'كحلي': 'marine|navy|بلو مارين', 'زيتي': 'kaki|olive|كاكي', 'عنابي': 'bordeaux|بوردو' };
function saidColor(c, txt = histT) {
  const n = normAr(c); if (!n) return false;
  if (normAr(txt).includes(n)) return true;
  const k = Object.keys(COLOR_ALIAS).find((x) => normAr(x) === n);
  return !!k && new RegExp(COLOR_ALIAS[k], 'i').test(txt);
}
const TOTALQ = /طوطال|توتال|المجموع|الكل|en tout|total/i;
const PRICEQ = /شحال|قداه|قداش|سومة|combien|prix/i;
const oo = ai.order && typeof ai.order === 'object' ? ai.order : {};
const base = withLoc(ctx.pending) || saved;
// واش قال الزبون في هذي الرسالة (من الكلام نيشان، ماشي غير من المساعد): نوع التوصيل، الولاية، الهاتف
// قاعدة عامة: أي معلومة جديدة تخالف الطلبية الحالية = تبديل، نطبقوه ونقولولو "تمام بدلتها"
const dNorm = (v) => (/office|مكتب|bureau|stop/i.test(str(v)) ? 'office' : /home|دار|domicile|منزل|بيت|maison/i.test(str(v)) ? 'home' : '');
const SAID = {};
{
  const t = userP.replace(/^🎤\s*\([^)]*\):\s*/u, '').replace(/[٠-٩]/g, (c) => '٠١٢٣٤٥٦٧٨٩'.indexOf(c));
  if (/مكتب|bureau|stop ?desk/i.test(t)) SAID.dtype = 'office';
  else if (/(^|[^\p{L}])(لل|ل|ال|في\s?ال)?(دار|بيت|منزل)(?![\p{L}])|domicile|maison/iu.test(t)) SAID.dtype = 'home';
  const nt = ' ' + normAr(t) + ' ';
  const esc = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const wl = ctx.delivery.filter((d) => { const n = normAr(d.wilaya); return n.length >= 3 && new RegExp(`(^|[^\\p{L}])(?:[وبلف]?ال|لل|[بل])?${esc(n)}(?![\\p{L}])`, 'u').test(nt); });
  const lt = ' ' + t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z]+/g, ' ') + ' ';
  const wf = WILAYA_FR.map((x, i) => (lt.includes(' ' + x + ' ') ? ctx.delivery.find((d) => Number(d.code) === i + 1) : null)).filter(Boolean);
  const ws = [...new Set([...wl, ...wf])];
  if (ws.length === 1) SAID.wilaya = ws[0].wilaya;
  const ph = normPhone((t.match(/(?:\+?213|0)[\s.-]?[567](?:[\s.-]?\d){8}/) || [''])[0]);
  if (validPhone(ph)) SAID.phone = ph;
  const cmS = userP.match(/(?:بلدية|commune(?:\s+de)?)\s+([^\s،,.؟?!]+(?:\s+[^\s،,.؟?!\d]+)?)/i);
  if (cmS) SAID.commune = cmS[1];
}
{ // المقاس واللون اللي قالهم الزبون دُرك (للمنتج اللي راهو يطلب فيه)
  const bp = findProduct(ctx.products, str(base.product)); const t = ' ' + userP + ' ';
  if (bp) { const zs = bp.sizes.filter((z) => saidSize(z, t)); if (zs.length === 1) SAID.size = zs[0]; const cs = bp.colors.filter((c) => saidColor(c, t)); if (cs.length === 1) SAID.color = cs[0]; }
}
// المساعد ساعات ياخذ الحاجة اللي الزبون نفاها ("مشي تع وهران" → وهران): نحيوها
{ const inc = (x, v) => normAr(x).includes(normAr(v)); ['wilaya', 'size', 'color', 'commune', 'delivery_type'].forEach((k) => { const v = str(oo[k]); if (v && inc(userT, v) && !inc(userP, v)) oo[k] = ''; }); }
const sDiff = (k, b) => !!SAID[k] && (k === 'dtype' ? SAID[k] !== dNorm(b) : k === 'phone' ? SAID[k] !== normPhone(b) : normAr(SAID[k]) !== normAr(b));
const saidChange = ['dtype', 'wilaya', 'phone', 'size', 'color', 'commune'].some((k) => sDiff(k, base[k]));
// الملخص 📋 تبعث والزبون قال "نعم/ناكد/واه/صاي/ouais..." → نأكدو من الكود، ما نستناوش المساعد يفهمها
{
  const body = userT.replace(/^🎤\s*\([^)]*\):\s*/u, '').trim();
  const p = ctx.pending;
  const changed = p && ['size', 'color', 'name', 'commune', 'address'].some((k) => str(oo[k]) && normAr(oo[k]) !== normAr(p[k])) || (p && str(oo.phone) && normPhone(oo.phone) !== normPhone(p.phone)) || (p && saidChange);
  const yes = YES.test(body) && !NO.test(body) && !CANCEL_WORD.test(body) && !CHANGE.test(body) && !/\d{6,}/.test(body.replace(/\s/g, '')) && body.length <= 90;
  if (p && yes && !saidChange && (action === 'none' || (action === 'draft_order' && !changed))) action = 'confirm_order';
  // المساعد أكّد بصح الزبون قال "لا/استنى" → ما نأكدوش
  if (p && action === 'confirm_order' && NO.test(body) && !YES.test(body.replace(NO, ' '))) {
    action = 'none';
    if (CONFIRM_CLAIM.test(reply) || !str(reply)) reply = L('ما كاين حتى مشكل، الطلبية مازال ما تأكداتش. واش تحب نبدّلو فيها؟', 'Pas de souci, la commande n\'est pas encore confirmée. Vous voulez changer quelque chose ?');
  }
}
if (action === 'none' && (ctx.pending || saved.product) && ['name', 'phone', 'commune', 'address', 'wilaya', 'delivery_type', 'size', 'color'].some((k) => str(oo[k]) && (k === 'delivery_type' ? dNorm(oo[k]) !== dNorm(base.dtype) : str(oo[k]) !== str(base[k])))) action = 'draft_order';
if (action === 'none' && (ctx.pending || saved.product) && saidChange) action = 'draft_order';
// الزبون سقسى على المجموع وسط طلبية: الكود يحسبو (ماشي المساعد) ويكمل يسقسي واش ناقص
if (action === 'none' && !ctx.pending && ((saved.product && (PRICEQ.test(userT) || TOTALQ.test(userT))) || (TOTALQ.test(userT) && findProduct(ctx.products, str(oo.product))))) action = 'draft_order';
// الزبون بدّل في طلبية مؤكدة (آخر 48 ساعة): نعدّلو نفس الطلبية (نفس الرقم)، ماشي طلبية جديدة
const MODQ = /بدل|بدّل|غيّر|نغير|غيرها|غيرلي|عوض|عوّض|حوّل|حول|حولها|ديرها|ديرلي|بلاصة|بلاصت|change|modif/iu;
const recentDone = ctx.pending ? null : [...ctx.my_orders].reverse().find((x) => x.status === ST.confirmed
  && Date.now() - Date.parse(String(x.created).replace(' ', 'T') + ':00+01:00') < 48 * 3600e3) || null;
const MODIFY = !!recentDone && !saved.product && MODQ.test(userT) && !/[؟?]|نقدر|ممكن|إذا|ila\s|si\s/iu.test(userT)
  && !/واحد آخر|وحدة أخرى|زوج|autre|another/iu.test(userT);
if (MODIFY && (action === 'none' || action === 'confirm_order')) action = 'draft_order';
// الزبون قال صراحة "نحب نطلب/نشري" على منتج معروف والمساعد ما بداش الطلبية → الكود يبداها (ويقترح المتوفر بالضبط إذا نفد)
const BUY = /نطلب|نشري|نشريه|نشريها|نحب نديه|نحب نديها|نحب ناخذ|نحب ناخدو|نكومندي|commander|je prends|je commande|ncommandi|nechri/i;
if (action === 'none' && !ctx.pending && BUY.test(userT)) {
  // المساعد ساعات يخلي order فارغ → ناخذو المنتج والمقاس واللون من كلام الزبون مباشرة
  const bp = findProduct(ctx.products, str(oo.product)) || findProduct(ctx.products, str(ctx.user_text));
  if (bp) {
    action = 'draft_order'; ai.order = oo;
    if (!str(oo.product)) oo.product = bp.code || bp.name;
    const ut = ' ' + userT + ' ';
    if (!str(oo.size)) oo.size = bp.sizes.find((z) => saidSize(z, ut)) || '';
    if (!str(oo.color)) oo.color = bp.colors.find((c) => saidColor(c, ut)) || '';
  }
}
// المساعد قال "أكّد" بصح ما كانتش طلبية تستنى (ما خرجش الملخص) → نكملو الطلبية ونبعثو الملخص قبل
if (action === 'confirm_order' && !ctx.pending && (saved.product || findProduct(ctx.products, str(oo.product)))) action = 'draft_order';
if (action === 'none' && !ctx.pending && CONFIRM_CLAIM.test(reply) && !ctx.my_orders.some((x) => x.status === ST.confirmed)) {
  reply = L('باش نسجّل الطلبية لازم نكملو المعلومات: واش من منتج تحب؟', 'Pour enregistrer la commande il me manque des infos : quel produit voulez-vous ?');
}
const out = { psid: ctx.psid, action, write: 'none', reply, image_url: '', notify: '' };
// حالة الزبون (الطلبية الجزئية، آخر كلامو، آخر تحويل للمسؤول، معلوماتو) ترجع مع الرد وتتحفظ في Postgres
const HANDOFFS = SD.handoffs || (SD.handoffs = {});
const PROFILES = SD.profiles || (SD.profiles = {});
function OUT() { return [{ json: { ...out, state: { draft: drafts[ctx.psid] || null, hist: H, handoff_t: HANDOFFS[ctx.psid] || 0, profile: PROFILES[ctx.psid] || null } } }]; }

// صورة المنتج: إذا المساعد طلب نبعثو صورة منتج موجود في الجدول
const shown = str(ai.show_product) ? findProduct(ctx.products, ai.show_product) : null;
const shownImg = productImage(shown, str(ai.show_color));
if (/^https?:\/\//.test(shownImg)) {
  out.image_url = shownImg;
  // راهو يبعث الصورة: ما يسقسيش "تحب تشوفو؟" → "هاو تصويرتو 👇" + سؤال المقاس
  const OFFER = /[^.!؟?\n]*(نحطلك|نبعثلك|نبعثلك الصورة|نوريلك|نورّيلك|نوريك|تحب تشوف|تحب نوريك|تحب نبعثلك|voulez-vous voir|je vous montre)[^.!؟?\n]*[؟?]?\s*$/i;
  if (OFFER.test(out.reply)) {
    const nextQ = shown && shown.sizes.length ? L(' واش من مقاس تلبس؟', ' Quelle taille faites-vous ?') : '';
    out.reply = out.reply.replace(OFFER, '').trim() + L(' هاو تصويرتو 👇', ' Voici la photo 👇') + nextQ;
  }
  // "هاو تصويرتو" لازم تجي نقية قبل السؤال (المساعد ساعات يلصق معاها كلام ما عندو معنى: "هاو تصويرتو دايما شباب ، ...")
  const PH = /هاو\s*(تصويرتو|تصويرتها|التصويرة|الصورة)\s*(👇)?\s*([^،,.!؟?\n👇\d]{0,25}[،,.!])?\s*/u;
  if (!FR && PH.test(out.reply)) {
    const words = ctx.products.map((p) => normAr(p.name.split(' ')[0])).filter((w) => w.length > 2);
    let r = out.reply.replace(PH, (m, a, b, junk) => (junk && words.some((w) => normAr(junk).includes(w)) ? ' ' + junk + ' ' : ' ')).replace(/\s+/g, ' ').trim();
    const qm = r.match(/[^.!؟?،\n]*[؟?]\s*$/);
    const head = (qm ? r.slice(0, qm.index) : r).trim().replace(/[.،,\s]+$/, '');
    r = (head ? head + (/[!]$/.test(head) ? ' ' : '، ') : '') + 'هاو تصويرتو 👇' + (qm ? ' ' + qm[0].trim() : '');
    out.reply = r.replace(/^[،,\s]+/, '');
  }
}

// زبون بالفرنسية: المساعد ساعات يخلط جمل بالعربية (غير أسماء المنتجات مسموحة) → نبنيو الرد بالفرنسية من الجدول
if (FR) {
  out.reply = out.reply.replace(/\s*دج/g, ' DA');
  let rest = out.reply; ctx.products.forEach((p) => { rest = rest.split(p.name).join(''); });
  const p = shown || findProduct(ctx.products, str(oo.product));
  if (/[\u0600-\u06FF]{2,}/.test(rest) && p) {
    const okS = p.sizes.filter((z) => !(p.out || []).some((x) => x.size === z && !x.color));
    out.reply = `${p.code ? p.code + ' · ' : ''}${p.name} : ${fmtDA(p.price)} DA${p.old_price > p.price ? ` (au lieu de ${fmtDA(p.old_price)} DA)` : ''}.${out.image_url ? ' Voici la photo 👇' : ''}${okS.length ? ` Quelle taille faites-vous ? Disponible : ${okS.join(', ')}` : ''}`;
  }
}

// معلومات الطلبية: اللي قالها الزبون دُرك، وإلا اللي في الطلبية المعلقة، وإلا اللي نعرفوها من قبل
const o = ai.order && typeof ai.order === 'object' ? ai.order : {};
const prev = withLoc(ctx.pending) || saved;
const known = ctx.last || PROFILES[ctx.psid] || {};
const saidNow = (v) => { const n = normAr(str(v)).replace(/\s+/g, ' '); return n.length >= 2 && normAr(str(ctx.user_text)).replace(/\s+/g, ' ').includes(n.slice(0, 12)); };
const pick = (k, pk) => str(o[k]) || str(prev[pk || k]) || '';

let HINT = ''; // المجموع إذا الزبون سقسى عليه
let ACK = ''; // الزبون بدّل حاجة (مقاس/لون): نقولولو "تمام بدلتها" قبل السؤال الجاي
// الزبون سقسى سؤال وسط الطلبية (واش من شركة؟ وين المكتب؟): نجاوبو قبل، ومن بعد نعاودو نسقسيو على الناقص
const QUESTION = /[؟?]|(^|[^\p{L}])(واش|وين|شكون|كيفاش|علاه|علاش|وقتاش|قداش|شحال|كاش|ياخي|quel|quelle|où|comment|pourquoi|combien|qui)(?![\p{L}])/iu;
const asked = QUESTION.test(userT.replace(/^🎤\s*\([^)]*\):\s*/u, ''));
const lastBot = str(((SD.lastq || {})[ctx.psid] || {}).q);
function ask(text) {
  if (ACK) text = ACK + '\n' + text;
  if (HINT && (TOTALQ.test(userT) || PRICEQ.test(userT))) text = HINT + '\n' + text;
  // المساعد جاوب وزاد سقسى/طلب معلومات (عطينا اسمك…) والكود يسقسي حتى هو → نخليو غير الجواب، السؤال يسقسيه الكود مرة وحدة
  const REQ = /[؟?]|(^|[^\p{L}])(عطيني|عطينا|اعطيني|أعطيني|ابعثلي|بعثلي|ابعتلي|ارسل|أرسل|قولي|قولنا|اكتبلي|كتبلي|donne[zr]?|envoye[zr]?|indique[zr]?|pouvez-vous|merci de)(?![\p{L}])/iu;
  const aiAns = str(reply).split(/(?<=[.!؟?\n])\s+/).filter((x) => !REQ.test(x)).join(' ').replace(/\s+/g, ' ').trim();
  // (ما ناخذوش جواب المساعد إذا فيه سعر ولا مجموع: الأسعار يحسبها الكود برك)
  if (asked && aiAns && !CONFIRM_CLAIM.test(aiAns) && !/\d\s*(دج|da|dinar|دينار)/i.test(aiAns) && !(HINT && (TOTALQ.test(userT) || PRICEQ.test(userT))) && normAr(aiAns) !== normAr(text) && !normAr(aiAns).includes(normAr(text).slice(0, 25))) text = aiAns + '\n' + text;
  else if (normAr(text) === normAr(lastBot)) text = L('باش نكملو الطلبية: ', 'Pour finaliser la commande : ') + text;
  out.action = 'none'; out.write = 'none'; out.reply = text; out.notify = ''; return OUT();
}
const DT = (dt) => (dt === 'office' ? L('للمكتب', 'au bureau') : L('للدار', 'à domicile'));
const DTIME0 = ctx.store.delivery_time || L('24 حتى 72 ساعة', '24 à 72h');
const DTIME = FR ? DTIME0.replace(/\s*(حتى|إلى|الى)\s*/g, ' à ').replace(/\s*(ساعة|ساعات|سا)/g, 'h').replace(/أيام|ايام|يوم/g, 'jours').replace(/\s+/g, ' ').trim() : DTIME0;

if (action === 'draft_order') {
  // تعديل طلبية مؤكدة: نبداو من المعلومات تاعها (المنتج، الولاية، الاسم...) ونبدّلو غير واش طلب الزبون
  if (MODIFY && !saved.product) {
    Object.assign(saved, { product: recentDone.product, size: recentDone.size, color: recentDone.color, qty: recentDone.qty, wilaya: recentDone.wilaya,
      name: recentDone.name, phone: recentDone.phone, commune: recentDone.commune, address: recentDone.address, dtype: /مكتب/.test(recentDone.dtype) ? 'office' : 'home', mod_of: recentDone.id });
  }
  const product = findProduct(ctx.products, pick('product'));
  // المقاس واللون: نقبلوهم غير إذا الزبون قالهم بصح (ولا كانو في الطلبية من قبل)، المساعد ساعات يخترعهم
  const trusted = (v, k, said, list) => !!v && (list.length === 1 || v === str((ctx.pending || {})[k]) || v === str(saved[k]) || said(v));
  const cS = product ? product.sizes.find((x) => normAr(x) === normAr(pick('size'))) : '';
  const ut = ' ' + userP + ' ';
  const nowS = product ? product.sizes.filter((z) => saidSize(z, ut)) : [];
  const nowC = product ? product.colors.filter((c) => saidColor(c, ut)) : [];
  const keep = (k, list) => { const v = str((ctx.pending || {})[k]) || str(saved[k]); return list.find((x) => normAr(x) === normAr(v)) || ''; };
  // ما نعاودوش نسقسيو على حاجة قالها الزبون من قبل (مثلاً "صباط أبيض" في أول رسالة): آخر رسالة فيها مقاس/لون واحد من المنتج
  const fromHist = (list, said) => { const xs = H.x.slice(H.k || 0, -1); for (let i = xs.length - 1; i >= 0; i--) { const t = ' ' + posT(xs[i]) + ' '; const f = list.filter((v) => said(v, t)); if (f.length === 1) return f[0]; if (f.length > 1) return ''; } return ''; };
  // المساعد ساعات يبدّل المقاس (40 → 41): اللي قالو الزبون في هذي الرسالة هو اللي يغلب
  const vSize = nowS.length === 1 ? nowS[0] : cS && trusted(cS, 'size', saidSize, product.sizes) ? cS : product ? (keep('size', product.sizes) || (MODIFY ? '' : fromHist(product.sizes, saidSize))) : '';
  const cC = product ? product.colors.find((x) => normAr(x) === normAr(pick('color'))) : '';
  const vColor = nowC.length === 1 ? nowC[0] : cC && trusted(cC, 'color', saidColor, product.colors) ? cC : (product && product.colors.length === 1 ? product.colors[0] : product ? (keep('color', product.colors) || (MODIFY ? '' : fromHist(product.colors, saidColor))) : '');
  const modOf = str(saved.mod_of);
  // "تمام بدلتها" لأي معلومة (مقاس، لون، كمية، ولاية، توصيل، اسم، هاتف، بلدية، عنوان) قالها الزبون دُرك وتخالف اللي كان
  const was = prev;
  const CHG = [];
  const chg = (nv, ov, now, label, eq = (a, b) => normAr(a) === normAr(b)) => {
    if (!str(nv) || !now || !str(ov) || eq(str(nv), str(ov))) return;
    CHG.push(label); ACK = L(`تمام، بدلتها: ${CHG.join(' · ')} 👍`, `C'est noté : ${CHG.join(' · ')} 👍`);
  };
  chg(vSize, was.size, nowS.includes(vSize), L(`المقاس ${vSize}`, `taille ${vSize}`));
  chg(vColor, was.color, nowC.includes(vColor), vColor);
  const resolveW = (q) => { const n = /^\d{1,2}$/.test(String(q).trim()) ? Number(q) : wilayaCode(q); return str(q) ? (n ? ctx.delivery.find((d) => Number(d.code) === n) : findByName(ctx.delivery, 'wilaya', q)) || null : null; };
  const wasW = resolveW(str(was.wilaya)); const nowW = resolveW(SAID.wilaya || str(o.wilaya));
  const locReset = !!(wasW && nowW && wasW.wilaya !== nowW.wilaya);
  const cmT = str(ctx.user_text).match(/(?:بلدية|commune(?:\s+de)?)\s+([^\s،,.؟?!]+(?:\s+[^\s،,.؟?!\d]+)?)/i);
  const communeNow = cmT ? cmT[1] : saidNow(o.commune) ? str(o.commune) : '';
  const addressNow = saidNow(o.address) ? str(o.address) : '';
  { // نحفظو اللي تجمّع حتى دُرك (يتمسح كي يوصل الملخص)
    const R = {}; ['product', 'qty', 'wilaya', 'name', 'phone', 'commune', 'address'].forEach((k) => { R[k] = pick(k); });
    R.size = vSize; R.color = vColor; if (modOf) R.mod_of = modOf;
    if (SAID.wilaya) R.wilaya = SAID.wilaya;
    if (locReset) { R.wilaya = nowW.wilaya; R.locw = nowW.wilaya; R.commune = communeNow; R.address = addressNow; } else if (str(saved.locw)) { R.locw = str(R.wilaya) || saved.locw; if (!str(o.commune) && !cmT) R.commune = str(saved.commune); if (!str(o.address)) R.address = str(saved.address); }
    const t = str(ctx.user_text); const cm0 = t.match(/(?:بلدية|commune(?:\s+de)?)\s+([^\s،,.؟?!]+(?:\s+[^\s،,.؟?!\d]+)?)/i);
    if (!str(o.commune) && cm0 && !locReset) R.commune = cm0[1];
    R.dtype = /مكتب|bureau|stop ?desk/i.test(posT(t)) ? 'office' : /(^|[^\p{L}])(لل|ل|ال|في\s?ال)?(دار|بيت|منزل)(?![\p{L}])|domicile|maison/iu.test(posT(t)) ? 'home' : (str(prev.dtype) || str(o.delivery_type));
    drafts[ctx.psid] = { t: Date.now(), o: R };
  }
  const avail = ctx.products.filter((p) => p.available).map((p) => p.name).join('، ');
  if (!product) return ask(L(`واش من منتج تحب؟ عندنا: ${avail}`, `Quel produit voulez-vous ? Nous avons : ${avail}`));
  if (!product.available) return ask(L(`سمحلي، ${product.name} ما راهوش متوفر دُرك 🙏 تحب تشوف منتج آخر؟`, `Désolé, ${product.name} n'est pas disponible actuellement 🙏 Un autre produit vous intéresse ?`));
  HINT = L(`${product.name} بـ ${fmtDA(product.price)} دج، والتوصيل حسب الولاية.`, `${product.name} : ${fmtDA(product.price)} DA, livraison selon la wilaya.`);
  { // الزبون سقسى على الطوطال قبل ما يكمل: إذا نعرفو الولاية ونوع التوصيل نعطيوه المجموع كامل
    const wq0 = SAID.wilaya || pick('wilaya') || known.wilaya || '';
    const n0 = /^\d{1,2}$/.test(String(wq0).trim()) ? Number(wq0) : wilayaCode(wq0);
    const w0 = n0 ? ctx.delivery.find((d) => Number(d.code) === n0) : findByName(ctx.delivery, 'wilaya', wq0);
    const t0 = /مكتب|bureau|stop ?desk/i.test(userP) ? 'office' : /(^|[^\p{L}])(لل|ل|ال|في\s?ال)?(دار|بيت|منزل)(?![\p{L}])|domicile|maison/iu.test(userP) ? 'home' : (str(prev.dtype) || str(o.delivery_type) || str((drafts[ctx.psid] || {}).o?.dtype));
    const d0 = /office|مكتب/.test(t0) ? 'office' : /home|دار/.test(t0) ? 'home' : '';
    const q0 = parseInt(String(o.qty ?? prev.qty ?? 1).replace(/\D/g, ''), 10) || 1;
    const dp0 = w0 && d0 ? (d0 === 'office' ? w0.office : w0.home) : 0;
    if (w0 && dp0) HINT = L(`${product.name}: ${fmtDA(product.price * q0)} + ${fmtDA(dp0)} توصيل ${DT(d0)} لـ${w0.wilaya} = ${fmtDA(product.price * q0 + dp0)} دج.`, `${product.name} : ${fmtDA(product.price * q0)} + ${fmtDA(dp0)} livraison = ${fmtDA(product.price * q0 + dp0)} DA.`);
    else if (w0) HINT = L(`${product.name} بـ ${fmtDA(product.price)} دج + التوصيل لـ${w0.wilaya}: للمكتب ${fmtDA(w0.office)} دج، للدار ${fmtDA(w0.home)} دج.`, `${product.name} : ${fmtDA(product.price)} DA + livraison ${w0.wilaya} : bureau ${fmtDA(w0.office)} DA, domicile ${fmtDA(w0.home)} DA.`);
  }
  const size = product.sizes.length ? vSize : '';
  if (product.sizes.length && !size) {
    const okS = product.sizes.filter((z) => !(product.out || []).some((x) => x.size === z && !x.color) && !(vColor && isOut(product, z, vColor)));
    return ask(L(`واش من مقاس تلبس في ${product.name}${vColor ? ' ' + vColor : ''}؟ كاين: ${okS.join('، ')}${product.fit && !/^المقاس عادي$/.test(product.fit) ? ` (${product.fit})` : ''}`, `Quelle taille pour ${product.name} ? Disponible : ${okS.join(', ')}`));
  }
  const color = product.colors.length ? vColor : '';
  if (product.colors.length && !color) return ask(L(`واش من لون تحب؟ كاين: ${product.colors.join('، ')}`, `Quelle couleur ? Disponible : ${product.colors.join(', ')}`));
  // مقاس/لون نفد: نقولها ونقترحو المتوفر
  if (isOut(product, size, color)) {
    const okColors = product.colors.filter((c) => !isOut(product, size, c));
    const okSizes = product.sizes.filter((z) => !isOut(product, z, color));
    const what = [size && L(`مقاس ${size}`, `taille ${size}`), color].filter(Boolean).join(' ');
    const alts = [];
    if (size && color && okColors.length) alts.push(L(`في مقاس ${size} كاين: ${okColors.join('، ')}`, `en ${size} : ${okColors.join(', ')}`));
    if (color && size && okSizes.length) alts.push(L(`${color} كاين في المقاسات: ${okSizes.join('، ')}`, `en ${color} : ${okSizes.join(', ')}`));
    if (!alts.length && okColors.length) alts.push(L(`كاين: ${okColors.join('، ')}`, `il reste : ${okColors.join(', ')}`));
    if (!alts.length && okSizes.length) alts.push(L(`كاين المقاسات: ${okSizes.join('، ')}`, `il reste : ${okSizes.join(', ')}`));
    const alt = alts.join(L('. ولا ', '. Ou '));
    return ask(L(`سمحلي، ${product.name} ${what} نفد 🙏 ${alt ? alt + '. واش تختار؟' : 'تحب تشوف حاجة أخرى؟'}`, `Désolé, ${product.name} ${what} est épuisé 🙏 ${alt ? alt + '. Que choisissez-vous ?' : 'Autre chose vous intéresse ?'}`));
  }
  let qty = parseInt(String(o.qty ?? prev.qty ?? 1).replace(/\D/g, ''), 10) || 1;
  if (qty < 1 || qty > 20) return ask(L('شحال من حبة تحب؟', 'Combien de pièces voulez-vous ?'));
  chg(String(qty), was.qty, !!str(o.qty), L(`الكمية ${qty}`, `quantité ${qty}`), (a, b) => toNum(a) === toNum(b));
  const wq = SAID.wilaya || pick('wilaya') || known.wilaya || '';
  const wNum = /^\d{1,2}$/.test(String(wq).trim()) ? Number(wq) : wilayaCode(wq);
  const w = wNum ? ctx.delivery.find((d) => Number(d.code) === wNum) : findByName(ctx.delivery, 'wilaya', wq);
  if (!w) return ask(L('لأي ولاية نبعثولك الطلبية؟', 'Dans quelle wilaya doit-on livrer ?'));
  chg(w.wilaya, was.wilaya, !!(SAID.wilaya || saidNow(o.wilaya) || locReset), L(`الولاية ${w.wilaya}`, `wilaya ${w.wilaya}`));
  // نوع التوصيل: الزبون يقرر؛ إذا ما ذكرهش في هذه الرسالة نخليو اللي اختارو من قبل (المساعد ساعات يبدلو وحدو)
  const dts = /مكتب|bureau|stop ?desk/i.test(userP) ? 'office' : /(^|[^\p{L}])(لل|ل|ال|في\s?ال)?(دار|بيت|منزل)(?![\p{L}])|domicile|maison/iu.test(userP) ? 'home' : (str(prev.dtype) || str(o.delivery_type));
  const dt = /office|مكتب|bureau|stop/i.test(dts) ? 'office' : /home|دار|domicile|منزل|بيت|maison/i.test(dts) ? 'home' : '';
  if (!dt) return ask(L(`التوصيل لـ${w.wilaya}: للمكتب ${fmtDA(w.office)} دج، وللدار ${fmtDA(w.home)} دج. واش تحب؟`, `Livraison ${w.wilaya} : au bureau ${fmtDA(w.office)} DA, à domicile ${fmtDA(w.home)} DA. Vous préférez ?`));
  const dprice = dt === 'office' ? w.office : w.home;
  chg(dt, dNorm(was.dtype), !!SAID.dtype, L(`التوصيل ${DT(dt)}${dprice ? ` (${fmtDA(dprice)} دج)` : ''}`, `livraison ${DT(dt)}`), (a, b) => a === b);
  if (dprice) HINT = L(`${product.name}: ${fmtDA(product.price * qty)} + ${fmtDA(dprice)} توصيل ${DT(dt)} = ${fmtDA(product.price * qty + dprice)} دج.`, `${product.name} : ${fmtDA(product.price * qty)} + ${fmtDA(dprice)} livraison = ${fmtDA(product.price * qty + dprice)} DA.`);
  if (!dprice) return ask(L(`سمحلي، التوصيل ${DT(dt)} ما كانش لـ${w.wilaya}. نبعثوهالك ${DT(dt === 'office' ? 'home' : 'office')}؟`, `Désolé, pas de livraison ${DT(dt)} pour ${w.wilaya}. On livre ${DT(dt === 'office' ? 'home' : 'office')} ?`));
  const name = str(o.name) || prev.name || known.name || '';
  if (name.length < 3) return ask(L('عطيني الاسم واللقب من فضلك 🙏', 'Votre nom et prénom svp 🙏'));
  chg(name, was.name, !!str(o.name), L(`الاسم ${name}`, `nom ${name}`));
  const phone = normPhone(SAID.phone || str(o.phone) || prev.phone || known.phone || '');
  if (!validPhone(phone)) return ask(L('عطيني رقم الهاتف من فضلك (مثلاً 0555123456) باش يعيطلك الموزّع.', 'Votre numéro de téléphone svp (ex. 0555123456) pour que le livreur vous appelle.'));
  const cm = str(ctx.user_text).match(/(?:بلدية|commune(?:\s+de)?)\s+([^\s،,.؟?!]+(?:\s+[^\s،,.؟?!\d]+)?)/i);
  chg(phone, normPhone(was.phone), !!(SAID.phone || str(o.phone)), L(`الهاتف ${phone}`, `tél ${phone}`), (a, b) => normPhone(a) === normPhone(b));
  const sameW = (x) => !str(x.wilaya) || !!resolveW(str(x.wilaya)) && resolveW(str(x.wilaya)).wilaya === w.wilaya;
  const commune = (locReset || (str(saved.locw) && !str(saved.commune))) ? communeNow : (str(o.commune) || (cm ? cm[1] : '') || prev.commune || (sameW(known) ? known.commune : '') || '');
  if (!commune) return ask(L(`في أي بلدية في ${w.wilaya}؟`, `Dans quelle commune (${w.wilaya}) ?`));
  chg(commune, was.commune, !!(str(o.commune) || cm), L(`البلدية ${commune}`, `commune ${commune}`));
  const address = (locReset || (str(saved.locw) && !str(saved.address))) ? addressNow : (str(o.address) || prev.address || '');
  chg(address, was.address, !!str(o.address), L(`العنوان ${address}`, `adresse ${address}`));
  if (dt === 'home' && address.length < 4) return ask(L('عطيني العنوان باش يوصلك الموزّع للدار (الحي، الشارع…)', 'Votre adresse pour la livraison à domicile (quartier, rue…) svp'));

  const sub = product.price * qty; const total = sub + dprice;
  const id = prev.id || modOf || ('D' + Date.now().toString(36).toUpperCase().slice(-6));
  // ملاحظة التعديل (واش تبدّل على الطلبية المؤكدة) → تبان في الجدول وفي إشعار تيليغرام
  let modNote = ctx.pending && /تعديل/.test(str(ctx.pending.notes)) ? str(ctx.pending.notes) : '';
  if (modOf && recentDone) {
    const nw = { size, color, qty: String(qty), wilaya: w.wilaya, commune, address: dt === 'home' ? address : '', dtype: dt === 'office' ? 'مكتب' : 'دار', phone, name };
    const lbl = { size: 'المقاس', color: 'اللون', qty: 'الكمية', wilaya: 'الولاية', commune: 'البلدية', address: 'العنوان', dtype: 'التوصيل', phone: 'الهاتف', name: 'الاسم' };
    const d = Object.keys(nw).filter((k) => normAr(nw[k]) !== normAr(recentDone[k])).map((k) => `${lbl[k]} ${str(recentDone[k]) || '—'} → ${nw[k] || '—'}`);
    modNote = `تعديل: ${d.join('، ') || 'بلا تبديل'}`;
  }
  PROFILES[ctx.psid] = { name, phone, wilaya: w.wilaya, commune };
  delete drafts[ctx.psid];
  out.write = 'order';
  out.row = {
    [COL.id]: id, [COL.created]: stamp, [COL.name]: name, [COL.phone]: phone, [COL.wilaya]: w.wilaya, [COL.commune]: commune,
    [COL.address]: dt === 'home' ? address : '', [COL.dtype]: dt === 'office' ? 'مكتب' : 'دار', [COL.product]: (product.code ? product.code + ' · ' : '') + product.name,
    [COL.size]: size, [COL.color]: color, [COL.qty]: qty, [COL.price]: product.price, [COL.delivery]: dprice, [COL.total]: total,
    [COL.status]: ST.pending, [COL.channel]: CHANNEL, [COL.chat]: ctx.psid, [COL.notes]: [modNote, FR ? 'زبون بالفرنسية' : ''].filter(Boolean).join(' · '),
  };
  const item = [product.name, size && L(`مقاس ${size}`, `taille ${size}`), color].filter(Boolean).join(' · ');
  const vImg = productImage(product, color); if (/^https?:\/\//.test(vImg)) out.image_url = vImg;
  const addr = `${commune}${dt === 'home' ? '، ' + address : ''}`;
  out.reply = FR
    ? `📋 Votre commande :\n${item}${qty > 1 ? ` × ${qty}` : ''}\n${fmtDA(sub)} + ${fmtDA(dprice)} livraison (${DT(dt)}, ${w.wilaya}) = ${fmtDA(total)} DA\n👤 ${name} · ${phone}\n📍 ${addr}\n💵 Paiement à la livraison\nOn confirme la commande ?`
    : `${modNote ? '✏️ طلبيتك بعد التعديل' : '📋 طلبيتك'}:\n${item}${qty > 1 ? ` × ${qty}` : ''}\n${fmtDA(sub)} + ${fmtDA(dprice)} توصيل (${DT(dt)}، ${w.wilaya}) = ${fmtDA(total)} دج\n👤 ${name} · ${phone}\n📍 ${addr}\n💵 ${ctx.store.payment || 'الدفع عند الاستلام'}\nنأكدو الطلبية؟`;
  if (ACK) out.reply = ACK + '\n' + out.reply;
  return OUT();
}

if (action === 'confirm_order') {
  const p = ctx.pending;
  if (!p) {
    const done = [...ctx.my_orders].reverse().find((x) => x.status === ST.confirmed);
    if (done) return ask(L(`طلبيتك ${done.id} راهي مؤكدة ✅ توصلك في ${DTIME} إن شاء الله. حاجة أخرى نقدر نعاونك فيها؟`, `Votre commande ${done.id} est déjà confirmée ✅ Livraison sous ${DTIME}. Autre chose ?`));
    return ask(L('ما عندكش طلبية تستنى التأكيد. واش حاب تطلب؟', 'Vous n\'avez pas de commande en attente. Que souhaitez-vous commander ?'));
  }
  out.action = 'confirm_order';
  out.write = 'order'; H.k = H.x.length;
  out.row = { [COL.id]: p.id, [COL.status]: ST.confirmed };
  const isMod = /تعديل/.test(str(p.notes));
  out.reply = L(`✅ تم تأكيد ${isMod ? 'التعديل على ' : ''}الطلبية رقم ${p.id}\nتوصلك في ${DTIME}. يعطيك الصحة 🙏`, `✅ Commande ${p.id} confirmée\nLivraison sous ${DTIME}. Merci 🙏`);
  const item = [p.product, p.size && `مقاس ${p.size}`, p.color].filter(Boolean).join(' · ');
  out.notify = `${isMod ? `✏️ الزبون عدّل الطلبية ${p.id}\n${str(p.notes).replace(/\s*·\s*زبون بالفرنسية/, '')}` : `🛒 طلبية جديدة مؤكدة ${p.id}`}\n${item}${Number(p.qty) > 1 ? ` × ${p.qty}` : ''}\n💰 ${p.total} دج\n👤 ${p.name} · ${p.phone}\n📍 ${p.wilaya}، ${p.commune}${p.address ? '، ' + p.address : ''} (${p.dtype})${FR ? '\n🇫🇷 الزبون يهدر بالفرنسية' : ''}`;
  return OUT();
}

if (action === 'cancel_order') {
  const p = ctx.pending || [...ctx.my_orders].reverse().find((x) => x.status === ST.confirmed);
  if (!p && saved.product) {
    const k = {}; ['name', 'phone', 'wilaya', 'commune'].forEach((f) => { if (str(saved[f])) k[f] = str(saved[f]); });
    if (Object.keys(k).length) PROFILES[ctx.psid] = { ...(PROFILES[ctx.psid] || {}), ...k };
    delete drafts[ctx.psid]; return ask(L('تم، بطّلنا الطلبية 👍 إذا حبيت حاجة أخرى راني هنا.', 'C\'est annulé 👍 Je reste à votre disposition.')); }
  if (!p) return ask(L('ما لقيتش طلبية باش نلغيها.', 'Je ne trouve aucune commande à annuler.'));
  delete drafts[ctx.psid];
  out.action = 'cancel_order';
  out.write = 'order';
  out.row = { [COL.id]: p.id, [COL.status]: ST.cancelled, [COL.notes]: `ألغاها الزبون ${stamp}` };
  if (p.status === ST.confirmed) out.notify = `❌ الزبون ألغى الطلبية المؤكدة ${p.id} (${p.product}، ${p.name} · ${p.phone})`;
  out.reply = L(`تم إلغاء الطلبية ${p.id}. إذا حبيت حاجة أخرى راني هنا 🙏`, `Commande ${p.id} annulée. Je reste à votre disposition 🙏`);
  return OUT();
}

if (action === 'handoff' && Date.now() - (HANDOFFS[ctx.psid] || 0) < 30 * 60e3) {
  // راهو ديجا محوّل للمسؤول: ما نعاودوش نكتبو ونبعثو إشعار في كل رسالة
  out.action = 'none';
  if (!out.reply || /وص[ّ]?لت|وصلتلو|درك يتواصل/.test(out.reply)) out.reply = L('المسؤول راهو على بالو، يتواصل معاك إن شاء الله 🙏 كاش حاجة أخرى نعاونك فيها؟', 'Le responsable est déjà au courant, il vous contactera 🙏 Autre chose ?');
  return OUT();
}
if (action === 'handoff') {
  HANDOFFS[ctx.psid] = Date.now();
  out.write = 'handoff';
  out.row = {
    'التاريخ': stamp, 'القناة': CHANNEL, 'معرف_المحادثة': ctx.psid, 'الاسم': known.name || '', 'الهاتف': known.phone || '',
    'السبب': str(ai.reason).slice(0, 200) || 'طلب التواصل', 'رسالة_الزبون': ctx.user_text.slice(0, 500), 'الحالة': 'جديد',
  };
  if (!out.reply) out.reply = L('وصّلت طلبك للمسؤول، يتواصل معاك في أقرب وقت إن شاء الله 🙏', 'J\'ai transmis votre demande au responsable, il vous contactera rapidement 🙏');
  out.notify = `🙋 زبون يحب يهدر معاك\nالسبب: ${out.row['السبب']}\nرسالتو: ${ctx.user_text.slice(0, 300)}${known.phone ? `\n📞 ${known.name || ''} ${known.phone}` : ''}`;
  return OUT();
}

if (!out.reply) out.reply = BUSY;
return OUT();
