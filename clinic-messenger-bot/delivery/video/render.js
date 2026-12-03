const fs = require('fs'); const { chromium } = require('playwright');
const slides = JSON.parse(fs.readFileSync(process.argv[2], 'utf8')); const out = process.argv[3];
const css = `*{box-sizing:border-box;margin:0;padding:0}body{width:1280px;height:720px;font-family:'DejaVu Sans',sans-serif;direction:rtl;
background:radial-gradient(circle at 85% 15%,#16324f 0,#0b1726 55%,#08111c 100%);color:#e8f0f7;overflow:hidden;position:relative}
.wrap{position:absolute;inset:56px 72px}.badge{display:inline-block;background:#1fb889;color:#04281d;font-weight:700;font-size:24px;padding:8px 22px;border-radius:30px}
h1{font-size:52px;line-height:1.35;margin-top:22px;font-weight:700}.sub{font-size:28px;color:#9fb6cc;margin-top:18px}
.note{position:absolute;bottom:0;right:0;font-size:24px;color:#1fb889}.path{display:flex;flex-wrap:wrap;gap:14px;align-items:center;margin-top:42px}
.chip{background:#12263b;border:2px solid #2b4c6e;border-radius:14px;padding:14px 22px;font-size:27px}.chip.last{border-color:#1fb889;background:#0f2e2a}
.arrow{font-size:30px;color:#4f7aa3}.tip{position:absolute;bottom:0;right:0;left:0;background:#13202f;border-right:6px solid #f2b84b;border-radius:12px;padding:18px 24px;font-size:26px;color:#f5dca6}
ul{list-style:none;margin-top:34px}li{font-size:31px;margin:16px 0;background:#10223a;border-radius:12px;padding:12px 22px}
.center{text-align:center;top:190px}.center h1{font-size:60px}.prog{position:absolute;bottom:22px;left:72px;font-size:20px;color:#5e7d99;direction:ltr}`;
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
  for (let i = 0; i < slides.length; i++) {
    const s = slides[i]; let body;
    if (s.kind === 'title') body = `<div class="wrap center"><h1>${s.title}</h1><div class="sub">${s.sub}</div><div class="sub" style="color:#1fb889;margin-top:40px">${s.note}</div></div>`;
    else if (s.kind === 'list') body = `<div class="wrap"><span class="badge">${s.step}</span><h1>${s.title}</h1><ul>${s.items.map((x) => `<li>${x}</li>`).join('')}</ul></div>`;
    else body = `<div class="wrap"><span class="badge">${s.step}</span><h1>${s.title}</h1><div class="path">${s.path.map((x, j) => `<span class="chip${j === s.path.length - 1 ? ' last' : ''}">${x}</span>${j < s.path.length - 1 ? '<span class="arrow">←</span>' : ''}`).join('')}</div><div class="tip">💡 ${s.tip}</div></div>`;
    await p.setContent(`<html><head><style>${css}</style></head><body>${body}<div class="prog">${i + 1} / ${slides.length}</div></body></html>`);
    await p.screenshot({ path: `${out}/s${String(i).padStart(2, '0')}.png` });
  }
  await b.close(); console.log('rendered', slides.length);
})();
