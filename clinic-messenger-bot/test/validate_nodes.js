// يتحقق من كل عقدة في workflow.json باستعمال تعريفات n8n الرسمية
// التشغيل (داخل مجلد فيه n8n مثبت): node validate_nodes.js /مسار/workflow.json
const path = require('path');
const { NodeHelpers } = require('n8n-workflow');
const wf = require(process.argv[2]);
const base = path.dirname(require.resolve('n8n-nodes-base/package.json'));
const lc = path.dirname(require.resolve('@n8n/n8n-nodes-langchain/package.json'));
const pkgNodes = (dir) => require(path.join(dir, 'package.json')).n8n.nodes.map((f) => path.join(dir, f));
const files = [...pkgNodes(base), ...pkgNodes(lc)];
function load(type) {
  const short = type.split('.').pop().toLowerCase();
  for (const f of files) {
    if (!path.basename(f).toLowerCase().startsWith(short + '.node')) continue;
    const mod = require(f); const Cls = Object.entries(mod).filter(([k]) => k.toLowerCase() === short).map(([, v]) => v)[0] || Object.values(mod).find((x) => typeof x === "function" && x.prototype); if (!Cls) continue; let inst; try { inst = new Cls(); } catch (e) { continue; }
    const d = inst.description || inst.baseDescription;
    if (d && (d.name === short || d.name.toLowerCase() === short)) return inst;
  }
  throw new Error('type not found ' + type);
}
let problems = 0;
for (const node of wf.nodes) {
  const inst = load(node.type);
  let desc = inst.description;
  if (inst.nodeVersions) {
    const v = inst.nodeVersions[node.typeVersion];
    if (!v) { console.log('❌', node.name, 'unknown version', node.typeVersion, Object.keys(inst.nodeVersions)); problems++; continue; }
    desc = v.description;
  } else {
    const vs = [].concat(desc.version);
    if (!vs.includes(node.typeVersion)) { console.log('❌', node.name, 'bad version', node.typeVersion, vs); problems++; continue; }
  }
  const full = NodeHelpers.getNodeParameters(desc.properties, node.parameters, true, false, node, desc);
  const issues = NodeHelpers.getNodeParametersIssues(desc.properties, { ...node, parameters: full }, desc);
  // unknown keys we set that the node doesn't know
  const known = new Set(Object.keys(full || {}));
  const unknown = Object.keys(node.parameters).filter((k) => !known.has(k));
  const msg = [];
  // check option keys inside collections are known for this node/version
  for (const prop of desc.properties) {
    if (prop.type !== 'collection' || !node.parameters[prop.name] || typeof node.parameters[prop.name] !== 'object') continue;
    if (!NodeHelpers.displayParameter(full, prop, { ...node, parameters: full }, desc)) continue;
    const allowed = new Set((prop.options || []).map((o) => o.name));
    const bad = Object.keys(node.parameters[prop.name]).filter((k) => !allowed.has(k));
    if (bad.length && !msg.some((x) => x.includes(prop.name + '.'))) {
      // the same name can be declared several times with different displayOptions
      const all = new Set(desc.properties.filter((p) => p.name === prop.name).flatMap((p) => (p.options || []).map((o) => o.name)));
      const reallyBad = bad.filter((k) => !all.has(k));
      if (reallyBad.length) msg.push(`unknown ${prop.name}.${reallyBad.join(',')}`);
    }
  }
  if (issues && issues.parameters) msg.push('issues: ' + JSON.stringify(issues.parameters));
  if (unknown.length) msg.push('ignored params: ' + unknown.join(','));
  if (msg.length) { problems++; console.log('⚠️ ', node.name, `(${node.type} v${node.typeVersion})`, msg.join(' | ')); }
  else console.log('✅', node.name);
}
console.log(problems ? `\n${problems} nodes with problems` : '\nALL NODES VALID');
