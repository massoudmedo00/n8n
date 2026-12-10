// نبعثو نص الرد لتنفيذ آخر يحوّلو لصوت ويبعثو (بلا ما نستناوه)
// started_ms (ساعة القاعدة) + أرقام الرسائل اللي بعثناها توا: باش الصوت ما يتبعثش إذا المحادثة فاتت
const p = $('9. تجهيز الإرسال').first().json;
const sent = [];
for (const n of ['10. إرسال الرد', '10ب. الرسالة 2', '10ج. الرسالة 3', '11. إرسال صورة المنتج']) {
  try { if ($(n).isExecuted) for (const it of $(n).all()) if (it.json && it.json.message_id) sent.push(String(it.json.message_id)); } catch (e) { /* ما تبعثتش */ }
}
let started = 0;
try { started = Number($('3. نوع المحتوى').first().json.started_ms) || 0; } catch (e) { started = 0; }
return [{ json: { tts_job: true, psid: p.psid, tts_text: p.tts_text, started_ms: started, sent_mids: sent.join(',') } }];
