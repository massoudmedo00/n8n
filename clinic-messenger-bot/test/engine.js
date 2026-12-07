// محرك مصغّر يشغّل workflow.json كما يفعل n8n (العقد المستعملة في بوت مسنجر فقط)
// يحاكي: تعدد العناصر، executeOnce، alwaysOutputData، onError، إعادة المحاولة، واستدعاء الـ workflow لنفسه.
const AsyncFunction = Object.getPrototypeOf(async () => {}).constructor;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function makeDollar(runData) {
  return (name) => {
    const items = runData[name];
    return {
      isExecuted: !!items,
      first() { if (!items) throw new Error(`Node "${name}" hasn't been executed`); return items[0]; },
      all(branch) {
        if (branch === 1) return runData[name + '#1'] || [];
        if (!items) throw new Error(`Node "${name}" hasn't been executed`); return items;
      },
      get item() { return this.first(); },
    };
  };
}
function evalExpr(value, ctx) {
  if (typeof value !== 'string' || !value.startsWith('=')) return value;
  const tpl = value.slice(1);
  const run = (code) => new Function('$json', '$', '$workflow', '$runIndex', `return (${code});`)(ctx.$json, ctx.$, ctx.$workflow, ctx.$runIndex || 0);
  const whole = /^\s*\{\{([\s\S]*)\}\}\s*$/.exec(tpl);
  if (whole && !whole[1].includes('}}')) return run(whole[1]);
  return tpl.replace(/\{\{([\s\S]*?)\}\}/g, (_, code) => { const v = run(code); return typeof v === 'object' ? JSON.stringify(v) : String(v); });
}
function evalDeep(v, ctx) {
  if (typeof v === 'string') return evalExpr(v, ctx);
  if (Array.isArray(v)) return v.map((x) => evalDeep(x, ctx));
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, evalDeep(x, ctx)]));
  return v;
}
function checkCondition(cond, ctx) {
  const left = evalExpr(cond.leftValue, ctx); const right = evalExpr(cond.rightValue, ctx);
  const { type, operation } = cond.operator;
  if (type === 'boolean' && operation === 'true') return left === true || left === 'true';
  if (type === 'number' && operation === 'gt') return Number(left) > Number(right);
  if (type === 'string' && operation === 'equals') return String(left) === String(right);
  if (type === 'string' && operation === 'notEmpty') return left !== undefined && left !== null && String(left) !== '';
  throw new Error('operator not supported: ' + type + '.' + operation);
}

