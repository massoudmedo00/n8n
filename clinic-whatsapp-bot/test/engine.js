// محرك مصغّر يشغّل workflow.json كما يفعل n8n (العقد المستعملة في البوت فقط)
// الهدف: اختبار التوصيلات والتعبيرات وعُقد الكود الحقيقية بدون خدمات خارجية.
const AsyncFunction = Object.getPrototypeOf(async () => {}).constructor;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function makeDollar(runData) {
  return (name) => {
    const items = runData[name];
    return {
      isExecuted: !!items,
      first() {
        if (!items) throw new Error(`Node "${name}" hasn't been executed`);
        return items[0];
      },
      get item() { return this.first(); },
    };
  };
}

function evalExpr(value, ctx) {
  if (typeof value !== 'string' || !value.startsWith('=')) return value;
  const tpl = value.slice(1);
  const run = (code) => new Function('$json', '$', `return (${code});`)(ctx.$json, ctx.$);
  const whole = /^\s*\{\{([\s\S]*)\}\}\s*$/.exec(tpl);
  if (whole && !whole[1].includes('}}')) return run(whole[1]);
  return tpl.replace(/\{\{([\s\S]*?)\}\}/g, (_, code) => {
    const v = run(code);
    return typeof v === 'object' ? JSON.stringify(v) : String(v);
  });
}

function checkCondition(cond, ctx) {
  const left = evalExpr(cond.leftValue, ctx);
  const right = evalExpr(cond.rightValue, ctx);
  const { type, operation } = cond.operator;
  if (type === 'boolean' && operation === 'true') return left === true || left === 'true';
  if (type === 'number' && operation === 'gt') return Number(left) > Number(right);
  if (type === 'string' && operation === 'equals') return String(left) === String(right);
  throw new Error('operator not supported in test engine: ' + type + '.' + operation);
}

class Engine {
  constructor(workflow, services) {
    this.wf = workflow;
    this.byName = Object.fromEntries(workflow.nodes.map((n) => [n.name, n]));
    this.s = services; // { sheets, llm, whatsapp }
  }

  async run(triggerJson) {
    const runData = {};
    const trace = [];
    const trigger = this.wf.nodes.find((n) => n.type === 'n8n-nodes-base.whatsAppTrigger');
    runData[trigger.name] = [{ json: triggerJson }];
    await this.next(trigger.name, 0, runData, trace);
    return { runData, trace };
  }

  async next(name, outputIndex, runData, trace) {
    const targets = this.wf.connections[name]?.main?.[outputIndex] || [];
    for (const t of targets) await this.exec(t.node, runData[name], runData, trace);
  }

  async exec(name, inputItems, runData, trace) {
    const node = this.byName[name];
    if (!node) throw new Error('missing node ' + name);
    trace.push(name);
    const $ = makeDollar(runData);
    const $json = inputItems[0].json;
    const ctx = { $json, $ };
    const p = node.parameters;
    const tries = node.retryOnFail ? node.maxTries || 3 : 1;
    let out; let outIndex = 0;

    for (let attempt = 1; ; attempt++) {
      try {
        ({ out, outIndex } = await this.execType(node, p, ctx, inputItems, runData));
        break;
      } catch (err) {
        if (attempt < tries) { await sleep((node.waitBetweenTries || 1000) / 100); continue; }
        if (node.onError === 'continueErrorOutput') { out = [{ json: { error: err.message } }]; outIndex = 1; break; }
        if (node.onError === 'continueRegularOutput') { out = [{ json: { error: err.message } }]; outIndex = 0; break; }
        err.message = `[${name}] ${err.message}`;
        throw err;
      }
    }
    if (!out || out.length === 0) return; // n8n يتوقف عند عدم وجود عناصر
    runData[name] = out;
    await this.next(name, outIndex, runData, trace);
  }

  async execType(node, p, ctx, inputItems, runData) {
    switch (node.type) {
      case 'n8n-nodes-base.set': {
        const json = p.includeOtherFields ? { ...ctx.$json } : {};
        for (const a of p.assignments.assignments) json[a.name] = evalExpr(a.value, ctx);
        return { out: [{ json }], outIndex: 0 };
      }
      case 'n8n-nodes-base.code': {
        const $input = { first: () => inputItems[0], all: () => inputItems };
        const fn = new AsyncFunction('$input', '$', p.jsCode);
        const res = await fn($input, ctx.$);
        return { out: res, outIndex: 0 };
      }
      case 'n8n-nodes-base.if': {
        const ok = p.conditions.conditions.every((c) => checkCondition(c, ctx));
        return { out: inputItems, outIndex: ok ? 0 : 1 };
      }
      case 'n8n-nodes-base.switch': {
        const rules = p.rules.values;
        for (let i = 0; i < rules.length; i++) {
          const cs = rules[i].conditions;
          const hit = cs.combinator === 'or' ? cs.conditions.some((c) => checkCondition(c, ctx)) : cs.conditions.every((c) => checkCondition(c, ctx));
          if (hit) return { out: inputItems, outIndex: i };
        }
        return { out: inputItems, outIndex: rules.length };
      }
      case 'n8n-nodes-base.httpRequest': {
        if (p.nodeCredentialType !== 'googleSheetsOAuth2Api') throw new Error('unexpected credential');
        const url = evalExpr(p.url, ctx);
        const body = p.sendBody ? JSON.parse(evalExpr(p.jsonBody, ctx)) : undefined;
        const res = await this.s.sheets.request(p.method, url, body);
        return { out: [{ json: res }], outIndex: 0 };
      }
      case 'n8n-nodes-base.whatsApp': {
        const to = evalExpr(p.recipientPhoneNumber, ctx);
        const text = evalExpr(p.textBody, ctx);
        const from = evalExpr(p.phoneNumberId, ctx);
        await this.s.whatsapp.send({ from, to, text });
        return { out: [{ json: { messages: [{ id: 'wamid.out' }] } }], outIndex: 0 };
      }
      case '@n8n/n8n-nodes-langchain.chainLlm': {
        const prompt = evalExpr(p.text, ctx);
        const system = p.messages.messageValues[0].message;
        const text = await this.s.llm({ prompt, system, runData });
        return { out: [{ json: { text } }], outIndex: 0 };
      }
      default:
        throw new Error('node type not supported in test engine: ' + node.type);
    }
  }
}

module.exports = { Engine, evalExpr, sleep };
