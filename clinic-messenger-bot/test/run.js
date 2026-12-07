// اختبار شامل لبوت مسنجر: يشغّل workflow.json الحقيقي مع خدمات وهمية
// التشغيل: node build.js && node test/run.js
const fs = require('fs');
const path = require('path');
const { Engine, sleep } = require('./engine');
const { FakeSheets } = require('./fake_sheets');

const WF = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'workflow.json'), 'utf8'));
const TEMPLATE = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'template', 'sheet_template.json'), 'utf8'));
const SHEET_ID = 'TEST_SHEET_MSG';
WF.nodes.find((n) => n.name === '⚙️ الإعدادات').parameters.assignments.assignments[0].value = SHEET_ID;
const PAGE = '100200300';

let failures = 0;
const ok = (cond, msg) => { console.log(`  ${cond ? '✅' : '❌'} ${msg}`); if (!cond) failures++; };

function freshTabs() {
  const t = JSON.parse(JSON.stringify(TEMPLATE));
  t.Clinic.find((r) => r[1] === 'working_days')[2] = 'السبت,الأحد,الاثنين,الثلاثاء,الأربعاء,الخميس,الجمعة';
  t.Clinic.find((r) => r[1] === 'الموقع')[2] = 'https://example.com/map.png';
  return t;
}
const slotsFrom = (sys) => {
  const sec = sys.split('الأوقات المتاحة للحجز').pop().split('مواعيد هذا المريض')[0];
  const out = [];
  for (const line of sec.split('\n')) { const m = /(\d{4}-\d{2}-\d{2}): (.+)$/.exec(line); if (m) m[2].split('، ').forEach((t) => out.push({ date: m[1], time: t.trim() })); }
  return out;
};
const myIds = (sys) => [...sys.split('مواعيد هذا المريض القادمة').pop().matchAll(/\[(B[A-Z0-9]+)\]/g)].map((x) => x[1]);
const J = (o) => JSON.stringify({ reply: '', action: 'none', date: '', time: '', patient_name: '', patient_phone: '', service: '', booking_id: '', reason: '', image: '', ...o });

// أحداث فيسبوك: entry فيه messaging
const ev = {
  text: (psid, text, mid) => ({ sender: { id: psid }, recipient: { id: PAGE }, timestamp: Date.now(), message: { mid, text } }),
  att: (psid, type, url, mid, extra = {}) => ({ sender: { id: psid }, recipient: { id: PAGE }, timestamp: Date.now(), message: { mid, attachments: [{ type, payload: { url, ...extra } }] } }),
  echo: (psid, text) => ({ sender: { id: PAGE }, recipient: { id: psid }, message: { mid: 'echo', is_echo: true, text } }),
  echo2: (psid, text) => ({ sender: { id: psid }, recipient: { id: PAGE }, message: { mid: 'echo2', is_echo: true, text } }),
  delivery: (psid) => ({ sender: { id: psid }, recipient: { id: PAGE }, delivery: { mids: ['x'] } }),
};
const entries = (...messaging) => [{ json: { id: PAGE, time: Date.now(), messaging } }];

class Memory {
  constructor() { this.m = new Map(); }
  get(k) { return [...(this.m.get(k) || [])]; }
  add(k, human, ai, win) { const a = this.m.get(k) || []; a.push({ human, ai }); this.m.set(k, a.slice(-win)); }
}

