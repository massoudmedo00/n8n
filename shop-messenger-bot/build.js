// يولّد workflow.json لبوت المتجر (مسنجر + Google Sheets) من ملفات src/
// التشغيل: node build.js
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const src = (f) => fs.readFileSync(path.join(__dirname, 'src', f), 'utf8');
const LIB = src('lib.js');
const SHIM = src('state_shim.js');
const withLib = (f) => SHIM + LIB + '\n// ===== منطق العقدة =====\n' + src(f);
const id = () => crypto.randomUUID();

const CFG = "$('⚙️ الإعدادات').first().json";
const SHEET_ID = process.env.SHEET_ID || 'ضع_هنا_معرّف_جدول_المتجر';
const GS_CRED = { googleSheetsOAuth2Api: { id: 'BC3FY9IcPNZM2TDS', name: 'Google Sheets account' } };
const OR_CRED = { openRouterApi: { id: 'lpn3k8qKWoivFRiC', name: 'OpenRouter account' } };
const FB_CRED = process.env.FB_CRED_ID ? { facebookGraphApi: { id: process.env.FB_CRED_ID, name: process.env.FB_CRED_NAME } } : undefined;
const GEM_CRED = { googlePalmApi: { id: 'nDP8AZsGlxSV52hL', name: 'Google Gemini(PaLM) Api account' } };
const PG_CRED = { postgres: { id: 'kBeq8vZk2Dzn9TLO', name: 'Postgres account' } };
const TG_CRED = { telegramApi: { id: 'Ux98lZ0EkZT6gvo2', name: 'Telegram account' } };
const TG_CHAT = process.env.TG_CHAT || '';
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
// ===== دور الزبون (Postgres): رسائل نفس الزبون تتعالج وحدة بعد وحدة، والحالة محفوظة في القاعدة =====
// كي يكون الزبون راهو يتعالج، الرسالة تتحط في الصندوق وهذا التنفيذ يحبس؛ التنفيذ اللي راهو يخدم يكمل بيها من بعد
const DB_SQL = src('bot_db.sql');
const MSG_PARAMS = "={{ ((m) => [ String(m.psid || ''), m.next_job ? '' : JSON.stringify({ psid: m.psid, page_id: m.page_id || '', mid: m.mid || '', text: m.text || '', att_type: m.att_type || '', att_url: m.att_url || '', target_wf: m.target_wf || '' }) ])($('رسالة واحدة').first().json) }}";
// 1) نحطو الرسالة في الصندوق  2) نستناو 6 ثواني باش الزبون يكمل يكتب  3) ناخذو الدور ونجاوبو على كلش مرة وحدة
add('📥 استلام الرسالة', 'n8n-nodes-base.postgres', 2.6, [-220, 100], {
  operation: 'executeQuery', query: "SELECT ok FROM bot_put($1::text, NULLIF($2, '')::jsonb)",
  options: { queryReplacement: MSG_PARAMS },
}, { credentials: PG_CRED, onError: 'continueErrorOutput' });
add('⏳ نستناو يكمل', 'n8n-nodes-base.wait', 1.1, [-220, -60], { amount: "={{ $('رسالة واحدة').first().json.next_job ? 1 : 6 }}", unit: 'seconds' }, { webhookId: id() });
add('📥 دور الزبون', 'n8n-nodes-base.postgres', 2.6, [0, 100], {
  operation: 'executeQuery',
  query: "SELECT x.*, t.state FROM bot_take($1::text, NULL, 5) t, jsonb_to_record(t.msg) AS x(psid text, page_id text, mid text, text text, att_type text, att_url text, mids jsonb, batch int)",
  options: { queryReplacement: "={{ [ String($('رسالة واحدة').first().json.psid || '') ] }}" },
}, { credentials: PG_CRED, onError: 'continueErrorOutput' });
add('📥 دوري؟', 'n8n-nodes-base.if', 2.2, [220, 100], {
  conditions: { options: { caseSensitive: true, leftValue: '', typeValidation: 'loose', version: 2 },
    conditions: [{ id: id(), leftValue: '={{ $json.psid }}', rightValue: '', operator: { type: 'string', operation: 'notEmpty', singleValue: true } }],
    combinator: 'and' }, options: {},
});
add('🛠️ أول مرة؟', 'n8n-nodes-base.if', 2.2, [220, -60], {
  conditions: { options: { caseSensitive: true, leftValue: '', typeValidation: 'loose', version: 2 },
    conditions: [{ id: id(), leftValue: '={{ $runIndex < 1 }}', rightValue: '', operator: { type: 'boolean', operation: 'true', singleValue: true } }],
    combinator: 'and' }, options: {},
});
add('🛠️ تجهيز قاعدة البوت', 'n8n-nodes-base.postgres', 2.6, [440, -160], { operation: 'executeQuery', query: DB_SQL, options: {} }, { credentials: PG_CRED });
add('📥 بلا قفل', 'n8n-nodes-base.code', 2, [440, 40], {
  jsCode: "// القاعدة ما خدمتش: نعالجو الرسالة عادي (بلا قفل) باش الزبون ما يبقاش بلا رد\nconst m = $('رسالة واحدة').first().json;\nif (m.next_job || m.target_wf) return [];\nreturn [{ json: { ...m, state: {}, nolock: true } }];",
});
add('💾 حالة الزبون', 'n8n-nodes-base.code', 2, [4860, 620], { jsCode: src('save_state.js') });
add('🔓 نهاية الدور', 'n8n-nodes-base.postgres', 2.6, [5080, 620], {
  operation: 'executeQuery', query: 'SELECT more FROM bot_done($1::text, $2::jsonb)',
  options: { queryReplacement: '={{ [ $json.psid, $json.state ] }}' },
}, { credentials: PG_CRED, onError: 'continueRegularOutput' });
add('➡️ رسائل أخرى؟', 'n8n-nodes-base.if', 2.2, [5300, 620], {
  conditions: { options: { caseSensitive: true, leftValue: '', typeValidation: 'loose', version: 2 },
    conditions: [{ id: id(), leftValue: '={{ $json.more === true }}', rightValue: '', operator: { type: 'boolean', operation: 'true', singleValue: true } }],
    combinator: 'and' }, options: {},
});
add('➡️ الرسالة الجاية', 'n8n-nodes-base.code', 2, [5520, 540], {
  jsCode: "// الزبون بعث رسائل وحنا نخدمو: نبداو تنفيذ جديد ياخذهم\nreturn [{ json: { next_job: true, psid: $('💾 حالة الزبون').first().json.psid } }];",
});
add('➡️ نكملو', 'n8n-nodes-base.executeWorkflow', 1.2, [5740, 540], {
  source: 'database', workflowId: { __rl: true, value: '={{ $workflow.id }}', mode: 'id' },
  workflowInputs: { mappingMode: 'defineBelow', value: {}, matchingColumns: [], schema: [], attemptToConvertTypes: false, convertFieldsToString: true },
  mode: 'once', options: { waitForSubWorkflow: false },
});
add('⚙️ الإعدادات', 'n8n-nodes-base.set', 3.4, [220, 300], {
  mode: 'manual', includeOtherFields: true, options: {},
  assignments: { assignments: [
    { id: id(), name: 'sheet_id', value: SHEET_ID, type: 'string' },
    { id: id(), name: 'timezone', value: 'Africa/Algiers', type: 'string' },
    { id: id(), name: 'telegram_chat_id', value: TG_CHAT, type: 'string' },
  ] },
});
add('⌨️ جاري الكتابة', 'n8n-nodes-base.facebookGraphApi', 1, [440, 300],
  graphSend(`{ ${recipient(CFG + '.psid')}, sender_action: 'typing_on' }`), fb({ onError: 'continueRegularOutput' }));

