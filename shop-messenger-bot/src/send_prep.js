// 9. تجهيز الإرسال: إذا الكتابة في الجدول فشلت ما نكذبوش على الزبون
const v = $('7. التحقق من الرد').first().json;
const inp = $input.first().json;
let text = v.reply;
if (v.write !== 'none' && inp && inp.error) {
  text = v.action === 'confirm_order' || v.action === 'draft_order'
    ? 'سمحلي 🙏 صرا مشكل تقني وما قدرتش نسجّل الطلبية. المسؤول يتواصل معاك باش يكملها.'
    : 'سمحلي 🙏 صرا مشكل تقني. المسؤول يتواصل معاك في أقرب وقت.';
}
return [{ json: { psid: v.psid, final_text: text } }];
