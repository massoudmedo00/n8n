// حالة هذا الزبون جاية من Postgres (📥 دور الزبون)، ماشي من ذاكرة n8n المشتركة اللي كانت تتكتب فوقها كي يجيو رسائل في نفس الوقت
const $getWorkflowStaticData = (() => {
  let j = {}; try { j = $('📥 دور الزبون').first().json || {}; } catch (e) { j = {}; }
  const s = j.state || {}; const p = String(j.psid || '');
  const G = { drafts: {}, hist: {}, langs: {}, lastq: {}, handoffs: {}, profiles: {} };
  if (s.draft) G.drafts[p] = s.draft;
  if (s.hist) G.hist[p] = s.hist;
  if (s.lang) G.langs[p] = { l: s.lang, t: Date.now() };
  if (s.lastq) G.lastq[p] = { q: s.lastq, t: Date.now() };
  if (s.handoff_t) G.handoffs[p] = s.handoff_t;
  if (s.profile) G.profiles[p] = s.profile;
  return () => G;
})();
