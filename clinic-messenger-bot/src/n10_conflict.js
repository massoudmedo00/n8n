// 10. فحص التعارض بعد التسجيل: إذا حجز مريضان نفس الوقت في نفس اللحظة،
// يفوز صاحب السطر الأسبق في الجدول، والآخر يُلغى موعده ويُقترح عليه وقت آخر.
const v = $('8. التحقق من الرد').first().json;
const ctx = $('6. تجهيز السياق').first().json;
const items = $input.all();
const FR = ctx.lang === 'fr';
const unknown = items.some((i) => i.json && i.json.error);
const rows = unknown ? [] : sheetRows(items).sort((a, b) => (a.row_number || 0) - (b.row_number || 0));

const mine = rows.filter((r) => str(r[COL.id]) === v.booking_id);
const updates = [];
let finalReply;
let outcome;

if (unknown) {
  outcome = 'unknown'; // تعذّر التأكد: لا نَعِد المريض بشيء غير مؤكد
  finalReply = FR ? 'Désolé 🙏 un souci technique m\'empêche de vérifier votre rendez-vous. La clinique vous appellera pour confirmer.' : 'سمحلي 🙏 صرا مشكل تقني وما قدرتش نتأكد من تسجيل موعدك. العيادة تعيطلك باش تأكدلك.';
} else if (!mine.length) {
  outcome = 'missing';
  finalReply = FR ? 'Désolé 🙏 le rendez-vous n\'a pas été enregistré (souci technique). Renvoyez-moi votre message dans une minute.' : 'سمحلي 🙏 الموعد ما تسجّلش بسبب مشكل تقني. عاود ابعثلي بعد دقيقة.';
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
    finalReply = FR
      ? 'Désolé 🙏 ce créneau vient d\'être pris par un autre patient. ' + (sug.length ? 'Créneaux libres :\n' + sug.map((s) => '• ' + s).join('\n') + '\nLequel vous convient ?' : 'Plus de créneaux libres pour le moment.') + (v.action === 'reschedule' ? '\n(Votre ancien rendez-vous reste valable.)' : '')
      : 'سمحلي 🙏 هذا الوقت حجزو مريض آخر قبل لحظات. '
      + (sug.length ? 'الأوقات الفارغة القريبة:\n' + sug.map((s) => '• ' + s).join('\n') + '\nواش من وقت يناسبك؟' : 'ماكانش أوقات فارغة دُرك.')
      + (v.action === 'reschedule' ? '\n(موعدك القديم مازال كيما هو.)' : '');
  }
}
return [{ json: { outcome, final_reply: finalReply, status_items: updates } }];
