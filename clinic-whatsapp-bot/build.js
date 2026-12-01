// يولّد ملف workflow.json الجاهز للاستيراد في n8n من ملفات src/
// التشغيل: node build.js
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const src = (f) => fs.readFileSync(path.join(__dirname, 'src', f), 'utf8');
const LIB = src('lib.js');
const withLib = (f) => LIB + '\n// ===== منطق العقدة =====\n' + src(f);

const P = "$('1. قراءة الرسالة').first().json";
const BASE = `https://sheets.googleapis.com/v4/spreadsheets/{{ ${P}.sheet_id }}`;
const id = () => crypto.randomUUID();
const RETRY = { retryOnFail: true, maxTries: 5, waitBetweenTries: 5000 };

const sheetsAuth = { authentication: 'predefinedCredentialType', nodeCredentialType: 'googleSheetsOAuth2Api' };
const httpGet = (url) => ({ method: 'GET', url: '=' + url, ...sheetsAuth, options: {} });
const httpJson = (method, url, body) => ({
  method, url: '=' + url, ...sheetsAuth,
  sendBody: true, specifyBody: 'json', jsonBody: '={{ JSON.stringify(' + body + ') }}', options: {},
});
const ifNode = (left, operator, right = '') => ({
  conditions: {
    options: { caseSensitive: true, leftValue: '', typeValidation: 'loose', version: 2 },
    conditions: [{ id: id(), leftValue: left, rightValue: right, operator }],
    combinator: 'and',
  },
  options: {},
});
const waSend = (to, body) => ({
  resource: 'message', operation: 'send', messageType: 'text',
  phoneNumberId: `={{ ${P}.phone_number_id }}`,
  recipientPhoneNumber: to, textBody: body, additionalFields: {},
});
const switchRule = (key, values) => ({
  conditions: {
    options: { caseSensitive: true, leftValue: '', typeValidation: 'loose', version: 2 },
    conditions: values.map((v) => ({ id: id(), leftValue: '={{ $json.action }}', rightValue: v, operator: { type: 'string', operation: 'equals' } })),
    combinator: 'or',
  },
  renameOutput: true, outputKey: key,
});

const nodes = [];
const add = (name, type, typeVersion, position, parameters, extra = {}) => {
  nodes.push({ parameters, id: id(), name, type, typeVersion, position, ...extra });
};

add('WhatsApp Trigger', 'n8n-nodes-base.whatsAppTrigger', 1, [0, 300],
  { updates: ['messages'], options: { messageStatusUpdates: [] } });

add('⚙️ إعدادات البوت', 'n8n-nodes-base.set', 3.4, [220, 300], {
  mode: 'manual',
  assignments: { assignments: [
    { id: id(), name: 'sheet_id', value: 'ضع_هنا_معرّف_ملف_Google_Sheets', type: 'string' },
    { id: id(), name: 'timezone', value: 'Africa/Algiers', type: 'string' },
  ] },
  includeOtherFields: true, options: {},
});

add('1. قراءة الرسالة', 'n8n-nodes-base.code', 2, [440, 300], { jsCode: src('n1_parse.js') });

add('رسالة غير مكتوبة؟', 'n8n-nodes-base.if', 2.2, [660, 300],
  ifNode('={{ $json.unsupported }}', { type: 'boolean', operation: 'true', singleValue: true }));

add('رد: نقرأ الرسائل المكتوبة فقط', 'n8n-nodes-base.whatsApp', 1.1, [880, 100],
  waSend(`={{ ${P}.phone }}`, 'عذراً 🙏 حالياً نستطيع قراءة الرسائل المكتوبة فقط. من فضلك اكتب طلبك في رسالة نصية.'),
  { onError: 'continueRegularOutput' });

add('2. قراءة Google Sheets', 'n8n-nodes-base.httpRequest', 4.2, [880, 400],
  httpGet(`${BASE}/values:batchGet?ranges=Settings!A:B&ranges=Services!A:C&ranges=Appointments!A:I&ranges=Conversations!A:E&valueRenderOption=FORMATTED_VALUE`),
  { ...RETRY, onError: 'continueErrorOutput' });

