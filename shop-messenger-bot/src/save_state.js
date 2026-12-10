// 💾 حالة الزبون: نجمعو واش تبدّل في هذي الرسالة (اللغة، الطلبية الجزئية، آخر رد) ونحفظوه في Postgres
const take = $('⚙️ الإعدادات').first().json;
if (take.nolock || !take.psid) return [];
const get = (n) => { try { const x = $(n); return x.isExecuted ? x.first().json : null; } catch (e) { return null; } };
const st = { ...(take.state || {}) };
const m4 = get('4. نص الرسالة');
if (m4 && m4.lang) st.lang = m4.lang;
const v7 = get('🛡️ حارس الردود') || get('7. التحقق من الرد'); // الحارس يقدر يزيد handoff_t (تحويل أوتوماتيكي)
if (v7 && v7.state) {
  st.draft = v7.state.draft || null; st.hist = v7.state.hist || null;
  if (v7.state.handoff_t) st.handoff_t = v7.state.handoff_t;
  if (v7.state.profile) st.profile = v7.state.profile;
}
const p9 = get('9. تجهيز الإرسال');
if (p9 && (p9.full_text || p9.final_text)) st.lastq = String(p9.full_text || p9.final_text).slice(-300);
st.mids = [...(st.mids || []), ...(take.mids || [take.mid])].filter(Boolean).slice(-40);
st.t = Date.now();
return [{ json: { psid: take.psid, state: JSON.stringify(st) } }];