function setup(sheetOpts = {}, beh = {}) {
  const sheets = new FakeSheets(freshTabs(), { sheetId: SHEET_ID, ...sheetOpts });
  const sent = []; const systems = {}; const inputs = {};
  const memory = new Memory();
  const agent = async ({ text, system, history, sessionKey }) => {
    await sleep(200 + Math.random() * 500);
    systems[sessionKey] = system; (inputs[sessionKey] ||= []).push(text);
    const b = beh[sessionKey];
    return b ? b({ text, system, history }) : J({ reply: 'مرحبا! كيف نقدر نعاونك؟' });
  };
  const gemini = async ({ resource, url }) => {
    await sleep(100);
    if (url.includes('broken')) throw new Error('400 cannot fetch media');
    if (resource === 'audio') return url.includes('book') ? 'نحب نحجز موعد غدوة الصباح' : 'السلام عليكم، شحال الكشف؟';
    if (url.includes('lab')) return 'وثيقة طبية: نتيجة تحليل دم.';
    return 'صورة لبطاقة الشفاء.';
  };
  const graph = async (req) => { await sleep(30 + Math.random() * 80); sent.push(req); };
  const tts = async ({ url, body }) => {
    if (!/generativelanguage\.googleapis\.com\/v1beta\/models\/gemini-2\.5-flash-preview-tts:generateContent$/.test(url)) throw new Error('bad tts url ' + url);
    if (body.generationConfig.responseModalities[0] !== 'AUDIO') throw new Error('bad tts body');
    const pcm = Buffer.alloc(4800, 1);
    return { candidates: [{ content: { parts: [{ inlineData: { mimeType: 'audio/L16;codec=pcm;rate=24000', data: pcm.toString('base64') } }] } }] };
  };
  const engine = new Engine(WF, { sheets, agent, gemini, graph, tts, memory, appSecret: 'TEST_APP_SECRET' });
  const msgs = (psid) => sent.filter((s) => JSON.parse(s.params.recipient).id === psid && s.params.message);
  const texts = (psid) => msgs(psid).map((s) => JSON.parse(s.params.message)).filter((m) => m.text).map((m) => m.text);
  return { sheets, sent, engine, systems, inputs, memory, msgs, texts };
}
const active = (sh) => sh.objects('Appointments').filter((a) => a['الحالة'] === 'مؤكد');
const noDouble = (sh) => { const s = new Set(); for (const a of active(sh)) { const k = a['التاريخ'] + ' ' + a['الساعة']; if (s.has(k)) return false; s.add(k); } return true; };
const psidOf = (i) => '7000' + String(i).padStart(4, '0');
const bookBeh = (i, pick) => ({ system }) => {
  const s = pick(slotsFrom(system));
  return J({ reply: `تم حجز موعدك يوم ${s.date} على الساعة ${s.time} ✅`, action: 'book', date: s.date, time: s.time, patient_name: `مريض ${i}`, patient_phone: '0661' + String(100000 + i) });
};

// =====================================================================
async function webhookSecurity() {
  console.log('\n🧪 0) الربط مع فيسبوك: التحقق (GET) والتوقيع (POST)');
  const TOKEN = 'ضع_هنا_رمز_تحقق_من_اختيارك';
  const env = setup();
  const good = await env.engine.verifyGet({ 'hub.mode': 'subscribe', 'hub.verify_token': TOKEN, 'hub.challenge': '1158201444' });
  ok(good && good.code === 200 && good.body === '1158201444', 'فيسبوك يرسل رمز التحقق الصحيح ← البوت يرجّع hub.challenge');
  const bad = await env.engine.verifyGet({ 'hub.mode': 'subscribe', 'hub.verify_token': 'خطأ', 'hub.challenge': '1' });
  ok(bad && bad.code === 403, 'رمز تحقق خاطئ ← 403');
  await env.engine.runAndWait(entries(ev.text(psidOf(1), 'سلام', 'sig1')), { badSignature: true });
  ok(env.sent.length === 0 && env.sheets.calls.read === 0, 'رسالة بتوقيع مزيف ← تُرفض ولا يُنفذ أي شيء');
  await env.engine.runAndWait(entries(ev.text(psidOf(1), 'سلام', 'sig2')));
  ok(env.texts(psidOf(1)).length === 1, 'رسالة بتوقيع صحيح ← يرد البوت');
}