add('رد: عطل تقني', 'n8n-nodes-base.whatsApp', 1.1, [1100, 620],
  waSend(`={{ ${P}.phone }}`, 'عذراً 🙏 عندنا مشكل تقني مؤقت. من فضلك أعد إرسال رسالتك بعد قليل، أو اتصل بالعيادة مباشرة.'),
  { onError: 'continueRegularOutput' });

add('3. تجهيز السياق', 'n8n-nodes-base.code', 2, [1100, 400], { jsCode: withLib('n3_context.js') });

add('4. المساعد الذكي', '@n8n/n8n-nodes-langchain.chainLlm', 1.7, [1320, 400], {
  promptType: 'define',
  text: '={{ $json.prompt }}',
  messages: { messageValues: [{ type: 'SystemMessagePromptTemplate', message: src('system_prompt.txt') }] },
}, { onError: 'continueErrorOutput', retryOnFail: true, maxTries: 3, waitBetweenTries: 3000 });

add('Google Gemini', '@n8n/n8n-nodes-langchain.lmChatGoogleGemini', 1.1, [1320, 620], {
  modelName: 'models/gemini-3.1-flash-lite',
  options: { temperature: 0.3, maxOutputTokens: 1024 },
});

add('5. التحقق من الرد', 'n8n-nodes-base.code', 2, [1560, 400], { jsCode: withLib('n5_validate.js') });

add('6. نوع الإجراء', 'n8n-nodes-base.switch', 3.2, [1780, 400], {
  rules: { values: [
    switchRule('حجز أو تغيير', ['book', 'reschedule']),
    switchRule('إلغاء', ['cancel']),
    switchRule('تحويل لموظف', ['handoff']),
  ] },
  options: { fallbackOutput: 'extra', renameFallbackOutput: 'رد فقط' },
});

add('6أ. تسجيل الموعد', 'n8n-nodes-base.httpRequest', 4.2, [2000, 160],
  httpJson('POST', `${BASE}/values/Appointments!A:I:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`,
    '{ values: [ $json.append_values ] }'), { ...RETRY, onError: 'continueRegularOutput' });

add('6ب. إعادة قراءة المواعيد', 'n8n-nodes-base.httpRequest', 4.2, [2220, 160],
  httpGet(`${BASE}/values/Appointments!A:I?valueRenderOption=FORMATTED_VALUE`), { ...RETRY, onError: 'continueRegularOutput' });

add('7. فحص التعارض', 'n8n-nodes-base.code', 2, [2440, 160], { jsCode: withLib('n7_conflict.js') });

add('تحديثات مطلوبة؟', 'n8n-nodes-base.if', 2.2, [2660, 160],
  ifNode('={{ $json.status_updates.length }}', { type: 'number', operation: 'gt' }, 0));

add('8. تحديث حالة المواعيد', 'n8n-nodes-base.httpRequest', 4.2, [2880, 300],
  httpJson('POST', `${BASE}/values:batchUpdate`, "{ valueInputOption: 'RAW', data: $json.status_updates }"), { ...RETRY, onError: 'continueRegularOutput' });

add('6ج. تسجيل طلب التواصل', 'n8n-nodes-base.httpRequest', 4.2, [2000, 560],
  httpJson('POST', `${BASE}/values/Handoffs!A:F:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`,
    '{ values: [ $json.handoff_values ] }'), { ...RETRY, onError: 'continueRegularOutput' });

add('6د. إشعار الموظف', 'n8n-nodes-base.whatsApp', 1.1, [2220, 560],
  waSend("={{ $('5. التحقق من الرد').first().json.staff_phone }}", "={{ $('5. التحقق من الرد').first().json.staff_text }}"),
  { onError: 'continueRegularOutput' });

