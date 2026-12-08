// يولّد ملف workflow.json الجاهز للاستيراد في n8n من ملفات src/
// التشغيل: node build.js
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const src = (f) => fs.readFileSync(path.join(__dirname, 'src', f), 'utf8');
const LIB = src('lib.js');
const withLib = (f) => LIB + '\n// ===== منطق العقدة =====\n' + src(f);
const id = () => crypto.randomUUID();

const CFG = "$('⚙️ الإعدادات').first().json";
const RETRY = { retryOnFail: true, maxTries: 5, waitBetweenTries: 5000 };
const GRAPH_VERSION = 'v23.0';

// ---- Google Sheets (العقدة الرسمية) ----
const doc = { __rl: true, value: `={{ ${CFG}.sheet_id }}`, mode: 'id' };
const tab = (name) => ({ __rl: true, value: name, mode: 'name' });
const sheetsRead = (sheet) => ({ resource: 'sheet', operation: 'read', documentId: doc, sheetName: tab(sheet), filtersUI: {}, options: {} });
const sheetsAppend = (sheet) => ({
  resource: 'sheet', operation: 'append', documentId: doc, sheetName: tab(sheet),
  columns: { mappingMode: 'autoMapInputData', value: {}, matchingColumns: [], schema: [] },
  // useAppend = "Minimise API Calls": إضافة ذرّية آمنة عند الضغط (بدل الكتابة في رقم سطر محسوب مسبقاً)
  options: { cellFormat: 'RAW', useAppend: true, handlingExtraData: 'ignoreIt' },
});
const sheetsUpdate = (sheet, matchOn) => ({
  resource: 'sheet', operation: 'update', documentId: doc, sheetName: tab(sheet),
  columns: { mappingMode: 'autoMapInputData', value: {}, matchingColumns: [matchOn], schema: [] },
  options: { cellFormat: 'RAW', handlingExtraData: 'ignoreIt' },
});

// ---- Facebook Graph API (إرسال الرسائل) ----
const graphSend = (paramsExpr) => ({
  hostUrl: 'graph.facebook.com', httpRequestMethod: 'POST', graphApiVersion: GRAPH_VERSION,
  node: 'me', edge: 'messages', options: { queryParametersJson: '={{ JSON.stringify(' + paramsExpr + ') }}' },
});
const recipient = (psidExpr) => `recipient: JSON.stringify({ id: ${psidExpr} })`;

const ifNode = (left, operator, right = '') => ({
  conditions: {
    options: { caseSensitive: true, leftValue: '', typeValidation: 'loose', version: 2 },
    conditions: [{ id: id(), leftValue: left, rightValue: right, operator }],
    combinator: 'and',
  },
  options: {},
});
const switchRule = (key, field, values) => ({
  conditions: {
    options: { caseSensitive: true, leftValue: '', typeValidation: 'loose', version: 2 },
    conditions: values.map((v) => ({ id: id(), leftValue: `={{ $json.${field} }}`, rightValue: v, operator: { type: 'string', operation: 'equals' } })),
    combinator: 'or',
  },
  renameOutput: true, outputKey: key,
});
const geminiModel = { __rl: true, value: 'models/gemini-3.5-flash-lite', mode: 'id' };

const nodes = [];
const add = (name, type, typeVersion, position, parameters, extra = {}) => {
  nodes.push({ parameters, id: id(), name, type, typeVersion, position, ...extra });
};

// ===================== الجزء 1: استقبال وفرز =====================
// ---- الربط مع فيسبوك عبر Webhook (نفس المسار: GET للتحقق، POST للرسائل) ----
const WEBHOOK_PATH = 'messenger';
add('Webhook: تحقق فيسبوك (GET)', 'n8n-nodes-base.webhook', 2, [-660, -220],
  { httpMethod: 'GET', path: WEBHOOK_PATH, responseMode: 'responseNode', options: {} },
  { webhookId: '8f1c2a4e-3b6d-4e7f-9a0b-1c2d3e4f5a61' });
