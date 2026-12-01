// اختبار شامل للبوت: يشغّل workflow.json الحقيقي على Google Sheets وهمي
// التشغيل: node build.js && node test/run.js
const fs = require('fs');
const path = require('path');
const { Engine, sleep } = require('./engine');
const { FakeSheets } = require('./fake_sheets');

const WF = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'workflow.json'), 'utf8'));
const TEMPLATE = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'template', 'sheet_template.json'), 'utf8'));
const SHEET_ID = 'TEST_SHEET_123';
WF.nodes.find((n) => n.name === '⚙️ إعدادات البوت').parameters.assignments.assignments[0].value = SHEET_ID;

let failures = 0;
const ok = (cond, msg) => { console.log(`  ${cond ? '✅' : '❌'} ${msg}`); if (!cond) failures++; };

// كل أيام الأسبوع مفتوحة في الاختبار حتى توجد أوقات دائماً
function freshTabs() {
  const t = JSON.parse(JSON.stringify(TEMPLATE));
  const set = (k, v) => { const r = t.Settings.find((x) => x[0] === k); r[1] = v; };
  set('working_days', 'السبت,الأحد,الاثنين,الثلاثاء,الأربعاء,الخميس,الجمعة');
  set('staff_phone', '213555000000');
  return t;
}

// ===== أدوات قراءة السياق الذي يراه المساعد =====
function slotsFromPrompt(prompt) {
  const sec = prompt.split('الأوقات المتاحة للحجز')[1].split('مواعيد هذا المريض')[0];
  const out = [];
  for (const line of sec.split('\n')) {
    const m = /(\d{4}-\d{2}-\d{2}): (.+)$/.exec(line);
    if (m) m[2].split('، ').forEach((t) => out.push({ date: m[1], time: t.trim() }));
  }
  return out;
}
function myIdsFromPrompt(prompt) { return [...prompt.split('مواعيد هذا المريض القادمة')[1].matchAll(/\[(B[A-Z0-9]+)\]/g)].map((m) => m[1]); }
const J = (o) => JSON.stringify({ reply: '', action: 'none', date: '', time: '', patient_name: '', service: '', booking_id: '', reason: '', ...o });

function waEvent(phone, text, msgId, type = 'text') {
  const m = { from: phone, id: msgId, timestamp: String(Math.floor(Date.now() / 1000)), type };
  if (type === 'text') m.text = { body: text };
  if (type === 'audio') m.audio = { id: 'media1', mime_type: 'audio/ogg' };
  return {
    messaging_product: 'whatsapp', field: 'messages',
    metadata: { display_phone_number: '213770000000', phone_number_id: 'PNID_1' },
    contacts: [{ profile: { name: 'Patient ' + phone.slice(-2) }, wa_id: phone }],
    messages: [m],
  };
}

function setup(sheetOpts = {}, behaviours = {}) {
  const sheets = new FakeSheets(freshTabs(), { sheetId: SHEET_ID, ...sheetOpts });
  const sent = [];
  const prompts = {};
  const llmCalls = { n: 0 };
  const llm = async ({ prompt, system, runData }) => {
    llmCalls.n++;
    if (!system.includes('JSON')) throw new Error('system prompt missing');
    await sleep(200 + Math.random() * 600); // زمن رد النموذج
    const phone = runData['1. قراءة الرسالة'][0].json.phone;
    prompts[phone] = prompt;
    const b = behaviours[phone];
    if (!b) return J({ reply: 'مرحبا! كيف نقدر نعاونك؟' });
    return b(prompt);
  };
  const whatsapp = { send: async (m) => { await sleep(30 + Math.random() * 100); sent.push(m); } };
  const engine = new Engine(WF, { sheets, llm, whatsapp });
  const repliesTo = (phone) => sent.filter((s) => s.to === phone).map((s) => s.text);
  return { sheets, sent, engine, prompts, llmCalls, repliesTo };
}
const active = (sheets) => sheets.objects('Appointments').filter((a) => a['الحالة'] === 'مؤكد');
function noDoubleBooking(sheets) {
  const seen = new Map();
  for (const a of active(sheets)) {
    const k = a['التاريخ'] + ' ' + a['الساعة'];
    if (seen.has(k)) return false;
    seen.set(k, true);
  }
  return true;
}
const phoneOf = (i) => '2136610000' + String(i).padStart(2, '0');