// ===== الصوت والصور: نفرّغ الصوت ونوصف الصورة بـ Gemini قبل ما يقراهم المساعد =====
add('3. نوع المحتوى', 'n8n-nodes-base.code', 2, [440, 620], { jsCode: SHIM + [
  '// 3. نوع المحتوى: نص، صوت، صورة، ملصق، ولا ملف آخر',
  `const m = ${CFG};`,
  '// صفحة المحل مربوطة بزوج تطبيقات في ميطا → نفس الرسالة تجي مرتين (من ويبهوك المحل ومن ووركفلو العيادة).',
  '// ناخذو غير اللي جات من ويبهوك المحل مباشرة؛ النسخة اللي فيها target_wf جات من ووركفلو العيادة → نتجاهلوها.',
  '// إذا نحّيت تطبيق المحل من الصفحة وخليت غير تاع العيادة، بدّل ONLY_DIRECT لـ false.',
  'const ONLY_DIRECT = true;',
  'if (ONLY_DIRECT && m.target_wf) return [];',
  "let kind = 'text';",
  "if (m.att_type === 'audio' && m.att_url) kind = 'audio';",
  "else if (m.att_type === 'image' && m.att_url) kind = 'image';",
  "else if (m.att_type === 'sticker') kind = 'sticker';",
  "else if (m.att_type || !m.text) kind = 'other';",
  '// آخر رسالة بعثها البوت لهذا الزبون: تعاون تفريغ الفوكال يفهم على واش راهو يجاوب',
  "let LQ = {}; try { LQ = $getWorkflowStaticData('global').lastq || {}; } catch (e) { LQ = {}; }",
  "const last_q = String((LQ[m.psid] || {}).q || '').replace(/[\\n\\r'\\\\]+/g, ' ').slice(-200);",
  'return [{ json: { ...m, kind, last_q } }];',
].join('\n') });
add('صوت أم صورة؟', 'n8n-nodes-base.switch', 3.2, [660, 620], {
  rules: { values: [switchRule('صوت', 'kind', ['audio']), switchRule('صورة', 'kind', ['image'])] },
  options: { fallbackOutput: 'extra', renameFallbackOutput: 'نص' },
});
const download = { url: '={{ $json.att_url }}', options: { response: { response: { responseFormat: 'file' } }, timeout: 30000 } };
const AUDIO_SNIFF = "(((s) => s.substring(6, 10) === 'Z0eX' ? 'video/mp4' : (s.startsWith('//E') || s.startsWith('//F')) ? 'audio/aac' : s.startsWith('T2dnUw') ? 'audio/ogg' : s.startsWith('UklGR') ? 'audio/wav' : s.startsWith('SUQz') ? 'audio/mp3' : '')($('🔢 الصوت base64').item.json.b64 || '')) || ";
const gemini = (dl, mime, prompt, maxTok, model = 'gemini-3.5-flash-lite', b64 = '$json.b64') => ({
  method: 'POST', url: `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
  authentication: 'predefinedCredentialType', nodeCredentialType: 'googlePalmApi', sendBody: true, specifyBody: 'json',
  jsonBody: `={{ JSON.stringify({ contents: [{ parts: [ { inline_data: { mime_type: ${mime.startsWith('audio') ? AUDIO_SNIFF : ''}($('${dl}').item.binary && $('${dl}').item.binary.data && $('${dl}').item.binary.data.mimeType) || '${mime}', data: ${b64} } }, { text: '${prompt}' } ] }], generationConfig: { temperature: 0, maxOutputTokens: ${maxTok} } }) }}`,
  options: { timeout: 25000 },
});
const geminiOut = () => ({ assignments: { assignments: [
  { id: id(), name: 'content', type: 'object', value: "={{ { parts: [ { text: ((($json.candidates || [])[0] || {}).content || { parts: [] }).parts.map(p => p.text || '').join(' ').trim() } ] } }}" },
  { id: id(), name: 'error', type: 'string', value: "={{ $json.error ? String($json.error.message || $json.error) : '' }}" },
] }, options: {} });
const SOFT = { onError: 'continueRegularOutput' };
add('⬇️ تحميل الصوت', 'n8n-nodes-base.httpRequest', 4.2, [880, 760], download, SOFT);
add('🔢 الصوت base64', 'n8n-nodes-base.extractFromFile', 1.1, [1100, 760], { operation: 'binaryToPropery', destinationKey: 'b64', options: {} }, SOFT);
const AUDIO_PROMPT = "أنت تفرّغ رسائل صوتية (فوكال) لزبائن جزائريين يشريو صبابط وملابس رجالية من متجر على مسنجر. الكلام دارجة جزائرية وبزاف المرات مخلوط بالفرنسية. القواعد: 1) اكتب واش قال الزبون بالضبط كيما نطقو، بلا ترجمة بلا شرح بلا تصحيح وبلا ما تزيد حتى كلمة. 2) الدارجة اكتبها بالحروف العربية، والكلمات الفرنسية اكتبها بالحروف اللاتينية كيما تتنطق (taille, pointure, couleur, marron, noir, blanc, livraison, bureau, domicile, cest bon, daccord, ouais, confirmer, commande, prix). 3) الأرقام اكتبها بالأرقام: المقاسات (ربعين=40، واحد و ربعين=41، زوج و ربعين=42، quarante-trois=43)، ورقم الهاتف 10 أرقام ملصقين (0555123456). 4) كلمات تتكرر في هذي الرسائل: صباط، سنيكرز، سروال، تيشورت، هودي، جاكيت، مقاس، طاي، لون، بني، قهوي، أبيض، أكحل، الولاية، البلدية، المكتب، الدار، ناكد، أكّدها، واه، إيه، لالا، صاي، صحيت، يعطيك الصحة، بالفوكال، شحال، الطوطال، التوصيل، وأسماء الولايات (الجزائر، وهران، سطيف، باتنة، البليدة...). 5) إذا كلمة ما سمعتهاش مليح اختار الأقرب للسياق تاع شراء صبابط وملابس؛ وإذا ما فهمت والو اكتب [غير واضح]. ' + ($('3. نوع المحتوى').item.json.last_q ? ' للسياق، آخر رسالة بعثها البايع قبل هذا الفوكال: «' + $('3. نوع المحتوى').item.json.last_q + '»' : '') + ' اكتب النص برك.";
add('Gemini: تفريغ الصوت', 'n8n-nodes-base.httpRequest', 4.2, [1320, 760],
  { ...gemini('⬇️ تحميل الصوت', 'audio/ogg', AUDIO_PROMPT, 2048, 'gemini-3.5-flash'), options: { timeout: 40000 } },
  { credentials: GEM_CRED, ...SOFT });
// Gemini 3.5 ساعات يرجع 503 (ضغط) → نعاودو فوراً بجيل آخر (2.5، أقل ضغط) باش الصوت والصورة ما يضيعوش
const failed = (n) => ({ conditions: { options: { caseSensitive: true, leftValue: '', typeValidation: 'loose', version: 2 },
  conditions: [{ id: id(), leftValue: '={{ !!$json.error || !(($json.candidates || [])[0] || {}).content }}', rightValue: '', operator: { type: 'boolean', operation: 'true', singleValue: true } }],
  combinator: 'and' }, options: {} });
const IMAGE_PROMPT = 'الزبون بعث هذه الصورة لمتجر صبابط وملابس. صف بالعربية في سطرين: نوع القطعة بالضبط (صباط رياضي/كلاسيك/بوط/صندالة، تيشورت، قميص، سروال جين، جاكيت، هودي، بدلة...)، وإذا كانت لبسة نسائية قولها، اللون، الستيل، وأي رمز منتج (مثل S01) ولا ماركة ولا مقاس ولا سعر مكتوب. إذا كانت لقطة شاشة لمنشور فاكتب أهم ما فيها.';
add('الصوت فشل؟', 'n8n-nodes-base.if', 2.2, [1430, 860], failed());
add('Gemini احتياطي: الصوت', 'n8n-nodes-base.httpRequest', 4.2, [1430, 700],
  gemini('⬇️ تحميل الصوت', 'audio/ogg', AUDIO_PROMPT, 1200, 'gemini-3.5-flash-lite', "$('🔢 الصوت base64').item.json.b64"), { credentials: GEM_CRED, ...SOFT });
add('🎤 تفريغ الصوت', 'n8n-nodes-base.set', 3.4, [1540, 760], geminiOut());
add('⬇️ تحميل الصورة', 'n8n-nodes-base.httpRequest', 4.2, [880, 960], download, SOFT);
add('🔢 الصورة base64', 'n8n-nodes-base.extractFromFile', 1.1, [1100, 960], { operation: 'binaryToPropery', destinationKey: 'b64', options: {} }, SOFT);
add('Gemini: قراءة الصورة', 'n8n-nodes-base.httpRequest', 4.2, [1320, 960],
  gemini('⬇️ تحميل الصورة', 'image/jpeg', 'الزبون بعث هذه الصورة لمتجر إلكتروني. صف المنتج اللي فيها بالعربية في سطرين: نوعه، لونه، وأي اسم أو ماركة أو سعر مكتوب. إذا كانت لقطة شاشة لمنشور أو إعلان فاكتب أهم ما فيها.', 300),
  { credentials: GEM_CRED, ...SOFT });
add('الصورة فشلت؟', 'n8n-nodes-base.if', 2.2, [1430, 1060], failed());
add('Gemini احتياطي: الصورة', 'n8n-nodes-base.httpRequest', 4.2, [1430, 900],
  gemini('⬇️ تحميل الصورة', 'image/jpeg', IMAGE_PROMPT, 300, 'gemini-3.1-flash-lite', "$('🔢 الصورة base64').item.json.b64"), { credentials: GEM_CRED, ...SOFT });
add('🖼️ قراءة الصورة', 'n8n-nodes-base.set', 3.4, [1540, 960], geminiOut());
add('4. نص الرسالة', 'n8n-nodes-base.code', 2, [1760, 620], { jsCode: SHIM + src('msg_text.js') });
const reads = [['قراءة إعدادات المتجر', 'Store'], ['قراءة المنتجات', 'Products'], ['قراءة أسعار التوصيل', 'Delivery'], ['قراءة الطلبيات', 'Orders']];
reads.forEach(([n, t], i) => add(n, 'n8n-nodes-base.googleSheets', 4.5, [1980 + i * 220, 620], sheetsRead(t),
  // alwaysOutputData غير للطلبيات (جدول ممكن يكون فارغ). مع الخطأ يخرج الفرعين → السياق يوقف (انظر context.js)
  { credentials: GS_CRED, ...RETRY, executeOnce: true, ...(t === 'Orders' ? { alwaysOutputData: true } : {}), onError: 'continueErrorOutput' }));
add('رد: عطل تقني', 'n8n-nodes-base.facebookGraphApi', 1, [1100, 560],
  graphSend(`{ ${recipient(CFG + '.psid')}, messaging_type: 'RESPONSE', message: JSON.stringify({ text: 'سمحلي 🙏 عندنا مشكل تقني صغير. عاود ابعثلي رسالتك بعد شوية.' }) }`),
  fb({ executeOnce: true, onError: 'continueRegularOutput' }));
add('5. تجهيز السياق', 'n8n-nodes-base.code', 2, [1540, 300], { jsCode: withLib('context.js') });
add('6. المساعد الذكي', '@n8n/n8n-nodes-langchain.agent', 3.1, [1760, 300], {
  promptType: 'define', text: '={{ $json.user_text }}', hasOutputParser: false, needsFallback: true,
  options: { systemMessage: '=' + src('system_prompt.txt') + '\n\n{{ $json.context }}' },
}, { onError: 'continueErrorOutput', retryOnFail: true, maxTries: 2, waitBetweenTries: 2000 });
add('Gemini (أساسي)', '@n8n/n8n-nodes-langchain.lmChatGoogleGemini', 1, [1700, 540], {
  // 3.5 Flash يفهم المحادثة خير من Lite (ما يبدّلش المقاس، يتذكر واش قال الزبون)؛ يفكر قبل ما يجاوب → حد التوكنز أكبر
  modelName: 'models/gemini-3.5-flash', options: { temperature: 0.4, maxOutputTokens: 4096 },
}, { credentials: GEM_CRED });
// الاحتياطي: نموذج Gemini آخر (يهدر دارجة ويرجع JSON، عكس Nemotron اللي كان يرد بلهجة أخرى وبلا طلبيات)
add('Gemini Lite (احتياطي)', '@n8n/n8n-nodes-langchain.lmChatGoogleGemini', 1, [2020, 540], {
  modelName: 'models/gemini-3.5-flash-lite', options: { temperature: 0.4, maxOutputTokens: 700 },
}, { credentials: GEM_CRED });
// ذاكرة المحادثة في Postgres الداخلي تاع n8n (ما تتمسحش كي n8n يعاود يقلع، وتخدم مع وضع queue)
add('Postgres Chat Memory', '@n8n/n8n-nodes-langchain.memoryPostgresChat', 1.4, [1860, 540], {
  sessionIdType: 'customKey', sessionKey: `={{ 'shop_' + ${CFG}.psid }}`, tableName: 'n8n_chat_histories', contextWindowLength: 30,
}, { credentials: PG_CRED });
add('7. التحقق من الرد', 'n8n-nodes-base.code', 2, [2000, 300], { jsCode: withLib('validate.js') });
add('🛡️ حارس الردود', 'n8n-nodes-base.code', 2, [2000, 520], { jsCode: src('guard.js') });
add('8. نوع الكتابة', 'n8n-nodes-base.switch', 3.2, [2220, 300], {
  rules: { values: [switchRule('طلبية', 'write', ['order']), switchRule('تحويل للمسؤول', 'write', ['handoff'])] },
  options: { fallbackOutput: 'extra', renameFallbackOutput: 'بلا كتابة' },
});
add('سطر الطلبية', 'n8n-nodes-base.code', 2, [2440, 160], { jsCode: 'return [{ json: $input.first().json.row }];' });
add('8أ. حفظ الطلبية', 'n8n-nodes-base.googleSheets', 4.5, [2660, 160], {
  resource: 'sheet', operation: 'appendOrUpdate', documentId: doc, sheetName: tab('Orders'),
  columns: { mappingMode: 'autoMapInputData', value: {}, matchingColumns: ['رقم_الطلبية'], schema: [] },
  options: { cellFormat: 'RAW', handlingExtraData: 'ignoreIt' },
}, { credentials: GS_CRED, onError: 'continueRegularOutput' });
add('سطر التحويل', 'n8n-nodes-base.code', 2, [2440, 320], { jsCode: 'return [{ json: $input.first().json.row }];' });
add('8ب. تسجيل طلب التواصل', 'n8n-nodes-base.googleSheets', 4.5, [2660, 320], {
  resource: 'sheet', operation: 'append', documentId: doc, sheetName: tab('Handoffs'),
  columns: { mappingMode: 'autoMapInputData', value: {}, matchingColumns: [], schema: [] },
  options: { cellFormat: 'RAW', useAppend: true, handlingExtraData: 'ignoreIt' },
}, { credentials: GS_CRED, onError: 'continueRegularOutput' });
// حدّ Google Sheets (429/quota): نستناو 20 ثانية ونعاودو حتى 3 مرات، باش الطلبية ما تضيعش
// (retryOnFail ما يخدمش مع onError=continue لأن الخطأ يتبلع)
const QUOTA_RE = '/too many requests|quota|rate.?limit|\\b429\\b/i';
const retryLoops = {};
function quotaRetry(writeNode, label, refeedCode, [x, y]) {
  const chk = `⏳ ${label}: خطأ حدّ؟`, iff = `⏳ ${label}: نعاود؟`, wait = `⏳ ${label}: نستناو 20 ثانية`, refeed = `⏳ ${label}: نفس البيانات`;
  add(chk, 'n8n-nodes-base.code', 2, [x, y + 140], {
    jsCode: `const errs = $input.all().map((i) => String((i.json && i.json.error && (i.json.error.message || i.json.error)) || '')).filter(Boolean);\nreturn [{ json: { retry: errs.some((e) => ${QUOTA_RE}.test(e)), error: errs[0] || '' } }];`,
  });
  add(iff, 'n8n-nodes-base.if', 2.2, [x + 180, y + 140], {
    conditions: { options: { caseSensitive: true, leftValue: '', typeValidation: 'loose', version: 2 },
      conditions: [{ id: id(), leftValue: '={{ $json.retry && $runIndex < 3 }}', rightValue: '', operator: { type: 'boolean', operation: 'true', singleValue: true } }],
      combinator: 'and' }, options: {},
  });
  add(wait, 'n8n-nodes-base.wait', 1.1, [x + 360, y + 260], { amount: 20, unit: 'seconds' }, { webhookId: id() });
  add(refeed, 'n8n-nodes-base.code', 2, [x + 540, y + 260], { jsCode: refeedCode });
  retryLoops[writeNode] = { [writeNode]: [chk], [chk]: [iff], [iff]: [wait, '9. تجهيز الإرسال'], [wait]: [refeed], [refeed]: [writeNode] };
}
quotaRetry('8أ. حفظ الطلبية', 'طلبية', "return [{ json: $('7. التحقق من الرد').first().json.row }];", [2660, 160]);
quotaRetry('8ب. تسجيل طلب التواصل', 'تواصل', "return [{ json: $('7. التحقق من الرد').first().json.row }];", [2660, 520]);
add('9. تجهيز الإرسال', 'n8n-nodes-base.code', 2, [2880, 300], { jsCode: SHIM + src('send_prep.js') });
add('10. إرسال الرد', 'n8n-nodes-base.facebookGraphApi', 1, [3100, 300],
  graphSend(`{ ${recipient('$json.psid')}, messaging_type: 'RESPONSE', message: JSON.stringify({ text: $json.final_text }) }`),
  fb({ retryOnFail: true, maxTries: 3, waitBetweenTries: 2000, onError: 'continueRegularOutput' }));

// ===== رسالة ورا رسالة: "راهو يكتب" + مهلة على قد طول الرسالة، ومن بعد الرسالة الجاية =====
const P9 = "$('9. تجهيز الإرسال').first().json";
for (const [k, x, label] of [[2, 3320, '10ب'], [3, 3540, '10ج']]) {
  add(`رسالة ${k}؟`, 'n8n-nodes-base.if', 2.2, [x, 60], {
    conditions: { options: { caseSensitive: true, leftValue: '', typeValidation: 'loose', version: 2 },
      conditions: [{ id: id(), leftValue: `={{ ${P9}.part${k} }}`, rightValue: '', operator: { type: 'string', operation: 'notEmpty', singleValue: true } }],
      combinator: 'and' }, options: {},
  });
  add(`⌨️ يكتب ${k}`, 'n8n-nodes-base.facebookGraphApi', 1, [x, -100],
    graphSend(`{ ${recipient(P9 + '.psid')}, sender_action: 'typing_on' }`), fb({ onError: 'continueRegularOutput' }));
  add(`⏳ مهلة ${k}`, 'n8n-nodes-base.wait', 1.1, [x, -260], { amount: `={{ ${P9}.wait${k} }}`, unit: 'seconds' }, { webhookId: id() });
  add(`${label}. الرسالة ${k}`, 'n8n-nodes-base.facebookGraphApi', 1, [x, -420],
    graphSend(`{ ${recipient(P9 + '.psid')}, messaging_type: 'RESPONSE', message: JSON.stringify({ text: ${P9}.part${k} }) }`),
    fb({ retryOnFail: true, maxTries: 2, waitBetweenTries: 1500, onError: 'continueRegularOutput' }));
}
add('صورة المنتج؟', 'n8n-nodes-base.if', 2.2, [3320, 300], {
  conditions: { options: { caseSensitive: true, leftValue: '', typeValidation: 'loose', version: 2 },
    conditions: [{ id: id(), leftValue: "={{ $('9. تجهيز الإرسال').first().json.image_url }}", rightValue: '', operator: { type: 'string', operation: 'notEmpty', singleValue: true } }],
    combinator: 'and' }, options: {},
});
add('11. إرسال صورة المنتج', 'n8n-nodes-base.facebookGraphApi', 1, [3540, 220],
  graphSend(`{ ${recipient("$('9. تجهيز الإرسال').first().json.psid")}, messaging_type: 'RESPONSE', message: JSON.stringify({ attachment: { type: 'image', payload: { url: $('9. تجهيز الإرسال').first().json.image_url, is_reusable: true } } }) }`),
  fb({ onError: 'continueRegularOutput' }));
// ===== رد صوتي (كي الزبون يبعث فويس) =====
// الصوت ياخذ ~45 ثانية: نديروه في تنفيذ وحدو (ما نستناوش)، باش الرسالة الجاية تلقى ذاكرة الطلبية محفوظة
const SP = "$('رسالة واحدة').first().json";
add('رد صوتي؟', 'n8n-nodes-base.if', 2.2, [3760, 300], {
  conditions: { options: { caseSensitive: true, leftValue: '', typeValidation: 'loose', version: 2 },
    conditions: [{ id: id(), leftValue: "={{ $('9. تجهيز الإرسال').first().json.voice }}", rightValue: '', operator: { type: 'boolean', operation: 'true', singleValue: true } }],
    combinator: 'and' }, options: {},
});
add('🔊 مهمة الصوت', 'n8n-nodes-base.code', 2, [3980, 440], {
  jsCode: "// نبعثو نص الرد لتنفيذ آخر يحوّلو لصوت ويبعثو (بلا ما نستناوه)\nconst p = $('9. تجهيز الإرسال').first().json;\nreturn [{ json: { tts_job: true, psid: p.psid, tts_text: p.tts_text } }];",
});
add('🔊 صوت في الخلفية', 'n8n-nodes-base.executeWorkflow', 1.2, [4200, 440], {
  source: 'database', workflowId: { __rl: true, value: '={{ $workflow.id }}', mode: 'id' },
  workflowInputs: { mappingMode: 'defineBelow', value: {}, matchingColumns: [], schema: [], attemptToConvertTypes: false, convertFieldsToString: true },
  mode: 'once', options: { waitForSubWorkflow: false },
});
add('🔊 مهمة صوت؟', 'n8n-nodes-base.if', 2.2, [0, 520], {
  conditions: { options: { caseSensitive: true, leftValue: '', typeValidation: 'loose', version: 2 },
    conditions: [{ id: id(), leftValue: '={{ $json.tts_job }}', rightValue: '', operator: { type: 'boolean', operation: 'true', singleValue: true } }],
    combinator: 'and' }, options: {},
});
add('🔊 تحويل الرد لصوت', 'n8n-nodes-base.httpRequest', 4.2, [3980, 220], {
  method: 'POST', url: 'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-preview-tts:generateContent',
  authentication: 'predefinedCredentialType', nodeCredentialType: 'googlePalmApi',
  sendBody: true, specifyBody: 'json',
  jsonBody: `={{ JSON.stringify({ contents: [{ parts: [{ text: ${SP}.tts_text }] }], generationConfig: { responseModalities: ['AUDIO'], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Kore' } } } } }) }}`,
  options: { timeout: 45000 },
}, { credentials: GEM_CRED, onError: 'continueRegularOutput' });
add('🔊 ملف الصوت', 'n8n-nodes-base.code', 2, [4200, 220], { jsCode: src('tts_wav.js') });
add('🔊 WAV', 'n8n-nodes-base.convertToFile', 1.1, [4420, 220], {
  operation: 'toBinary', sourceProperty: 'wav_b64', binaryPropertyName: 'data', options: { fileName: 'reply.wav', mimeType: 'audio/wav' },
});
add('🔊 إرسال الصوت', 'n8n-nodes-base.facebookGraphApi', 1, [4640, 220], {
  ...graphSend(`{ ${recipient(SP + '.psid')}, messaging_type: 'RESPONSE', message: JSON.stringify({ attachment: { type: 'audio', payload: { is_reusable: false } } }) }`),
  sendBinaryData: true, binaryPropertyName: 'filedata:data',
}, fb({ onError: 'continueRegularOutput' }));
add('إشعار التاجر؟', 'n8n-nodes-base.if', 2.2, [3100, 520], {
  conditions: { options: { caseSensitive: true, leftValue: '', typeValidation: 'loose', version: 2 },
    conditions: [{ id: id(), leftValue: '={{ $json.notify_text }}', rightValue: '', operator: { type: 'string', operation: 'notEmpty', singleValue: true } }],
    combinator: 'and' }, options: {},
});
add('🔔 إشعار التاجر (تيليغرام)', 'n8n-nodes-base.telegram', 1.2, [3320, 520], {
  resource: 'message', operation: 'sendMessage', chatId: '={{ $json.chat_id }}', text: '={{ $json.notify_text }}',
  additionalFields: { appendAttribution: false },
}, { credentials: TG_CRED, retryOnFail: true, maxTries: 3, waitBetweenTries: 3000, onError: 'continueRegularOutput' });

const m = (...targets) => targets.map((t) => (t ? [{ node: t, type: 'main', index: 0 }] : []));
const connections = {
  'Webhook: تحقق فيسبوك (GET)': { main: m('🔑 رمز التحقق') },
  '🔑 رمز التحقق': { main: m('الرمز صحيح؟') },
  'الرمز صحيح؟': { main: m('رد: hub.challenge', 'رد: رمز خاطئ (403)') },
  'Webhook: رسائل مسنجر (POST)': { main: m('1. فرز الرسائل') },
  '1. فرز الرسائل': { main: m('2. معالجة كل رسالة') },
  'رسالة واحدة': { main: m('🔊 مهمة صوت؟') },
  '🔊 مهمة صوت؟': { main: m('🔊 تحويل الرد لصوت', '📥 استلام الرسالة') },
  '📥 استلام الرسالة': { main: m('⏳ نستناو يكمل', '🛠️ أول مرة؟') },
  '⏳ نستناو يكمل': { main: m('📥 دور الزبون') },
  // خطأ هنا يرجع لـ«أول مرة؟» (ماشي مباشرة لـ«بلا قفل»): مسار قصير من المخرج 2 يخلي $('📥 دور الزبون').first() يقرا المخرج الفارغ
  '📥 دور الزبون': { main: m('📥 دوري؟', '🛠️ أول مرة؟') },
  '📥 دوري؟': { main: m('⚙️ الإعدادات') },
  '🛠️ أول مرة؟': { main: m('🛠️ تجهيز قاعدة البوت', '📥 بلا قفل') },
  '🛠️ تجهيز قاعدة البوت': { main: m('📥 استلام الرسالة') },
  '📥 بلا قفل': { main: m('⚙️ الإعدادات') },
  'رد: عطل تقني': { main: m('💾 حالة الزبون') },
  '💾 حالة الزبون': { main: m('🔓 نهاية الدور') },
  '🔓 نهاية الدور': { main: m('➡️ رسائل أخرى؟') },
  '➡️ رسائل أخرى؟': { main: m('➡️ الرسالة الجاية') },
  '➡️ الرسالة الجاية': { main: m('➡️ نكملو') },
  '⚙️ الإعدادات': { main: m('⌨️ جاري الكتابة') },
  '⌨️ جاري الكتابة': { main: m('3. نوع المحتوى') },
  '3. نوع المحتوى': { main: m('صوت أم صورة؟') },
  'صوت أم صورة؟': { main: m('⬇️ تحميل الصوت', '⬇️ تحميل الصورة', '4. نص الرسالة') },
  '⬇️ تحميل الصوت': { main: m('🔢 الصوت base64') },
  '🔢 الصوت base64': { main: m('Gemini: تفريغ الصوت') },
  'Gemini: تفريغ الصوت': { main: m('الصوت فشل؟') },
  'الصوت فشل؟': { main: m('Gemini احتياطي: الصوت', '🎤 تفريغ الصوت') },
  'Gemini احتياطي: الصوت': { main: m('🎤 تفريغ الصوت') },
  '🎤 تفريغ الصوت': { main: m('4. نص الرسالة') },
  '⬇️ تحميل الصورة': { main: m('🔢 الصورة base64') },
  '🔢 الصورة base64': { main: m('Gemini: قراءة الصورة') },
  'Gemini: قراءة الصورة': { main: m('الصورة فشلت؟') },
  'الصورة فشلت؟': { main: m('Gemini احتياطي: الصورة', '🖼️ قراءة الصورة') },
  'Gemini احتياطي: الصورة': { main: m('🖼️ قراءة الصورة') },
  '🖼️ قراءة الصورة': { main: m('4. نص الرسالة') },
  '4. نص الرسالة': { main: m('قراءة إعدادات المتجر') },
  'قراءة إعدادات المتجر': { main: m('قراءة المنتجات', 'رد: عطل تقني') },
  'قراءة المنتجات': { main: m('قراءة أسعار التوصيل', 'رد: عطل تقني') },
  'قراءة أسعار التوصيل': { main: m('قراءة الطلبيات', 'رد: عطل تقني') },
  'قراءة الطلبيات': { main: m('5. تجهيز السياق', 'رد: عطل تقني') },
  '5. تجهيز السياق': { main: m('6. المساعد الذكي') },
  'Gemini (أساسي)': { ai_languageModel: [[{ node: '6. المساعد الذكي', type: 'ai_languageModel', index: 0 }]] },
  'Gemini Lite (احتياطي)': { ai_languageModel: [[{ node: '6. المساعد الذكي', type: 'ai_languageModel', index: 1 }]] },
  'Postgres Chat Memory': { ai_memory: [[{ node: '6. المساعد الذكي', type: 'ai_memory', index: 0 }]] },
  '6. المساعد الذكي': { main: m('7. التحقق من الرد', '7. التحقق من الرد') },
  '7. التحقق من الرد': { main: m('🛡️ حارس الردود') },
  '🛡️ حارس الردود': { main: m('8. نوع الكتابة') },
  '8. نوع الكتابة': { main: m('سطر الطلبية', 'سطر التحويل', '9. تجهيز الإرسال') },
  'سطر الطلبية': { main: m('8أ. حفظ الطلبية') },
  'سطر التحويل': { main: m('8ب. تسجيل طلب التواصل') },
  '9. تجهيز الإرسال': { main: [[{ node: '10. إرسال الرد', type: 'main', index: 0 }, { node: 'إشعار التاجر؟', type: 'main', index: 0 }]] },
  '10. إرسال الرد': { main: m('رسالة 2؟') },
  'رسالة 2؟': { main: m('⌨️ يكتب 2', 'صورة المنتج؟') },
  '⌨️ يكتب 2': { main: m('⏳ مهلة 2') },
  '⏳ مهلة 2': { main: m('10ب. الرسالة 2') },
  '10ب. الرسالة 2': { main: m('رسالة 3؟') },
  'رسالة 3؟': { main: m('⌨️ يكتب 3', 'صورة المنتج؟') },
  '⌨️ يكتب 3': { main: m('⏳ مهلة 3') },
  '⏳ مهلة 3': { main: m('10ج. الرسالة 3') },
  '10ج. الرسالة 3': { main: m('صورة المنتج؟') },
  'صورة المنتج؟': { main: m('11. إرسال صورة المنتج', 'رد صوتي؟') },
  '11. إرسال صورة المنتج': { main: m('رد صوتي؟') },
  'رد صوتي؟': { main: m('🔊 مهمة الصوت', '💾 حالة الزبون') },
  '🔊 مهمة الصوت': { main: m('🔊 صوت في الخلفية') },
  '🔊 صوت في الخلفية': { main: m('💾 حالة الزبون') },
  '🔊 تحويل الرد لصوت': { main: m('🔊 ملف الصوت') },
  '🔊 ملف الصوت': { main: m('🔊 WAV') },
  '🔊 WAV': { main: m('🔊 إرسال الصوت') },
  'إشعار التاجر؟': { main: m('🔔 إشعار التاجر (تيليغرام)') },
};
for (const loop of Object.values(retryLoops)) for (const [k, v] of Object.entries(loop)) connections[k] = { main: m(...v) };
// المساعد وما بعدو في نفس سطر القراءات (بعد مرحلة الصوت والصور)
const SHIFT = ['رد: عطل تقني', '5. تجهيز السياق', '6. المساعد الذكي', 'OpenRouter: Nemotron Ultra (أساسي)', 'OpenRouter: ERNIE (احتياطي)', 'Postgres Chat Memory',
  '7. التحقق من الرد', '🛡️ حارس الردود', '8. نوع الكتابة', 'سطر الطلبية', '8أ. حفظ الطلبية', 'سطر التحويل', '8ب. تسجيل طلب التواصل', '9. تجهيز الإرسال', 'رسالة 2؟', '⌨️ يكتب 2', '⏳ مهلة 2', '10ب. الرسالة 2', 'رسالة 3؟', '⌨️ يكتب 3', '⏳ مهلة 3', '10ج. الرسالة 3', ...Object.values(retryLoops).flatMap((l) => Object.keys(l).filter((k) => k.startsWith('⏳'))), '10. إرسال الرد',
  'صورة المنتج؟', '11. إرسال صورة المنتج', 'رد صوتي؟', '🔊 مهمة الصوت', '🔊 صوت في الخلفية', '🔊 تحويل الرد لصوت', '🔊 ملف الصوت', '🔊 WAV', '🔊 إرسال الصوت', 'إشعار التاجر؟', '🔔 إشعار التاجر (تيليغرام)'];
for (const n of nodes) if (SHIFT.includes(n.name)) n.position = [n.position[0] + 1320, n.position[1] + 320];
const rd = nodes.find((n) => n.name === 'رد: عطل تقني'); rd.position = [2420, 860];

const workflow = {
  name: 'بوت المتجر — مسنجر + Google Sheets', nodes, connections, pinData: {},
  settings: { executionOrder: 'v1', callerPolicy: 'workflowsFromSameOwner', saveDataSuccessExecution: 'all', saveDataErrorExecution: 'all', timezone: 'Africa/Algiers' },
  active: false,
};
fs.writeFileSync(path.join(__dirname, 'workflow.json'), JSON.stringify(workflow, null, 2));
console.log(`workflow.json: ${nodes.length} nodes`);
