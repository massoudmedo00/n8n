// 8. التحقق من رد المساعد: لا يُنفَّذ أي إجراء إلا إذا كان صحيحاً 100%
const ctx = $('6. تجهيز السياق').first().json;
const inp = $input.first().json;

// إذا تعطّل Gemini (كل النماذج): رسالة لطيفة بدون تحويل للموظف
const BUSY = 'سمحلي 🙏 عندي ضغط صغير دُرك. عاود ابعثلي رسالتك بعد دقيقة وراني معاك.';
let ai = null;
let rawText = '';
if (!inp.error) {
  rawText = typeof inp.output === 'string' ? inp.output : JSON.stringify(inp.output ?? inp.text ?? '');
  const cleaned = rawText.replace(/```(?:json)?/gi, '').trim();
  const mm = cleaned.match(/\{[\s\S]*\}/);
  const body = mm ? mm[0] : cleaned;
  // Gemini ساعات يحط سطر جديد خام وسط النص ولا وسط اسم المفتاح ("\npatient_phone") → نصلّحو قبل القراءة
  let fixed = ''; let inStr = false;
  for (let i = 0; i < body.length; i++) {
    const ch = body[i];
    if (inStr && ch === '\\') { fixed += ch + (body[i + 1] || ''); i++; continue; }
    if (ch === '"') inStr = !inStr;
    if (inStr && (ch === '\n' || ch === '\r' || ch === '\t')) { fixed += ch === '\t' ? ' ' : '\\n'; continue; }
    fixed += ch;
  }
  try {
    const o = JSON.parse(fixed);
    ai = o && typeof o === 'object' ? Object.fromEntries(Object.entries(o).map(([k, v]) => [k.replace(/\s/g, ''), v])) : o;
  } catch (e) {
    // JSON مكسور: نستخرجو كل حقل وحدو
    const get = (k) => {
      const r = new RegExp('"(?:\\s|\\\\n)*' + k + '(?:\\s|\\\\n)*"\\s*:\\s*"((?:[^"\\\\]|\\\\.)*)"').exec(fixed);
      if (!r) return '';
      try { return JSON.parse('"' + r[1] + '"'); } catch (e2) { return r[1]; }
    };
    const reply = get('reply');
    if (reply) {
      ai = { reply };
      ['action', 'date', 'time', 'patient_name', 'patient_phone', 'service', 'booking_id', 'reason', 'image'].forEach((k) => { ai[k] = get(k); });
      if (!ai.action) ai.action = 'none';
    }
  }
}

// Gemini يدخّل أحياناً سطر جديد وسط الكلمة/الساعة → نصلّحو (غير على نص النموذج)
function fixNL(t) {
  return String(t || '')
    .replace(/(\d)\s*\n\s*:(\d)/g, '$1:$2')
    .replace(/(^|\s)([\u0600-\u06FF])\n(?=[\u0600-\u06FF])/g, '$1$2')
    .replace(/([^\n.!?؟:،,\u2600-\u27BF\uD83C-\uDBFF\uDC00-\uDFFF])[ \t]*\n[ \t]*(?=\S)/g, '$1 ');
}
let out;
if (ai && typeof ai === 'object' && typeof ai.reply === 'string' && ai.reply.trim()) {
  out = {
    action: ['none', 'book', 'cancel', 'reschedule', 'handoff'].includes(ai.action) ? ai.action : 'none',
    reply: fixNL(ai.reply).trim().slice(0, 1900),
    date: normDate(ai.date), time: normTime(ai.time),
    patient_name: cleanText(ai.patient_name, 60),
    patient_phone: normPhone(ai.patient_phone),
    service: cleanText(ai.service, 60),
    old_booking_id: cleanText(ai.booking_id, 40),
    reason: cleanText(ai.reason, 200),
    image: cleanText(ai.image, 40),
  };
} else if (!inp.error && rawText.trim() && !/^\s*[{[]/.test(rawText)) {
  out = { action: 'none', reply: rawText.replace(/```(?:json)?/gi, '').trim().slice(0, 1900) }; // ردّ نصي عادي
} else {
  out = { action: 'none', reply: BUSY };
}

