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
// كل رسالة يبعثها البوت فيها metadata: 'bot' → فيسبوك يرجعها في الـ echo، هكا نفرقو بين ردود البوت وردود صاحب المتجر بيدو
const graphSend = (paramsExpr) => ({
  hostUrl: 'graph.facebook.com', httpRequestMethod: 'POST', graphApiVersion: 'v23.0',
  node: 'me', edge: 'messages', options: { queryParametersJson: '={{ JSON.stringify(' + paramsExpr.replace(/message: JSON\.stringify\(\{ /g, "message: JSON.stringify({ metadata: 'bot', ") + ') }}' },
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
add('🗂️ رسالة من الصفحة؟', 'n8n-nodes-base.if', 2.2, [-570, 340], {
  conditions: { options: { caseSensitive: true, leftValue: '', typeValidation: 'loose', version: 2 },
    conditions: [{ id: id(), leftValue: '={{ $json.echo }}', rightValue: '', operator: { type: 'string', operation: 'notEmpty', singleValue: true } }],
    combinator: 'and' }, options: {},
});
add('🗂️ نسجلو رسالة الصفحة', 'n8n-nodes-base.postgres', 2.6, [-350, 340], {
  operation: 'executeQuery', query: 'INSERT INTO bot_msgs (mid, psid, by, text, app) VALUES ($1, $2, $3, $4, $5) ON CONFLICT (mid) DO NOTHING',
  options: { queryReplacement: '={{ [ $json.mid, $json.psid, $json.echo, $json.text, $json.app ] }}' },
}, { credentials: PG_CRED, onError: 'continueRegularOutput' });
add('2. معالجة كل رسالة', 'n8n-nodes-base.executeWorkflow', 1.2, [-460, 160], {
  source: 'database', workflowId: { __rl: true, value: '={{ $workflow.id }}', mode: 'id' },
  workflowInputs: { mappingMode: 'defineBelow', value: {}, matchingColumns: [], schema: [], attemptToConvertTypes: false, convertFieldsToString: true },
  mode: 'each', options: { waitForSubWorkflow: false },
});

add('رسالة واحدة', 'n8n-nodes-base.executeWorkflowTrigger', 1.1, [0, 300], { inputSource: 'passthrough' });
// ===== دور الزبون (Postgres): رسائل نفس الزبون تتعالج وحدة بعد وحدة، والحالة محفوظة في القاعدة =====
// كي يكون الزبون راهو يتعالج، الرسالة تتحط في الصندوق وهذا التنفيذ يحبس؛ التنفيذ اللي راهو يخدم يكمل بيها من بعد
const DB_SQL = src('bot_db.sql');
const MSG_PARAMS = "={{ ((m) => [ String(m.psid || ''), m.next_job ? '' : JSON.stringify({ psid: m.psid, page_id: m.page_id || '', mid: m.mid || '', text: m.text || '', att_type: m.att_type || '', att_url: m.att_url || '', reply_to: m.reply_to || '', reaction: m.reaction || '', target_wf: m.target_wf || '' }) ])($('رسالة واحدة').first().json) }}";
// 1) نحطو الرسالة في الصندوق  2) نستناو 6 ثواني باش الزبون يكمل يكتب  3) ناخذو الدور ونجاوبو على كلش مرة وحدة
add('📥 استلام الرسالة', 'n8n-nodes-base.postgres', 2.6, [-220, 100], {
  operation: 'executeQuery', query: "SELECT ok FROM bot_put($1::text, NULLIF($2, '')::jsonb)",
  options: { queryReplacement: MSG_PARAMS },
}, { credentials: PG_CRED, onError: 'continueErrorOutput' });
add('⏳ نستناو يكمل', 'n8n-nodes-base.wait', 1.1, [-220, -60], { amount: "={{ $('رسالة واحدة').first().json.next_job ? 1 : 6 }}", unit: 'seconds' }, { webhookId: id() });
add('📥 دور الزبون', 'n8n-nodes-base.postgres', 2.6, [0, 100], {
  operation: 'executeQuery',
  // human_t: آخر مرة صاحب المتجر جاوب هذا الزبون بيدو · reply_text: الرسالة اللي الزبون راهو يرد عليها (رد ولا 👍)
  query: "SELECT x.*, t.state, (SELECT floor(extract(epoch FROM max(b.t)) * 1000) FROM bot_msgs b WHERE b.psid = $1::text AND b.by = 'human') AS human_t, (SELECT left(b.text, 300) FROM bot_msgs b WHERE b.mid = x.reply_to) AS reply_text, floor(extract(epoch FROM clock_timestamp()) * 1000) AS started_ms FROM bot_take($1::text, NULL, 5) t, jsonb_to_record(t.msg) AS x(psid text, page_id text, mid text, text text, att_type text, att_url text, mids jsonb, batch int, reply_to text, reaction text)",
  options: { queryReplacement: "={{ [ String($('رسالة واحدة').first().json.psid || '') ] }}" },
}, { credentials: PG_CRED, onError: 'continueErrorOutput' });
add('📥 دوري؟', 'n8n-nodes-base.if', 2.2, [220, 100], {
  conditions: { options: { caseSensitive: true, leftValue: '', typeValidation: 'loose', version: 2 },
    conditions: [{ id: id(), leftValue: '={{ $json.psid }}', rightValue: '', operator: { type: 'string', operation: 'notEmpty', singleValue: true } }],
    combinator: 'and' }, options: {},
});
// 🙋 صاحب المتجر جاوب هذا الزبون بيدو في آخر 6 ساعات → البوت يسكت معاه (يحفظ رسالتو في التاريخ برك)
const HUMAN_PAUSE_H = 6;
add('🙋 صاحب المتجر جاوب؟', 'n8n-nodes-base.if', 2.2, [330, 220], {
  conditions: { options: { caseSensitive: true, leftValue: '', typeValidation: 'loose', version: 2 },
    conditions: [{ id: id(), leftValue: `={{ Number($json.human_t || 0) > Date.now() - ${HUMAN_PAUSE_H} * 3600e3 }}`, rightValue: '', operator: { type: 'boolean', operation: 'true', singleValue: true } }],
    combinator: 'and' }, options: {},
});
add('🙋 نسكتو', 'n8n-nodes-base.code', 2, [550, 220], { jsCode: [
  '// صاحب المتجر راهو يهدر مع هذا الزبون: البوت ما يجاوبش، بصح نحفظو رسالة الزبون في التاريخ باش كي يرجع يكون على بالو',
  'const j = $input.first().json;',
  'const s = { ...(j.state || {}) };',
  'const h = s.hist && Array.isArray(s.hist.x) ? { ...s.hist } : { t: 0, x: [] };',
  'if (j.text) h.x = [...h.x, String(j.text).slice(0, 300)].slice(-15);',
  'h.t = Date.now(); s.hist = h;',
  's.mids = [...(s.mids || []), ...(Array.isArray(j.mids) ? j.mids : [j.mid])].filter(Boolean).slice(-40);',
  's.t = Date.now(); s.human_t = Number(j.human_t) || 0;',
  'return [{ json: { psid: j.psid, state: JSON.stringify(s) } }];',
].join('\n') });
add('🙋 نطلقو الدور', 'n8n-nodes-base.postgres', 2.6, [770, 220], {
  operation: 'executeQuery', query: 'SELECT more FROM bot_done($1::text, $2::jsonb)',
  options: { queryReplacement: '={{ [ $json.psid, $json.state ] }}' },
}, { credentials: PG_CRED, onError: 'continueRegularOutput' });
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
// 👀 "شاف" الرسالة قبل ما يبدا يكتب (كيما الإنسان)
add('👀 شاف الرسالة', 'n8n-nodes-base.facebookGraphApi', 1, [330, 420],
  graphSend(`{ ${recipient(CFG + '.psid')}, sender_action: 'mark_seen' }`), fb({ onError: 'continueRegularOutput' }));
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
// نوع الصوت يحددو 🎧 تجهيز الصوت (فوكال مسنجر MP4 → AAC)
const AUDIO_SNIFF = "$('🎧 تجهيز الصوت').item.json.mime || ";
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
add('🎧 تجهيز الصوت', 'n8n-nodes-base.code', 2, [1210, 660], { jsCode: src('audio_prep.js') }, SOFT);
const AUDIO_PROMPT = "أنت تفرّغ رسائل صوتية (فوكال) لزبائن جزائريين يشريو صبابط وملابس رجالية من متجر على مسنجر. الكلام دارجة جزائرية وبزاف المرات مخلوط بالفرنسية. القواعد: 0) إذا الفوكال صامت، ولا فيه غير حس/ريح/موسيقى/نفس بلا كلام واضح، اكتب [صامت] برك. ممنوع تخترع ولا تكمّل كلام ما سمعتوش، وممنوع تجاوب على سؤال البايع في بلاصة الزبون. 1) اكتب واش قال الزبون بالضبط كيما نطقو، بلا ترجمة بلا شرح بلا تصحيح وبلا ما تزيد حتى كلمة. 2) الدارجة اكتبها بالحروف العربية، والكلمات الفرنسية اكتبها بالحروف اللاتينية كيما تتنطق (taille, pointure, couleur, marron, noir, blanc, livraison, bureau, domicile, cest bon, daccord, ouais, confirmer, commande, prix). 3) الأرقام اكتبها بالأرقام: المقاسات (ربعين=40، واحد و ربعين=41، زوج و ربعين=42، quarante-trois=43)، ورقم الهاتف 10 أرقام ملصقين (0555123456). 4) كلمات تتكرر في هذي الرسائل: صباط، سنيكرز، سروال، تيشورت، هودي، جاكيت، مقاس، طاي، لون، بني، قهوي، أبيض، أكحل، الولاية، البلدية، المكتب، الدار، ناكد، أكّدها، واه، إيه، لالا، صاي، صحيت، يعطيك الصحة، بالفوكال، شحال، الطوطال، التوصيل، وأسماء الولايات (الجزائر، وهران، سطيف، باتنة، البليدة...). 5) إذا سمعت كلمة بصح ماشي واضحة مليح، اختار الأقرب للسياق تاع شراء صبابط وملابس (غير للكلمات اللي تسمعت بصح)؛ وإذا ما فهمت والو اكتب [غير واضح]. القائمة اللي فوق أمثلة برك: ما تكتب حتى كلمة منها إذا الزبون ما قالهاش. ' + ($('3. نوع المحتوى').item.json.last_q ? ' للسياق برك (باش تفهم الكلمات اللي تسمعت، ماشي باش تجاوب عليها ولا تاخذ منها كلمات): آخر رسالة بعثها البايع قبل هذا الفوكال: «' + $('3. نوع المحتوى').item.json.last_q + '»' : '') + ' اكتب النص برك.";
add('Gemini: تفريغ الصوت', 'n8n-nodes-base.httpRequest', 4.2, [1320, 760],
  { ...gemini('⬇️ تحميل الصوت', 'audio/ogg', AUDIO_PROMPT, 2048, 'gemini-3.5-flash'), options: { timeout: 40000 } },
  { credentials: GEM_CRED, ...SOFT });
// Gemini 3.5 ساعات يرجع 503 (ضغط) → نعاودو فوراً بجيل آخر (2.5، أقل ضغط) باش الصوت والصورة ما يضيعوش
const failed = (n) => ({ conditions: { options: { caseSensitive: true, leftValue: '', typeValidation: 'loose', version: 2 },
  conditions: [{ id: id(), leftValue: '={{ !!$json.error || !(($json.candidates || [])[0] || {}).content }}', rightValue: '', operator: { type: 'boolean', operation: 'true', singleValue: true } }],
  combinator: 'and' }, options: {} });
const IMAGE_PROMPT = 'الزبون بعث هذه الصورة لمتجر صبابط وملابس. صف بالعربية في سطرين: نوع القطعة بالضبط (صباط رياضي/كلاسيك/بوط/صندالة، تيشورت، قميص، سروال جين، جاكيت، هودي، بدلة...)، وإذا كانت لبسة نسائية قولها، اللون، الستيل، وأي رمز منتج (مثل S01) ولا ماركة ولا مقاس ولا سعر مكتوب. إذا كانت لقطة شاشة لمنشور فاكتب أهم ما فيها.';
add('الصوت فشل؟', 'n8n-nodes-base.if', 2.2, [1430, 860], failed());
// طبقة وسطى: موديل بحصة يومية مستقلة (3.5-flash يتقاسم الحصة مع المساعد → يخلص بكري) قبل lite الضعيف في الدارجة
add('Gemini 3: الصوت', 'n8n-nodes-base.httpRequest', 4.2, [1430, 560],
  { ...gemini('⬇️ تحميل الصوت', 'audio/ogg', AUDIO_PROMPT, 2048, 'gemini-3-flash-preview', "$('🎧 تجهيز الصوت').item.json.b64"), options: { timeout: 40000 } },
  { credentials: GEM_CRED, ...SOFT });
add('الصوت فشل 2؟', 'n8n-nodes-base.if', 2.2, [1430, 630], failed());
add('Gemini احتياطي: الصوت', 'n8n-nodes-base.httpRequest', 4.2, [1430, 700],
  gemini('⬇️ تحميل الصوت', 'audio/ogg', AUDIO_PROMPT, 1200, 'gemini-3.5-flash-lite', "$('🎧 تجهيز الصوت').item.json.b64"), { credentials: GEM_CRED, ...SOFT });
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
// 🗄️ كاش الجداول: الإعدادات + المنتجات + التوصيل يتبدلو قليل → نحفظوهم دقيقة في Postgres
// (Google يسمح غير بـ 60 قراءة في الدقيقة: بلا كاش كل رسالة = 4 قراءات → 15 زبون في الدقيقة برك)
const CACHE_KEY = `'sheets:' || coalesce($1::text, '')`;
add('🗄️ كاش الجداول', 'n8n-nodes-base.postgres', 2.6, [1870, 460], {
  operation: 'executeQuery',
  query: `SELECT data FROM bot_cache WHERE k = ${CACHE_KEY} AND t > now() - interval '60 seconds'`,
  options: { queryReplacement: `={{ [ ${CFG}.sheet_id ] }}` },
}, { credentials: PG_CRED, executeOnce: true, alwaysOutputData: true, onError: 'continueRegularOutput' });
add('🗄️ كاش موجود؟', 'n8n-nodes-base.if', 2.2, [1980, 460], {
  conditions: { options: { caseSensitive: true, leftValue: '', typeValidation: 'loose', version: 2 },
    conditions: [{ id: id(), leftValue: '={{ !!($json.data && $json.data.products) }}', rightValue: '', operator: { type: 'boolean', operation: 'true', singleValue: true } }],
    combinator: 'and' }, options: {},
});
add('🗄️ حفظ الكاش', 'n8n-nodes-base.postgres', 2.6, [2530, 460], {
  operation: 'executeQuery',
  query: `CREATE TABLE IF NOT EXISTS bot_cache (k text PRIMARY KEY, data jsonb NOT NULL, t timestamptz NOT NULL DEFAULT now());\nINSERT INTO bot_cache (k, data, t) VALUES (${CACHE_KEY}, $2::jsonb, now()) ON CONFLICT (k) DO UPDATE SET data = EXCLUDED.data, t = now();`,
  options: { queryReplacement: `={{ [ ${CFG}.sheet_id, JSON.stringify({ store: $('قراءة إعدادات المتجر').all().map((i) => i.json), products: $('قراءة المنتجات').all().map((i) => i.json), delivery: $('قراءة أسعار التوصيل').all().map((i) => i.json) }) ] }}` },
}, { credentials: PG_CRED, executeOnce: true, alwaysOutputData: true, onError: 'continueRegularOutput' });
// حدّ Google في القراءة: بدل "عطل تقني" نستناو 20 ثانية ونعاودو (حتى 3 مرات)، والزبون ياخذ ردّو عادي
add('⏳ قراءة: خطأ حدّ؟', 'n8n-nodes-base.code', 2, [2200, 800], {
  jsCode: `const errs = $input.all().map((i) => String((i.json && i.json.error && (i.json.error.message || i.json.error)) || '')).filter(Boolean);\nreturn [{ json: { retry: errs.some((e) => /too many requests|quota|rate.?limit|\\b429\\b|exhausted/i.test(e)), error: errs[0] || '' } }];`,
}, { executeOnce: true });
add('⏳ قراءة: نعاود؟', 'n8n-nodes-base.if', 2.2, [2380, 800], {
  conditions: { options: { caseSensitive: true, leftValue: '', typeValidation: 'loose', version: 2 },
    conditions: [{ id: id(), leftValue: '={{ $json.retry && $runIndex < 3 }}', rightValue: '', operator: { type: 'boolean', operation: 'true', singleValue: true } }],
    combinator: 'and' }, options: {},
});
add('⏳ قراءة: نستناو 20 ثانية', 'n8n-nodes-base.wait', 1.1, [2560, 900], { amount: 20, unit: 'seconds' }, { webhookId: id() });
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
  modelName: "={{ 'models/' + ($('📚 نزيدو الأسلوب').first().json.chat_model || 'gemini-3.5-flash') }}", options: { temperature: 0.4, maxOutputTokens: 4096 },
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
add('⏳ يكتب 1', 'n8n-nodes-base.wait', 1.1, [2990, 140], { amount: '={{ $json.wait1 }}', unit: 'seconds' }, { webhookId: id() });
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
  jsCode: src('tts_job.js'),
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
  jsonBody: `={{ JSON.stringify({ contents: [{ parts: [{ text: ${SP}.tts_text }] }], generationConfig: { responseModalities: ['AUDIO'], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Charon' } } } } }) }}`,
  options: { timeout: 120000 },
}, { credentials: GEM_CRED, onError: 'continueRegularOutput', retryOnFail: true, maxTries: 2, waitBetweenTries: 3000 });
// الصوت ياخذ ~1 دقيقة: ما نبعثوهش إذا المحادثة فاتت (الزبون بعث حاجة جديدة، البوت ولا صاحب المتجر جاوب، ولا طوّل بزاف)
add('🔊 مازال في وقتو؟', 'n8n-nodes-base.postgres', 2.6, [4090, 100], ((query, params) => ({ operation: 'executeQuery', query, options: { queryReplacement: params } }))(
  "SELECT (EXISTS (SELECT 1 FROM bot_inbox i WHERE i.psid = $1::text) OR EXISTS (SELECT 1 FROM bot_state s WHERE s.psid = $1::text AND s.busy_until > now()) OR EXISTS (SELECT 1 FROM bot_msgs b WHERE b.psid = $1::text AND b.by IN ('bot', 'human') AND b.t > to_timestamp($2::bigint / 1000.0) AND NOT (b.mid = ANY (string_to_array($3::text, ',')))) OR clock_timestamp() > to_timestamp($2::bigint / 1000.0) + interval '150 seconds') AS stale",
  `={{ [ String(${SP}.psid || ''), String(${SP}.started_ms || 0), String(${SP}.sent_mids || '') ] }}`),
  { credentials: PG_CRED, onError: 'continueRegularOutput' });
add('🔊 نبعثو؟', 'n8n-nodes-base.if', 2.2, [4200, 100], {
  conditions: { options: { caseSensitive: true, leftValue: '', typeValidation: 'loose', version: 2 },
    conditions: [{ id: id(), leftValue: '={{ $json.stale === false && Number(' + SP + '.started_ms) > 0 }}', rightValue: '', operator: { type: 'boolean', operation: 'true', singleValue: true } }],
    combinator: 'and' }, options: {},
});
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
  '1. فرز الرسائل': { main: m('🗂️ رسالة من الصفحة؟') },
  '🗂️ رسالة من الصفحة؟': { main: m('🗂️ نسجلو رسالة الصفحة', '2. معالجة كل رسالة') },
  'رسالة واحدة': { main: m('🔊 مهمة صوت؟') },
  '🔊 مهمة صوت؟': { main: m('🔊 تحويل الرد لصوت', '📥 استلام الرسالة') },
  '📥 استلام الرسالة': { main: m('⏳ نستناو يكمل', '🛠️ أول مرة؟') },
  '⏳ نستناو يكمل': { main: m('📥 دور الزبون') },
  // خطأ هنا يرجع لـ«أول مرة؟» (ماشي مباشرة لـ«بلا قفل»): مسار قصير من المخرج 2 يخلي $('📥 دور الزبون').first() يقرا المخرج الفارغ
  '📥 دور الزبون': { main: m('📥 دوري؟', '🛠️ أول مرة؟') },
  '📥 دوري؟': { main: m('🙋 صاحب المتجر جاوب؟') },
  '🙋 صاحب المتجر جاوب؟': { main: m('🙋 نسكتو', '⚙️ الإعدادات') },
  '🙋 نسكتو': { main: m('🙋 نطلقو الدور') },
  '🛠️ أول مرة؟': { main: m('🛠️ تجهيز قاعدة البوت', '📥 بلا قفل') },
  '🛠️ تجهيز قاعدة البوت': { main: m('📥 استلام الرسالة') },
  '📥 بلا قفل': { main: m('⚙️ الإعدادات') },
  'رد: عطل تقني': { main: m('💾 حالة الزبون') },
  '💾 حالة الزبون': { main: m('🔓 نهاية الدور') },
  '🔓 نهاية الدور': { main: m('➡️ رسائل أخرى؟') },
  '➡️ رسائل أخرى؟': { main: m('➡️ الرسالة الجاية') },
  '➡️ الرسالة الجاية': { main: m('➡️ نكملو') },
  '⚙️ الإعدادات': { main: m('👀 شاف الرسالة') },
  '👀 شاف الرسالة': { main: m('⌨️ جاري الكتابة') },
  '⌨️ جاري الكتابة': { main: m('3. نوع المحتوى') },
  '3. نوع المحتوى': { main: m('صوت أم صورة؟') },
  'صوت أم صورة؟': { main: m('⬇️ تحميل الصوت', '⬇️ تحميل الصورة', '4. نص الرسالة') },
  '⬇️ تحميل الصوت': { main: m('🔢 الصوت base64') },
  '🔢 الصوت base64': { main: m('🎧 تجهيز الصوت') },
  '🎧 تجهيز الصوت': { main: m('Gemini: تفريغ الصوت') },
  'Gemini: تفريغ الصوت': { main: m('الصوت فشل؟') },
  'الصوت فشل؟': { main: m('Gemini 3: الصوت', '🎤 تفريغ الصوت') },
  'Gemini 3: الصوت': { main: m('الصوت فشل 2؟') },
  'الصوت فشل 2؟': { main: m('Gemini احتياطي: الصوت', '🎤 تفريغ الصوت') },
  'Gemini احتياطي: الصوت': { main: m('🎤 تفريغ الصوت') },
  '🎤 تفريغ الصوت': { main: m('4. نص الرسالة') },
  '⬇️ تحميل الصورة': { main: m('🔢 الصورة base64') },
  '🔢 الصورة base64': { main: m('Gemini: قراءة الصورة') },
  'Gemini: قراءة الصورة': { main: m('الصورة فشلت؟') },
  'الصورة فشلت؟': { main: m('Gemini احتياطي: الصورة', '🖼️ قراءة الصورة') },
  'Gemini احتياطي: الصورة': { main: m('🖼️ قراءة الصورة') },
  '🖼️ قراءة الصورة': { main: m('4. نص الرسالة') },
  '4. نص الرسالة': { main: m('🗄️ كاش الجداول') },
  '🗄️ كاش الجداول': { main: m('🗄️ كاش موجود؟') },
  '🗄️ كاش موجود؟': { main: m('قراءة الطلبيات', 'قراءة إعدادات المتجر') },
  'قراءة إعدادات المتجر': { main: m('قراءة المنتجات', '⏳ قراءة: خطأ حدّ؟') },
  'قراءة المنتجات': { main: m('قراءة أسعار التوصيل', '⏳ قراءة: خطأ حدّ؟') },
  'قراءة أسعار التوصيل': { main: m('🗄️ حفظ الكاش', '⏳ قراءة: خطأ حدّ؟') },
  '🗄️ حفظ الكاش': { main: m('قراءة الطلبيات') },
  'قراءة الطلبيات': { main: m('5. تجهيز السياق', '⏳ قراءة: خطأ حدّ؟') },
  '⏳ قراءة: خطأ حدّ؟': { main: m('⏳ قراءة: نعاود؟') },
  '⏳ قراءة: نعاود؟': { main: m('⏳ قراءة: نستناو 20 ثانية', 'رد: عطل تقني') },
  '⏳ قراءة: نستناو 20 ثانية': { main: m('🗄️ كاش الجداول') },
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
  '9. تجهيز الإرسال': { main: [[{ node: '⏳ يكتب 1', type: 'main', index: 0 }, { node: 'إشعار التاجر؟', type: 'main', index: 0 }]] },
  '⏳ يكتب 1': { main: m('10. إرسال الرد') },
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
  '🔊 تحويل الرد لصوت': { main: m('🔊 مازال في وقتو؟') },
  '🔊 مازال في وقتو؟': { main: m('🔊 نبعثو؟') },
  '🔊 نبعثو؟': { main: m('🔊 ملف الصوت') },
  '🔊 ملف الصوت': { main: m('🔊 WAV') },
  '🔊 WAV': { main: m('🔊 إرسال الصوت') },
  'إشعار التاجر؟': { main: m('🔔 إشعار التاجر (تيليغرام)') },
};
for (const loop of Object.values(retryLoops)) for (const [k, v] of Object.entries(loop)) connections[k] = { main: m(...v) };
// ===== 📚 أسلوب صاحب المتجر + 🎓 التدريب على محادثات الصفحة + 🔁 المتابعة + 📞 قائمة الاتصال =====
const pg = (query, params, extra = {}) => ({ operation: 'executeQuery', query, options: params ? { queryReplacement: params } : {} });
const graphGet = (node, edge, paramsExpr) => ({ hostUrl: 'graph.facebook.com', httpRequestMethod: 'GET', graphApiVersion: 'v23.0', node, edge,
  options: { queryParametersJson: '={{ JSON.stringify(' + paramsExpr + ') }}' } });
const tg = (text, extra = {}) => add(text[0], 'n8n-nodes-base.telegram', 1.2, text[1], {
  resource: 'message', operation: 'sendMessage', chatId: "={{ $('⚙️ إعدادات المتابعة').first().json.telegram_chat_id }}", text: text[2],
  additionalFields: { appendAttribution: false },
}, { credentials: TG_CRED, retryOnFail: true, maxTries: 2, waitBetweenTries: 3000, onError: 'continueRegularOutput', ...extra });
// 📚 كل رسالة: نقراو الأسلوب المحفوظ ونزيدوه للسياق (إذا الجدول مازال ما كانش → والو)
// 🧠 نفس الاستعلام يختار موديل المحادثة: الحصة المجانية تاع Gemini محدودة لكل موديل في النهار (تتجدد في منتصف الليل بتوقيت كاليفورنيا)
// → نحسبو قداش استعملنا من كل واحد ونفوتو للي موراه قبل ما يخلص، بدل ما يطيح كلش على lite. الحدود أقل من 20 باش يبقى للفوكال
const CHAT_MODELS = [['gemini-3.5-flash', 12], ['gemini-3-flash-preview', 15]];
const STYLE_MODEL_SQL = `WITH d AS (SELECT to_char(now() AT TIME ZONE 'America/Los_Angeles', 'YYYY-MM-DD') AS day),
c(model, lim, ord) AS (VALUES ${CHAT_MODELS.map(([m, l], i) => `('${m}', ${l}, ${i + 1})`).join(', ')}),
pick AS (SELECT c.model, 'quota:' || d.day || ':' || c.model AS k FROM c CROSS JOIN d
  LEFT JOIN bot_cache q ON q.k = 'quota:' || d.day || ':' || c.model
  WHERE COALESCE((q.data->>'used')::int, 0) < c.lim AND COALESCE((q.data->>'skip_until')::timestamptz, '-infinity') < now()
  ORDER BY c.ord LIMIT 1),
bump AS (INSERT INTO bot_cache (k, data, t) SELECT k, '{"used":1}'::jsonb, now() FROM pick
  ON CONFLICT (k) DO UPDATE SET data = jsonb_build_object('used', COALESCE((bot_cache.data->>'used')::int, 0) + 1), t = now() RETURNING k),
old AS (DELETE FROM bot_cache WHERE k LIKE 'quota:%' AND t < now() - interval '3 days' RETURNING k)
SELECT COALESCE((SELECT model FROM pick), 'gemini-3.5-flash-lite') AS chat_model,
  (SELECT v FROM bot_kb WHERE k = 'style') AS style, (SELECT count(*) FROM bump) AS bumped, (SELECT count(*) FROM old) AS cleaned`;
add('📚 أسلوب صاحب المتجر', 'n8n-nodes-base.postgres', 2.6, [2860, 860], pg(STYLE_MODEL_SQL),
  { credentials: PG_CRED, alwaysOutputData: true, onError: 'continueRegularOutput' });
add('📚 نزيدو الأسلوب', 'n8n-nodes-base.code', 2, [3000, 860], { jsCode: src('style_merge.js') });
// 🧠 إذا الموديل المختار فشل (الاحتياطي lite هو اللي جاوب) → نخليوه نهار ساعة: غالباً حصتو خلصت (ولا ضغط مؤقت)
add('🧠 الموديل فشل؟', 'n8n-nodes-base.if', 2.2, [3320, 1060], { conditions: { options: { caseSensitive: true, leftValue: '', typeValidation: 'loose', version: 2 },
  conditions: [{ id: id(), leftValue: "={{ $('Gemini Lite (احتياطي)').isExecuted && ($('📚 نزيدو الأسلوب').first().json.chat_model || '') !== 'gemini-3.5-flash-lite' }}", rightValue: '', operator: { type: 'boolean', operation: 'true', singleValue: true } }],
  combinator: 'and' }, options: {} });
add('🧠 نخليوه ساعة', 'n8n-nodes-base.postgres', 2.6, [3540, 1060], pg(`INSERT INTO bot_cache (k, data, t)
VALUES ('quota:' || to_char(now() AT TIME ZONE 'America/Los_Angeles', 'YYYY-MM-DD') || ':' || $1, jsonb_build_object('used', 0, 'skip_until', now() + interval '1 hour'), now())
ON CONFLICT (k) DO UPDATE SET data = bot_cache.data || jsonb_build_object('skip_until', now() + interval '1 hour'), t = now()`, "={{ $('📚 نزيدو الأسلوب').first().json.chat_model }}"),
  { credentials: PG_CRED, onError: 'continueRegularOutput' });
connections['7. التحقق من الرد'] = { main: [[{ node: '🛡️ حارس الردود', type: 'main', index: 0 }, { node: '🧠 الموديل فشل؟', type: 'main', index: 0 }]] };
connections['🧠 الموديل فشل؟'] = { main: m('🧠 نخليوه ساعة') };
connections['5. تجهيز السياق'] = { main: m('📚 أسلوب صاحب المتجر') };
connections['📚 أسلوب صاحب المتجر'] = { main: m('📚 نزيدو الأسلوب') };
connections['📚 نزيدو الأسلوب'] = { main: m('6. المساعد الذكي') };
// إعدادات المهام المجدولة (التدريب، المتابعة، قائمة الاتصال)
const task = (name, pos, t) => add(name, 'n8n-nodes-base.set', 3.4, pos, { assignments: { assignments: [{ id: id(), name: 'task', value: t, type: 'string' }] }, options: {} });
add('⚙️ إعدادات المتابعة', 'n8n-nodes-base.set', 3.4, [440, 1700], {
  assignments: { assignments: [{ id: id(), name: 'telegram_chat_id', value: TG_CHAT, type: 'string' }] }, includeOtherFields: true, options: {},
});
add('🧭 أي مهمة؟', 'n8n-nodes-base.if', 2.2, [660, 1700], {
  conditions: { options: { caseSensitive: true, leftValue: '', typeValidation: 'loose', version: 2 },
    conditions: [{ id: id(), leftValue: '={{ $json.task }}', rightValue: 'call', operator: { type: 'string', operation: 'equals' } }],
    combinator: 'and' }, options: {},
});
// 🎓 التدريب: نقراو آخر 30 محادثة تاع الصفحة، Gemini يستخرج طريقة هدرة صاحب المتجر والأسئلة اللي يعاودوها الزبائن
add('🎓 تدريب البوت (يدوي)', 'n8n-nodes-base.manualTrigger', 1, [0, 1400], {});
add('🎓 كل أسبوع', 'n8n-nodes-base.scheduleTrigger', 1.2, [0, 1600], { rule: { interval: [{ field: 'weeks', weeksInterval: 1, triggerAtDay: [1], triggerAtHour: 4 }] } });
task('🎓 قرار التدريب', [220, 1500], 'train');
add('🎓 محادثات الصفحة', 'n8n-nodes-base.facebookGraphApi', 1, [1100, 1400],
  graphGet('me', 'conversations', "{ fields: 'participants,updated_time,messages.limit(30){id,message,from,created_time}', limit: 50, platform: 'messenger' }"),
  fb({ retryOnFail: true, maxTries: 2, waitBetweenTries: 3000 }));
// رسائل البوت المسجلة (metadata: 'bot'): ما نتعلموش منها، باش البوت يتعلم من صاحب المتجر برك
add('🎓 رسائل البوت', 'n8n-nodes-base.postgres', 2.6, [1210, 1560],
  pg("SELECT coalesce(json_agg(mid), '[]'::json) AS mids FROM bot_msgs WHERE by = 'bot' AND t > now() - interval '120 days'"),
  { credentials: PG_CRED, alwaysOutputData: true, onError: 'continueRegularOutput' });
add('🎓 تجهيز المحادثات', 'n8n-nodes-base.code', 2, [1320, 1400], { jsCode: 'const REF = ' + JSON.stringify(JSON.parse(src('ref_convs.json'))) + ';\n' + src('train_prep.js') });
add('🎓 كافي؟', 'n8n-nodes-base.if', 2.2, [1540, 1400], {
  conditions: { options: { caseSensitive: true, leftValue: '', typeValidation: 'loose', version: 2 },
    conditions: [{ id: id(), leftValue: '={{ $json.enough }}', rightValue: '', operator: { type: 'boolean', operation: 'true', singleValue: true } }],
    combinator: 'and' }, options: {},
});
const TRAIN_PROMPT = 'هذي محادثات مسنجر تاع متاجر جزائرية، في جوج أجزاء: (أولاً) محادثات صاحب المتجر الحقيقية (قدام وجداد)، و(ثانياً) محادثات مرجعية من متاجر أخرى. الهدف: بوت يهدر كيما بنادم جزائري. تعلّم **طريقة الكلام ونسقو** برك، ماشي الكلمات ولا السلع بعينها: طول الرسائل (كلمة، جملة، ولا بزاف؟)، الإيقاع (يقسم الكلام لرسائل قصار ورا بعضاهم؟)، كيفاش يفتح ويسلّم، كيفاش ينادي الزبون، كيفاش يجاوب على سؤال مباشر (مباشرة ولا بمقدمة؟)، كيفاش يسقسي، كيفاش يعتذر، كيفاش يختم، الإيموجي (قداش وواش من نوع)، الدارجة/الفرانسي/العربيزي، والأدب. خوذ النبرة من الجزء الأول قبل كلش؛ والجزء الثاني يعاونك تفهم كيفاش يتعاملو مع الحالات (التوصيل، المقاس، الدفع، التفاوض، الإلغاء، الشكاوي، الثقة) بنفس النسق. ممنوع: أسماء السلع ولا أنواعها (بيجامة، ساعة، صباط...)، الأسعار، أرقام الهواتف، الأسماء، العناوين، سياسات المحل (توصيل ولا لا، تبديل، ضمان، تخفيض) — هذي كلها تجي من جدول المتجر. رجع JSON برك بهذا الشكل: {"style": "وصف النسق (6 حتى 10 جمل): طول الرسائل، الإيقاع، الافتتاح، المناداة، طريقة الجواب والسؤال، الاعتذار، الختام، الإيموجي، اللغة", "phrases": ["عبارات عامة يعاودها (تحية، موافقة، اعتذار، استنى، ختام)، من 10 حتى 20، بلا أسماء سلع"], "faq": [{"q": "نوع الموقف (زبون يسقسي على السعر، زبون متردد، زبون غضبان...)", "a": "كيفاش يتصرف بنفس النسق (بلا معلومات محل)"}], "avoid": ["حوايج ما يديرهاش في الهدرة"]}. faq من 8 حتى 15. تجاهل الردود الأوتوماتيكية. اكتب بالدارجة الجزائرية بالحروف العربية.';
add('🎓 Gemini: تحليل الأسلوب', 'n8n-nodes-base.httpRequest', 4.2, [1760, 1300], {
  method: 'POST', url: 'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash:generateContent',
  authentication: 'predefinedCredentialType', nodeCredentialType: 'googlePalmApi', sendBody: true, specifyBody: 'json',
  jsonBody: `={{ JSON.stringify({ contents: [{ parts: [{ text: ${JSON.stringify(TRAIN_PROMPT)} + '\\n\\n' + $json.text }] }], generationConfig: { temperature: 0.3, maxOutputTokens: 8192, responseMimeType: 'application/json' } }) }}`,
  options: { timeout: 90000 },
}, { credentials: GEM_CRED, retryOnFail: true, maxTries: 3, waitBetweenTries: 5000 });
// Gemini 3.5 Flash ساعات يكمل الكوطا (429) → نعاودو بـ Flash Lite
{ const g = nodes.find((n) => n.name === '🎓 Gemini: تحليل الأسلوب');
  g.onError = 'continueErrorOutput'; g.maxTries = 2;
  add('🎓 Gemini احتياطي', 'n8n-nodes-base.httpRequest', 4.2, [1980, 1500], { ...g.parameters, url: g.parameters.url.replace('gemini-3.5-flash:', 'gemini-3.5-flash-lite:'),
    jsonBody: g.parameters.jsonBody.replace('$json.text', "$('🎓 تجهيز المحادثات').first().json.text") },
  { credentials: GEM_CRED, retryOnFail: true, maxTries: 2, waitBetweenTries: 5000 }); }
add('🎓 نحفظو الأسلوب', 'n8n-nodes-base.code', 2, [1980, 1300], { jsCode: src('train_save.js') });
add('🎓 تعلم حاجة؟', 'n8n-nodes-base.if', 2.2, [2200, 1300], {
  conditions: { options: { caseSensitive: true, leftValue: '', typeValidation: 'loose', version: 2 },
    conditions: [{ id: id(), leftValue: '={{ $json.ok }}', rightValue: '', operator: { type: 'boolean', operation: 'true', singleValue: true } }],
    combinator: 'and' }, options: {},
});
add('🎓 جدول المعرفة', 'n8n-nodes-base.postgres', 2.6, [2420, 1300],
  pg('CREATE TABLE IF NOT EXISTS bot_kb (k text PRIMARY KEY, v text NOT NULL, updated_at timestamptz NOT NULL DEFAULT now())'), { credentials: PG_CRED, executeOnce: true });
add('🎓 حفظ في القاعدة', 'n8n-nodes-base.postgres', 2.6, [2640, 1300],
  pg("INSERT INTO bot_kb (k, v) VALUES ('style', $1) ON CONFLICT (k) DO UPDATE SET v = EXCLUDED.v, updated_at = now() RETURNING k, length(v) AS chars",
    "={{ [ $('🎓 نحفظو الأسلوب').first().json.style ] }}"), { credentials: PG_CRED });
tg(['🎓 خبر التاجر', [2860, 1300], "={{ '🎓 البوت تعلّم الطريقة تاعك من ' + $('🎓 نحفظو الأسلوب').first().json.convs + ' محادثة (' + $('🎓 نحفظو الأسلوب').first().json.faq + ' سؤال يعاودوه الزبائن). من درك يهدر كيفك 👌' }}"]);
tg(['🎓 ما كفاش', [1760, 1500], "={{ '🎓 ما لقيتش محادثات كافية في الصفحة باش البوت يتعلم الطريقة تاعك (' + $json.convs + ' محادثة فيها ردودك). جاوب على زبائن بيدك وعاود جرب.' }}"]);
// 🔧 مرة وحدة بعد التركيب: نجهزو جداول القاعدة ونشتركو الصفحة في الإشعارات (رسائل صاحب المتجر، التفاعلات 👍)
add('🔧 تفعيل الإشعارات (يدوي)', 'n8n-nodes-base.manualTrigger', 1, [0, 2200], {});
const BOT_MSGS_SQL = DB_SQL.slice(DB_SQL.indexOf('CREATE TABLE IF NOT EXISTS bot_msgs'), DB_SQL.indexOf('CREATE TABLE IF NOT EXISTS bot_state'));
add('🔧 جداول القاعدة', 'n8n-nodes-base.postgres', 2.6, [220, 2200], { operation: 'executeQuery', query: BOT_MSGS_SQL + 'SELECT 1 AS ok;', options: {} }, { credentials: PG_CRED, onError: 'continueRegularOutput' });
add('🔧 اشتراك الصفحة', 'n8n-nodes-base.facebookGraphApi', 1, [440, 2200], {
  hostUrl: 'graph.facebook.com', httpRequestMethod: 'POST', graphApiVersion: 'v23.0', node: 'me', edge: 'subscribed_apps',
  options: { queryParametersJson: '={{ JSON.stringify({ subscribed_fields: "messages,messaging_postbacks,message_deliveries,message_reads,message_echoes,message_reactions" }) }}' },
}, fb({ executeOnce: true, onError: 'continueRegularOutput' }));
connections['🔧 تفعيل الإشعارات (يدوي)'] = { main: m('🔧 جداول القاعدة') };
connections['🔧 جداول القاعدة'] = { main: m('🔧 اشتراك الصفحة') };
// 🔁 المتابعة: كل نص ساعة، زبون مهتم سكت من 2 حتى 22 ساعة → رسالة وحدة (داخل 24 ساعة تاع مسنجر، بين 9 الصباح و10 الليل)
add('⏰ متابعة الزبائن', 'n8n-nodes-base.scheduleTrigger', 1.2, [0, 1800], { rule: { interval: [{ field: 'minutes', minutesInterval: 30 }] } });
const MS = (i) => `(extract(epoch FROM now() - interval '${i}') * 1000)::bigint`;
add('🔁 زبائن نتابعوهم', 'n8n-nodes-base.postgres', 2.6, [440, 1800], pg(`SELECT psid, state FROM bot_state
WHERE (busy_until IS NULL OR busy_until < now())
  AND state ? 't'
  AND (state->>'t')::bigint BETWEEN ${MS('22 hours')} AND ${MS('2 hours')}
  AND ((jsonb_typeof(state->'draft') = 'object' AND coalesce(state->'draft'->'o'->>'product', '') <> '') OR coalesce(state->>'lastq', '') LIKE '%📋%')
  AND coalesce((state->>'fu_t')::bigint, 0) < (state->>'t')::bigint
  AND coalesce((state->>'handoff_t')::bigint, 0) < ${MS('24 hours')}
  AND NOT EXISTS (SELECT 1 FROM bot_msgs b WHERE b.psid = bot_state.psid AND b.by = 'human' AND b.t > now() - interval '24 hours')
  AND extract(hour FROM now() AT TIME ZONE 'Africa/Algiers') BETWEEN 9 AND 21
ORDER BY (state->>'t')::bigint
LIMIT 20`), { credentials: PG_CRED, onError: 'continueErrorOutput' });
add('✍️ رسالة المتابعة', 'n8n-nodes-base.code', 2, [660, 1800], { jsCode: src('followup.js') });
add('📤 إرسال المتابعة', 'n8n-nodes-base.facebookGraphApi', 1, [880, 1800],
  graphSend(`{ ${recipient('$json.psid')}, messaging_type: 'RESPONSE', message: JSON.stringify({ text: $json.text }) }`), fb({ onError: 'continueRegularOutput' }));
add('💾 تسجيل المتابعة', 'n8n-nodes-base.postgres', 2.6, [1100, 1800],
  pg("UPDATE bot_state SET state = state || jsonb_build_object('fu_t', $2::bigint, 'fu_kind', $3::text, 'lastq', $4::text) WHERE psid = $1::text RETURNING psid",
    "={{ ((f) => [ f.psid, String(f.fu_t), f.kind, f.text ])($('✍️ رسالة المتابعة').item.json) }}"), { credentials: PG_CRED, onError: 'continueRegularOutput' });
// 📞 كل نهار على 7 العشية: اللي بعثنالهم متابعة وما ردوش → قائمة في تيليغرام باش صاحب المتجر يعيطلهم
add('📞 كل عشية', 'n8n-nodes-base.scheduleTrigger', 1.2, [0, 2000], { rule: { interval: [{ field: 'days', triggerAtHour: 19 }] } });
task('📞 قرار الاتصال', [220, 2000], 'call');
add('📞 زبائن ما ردوش', 'n8n-nodes-base.postgres', 2.6, [1100, 2000], pg(`SELECT psid, state FROM bot_state
WHERE coalesce((state->>'fu_t')::bigint, 0) > coalesce((state->>'t')::bigint, 0)
  AND (state->>'fu_t')::bigint BETWEEN ${MS('7 days')} AND ${MS('3 hours')}
  AND coalesce((state->>'call_t')::bigint, 0) < (state->>'fu_t')::bigint
ORDER BY (state->>'fu_t')::bigint
LIMIT 30`), { credentials: PG_CRED, onError: 'continueErrorOutput' });
add('👤 اسم الزبون', 'n8n-nodes-base.facebookGraphApi', 1, [1320, 2000], graphGet('={{ $json.psid }}', '', "{ fields: 'first_name,last_name' }"), fb({ onError: 'continueRegularOutput' }));
add('📞 قائمة الاتصال', 'n8n-nodes-base.code', 2, [1540, 2000], { jsCode: src('call_list.js') });
tg(['📞 إرسال القائمة', [1760, 2000], '={{ $json.text }}'], { onError: 'continueErrorOutput' });
add('📞 تسجيل الإرسال', 'n8n-nodes-base.postgres', 2.6, [1980, 2000],
  pg("UPDATE bot_state SET state = state || jsonb_build_object('call_t', (extract(epoch FROM now()) * 1000)::bigint) WHERE psid = ANY ($1::text[])",
    "={{ [ '{' + $('📞 قائمة الاتصال').first().json.ids.join(',') + '}' ] }}"), { credentials: PG_CRED });
Object.assign(connections, {
  '🎓 تدريب البوت (يدوي)': { main: m('🎓 قرار التدريب') },
  '🎓 كل أسبوع': { main: m('🎓 قرار التدريب') },
  '🎓 قرار التدريب': { main: m('⚙️ إعدادات المتابعة') },
  '📞 كل عشية': { main: m('📞 قرار الاتصال') },
  '📞 قرار الاتصال': { main: m('⚙️ إعدادات المتابعة') },
  // التدريب وقائمة الاتصال يستعملو نفس الإعدادات (تيليغرام)؛ task يقول شكون قلّع
  '⚙️ إعدادات المتابعة': { main: m('🧭 أي مهمة؟') },
  '🧭 أي مهمة؟': { main: m('📞 زبائن ما ردوش', '🎓 محادثات الصفحة') },
  '🎓 محادثات الصفحة': { main: m('🎓 رسائل البوت') },
  '🎓 رسائل البوت': { main: m('🎓 تجهيز المحادثات') },
  '🎓 تجهيز المحادثات': { main: m('🎓 كافي؟') },
  '🎓 كافي؟': { main: m('🎓 Gemini: تحليل الأسلوب', '🎓 ما كفاش') },
  '🎓 Gemini: تحليل الأسلوب': { main: m('🎓 نحفظو الأسلوب', '🎓 Gemini احتياطي') },
  '🎓 Gemini احتياطي': { main: m('🎓 نحفظو الأسلوب') },
  '🎓 نحفظو الأسلوب': { main: m('🎓 تعلم حاجة؟') },
  '🎓 تعلم حاجة؟': { main: m('🎓 جدول المعرفة') },
  '🎓 جدول المعرفة': { main: m('🎓 حفظ في القاعدة') },
  '🎓 حفظ في القاعدة': { main: m('🎓 خبر التاجر') },
  '⏰ متابعة الزبائن': { main: m('🔁 زبائن نتابعوهم') },
  '🔁 زبائن نتابعوهم': { main: m('✍️ رسالة المتابعة') },
  '✍️ رسالة المتابعة': { main: m('📤 إرسال المتابعة') },
  '📤 إرسال المتابعة': { main: m('💾 تسجيل المتابعة') },
  '📞 زبائن ما ردوش': { main: m('👤 اسم الزبون') },
  '👤 اسم الزبون': { main: m('📞 قائمة الاتصال') },
  '📞 قائمة الاتصال': { main: m('📞 إرسال القائمة') },
  '📞 إرسال القائمة': { main: m('📞 تسجيل الإرسال') },
});
// المساعد وما بعدو في نفس سطر القراءات (بعد مرحلة الصوت والصور)
const SHIFT = ['رد: عطل تقني', '5. تجهيز السياق', '6. المساعد الذكي', 'OpenRouter: Nemotron Ultra (أساسي)', 'OpenRouter: ERNIE (احتياطي)', 'Postgres Chat Memory',
  '7. التحقق من الرد', '🛡️ حارس الردود', '8. نوع الكتابة', 'سطر الطلبية', '8أ. حفظ الطلبية', 'سطر التحويل', '8ب. تسجيل طلب التواصل', '9. تجهيز الإرسال', '⏳ يكتب 1', 'رسالة 2؟', '⌨️ يكتب 2', '⏳ مهلة 2', '10ب. الرسالة 2', 'رسالة 3؟', '⌨️ يكتب 3', '⏳ مهلة 3', '10ج. الرسالة 3', ...Object.values(retryLoops).flatMap((l) => Object.keys(l).filter((k) => k.startsWith('⏳'))), '10. إرسال الرد',
  'صورة المنتج؟', '11. إرسال صورة المنتج', 'رد صوتي؟', '🔊 مهمة الصوت', '🔊 صوت في الخلفية', '🔊 تحويل الرد لصوت', '🔊 ملف الصوت', '🔊 WAV', '🔊 إرسال الصوت', 'إشعار التاجر؟', '🔔 إشعار التاجر (تيليغرام)'];
for (const n of nodes) if (SHIFT.includes(n.name)) n.position = [n.position[0] + 1320, n.position[1] + 320];
const rd = nodes.find((n) => n.name === 'رد: عطل تقني'); rd.position = [2420, 860];
// ترتيب الكانفا (template/layout.json): كل مرحلة في سطر، كل تريغر في بلوك وحدو
try { const LAY = JSON.parse(fs.readFileSync(path.join(__dirname, 'template', 'layout.json'), 'utf8')); for (const n of nodes) if (LAY[n.name]) n.position = LAY[n.name]; } catch (e) { /* بلا ترتيب */ }

const workflow = {
  name: 'بوت المتجر — مسنجر + Google Sheets', nodes, connections, pinData: {},
  settings: { executionOrder: 'v1', callerPolicy: 'workflowsFromSameOwner', saveDataSuccessExecution: 'all', saveDataErrorExecution: 'all', timezone: 'Africa/Algiers' },
  active: false,
};
fs.writeFileSync(path.join(__dirname, 'workflow.json'), JSON.stringify(workflow, null, 2));
console.log(`workflow.json: ${nodes.length} nodes`);
