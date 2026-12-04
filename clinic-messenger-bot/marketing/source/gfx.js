const { chromium } = require('playwright');
const out = process.argv[2];
const FONT = require('fs').readFileSync(process.argv[3], 'utf8');
const base = `*{box-sizing:border-box;margin:0;padding:0}body{font-family:'Cairo',sans-serif;direction:rtl;color:#fff}
.full{width:1080px;height:1920px;position:relative;overflow:hidden;background:radial-gradient(circle at 80% 10%,#1d4e89 0,#0c1b33 45%,#060d1a 100%)}
.glow{position:absolute;width:900px;height:900px;border-radius:50%;filter:blur(120px);opacity:.45}
.c{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;padding:0 80px}
.big{font-size:96px;font-weight:900;line-height:1.35}.mid{font-size:54px;line-height:1.6;color:#cfe1f5;font-weight:600}.acc{color:#22d3a6}
.pill{display:inline-block;background:#22d3a6;color:#03261c;font-weight:700;font-size:40px;padding:14px 36px;border-radius:60px;margin-bottom:46px}
.brand{position:absolute;bottom:90px;left:0;right:0;text-align:center;font-size:38px;color:#7fa3c7;letter-spacing:1px}`;
const pages = {
  hook: `<div class="full"><div class="glow" style="background:#22d3a6;top:-200px;right:-300px"></div><div class="c"><span class="pill">🤖 مساعد ذكي للعيادات</span><div class="big">سكرتيرة عيادتك<br><span class="acc">تخدم 24/24</span></div><div class="mid" style="margin-top:40px">بالدارجة • بالصوت • بلا توقف</div></div><div class="brand">Ai Automation By Messaoud</div></div>`,
  problem: `<div class="full"><div class="glow" style="background:#f2545b;bottom:-300px;left:-300px"></div><div class="c"><div class="big" style="font-size:84px">مرضى يبعثو<br>في الليل... 🌙</div><div class="mid" style="margin-top:50px">وما كاش اللي يجاوب؟<br><span style="color:#f7a6aa">كل رسالة ما تتجاوبش = مريض راح لغيرك</span></div></div></div>`,
  demobg: `<div class="full"><div class="glow" style="background:#3b82f6;top:-300px;left:-200px;opacity:.35"></div><div class="glow" style="background:#22d3a6;bottom:-350px;right:-250px;opacity:.3"></div>
    <div style="position:absolute;top:120px;left:0;right:0;text-align:center"><span class="pill" style="font-size:36px;background:#ffffff1a;color:#cfe1f5;border:2px solid #ffffff33">💬 محادثة حقيقية على مسنجر</span></div>
    <div class="brand" style="bottom:70px">Ai Automation By Messaoud</div></div>`,
  table: `<div class="full"><div class="glow" style="background:#22d3a6;top:-250px;left:-250px;opacity:.35"></div>
    <div style="position:absolute;top:230px;left:0;right:0;text-align:center"><span class="pill">📊 Google Sheets</span><div class="big" style="font-size:72px">كل موعد يتسجّل<br><span class="acc">وحدو</span> في جدولك</div></div>
    <div style="position:absolute;top:860px;left:60px;right:60px;background:#0f2238;border:2px solid #22d3a655;border-radius:28px;overflow:hidden;box-shadow:0 30px 80px #0008">
      <table style="width:100%;border-collapse:collapse;font-size:34px">
        <tr style="background:#1f7a5c">${['التاريخ','الساعة','المريض','الخدمة','الحالة'].map(h=>`<th style="padding:22px 10px">${h}</th>`).join('')}</tr>
        ${[['12-05','10:00','ميدو','كشف عام','ملغى','#f7a6aa'],['12-05','10:00','ميدو','كشف عام','تم التغيير','#f2c46d'],['12-05','13:00','ميدو','كشف عام','مؤكد ✅','#5eead4'],['12-06','09:00','فؤاد','كشف أطفال','مؤكد ✅','#5eead4']]
          .map(r=>`<tr style="border-top:1px solid #ffffff1a">${r.slice(0,4).map(x=>`<td style="padding:22px 10px;text-align:center">${x}</td>`).join('')}<td style="padding:22px 10px;text-align:center;color:${r[5]};font-weight:700">${r[4]}</td></tr>`).join('')}
      </table></div>
    <div class="mid" style="position:absolute;top:1520px;left:0;right:0;text-align:center;font-size:44px">+ ملف لكل مريض يتصنع تلقائياً 🗂️</div></div>`,
  features: `<div class="full"><div class="glow" style="background:#3b82f6;top:-200px;right:-250px"></div><div class="c" style="justify-content:flex-start;padding-top:260px">
    <div class="big" style="font-size:76px;margin-bottom:70px">واش يدير <span class="acc">المساعد؟</span></div>
    ${['📅 يحجز، يبدّل، ويلغي المواعيد','🎤 يفهم الصوت ويجاوب بالصوت','👨‍👩‍👧 يحجز لكل أفراد العائلة','🩺 ما يعطيش نصائح طبية أبداً','🔒 بلا حجز مزدوج • 24/24'].map(x=>`<div style="width:100%;text-align:right;background:#ffffff10;border:2px solid #ffffff1f;border-radius:26px;padding:30px 40px;font-size:46px;margin:14px 0">${x}</div>`).join('')}
    </div></div>`,
  cta: `<div class="full"><div class="glow" style="background:#22d3a6;top:500px;left:90px;opacity:.5"></div><div class="c"><div class="big" style="font-size:80px">جرّبو <span class="acc">مجاناً</span><br>لعيادتك 🎁</div>
    <div class="mid" style="margin-top:50px">ابعثلنا رسالة على الصفحة<br>ونركّبوهولك في يوم واحد</div>
    <div style="margin-top:90px;font-size:56px;font-weight:700;background:#fff;color:#0c1b33;padding:26px 50px;border-radius:24px">Ai Automation By Messaoud</div></div></div>`,
};
const caps = ['حجز موعد في ثواني ✅','يبدّل الموعد بكلمة 🔄','يحجز لأفراد العائلة 👨‍👧','ما يعطيش نصائح طبية 🩺','يفهم الصوت ويجاوب بالصوت 🎤'];
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1080, height: 1920 } });
  for (const [k, html] of Object.entries(pages)) { await p.setContent(`<style>${FONT}${base}</style>${html}`); await p.evaluate(() => document.fonts.ready); await p.screenshot({ path: `${out}/${k}.png` }); }
  const q = await b.newPage({ viewport: { width: 1080, height: 200 } });
  for (let i = 0; i < caps.length; i++) {
    await q.setContent(`<style>${FONT}${base}html,body{background:transparent}</style><div style="width:1080px;height:200px;display:flex;align-items:center;justify-content:center"><div style="background:#22d3a6;color:#03261c;font-weight:800;font-size:60px;padding:18px 54px;border-radius:80px;box-shadow:0 14px 40px #0009">${caps[i]}</div></div>`); await q.evaluate(() => document.fonts.ready);
    await q.screenshot({ path: `${out}/cap${i}.png`, omitBackground: true });
  }
  const r = await b.newPage({ viewport: { width: 1000, height: 821 } });
  await r.setContent(`<style>html,body{margin:0;background:transparent}</style><div style="width:1000px;height:821px;border-radius:44px;background:#fff"></div>`);
  await r.screenshot({ path: `${out}/mask.png`, omitBackground: true });
  await b.close(); console.log('ok');
})();
