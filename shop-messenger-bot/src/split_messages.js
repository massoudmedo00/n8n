// 1. فرز الرسائل: فيسبوك قد يبعث عدة رسائل في طلب واحد، نفصلهم ونتجاهلو اللي ماشي رسالة من زبون
// - رسائل الصفحة (echo): نسجلوها برك (echo = bot ولا human). كي صاحب المتجر يجاوب بيدو، البوت يسكت مع هذاك الزبون
// - التفاعل (👍 ❤️) على رسالة: يتعامل كيما رسالة "👍" (👍 على الملخص = تأكيد)
// - الرد على رسالة (reply_to): نحفظو mid تاع الرسالة الأصلية باش البوت يعرف على واش راهو يجاوب
// رسائل فيسبوك الأوتوماتيكية (الترحيب، الرد التلقائي): ماشي صاحب المتجر
const AUTO = /رد تلقائي|replied to a post|تم الرد على رسالتك الترحيبية|نشكرك على تواصلك|شكرًا على اهتمامك|سنوافيك بالمزيد|هذا رد تلقائي|سوف نرد عليك|réponse automatique|merci de nous avoir contactés/iu;
// تطبيقات أخرى مربوطة بالصفحة (ماشي صاحب المتجر): حط app_id تاعهم هنا إذا لزم
const IGNORE_APPS = [];
const POS = /👍|❤|♥|😍|👌|🙏|🥰|😘|✅|💯|🔥|👏/u;
const out = [];
const seen = new Set();
const entries = [];
for (const item of $input.all()) {
  const j = item.json || {};
  if (j.body && Array.isArray(j.body.entry)) entries.push(...j.body.entry);
  else if (Array.isArray(j.messaging)) entries.push(j);
}
for (const entry of entries) {
  const pageId = String(entry.id || '');
  for (const ev of entry.messaging || []) {
    // رسالة خرجت من الصفحة: نسجلوها (بوت ولا صاحب المتجر) وما نجاوبوش عليها
    if (ev.message && ev.message.is_echo) {
      const to = String(ev.recipient?.id || ''); const mid = String(ev.message.mid || '');
      if (!to || !mid || seen.has(mid)) continue;
      seen.add(mid);
      const text = String(ev.message.text || (ev.message.attachments ? '[' + (ev.message.attachments[0]?.type || 'ملف') + ']' : '')).slice(0, 1000);
      const app = String(ev.message.app_id || '');
      const bot = ev.message.metadata === 'bot';
      if (!bot && (AUTO.test(text) || IGNORE_APPS.includes(app))) continue;
      out.push({ json: { echo: bot ? 'bot' : 'human', psid: to, page_id: pageId, mid, text, app } });
      continue;
    }
    const psid = String(ev.sender?.id || '');
    if (!psid || psid === pageId) continue; // رسائل الصفحة نفسها
    let text = ''; let attType = ''; let attUrl = ''; let replyTo = ''; let reaction = ''; let mid = '';
    if (ev.message) {
      mid = String(ev.message.mid || '');
      if (mid && seen.has(mid)) continue;
      seen.add(mid);
      text = ev.message.text || '';
      replyTo = String(ev.message.reply_to?.mid || '');
      const a = (ev.message.attachments || [])[0];
      if (a) {
        attType = a.payload?.sticker_id ? 'sticker' : String(a.type || '');
        attUrl = String(a.payload?.url || '');
      }
    } else if (ev.postback) {
      text = ev.postback.title || ev.postback.payload || '';
    } else if (ev.reaction && ev.reaction.action !== 'unreact') {
      const e = String(ev.reaction.emoji || (ev.reaction.reaction === 'like' ? '👍' : ev.reaction.reaction === 'love' ? '❤️' : ''));
      if (!POS.test(e)) continue; // 😮 😢 😡: ما نجاوبوش
      reaction = e; text = e; replyTo = String(ev.reaction.mid || '');
      mid = 'react_' + replyTo + '_' + String(ev.timestamp || '');
      if (seen.has(mid)) continue;
      seen.add(mid);
    } else {
      continue; // delivery / read
    }
    out.push({ json: {
      psid,
      page_id: pageId,
      mid,
      text: String(text).trim().slice(0, 1000),
      att_type: attType,
      att_url: attUrl,
      reply_to: replyTo,
      reaction,
    } });
  }
}
return out;
