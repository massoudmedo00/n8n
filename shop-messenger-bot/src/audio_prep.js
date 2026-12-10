// 🎧 تجهيز الصوت: فوكال مسنجر يجي ملف MP4/M4A (ftyp) وGemini ساعات يرفضو ("malformed") →
// نخرجو صوت AAC من داخل الـ MP4 ونحطولو رؤوس ADTS (audio/aac مقبول رسمياً). الأنواع الأخرى (ogg/mp3/wav/aac) تفوت كيما هي.
const SNIFF = (b) => {
  if (b.length > 12 && b.toString('latin1', 4, 8) === 'ftyp') return 'mp4';
  if (b[0] === 0xff && (b[1] & 0xf6) === 0xf0) return 'audio/aac';
  if (b.toString('latin1', 0, 4) === 'OggS') return 'audio/ogg';
  if (b.toString('latin1', 0, 4) === 'RIFF') return 'audio/wav';
  if (b.toString('latin1', 0, 3) === 'ID3' || (b[0] === 0xff && (b[1] & 0xe0) === 0xe0)) return 'audio/mp3';
  if (b.toString('latin1', 0, 4) === 'fLaC') return 'audio/flac';
  return '';
};
function boxes(b, s, e) {
  const out = []; let i = s;
  while (i + 8 <= e) {
    let size = b.readUInt32BE(i); const type = b.toString('latin1', i + 4, i + 8); let h = 8;
    if (size === 1) { size = Number(b.readBigUInt64BE(i + 8)); h = 16; } else if (size === 0) size = e - i;
    if (size < h || i + size > e) break;
    out.push({ type, s: i + h, e: i + size }); i += size;
  }
  return out;
}
const find = (b, s, e, path) => { let cur = [{ s, e }]; for (const t of path) { const nx = []; for (const c of cur) for (const x of boxes(b, c.s, c.e)) if (x.type === t) nx.push(x); cur = nx; } return cur; };
function mp4ToAdts(b) {
  const moov = find(b, 0, b.length, ['moov'])[0]; if (!moov) return null;
  for (const trak of find(b, moov.s, moov.e, ['trak'])) {
    const hdlr = find(b, trak.s, trak.e, ['mdia', 'hdlr'])[0];
    if (!hdlr || b.toString('latin1', hdlr.s + 8, hdlr.s + 12) !== 'soun') continue;
    const stbl = find(b, trak.s, trak.e, ['mdia', 'minf', 'stbl'])[0]; if (!stbl) continue;
    const stsd = find(b, stbl.s, stbl.e, ['stsd'])[0]; if (!stsd) continue;
    const entry = boxes(b, stsd.s + 8, stsd.e)[0]; if (!entry || entry.type !== 'mp4a') continue;
    // AudioSpecificConfig من esds (tag 0x05)
    const esds = boxes(b, entry.s + 28, entry.e).find((x) => x.type === 'esds'); if (!esds) continue;
    let asc = null;
    for (let i = esds.s + 4; i < esds.e - 2; i++) {
      if (b[i] !== 0x05) continue;
      let j = i + 1; let len = 0; for (let k = 0; k < 4; k++) { const v = b[j++]; len = (len << 7) | (v & 0x7f); if (!(v & 0x80)) break; }
      if (len >= 2 && j + len <= esds.e) { asc = b.subarray(j, j + len); break; }
    }
    if (!asc) continue;
    const aot = asc[0] >> 3; const fi = ((asc[0] & 7) << 1) | (asc[1] >> 7); const ch = (asc[1] >> 3) & 0xf;
    if (aot < 1 || aot > 4 || fi > 12 || ch < 1 || ch > 7) continue;
    // أحجام العينات ومواقعها
    const stsz = find(b, stbl.s, stbl.e, ['stsz'])[0]; const stsc = find(b, stbl.s, stbl.e, ['stsc'])[0];
    const stco = find(b, stbl.s, stbl.e, ['stco'])[0]; const co64 = find(b, stbl.s, stbl.e, ['co64'])[0];
    if (!stsz || !stsc || !(stco || co64)) continue;
    const fixed = b.readUInt32BE(stsz.s + 4); const n = b.readUInt32BE(stsz.s + 8);
    const sizes = []; for (let k = 0; k < n; k++) sizes.push(fixed || b.readUInt32BE(stsz.s + 12 + 4 * k));
    const co = stco || co64; const nc = b.readUInt32BE(co.s + 4);
    const offs = []; for (let k = 0; k < nc; k++) offs.push(co64 ? Number(b.readBigUInt64BE(co.s + 8 + 8 * k)) : b.readUInt32BE(co.s + 8 + 4 * k));
    const ns = b.readUInt32BE(stsc.s + 4); const sc = [];
    for (let k = 0; k < ns; k++) sc.push({ first: b.readUInt32BE(stsc.s + 8 + 12 * k), per: b.readUInt32BE(stsc.s + 12 + 12 * k) });
    const parts = []; let si = 0;
    for (let c = 0; c < nc && si < n; c++) {
      let per = 0; for (const x of sc) if (x.first <= c + 1) per = x.per;
      let p = offs[c];
      for (let k = 0; k < per && si < n; k++, si++) {
        const sz = sizes[si]; if (p + sz > b.length) return null;
        const fl = sz + 7; const h = Buffer.alloc(7);
        h[0] = 0xff; h[1] = 0xf1; h[2] = ((aot - 1) << 6) | (fi << 2) | (ch >> 2);
        h[3] = ((ch & 3) << 6) | (fl >> 11); h[4] = (fl >> 3) & 0xff; h[5] = ((fl & 7) << 5) | 0x1f; h[6] = 0xfc;
        parts.push(h, b.subarray(p, p + sz)); p += sz;
      }
    }
    if (!parts.length) return null;
    return Buffer.concat(parts);
  }
  return null;
}
return $input.all().map((it) => {
  const b64 = String(it.json.b64 || '');
  let mime = ''; let out = b64;
  try {
    const b = Buffer.from(b64, 'base64'); const k = SNIFF(b);
    if (k === 'mp4') { const a = mp4ToAdts(b); if (a) { out = a.toString('base64'); mime = 'audio/aac'; } else mime = 'audio/mp4'; } else mime = k;
  } catch (e) { mime = ''; }
  const dl = (() => { try { return $('⬇️ تحميل الصوت').item.binary.data.mimeType || ''; } catch (e) { return ''; } })();
  if (!mime) mime = /video\/mp4|m4a/.test(dl) ? 'audio/mp4' : dl || 'audio/ogg';
  return { json: { b64: out, mime } };
});
