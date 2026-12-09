// 9. تجهيز الإرسال: إذا الكتابة في الجدول فشلت ما نكذبوش على الزبون
const v = $('7. التحقق من الرد').first().json;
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
const voice = msg.kind === 'audio' && spoken.length > 0;
// نحفظو آخر رسالة بعثناها: تفريغ الفوكال الجاي يستعملها باش يفهم على واش راهو الزبون يجاوب
let SD = {}; try { SD = $getWorkflowStaticData('global'); } catch (e) { SD = {}; }
const LQ = SD.lastq || (SD.lastq = {});
for (const k of Object.keys(LQ)) if (Date.now() - (LQ[k].t || 0) > 864e5) delete LQ[k];
if (v.psid && text) LQ[v.psid] = { t: Date.now(), q: String(text).slice(-300) };
const tts_text = (FR ? 'Say in natural, warm French: ' : 'Say in a natural, warm Algerian Arabic (Darja) accent: ') + spoken;
return [{ json: {
  voice, tts_text,
  psid: v.psid, final_text: text,
  image_url: failed ? '' : (v.image_url || ''),
  notify_text: !failed && v.notify && chatId ? `${store.store_name ? '🏪 ' + store.store_name + '\n' : ''}${v.notify}` : '',
  chat_id: chatId,
} }];
