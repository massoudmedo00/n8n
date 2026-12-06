// يولّد workflow.json لبوت المتجر (مسنجر + Google Sheets) من ملفات src/
// التشغيل: node build.js
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const src = (f) => fs.readFileSync(path.join(__dirname, 'src', f), 'utf8');
const LIB = src('lib.js');
const withLib = (f) => LIB + '\n// ===== منطق العقدة =====\n' + src(f);
const id = () => crypto.randomUUID();

const CFG = "$('⚙️ الإعدادات').first().json";
const SHEET_ID = process.env.SHEET_ID || 'ضع_هنا_معرّف_جدول_المتجر';
const GS_CRED = { googleSheetsOAuth2Api: { id: 'BC3FY9IcPNZM2TDS', name: 'Google Sheets account' } };
const OR_CRED = { openRouterApi: { id: 'lpn3k8qKWoivFRiC', name: 'OpenRouter account' } };
const FB_CRED = process.env.FB_CRED_ID ? { facebookGraphApi: { id: process.env.FB_CRED_ID, name: process.env.FB_CRED_NAME } } : undefined;
const RETRY = { retryOnFail: true, maxTries: 3, waitBetweenTries: 3000 };

const doc = { __rl: true, value: `={{ ${CFG}.sheet_id }}`, mode: 'id' };
const tab = (name) => ({ __rl: true, value: name, mode: 'name' });
const sheetsRead = (sheet) => ({ resource: 'sheet', operation: 'read', documentId: doc, sheetName: tab(sheet), filtersUI: {}, options: {} });
const graphSend = (paramsExpr) => ({
  hostUrl: 'graph.facebook.com', httpRequestMethod: 'POST', graphApiVersion: 'v23.0',
  node: 'me', edge: 'messages', options: { queryParametersJson: '={{ JSON.stringify(' + paramsExpr + ') }}' },
});
const recipient = (psidExpr) => `recipient: JSON.stringify({ id: ${psidExpr} })`;
const switchRule = (key, field, values) => ({
  conditions: {
    options: { caseSensitive: true, leftValue: '', typeValidation: 'loose', version: 2 },
    conditions: values.map((v) => ({ id: id(), leftValue: `={{ $json.${field} }}`, rightValue: v, operator: { type: 'string', operation: 'equals' } })),
    combinator: 'or',
  },
  renameOutput: true, outputKey: key,
});

const nodes = [];
const add = (name, type, typeVersion, position, parameters, extra = {}) => nodes.push({ parameters, id: id(), name, type, typeVersion, position, ...extra });
const fb = (extra = {}) => ({ ...(FB_CRED ? { credentials: FB_CRED } : {}), ...extra });

// ===== مدخل مسنجر المستقل (ويبهوك) =====
const VERIFY_TOKEN = process.env.VERIFY_TOKEN || 'shop_verify_2026';
add('Webhook: تحقق فيسبوك (GET)', 'n8n-nodes-base.webhook', 2, [-900, -100], { path: 'shop-messenger', responseMode: 'responseNode', options: {} }, { webhookId: id() });
add('🔑 رمز التحقق', 'n8n-nodes-base.set', 3.4, [-680, -100], {
  mode: 'manual', includeOtherFields: true, options: {},
  assignments: { assignments: [{ id: id(), name: 'verify_token', value: VERIFY_TOKEN, type: 'string' }] },
});
add('الرمز صحيح؟', 'n8n-nodes-base.if', 2.2, [-460, -100], {
  conditions: {
    options: { caseSensitive: true, leftValue: '', typeValidation: 'strict', version: 2 },
    conditions: [
      { id: id(), leftValue: "={{ $json.query['hub.mode'] }}", rightValue: 'subscribe', operator: { type: 'string', operation: 'equals' } },
      { id: id(), leftValue: "={{ $json.query['hub.verify_token'] }}", rightValue: '={{ $json.verify_token }}', operator: { type: 'string', operation: 'equals' } },
    ],
    combinator: 'and',
  },
  options: {},
});
add('رد: hub.challenge', 'n8n-nodes-base.respondToWebhook', 1.1, [-240, -200], { respondWith: 'text', responseBody: "={{ $json.query['hub.challenge'] }}", options: { responseCode: 200 } });
add('رد: رمز خاطئ (403)', 'n8n-nodes-base.respondToWebhook', 1.1, [-240, 0], { respondWith: 'text', responseBody: 'Forbidden', options: { responseCode: 403 } });
add('Webhook: رسائل مسنجر (POST)', 'n8n-nodes-base.webhook', 2, [-900, 160], { httpMethod: 'POST', path: 'shop-messenger', options: {} }, { webhookId: id() });
add('1. فرز الرسائل', 'n8n-nodes-base.code', 2, [-680, 160], { jsCode: fs.readFileSync(path.join(__dirname, 'src/split_messages.js'), 'utf8') });
add('2. معالجة كل رسالة', 'n8n-nodes-base.executeWorkflow', 1.2, [-460, 160], {
  source: 'database', workflowId: { __rl: true, value: '={{ $workflow.id }}', mode: 'id' },
  workflowInputs: { mappingMode: 'defineBelow', value: {}, matchingColumns: [], schema: [], attemptToConvertTypes: false, convertFieldsToString: true },
  mode: 'each', options: { waitForSubWorkflow: false },
});

