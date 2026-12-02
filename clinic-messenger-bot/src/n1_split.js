// 1. فرز الرسائل: فيسبوك قد يرسل عدة رسائل في طلب واحد، نفصلها ونتجاهل ما ليس رسالة من مريض
const out = [];
const seen = new Set();
// يقبل جسم الطلب من عقدة Webhook (body.entry) أو عناصر entry مباشرة
const entries = [];
for (const item of $input.all()) {
  const j = item.json || {};
  if (j.body && Array.isArray(j.body.entry)) entries.push(...j.body.entry);
  else if (Array.isArray(j.messaging)) entries.push(j);
}
for (const entry of entries) {
  for (const ev of entry.messaging || []) {
    const psid = String(ev.sender?.id || '');
    if (!psid || psid === String(entry.id)) continue; // رسائل الصفحة نفسها
    let text = ''; let attType = ''; let attUrl = '';
    if (ev.message) {
      if (ev.message.is_echo) continue; // نسخة من رد البوت نفسه: نتجاهلها حتى لا يرد على نفسه
      if (ev.message.mid && seen.has(ev.message.mid)) continue;
      seen.add(ev.message.mid);
      text = ev.message.text || '';
      const a = (ev.message.attachments || [])[0];
      if (a) {
        attType = a.payload?.sticker_id ? 'sticker' : String(a.type || '');
        attUrl = String(a.payload?.url || '');
      }
    } else if (ev.postback) {
      text = ev.postback.title || ev.postback.payload || '';
    } else {
      continue; // delivery / read / reaction ...
    }
    out.push({
      json: {
        psid,
        page_id: String(entry.id || ''),
        mid: String(ev.message?.mid || ''),
        text: String(text).trim().slice(0, 1000),
        att_type: attType,
        att_url: attUrl,
      },
    });
  }
}
return out;
