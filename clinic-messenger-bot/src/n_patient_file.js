// تجهيز ملف المريض في الخلفية: يُنشأ أو يُحدَّث فقط بعد تأكيد الحجز
const c = $input.first().json;
if (c.outcome !== 'booked') return [];
const v = $('8. التحقق من الرد').first().json;
const ctx = $('6. تجهيز السياق').first().json;
const norm = (s) => String(s || '').trim().replace(/\s+/g, ' ').replace(/[أإآ]/g, 'ا').replace(/ة$/, 'ه').toLowerCase();
const phone = String(v['الهاتف'] || '');
const name = String(v['اسم_المريض'] || '');
const existing = (ctx.patient_files || []).find((f) => f.phone === phone && norm(f.name) === norm(name));
const stamp = `${ctx.now.date} ${ctx.now.time}`;
const id = existing ? existing.id : 'P' + ctx.now.date.replace(/-/g, '').slice(2) + '-' + Math.random().toString(36).slice(2, 6).toUpperCase();
return [{
  json: {
    'رقم_الملف': id,
    'الاسم': name,
    'الهاتف': phone,
    'القناة': 'مسنجر',
    'معرف_المحادثة': ctx.psid,
    'تاريخ_الإنشاء': existing && existing.created ? existing.created : stamp,
    'آخر_موعد': `${v['التاريخ']} ${v['الساعة']}`,
    'عدد_المواعيد': String((existing ? existing.count : 0) + (v.action === 'reschedule' ? 0 : 1)),
  },
}];
