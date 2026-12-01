// 7. فحص التعارض بعد التسجيل: إذا حجز مريضان نفس الوقت في نفس اللحظة،
// يفوز صاحب السطر الأسبق في الجدول، والآخر يُلغى موعده ويُقترح عليه وقت آخر.
const v = $('5. التحقق من الرد').first().json;
const ctx = $('3. تجهيز السياق').first().json;
const readRes = $input.first().json;
const unknown = !!readRes.error || !Array.isArray(readRes.values);
const rows = unknown ? [] : rowsToObjects(readRes.values);

const mine = rows.filter((r) => r[COL.id] === v.booking_id);
const updates = [];
let finalReply;
let outcome;

if (unknown) {
  // تعذّر التأكد من الجدول بعد عدة محاولات: لا نعِد المريض بشيء غير مؤكد
  outcome = 'unknown';
  finalReply = 'عذراً 🙏 بسبب مشكل تقني لم نتمكن من التأكد من تسجيل موعدك. سيتواصل معك موظف العيادة للتأكيد.';
} else if (!mine.length) {
  outcome = 'missing';
  finalReply = 'عذراً 🙏 لم يتم تسجيل الموعد بسبب مشكل تقني. حاول مرة أخرى بعد قليل من فضلك.';
} else {
  // نسخ مكررة من نفس الحجز (بسبب إعادة المحاولة) تُعلَّم كمكررة
  mine.slice(1).forEach((r) => updates.push({ range: `Appointments!G${r._row}`, values: [['مكرر']] }));
  const slotRows = rows.filter((r) => r[COL.status] === ACTIVE && slotKey(r[COL.date], r[COL.time]) === v.date + ' ' + v.time);
  const winner = slotRows[0];
  if (winner && winner[COL.id] === v.booking_id) {
    outcome = 'booked';
    finalReply = v.reply;
    if (v.action === 'reschedule') {
      const old = rows.find((r) => r[COL.id] === v.old_booking_id && r[COL.status] === ACTIVE);
      if (old) updates.push({ range: `Appointments!G${old._row}`, values: [['ملغى - تم التغيير']] });
    }
  } else {
    outcome = 'conflict';
    updates.push({ range: `Appointments!G${mine[0]._row}`, values: [['ملغى - تعارض']] });
    const others = rows.filter((r) => r[COL.id] !== v.booking_id);
    const free = computeFreeSlots(ctx.settings, others, nowParts($('1. قراءة الرسالة').first().json.timezone));
    const sug = firstSlots(free, 4);
    finalReply = 'عذراً 🙏 هذا الوقت حجزه مريض آخر قبل لحظات. '
      + (sug.length ? 'الأوقات المتاحة القريبة:\n' + sug.map((s) => '• ' + s).join('\n') + '\nأي وقت يناسبك؟' : 'لا توجد أوقات متاحة حالياً.')
      + (v.action === 'reschedule' ? '\n(موعدك القديم ما زال محجوزاً كما هو.)' : '');
  }
}
return [{ json: { outcome, final_reply: finalReply, status_updates: updates } }];
