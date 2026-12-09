// 🎓 نجهزو محادثات الصفحة القديمة: نفرقو بين كلام الزبون وكلام صاحب المتجر، ونحيو ردود البوت الأوتوماتيكية
const res = $input.first().json || {};
const convs = (res.data || []).filter((c) => c.messages && Array.isArray(c.messages.data) && c.messages.data.length);
// الصفحة هي اللي كاينة في كل المحادثات
const cnt = {};
convs.forEach((c) => ((c.participants && c.participants.data) || []).forEach((p) => { cnt[p.id] = (cnt[p.id] || 0) + 1; }));
const pageId = Object.keys(cnt).sort((a, b) => cnt[b] - cnt[a])[0] || '';
// ردود البوت (ماشي صاحب المتجر): ما نتعلموش منها
const BOT = /📋|👇|✅|🛒|صرا مشكل تقني|هاو تصويرتو|واش من مقاس تلبس|باش نكملو الطلبية|نأكدو الطلبية|عندي ضغط صغير|كاين: \d|للمكتب [\d,]+ دج، وللدار/u;
// محادثات فيها البوت الذكي (تجارب ولا ردود AI): نحيوها كاملة، باش ما نخلطوش الطريقة تاع البوت مع صاحب المتجر
const AI = /\d,\d{3} دج|\(مثلاً 0\d|مستشار الأناقة|نوصّل الطلب تاعك للمسؤول|تم إلغاء الطلبية [A-Z0-9]{5,}|\bS\d{2}\b|مرحبا بيك في [A-Za-z]/u;
// رسائل فيسبوك الأوتوماتيكية (الترحيب، الأسئلة الجاهزة): نحيوها سطر بسطر
const AUTO = /رد تلقائي|replied to a post|تم الرد على رسالتك الترحيبية|نشكرك على تواصلك|شكرًا على اهتمامك|سنوافيك بالمزيد|هل يمكنني الدردشة مع شخص|هل يمكنك إخباري بالمزيد/iu;
const out = []; let owner = 0; let skipped = 0; let aiConvs = 0;
for (const c of convs) {
  if (c.messages.data.some((m) => m.from && m.from.id === pageId && AI.test(String(m.message || '')))) { aiConvs++; continue; }
  const lines = [];
  for (const m of c.messages.data.slice().reverse()) {
    const t = String(m.message || '').replace(/\s+/g, ' ').trim();
    if (!t) continue;
    const mine = !!(m.from && m.from.id === pageId);
    if ((mine && BOT.test(t)) || AUTO.test(t)) { skipped++; continue; }
    lines.push((mine ? 'صاحب المتجر: ' : 'زبون: ') + t.slice(0, 300));
  }
  const o = lines.filter((l) => l.startsWith('صاحب')).length;
  if (o && lines.some((l) => l.startsWith('زبون'))) { out.push(lines.slice(-30).join('\n')); owner += o; }
}
const text = out.map((x, i) => `### محادثة ${i + 1}\n${x}`).join('\n\n').slice(0, 60000);
return [{ json: { convs: out.length, owner_msgs: owner, bot_skipped: skipped, ai_convs: aiConvs, enough: out.length >= 3 && owner >= 8, text } }];