add('🔑 رمز التحقق', 'n8n-nodes-base.set', 3.4, [-440, -220], {
  mode: 'manual',
  assignments: { assignments: [{ id: id(), name: 'verify_token', value: 'ضع_هنا_رمز_تحقق_من_اختيارك', type: 'string' }] },
  includeOtherFields: true, options: {},
});
add('الرمز صحيح؟', 'n8n-nodes-base.if', 2.2, [-220, -220], {
  conditions: {
    options: { caseSensitive: true, leftValue: '', typeValidation: 'loose', version: 2 },
    conditions: [
      { id: id(), leftValue: "={{ $json.query['hub.mode'] }}", rightValue: 'subscribe', operator: { type: 'string', operation: 'equals' } },
      { id: id(), leftValue: "={{ $json.query['hub.verify_token'] }}", rightValue: '={{ $json.verify_token }}', operator: { type: 'string', operation: 'equals' } },
    ],
    combinator: 'and',
  },
  options: {},
});
add('رد: hub.challenge', 'n8n-nodes-base.respondToWebhook', 1.1, [0, -300],
  { respondWith: 'text', responseBody: "={{ $json.query['hub.challenge'] }}", options: { responseCode: 200 } });
add('رد: رمز خاطئ (403)', 'n8n-nodes-base.respondToWebhook', 1.1, [0, -140],
  { respondWith: 'text', responseBody: 'Forbidden', options: { responseCode: 403 } });

add('Webhook: رسائل مسنجر (POST)', 'n8n-nodes-base.webhook', 2, [-660, 0],
  { httpMethod: 'POST', path: WEBHOOK_PATH, responseMode: 'onReceived', options: { rawBody: true } },
  { webhookId: '8f1c2a4e-3b6d-4e7f-9a0b-1c2d3e4f5a62' });
// التوقيع: HMAC-SHA256 للجسم الخام بالـ App Secret (محفوظ في Credential من نوع Crypto)
add('حساب توقيع فيسبوك', 'n8n-nodes-base.crypto', 2, [-440, 0], {
  action: 'hmac', binaryData: true, binaryPropertyName: 'data', type: 'SHA256', dataPropertyName: 'signature', encoding: 'hex',
});
add('التوقيع صحيح؟', 'n8n-nodes-base.if', 2.2, [-220, 0], {
  conditions: {
    options: { caseSensitive: true, leftValue: '', typeValidation: 'loose', version: 2 },
    conditions: [{ id: id(), leftValue: "={{ $json.headers['x-hub-signature-256'] }}", rightValue: "={{ 'sha256=' + $json.signature }}", operator: { type: 'string', operation: 'equals' } }],
    combinator: 'and',
  },
  options: {},
});
add('1. فرز الرسائل', 'n8n-nodes-base.code', 2, [220, 0], { jsCode: src('n1_split.js') });
add('2. معالجة كل رسالة', 'n8n-nodes-base.executeWorkflow', 1.2, [440, 0], {
  source: 'database',
  workflowId: { __rl: true, value: '={{ $workflow.id }}', mode: 'id' },
  mode: 'each',
  workflowInputs: { mappingMode: 'defineBelow', value: {}, matchingColumns: [], schema: [], attemptToConvertTypes: false, convertFieldsToString: true },
  options: { waitForSubWorkflow: false },
}, { onError: 'continueRegularOutput' }); // workflow وجهة مطفي ما يطيّحش رسائل الآخرين

// ===================== الجزء 2: معالجة رسالة واحدة =====================
add('رسالة واحدة', 'n8n-nodes-base.executeWorkflowTrigger', 1.1, [0, 400], { inputSource: 'passthrough' });
add('⚙️ الإعدادات', 'n8n-nodes-base.set', 3.4, [220, 400], {
  mode: 'manual',
  assignments: { assignments: [
    { id: id(), name: 'sheet_id', value: 'ضع_هنا_معرّف_ملف_Google_Sheets', type: 'string' },
    { id: id(), name: 'timezone', value: 'Africa/Algiers', type: 'string' },
    { id: id(), name: 'voice_replies', value: 'true', type: 'string' },
    { id: id(), name: 'tts_model', value: 'gemini-2.5-flash-preview-tts', type: 'string' },
    { id: id(), name: 'tts_voice', value: 'Kore', type: 'string' },
  ] },
  includeOtherFields: true, options: {},
});
add('⌨️ جاري الكتابة', 'n8n-nodes-base.facebookGraphApi', 1, [440, 400],
  graphSend(`{ ${recipient('$json.psid')}, sender_action: 'typing_on' }`), { onError: 'continueRegularOutput' });
