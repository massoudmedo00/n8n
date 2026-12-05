const { chromium } = require('playwright');
const out = process.argv[2];
const FONT = require('fs').readFileSync(process.argv[3], 'utf8');
const base = `*{box-sizing:border-box;margin:0;padding:0}body{font-family:'Cairo',sans-serif;direction:rtl;color:#fff}
.full{width:1080px;height:1920px;position:relative;overflow:hidden;background:radial-gradient(circle at 80% 10%,#3a1d6e 0,#160c33 45%,#08061a 100%)}
.glow{position:absolute;width:900px;height:900px;border-radius:50%;filter:blur(120px);opacity:.45}
.c{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;padding:0 80px}
.big{font-size:92px;font-weight:900;line-height:1.35}.mid{font-size:52px;line-height:1.6;color:#e2d9ff;font-weight:600}.acc{color:#ffb547}
.pill{display:inline-block;background:#ffb547;color:#2a1600;font-weight:800;font-size:40px;padding:14px 36px;border-radius:60px;margin-bottom:46px}
.row{width:100%;text-align:right;background:#ffffff10;border-radius:26px;padding:26px 40px;font-size:46px;margin:12px 0}
.brand{position:absolute;bottom:90px;left:0;right:0;text-align:center;font-size:38px;color:#a99bd6;letter-spacing:1px}`;
const bubbles = ['بشحال؟ 🤔','كاين مقاس 42؟','التوصيل لسطيف؟','prix svp','مازال متوفر؟','بشحال؟؟'];
const pages = {
  hook: `<div class="full"><div class="glow" style="background:#ff5a7a;top:-250px;right:-300px;opacity:.35"></div>
    <div style="position:absolute;top:170px;left:70px;right:70px">${bubbles.map((b,i)=>`<div style="display:flex;justify-content:${i%2?'flex-end':'flex-start'};margin:16px 0"><div style="background:${i%2?'#3b3060':'#7b3fe4'};font-size:44px;padding:18px 34px;border-radius:40px;opacity:${1-i*0.08}">${b}</div></div>`).join('')}</div>
    <div style="position:absolute;top:1080px;left:60px;right:60px;text-align:center"><div class="big" style="font-size:84px">شحال من زبون<br><span style="color:#ff8fa3">راح لغيرك</span><br>لأنك ما جاوبتش؟</div></div>
    <div class="brand">Ai Automation By Messaoud</div></div>`,
  pain: `<div class="full"><div class="glow" style="background:#ff5a7a;bottom:-300px;left:-300px;opacity:.4"></div><div class="c">
    <div class="big" style="font-size:80px;margin-bottom:60px">وزيد…<br><span style="color:#ff8fa3">نهار كامل في التيليفون</span></div>
    ${['📩 مئات الرسائل «بشحال؟»','📞 تعيّط لكل زبون باش تأكد','📦 طلبيات وهمية وروتور','🌙 الرسائل تجي في الليل'].map(x=>`<div class="row" style="border:2px solid #ff5a7a55">${x}</div>`).join('')}
    </div></div>`,
  solution: `<div class="full"><div class="glow" style="background:#7b3fe4;top:-250px;left:-250px"></div><div class="glow" style="background:#ffb547;bottom:-350px;right:-250px;opacity:.3"></div><div class="c"><span class="pill">🤖 الحل</span><div class="big" style="font-size:76px">مساعد ذكي<br>للمتاجر الإلكترونية</div><div class="mid" style="margin-top:36px;font-size:56px">يجاوب زبائنك على مسنجر<br><span class="acc" style="font-weight:800">24/24 بالدارجة</span></div></div></div>`,
  bridge: `<div class="full"><div class="glow" style="background:#22d3a6;top:-250px;right:-250px;opacity:.3"></div><div class="glow" style="background:#ffb547;bottom:-300px;left:-250px;opacity:.3"></div><div class="c">
    <div class="big" style="font-size:66px;margin-bottom:60px">نفس النظام اللي<br>يخدم دُرك في العيادات</div>
    <div class="row" style="text-align:center;border:2px solid #22d3a666;background:#22d3a61a"><div style="font-size:70px">🩺</div><div style="font-weight:800;font-size:48px">العيادات</div><div style="color:#bff5e6">يحجز المواعيد وحدو</div></div>
    <div style="font-size:80px;margin:10px 0">⬇️</div>
    <div class="row" style="text-align:center;border:2px solid #ffb54788;background:#ffb5471a"><div style="font-size:70px">🛍️</div><div style="font-weight:800;font-size:48px">المتاجر</div><div style="color:#ffe2b3">يسجّل الطلبيات ويأكدها</div></div>
    </div></div>`,
  table: `<div class="full"><div class="glow" style="background:#22d3a6;top:-250px;left:-250px;opacity:.3"></div>
    <div style="position:absolute;top:220px;left:0;right:0;text-align:center"><span class="pill" style="background:#22d3a6;color:#03261c">📊 Google Sheets</span><div class="big" style="font-size:70px">كل طلبية تتسجّل<br><span class="acc">وحدها</span> في جدولك</div></div>
    <div style="position:absolute;top:840px;left:40px;right:40px;background:#140f2e;border:2px solid #ffffff22;border-radius:28px;overflow:hidden;box-shadow:0 30px 80px #000a">
      <table style="width:100%;border-collapse:collapse;font-size:31px">
        <tr style="background:#5b2fb8">${['رقم','الزبون','الولاية','المنتج','المجموع','الحالة'].map(h=>`<th style="padding:22px 6px">${h}</th>`).join('')}</tr>
        ${[['1027','محمد','وهران','صباط 42','5100','مؤكدة ✅','#5eead4'],['1028','سارة','سطيف','حقيبة','3900','مؤكدة ✅','#5eead4'],['1029','ياسين','البليدة','ساعة','6200','ينتظر ⏳','#ffd27a'],['1030','أمينة','عنابة','عطر','4300','ملغاة ❌','#ff8fa3']]
          .map(r=>`<tr style="border-top:1px solid #ffffff1a">${r.slice(0,5).map(x=>`<td style="padding:22px 6px;text-align:center">${x}</td>`).join('')}<td style="padding:22px 6px;text-align:center;color:${r[6]};font-weight:700">${r[5]}</td></tr>`).join('')}
      </table></div>
    <div class="mid" style="position:absolute;top:1500px;left:0;right:0;text-align:center;font-size:42px">الاسم • الهاتف • العنوان • المنتج • المجموع</div></div>`,
  report: `<div class="full"><div class="glow" style="background:#2aa3e0;top:-250px;right:-250px;opacity:.5"></div>
    <div style="position:absolute;top:170px;left:0;right:0;text-align:center"><span class="pill" style="background:#2aa3e0;color:#fff">✈️ تيليغرام</span><div class="big" style="font-size:70px">كل صباح يوصلك<br><span class="acc">ملخص الطلبيات</span></div></div>
    <div style="position:absolute;top:760px;left:110px;right:110px;background:#17212b;border-radius:40px;padding:36px;box-shadow:0 30px 80px #000a;border:2px solid #ffffff1a">
      <div style="display:flex;align-items:center;gap:20px;padding-bottom:26px;border-bottom:1px solid #ffffff1a;margin-bottom:30px"><div style="width:84px;height:84px;border-radius:50%;background:#ffb547;display:flex;align-items:center;justify-content:center;font-size:46px">🛍️</div><div style="font-size:40px;font-weight:700">مساعد المتجر<div style="font-size:28px;color:#7fa3c7;font-weight:400">bot</div></div></div>
      <div style="background:#2b5278;border-radius:28px;padding:30px 36px;font-size:40px;line-height:1.75">
        <b>🛍️ طلبيات البارح</b><br><br>📦 المجموع: <b>23</b> طلبية<br>✅ مؤكدة: <b>19</b><br>⏳ تنتظر التأكيد: 3<br>❌ ملغاة: 1<br><br>💰 المداخيل: <b>87,400 دج</b><br>🔥 الأكثر مبيعاً: صباط رياضي
        <div style="text-align:left;font-size:26px;color:#9ec3e6">08:00 ✓✓</div></div></div></div>`,
  benefits: `<div class="full"><div class="glow" style="background:#ffb547;top:-200px;left:-250px;opacity:.35"></div><div class="c" style="justify-content:flex-start;padding-top:240px">
    <div class="big" style="font-size:76px;margin-bottom:60px">واش <span class="acc">تربح؟</span></div>
    ${['✅ ما يضيعلك حتى زبون','✅ تربح الوقت تاع التأكيد','✅ تأكيد مكتوب قبل ما تبعث السلعة','✅ كل الطلبيات في جدول منظم','✅ يخدم في الليل والويكاند'].map(x=>`<div class="row" style="border:2px solid #ffb54744">${x}</div>`).join('')}
    </div></div>`,
  cta: `<div class="full"><div class="glow" style="background:#ffb547;top:500px;left:90px;opacity:.35"></div><div class="c">
    <span class="pill">🎁 عرض خاص للمتاجر</span>
    <div class="big" style="font-size:82px">تجربة <span class="acc">مجانية</span><br>لمدة 3 أيام</div>
    <div style="margin-top:44px;display:flex;flex-direction:column;gap:18px;font-size:44px;color:#efe9ff"><div>✔️ تركيب كامل من طرفنا</div><div>✔️ بدون أي التزام</div></div>
    <div style="margin-top:60px;font-size:52px;font-weight:800;background:#ffb547;color:#2a1600;padding:22px 50px;border-radius:30px">💬 ابعثلنا رسالة على الصفحة</div>
    <div style="margin-top:60px;font-size:50px;font-weight:700;background:#fff;color:#160c33;padding:22px 46px;border-radius:24px">Ai Automation By Messaoud</div></div></div>`,
};
// محادثة مثال (مسنجر) تظهر رسالة برسالة
const msgs = [
  ['c','السلام عليكم، بشحال هذا الصباط؟ 👟'],
  ['b','وعليكم السلام مرحبا بيك 🌸<br>الصباط الرياضي بـ <b>4500 دج</b><br>المقاسات المتوفرة: 40 حتى 44<br>التوصيل لـ 58 ولاية 🚚'],
  ['c','نحب مقاس 42، نسكن في وهران'],
  ['b','مليح 👌 التوصيل لوهران للدار <b>600 دج</b><br>عطيني الاسم الكامل، رقم الهاتف والبلدية'],
  ['c','محمد بن علي، <bdi dir="ltr">0555 •• •• ••</bdi>، بئر الجير'],
  ['b','📋 طلبيتك:<br>صباط رياضي مقاس 42<br>4500 + 600 توصيل = <b>5100 دج</b><br>الدفع عند الاستلام. نأكدو؟'],
  ['c','واه أكّد'],
  ['b','✅ تم تأكيد الطلبية رقم <b>#1027</b><br>توصلك في 24 حتى 48 ساعة. يعطيك الصحة 🙏'],
];
const caps = ['يجاوب على الأسعار والمقاسات 💬','يحسب التوصيل حسب الولاية 🚚','ياخذ معلومات الزبون 📝','يأكد الطلبية مع الزبون ✅'];
const capOf = [0,0,1,1,2,2,3,3];
function chat(n){
  const list = msgs.slice(0,n).map(([w,t])=>`<div style="display:flex;justify-content:${w==='c'?'flex-start':'flex-end'};margin:14px 0">${w==='b'?'<div style="width:62px;height:62px;border-radius:50%;background:#ffb547;display:flex;align-items:center;justify-content:center;font-size:34px;margin-left:12px;align-self:flex-end">🛍️</div>':''}<div style="max-width:720px;background:${w==='c'?'#7b3fe4':'#2a2738'};font-size:36px;line-height:1.55;padding:20px 30px;border-radius:34px">${t}</div></div>`).join('');
  return `<div class="full"><div class="glow" style="background:#7b3fe4;top:-300px;left:-200px;opacity:.35"></div><div class="glow" style="background:#ffb547;bottom:-350px;right:-250px;opacity:.25"></div>
  <div style="position:absolute;top:110px;left:0;right:0;text-align:center"><span class="pill" style="font-size:34px;background:#ffffff1a;color:#e2d9ff;border:2px solid #ffffff33">💬 مثال: محادثة مع زبون</span></div>
  <div style="position:absolute;top:290px;left:0;right:0;display:flex;justify-content:center"><div style="background:#ffb547;color:#2a1600;font-weight:800;font-size:54px;padding:16px 50px;border-radius:80px;box-shadow:0 14px 40px #0009">${caps[capOf[n-1]]}</div></div>
  <div style="position:absolute;top:470px;left:40px;right:40px;height:1260px;background:#18161f;border-radius:44px;border:2px solid #ffffff1a;overflow:hidden;box-shadow:0 30px 80px #000a">
    <div style="height:120px;display:flex;align-items:center;gap:20px;padding:0 34px;border-bottom:1px solid #ffffff14;background:#201d2b"><div style="width:76px;height:76px;border-radius:50%;background:#ffb547;display:flex;align-items:center;justify-content:center;font-size:42px">🛍️</div><div style="font-size:40px;font-weight:700">متجر الأناقة<div style="font-size:26px;color:#8be0b0;font-weight:400">● متصل الآن</div></div></div>
    <div style="position:absolute;top:120px;bottom:0;left:0;right:0;overflow:hidden;display:flex;flex-direction:column;justify-content:flex-end;padding:20px 28px 34px">${list}</div></div>
  <div class="brand" style="bottom:70px">Ai Automation By Messaoud</div></div>`;
}
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1080, height: 1920 } });
  const shot = async (html, f) => { await p.setContent(`<style>${FONT}${base}</style>${html}`); await p.evaluate(() => document.fonts.ready); await p.screenshot({ path: `${out}/${f}.png` }); };
  for (const [k, html] of Object.entries(pages)) await shot(html, k);
  for (let i = 1; i <= msgs.length; i++) await shot(chat(i), `chat${i}`);
  await b.close(); console.log('ok');
})();