// =====================================================================
async function scenarioRace() {
  console.log('\n🧪 السيناريو 1: 15 مريضاً يؤكدون الحجز في نفس اللحظة (10 منهم على نفس الساعة)');
  const beh = {};
  for (let i = 1; i <= 15; i++) {
    beh[phoneOf(i)] = (prompt) => {
      const slots = slotsFromPrompt(prompt);
      const s = i <= 10 ? slots[0] : slots[i - 10];
      return J({ reply: `تم حجز موعدك يوم ${s.date} على الساعة ${s.time} ✅`, action: 'book', date: s.date, time: s.time, patient_name: `المريض رقم ${i}`, service: 'كشف عام' });
    };
  }
  const env = setup({}, beh);
  const t0 = Date.now();
  const results = await Promise.allSettled([...Array(15)].map((_, k) => env.engine.run(waEvent(phoneOf(k + 1), 'نعم أكد', `wamid.race.${k}`))));
  const ms = Date.now() - t0;
  ok(results.every((r) => r.status === 'fulfilled'), `كل التنفيذات الـ 15 انتهت بدون انهيار (${ms}ms)`);
  results.filter((r) => r.status === 'rejected').forEach((r) => console.log('     ', r.reason.message));
  ok(noDoubleBooking(env.sheets), 'لا يوجد موعدان مؤكدان في نفس الوقت');
  ok(active(env.sheets).length === 6, `عدد المواعيد المؤكدة = 6 (1 للساعة المشتركة + 5 مختلفة) → ${active(env.sheets).length}`);
  let consistent = true; let winners = 0; let losers = 0;
  for (let i = 1; i <= 15; i++) {
    const r = env.repliesTo(phoneOf(i));
    const hasActive = active(env.sheets).some((a) => a['الهاتف'] === phoneOf(i));
    const toldBooked = r.length === 1 && r[0].startsWith('تم حجز');
    const toldConflict = r.length === 1 && r[0].includes('حجزه مريض آخر');
    if (toldBooked) winners++; if (toldConflict) losers++;
    if (!(hasActive ? toldBooked : toldConflict)) { consistent = false; console.log('     inconsistent', phoneOf(i), r, hasActive); }
  }
  ok(consistent, `كل مريض وصله رد واحد مطابق للجدول (${winners} تم الحجز، ${losers} اعتذار مع أوقات بديلة)`);
  const conflictRows = env.sheets.objects('Appointments').filter((a) => a['الحالة'] === 'ملغى - تعارض').length;
  ok(conflictRows === 9, `الحجوزات المتعارضة معلَّمة "ملغى - تعارض" في الجدول → ${conflictRows}`);
  const contested = active(env.sheets).find((a) => a['اسم_المريض'] && Number(a['اسم_المريض'].split(' ').pop()) <= 10);
  const contestedTxt = `${contested['التاريخ']} على ${contested['الساعة']}`;
  const loserTexts = [...Array(10)].map((_, k) => env.repliesTo(phoneOf(k + 1))[0]).filter((t) => t.includes('حجزه مريض آخر'));
  ok(loserTexts.length === 9 && loserTexts.every((t) => !t.includes(contestedTxt) && t.includes('•')), 'كل معتذَر له وصلته أوقات بديلة لا تتضمن الساعة المحجوزة');
  ok(env.sheets.objects('Conversations').length === 15, 'تم حفظ محادثة كل مريض (15 صفاً)');
  console.log(`     📊 طلبات Google Sheets: ${env.sheets.calls.read} قراءة، ${env.sheets.calls.write} كتابة | استدعاءات Gemini: ${env.llmCalls.n}`);

  console.log('\n🧪 السيناريو 2: المرضى الـ 9 الذين لم يحصلوا على الموعد يعيدون الحجز معاً');
  const losersPhones = [];
  for (let i = 1; i <= 15; i++) if (!active(env.sheets).some((a) => a['الهاتف'] === phoneOf(i))) losersPhones.push(i);
  losersPhones.forEach((i, k) => {
    beh[phoneOf(i)] = (prompt) => {
      const s = slotsFromPrompt(prompt)[k % 4]; // بعضهم يختار نفس الوقت عمداً
      return J({ reply: `تم حجز موعدك يوم ${s.date} على الساعة ${s.time} ✅`, action: 'book', date: s.date, time: s.time, patient_name: `المريض رقم ${i}` });
    };
  });
  env.sent.length = 0;
  await Promise.all(losersPhones.map((i) => env.engine.run(waEvent(phoneOf(i), 'نعم', `wamid.r2.${i}`))));
  ok(noDoubleBooking(env.sheets), 'لا يوجد حجز مزدوج بعد الجولة الثانية');
  let c2 = true;
  for (const i of losersPhones) {
    const r = env.repliesTo(phoneOf(i));
    const has = active(env.sheets).some((a) => a['الهاتف'] === phoneOf(i));
    if (!(r.length === 1 && (has ? r[0].startsWith('تم حجز') : r[0].includes('حجزه مريض آخر')))) c2 = false;
  }
  ok(c2, `الردود مطابقة للجدول (${active(env.sheets).length} موعداً مؤكداً الآن)`);
}