add('3. نوع المحتوى', 'n8n-nodes-base.code', 2, [660, 400], { jsCode: src('n3_kind.js') });
add('صوت أم صورة؟', 'n8n-nodes-base.switch', 3.2, [880, 400], {
  rules: { values: [switchRule('صوت', 'kind', ['audio']), switchRule('صورة', 'kind', ['image'])] },
  options: { fallbackOutput: 'extra', renameFallbackOutput: 'نص' },
});
add('🎤 تفريغ الصوت', '@n8n/n8n-nodes-langchain.googleGemini', 1, [1100, 240], {
  resource: 'audio', operation: 'transcribe', modelId: geminiModel,
  inputType: 'url', audioUrls: '={{ $json.att_url }}', simplify: true, options: {},
}, { ...RETRY, maxTries: 3, onError: 'continueRegularOutput' });
add('🖼️ قراءة الصورة', '@n8n/n8n-nodes-langchain.googleGemini', 1, [1100, 400], {
  resource: 'image', operation: 'analyze', modelId: geminiModel,
  text: 'صف هذه الصورة باختصار شديد وبالعربية في سطرين. إذا كان فيها نص فاكتب أهم ما فيه. إذا كانت وثيقة طبية (تحليل، أشعة، وصفة، تقرير) فاذكر نوعها فقط ولا تفسّر محتواها الطبي.',
  inputType: 'url', imageUrls: '={{ $json.att_url }}', simplify: true, options: { maxOutputTokens: 300 },
}, { ...RETRY, maxTries: 3, onError: 'continueRegularOutput' });
add('4. نص الرسالة', 'n8n-nodes-base.code', 2, [1320, 400], { jsCode: withLib('n4_text.js') });
add('5أ. قراءة معلومات العيادة', 'n8n-nodes-base.googleSheets', 4.5, [1540, 400], sheetsRead('Clinic'), { ...RETRY, onError: 'continueErrorOutput' });
add('5ب. قراءة المواعيد', 'n8n-nodes-base.googleSheets', 4.5, [1760, 400], sheetsRead('Appointments'), { ...RETRY, alwaysOutputData: true, executeOnce: true, onError: 'continueErrorOutput' });
add('رد: عطل تقني', 'n8n-nodes-base.facebookGraphApi', 1, [1760, 640],
  graphSend(`{ ${recipient(CFG + '.psid')}, messaging_type: 'RESPONSE', message: JSON.stringify({ text: 'سمحلي 🙏 عندنا مشكل تقني صغير. عاود ابعثلي رسالتك بعد دقيقة ولا عيّط للعيادة.' }) }`),
  { executeOnce: true, onError: 'continueRegularOutput' });
add('5ج. قراءة ملفات المرضى', 'n8n-nodes-base.googleSheets', 4.5, [1870, 560], sheetsRead('Patients'),
  { ...RETRY, maxTries: 2, alwaysOutputData: true, executeOnce: true, onError: 'continueRegularOutput' });
add('6. تجهيز السياق', 'n8n-nodes-base.code', 2, [1980, 400], { jsCode: withLib('n6_context.js') });

add('7. المساعد الذكي', '@n8n/n8n-nodes-langchain.agent', 3.1, [2200, 400], {
  promptType: 'define',
  text: '={{ $json.user_text }}',
  hasOutputParser: false,
  needsFallback: true,
  options: { systemMessage: '=' + src('system_prompt.txt') + '\n{{ $json.context }}' },
}, { onError: 'continueErrorOutput', retryOnFail: true, maxTries: 2, waitBetweenTries: 2000 });
// النموذج الأساسي Gemini، والاحتياطي OpenRouter المجاني يُستعمل تلقائياً إذا فشل الأساسي.
add('Gemini (أساسي)', '@n8n/n8n-nodes-langchain.lmChatGoogleGemini', 1, [2140, 640], {
  modelName: 'models/gemini-3.5-flash-lite', options: { temperature: 0.5, maxOutputTokens: 700 },
});
add('OpenRouter: Nemotron (احتياطي)', '@n8n/n8n-nodes-langchain.lmChatOpenRouter', 1, [2480, 640], {
  model: 'nvidia/nemotron-3-ultra-550b-a55b:free', options: { temperature: 0.5, maxTokens: 700, timeout: 30000, maxRetries: 1 },
});
add('ذاكرة المحادثة', '@n8n/n8n-nodes-langchain.memoryBufferWindow', 1.3, [2300, 640], {
  sessionIdType: 'customKey', sessionKey: '={{ $json.psid }}', contextWindowLength: 10,
});

