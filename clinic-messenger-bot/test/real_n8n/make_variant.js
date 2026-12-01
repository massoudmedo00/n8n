const fs = require('fs');
const wf = JSON.parse(fs.readFileSync(require('path').join(__dirname, '../../workflow.json'), 'utf8'));
const S = 'http://127.0.0.1:5797';
const CRED = { googlePalmApi: { id: 'fakeGemini01', name: 'Fake Gemini' } };
const expr = (v) => { const m = /^=\{\{([\s\S]*)\}\}$/.exec(v); return m ? m[1] : JSON.stringify(v); };
for (const n of wf.nodes) {
  const p = n.parameters;
  if (n.name === '⚙️ الإعدادات') p.assignments.assignments[0].value = 'S';
  if (n.type === 'n8n-nodes-base.facebookTrigger') { n.type = 'n8n-nodes-base.code'; n.typeVersion = 2; n.parameters = { jsCode: 'return $input.first().json.body.entry.map((e) => ({ json: e }));' }; }
  else if (n.type === 'n8n-nodes-base.googleSheets') {
    const tab = p.sheetName.value;
    const flags = {};
    if (p.operation === 'read') n.parameters = { method: 'GET', url: `${S}/sheets/${tab}`, options: {} };
    else n.parameters = { method: 'POST', url: `${S}/sheets/${tab}/${p.operation}${p.operation === 'update' ? '?match=' + encodeURIComponent(p.columns.matchingColumns[0]) : ''}`, sendBody: true, specifyBody: 'json', jsonBody: '={{ JSON.stringify($json) }}', options: {} };
    n.type = 'n8n-nodes-base.httpRequest'; n.typeVersion = 4.2;
  } else if (n.type === 'n8n-nodes-base.facebookGraphApi') {
    const q = expr(p.options.queryParametersJson);
    n.type = 'n8n-nodes-base.httpRequest'; n.typeVersion = 4.2;
    if (p.sendBinaryData) {
      n.parameters = { method: 'POST', url: `${S}/graph`, sendBody: true, contentType: 'multipart-form-data',
        bodyParameters: { parameters: [
          { parameterType: 'formData', name: 'params', value: `={{ encodeURIComponent(${q}) }}` },
          { parameterType: 'formBinaryData', name: 'filedata', inputDataFieldName: 'data' },
        ] }, options: {} };
    } else {
      n.parameters = { method: 'POST', url: `${S}/graph`, sendBody: true, specifyBody: 'json', jsonBody: `={{ JSON.stringify({ params: JSON.parse(${q}) }) }}`, options: {} };
    }
  } else if (n.type === 'n8n-nodes-base.httpRequest' && p.nodeCredentialType === 'googlePalmApi') {
    p.url = p.url.replace('https://generativelanguage.googleapis.com', 'http://127.0.0.1:5799'); n.credentials = CRED;
  } else if (n.type === '@n8n/n8n-nodes-langchain.googleGemini') {
    n.credentials = CRED;
    for (const k of ['audioUrls', 'imageUrls']) if (p[k]) p[k] = p[k];
  } else if (n.type === '@n8n/n8n-nodes-langchain.lmChatGoogleGemini') n.credentials = CRED;
}
wf.nodes.push({ parameters: { httpMethod: 'POST', path: 'msgr', responseMode: 'onReceived', options: {} }, id: 'wh-m', name: 'Webhook', type: 'n8n-nodes-base.webhook', typeVersion: 2, position: [-200, 0], webhookId: 'msgr-hook' });
wf.connections['Webhook'] = { main: [[{ node: 'Facebook Trigger', type: 'main', index: 0 }]] };
wf.id = 'clinicMsgrTest1'; wf.name = 'messenger real-n8n test';
fs.writeFileSync('variant.json', JSON.stringify(wf, null, 1));
fs.writeFileSync('creds.json', JSON.stringify([{ id: 'fakeGemini01', name: 'Fake Gemini', type: 'googlePalmApi', data: { host: 'http://127.0.0.1:5799', apiKey: 'FAKE_KEY_123' } }]));
console.log('ok');
