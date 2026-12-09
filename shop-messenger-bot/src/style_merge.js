// 📚 أسلوب صاحب المتجر: البوت يهدر كيما صاحب المتجر (تعلّمناه من محادثاتو القديمة، انظر 🎓)
// نزيدوه للسياق برك: الأسعار والمعلومات تبقى من الجدول
const c = $('5. تجهيز السياق').first().json;
let style = '';
try { const r = $input.first().json || {}; style = r.error ? '' : String(r.style || '').trim(); } catch (e) { style = ''; }
const add = style
  ? '\n\n## أسلوب صاحب المتجر (تعلمناه من محادثاتو الحقيقية): هدر بنفس الطريقة، بصح الأسعار والتوصيل والمخزون غير من المعلومات اللي فوق\n' + style.slice(0, 3000)
  : '';
return [{ json: { ...c, context: String(c.context || '') + add } }];
