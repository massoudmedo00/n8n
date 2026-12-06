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
return [{ json: {
  psid: v.psid, final_text: text,
  image_url: failed ? '' : (v.image_url || ''),
  notify_text: !failed && v.notify && chatId ? `${store.store_name ? '🏪 ' + store.store_name + '\n' : ''}${v.notify}` : '',
  chat_id: chatId,
} }];
