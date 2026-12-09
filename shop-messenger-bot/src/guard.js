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
    sent = sent.replace(PRICE, (m, num, cur) => {
      const n = Number(String(num).replace(/[,.\s]/g, ''));
      // المنتج مذكور في الجملة: السعر لازم يكون تاعو (ولا القديم، ولا مع التوصيل)
      const named = prods.filter((p) => (p.code && new RegExp(`(^|[^A-Z0-9])${p.code}([^0-9]|$)`, 'i').test(sent)) || normAr(sent).includes(normAr(p.name)));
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
// الملخص 📋 والتأكيد ✅ يحسبهم الكود من الجدول: ما نمسوهمش
if (reply && !/📋|✅/u.test(reply)) reply = guardReply(reply);
return [{ json: { ...v7, reply, ...(GUARD.length ? { guard: GUARD } : {}) } }];
