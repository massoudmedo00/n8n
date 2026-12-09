// 🎓 نحفظو أسلوب صاحب المتجر: نقراو تحليل Gemini، نمسحو أي سعر ولا رقم هاتف، ونكتبو ملخص قصير يدخل في سياق البوت
const r = $input.first().json || {};
const prep = $('🎓 تجهيز المحادثات').first().json;
const raw = String((((((r.candidates || [])[0] || {}).content || {}).parts || []).map((p) => p.text || '').join('')) || '');
// Gemini (خاصة lite) ساعات يرجع JSON فيه غلطة صغيرة (ينسى { قبل "q" في faq) — نصلحوها، وإذا مازال نقراو كل حقل وحدو
const body = ((raw.replace(/```(?:json)?/gi, '').match(/\{[\s\S]*\}/) || [''])[0]);
const tryParse = (t) => { try { return JSON.parse(t); } catch (e) { return null; } };
let a = tryParse(body) || tryParse(body.replace(/\}\s*,\s*"q"\s*:/g, '}, {"q":')) || {};
if (!a.style && !a.phrases) {
  const strs = (t) => (String(t || '').match(/"(?:[^"\\]|\\.)*"/g) || []).map((x) => tryParse(x)).filter((x) => typeof x === 'string');
  const field = (k) => { const m = body.match(new RegExp('"' + k + '"\\s*:\\s*("(?:[^"\\\\]|\\\\.)*"|\\[[\\s\\S]*?\\])')); return m ? m[1] : ''; };
  const st = tryParse(field('style'));
  const qa = [...body.matchAll(/"q"\s*:\s*("(?:[^"\\]|\\.)*")\s*,\s*"a"\s*:\s*("(?:[^"\\]|\\.)*")/g)].map((m) => ({ q: tryParse(m[1]), a: tryParse(m[2]) }));
  a = { style: typeof st === 'string' ? st : '', phrases: strs(field('phrases')), avoid: strs(field('avoid')), faq: qa };
}
const clean = (t, n = 300) => String(t || '')
  .replace(/(\+?213|0)\s*[567](?:[\s.-]?\d){8}/g, '')
  .replace(/\d[\d\s.,]*\s*(دج|دينار|da\b|dzd|د\.ج)/gi, '')
  .replace(/\s+/g, ' ').trim().slice(0, n);
const list = (x, n) => (Array.isArray(x) ? x : []).map((v) => (typeof v === 'string' ? clean(v, 120) : v)).filter(Boolean).slice(0, n);
const phrases = list(a.phrases, 20);
const avoid = list(a.avoid, 8);
const faq = (Array.isArray(a.faq) ? a.faq : []).map((f) => ({ q: clean(f && f.q, 140), a: clean(f && f.a, 260) })).filter((f) => f.q && f.a).slice(0, 20);
const parts = [];
if (clean(a.style, 900)) parts.push('- طريقة الهدرة: ' + clean(a.style, 900));
if (phrases.length) parts.push('- عبارات يستعملها: ' + phrases.map((p) => `«${p}»`).join('، '));
if (avoid.length) parts.push('- ما يقولهاش: ' + avoid.join('، '));
if (faq.length) parts.push('- أسئلة يعاودوها الزبائن وكيفاش يجاوب (الأسعار دايماً من الجدول):\n' + faq.map((f) => `  • ${f.q} ← ${f.a}`).join('\n'));
const style = parts.join('\n').slice(0, 4500);
return [{ json: { ok: style.length > 40, style, convs: prep.convs, owner_msgs: prep.owner_msgs, ref_convs: prep.ref_convs || 0, phrases: phrases.length, faq: faq.length } }];
