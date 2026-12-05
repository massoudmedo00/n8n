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
  hello: `<div class="full"><div class="glow" style="background:#3b82f6;top:-200px;right:-300px;opacity:.5"></div><div class="c"><div style="font-size:150px;margin-bottom:20px">🌙</div><div class="big" style="font-size:96px">كل ليلة…</div><div class="mid" style="margin-top:40px;font-size:60px;line-height:1.5;color:#fff">مرضى يبعثو لصفحة عيادتك<br><span style="color:#f7a6aa;font-weight:800">وما يلقاو حتى رد</span></div><div style="margin-top:70px;font-size:64px">💬 ❌</div></div><div class="brand">Ai Automation By Messaoud</div></div>`,
  pain: `<div class="full"><div class="glow" style="background:#f2545b;bottom:-300px;left:-300px"></div><div class="c">
    <div class="big" style="font-size:84px;margin-bottom:60px">وفي الصباح؟ ☀️<br><span style="color:#f7a6aa">يكونو حجزو<br>عند طبيب آخر</span></div>
    ${['📵 التيليفون ما يحبسش','🌙 الرسائل تجي في الليل والويكاند','🏃 كل رسالة بلا رد = مريض ضايع'].map(x=>`<div style="width:100%;text-align:right;background:#ffffff10;border:2px solid #f2545b55;border-radius:26px;padding:26px 40px;font-size:46px;margin:12px 0">${x}</div>`).join('')}
    </div></div>`,
  solution: `<div class="full"><div class="glow" style="background:#3b82f6;top:-250px;left:-250px"></div><div class="glow" style="background:#22d3a6;bottom:-350px;right:-250px;opacity:.35"></div><div class="c"><span class="pill">🤖 الحل</span><div class="big" style="font-size:74px">مساعد ذكي للعيادات<br>يجاوب المرضى على مسنجر<br><span class="acc">24/24 بالدارجة</span></div><div class="mid" style="margin-top:40px">يحجز المواعيد وحدو 👇 شوف</div></div></div>`,
  demobg: `<div class="full"><div class="glow" style="background:#3b82f6;top:-300px;left:-200px;opacity:.35"></div><div class="glow" style="background:#22d3a6;bottom:-350px;right:-250px;opacity:.3"></div>
    <div style="position:absolute;top:120px;left:0;right:0;text-align:center"><span class="pill" style="font-size:36px;background:#ffffff1a;color:#cfe1f5;border:2px solid #ffffff33">💬 محادثة حقيقية مع المساعد</span></div>
    <div class="brand" style="bottom:70px">Ai Automation By Messaoud</div></div>`,
  report: `<div class="full"><div class="glow" style="background:#2aa3e0;top:-250px;right:-250px;opacity:.5"></div>
    <div style="position:absolute;top:170px;left:0;right:0;text-align:center"><span class="pill" style="background:#2aa3e0;color:#fff">✈️ تيليغرام</span><div class="big" style="font-size:72px">كل صباح <span class="acc">7:30</span><br>توصلك مواعيد اليوم</div></div>
    <div style="position:absolute;top:760px;left:110px;right:110px;background:#17212b;border-radius:40px;padding:36px;box-shadow:0 30px 80px #000a;border:2px solid #ffffff1a">
      <div style="display:flex;align-items:center;gap:20px;padding-bottom:26px;border-bottom:1px solid #ffffff1a;margin-bottom:30px"><div style="width:84px;height:84px;border-radius:50%;background:#22d3a6;display:flex;align-items:center;justify-content:center;font-size:46px">🩺</div><div style="font-size:40px;font-weight:700">مساعد العيادة<div style="font-size:28px;color:#7fa3c7;font-weight:400">bot</div></div></div>
      <div style="background:#2b5278;border-radius:28px;padding:30px 36px;font-size:38px;line-height:1.7">
        <b>🩺 عيادة الشفاء</b><br>📅 حجوزات اليوم: السبت<br><br>
        1. <b>09:00</b> — فؤاد · كشف أطفال<br>2. <b>10:00</b> — أمينة · كشف عام<br>3. <b>13:00</b> — ميدو · كشف عام<br><br>
        ✅ المجموع: <b>3</b> مواعيد<br>🔜 غدوة: 5 مواعيد
        <div style="text-align:left;font-size:26px;color:#9ec3e6">07:30 ✓✓</div></div></div></div>`,
  benefits: `<div class="full"><div class="glow" style="background:#22d3a6;top:-200px;left:-250px;opacity:.4"></div><div class="c" style="justify-content:flex-start;padding-top:240px">
    <div class="big" style="font-size:76px;margin-bottom:60px">واش <span class="acc">تربح؟</span></div>
    ${['✅ ما يروحلكش حتى مريض','✅ السكرتيرة ترتاح من التيليفون','✅ كل المواعيد في جدول منظم','✅ ما يعطيش نصائح طبية أبداً','✅ نركّبوه في يوم واحد'].map(x=>`<div style="width:100%;text-align:right;background:#ffffff10;border:2px solid #22d3a644;border-radius:26px;padding:28px 40px;font-size:46px;margin:12px 0">${x}</div>`).join('')}
    </div></div>`,
  cta: `<div class="full"><div class="glow" style="background:#22d3a6;top:500px;left:90px;opacity:.45"></div><div class="c">
    <span class="pill">🎁 عرض خاص للعيادات</span>
    <div class="big" style="font-size:82px">تجربة <span class="acc">مجانية</span><br>لمدة 3 أيام</div>
    <div style="margin-top:44px;display:flex;flex-direction:column;gap:18px;font-size:44px;color:#e6f2ff">
      <div>✔️ تركيب كامل من طرفنا</div><div>✔️ بدون أي التزام</div></div>
    <div style="margin-top:60px;font-size:52px;font-weight:800;background:#22d3a6;color:#03261c;padding:22px 50px;border-radius:30px">💬 ابعثلنا رسالة على الصفحة</div>
    <div style="margin-top:60px;font-size:50px;font-weight:700;background:#fff;color:#0c1b33;padding:22px 46px;border-radius:24px">Ai Automation By Messaoud</div></div></div>`,
};
const caps = ['المريض يحجز وحدو ✅','يبدّل الموعد بكلمة 🔄','يحجز لأفراد العائلة 👨‍👧','ما يعطيش نصائح طبية 🩺','يجاوب حتى بالصوت 🎤'];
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
