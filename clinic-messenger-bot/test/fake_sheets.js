// Google Sheets وهمي يحاكي سلوك عقدة Google Sheets في n8n (القراءة، الإضافة، التعديل)
// كما قرأناه من كود العقدة الرسمي: الإضافة مع useAppend = قراءتان ثم طلب append ذرّي،
// التعديل = قراءة ثم كتابة للسطر الأول المطابق.
const { sleep } = require('./engine');

class FakeSheets {
  constructor(tabs, opts = {}) {
    this.tabs = JSON.parse(JSON.stringify(tabs));
    this.opts = { minLatency: 20, maxLatency: 250, ...opts };
    this.calls = { read: 0, write: 0 };
  }
  lat() { return sleep(this.opts.minLatency + Math.random() * (this.opts.maxLatency - this.opts.minLatency)); }
  async call(kind, docId, tab) {
    if (docId !== this.opts.sheetId) throw new Error('404 Requested entity was not found');
    if (!this.tabs[tab]) throw new Error(`400 Unable to parse range: ${tab}`);
    this.calls[kind]++;
    await this.lat();
    if (this.opts.failRate && Math.random() < this.opts.failRate) throw new Error('429 Quota exceeded (simulated)');
  }
  rows(tab) {
    const [h, ...rows] = this.tabs[tab];
    return rows.map((r, i) => ({ r, i }))
      .filter(({ r }) => r.some((x) => String(x ?? '') !== ''))
      .map(({ r, i }) => ({ row_number: i + 2, ...Object.fromEntries(h.map((k, j) => [k, r[j] ?? ''])) }));
  }
  async nodeRead(docId, tab) {
    await this.call('read', docId, tab);
    return this.rows(tab).map((r) => ({ ...r }));
  }
  async nodeAppend(docId, tab, objects, options = {}) {
    if (options.cellFormat !== 'RAW') throw new Error('expected RAW');
    await this.call('read', docId, tab); // sheet.getData
    if (options.useAppend) await this.call('read', docId, tab); // appendData → getData
    else throw new Error('test expects useAppend (atomic append)');
    await this.call('write', docId, tab);
    const h = this.tabs[tab][0];
    for (const o of objects) {
      if (options.handlingExtraData !== 'ignoreIt') throw new Error('expected ignoreIt');
      this.tabs[tab].push(h.map((k) => (o[k] === undefined || o[k] === null ? '' : String(o[k]))));
    }
    if (this.opts.lostResponseRate && Math.random() < this.opts.lostResponseRate) throw new Error('ECONNRESET (simulated: written but response lost)');
  }
  async nodeUpdate(docId, tab, objects, matchCol) {
    await this.call('read', docId, tab);
    const h = this.tabs[tab][0];
    const mi = h.indexOf(matchCol);
    if (mi < 0) throw new Error('match column not found');
    await this.call('write', docId, tab);
    for (const o of objects) {
      const row = this.tabs[tab].slice(1).find((r) => String(r[mi]) === String(o[matchCol]));
      if (!row) continue;
      h.forEach((k, j) => { if (k in o && k !== matchCol) row[j] = String(o[k]); });
    }
  }
  async nodeUpsert(docId, tab, objects, matchCol) {
    await this.call('read', docId, tab);
    await this.call('write', docId, tab);
    const h = this.tabs[tab][0]; const mi = h.indexOf(matchCol);
    for (const o of objects) {
      const row = this.tabs[tab].slice(1).find((r) => String(r[mi]) === String(o[matchCol]));
      if (row) h.forEach((k, j) => { if (k in o) row[j] = String(o[k]); });
      else this.tabs[tab].push(h.map((k) => (o[k] === undefined ? '' : String(o[k]))));
    }
  }
  objects(tab) { return this.rows(tab); }
}
module.exports = { FakeSheets };