class Engine {
  constructor(workflow, services) {
    this.wf = workflow;
    this.byName = Object.fromEntries(workflow.nodes.map((n) => [n.name, n]));
    this.s = services; // { sheets, agent, gemini, graph, tts }
    this.pending = new Set();
    this.errors = [];
    this.subNodes = {};
    for (const [from, c] of Object.entries(workflow.connections)) {
      for (const [type, outs] of Object.entries(c)) {
        if (type === 'main') continue;
        for (const o of outs.flat()) (this.subNodes[o.node] ||= {})[type] = this.byName[from];
      }
    }
  }
  // يشغّل الحدث ثم ينتظر انتهاء كل التنفيذات الفرعية
  // يحاكي طلب POST من فيسبوك: جسم خام + توقيع x-hub-signature-256
  async runAndWait(entryItems, { badSignature = false } = {}) {
    const trig = this.wf.nodes.find((n) => n.type === 'n8n-nodes-base.webhook' && n.parameters.httpMethod === 'POST');
    if (!trig.parameters.options?.rawBody) throw new Error('POST webhook must keep raw body');
    if (trig.parameters.responseMode !== 'onReceived') throw new Error('Facebook needs an immediate 200');
    const body = { object: 'page', entry: entryItems.map((i) => i.json) };
    const raw = Buffer.from(JSON.stringify(body));
    const sig = require('crypto').createHmac('sha256', badSignature ? 'wrong-secret' : this.s.appSecret).update(raw).digest('hex');
    const item = { json: { headers: { 'x-hub-signature-256': 'sha256=' + sig }, params: {}, query: {}, body }, binary: { data: { data: raw.toString('base64'), mimeType: 'application/json' } } };
    await this.startExecution(trig.name, [item]);
    while (this.pending.size) await Promise.allSettled([...this.pending]);
  }
  // يحاكي طلب GET للتحقق من فيسبوك ويرجّع الرد
  async verifyGet(query) {
    const trig = this.wf.nodes.find((n) => n.type === 'n8n-nodes-base.webhook' && n.parameters.httpMethod === 'GET');
    if (trig.parameters.path !== this.wf.nodes.find((n) => n.type === 'n8n-nodes-base.webhook' && n.parameters.httpMethod === 'POST').parameters.path) throw new Error('GET and POST paths differ');
    this.lastResponse = null;
    await this.startExecution(trig.name, [{ json: { headers: {}, params: {}, query, body: {} } }]);
    return this.lastResponse;
  }
  async startExecution(startName, items) {
    const runData = { [startName]: items };
    await this.next(startName, 0, runData);
  }
  async next(name, outputIndex, runData) {
    const targets = this.wf.connections[name]?.main?.[outputIndex] || [];
    for (const t of targets) await this.exec(t.node, runData[name], runData);
  }
  async exec(name, inputItems, runData) {
    const node = this.byName[name];
    if (!node) throw new Error('missing node ' + name);
    let items = node.executeOnce ? inputItems.slice(0, 1) : inputItems;
    // مثل n8n الحقيقي: عقدة Google Sheets للكتابة مع onError=continue تمسك الخطأ بروحها → إعادة المحاولة ما تخدمش
    const sheetsWriteCaught = node.type === 'n8n-nodes-base.googleSheets' && node.parameters.operation !== 'read' && String(node.onError || '').startsWith('continue');
    const tries = node.retryOnFail && !sheetsWriteCaught ? node.maxTries || 3 : 1;
    const runs = (runData.__runs ||= {});
    this.curRunIndex = runs[name] || 0;
    runs[name] = this.curRunIndex + 1;
    let out; let outIndex = 0; let errored = false;
    for (let attempt = 1; ; attempt++) {
      try { ({ out, outIndex } = await this.execType(node, items, runData)); break; } catch (err) {
        if (attempt < tries) { await sleep((node.waitBetweenTries || 1000) / 100); continue; }
        if (node.onError === 'continueErrorOutput') { out = items.map(() => ({ json: { error: err.message } })); outIndex = 1; errored = true; break; }
        if (node.onError === 'continueRegularOutput') { out = items.map(() => ({ json: { error: err.message } })); outIndex = 0; break; }
        err.message = `[${name}] ${err.message}`; throw err;
      }
    }
    // مثل n8n الحقيقي: خطأ على مخرج الأخطاء + alwaysOutputData → المخرج 0 يطلع عنصر فارغ تاني (المساران يخدمو)
    if (errored) {
      runData[name + '#1'] = out; runData[name] = out;
      await this.next(name, 1, runData);
      if (!node.alwaysOutputData) return;
      out = [{ json: {} }]; outIndex = 0;
    }
    if ((!out || !out.length) && node.alwaysOutputData) out = [{ json: {} }];
    if (!out || !out.length) return;
    runData[name] = out;
    await this.next(name, outIndex, runData);
  }
  ctxFor(item, runData) { return { $json: item.json, $: makeDollar(runData), $workflow: { id: 'WF_SELF' }, $runIndex: (runData.__runs && this.curRunIndex) || 0 }; }
  async perItem(items, runData, fn) {
    const out = [];
    for (const it of items) out.push(...[].concat(await fn(this.ctxFor(it, runData), it)));
    return out;
  }