add('8. التحقق من الرد', 'n8n-nodes-base.code', 2, [2440, 400], { jsCode: withLib('n8_validate.js') });
add('9. نوع الإجراء', 'n8n-nodes-base.switch', 3.2, [2660, 400], {
  rules: { values: [
    switchRule('حجز أو تغيير', 'action', ['book', 'reschedule']),
    switchRule('إلغاء', 'action', ['cancel']),
    switchRule('تحويل لموظف', 'action', ['handoff']),
  ] },
  options: { fallbackOutput: 'extra', renameFallbackOutput: 'رد فقط' },
});
// بدون إعادة محاولة: لو ضاع الرد بعد الكتابة، إعادة المحاولة تكرر الحجز. فحص التعارض يكشف الحقيقة.
add('9أ. تسجيل الموعد', 'n8n-nodes-base.googleSheets', 4.5, [2880, 160], sheetsAppend('Appointments'), { onError: 'continueRegularOutput' });
add('9ب. إعادة قراءة المواعيد', 'n8n-nodes-base.googleSheets', 4.5, [3100, 160], sheetsRead('Appointments'),
  { ...RETRY, executeOnce: true, alwaysOutputData: true, onError: 'continueRegularOutput' });
add('10. فحص التعارض', 'n8n-nodes-base.code', 2, [3320, 160], { jsCode: withLib('n10_conflict.js') });
add('تعديلات مطلوبة؟', 'n8n-nodes-base.if', 2.2, [3540, 160],
  ifNode('={{ $json.status_items.length }}', { type: 'number', operation: 'gt' }, 0));
add('تجهيز التعديلات', 'n8n-nodes-base.code', 2, [3760, 320], { jsCode: src('n_split_updates.js') });
add('9ج. تحديث حالة المواعيد', 'n8n-nodes-base.googleSheets', 4.5, [3980, 320], sheetsUpdate('Appointments', 'رقم_الحجز'),
  { ...RETRY, onError: 'continueRegularOutput' });
add('9د. تسجيل طلب التواصل', 'n8n-nodes-base.googleSheets', 4.5, [2880, 640], sheetsAppend('Handoffs'),
  { ...RETRY, onError: 'continueRegularOutput' });

// حدّ Google Sheets (60 قراءة/دقيقة): عقد الكتابة مع onError=continue ما تعاودش المحاولة وحدها
// (العقدة تمسك الخطأ وترجعو كبيانات). لهذا: حلقة صريحة = إذا جا خطأ حدّ → نستناو 20 ثانية ونعاودو (3 مرات).
const QUOTA_RE = '/too many requests|quota|rate.?limit|\\b429\\b/i';
const retryLoops = {};
function quotaRetry(writeNode, label, refeedCode, nextNode, [x, y]) {
  const chk = `⏳ ${label}: خطأ حدّ؟`, iff = `⏳ ${label}: نعاود؟`, wait = `⏳ ${label}: نستناو 20 ثانية`, refeed = `⏳ ${label}: نفس البيانات`;
  add(chk, 'n8n-nodes-base.code', 2, [x, y + 140], {
    jsCode: `const quota = $input.all().some((i) => ${QUOTA_RE}.test(String((i.json && i.json.error) || '')));\nreturn [{ json: { retry: quota } }];`,
  });
  add(iff, 'n8n-nodes-base.if', 2.2, [x + 180, y + 140], ifNode('={{ $json.retry && $runIndex < 3 }}', { type: 'boolean', operation: 'true', singleValue: true }));
  add(wait, 'n8n-nodes-base.wait', 1.1, [x + 360, y + 260], { amount: 20, unit: 'seconds' });
  add(refeed, 'n8n-nodes-base.code', 2, [x + 540, y + 260], { jsCode: refeedCode });
  retryLoops[writeNode] = () => ({ [writeNode]: m(chk), [chk]: m(iff), [iff]: m(wait, nextNode), [wait]: m(refeed), [refeed]: m(writeNode) });
}
quotaRetry('9أ. تسجيل الموعد', 'تسجيل', "return [{ json: $('8. التحقق من الرد').first().json }];", '9ب. إعادة قراءة المواعيد', [2880, 160]);
quotaRetry('9ج. تحديث حالة المواعيد', 'تعديل', "return $('تجهيز التعديلات').all().map((i) => ({ json: i.json }));", '11. تجهيز الإرسال', [3980, 320]);
quotaRetry('9د. تسجيل طلب التواصل', 'تواصل', "return [{ json: $('8. التحقق من الرد').first().json }];", '11. تجهيز الإرسال', [2880, 640]);

