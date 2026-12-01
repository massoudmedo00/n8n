// 9. حفظ المحادثة (آخر 12 رسالة) حتى يتذكر المساعد ما قيل
const msg = $('1. قراءة الرسالة').first().json;
const ctx = $('3. تجهيز السياق').first().json;
const conflict = $('7. فحص التعارض');
const reply = conflict.isExecuted ? conflict.first().json.final_reply : $('5. التحقق من الرد').first().json.reply;

const history = (ctx.history || []).concat([
  { r: 'p', t: String(msg.text).slice(0, 600) },
  { r: 'a', t: String(reply).slice(0, 600) },
]).slice(-HISTORY_SIZE);

return [{
  json: {
    conv_row: ctx.conv_row,
    row_values: [msg.phone, cleanText(msg.wa_name, 60), JSON.stringify(history), msg.msg_id, `${ctx.now.date} ${ctx.now.time}`],
  },
}];