async function readOutage() {
  console.log('\n🧪 0ب) Google Sheets طايح (503) وقت القراءة: رسالة اعتذار وحدة، بلا انهيار وبلا رد ثاني');
  for (const tab of ['Clinic', 'Appointments']) {
    const env = setup();
    const orig = env.sheets.nodeRead.bind(env.sheets);
    env.sheets.nodeRead = async (d, t) => { if (t === tab) throw new Error('503 The service is currently unavailable'); return orig(d, t); };
    await env.engine.runAndWait(entries(ev.text(psidOf(1), 'سلام', 'out-' + tab)));
    const T = env.texts(psidOf(1));
    ok(env.engine.errors.length === 0 && T.length === 1 && T[0].includes('مشكل تقني'), `قراءة ${tab} فشلت ← رسالة "مشكل تقني" وحدة وما يكمّلش للمساعد`);
    env.engine.errors.forEach((e) => console.log('     ', e.message));
  }
}

async function race() {
  console.log('\n🧪 1) 15 مريضاً يؤكدون الحجز في نفس اللحظة (10 على نفس الساعة) + 3 رسائل في طلب واحد من فيسبوك');
  const beh = {};
  for (let i = 1; i <= 15; i++) beh[psidOf(i)] = bookBeh(i, (sl) => (i <= 10 ? sl[0] : sl[i - 10]));
  const env = setup({}, beh);
  const t0 = Date.now();
  const webhooks = [];
  for (let i = 1; i <= 12; i++) webhooks.push(entries(ev.text(psidOf(i), 'نعم أكد', 'mid.' + i)));
  webhooks.push(entries(ev.text(psidOf(13), 'نعم', 'mid.13'), ev.text(psidOf(14), 'نعم', 'mid.14'), ev.text(psidOf(15), 'نعم', 'mid.15'))); // batched
  await Promise.all(webhooks.map((w) => env.engine.runAndWait(w)));
  ok(env.engine.errors.length === 0, `كل التنفيذات انتهت بدون انهيار (${Date.now() - t0}ms)`);
  env.engine.errors.forEach((e) => console.log('     ', e.message));
  ok(noDouble(env.sheets), 'لا يوجد موعدان مؤكدان في نفس الوقت');
  ok(active(env.sheets).length === 6, `6 مواعيد مؤكدة (1 للساعة المشتركة + 5 مختلفة) → ${active(env.sheets).length}`);
  let consistent = true; let won = 0; let lost = 0;
  for (let i = 1; i <= 15; i++) {
    const t = env.texts(psidOf(i)); const has = active(env.sheets).some((a) => a['معرف_المحادثة'] === psidOf(i));
    const booked = t.length === 1 && t[0].startsWith('تم حجز'); const conflict = t.length === 1 && t[0].includes('حجزو مريض آخر');
    won += booked; lost += conflict;
    if (!(has ? booked : conflict)) { consistent = false; console.log('     ❗', psidOf(i), t, has); }
  }
  ok(consistent, `كل مريض وصله رد واحد مطابق للجدول (${won} حجز، ${lost} اعتذار مع بدائل)`);
  ok(env.sheets.objects('Appointments').filter((a) => a['الحالة'] === 'ملغى - تعارض').length === 9, 'الحجوزات المتعارضة معلَّمة "ملغى - تعارض"');
  const a0 = active(env.sheets)[0];
  ok(a0['القناة'] === 'مسنجر' && a0['الهاتف'].startsWith('0661') && a0['رقم_الحجز'].startsWith('B'), 'الأعمدة تُملأ صحيحاً (القناة، الهاتف، رقم الحجز)');
  ok(env.sent.filter((s) => s.params.sender_action === 'typing_on').length === 15, 'مؤشر "يكتب..." أُرسل لكل مريض');
  console.log(`     📊 Google Sheets: ${env.sheets.calls.read} قراءة، ${env.sheets.calls.write} كتابة`);
}

