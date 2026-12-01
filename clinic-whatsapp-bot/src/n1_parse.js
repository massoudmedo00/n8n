// 1. قراءة رسالة واتساب: نتجاهل كل ما ليس رسالة من مريض (تحديثات الحالة...)
const ev = $input.first().json;
const msg = (ev.messages || [])[0];
if (!msg || !msg.from) return [];

const contact = (ev.contacts || [])[0] || {};
let text = '';
if (msg.type === 'text') text = msg.text?.body || '';
else if (msg.type === 'button') text = msg.button?.text || '';
else if (msg.type === 'interactive') {
  text = msg.interactive?.button_reply?.title || msg.interactive?.list_reply?.title || '';
}
text = String(text).trim().slice(0, 1000);

return [{
  json: {
    sheet_id: String(ev.sheet_id || '').trim(),
    timezone: String(ev.timezone || 'Africa/Algiers').trim(),
    phone_number_id: ev.metadata?.phone_number_id || '',
    phone: String(msg.from),
    wa_name: String(contact.profile?.name || '').slice(0, 60),
    msg_id: String(msg.id || ''),
    msg_type: msg.type,
    text,
    unsupported: text === '',
  },
}];
