// 7. التحقق من رد المساعد: الأسعار والمجموع يحسبهم الكود، ماشي الذكاء الاصطناعي
const ctx = $('5. تجهيز السياق').first().json;
const inp = $input.first().json;
const BUSY = 'سمحلي 🙏 عندي ضغط صغير دُرك. عاود ابعثلي رسالتك بعد دقيقة وراني معاك.';

let ai = null; let raw = '';
if (!inp.error) {
  raw = typeof inp.output === 'string' ? inp.output : JSON.stringify(inp.output ?? inp.text ?? '');
  const cleaned = raw.replace(/```(?:json)?/gi, '').trim();
  try { const m = cleaned.match(/\{[\s\S]*\}/); ai = JSON.parse(m ? m[0] : cleaned); } catch (e) {
    const r = /"reply"\s*:\s*"((?:[^"\\]|\\.)*)"/.exec(cleaned);
    if (r) { try { ai = { reply: JSON.parse('"' + r[1] + '"'), action: 'none' }; } catch (e2) { ai = { reply: r[1], action: 'none' }; } }
  }
}
if (!ai && !inp.error && raw.trim() && !/^\s*[{[]/.test(raw)) ai = { reply: raw.trim(), action: 'none' };
if (!ai || typeof ai !== 'object') return [{ json: { psid: ctx.psid, action: 'none', write: 'none', reply: BUSY } }];

const ACTIONS = ['none', 'draft_order', 'confirm_order', 'cancel_order', 'handoff'];
let action = ACTIONS.includes(ai.action) ? ai.action : 'none';
let reply = str(ai.reply).slice(0, 1900);
const stamp = `${ctx.now.date} ${ctx.now.time}`;
const out = { psid: ctx.psid, action, write: 'none', reply, image_url: '', notify: '' };

// صورة المنتج: إذا المساعد طلب نبعثو صورة منتج موجود في الجدول
const shown = str(ai.show_product) ? findByName(ctx.products, 'name', ai.show_product) : null;
if (shown && /^https?:\/\//.test(shown.image)) out.image_url = shown.image;

// معلومات الطلبية: اللي قالها الزبون دُرك، وإلا اللي في الطلبية المعلقة، وإلا اللي نعرفوها من قبل
const o = ai.order && typeof ai.order === 'object' ? ai.order : {};
const prev = ctx.pending || {};
const known = ctx.last || {};
const pick = (k, pk) => str(o[k]) || str(prev[pk || k]) || '';

function ask(text) { out.action = 'none'; out.write = 'none'; out.reply = text; out.notify = ''; return [{ json: out }]; }

if (action === 'draft_order') {
  const product = findByName(ctx.products, 'name', pick('product'));
  if (!product) return ask(`واش من منتج تحب؟ عندنا: ${ctx.products.filter((p) => p.available).map((p) => p.name).join('، ')}`);
  if (!product.available) return ask(`سمحلي، ${product.name} ما راهوش متوفر دُرك 🙏 تحب تشوف منتج آخر؟`);
  let size = pick('size');
  if (product.sizes.length) {
    const s = product.sizes.find((x) => normAr(x) === normAr(size));
    if (!s) return ask(`واش من مقاس تحب في ${product.name}؟ المتوفر: ${product.sizes.join('، ')}`);
    size = s;
  } else size = '';
  let color = pick('color');
  if (product.colors.length) {
    const c = product.colors.find((x) => normAr(x) === normAr(color));
    if (!c) return ask(`واش من لون تحب؟ المتوفر: ${product.colors.join('، ')}`);
    color = c;
  } else color = '';
  let qty = parseInt(String(o.qty ?? prev.qty ?? 1).replace(/\D/g, ''), 10) || 1;
  if (qty < 1 || qty > 20) return ask('شحال من حبة تحب؟');
  const wq = pick('wilaya') || known.wilaya || '';
  const wNum = /^\d{1,2}$/.test(String(wq).trim()) ? Number(wq) : 0;
  const w = wNum ? ctx.delivery.find((d) => Number(d.code) === wNum) : findByName(ctx.delivery, 'wilaya', wq);
  if (!w) return ask('لأي ولاية نبعثولك الطلبية؟');
  const dt = /office|مكتب|bureau|stop/i.test(pick('delivery_type', 'dtype')) ? 'office' : /home|دار|domicile|منزل|بيت/i.test(pick('delivery_type', 'dtype')) ? 'home' : '';
  if (!dt) return ask(`التوصيل لـ${w.wilaya}: للمكتب ${fmtDA(w.office)} دج، وللدار ${fmtDA(w.home)} دج. واش تحب؟`);
  const dprice = dt === 'office' ? w.office : w.home;
  if (!dprice) return ask(`سمحلي، التوصيل ${dt === 'office' ? 'للمكتب' : 'للدار'} ما كانش لـ${w.wilaya}. نبعثوهالك ${dt === 'office' ? 'للدار' : 'للمكتب'}؟`);
  const name = str(o.name) || prev.name || known.name || '';
  if (name.length < 3) return ask('عطيني الاسم واللقب من فضلك 🙏');
  const phone = normPhone(str(o.phone) || prev.phone || known.phone || '');
  if (!validPhone(phone)) return ask('عطيني رقم الهاتف من فضلك (مثلاً 0555123456) باش يعيطلك الموزّع.');
  const commune = str(o.commune) || prev.commune || known.commune || '';
  if (!commune) return ask('في أي بلدية؟');
  const address = str(o.address) || prev.address || '';
  if (dt === 'home' && address.length < 4) return ask('عطيني العنوان باش يوصلك الموزّع للدار (الحي، الشارع…)');

  const sub = product.price * qty; const total = sub + dprice;
  const id = prev.id || ('D' + Date.now().toString(36).toUpperCase().slice(-6));
  out.write = 'order';
  out.row = {
    [COL.id]: id, [COL.created]: stamp, [COL.name]: name, [COL.phone]: phone, [COL.wilaya]: w.wilaya, [COL.commune]: commune,
    [COL.address]: dt === 'home' ? address : '', [COL.dtype]: dt === 'office' ? 'مكتب' : 'دار', [COL.product]: product.name,
    [COL.size]: size, [COL.color]: color, [COL.qty]: qty, [COL.price]: product.price, [COL.delivery]: dprice, [COL.total]: total,
    [COL.status]: ST.pending, [COL.channel]: CHANNEL, [COL.chat]: ctx.psid, [COL.notes]: '',
  };
  const item = [product.name, size && `مقاس ${size}`, color].filter(Boolean).join(' · ');
  out.reply = `📋 طلبيتك:\n${item}${qty > 1 ? ` × ${qty}` : ''}\n${fmtDA(sub)} + ${fmtDA(dprice)} توصيل (${dt === 'office' ? 'للمكتب' : 'للدار'}، ${w.wilaya}) = ${fmtDA(total)} دج\n👤 ${name} · ${phone}\n📍 ${commune}${dt === 'home' ? '، ' + address : ''}\n💵 ${ctx.store.payment || 'الدفع عند الاستلام'}\nنأكدو الطلبية؟`;
  return [{ json: out }];
}

if (action === 'confirm_order') {
  const p = ctx.pending;
  if (!p) {
    const done = [...ctx.my_orders].reverse().find((x) => x.status === ST.confirmed);
    if (done) return ask(`طلبيتك ${done.id} راهي مؤكدة ✅ توصلك في ${ctx.store.delivery_time || '24 حتى 72 ساعة'} إن شاء الله. حاجة أخرى نقدر نعاونك فيها؟`);
    return ask(reply || 'ما عندكش طلبية تستنى التأكيد. واش حاب تطلب؟');
  }
  out.write = 'order';
  out.row = { [COL.id]: p.id, [COL.status]: ST.confirmed };
  out.reply = `✅ تم تأكيد الطلبية رقم ${p.id}\nتوصلك في ${ctx.store.delivery_time || '24 حتى 72 ساعة'}. يعطيك الصحة 🙏`;
  const item = [p.product, p.size && `مقاس ${p.size}`, p.color].filter(Boolean).join(' · ');
  out.notify = `🛒 طلبية جديدة مؤكدة ${p.id}\n${item}${Number(p.qty) > 1 ? ` × ${p.qty}` : ''}\n💰 ${p.total} دج\n👤 ${p.name} · ${p.phone}\n📍 ${p.wilaya}، ${p.commune}${p.address ? '، ' + p.address : ''} (${p.dtype})`;
  return [{ json: out }];
}

if (action === 'cancel_order') {
  const p = ctx.pending || [...ctx.my_orders].reverse().find((x) => x.status === ST.confirmed);
  if (!p) return ask(reply || 'ما لقيتش طلبية باش نلغيها.');
  out.write = 'order';
  out.row = { [COL.id]: p.id, [COL.status]: ST.cancelled, [COL.notes]: `ألغاها الزبون ${stamp}` };
  if (p.status === ST.confirmed) out.notify = `❌ الزبون ألغى الطلبية المؤكدة ${p.id} (${p.product}، ${p.name} · ${p.phone})`;
  out.reply = `تم إلغاء الطلبية ${p.id}. إذا حبيت حاجة أخرى راني هنا 🙏`;
  return [{ json: out }];
}

if (action === 'handoff') {
  out.write = 'handoff';
  out.row = {
    'التاريخ': stamp, 'القناة': CHANNEL, 'معرف_المحادثة': ctx.psid, 'الاسم': known.name || '', 'الهاتف': known.phone || '',
    'السبب': str(ai.reason).slice(0, 200) || 'طلب التواصل', 'رسالة_الزبون': ctx.user_text.slice(0, 500), 'الحالة': 'جديد',
  };
  if (!out.reply) out.reply = 'وصّلت طلبك للمسؤول، يتواصل معاك في أقرب وقت إن شاء الله 🙏';
  out.notify = `🙋 زبون يحب يهدر معاك\nالسبب: ${out.row['السبب']}\nرسالتو: ${ctx.user_text.slice(0, 300)}${known.phone ? `\n📞 ${known.name || ''} ${known.phone}` : ''}`;
  return [{ json: out }];
}

if (!out.reply) out.reply = BUSY;
return [{ json: out }];