// =====================================================================
async function mixed() {
  console.log('\n🧪 2) صوت، صور، ملصقات، وطلبات مختلفة في نفس الوقت');
  const P = psidOf;
  const beh = {};
  const env = setup({}, beh);
  const probe = setup();
  await probe.engine.runAndWait(entries(ev.text(P(99), 'سلام', 'probe')));
  const sl = slotsFrom(probe.systems[P(99)]);
  env.sheets.tabs.Appointments.push(['BOLD1', sl[20].date, sl[20].time, 'كريم', '0550000001', 'كشف عام', 'مؤكد', '', '', 'مسنجر', P(1)]);
  env.sheets.tabs.Appointments.push(['BOLD2', sl[21].date, sl[21].time, 'سارة', '0550000002', 'كشف أطفال', 'مؤكد', '', '', 'هاتف', P(77)]);
  env.sheets.tabs.Appointments.push(['BOLD18', sl[22].date, sl[22].time, 'Yanis', '0661234567', 'كشف أطفال', 'مؤكد', '', '', 'مسنجر', P(18)]);
  env.sheets.tabs.Appointments.push(['BOLD21', sl[23].date, sl[23].time, 'Lina', '0661234568', 'كشف عام', 'مؤكد', '', '', 'مسنجر', P(21)]);

  beh[P(1)] = ({ system }) => J({ reply: 'تم إلغاء موعدك ✅', action: 'cancel', booking_id: myIds(system)[0] });
  beh[P(2)] = () => J({ reply: 'تم الإلغاء ✅', action: 'cancel', booking_id: 'BOLD2' }); // موعد شخص آخر
  beh[P(3)] = ({ text }) => J({ reply: text.startsWith('🎤') ? 'الكشف بـ 2000 دج 😊' : 'لم أفهم' }); // صوت
  beh[P(4)] = ({ text }) => J({ reply: 'وصلتني الصورة، سأرسلها للطبيب 🙏', action: text.includes('وثيقة طبية') ? 'handoff' : 'none', reason: 'نتيجة تحليل' });
  beh[P(5)] = () => J({ reply: 'هذا موقع العيادة 📍', image: 'الموقع' });
  beh[P(6)] = () => { throw new Error('503 model overloaded'); };
  beh[P(7)] = ({ system }) => { const s = slotsFrom(system)[3]; return J({ reply: 'تم حجز موعدك ✅', action: 'book', date: s.date, time: s.time, patient_name: 'أمين', patient_phone: '' }); };
  beh[P(8)] = ({ text }) => J({ reply: text === '👍' ? 'العفو 😊' : '?' });
  beh[P(9)] = ({ text }) => J({ reply: text.includes('لا نستطيع قراءته') ? 'من فضلك اكتب لي طلبك' : '?' });
  beh[P(10)] = ({ text }) => J({ reply: text.includes('لم نتمكن من سماعها') ? 'من فضلك أعد إرسال الرسالة' : '?' });
  beh[P(11)] = () => J({ reply: 'تم حجز موعدك ✅', action: 'book', date: sl[0].date, time: '03:00', patient_name: 'وقت مخترع', patient_phone: '0661000011' });
  beh[P(12)] = ({ text }) => J({ reply: text.startsWith('🎤') ? 'أكيد، عندنا غدوة على 08:00 ولا 08:30؟' : '?' });
  beh[P(14)] = ({ system }) => { const s = slotsFrom(system)[4]; return J({ reply: 'تم تأكيد موعدك ✅', action: 'book', date: s.date, time: s.time, patient_name: 'رضا بن علي', patient_phone: '08050807020' }); };
  beh[P(15)] = () => J({ reply: 'ما كاش مشكل، موعدك مقبوض نهار الأربعاء على 10:00 🙏', action: 'none' });
  beh[P(18)] = () => J({ reply: "C'est déjà fait, le rendez-vous de samedi est bien annulé 👍", action: 'none' });
  beh[P(21)] = () => J({ reply: "Votre rendez-vous est annulé, pas de souci.", action: 'none' });
  beh[P(19)] = ({ system }) => { const s = slotsFrom(system)[6]; return '{\n  "reply": "تم الحجز ✅\nنتلاقاو",\n  "action": "book",\n  "date": "' + s.date + '",\n  "time": "' + s.time + '",\n  "patient_name": "فاطمة بلعيد",\n  "\npatient_phone": "0772445566",\n  "service": "كشف عام"\n}'; };
  beh[P(16)] = () => J({ reply: 'ن\nأكدلك يوم الخميس؟ الجمعة رانا\n مغلوقين', action: 'none' });
  beh[P(17)] = ({ system }) => J({ reply: system.includes('بالفرنسية') ? 'Bonjour ! Oui, la consultation est à 2000 DA.' : 'الكشف بـ 2000 دج', action: 'none' });

  await Promise.all([
    env.engine.runAndWait(entries(ev.text(P(1), 'نعم ألغيه', 'm1'))),
    env.engine.runAndWait(entries(ev.text(P(2), 'ألغي BOLD2', 'm2'))),
    env.engine.runAndWait(entries(ev.att(P(3), 'audio', 'https://cdn.fb/voice1.mp4', 'm3'))),
    env.engine.runAndWait(entries(ev.att(P(4), 'image', 'https://cdn.fb/lab-result.jpg', 'm4'))),
    env.engine.runAndWait(entries(ev.text(P(5), 'وين راكم؟', 'm5'))),
    env.engine.runAndWait(entries(ev.text(P(6), 'نحب نحجز', 'm6'))),
    env.engine.runAndWait(entries(ev.text(P(7), 'نعم', 'm7'))),
    env.engine.runAndWait(entries(ev.att(P(8), 'image', 'https://cdn.fb/sticker.png', 'm8', { sticker_id: 369239263222822 }))),
    env.engine.runAndWait(entries(ev.att(P(9), 'video', 'https://cdn.fb/v.mp4', 'm9'))),
    env.engine.runAndWait(entries(ev.att(P(10), 'audio', 'https://cdn.fb/broken.mp4', 'm10'))),
    env.engine.runAndWait(entries(ev.text(P(11), 'على 3 الصباح', 'm11'))),
    env.engine.runAndWait(entries(ev.att(P(12), 'audio', 'https://cdn.fb/voice-book.mp4', 'm12'))),
    env.engine.runAndWait(entries(ev.text(P(14), 'واه أكد', 'm14'))),
    env.engine.runAndWait(entries(ev.text(P(15), 'خليك مرتاح', 'm15'))),
    env.engine.runAndWait(entries(ev.text(P(16), 'نهار الجمعة؟', 'm16'))),
    env.engine.runAndWait(entries(ev.text(P(19), 'نعم أكد', 'm19'))),
    env.engine.runAndWait(entries(ev.text(P(18), 'Oui, annulez-le', 'm18'))),
    env.engine.runAndWait(entries(ev.text(P(21), "Bonjour, c'est toujours bon pour mon rendez-vous ?", 'm21'))),
    env.engine.runAndWait(entries(ev.text(P(17), 'Bonjour, combien coûte la consultation svp ?', 'm17'))),
    env.engine.runAndWait(entries(ev.echo(P(13), 'رد البوت'), ev.echo2(P(13), 'echo'), ev.delivery(P(13)))),
  ]);
  ok(env.engine.errors.length === 0, 'كل التنفيذات انتهت بدون انهيار');
  env.engine.errors.forEach((e) => console.log('     ', e.message));
  const T = env.texts; const appt = (id) => env.sheets.objects('Appointments').find((a) => a['رقم_الحجز'] === id);

  ok(appt('BOLD1')['الحالة'] === 'ملغى' && T(P(1))[0] === 'تم إلغاء موعدك ✅', 'إلغاء موعد المريض نفسه');
  ok(appt('BOLD2')['الحالة'] === 'مؤكد' && T(P(2))[0].includes('ما لقيتش'), 'لا يمكن إلغاء موعد مريض آخر (حماية)');
  ok(env.inputs[P(3)][0].startsWith('🎤 (رسالة صوتية من المريض): السلام عليكم') && T(P(3))[0] === 'الكشف بـ 2000 دج 😊', '🎤 رسالة صوتية: فُرّغت إلى نص وفهمها المساعد');
  const audio3 = env.msgs(P(3)).find((s) => s.file);
  const wav = audio3 && Buffer.from(audio3.file.data, 'base64');
  ok(audio3 && JSON.parse(audio3.params.message).attachment.type === 'audio' && wav.slice(0, 4).toString() === 'RIFF' && wav.slice(8, 12).toString() === 'WAVE' && audio3.file.field === 'filedata', '🔊 المريض الذي أرسل صوتاً وصله رد صوتي (ملف WAV صالح) + الرد المكتوب');
  ok(!env.msgs(P(5)).some((s) => s.file), 'من كتب نصاً لا يصله رد صوتي');
  const h4 = env.sheets.objects('Handoffs').find((h) => h['معرف_المحادثة'] === P(4));
  ok(env.inputs[P(4)][0].includes('🖼️') && h4 && h4['رابط_المرفق'].includes('lab-result') && h4['القناة'] === 'مسنجر', '🖼️ صورة تحليل طبي: لا تفسير، وتحويل للطبيب مع رابط الصورة');
  const img5 = env.msgs(P(5)).map((s) => JSON.parse(s.params.message)).find((m) => m.attachment?.type === 'image');
  ok(T(P(5))[0].includes('موقع') && img5 && img5.attachment.payload.url === 'https://example.com/map.png', '📍 إرسال صورة الموقع من ورقة Clinic');
  ok(T(P(6))[0].includes('عاود ابعثلي') && !env.sheets.objects('Handoffs').some((h) => h['معرف_المحادثة'] === P(6)), 'تعطّل Gemini: رسالة لطيفة "عاود ابعث" بدون تحويل لموظف');
  ok(T(P(7))[0].includes('رقم الهاتف') && !active(env.sheets).some((a) => a['معرف_المحادثة'] === P(7)), 'حجز بدون رقم هاتف: يطلب الرقم أولاً');
  ok(env.inputs[P(8)][0] === '👍' && T(P(8))[0] === 'العفو 😊', 'ملصق 👍 يُفهم كإعجاب');
  ok(T(P(9))[0] === 'من فضلك اكتب لي طلبك', 'فيديو أو ملف غير مدعوم: يطلب الكتابة');
  ok(T(P(10))[0] === 'من فضلك أعد إرسال الرسالة', 'صوت تعذّر تحميله: يطلب إعادته بدون انهيار');
  ok(T(P(11))[0].startsWith('سمحلي، هذا الوقت ماشي فارغ') && (T(P(11))[0].match(/\n• /g) || []).length >= 2, 'رفض وقت مخترع (03:00) + قائمة أوقات فارغة كل وقت في سطر');
  ok(T(P(12))[0].includes('08:00'), '🎤 طلب حجز بالصوت يُفهم');
  ok(T(P(14))[0].includes('08050807020 ماشي صحيح') && !active(env.sheets).some((a) => a['معرف_المحادثة'] === P(14)), 'رقم هاتف غالط (11 رقم): ما يحجزش ويقولو الرقم اللي سمعو');
  ok(T(P(15))[0].startsWith('سمحلي 🙏 الموعد مازال ما تسجّلش') && !T(P(15))[0].includes('مقبوض'), 'حماية: ما يقولش "موعدك مقبوض" إذا ماكانش موعد مسجل');
  ok(T(P(21))[0].startsWith('Votre rendez-vous du') && appt('BOLD21')['الحالة'] === 'مؤكد', 'حماية: ما يقولش "annulé" والموعد مازال مسجّل (الذاكرة غالطة)');
  ok(T(P(18))[0].includes('annulé') && appt('BOLD18')['الحالة'] === 'ملغى', 'المريض أكّد الإلغاء والنموذج قال "déjà annulé" من الذاكرة ← يتلغى بصح (بلا حلقة)');
  ok(active(env.sheets).some((a) => a['معرف_المحادثة'] === P(19) && a['الهاتف'] === '0772445566'), 'JSON مكسور من Gemini (سطر جديد وسط المفتاح والنص): الحجز يتسجّل عادي');
  ok(T(P(16))[0] === 'نأكدلك يوم الخميس؟ الجمعة رانا مغلوقين', 'سطر جديد وسط الكلمة/الجملة من Gemini يتصلّح');
  ok(T(P(17))[0].startsWith('Bonjour') , '🇫🇷 المريض اللي يكتب بالفرنسية: السياق يطلب الرد بالفرنسية');
  ok(env.sent.filter((s) => JSON.parse(s.params.recipient).id === P(13) || JSON.parse(s.params.recipient).id === PAGE).length === 0, 'رسائل echo والإشعارات (delivered) تُتجاهل: البوت لا يرد على نفسه');
  ok(!env.sent.some((s) => /undefined|null|\[object/.test(s.params.message || '')), 'لا توجد رسائل فيها undefined أو null');
  ok(!(env.systems[P(5)] || '').includes('كريم') && !(env.systems[P(5)] || '').includes('BOLD'), 'المساعد لا يرى بيانات المرضى الآخرين');

  console.log('\n🧪 2ب) ملف المريض يُنشأ في الخلفية مع الحجز');
  const files = env.sheets.objects('Patients');
  const f7 = files.find((f) => f['معرف_المحادثة'] === P(7));
  ok(!f7, 'حجز بدون هاتف لم يُنشئ ملفاً (الملف فقط بعد تأكيد الحجز)');
  beh[P(30)] = ({ system }) => { const s = slotsFrom(system)[2]; return J({ reply: 'تم حجز موعدك ✅', action: 'book', date: s.date, time: s.time, patient_name: 'ليلى بن علي', patient_phone: '0661000030' }); };
  await env.engine.runAndWait(entries(ev.text(P(30), 'نعم', 'pf1')));
  let pf = env.sheets.objects('Patients').filter((f) => f['معرف_المحادثة'] === P(30));
  ok(pf.length === 1 && pf[0]['رقم_الملف'].startsWith('P') && pf[0]['عدد_المواعيد'] === '1' && pf[0]['الهاتف'] === '0661000030', 'بعد الحجز: ملف جديد (رقم ملف، الاسم، الهاتف، عدد المواعيد = 1)');
  beh[P(30)] = ({ system }) => J({ reply: system.includes('ليلى بن علي — 0661000030') ? 'مرحبا ليلى' : '?' });
  await env.engine.runAndWait(entries(ev.text(P(30), 'سلام، عندي سؤال على الكشف', 'pf2')));
  ok(env.texts(P(30)).at(-1) === 'مرحبا ليلى', 'كي يرجع: المساعد يعرف اسمه وهاتفه من الملف');
  await env.engine.runAndWait(entries(ev.text(P(30), 'السلام عليكم', 'pf2b')));
  const g = env.texts(P(30)).at(-1);
  ok(g.startsWith('وعليكم السلام 👋 مرحبا بيك ليلى في ') && /عندك موعد|واش حاب/.test(g), 'الترحيب: يعرّف بالعيادة ويسقسي واش حاب → ' + g.split('\n')[0]);
  beh[P(30)] = ({ system }) => { const s = slotsFrom(system)[4]; return J({ reply: 'تم حجز موعدك ✅', action: 'book', date: s.date, time: s.time, patient_name: 'ليلى بن علي', patient_phone: '0661000030' }); };
  await env.engine.runAndWait(entries(ev.text(P(30), 'نعم', 'pf3')));
  beh[P(30)] = ({ system }) => { const s = slotsFrom(system)[6]; return J({ reply: 'تم حجز موعدك ✅', action: 'book', date: s.date, time: s.time, patient_name: 'ياسين بن علي', patient_phone: '0661000030' }); };
  await env.engine.runAndWait(entries(ev.text(P(30), 'نعم لولدي ياسين', 'pf4')));
  pf = env.sheets.objects('Patients').filter((f) => f['معرف_المحادثة'] === P(30));
  ok(pf.length === 2 && pf.find((f) => f['الاسم'] === 'ليلى بن علي')['عدد_المواعيد'] === '2', 'حجز ثاني لنفس الشخص يحدّث نفس الملف (2 مواعيد)، وحجز للولد ينشئ ملفاً منفصلاً');

  console.log('\n🧪 3) الذاكرة: المساعد يتذكر المحادثة');
  beh[P(20)] = ({ history }) => J({ reply: history.length ? `تذكرت: ${history[0].human}` : 'أهلا، واش اسمك؟' });
  await env.engine.runAndWait(entries(ev.text(P(20), 'سلام', 'mm1')));
  await env.engine.runAndWait(entries(ev.text(P(20), 'اسمي ياسين', 'mm2')));
  ok(T(P(20))[1] === 'تذكرت: سلام', 'الرسالة الثانية ترى الأولى (Simple Memory مفتاحها معرّف المريض)');
  ok(env.memory.get(P(3))[0].human.startsWith('🎤'), 'الذاكرة تحفظ نص الرسالة الصوتية المفرّغ');
}

// =====================================================================
async function faults() {
  console.log('\n🧪 4) ضغط + أعطال (15% أخطاء 429، و20% إضافة تنجح لكن ردها يضيع)');
  let allOk = true; let crashes = 0; let total = 0; let unsure = 0;
  for (let round = 0; round < 20; round++) {
    const beh = {};
    for (let i = 1; i <= 15; i++) beh[psidOf(i)] = bookBeh(i, (sl) => sl[i % 3]);
    const env = setup({ failRate: 0.15, lostResponseRate: 0.2 }, beh);
    await Promise.all([...Array(15)].map((_, k) => env.engine.runAndWait(entries(ev.text(psidOf(k + 1), 'نعم', `f${round}.${k}`)))));
    crashes += env.engine.errors.length;
    env.engine.errors.forEach((e) => console.log('     crash:', e.message));
    // حجز مزدوج مسموح فقط إذا فشل Google Sheets في تعديل الحالة 5 مرات، وأحد المريضين وُعد بمكالمة من الموظف
    const unsureSet = new Set();
    for (let i = 1; i <= 15; i++) if (env.texts(psidOf(i)).some((t) => t.includes('ما قدرتش نتأكد'))) unsureSet.add(psidOf(i));
    const bySlot = {};
    for (const a of active(env.sheets)) (bySlot[a['التاريخ'] + a['الساعة']] ||= []).push(a['معرف_المحادثة']);
    for (const ps of Object.values(bySlot)) if (ps.length > 1 && ps.slice(1).some((p) => !unsureSet.has(p))) { allOk = false; console.log('     double booking!', ps); }
    for (let i = 1; i <= 15; i++) {
      const t = env.texts(psidOf(i)); const has = active(env.sheets).some((a) => a['معرف_المحادثة'] === psidOf(i));
      const told = t.length === 1 && t[0].startsWith('تم حجز'); const u = t.length === 1 && t[0].includes('ما قدرتش نتأكد');
      unsure += u;
      if (t.length !== 1 || (told && !has) || (has && !told && !u)) { allOk = false; console.log('     ❗', psidOf(i), t, has); }
    }
    total += active(env.sheets).length;
  }
  ok(allOk, `20 جولة × 15 مريضاً: لا حجز مزدوج، ولا تأكيد كاذب، ولا مريض بموعد لم يُخبر به (${total} موعداً، ${unsure} "سيتصل بك موظف")`);
  ok(crashes === 0, `لا يوجد تنفيذ فشل نهائياً (${crashes})`);
}

async function quota() {
  console.log('\n📊 استهلاك Google Sheets لكل رسالة (حد Google الافتراضي: 60 قراءة و60 كتابة في الدقيقة)');
  const measure = async (label, b) => {
    const env = setup({}, { [psidOf(1)]: b });
    await env.engine.runAndWait(entries(ev.text(psidOf(1), 'x', 'q')));
    console.log(`     ${label}: ${env.sheets.calls.read} قراءة + ${env.sheets.calls.write} كتابة`);
    return env.sheets.calls;
  };
  const q = await measure('رسالة عادية', () => J({ reply: 'أهلا' }));
  await measure('حجز موعد', bookBeh(1, (s) => s[0]));
  ok(q.read === 3 && q.write === 0, 'رسالة عادية = 3 قراءات فقط (العيادة + المواعيد + ملفات المرضى)، والذاكرة لا تستهلك Google Sheets');
}

(async () => {
  await webhookSecurity(); await readOutage(); await race(); await mixed(); await faults(); await quota();
  console.log(failures ? `\n❌ فشل ${failures} اختبار` : '\n✅ نجحت كل الاختبارات');
  process.exit(failures ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
