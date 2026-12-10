// 9. تجهيز الإرسال: إذا الكتابة في الجدول فشلت ما نكذبوش على الزبون
const v = $('🛡️ حارس الردود').first().json;
const inp = $input.first().json;
let text = v.reply;
if (v.write !== 'none' && inp && inp.error) {
  text = v.action === 'confirm_order' || v.action === 'draft_order'
    ? 'سمحلي 🙏 صرا مشكل تقني وما قدرتش نسجّل الطلبية. المسؤول يتواصل معاك باش يكملها.'
    : 'سمحلي 🙏 صرا مشكل تقني. المسؤول يتواصل معاك في أقرب وقت.';
}
const cfg = $('⚙️ الإعدادات').first().json;
const store = $('5. تجهيز السياق').first().json.store || {};
const chatId = String(store.telegram_chat_id || cfg.telegram_chat_id || '').trim();
const failed = text !== v.reply;
// رد صوتي: كي الزبون يبعث فويس نزيدو الرد بالصوت (بعد الكتابة)
const msg = $('4. نص الرسالة').first().json;
const FR = msg.lang === 'fr';
const spoken = String(text || '')
  .replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}\u{200D}]/gu, '')
  .replace(/[•*_#📋👤📍💵✅]/g, '')
  .replace(/(\d),(\d{3})/g, '$1$2')
  .replace(/\bDA\b/g, 'dinars').replace(/دج/g, 'دينار')
  .replace(/\n+/g, '. ').replace(/:\s*\./g, ':').replace(/\s+/g, ' ').trim().slice(0, 600);
// الملخص 📋 والتأكيد ✅ (طوال، فيهم أرقام) يبقاو بالكتابة برك؛ وصاحب المتجر يقدر يطفي الصوت: الرد_بالصوت = لا
const voiceOff = /^(لا|no|non|0|false|off)$/i.test(String(store['الرد_بالصوت'] || store['رد_بالصوت'] || '').trim());
const voice = msg.kind === 'audio' && spoken.length > 0 && spoken.length <= 400 && !/📋|✅|🛒/u.test(String(text || '')) && !voiceOff;
// نحفظو آخر رسالة بعثناها: تفريغ الفوكال الجاي يستعملها باش يفهم على واش راهو الزبون يجاوب
let SD = {}; try { SD = $getWorkflowStaticData('global'); } catch (e) { SD = {}; }
const LQ = SD.lastq || (SD.lastq = {});
for (const k of Object.keys(LQ)) if (Date.now() - (LQ[k].t || 0) > 864e5) delete LQ[k];
if (v.psid && text) LQ[v.psid] = { t: Date.now(), q: String(text).slice(-300) };
const tts_text = (FR ? 'Say in natural, warm French: ' : 'Say in a natural, warm Algerian Arabic (Darja) accent: ') + spoken;
// رسالة ورا رسالة (كيما الإنسان): السلام وحدو، ومن بعد الباقي. الملخص 📋 والتأكيد ✅ يبقاو رسالة وحدة
function splitReply(t) {
  t = String(t || '').trim();
  if (t.length < 50 || /📋|✅|🛒/u.test(t)) return [t];
  let parts = t.split(/\n+/).map((x) => x.trim()).filter(Boolean);
  if (parts.length === 1) {
    const G = '(?:و?عليكم السلام|السلام عليكم|مرحبا|أهلا|اهلا|صحيت|يعطيك الصحة|Bonjour|Bonsoir|Salut)';
    const g = t.match(new RegExp(`^(${G}[^.!؟?،,\\n]{0,20}(?:[،,]\\s*${G}[^.!؟?،,\\n]{0,20})*)[،,.!]+\\s*([\\s\\S]+)$`, 'u'));
    if (g && g[2].length > 15) parts = [g[1].trim(), g[2].trim()];
  }
  const lastP = parts[parts.length - 1];
  if (lastP.length > 110) {
    const q = lastP.match(/^([\s\S]*[.!؟?])\s+([^.!؟?]+[؟?])\s*$/u);
    if (q && q[1].length > 30) parts = [...parts.slice(0, -1), q[1].trim(), q[2].trim()];
  }
  const out = [];
  for (const x of parts) { if (out.length && (x.length < 12 || out.length >= 3)) out[out.length - 1] += '\n' + x; else out.push(x); }
  // الصورة تجي ورا "هاو تصويرتو 👇": هذيك الرسالة تكون اللخرة
  if (v.image_url) { const i = out.findIndex((x) => /👇/u.test(x)); if (i >= 0 && i < out.length - 1) return [...out.slice(0, i), out.slice(i).join(' ')]; }
  return out;
}
const parts = failed ? [text] : splitReply(text);
// وقت الكتابة على قد طول الرسالة (الإنسان ما يكتبش 40 كلمة في ثانية)، بصح ما نخليوش الزبون يستنى بزاف
const pause = (x) => Math.min(5, Math.round((1.2 + String(x || '').length / 22) * 10) / 10);
// الرسالة الأولى: "راهو يكتب" بدا من كي شفنا الرسالة → نستناو غير الباقي من وقت الكتابة
const elapsed = (Date.now() - (Number(cfg.started_ms) || Date.now())) / 1000;
const wait1 = Math.max(0.3, Math.round((Math.min(7, 1.5 + String(parts[0] || '').length / 15) - elapsed) * 10) / 10);
return [{ json: {
  voice, tts_text,
  psid: v.psid, final_text: parts[0], full_text: text, wait1,
  part2: parts[1] || '', part3: parts[2] || '', wait2: pause(parts[1]), wait3: pause(parts[2]),
  image_url: failed ? '' : (v.image_url || ''),
  notify_text: !failed && v.notify && chatId ? `${store.store_name ? '🏪 ' + store.store_name + '\n' : ''}${v.notify}` : '',
  chat_id: chatId,
} }];