add('9. إرسال الرد', 'n8n-nodes-base.whatsApp', 1.1, [3100, 400],
  waSend(`={{ ${P}.phone }}`,
    "={{ $('7. فحص التعارض').isExecuted ? $('7. فحص التعارض').first().json.final_reply : $('5. التحقق من الرد').first().json.reply }}"),
  { onError: 'continueRegularOutput', retryOnFail: true, maxTries: 2, waitBetweenTries: 2000 });

add('10. حفظ المحادثة', 'n8n-nodes-base.code', 2, [3320, 400], { jsCode: withLib('n9_history.js') });

add('محادثة موجودة؟', 'n8n-nodes-base.if', 2.2, [3540, 400],
  ifNode('={{ $json.conv_row }}', { type: 'number', operation: 'gt' }, 0));

add('11أ. تحديث المحادثة', 'n8n-nodes-base.httpRequest', 4.2, [3760, 300],
  httpJson('PUT', `${BASE}/values/Conversations!A{{ $json.conv_row }}:E{{ $json.conv_row }}?valueInputOption=RAW`,
    '{ values: [ $json.row_values ] }'), { ...RETRY, onError: 'continueRegularOutput' });

add('11ب. محادثة جديدة', 'n8n-nodes-base.httpRequest', 4.2, [3760, 500],
  httpJson('POST', `${BASE}/values/Conversations!A:E:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`,
    '{ values: [ $json.row_values ] }'), { ...RETRY, onError: 'continueRegularOutput' });

const m = (...targets) => targets.map((t) => (t ? [{ node: t, type: 'main', index: 0 }] : []));
const connections = {
  'WhatsApp Trigger': { main: m('⚙️ إعدادات البوت') },
  '⚙️ إعدادات البوت': { main: m('1. قراءة الرسالة') },
  '1. قراءة الرسالة': { main: m('رسالة غير مكتوبة؟') },
  'رسالة غير مكتوبة؟': { main: m('رد: نقرأ الرسائل المكتوبة فقط', '2. قراءة Google Sheets') },
  '2. قراءة Google Sheets': { main: m('3. تجهيز السياق', 'رد: عطل تقني') },
  '3. تجهيز السياق': { main: m('4. المساعد الذكي') },
  '4. المساعد الذكي': { main: m('5. التحقق من الرد', '5. التحقق من الرد') },
  'Google Gemini': { ai_languageModel: [[{ node: '4. المساعد الذكي', type: 'ai_languageModel', index: 0 }]] },
  '5. التحقق من الرد': { main: m('6. نوع الإجراء') },
  '6. نوع الإجراء': { main: m('6أ. تسجيل الموعد', '8. تحديث حالة المواعيد', '6ج. تسجيل طلب التواصل', '9. إرسال الرد') },
  '6أ. تسجيل الموعد': { main: m('6ب. إعادة قراءة المواعيد') },
  '6ب. إعادة قراءة المواعيد': { main: m('7. فحص التعارض') },
  '7. فحص التعارض': { main: m('تحديثات مطلوبة؟') },
  'تحديثات مطلوبة؟': { main: m('8. تحديث حالة المواعيد', '9. إرسال الرد') },
  '8. تحديث حالة المواعيد': { main: m('9. إرسال الرد') },
  '6ج. تسجيل طلب التواصل': { main: m('6د. إشعار الموظف') },
  '6د. إشعار الموظف': { main: m('9. إرسال الرد') },
  '9. إرسال الرد': { main: m('10. حفظ المحادثة') },
  '10. حفظ المحادثة': { main: m('محادثة موجودة؟') },
  'محادثة موجودة؟': { main: m('11أ. تحديث المحادثة', '11ب. محادثة جديدة') },
};

const workflow = {
  name: 'بوت العيادة — واتساب + Google Sheets',
  nodes, connections, pinData: {},
  settings: { executionOrder: 'v1', saveDataSuccessExecution: 'all', saveDataErrorExecution: 'all' },
  active: false,
};
fs.writeFileSync(path.join(__dirname, 'workflow.json'), JSON.stringify(workflow, null, 2));
console.log(`workflow.json: ${nodes.length} nodes`);