// ملف المريض: يُنشأ أو يُحدَّث في الخلفية بعد تأكيد الحجز فقط
add('تجهيز ملف المريض', 'n8n-nodes-base.code', 2, [3540, -40], { jsCode: src('n_patient_file.js') });
add('9هـ. حفظ ملف المريض', 'n8n-nodes-base.googleSheets', 4.5, [3760, -40], {
  resource: 'sheet', operation: 'appendOrUpdate', documentId: doc, sheetName: tab('Patients'),
  columns: { mappingMode: 'autoMapInputData', value: {}, matchingColumns: ['رقم_الملف'], schema: [] },
  options: { cellFormat: 'RAW', handlingExtraData: 'ignoreIt' },
}, { ...RETRY, maxTries: 3, onError: 'continueRegularOutput' });
quotaRetry('9هـ. حفظ ملف المريض', 'ملف', "return $('تجهيز ملف المريض').all().map((i) => ({ json: i.json }));", null, [3760, -40]);
add('11. تجهيز الإرسال', 'n8n-nodes-base.code', 2, [4200, 400], { jsCode: src('n11_send_prep.js') }, { executeOnce: true });
add('12أ. إرسال النص', 'n8n-nodes-base.facebookGraphApi', 1, [4420, 400],
  graphSend(`{ ${recipient('$json.psid')}, messaging_type: 'RESPONSE', message: JSON.stringify({ text: $json.final_text }) }`),
  { retryOnFail: true, maxTries: 2, waitBetweenTries: 2000, onError: 'continueRegularOutput' });
const SP = "$('11. تجهيز الإرسال').first().json";
add('صورة؟', 'n8n-nodes-base.if', 2.2, [4640, 400],
  ifNode(`={{ ${SP}.image_url }}`, { type: 'string', operation: 'notEmpty', singleValue: true }));
add('12ب. إرسال الصورة', 'n8n-nodes-base.facebookGraphApi', 1, [4860, 300],
  graphSend(`{ ${recipient(SP + '.psid')}, messaging_type: 'RESPONSE', message: JSON.stringify({ attachment: { type: 'image', payload: { url: ${SP}.image_url, is_reusable: true } } }) }`),
  { onError: 'continueRegularOutput' });
add('رد صوتي؟', 'n8n-nodes-base.if', 2.2, [5080, 400],
  ifNode(`={{ ${SP}.voice }}`, { type: 'boolean', operation: 'true', singleValue: true }));
add('13أ. تحويل الرد إلى صوت', 'n8n-nodes-base.httpRequest', 4.2, [5300, 300], {
  method: 'POST',
  url: `=https://generativelanguage.googleapis.com/v1beta/models/{{ ${SP}.tts_model }}:generateContent`,
  authentication: 'predefinedCredentialType', nodeCredentialType: 'googlePalmApi',
  sendBody: true, specifyBody: 'json',
  jsonBody: `={{ JSON.stringify({ contents: [{ parts: [{ text: ${SP}.tts_text }] }], generationConfig: { responseModalities: ['AUDIO'], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: ${SP}.tts_voice } } } } }) }}`,
  options: { timeout: 30000 },
}, { onError: 'continueErrorOutput' });
add('13ب. تجهيز ملف الصوت', 'n8n-nodes-base.code', 2, [5520, 300], { jsCode: src('n13_wav.js') });
add('13ج. ملف WAV', 'n8n-nodes-base.convertToFile', 1.1, [5740, 300], {
  operation: 'toBinary', sourceProperty: 'wav_b64', binaryPropertyName: 'data',
  options: { fileName: 'reply.wav', mimeType: 'audio/wav' },
});
add('13د. إرسال الصوت', 'n8n-nodes-base.facebookGraphApi', 1, [5960, 300], {
  ...graphSend(`{ ${recipient(SP + '.psid')}, messaging_type: 'RESPONSE', message: JSON.stringify({ attachment: { type: 'audio', payload: { is_reusable: false } } }) }`),
  sendBinaryData: true, binaryPropertyName: 'filedata:data',
}, { onError: 'continueRegularOutput' });

