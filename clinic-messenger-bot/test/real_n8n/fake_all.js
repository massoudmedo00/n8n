// خدمات وهمية لتشغيل بوت مسنجر داخل n8n حقيقي: Sheets+Graph (5797)، ملفات الوسائط (5798)، Gemini (5799)
const http = require('http');
const fs = require('fs');
const { FakeSheets } = require('../fake_sheets');
const tpl = JSON.parse(fs.readFileSync('' + require('path').join(__dirname, '../../template/sheet_template.json') + '', 'utf8'));
tpl.Clinic.find((r) => r[1] === 'working_days')[2] = 'السبت,الأحد,الاثنين,الثلاثاء,الأربعاء,الخميس,الجمعة';
tpl.Clinic.find((r) => r[1] === 'الموقع')[2] = 'https://example.com/map.png';
const sheets = new FakeSheets(tpl, { sheetId: 'S', minLatency: 30, maxLatency: 300 });
const graph = []; const gemini = [];
const body = (req) => new Promise((r) => { const c = []; req.on('data', (x) => c.push(x)); req.on('end', () => r(Buffer.concat(c))); });
const json = (res, o, h = {}) => { res.writeHead(200, { 'content-type': 'application/json', ...h }); res.end(JSON.stringify(o)); };

http.createServer(async (req, res) => {
  const b = await body(req); const u = new URL(req.url, 'http://x');
  try {
    if (u.pathname === '/state') return json(res, { tabs: sheets.tabs, graph, gemini, calls: sheets.calls });
    let m = /^\/sheets\/(\w+)(?:\/(append|update))?$/.exec(u.pathname);
    if (m) {
      if (!m[2]) return json(res, await sheets.nodeRead('S', m[1]));
      const item = JSON.parse(b.toString());
      if (m[2] === 'append') { await sheets.nodeAppend('S', m[1], [item], { cellFormat: 'RAW', useAppend: true, handlingExtraData: 'ignoreIt' }); return json(res, item); }
      await sheets.nodeUpdate('S', m[1], [item], u.searchParams.get('match')); return json(res, item);
    }
    if (u.pathname === '/graph') {
      const ct = req.headers['content-type'] || '';
      if (ct.startsWith('multipart/form-data')) {
        const raw = b.toString('latin1');
        const params = JSON.parse(decodeURIComponent(/name="params"\r\n\r\n([\s\S]*?)\r\n--/.exec(raw)[1]));
        graph.push({ params, file: { field: /name="(filedata)"; filename/.test(raw) ? 'filedata' : null, riff: raw.includes('RIFF') && raw.includes('WAVE'), bytes: b.length } });
      } else graph.push({ params: JSON.parse(b.toString()).params });
      return json(res, { recipient_id: '1', message_id: 'm' });
    }
    res.statusCode = 404; res.end('nf');
  } catch (e) { res.statusCode = /^\d{3}/.test(e.message) ? Number(e.message.slice(0, 3)) : 500; res.end(JSON.stringify({ error: e.message })); }
}).listen(5797);

http.createServer((req, res) => { // ملفات الوسائط مثل روابط CDN فيسبوك
  const isAudio = req.url.includes('voice');
  res.writeHead(200, { 'content-type': isAudio ? 'audio/mp4' : 'image/jpeg' }); res.end(Buffer.alloc(2048, 7));
}).listen(5798);

let fileN = 0;
http.createServer(async (req, res) => { // Gemini API
  const b = await body(req); const u = new URL(req.url, 'http://x');
  if (u.pathname === '/upload/v1beta/files') { const id = 'f' + (++fileN); return json(res, {}, { 'x-goog-upload-url': `http://127.0.0.1:5799/finalize/${id}?mt=${encodeURIComponent(req.headers['x-goog-upload-header-content-type'])}` }); }
  if (u.pathname.startsWith('/finalize/')) { const id = u.pathname.split('/')[2]; return json(res, { file: { name: `files/${id}`, uri: `http://127.0.0.1:5799/v1beta/files/${id}`, mimeType: u.searchParams.get('mt'), state: 'ACTIVE' } }); }
  const m = /^\/v1beta\/models\/([^:]+):(generateContent|streamGenerateContent)$/.exec(u.pathname);
  if (!m) { res.statusCode = 404; return res.end(JSON.stringify({ error: { message: 'nf ' + u.pathname } })); }
  const reqBody = JSON.parse(b.toString() || '{}');
  const key = req.headers['x-goog-api-key'] || u.searchParams.get('key');
  const all = JSON.stringify(reqBody);
  let parts;
  if (reqBody.generationConfig?.responseModalities?.includes('AUDIO')) {
    parts = [{ inlineData: { mimeType: 'audio/L16;codec=pcm;rate=24000', data: Buffer.alloc(9600, 3).toString('base64') } }];
    gemini.push({ kind: 'tts', model: m[1], key });
  } else if (all.includes('Generate a transcript')) {
    parts = [{ text: all.includes('fileUri') ? 'السلام عليكم، شحال الكشف؟' : 'NO FILE' }]; gemini.push({ kind: 'transcribe', model: m[1], key, hasFile: all.includes('fileUri') });
  } else if (all.includes('صف هذه الصورة')) {
    parts = [{ text: 'وثيقة طبية: نتيجة تحليل دم.' }]; gemini.push({ kind: 'image', model: m[1], key, hasFile: all.includes('fileUri') });
  } else {
    // المساعد: آخر رسالة من المريض + التعليمات (فيها الأوقات المتاحة)
    const contents = reqBody.contents || [];
    const lastUser = [...contents].reverse().find((c) => c.role === 'user');
    const text = (lastUser?.parts || []).map((p) => p.text || '').join(' ');
    const sys = JSON.stringify(reqBody.systemInstruction || reqBody.system_instruction || '');
    const userTurns = contents.filter((c) => c.role === 'user').length;
    const slot = /(\d{4}-\d{2}-\d{2}): (\d{2}:\d{2})/.exec(sys.split('الأوقات المتاحة للحجز').pop());
    let out;
    if (text.includes('احجز')) out = { reply: `تم حجز موعدك ${slot[1]} ${slot[2]} ✅`, action: 'book', date: slot[1], time: slot[2], patient_name: 'مريض تجربة', patient_phone: '0661234567' };
    else if (text.startsWith('🎤')) out = { reply: 'الكشف العام بـ 2000 دج 😊', action: 'none' };
    else if (text.startsWith('🖼️')) out = { reply: 'وصلتني الصورة، سأرسلها للطبيب 🙏', action: 'handoff', reason: 'نتيجة تحليل' };
    else if (text.includes('وين')) out = { reply: 'هذا موقع العيادة 📍', action: 'none', image: 'الموقع' };
    else out = { reply: `أهلا! (عدد رسائلك في الذاكرة: ${userTurns})`, action: 'none' };
    parts = [{ text: JSON.stringify(out) }];
    gemini.push({ kind: 'agent', model: m[1], key, userTurns, sysHasContext: sys.includes('بيانات حقيقية من نظام العيادة') });
  }
  const resp = { candidates: [{ content: { role: 'model', parts }, finishReason: 'STOP', index: 0 }], usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 10, totalTokenCount: 20 } };
  if (m[2] === 'streamGenerateContent') { res.writeHead(200, { 'content-type': 'text/event-stream' }); res.end(`data: ${JSON.stringify(resp)}\n\n`); return; }
  json(res, resp);
}).listen(5799, () => console.log('fakes up'));