add('رسالة واحدة', 'n8n-nodes-base.executeWorkflowTrigger', 1.1, [0, 300], { inputSource: 'passthrough' });
add('⚙️ الإعدادات', 'n8n-nodes-base.set', 3.4, [220, 300], {
  mode: 'manual', includeOtherFields: true, options: {},
  assignments: { assignments: [
    { id: id(), name: 'sheet_id', value: SHEET_ID, type: 'string' },
    { id: id(), name: 'timezone', value: 'Africa/Algiers', type: 'string' },
  ] },
});
add('⌨️ جاري الكتابة', 'n8n-nodes-base.facebookGraphApi', 1, [440, 300],
  graphSend(`{ ${recipient(CFG + '.psid')}, sender_action: 'typing_on' }`), fb({ onError: 'continueRegularOutput' }));
const reads = [['قراءة إعدادات المتجر', 'Store'], ['قراءة المنتجات', 'Products'], ['قراءة أسعار التوصيل', 'Delivery'], ['قراءة الطلبيات', 'Orders']];
reads.forEach(([n, t], i) => add(n, 'n8n-nodes-base.googleSheets', 4.5, [660 + i * 220, 300], sheetsRead(t),
  { credentials: GS_CRED, ...RETRY, executeOnce: true, alwaysOutputData: true, onError: 'continueErrorOutput' }));
add('رد: عطل تقني', 'n8n-nodes-base.facebookGraphApi', 1, [1100, 560],
  graphSend(`{ ${recipient(CFG + '.psid')}, messaging_type: 'RESPONSE', message: JSON.stringify({ text: 'سمحلي 🙏 عندنا مشكل تقني صغير. عاود ابعثلي رسالتك بعد شوية.' }) }`),
  fb({ executeOnce: true, onError: 'continueRegularOutput' }));
add('5. تجهيز السياق', 'n8n-nodes-base.code', 2, [1540, 300], { jsCode: withLib('context.js') });
add('6. المساعد الذكي', '@n8n/n8n-nodes-langchain.agent', 3.1, [1760, 300], {
  promptType: 'define', text: '={{ $json.user_text }}', hasOutputParser: false, needsFallback: true,
  options: { systemMessage: '=' + src('system_prompt.txt') + '\n\n{{ $json.context }}' },
}, { onError: 'continueErrorOutput', retryOnFail: true, maxTries: 2, waitBetweenTries: 2000 });
add('OpenRouter: Nemotron Ultra (أساسي)', '@n8n/n8n-nodes-langchain.lmChatOpenRouter', 1, [1700, 540], {
  model: 'nvidia/nemotron-3-ultra-550b-a55b:free', options: { temperature: 0.4, maxTokens: 700, timeout: 45000, maxRetries: 1 },
}, { credentials: OR_CRED });
add('OpenRouter: ERNIE (احتياطي)', '@n8n/n8n-nodes-langchain.lmChatOpenRouter', 1, [2020, 540], {
  model: 'baidu/ernie-5.5-flash-preview:free', options: { temperature: 0.4, maxTokens: 700, timeout: 45000, maxRetries: 1 },
}, { credentials: OR_CRED });
add('ذاكرة المحادثة', '@n8n/n8n-nodes-langchain.memoryBufferWindow', 1.3, [1860, 540], {
  sessionIdType: 'customKey', sessionKey: `={{ 'shop_' + ${CFG}.psid }}`, contextWindowLength: 12,
});
add('7. التحقق من الرد', 'n8n-nodes-base.code', 2, [2000, 300], { jsCode: withLib('validate.js') });
add('8. نوع الكتابة', 'n8n-nodes-base.switch', 3.2, [2220, 300], {
  rules: { values: [switchRule('طلبية', 'write', ['order']), switchRule('تحويل للمسؤول', 'write', ['handoff'])] },
  options: { fallbackOutput: 'extra', renameFallbackOutput: 'بلا كتابة' },
});
add('سطر الطلبية', 'n8n-nodes-base.code', 2, [2440, 160], { jsCode: 'return [{ json: $input.first().json.row }];' });
add('8أ. حفظ الطلبية', 'n8n-nodes-base.googleSheets', 4.5, [2660, 160], {
  resource: 'sheet', operation: 'appendOrUpdate', documentId: doc, sheetName: tab('Orders'),
  columns: { mappingMode: 'autoMapInputData', value: {}, matchingColumns: ['رقم_الطلبية'], schema: [] },
  options: { cellFormat: 'RAW', handlingExtraData: 'ignoreIt' },
}, { credentials: GS_CRED, retryOnFail: true, maxTries: 3, waitBetweenTries: 2000, onError: 'continueRegularOutput' });
add('سطر التحويل', 'n8n-nodes-base.code', 2, [2440, 320], { jsCode: 'return [{ json: $input.first().json.row }];' });
add('8ب. تسجيل طلب التواصل', 'n8n-nodes-base.googleSheets', 4.5, [2660, 320], {
  resource: 'sheet', operation: 'append', documentId: doc, sheetName: tab('Handoffs'),
  columns: { mappingMode: 'autoMapInputData', value: {}, matchingColumns: [], schema: [] },
  options: { cellFormat: 'RAW', useAppend: true, handlingExtraData: 'ignoreIt' },
}, { credentials: GS_CRED, onError: 'continueRegularOutput' });
add('9. تجهيز الإرسال', 'n8n-nodes-base.code', 2, [2880, 300], { jsCode: src('send_prep.js') });
add('10. إرسال الرد', 'n8n-nodes-base.facebookGraphApi', 1, [3100, 300],
  graphSend(`{ ${recipient('$json.psid')}, messaging_type: 'RESPONSE', message: JSON.stringify({ text: $json.final_text }) }`),
  fb({ retryOnFail: true, maxTries: 3, waitBetweenTries: 2000 }));