// =====================================================================
async function scenarioMixed() {
  console.log('\n🧪 السيناريو 3: 15 مريضاً بطلبات مختلفة في نفس الوقت');
  const P = phoneOf;
  const env0 = setup();
  const tomorrowSlots = async () => {
    // نحصل على أوقات حقيقية من نفس منطق البوت
    await env0.engine.run(waEvent(P(99), 'سلام', 'wamid.probe'));
    return slotsFromPrompt(env0.prompts[P(99)]);
  };
  const slots = await tomorrowSlots();
  const beh = {};
  const env = setup({}, beh);
  // مواعيد موجودة مسبقاً للمريض 1 و 11
  env.sheets.tabs.Appointments.push(['BOLD1', slots[20].date, slots[20].time, 'كريم بن علي', P(1), 'كشف عام', 'مؤكد', '', 'يدوي']);
  env.sheets.tabs.Appointments.push(['BOLD11', slots[21].date, slots[21].time, 'سارة', P(11), 'كشف أطفال', 'مؤكد', '', 'يدوي']);

  beh[P(1)] = (pr) => J({ reply: 'تم إلغاء موعدك ✅', action: 'cancel', booking_id: myIdsFromPrompt(pr)[0] });
  beh[P(2)] = () => J({ reply: 'تم إلغاء الموعد ✅', action: 'cancel', booking_id: 'BOLD11' }); // يحاول إلغاء موعد شخص آخر
  beh[P(3)] = () => J({ reply: 'الكشف العام بـ 2000 دج 😊' });
  beh[P(4)] = () => J({ reply: 'تم حجز موعدك ✅', action: 'book', date: slots[0].date, time: '03:00', patient_name: 'وقت مخترع' });
  beh[P(5)] = () => J({ reply: 'سيتصل بك أحد الموظفين قريباً 🙏', action: 'handoff', reason: 'يريد التحدث مع الطبيب' });
  beh[P(6)] = () => { throw new Error('503 model overloaded'); };
  beh[P(7)] = () => '```json\n' + J({ reply: 'تم حجز موعدك ✅', action: 'book', date: slots[5].date, time: slots[5].time, patient_name: 'أمين' }) + '\n```';
  beh[P(10)] = () => 'Bonjour ! Comment puis-je vous aider ?';
  beh[P(11)] = (pr) => { const s = slotsFromPrompt(pr)[8]; return J({ reply: `تم تغيير موعدك إلى ${s.date} ${s.time} ✅`, action: 'reschedule', booking_id: 'BOLD11', date: s.date, time: s.time }); };
  beh[P(12)] = () => J({ reply: 'تم حجز موعدك ✅', action: 'book', date: slots[6].date, time: slots[6].time, patient_name: '' });
  beh[P(14)] = () => J({ reply: 'تم حجز موعدك ✅', action: 'book', date: slots[9].date, time: slots[9].time, patient_name: 'ياسين' });
  beh[P(15)] = () => J({ reply: 'تم حجز موعدك ✅', action: 'book', date: slots[9].date, time: slots[9].time, patient_name: 'إيمان' });

  const runs = [
    env.engine.run(waEvent(P(1), 'نعم ألغيه', 'w1')),
    env.engine.run(waEvent(P(2), 'ألغي الموعد BOLD11', 'w2')),
    env.engine.run(waEvent(P(3), 'شحال الكشف؟', 'w3')),
    env.engine.run(waEvent(P(4), 'نحب على 3 تاع الصباح', 'w4')),
    env.engine.run(waEvent(P(5), 'نحب نهدر مع الطبيب', 'w5')),
    env.engine.run(waEvent(P(6), 'سلام', 'w6')),
    env.engine.run(waEvent(P(7), 'نعم', 'w7')),
    env.engine.run(waEvent(P(8), '', 'w8', 'audio')),
    env.engine.run({ messaging_product: 'whatsapp', metadata: { phone_number_id: 'PNID_1' }, statuses: [{ id: 'x', status: 'read' }] }),
    env.engine.run(waEvent(P(10), 'Bonjour', 'w10')),
    env.engine.run(waEvent(P(11), 'نعم بدلو', 'w11')),
    env.engine.run(waEvent(P(12), 'نعم', 'w12')),
    env.engine.run(waEvent(P(13), 'سلام عليكم', 'w13')),
    env.engine.run(waEvent(P(14), 'نعم', 'w14')),
    env.engine.run(waEvent(P(15), 'نعم', 'w15')),
  ];
  const res = await Promise.allSettled(runs);
  ok(res.every((r) => r.status === 'fulfilled'), 'كل التنفيذات انتهت بدون انهيار');
  res.filter((r) => r.status === 'rejected').forEach((r) => console.log('     ', r.reason.message));

  const appt = (id) => env.sheets.objects('Appointments').find((a) => a['رقم_الحجز'] === id);
  const R = env.repliesTo;
  ok(appt('BOLD1')['الحالة'] === 'ملغى' && R(P(1))[0] === 'تم إلغاء موعدك ✅', 'المريض 1 ألغى موعده الخاص');
  ok(R(P(2))[0].includes('لم أجد هذا الموعد'), 'المريض 2 لم يستطع إلغاء موعد مريض آخر (حماية)');
  ok(R(P(3))[0] === 'الكشف العام بـ 2000 دج 😊', 'سؤال السعر: رد عادي بدون أي كتابة في المواعيد');
  ok(R(P(4))[0].startsWith('عذراً، هذا الوقت غير متاح') && !active(env.sheets).some((a) => a['الهاتف'] === P(4)), 'رفض وقت مخترع من المساعد (03:00) واقتراح أوقات حقيقية');
  const handoffs = env.sheets.objects('Handoffs');
  ok(handoffs.some((h) => h['الهاتف'] === P(5)) && env.sent.some((s) => s.to === '213555000000' && s.text.includes(P(5))), 'طلب التحدث مع موظف: سُجّل في Handoffs ووصل إشعار للموظف');
  ok(R(P(6))[0].includes('مشكل تقني') && handoffs.some((h) => h['الهاتف'] === P(6)), 'تعطّل Gemini: المريض وصله اعتذار والطلب حُوّل للموظف');
  ok(R(P(7))[0] === 'تم حجز موعدك ✅' && active(env.sheets).some((a) => a['الهاتف'] === P(7)), 'رد المساعد داخل ```json يُفهم بشكل صحيح');
  ok(R(P(8))[0].includes('الرسائل المكتوبة فقط'), 'رسالة صوتية: رد مهذب بطلب الكتابة');
  ok(R(P(10))[0].startsWith('Bonjour'), 'رد نصي عادي (بدون JSON) يُرسل كما هو');
  const resched = env.sheets.objects('Appointments').filter((a) => a['الهاتف'] === P(11));
  ok(appt('BOLD11')['الحالة'] === 'ملغى - تم التغيير' && resched.filter((a) => a['الحالة'] === 'مؤكد').length === 1, 'تغيير الموعد: الجديد مؤكد والقديم ملغى');
  ok(R(P(12))[0].includes('الاسم الكامل'), 'حجز بدون اسم: يطلب الاسم أولاً');
  ok(R(P(13)).length === 1, 'رسالة ترحيب عادية');
  const p14 = R(P(14))[0]; const p15 = R(P(15))[0];
  ok([p14, p15].filter((x) => x.startsWith('تم حجز')).length === 1 && [p14, p15].some((x) => x.includes('حجزه مريض آخر')), 'مريضان على نفس الساعة: واحد يحجز والآخر يعتذر له');
  ok(noDoubleBooking(env.sheets), 'لا يوجد حجز مزدوج');
  ok(!env.sent.some((s) => /undefined|null|\[object/.test(s.text)), 'لا توجد رسائل فيها undefined أو null');

  console.log('\n🧪 السيناريو 4: نفس الرسالة تصل مرتين من واتساب + تذكّر المحادثة');
  const before = R(P(13)).length;
  await env.engine.run(waEvent(P(13), 'سلام عليكم', 'w13'));
  ok(R(P(13)).length === before, 'الرسالة المكررة تم تجاهلها (لا رد مزدوج)');
  beh[P(13)] = (pr) => J({ reply: pr.includes('المريض: سلام عليكم') ? 'تذكرتك ✅' : 'نسيت' });
  await env.engine.run(waEvent(P(13), 'شحال الكشف؟', 'w13b'));
  ok(R(P(13)).at(-1) === 'تذكرتك ✅', 'المساعد يرى المحادثة السابقة');
  const conv = env.sheets.objects('Conversations').find((c) => c['الهاتف'] === P(13));
  ok(JSON.parse(conv['المحادثة']).length === 4 && env.sheets.objects('Conversations').filter((c) => c['الهاتف'] === P(13)).length === 1, 'المحادثة محفوظة في صف واحد (4 رسائل)');
  ok(env.prompts[P(3)] && !env.prompts[P(3)].includes('كريم') && !env.prompts[P(3)].includes('BOLD'), 'المساعد لا يرى بيانات أو مواعيد المرضى الآخرين');
}

// =====================================================================
async function scenarioFaults() {
  console.log('\n🧪 السيناريو 5: ضغط + أعطال شبكة (15% أخطاء 429، و20% كتابة تنجح لكن الرد يضيع)');
  let allOk = true; let totalActive = 0; let crashes = 0;
  for (let round = 0; round < 20; round++) {
    const beh = {};
    for (let i = 1; i <= 15; i++) {
      beh[phoneOf(i)] = (pr) => { const s = slotsFromPrompt(pr)[i % 3]; return J({ reply: 'تم حجز موعدك ✅', action: 'book', date: s.date, time: s.time, patient_name: 'مريض ' + i }); };
    }
    const env = setup({ failRate: 0.15, lostResponseRate: 0.2 }, beh);
    const res = await Promise.allSettled([...Array(15)].map((_, k) => env.engine.run(waEvent(phoneOf(k + 1), 'نعم', `wf.${round}.${k}`))));
    res.filter((r) => r.status === "rejected").forEach((r) => console.log("     crash:", r.reason.message));
    crashes += res.filter((r) => r.status === "rejected").length;
    if (!noDoubleBooking(env.sheets)) allOk = false;
    const ids = active(env.sheets).map((a) => a['رقم_الحجز']);
    if (new Set(ids).size !== ids.length) allOk = false;
    for (let i = 1; i <= 15; i++) {
      const r = env.repliesTo(phoneOf(i));
      const has = active(env.sheets).some((a) => a['الهاتف'] === phoneOf(i));
      const unsure = r.length === 1 && r[0].includes('لم نتمكن من التأكد');
      if (r.length !== 1 || (!unsure && r[0].startsWith('تم حجز') !== has)) { allOk = false; console.log('     inconsistent', phoneOf(i), r, has); }
    }
    totalActive += active(env.sheets).length;
  }
  ok(allOk, `20 جولة × 15 مريضاً: لا حجز مزدوج، لا تكرار لنفس الحجز، وكل رد مطابق للجدول (${totalActive} موعداً)`);
  ok(crashes === 0, `لا يوجد تنفيذ فشل نهائياً بفضل إعادة المحاولة (${crashes})`);
}

// =====================================================================
async function quotaReport() {
  console.log('\n📊 استهلاك Google Sheets لكل رسالة (حدود Google: 60 قراءة و60 كتابة في الدقيقة):');
  const measure = async (label, beh) => {
    const env = setup({}, { [phoneOf(1)]: beh });
    await env.engine.run(waEvent(phoneOf(1), 'x', 'q1'));
    console.log(`     ${label}: ${env.sheets.calls.read} قراءة + ${env.sheets.calls.write} كتابة`);
    return env.sheets.calls;
  };
  const q = await measure('رسالة عادية (سؤال/دردشة)', () => J({ reply: 'أهلا' }));
  await measure('رسالة حجز موعد', (pr) => { const s = slotsFromPrompt(pr)[0]; return J({ reply: 'تم', action: 'book', date: s.date, time: s.time, patient_name: 'علي' }); });
  const perMin = Math.floor(60 / Math.max(q.read, q.write));
  ok(q.read === 1 && q.write === 1, 'رسالة عادية = طلب قراءة واحد + طلب كتابة واحد فقط');
  console.log(`     ⇒ البوت يتحمل حوالي ${perMin} رسالة في الدقيقة على حساب Google واحد (15 مريضاً يكتبون رسالة كل 20 ثانية = 45 رسالة/دقيقة ✔️)`);
}

(async () => {
  await scenarioRace();
  await scenarioMixed();
  await scenarioFaults();
  await quotaReport();
  console.log(failures ? `\n❌ فشل ${failures} اختبار` : '\n✅ نجحت كل الاختبارات');
  process.exit(failures ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
