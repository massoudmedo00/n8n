// نسخة وهمية من Google Sheets API (values:batchGet / append / batchUpdate / PUT)
// مع تأخير عشوائي لمحاكاة الشبكة، وإمكانية حقن أخطاء.
const { sleep } = require('./engine');

const colIdx = (letters) => letters.split('').reduce((n, c) => n * 26 + (c.charCodeAt(0) - 64), 0) - 1;

class FakeSheets {
  constructor(tabs, opts = {}) {
    this.tabs = JSON.parse(JSON.stringify(tabs));
    this.opts = { minLatency: 20, maxLatency: 250, ...opts };
    this.calls = { read: 0, write: 0 };
    this.log = [];
  }
  lat() { return sleep(this.opts.minLatency + Math.random() * (this.opts.maxLatency - this.opts.minLatency)); }
  tabOf(range) {
    const name = decodeURIComponent(range).split('!')[0];
    if (!this.tabs[name]) throw new Error('400 Unable to parse range: ' + range);
    return name;
  }

  async request(method, url, body) {
    const u = new URL(url);
    const m = /\/v4\/spreadsheets\/([^/]+)\/(.*)$/.exec(decodeURIComponent(u.pathname));
    if (!m) throw new Error('404 bad url ' + url);
    if (m[1] !== this.opts.sheetId) throw new Error('404 Requested entity was not found (sheet id)');
    const rest = m[2];
    const isRead = method === 'GET';
    this.calls[isRead ? 'read' : 'write']++;
    this.log.push(`${method} ${rest}`);
    if (this.opts.failRate && Math.random() < this.opts.failRate) {
      await this.lat();
      throw new Error('429 Quota exceeded (simulated)');
    }
    await this.lat();

    if (method === 'GET' && rest === 'values:batchGet') {
      const ranges = u.searchParams.getAll('ranges');
      return { valueRanges: ranges.map((r) => ({ range: r, values: this.read(r) })) };
    }
    if (method === 'GET' && rest.startsWith('values/')) {
      const r = rest.slice(7);
      return { range: r, values: this.read(r) };
    }
    if (method === 'POST' && rest.endsWith(':append')) {
      const r = rest.slice(7, -7);
      const tab = this.tabOf(r);
      if (u.searchParams.get('valueInputOption') !== 'RAW') throw new Error('expected RAW');
      for (const row of body.values) this.tabs[tab].push(row.map((x) => (x == null ? '' : String(x))));
      const rowNo = this.tabs[tab].length;
      if (this.opts.lostResponseRate && Math.random() < this.opts.lostResponseRate) {
        await this.lat();
        throw new Error('ECONNRESET (simulated: written but response lost)');
      }
      await this.lat();
      return { updates: { updatedRange: `${tab}!A${rowNo}`, updatedRows: body.values.length } };
    }
    if (method === 'POST' && rest === 'values:batchUpdate') {
      for (const d of body.data) this.writeRange(d.range, d.values);
      await this.lat();
      return { totalUpdatedCells: body.data.length };
    }
    if (method === 'PUT' && rest.startsWith('values/')) {
      this.writeRange(rest.slice(7), body.values);
      await this.lat();
      return { updatedRange: rest.slice(7) };
    }
    throw new Error(`unsupported ${method} ${rest}`);
  }

  read(range) {
    const tab = this.tabOf(range);
    // نُرجع نسخة (لقطة) مثل الـ API الحقيقي، بدون الخلايا الفارغة في آخر الصف
    return this.tabs[tab].map((r) => { const c = [...r]; while (c.length && c[c.length - 1] === '') c.pop(); return c; });
  }
  writeRange(range, values) {
    const tab = this.tabOf(range);
    const a1 = decodeURIComponent(range).split('!')[1].split(':')[0];
    const mm = /^([A-Z]+)(\d+)$/.exec(a1);
    if (!mm) throw new Error('bad A1 ' + range);
    const col = colIdx(mm[1]); const row = Number(mm[2]) - 1;
    values.forEach((vals, i) => {
      const r = this.tabs[tab][row + i] || (this.tabs[tab][row + i] = []);
      vals.forEach((v, j) => { r[col + j] = String(v); });
    });
  }
  objects(tab) {
    const [h, ...rows] = this.tabs[tab];
    return rows.map((r, i) => Object.fromEntries([['_row', i + 2], ...h.map((k, j) => [k, r[j] ?? ''])]));
  }
}

module.exports = { FakeSheets };
