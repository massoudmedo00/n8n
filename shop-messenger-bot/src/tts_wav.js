// تحويل الصوت الخام من Gemini (PCM) إلى ملف WAV يقبله مسنجر
const parts = $('🔊 تحويل الرد لصوت').first().json.candidates?.[0]?.content?.parts || [];
const part = parts.find((p) => p.inlineData && p.inlineData.data);
if (!part) return []; // لا يوجد صوت: نكتفي بالرد المكتوب
const mime = String(part.inlineData.mimeType || '');
const pcm = Buffer.from(part.inlineData.data, 'base64');
if (/wav|mpeg|mp3|ogg/.test(mime)) return [{ json: { wav_b64: part.inlineData.data } }];
const rate = Number((/rate=(\d+)/.exec(mime) || [])[1]) || 24000;
const h = Buffer.alloc(44);
h.write('RIFF', 0); h.writeUInt32LE(36 + pcm.length, 4); h.write('WAVE', 8);
h.write('fmt ', 12); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22);
h.writeUInt32LE(rate, 24); h.writeUInt32LE(rate * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34);
h.write('data', 36); h.writeUInt32LE(pcm.length, 40);
return [{ json: { wav_b64: Buffer.concat([h, pcm]).toString('base64') } }];
