// 10. فحص التعارض بعد التسجيل: إذا حجز مريضان نفس الوقت في نفس اللحظة،
// يفوز صاحب السطر الأسبق في الجدول، والآخر يُلغى موعده ويُقترح عليه وقت آخر.
const v = $('8. التحقق من الرد').first().json;
const ctx = $('6. تجهيز السياق').first().json;
const items = $input.all();
const unknown = items.some((i) => i.json && i.json.error);
const rows = unknown ? [] : sheetRows(items).sort((a, b) => (a.row_number || 0) - (b.row_number || 0));

const mine = rows.filter((r) => str(r[COL.id]) === v.booking_id);
const updates = [];
let finalReply;
let outcome;

if (unknown) {
  outcome = 'unknown'; // تعذّر التأكد: لا نَعِد المريض بشيء غير مؤكد
  finalReply = 'عذراً 🙏 بسبب مشكل تقني لم نتمكن من التأكد من تسجيل موعدك. سيتواصل معك موظف العيادة للتأكيد.';
} else if (!mine.length) {
  outcome = 'missing';
  finalReply = 'عذراً 🙏 لم يتم تسجيل الموعد بسبب مشكل تقني. حاول مرة أخرى بعد قليل من فضلك.';
} else {
  const slotRows = rows.filter((r) => str(r[COL.status]) === ACTIVE && slotKey(r[COL.date], r[COL.time]) === v.date + ' ' + v.time);
  const winner = slotRows[0];
  if (winner && str(winner[COL.id]) === v.booking_id) {
    outcome = 'booked';
    finalReply = v.reply;
    if (v.action === 'reschedule') {
      const old = rows.find((r) => str(r[COL.id]) === v.old_booking_id && str(r[COL.status]) === ACTIVE);
      if (old) updates.push({ [COL.id]: v.old_booking_id, [COL.status]: 'ملغى - تم التغيير' });
    }
  } else {
    outcome = 'conflict';
    updates.push({ [COL.id]: v.booking_id, [COL.status]: 'ملغى - تعارض' });
    const others = rows.filter((r) => str(r[COL.id]) !== v.booking_id);
    const free = computeFreeSlots(ctx.settings, others, nowParts(ctx.timezone || 'Africa/Algiers'));
    const sug = firstSlots(free, 4);
    finalReply = 'عذراً 🙏 هذا الوقت حجزه مريض آخر قبل لحظات. '
      + (sug.length ? 'الأوقات المتاحة القريبة:\n' + sug.map((s) => '• ' + s).join('\n') + '\nأي وقت يناسبك؟' : 'لا توجد أوقات متاحة حالياً.')
      + (v.action === 'reschedule' ? '\n(موعدك القديم ما زال محجوزاً كما هو.)' : '');
  }
}
return [{ json: { outcome, final_reply: finalReply, status_items: updates } }];