const m = (...targets) => targets.map((t) => (t ? [{ node: t, type: 'main', index: 0 }] : []));
const connections = {
  'Webhook: تحقق فيسبوك (GET)': { main: m('🔑 رمز التحقق') },
  '🔑 رمز التحقق': { main: m('الرمز صحيح؟') },
  'الرمز صحيح؟': { main: m('رد: hub.challenge', 'رد: رمز خاطئ (403)') },
  'Webhook: رسائل مسنجر (POST)': { main: m('1. فرز الرسائل') },
  '1. فرز الرسائل': { main: m('2. معالجة كل رسالة') },
  'رسالة واحدة': { main: m('⚙️ الإعدادات') },
  '⚙️ الإعدادات': { main: m('⌨️ جاري الكتابة') },
  '⌨️ جاري الكتابة': { main: m('قراءة إعدادات المتجر') },
  'قراءة إعدادات المتجر': { main: m('قراءة المنتجات', 'رد: عطل تقني') },
  'قراءة المنتجات': { main: m('قراءة أسعار التوصيل', 'رد: عطل تقني') },
  'قراءة أسعار التوصيل': { main: m('قراءة الطلبيات', 'رد: عطل تقني') },
  'قراءة الطلبيات': { main: m('5. تجهيز السياق', 'رد: عطل تقني') },
  '5. تجهيز السياق': { main: m('6. المساعد الذكي') },
  'OpenRouter: Nemotron Ultra (أساسي)': { ai_languageModel: [[{ node: '6. المساعد الذكي', type: 'ai_languageModel', index: 0 }]] },
  'OpenRouter: ERNIE (احتياطي)': { ai_languageModel: [[{ node: '6. المساعد الذكي', type: 'ai_languageModel', index: 1 }]] },
  'ذاكرة المحادثة': { ai_memory: [[{ node: '6. المساعد الذكي', type: 'ai_memory', index: 0 }]] },
  '6. المساعد الذكي': { main: m('7. التحقق من الرد', '7. التحقق من الرد') },
  '7. التحقق من الرد': { main: m('8. نوع الكتابة') },
  '8. نوع الكتابة': { main: m('سطر الطلبية', 'سطر التحويل', '9. تجهيز الإرسال') },
  'سطر الطلبية': { main: m('8أ. حفظ الطلبية') },
  '8أ. حفظ الطلبية': { main: m('9. تجهيز الإرسال') },
  'سطر التحويل': { main: m('8ب. تسجيل طلب التواصل') },
  '8ب. تسجيل طلب التواصل': { main: m('9. تجهيز الإرسال') },
  '9. تجهيز الإرسال': { main: m('10. إرسال الرد') },
};
const workflow = {
  name: 'بوت المتجر — مسنجر + Google Sheets', nodes, connections, pinData: {},
  settings: { executionOrder: 'v1', callerPolicy: 'workflowsFromSameOwner', saveDataSuccessExecution: 'all', saveDataErrorExecution: 'all', timezone: 'Africa/Algiers' },
  active: false,
};
fs.writeFileSync(path.join(__dirname, 'workflow.json'), JSON.stringify(workflow, null, 2));
console.log(`workflow.json: ${nodes.length} nodes`);
