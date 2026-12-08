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
];
const dz = (t) => DIALECT.reduce((acc, [re, to]) => acc.replace(re, to), t);
let reply = dz(fixNL(str(ai.reply)).replace(/\*\*/g, '')).slice(0, 1900);
const stamp = `${ctx.now.date} ${ctx.now.time}`;
const userT = str(ctx.user_text).toLowerCase();

// المساعد يقول "تم التأكيد/الإلغاء" بلا ما يدير الإجراء → نصلّحو حسب حالة الطلبية الحقيقية
const YES = /(^|[^\p{L}])(نعم|ايه|إيه|ايوه|واه|أكد|اكد|أكّد|نأكد|صحيت|صح|أكيد|اكيد|مريقل|oui|ouais|wah|wih|ih|iyeh|ok|okay|d'accord|yes|confirme[rz]?|valide[rz]?)(?![\p{L}])/u;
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
const oo = ai.order && typeof ai.order === 'object' ? ai.order : {};
const base = ctx.pending || saved;
if (action === 'none' && (ctx.pending || saved.product) && ['name', 'phone', 'commune', 'address', 'wilaya', 'delivery_type', 'size', 'color'].some((k) => str(oo[k]) && str(oo[k]) !== str(base[k === 'delivery_type' ? 'dtype' : k]))) action = 'draft_order';
if (action === 'none' && !ctx.pending && CONFIRM_CLAIM.test(reply) && !ctx.my_orders.some((x) => x.status === ST.confirmed)) {
  reply = L('باش نسجّل الطلبية لازم نكملو المعلومات: واش من منتج تحب؟', 'Pour enregistrer la commande il me manque des infos : quel produit voulez-vous ?');
}
const out = { psid: ctx.psid, action, write: 'none', reply, image_url: '', notify: '' };

// صورة المنتج: إذا المساعد طلب نبعثو صورة منتج موجود في الجدول
const shown = str(ai.show_product) ? findProduct(ctx.products, ai.show_product) : null;
const shownImg = productImage(shown, str(ai.show_color));
if (/^https?:\/\//.test(shownImg)) out.image_url = shownImg;

// معلومات الطلبية: اللي قالها الزبون دُرك، وإلا اللي في الطلبية المعلقة، وإلا اللي نعرفوها من قبل
const o = ai.order && typeof ai.order === 'object' ? ai.order : {};
const prev = ctx.pending || saved;
const known = ctx.last || {};
const pick = (k, pk) => str(o[k]) || str(prev[pk || k]) || '';

function ask(text) { out.action = 'none'; out.write = 'none'; out.reply = text; out.notify = ''; return [{ json: out }]; }
const DT = (dt) => (dt === 'office' ? L('للمكتب', 'au bureau') : L('للدار', 'à domicile'));
const DTIME0 = ctx.store.delivery_time || L('24 حتى 72 ساعة', '24 à 72h');
const DTIME = FR ? DTIME0.replace(/\s*(حتى|إلى|الى)\s*/g, ' à ').replace(/\s*(ساعة|ساعات|سا)/g, 'h').replace(/أيام|ايام|يوم/g, 'jours').replace(/\s+/g, ' ').trim() : DTIME0;

if (action === 'draft_order') {
  { // نحفظو اللي تجمّع حتى دُرك (يتمسح كي يوصل الملخص)
    const R = {}; ['product', 'size', 'color', 'qty', 'wilaya', 'name', 'phone', 'commune', 'address'].forEach((k) => { R[k] = pick(k); });
    const t = str(ctx.user_text); const cm0 = t.match(/(?:بلدية|commune(?:\s+de)?)\s+([^\s،,.؟?!]+(?:\s+[^\s،,.؟?!\d]+)?)/i);
    if (!str(o.commune) && cm0) R.commune = cm0[1];
    R.dtype = /مكتب|bureau|stop ?desk/i.test(t) ? 'office' : /(^|[^\p{L}])(لل|ل|ال|في\s?ال)?(دار|بيت|منزل)(?![\p{L}])|domicile|maison/iu.test(t) ? 'home' : (str(prev.dtype) || str(o.delivery_type));
    drafts[ctx.psid] = { t: Date.now(), o: R };
  }
  const avail = ctx.products.filter((p) => p.available).map((p) => p.name).join('، ');
  const product = findProduct(ctx.products, pick('product'));
  if (!product) return ask(L(`واش من منتج تحب؟ عندنا: ${avail}`, `Quel produit voulez-vous ? Nous avons : ${avail}`));
  if (!product.available) return ask(L(`سمحلي، ${product.name} ما راهوش متوفر دُرك 🙏 تحب تشوف منتج آخر؟`, `Désolé, ${product.name} n'est pas disponible actuellement 🙏 Un autre produit vous intéresse ?`));
  let size = pick('size');
  if (product.sizes.length) {
    const s = product.sizes.find((x) => normAr(x) === normAr(size));
    if (!s) return ask(L(`واش من مقاس تحب في ${product.name}؟ المتوفر: ${product.sizes.join('، ')}`, `Quelle taille pour ${product.name} ? Disponible : ${product.sizes.join(', ')}`));
    size = s;
  } else size = '';
  let color = pick('color');
  if (product.colors.length) {
    const c = product.colors.find((x) => normAr(x) === normAr(color));
    if (!c) return ask(L(`واش من لون تحب؟ المتوفر: ${product.colors.join('، ')}`, `Quelle couleur ? Disponible : ${product.colors.join(', ')}`));
    color = c;
  } else color = '';
  // مقاس/لون نفد: نقولها ونقترحو المتوفر
  if (isOut(product, size, color)) {
    const okColors = product.colors.filter((c) => !isOut(product, size, c));
    const okSizes = product.sizes.filter((z) => !isOut(product, z, color));
    const what = [size && L(`مقاس ${size}`, `taille ${size}`), color].filter(Boolean).join(' ');
    let alt = '';
    if (color && okColors.length) alt = L(`في مقاس ${size} كاين: ${okColors.join('، ')}`, `En ${size} il reste : ${okColors.join(', ')}`);
    else if (size && okSizes.length) alt = L(`بالـ${color || 'لون هذا'} كاين المقاسات: ${okSizes.join('، ')}`, `En ${color || 'cette couleur'} il reste : ${okSizes.join(', ')}`);
    return ask(L(`سمحلي، ${product.name} ${what} نفد 🙏 ${alt ? alt + '. واش تختار؟' : 'تحب تشوف حاجة أخرى؟'}`, `Désolé, ${product.name} ${what} est épuisé 🙏 ${alt ? alt + '. Que choisissez-vous ?' : 'Autre chose vous intéresse ?'}`));
  }
  let qty = parseInt(String(o.qty ?? prev.qty ?? 1).replace(/\D/g, ''), 10) || 1;
  if (qty < 1 || qty > 20) return ask(L('شحال من حبة تحب؟', 'Combien de pièces voulez-vous ?'));
  const wq = pick('wilaya') || known.wilaya || '';
  const wNum = /^\d{1,2}$/.test(String(wq).trim()) ? Number(wq) : wilayaCode(wq);
  const w = wNum ? ctx.delivery.find((d) => Number(d.code) === wNum) : findByName(ctx.delivery, 'wilaya', wq);
  if (!w) return ask(L('لأي ولاية نبعثولك الطلبية؟', 'Dans quelle wilaya doit-on livrer ?'));
  // نوع التوصيل: الزبون يقرر؛ إذا ما ذكرهش في هذه الرسالة نخليو اللي اختارو من قبل (المساعد ساعات يبدلو وحدو)
  const dts = /مكتب|bureau|stop ?desk/i.test(userT) ? 'office' : /(^|[^\p{L}])(لل|ل|ال|في\s?ال)?(دار|بيت|منزل)(?![\p{L}])|domicile|maison/iu.test(userT) ? 'home' : (str(prev.dtype) || str(o.delivery_type));
  const dt = /office|مكتب|bureau|stop/i.test(dts) ? 'office' : /home|دار|domicile|منزل|بيت|maison/i.test(dts) ? 'home' : '';
  if (!dt) return ask(L(`التوصيل لـ${w.wilaya}: للمكتب ${fmtDA(w.office)} دج، وللدار ${fmtDA(w.home)} دج. واش تحب؟`, `Livraison ${w.wilaya} : au bureau ${fmtDA(w.office)} DA, à domicile ${fmtDA(w.home)} DA. Vous préférez ?`));
  const dprice = dt === 'office' ? w.office : w.home;
  if (!dprice) return ask(L(`سمحلي، التوصيل ${DT(dt)} ما كانش لـ${w.wilaya}. نبعثوهالك ${DT(dt === 'office' ? 'home' : 'office')}؟`, `Désolé, pas de livraison ${DT(dt)} pour ${w.wilaya}. On livre ${DT(dt === 'office' ? 'home' : 'office')} ?`));
  const name = str(o.name) || prev.name || known.name || '';
  if (name.length < 3) return ask(L('عطيني الاسم واللقب من فضلك 🙏', 'Votre nom et prénom svp 🙏'));
  const phone = normPhone(str(o.phone) || prev.phone || known.phone || '');
  if (!validPhone(phone)) return ask(L('عطيني رقم الهاتف من فضلك (مثلاً 0555123456) باش يعيطلك الموزّع.', 'Votre numéro de téléphone svp (ex. 0555123456) pour que le livreur vous appelle.'));
  const cm = str(ctx.user_text).match(/(?:بلدية|commune(?:\s+de)?)\s+([^\s،,.؟?!]+(?:\s+[^\s،,.؟?!\d]+)?)/i);
  const commune = str(o.commune) || (cm ? cm[1] : '') || prev.commune || known.commune || '';
  if (!commune) return ask(L('في أي بلدية؟', 'Dans quelle commune ?'));
  const address = str(o.address) || prev.address || '';
  if (dt === 'home' && address.length < 4) return ask(L('عطيني العنوان باش يوصلك الموزّع للدار (الحي، الشارع…)', 'Votre adresse pour la livraison à domicile (quartier, rue…) svp'));

  const sub = product.price * qty; const total = sub + dprice;
  const id = prev.id || ('D' + Date.now().toString(36).toUpperCase().slice(-6));
  delete drafts[ctx.psid];
  out.write = 'order';
  out.row = {
    [COL.id]: id, [COL.created]: stamp, [COL.name]: name, [COL.phone]: phone, [COL.wilaya]: w.wilaya, [COL.commune]: commune,
    [COL.address]: dt === 'home' ? address : '', [COL.dtype]: dt === 'office' ? 'مكتب' : 'دار', [COL.product]: (product.code ? product.code + ' · ' : '') + product.name,
    [COL.size]: size, [COL.color]: color, [COL.qty]: qty, [COL.price]: product.price, [COL.delivery]: dprice, [COL.total]: total,
    [COL.status]: ST.pending, [COL.channel]: CHANNEL, [COL.chat]: ctx.psid, [COL.notes]: FR ? 'زبون بالفرنسية' : '',
  };
  const item = [product.name, size && L(`مقاس ${size}`, `taille ${size}`), color].filter(Boolean).join(' · ');
  const vImg = productImage(product, color); if (/^https?:\/\//.test(vImg)) out.image_url = vImg;
  const addr = `${commune}${dt === 'home' ? '، ' + address : ''}`;
  out.reply = FR
    ? `📋 Votre commande :\n${item}${qty > 1 ? ` × ${qty}` : ''}\n${fmtDA(sub)} + ${fmtDA(dprice)} livraison (${DT(dt)}, ${w.wilaya}) = ${fmtDA(total)} DA\n👤 ${name} · ${phone}\n📍 ${addr}\n💵 Paiement à la livraison\nOn confirme la commande ?`
    : `📋 طلبيتك:\n${item}${qty > 1 ? ` × ${qty}` : ''}\n${fmtDA(sub)} + ${fmtDA(dprice)} توصيل (${DT(dt)}، ${w.wilaya}) = ${fmtDA(total)} دج\n👤 ${name} · ${phone}\n📍 ${addr}\n💵 ${ctx.store.payment || 'الدفع عند الاستلام'}\nنأكدو الطلبية؟`;
  return [{ json: out }];
}

if (action === 'confirm_order') {
  const p = ctx.pending;
  if (!p) {
    const done = [...ctx.my_orders].reverse().find((x) => x.status === ST.confirmed);
    if (done) return ask(L(`طلبيتك ${done.id} راهي مؤكدة ✅ توصلك في ${DTIME} إن شاء الله. حاجة أخرى نقدر نعاونك فيها؟`, `Votre commande ${done.id} est déjà confirmée ✅ Livraison sous ${DTIME}. Autre chose ?`));
    return ask(L('ما عندكش طلبية تستنى التأكيد. واش حاب تطلب؟', 'Vous n\'avez pas de commande en attente. Que souhaitez-vous commander ?'));
  }
  out.action = 'confirm_order';
  out.write = 'order';
  out.row = { [COL.id]: p.id, [COL.status]: ST.confirmed };
  out.reply = L(`✅ تم تأكيد الطلبية رقم ${p.id}\nتوصلك في ${DTIME}. يعطيك الصحة 🙏`, `✅ Commande ${p.id} confirmée\nLivraison sous ${DTIME}. Merci 🙏`);
  const item = [p.product, p.size && `مقاس ${p.size}`, p.color].filter(Boolean).join(' · ');
  out.notify = `🛒 طلبية جديدة مؤكدة ${p.id}\n${item}${Number(p.qty) > 1 ? ` × ${p.qty}` : ''}\n💰 ${p.total} دج\n👤 ${p.name} · ${p.phone}\n📍 ${p.wilaya}، ${p.commune}${p.address ? '، ' + p.address : ''} (${p.dtype})${FR ? '\n🇫🇷 الزبون يهدر بالفرنسية' : ''}`;
  return [{ json: out }];
}

if (action === 'cancel_order') {
  const p = ctx.pending || [...ctx.my_orders].reverse().find((x) => x.status === ST.confirmed);
  if (!p && saved.product) { delete drafts[ctx.psid]; return ask(L('تم، بطّلنا الطلبية 👍 إذا حبيت حاجة أخرى راني هنا.', 'C\'est annulé 👍 Je reste à votre disposition.')); }
  if (!p) return ask(L('ما لقيتش طلبية باش نلغيها.', 'Je ne trouve aucune commande à annuler.'));
  delete drafts[ctx.psid];
  out.action = 'cancel_order';
  out.write = 'order';
  out.row = { [COL.id]: p.id, [COL.status]: ST.cancelled, [COL.notes]: `ألغاها الزبون ${stamp}` };
  if (p.status === ST.confirmed) out.notify = `❌ الزبون ألغى الطلبية المؤكدة ${p.id} (${p.product}، ${p.name} · ${p.phone})`;
  out.reply = L(`تم إلغاء الطلبية ${p.id}. إذا حبيت حاجة أخرى راني هنا 🙏`, `Commande ${p.id} annulée. Je reste à votre disposition 🙏`);
  return [{ json: out }];
}

if (action === 'handoff') {
  out.write = 'handoff';
  out.row = {
    'التاريخ': stamp, 'القناة': CHANNEL, 'معرف_المحادثة': ctx.psid, 'الاسم': known.name || '', 'الهاتف': known.phone || '',
    'السبب': str(ai.reason).slice(0, 200) || 'طلب التواصل', 'رسالة_الزبون': ctx.user_text.slice(0, 500), 'الحالة': 'جديد',
  };
  if (!out.reply) out.reply = L('وصّلت طلبك للمسؤول، يتواصل معاك في أقرب وقت إن شاء الله 🙏', 'J\'ai transmis votre demande au responsable, il vous contactera rapidement 🙏');
  out.notify = `🙋 زبون يحب يهدر معاك\nالسبب: ${out.row['السبب']}\nرسالتو: ${ctx.user_text.slice(0, 300)}${known.phone ? `\n📞 ${known.name || ''} ${known.phone}` : ''}`;
  return [{ json: out }];
}

if (!out.reply) out.reply = BUSY;
return [{ json: out }];
