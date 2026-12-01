// 3. نوع المحتوى: نص، صوت، صورة، ملصق، أو ملف آخر
const m = $('⚙️ الإعدادات').first().json;
let kind = 'text';
if (m.att_type === 'audio' && m.att_url) kind = 'audio';
else if (m.att_type === 'image' && m.att_url) kind = 'image';
else if (m.att_type === 'sticker') kind = 'sticker';
else if (m.att_type || !m.text) kind = 'other';
return [{ json: { ...m, kind } }];