  async execType(node, items, runData) {
    const p = node.parameters;
    const one = (json, binary) => ({ json, ...(binary ? { binary } : {}) });
    switch (node.type) {
      case 'n8n-nodes-base.executeWorkflowTrigger': return { out: items, outIndex: 0 };
      case 'n8n-nodes-base.wait': { await sleep((p.amount || 1) * 10); return { out: items, outIndex: 0 }; }
      case 'n8n-nodes-base.crypto': {
        if (p.action !== 'hmac' || p.type !== 'SHA256' || !p.binaryData || p.encoding !== 'hex') throw new Error('crypto config');
        const out = items.map((it) => {
          const buf = Buffer.from(it.binary[p.binaryPropertyName].data, 'base64');
          return { json: { ...it.json, [p.dataPropertyName]: require('crypto').createHmac('sha256', this.s.appSecret).update(buf).digest('hex') }, binary: it.binary };
        });
        return { out, outIndex: 0 };
      }
      case 'n8n-nodes-base.respondToWebhook': {
        this.lastResponse = { code: p.options?.responseCode ?? 200, body: evalExpr(p.responseBody, this.ctxFor(items[0], runData)) };
        return { out: items, outIndex: 0 };
      }
      case 'n8n-nodes-base.set': {
        const out = await this.perItem(items, runData, (ctx) => {
          const json = p.includeOtherFields ? { ...ctx.$json } : {};
          for (const a of p.assignments.assignments) json[a.name] = evalExpr(a.value, ctx);
          return one(json);
        });
        return { out, outIndex: 0 };
      }
      case 'n8n-nodes-base.code': {
        const $input = { first: () => items[0], all: () => items };
        const res = await new AsyncFunction('$input', '$', p.jsCode)($input, makeDollar(runData));
        return { out: res, outIndex: 0 };
      }
      case 'n8n-nodes-base.if': {
        const ok = p.conditions.conditions.every((c) => checkCondition(c, this.ctxFor(items[0], runData)));
        return { out: items, outIndex: ok ? 0 : 1 };
      }
      case 'n8n-nodes-base.switch': {
        const ctx = this.ctxFor(items[0], runData); const rules = p.rules.values;
        for (let i = 0; i < rules.length; i++) {
          const cs = rules[i].conditions;
          const hit = cs.combinator === 'or' ? cs.conditions.some((c) => checkCondition(c, ctx)) : cs.conditions.every((c) => checkCondition(c, ctx));
          if (hit) return { out: items, outIndex: i };
        }
        return { out: items, outIndex: rules.length };
      }
      case 'n8n-nodes-base.executeWorkflow': {
        const target = this.wf.nodes.find((n) => n.type === 'n8n-nodes-base.executeWorkflowTrigger');
        if (evalExpr(p.workflowId.value, this.ctxFor(items[0], runData)) !== 'WF_SELF') throw new Error('workflowId is not self');
        for (const it of items) {
          const pr = this.startExecution(target.name, [{ json: { ...it.json } }])
            .catch((e) => this.errors.push(e))
            .finally(() => this.pending.delete(pr));
          this.pending.add(pr);
          if (p.options?.waitForSubWorkflow !== false) await pr;
        }
        return { out: items, outIndex: 0 };
      }
      case 'n8n-nodes-base.googleSheets': {
        const ctx = this.ctxFor(items[0], runData);
        const docId = evalExpr(p.documentId.value, ctx);
        const sheet = p.sheetName.value;
        if (p.operation === 'read') {
          const out = await this.perItem(items, runData, async () => (await this.s.sheets.nodeRead(docId, sheet)).map((r) => one(r)));
          return { out, outIndex: 0 };
        }
        if (p.operation === 'append') {
          if (p.columns.mappingMode !== 'autoMapInputData') throw new Error('test supports autoMap only');
          await this.s.sheets.nodeAppend(docId, sheet, items.map((i) => i.json), p.options);
          return { out: items, outIndex: 0 };
        }
        if (p.operation === 'update') {
          await this.s.sheets.nodeUpdate(docId, sheet, items.map((i) => i.json), p.columns.matchingColumns[0], p.options);
          return { out: items, outIndex: 0 };
        }
        if (p.operation === 'appendOrUpdate') {
          await this.s.sheets.nodeUpsert(docId, sheet, items.map((i) => i.json), p.columns.matchingColumns[0]);
          return { out: items, outIndex: 0 };
        }
        throw new Error('sheets op ' + p.operation);
      }
      case '@n8n/n8n-nodes-langchain.googleGemini': {
        const out = await this.perItem(items, runData, async (ctx) => {
          const url = evalExpr(p.inputType === 'url' ? (p.audioUrls || p.imageUrls) : '', ctx);
          const text = await this.s.gemini({ resource: p.resource, operation: p.operation, url, prompt: p.text });
          return one({ content: { parts: [{ text }], role: 'model' }, finishReason: 'STOP' });
        });
        return { out, outIndex: 0 };
      }
      case '@n8n/n8n-nodes-langchain.agent': {
        const mem = this.subNodes[node.name]?.ai_memory;
        if (!this.subNodes[node.name]?.ai_languageModel) throw new Error('agent without model');
        const out = await this.perItem(items, runData, async (ctx) => {
          const text = evalExpr(p.text, ctx);
          const system = evalExpr(p.options.systemMessage, ctx);
          const sessionKey = mem ? evalExpr(mem.parameters.sessionKey, ctx) : null;
          const history = sessionKey ? this.s.memory.get(sessionKey) : [];
          const output = await this.s.agent({ text, system, history, sessionKey, runData });
          if (sessionKey) this.s.memory.add(sessionKey, text, output, mem.parameters.contextWindowLength);
          return one({ output });
        });
        return { out, outIndex: 0 };
      }
      case 'n8n-nodes-base.facebookGraphApi': {
        const out = await this.perItem(items, runData, async (ctx, it) => {
          const params = JSON.parse(evalExpr(p.options.queryParametersJson, ctx));
          let file = null;
          if (p.sendBinaryData) {
            const [field, prop] = p.binaryPropertyName.split(':');
            if (!it.binary?.[prop]) throw new Error('binary missing');
            file = { field, ...it.binary[prop] };
          }
          await this.s.graph({ path: `${p.graphApiVersion}/${p.node}/${p.edge}`, method: p.httpRequestMethod, params, file });
          return one({ recipient_id: 'x', message_id: 'm' });
        });
        return { out, outIndex: 0 };
      }
      case 'n8n-nodes-base.httpRequest': {
        const out = await this.perItem(items, runData, async (ctx) => {
          if (p.nodeCredentialType !== 'googlePalmApi') throw new Error('unexpected http credential');
          const url = evalExpr(p.url, ctx); const body = JSON.parse(evalExpr(p.jsonBody, ctx));
          return one(await this.s.tts({ url, body }));
        });
        return { out, outIndex: 0 };
      }
      case 'n8n-nodes-base.convertToFile': {
        const out = await this.perItem(items, runData, async (ctx, it) => {
          if (p.operation !== 'toBinary') throw new Error('convert op');
          const b64 = it.json[p.sourceProperty];
          if (!b64) throw new Error('no base64');
          return one({}, { [p.binaryPropertyName]: { data: b64, mimeType: p.options.mimeType, fileName: p.options.fileName } });
        });
        return { out, outIndex: 0 };
      }
      default: throw new Error('node type not supported in test engine: ' + node.type);
    }
  }
}
module.exports = { Engine, sleep };
