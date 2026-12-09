// 📞 قائمة الاتصال: الزبائن اللي بعثنالهم متابعة وما ردوش → صاحب المتجر يعيطلهم (بعد 24 ساعة مسنجر ما يخليناش نبعثو)
const rows = $('📞 زبائن ما ردوش').all();
const names = $input.all();
const lines = []; const ids = [];
rows.forEach((r, i) => {
  const psid = String(r.json.psid || ''); if (!psid) return;
  let s = r.json.state; if (typeof s === 'string') { try { s = JSON.parse(s); } catch (e) { s = {}; } } s = s || {};
  const o = (s.draft && s.draft.o) || {};
  const pr = s.profile || {};
  const nj = (names[i] && names[i].json) || {};
  const name = nj.error ? '' : [nj.first_name, nj.last_name].filter(Boolean).join(' ');
  const phone = o.phone || pr.phone || '';
  const prod = String(o.product || '').replace(/^[A-Za-z]{1,3}\s?-?\d{1,3}\s*[·\-:]\s*/, '').trim();
  const wil = o.wilaya || pr.wilaya || '';
  const when = s.t ? new Date(Number(s.t)).toLocaleString('fr-FR', { timeZone: 'Africa/Algiers', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '';
  const what = s.fu_kind === 'pending' ? 'طلبية تستنى التأكيد' : prod ? 'كان مهتم بـ ' + prod : 'كان مهتم';
  lines.push(`${lines.length + 1}. ${name || 'زبون'}${phone ? ' — 📞 ' + phone : ''}\n   ${what}${wil ? ' — ' + wil : ''}${when ? ' (آخر رسالة ' + when + ')' : ''}`);
  ids.push(psid);
});
if (!ids.length) return [];
const text = `📞 زبائن مهتمين ما ردوش على المتابعة (${ids.length})\nعيطلهم ولا كمّل معاهم من صندوق رسائل الصفحة:\n\n${lines.join('\n')}`.slice(0, 4000);
return [{ json: { text, ids } }];