// حماية: النموذج ما يقولش "تلغى موعدك" والموعد مازال مسجّل (الذاكرة تحفظ كلام النموذج حتى كي يفشل الإلغاء)
const CANCEL_CLAIM = /(تم|تمّ)\s*(ال)?إلغاء|(ألغيت|لغيت|ألغيتلك|لغيتلك|ألغيناه|لغيناه)|(موعدك|الموعد)\s*(ملغى|ملغي|تلغى|تلغا|راه ملغي)|\bannul(é|ée|és|ées)(?![a-z])/i;
// المريض أكّد الإلغاء ("نعم" / "Oui, annulez-le") والنموذج يحسب روحو لغاه من قبل (من الذاكرة) → نلغيو بصح، وإلا يدور في حلقة
const userT = cleanText(ctx.user_text, 200).toLowerCase().trim();
const YES = /^(نعم|ايه|إيه|ايوه|واه|أوه|اوه|صح|أكيد|اكيد|oui|ouais|wah|wih|ih|iyeh|ok|okay|d'accord|yes)(?![\p{L}])|ألغي|الغي|لغي|نلغي|annul/u;
if (out.action === 'none' && CANCEL_CLAIM.test(out.reply || '') && (ctx.patient_appts || []).length === 1 && YES.test(userT)) {
  out.action = 'cancel';
  out.old_booking_id = ctx.patient_appts[0].id;
  out.reply = ctx.lang === 'fr' ? 'C\'est fait ✅ votre rendez-vous est annulé.' : 'تم إلغاء موعدك ✅';
}
// إذا عنده موعد واحد فقط ولم يحدد رقم الحجز للإلغاء/التغيير، فهو المقصود
if ((out.action === 'cancel' || out.action === 'reschedule') && !out.old_booking_id && (ctx.patient_appts || []).length === 1) {
  out.old_booking_id = ctx.patient_appts[0].id;
}

const freeSet = new Set();
(ctx.free_slots || []).forEach((d) => d.times.forEach((t) => freeSet.add(d.date + ' ' + t)));
const suggest = firstSlots(ctx.free_slots || [], 4);
const suggestTxt = suggest.length ? (ctx.lang === 'fr' ? 'Créneaux libres :\n' : 'الأوقات الفارغة القريبة:\n') + suggest.map((s) => '• ' + s).join('\n') : 'ماكانش أوقات فارغة دُرك.';
const findMine = (id) => (ctx.patient_appts || []).find((a) => a.id === id);
const stamp = `${ctx.now.date} ${ctx.now.time}`;
const deny = (reply) => ({ action: 'none', reply });
const FR = ctx.lang === 'fr';


if (out.action === 'book' || out.action === 'reschedule') {
  const old = out.action === 'reschedule' ? findMine(out.old_booking_id) : null;
  const heardPhone = out.patient_phone;
  out.patient_name = out.patient_name || (old && old.name) || ctx.known_name || '';
  out.patient_phone = validPhone(out.patient_phone) ? out.patient_phone : ((old && validPhone(old.phone) && old.phone) || ctx.known_phone || '');
  out.service = out.service || (old && old.service) || '';
  if (out.action === 'reschedule' && !old) {
    out = deny((FR ? "Je n'ai pas trouvé ce rendez-vous. Lequel voulez-vous changer ?" : 'ما لقيتش هذا الموعد في مواعيدك الجاية. واش من موعد حاب تبدّل؟'));
  } else if (!freeSet.has(out.date + ' ' + out.time)) {
    out = deny((FR ? 'Désolé, ce créneau n\'est pas disponible. ' + suggestTxt + '\nQuel horaire vous convient ?' : 'سمحلي، هذا الوقت ماشي فارغ. ' + suggestTxt + '\nواش من وقت يناسبك؟'));
  } else if (cleanText(out.patient_name, 60).length < 2) {
    out = deny((FR ? 'Donnez-moi le nom et prénom du patient pour enregistrer le rendez-vous 🙏' : 'عطيني الاسم واللقب تاع المريض باش نسجّل الموعد 🙏'));
  } else if (!validPhone(out.patient_phone)) {
    out = deny(FR
      ? `Le numéro ${heardPhone || ''} n'est pas valide 🙏 Il faut 10 chiffres commençant par 05, 06 ou 07.`.replace('  ', ' ')
      : heardPhone
      ? `الرقم ${heardPhone} ماشي صحيح 🙏 لازم 10 أرقام ويبدا بـ 05 ولا 06 ولا 07.${ctx.voice_in ? ' اكتبهولي بالكتابة باش ما نغلطش فيه.' : ' عاود ابعثهولي.'}`
      : 'عطيني رقم الهاتف (مثلاً 0661234567) باش العيادة تتواصل معاك كي يلزم.');
  } else {
    out.booking_id = 'B' + Date.now().toString(36).toUpperCase() + Math.random().toString(36).slice(2, 6).toUpperCase();
    // نفس أسماء أعمدة ورقة Appointments (عقدة Google Sheets تربطها تلقائياً)
    Object.assign(out, {
      [COL.id]: out.booking_id, [COL.date]: out.date, [COL.time]: out.time, [COL.name]: out.patient_name,
      [COL.phone]: out.patient_phone, [COL.service]: out.service, [COL.status]: ACTIVE, [COL.created]: stamp,
      [COL.notes]: out.action === 'reschedule' ? `بدل الموعد ${out.old_booking_id}` : '',
      [COL.channel]: CHANNEL, [COL.chat]: ctx.psid,
    });
  }
} else if (out.action === 'cancel') {
  const a = findMine(out.old_booking_id);
  if (!a) out = deny('ما لقيتش هذا الموعد في مواعيدك الجاية. واش من موعد حاب تلغي؟');
  else out.status_items = [{ [COL.id]: a.id, [COL.status]: 'ملغى' }];
} else if (out.action === 'handoff') {
  // نفس أسماء أعمدة ورقة Handoffs
  Object.assign(out, {
    'التاريخ': stamp, 'القناة': CHANNEL, 'معرف_المحادثة': ctx.psid,
    'الاسم': cleanText(ctx.known_name, 60), 'الهاتف': ctx.known_phone || normPhone(out.patient_phone),
    'السبب': out.reason || 'طلب التحدث مع موظف', 'رسالة_المريض': cleanText(ctx.user_text, 500),
    'رابط_المرفق': ctx.att_url || '', 'الحالة': 'جديد',
  });
}
// حماية: النموذج ما يقولش "تأكد موعدك" إذا ما تسجل والو (الذاكرة ساعات تغلّطو)
const CLAIM = /(تم|تمّ)\s*(تأكيد|تسجيل|الحجز)|موعدك\s*(مقبوض|محجوز|مؤكد|مأكد|مسجل|مسجّل|تأكد|تسجّل|تسجل)|(حجزتلك|سجلتلك|سجّلتلك|أكدتلك|اكدتلك)/;
if (out.action === 'none' && !(ctx.patient_appts || []).length && CLAIM.test(out.reply || '')) {
  out.reply = FR ? 'Désolé 🙏 le rendez-vous n\'est pas encore enregistré. Il me faut : nom et prénom, numéro de téléphone (10 chiffres), le jour et l\'heure. ' + suggestTxt : 'سمحلي 🙏 الموعد مازال ما تسجّلش. باش نسجلو نحتاج: الاسم واللقب، رقم الهاتف (10 أرقام)، والنهار والساعة. ' + suggestTxt;
}
const upAppts = ctx.patient_appts || [];
if (out.action === 'none' && upAppts.length && CANCEL_CLAIM.test(out.reply || '')) {
  const hit = upAppts.find((a) => out.reply.includes(a.time) || out.reply.includes(a.date)) || (upAppts.length === 1 ? upAppts[0] : null);
  if (hit) {
    out.reply = FR
      ? `Votre rendez-vous du ${hit.date} à ${hit.time} est toujours enregistré. Voulez-vous l'annuler ?`
      : `موعدك ${dayName(hit.date)} ${hit.date} على ${hit.time} مازال مسجّل. حاب نلغيه؟`;
  }
}
// الترحيب: إذا الشخص سلّم برك، نعرّفو بالعيادة ونسقسيه واش حاب (رد ثابت وموحّد)
const GREET_WORDS = new Set(['السلام','سلام','عليكم','وعليكم','ورحمة','الله','وبركاته','مرحبا','اهلا','أهلا','صباح','مساء','الخير','النور','صحا','صحيتو','خويا','اختي','أختي','دكتور','salam','slm','salem','salamo','alikom','alaykom','aleykoum','3likom','bonjour','bonsoir','salut','cc','coucou','hi','hello','hey','ahla','bsr','bjr','sbah','lkhir','el','dr','docteur']);
const words = cleanText(ctx.user_text, 200).toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter(Boolean);
const onlyGreeting = !ctx.voice_in && ctx.kind === 'text' && words.length > 0 && words.length <= 7 && words.every((w) => GREET_WORDS.has(w));
if (onlyGreeting && out.action === 'none') {
  const st = ctx.settings || {};
  const hello = words.some((w) => /^(السلام|سلام|salam|slm|salem|salamo)$/.test(w)) ? 'وعليكم السلام' : (words.some((w) => /^(bonjour|bjr|salut|bonsoir|bsr)$/.test(w)) ? 'Bonjour' : 'أهلا وسهلا');
  const who = [st.clinic_name, st.specialty || st.doctor_name].filter(Boolean).join(' — ');
  const next = (ctx.patient_appts || [])[0];
  const files = ctx.patient_files || [];
  const nm = files.length === 1 ? ' ' + cleanText(files[0].name, 30).split(' ')[0] : '';
  out.reply = (FR || hello === 'Bonjour')
    ? (next ? `Bonjour 👋 Bienvenue${nm} à ${who || 'la clinique'}.\nVous avez un rendez-vous le ${next.date} à ${next.time}. Voulez-vous le modifier ou l'annuler ?` : `Bonjour 👋 Bienvenue${nm} à ${who || 'la clinique'}.\nVous voulez prendre un rendez-vous, ou une information sur les prix et horaires ?`)
    : next
    ? `${hello} 👋 مرحبا بيك${nm} في ${who || 'العيادة'}.\nعندك موعد ${dayName(next.date)} ${next.date} على ${next.time}. حاب تبدّلو، تلغيه، ولا حاجة أخرى؟`
    : `${hello} 👋 مرحبا بيك${nm} في ${who || 'العيادة'}.\nواش حاب: نحجزلك موعد، ولا تسقسي على الأسعار والأوقات؟`;
  out.image = '';
}
out.image_url = (ctx.images || {})[out.image || ''] || '';
out.status_items = out.status_items || [];
return [{ json: out }];