const m = (...targets) => targets.map((t) => (t ? (Array.isArray(t) ? t.map((x) => ({ node: x, type: 'main', index: 0 })) : [{ node: t, type: 'main', index: 0 }]) : []));
const connections = {
  'Webhook: تحقق فيسبوك (GET)': { main: m('🔑 رمز التحقق') },
  '🔑 رمز التحقق': { main: m('الرمز صحيح؟') },
  'الرمز صحيح؟': { main: m('رد: hub.challenge', 'رد: رمز خاطئ (403)') },
  'Webhook: رسائل مسنجر (POST)': { main: m('حساب توقيع فيسبوك') },
  'حساب توقيع فيسبوك': { main: m('التوقيع صحيح؟') },
  'التوقيع صحيح؟': { main: m('1. فرز الرسائل') },
  '1. فرز الرسائل': { main: m('2. معالجة كل رسالة') },
  'رسالة واحدة': { main: m('⚙️ الإعدادات') },
  '⚙️ الإعدادات': { main: m('⌨️ جاري الكتابة') },
  '⌨️ جاري الكتابة': { main: m('3. نوع المحتوى') },
  '3. نوع المحتوى': { main: m('صوت أم صورة؟') },
  'صوت أم صورة؟': { main: m('🎤 تفريغ الصوت', '🖼️ قراءة الصورة', '4. نص الرسالة') },
  '🎤 تفريغ الصوت': { main: m('4. نص الرسالة') },
  '🖼️ قراءة الصورة': { main: m('4. نص الرسالة') },
  '4. نص الرسالة': { main: m('5أ. قراءة معلومات العيادة') },
  '5أ. قراءة معلومات العيادة': { main: m('5ب. قراءة المواعيد', 'رد: عطل تقني') },
  '5ب. قراءة المواعيد': { main: m('5ج. قراءة ملفات المرضى', 'رد: عطل تقني') },
  '5ج. قراءة ملفات المرضى': { main: m('6. تجهيز السياق') },
  '6. تجهيز السياق': { main: m('7. المساعد الذكي') },
  'Gemini (أساسي)': { ai_languageModel: [[{ node: '7. المساعد الذكي', type: 'ai_languageModel', index: 0 }]] },
  'OpenRouter: Nemotron (احتياطي)': { ai_languageModel: [[{ node: '7. المساعد الذكي', type: 'ai_languageModel', index: 1 }]] },
  'ذاكرة المحادثة': { ai_memory: [[{ node: '7. المساعد الذكي', type: 'ai_memory', index: 0 }]] },
  '7. المساعد الذكي': { main: m('8. التحقق من الرد', '8. التحقق من الرد') },
  '8. التحقق من الرد': { main: m('9. نوع الإجراء') },
  '9. نوع الإجراء': { main: m('9أ. تسجيل الموعد', 'تجهيز التعديلات', '9د. تسجيل طلب التواصل', '11. تجهيز الإرسال') },
  '9ب. إعادة قراءة المواعيد': { main: m('10. فحص التعارض') },
  '10. فحص التعارض': { main: [[{ node: 'تعديلات مطلوبة؟', type: 'main', index: 0 }, { node: 'تجهيز ملف المريض', type: 'main', index: 0 }]] },
  'تجهيز ملف المريض': { main: m('9هـ. حفظ ملف المريض') },
  'تعديلات مطلوبة؟': { main: m('تجهيز التعديلات', '11. تجهيز الإرسال') },
  'تجهيز التعديلات': { main: m('9ج. تحديث حالة المواعيد') },
  '11. تجهيز الإرسال': { main: m('12أ. إرسال النص') },
  '12أ. إرسال النص': { main: m('صورة؟') },
  'صورة؟': { main: m('12ب. إرسال الصورة', 'رد صوتي؟') },
  '12ب. إرسال الصورة': { main: m('رد صوتي؟') },
  'رد صوتي؟': { main: m('13أ. تحويل الرد إلى صوت') },
  '13أ. تحويل الرد إلى صوت': { main: m('13ب. تجهيز ملف الصوت') },
  '13ب. تجهيز ملف الصوت': { main: m('13ج. ملف WAV') },
  '13ج. ملف WAV': { main: m('13د. إرسال الصوت') },
};

Object.values(retryLoops).forEach((c) => Object.entries(c()).forEach(([k, v]) => { connections[k] = { main: v }; }));

const workflow = {
  name: 'بوت العيادة — مسنجر + Google Sheets',
  nodes, connections, pinData: {},
  settings: { executionOrder: 'v1', callerPolicy: 'workflowsFromSameOwner', saveDataSuccessExecution: 'all', saveDataErrorExecution: 'all' },
  active: false,
};
fs.writeFileSync(path.join(__dirname, 'workflow.json'), JSON.stringify(workflow, null, 2));
console.log(`workflow.json: ${nodes.length} nodes`);
