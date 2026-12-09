# تسليم الخدمة (Handoff) — بوت المتجر + النقل لـ VPS

ملخص كامل للمحادثة السابقة باش تكمل جلسة جديدة (في جهاز صاحب المشروع) من نفس البلاصة.
ما فيه حتى كلمة سر ولا توكن. الأسرار راهم في حسابات n8n (Credentials) برك.

## صاحب المشروع وطريقة الخدمة
- جزائري، يهدر بالدارجة؛ علامتو التجارية "Ai Automation By Messaoud". يبيع بوتات مسنجر (n8n + Google Sheets + Gemini).
- **عطانا إذن كامل**: "دير تعديل شامل مباشرة من mcp و لا تسءلني عن اذن". نخدمو مباشرة بلا ما نسقسوه في كل خطوة.
- **قواعد:** ما نطلبوش توكنات ولا كلمات سر في الشات (هو يحطهم في n8n Credentials). نخبيو أرقام الهاتف في التسويق. ما نكتبوش أسرار في الـ repo (workflow.json يتبنى بلا SHEET_ID وبلا TG_CHAT).
- في التجارب الضيقة ما نبدلوش حوايج زايدة.

## الوضعية دُرك (9 ديسمبر 2026)
1. **ngrok حبس** (الخطة المجانية خلصت) → n8n MCP يرد 403، وفيسبوك ما يوصلش للبوت.
2. **n8n يخدم في Docker في جهاز ويندوز** تاعو:
   - الكونتينر: `n8n`
   - البيانات مربوطة (bind) في: `C:\Users\User\Desktop\Nouveau dossier` → `/home/node/.n8n`
   - فيه `database.sqlite` (كلش) و`config` (مفتاح التشفير). **ما يتمسحش.**
3. **قرر يشري VPS من Hostinger** (KVM 2، قالب **n8n** العادي، ماشي "with AI Assistant"، الموقع فرنسا ولا ليتوانيا).

## الخطوات الجاية (بالترتيب)
1. **Backup:** `docker stop n8n` ← zip للمجلد `Nouveau dossier` ← `docker start n8n`.
2. **Export** (النتيجة تطلع في `Nouveau dossier\backup`):
   ```
   docker exec -u node n8n n8n export:workflow --all --separate --output=/home/node/.n8n/backup/workflows
   docker exec -u node n8n n8n export:credentials --all --decrypted --output=/home/node/.n8n/backup/creds.json
   ```
   ⚠️ `creds.json` فيه أسرار مكشوفة: ما نقراوش محتواه، ما نبعثوه لحتى بلاصة غير السيرفر، ونمسحوه بعد النقل.
   من بعد نعطيو عدد الووركفلوز وأسماءهم.
3. **كي يوجد الـ VPS** (رابط كيما `https://srvXXXXX.hstgr.cloud`):
   ```
   scp -r "C:\Users\User\Desktop\Nouveau dossier\backup" root@IP:/root/n8n-backup
   # في السيرفر (اسم الكونتينر بـ docker ps):
   docker cp /root/n8n-backup <N8N>:/tmp/
   docker exec -u node <N8N> n8n import:workflow --separate --input=/tmp/n8n-backup/workflows
   docker exec -u node <N8N> n8n import:credentials --input=/tmp/n8n-backup/creds.json
   docker exec -u root <N8N> rm -rf /tmp/n8n-backup && rm -rf /root/n8n-backup
   ```
   وفي ويندوز نمسحو `backup\creds.json`.
4. **بعد النقل:**
   - Google Sheets: يعاود "Sign in with Google" (الرابط تبدل) + يزيد Redirect URL الجديد في Google Cloud Console.
   - Meta (developers.facebook.com ← Messenger ← Webhooks): Callback URL → `https://<VPS>/webhook/shop-messenger` (بوت العيادة: `/webhook/messenger`)، نفس Verify Token.
   - Publish لكل ووركفلو.
   - n8n ← Settings ← MCP access: يفعّلو، ويبدّل رابط n8n MCP في claude.ai Connectors.
   - يوقف n8n المحلي: `docker stop n8n` و`docker update --restart=no n8n` (باش ما يكونوش جوج يجاوبو). يخلي المجلد كنسخة احتياطية.
5. **بوت المتجر:** نطلع آخر نسخة من node "7. التحقق من الرد" (الكود في `src/validate.js`، يتبنى بـ `node build.js` في `workflow.json`). من بعد نعاودو 20 تجربة حية، ونأرشفو ووركفلو التجارب `TMP تجربة محادثات حقيقية` (id قديم `sApvyAGEq5YbrjRc`).
6. **تنظيف Sheets:** نمسحو سطور التجارب اللي `معرف_المحادثة` تاعهم يبدا بـ `92000000000` (منهم DFBPRBL)، والطلبية القديمة DEXMZNO.

## بوت المتجر (المشروع هذا)
- الووركفلو في n8n المحلي: `orMYAHVu79cV6ctj` «بوت المتجر — مسنجر + Google Sheets»، 61 node، webhook path `shop-messenger`. الـ IDs يقدرو يتبدلو بعد الـ import.
- المتجر **رجالي برك** (صبابط وملابس رجال).
- المسار: 1. فرز الرسائل ← 2. معالجة كل رسالة (نفس الووركفلو) ← … ← 5. تجهيز السياق ← 6. المساعد الذكي (Gemini) ← **7. التحقق من الرد** (الكود يقرر ويحسب) ← 8أ. حفظ الطلبية (Sheets) ← إرسال الرد/الصورة/الصوت ← إشعار تيليغرام.
- **باش تبدل الكود:** عدّل `src/*.js` ولا `src/system_prompt.txt` ← `node test/run.js` (لازم 57/57) ← `node build.js` ← ارفد الـ jsCode تاع العقدة بـ n8n MCP (`update_workflow` setNodeParameter `/jsCode`) ← `publish_workflow`.
- **التجربة الحية:** ووركفلو مؤقت (webhook ← Code يبني جسم رسالة Messenger من query psid/text ← HTTP POST لـ `https://<n8n>/webhook/shop-messenger`). نشغلوه بـ `execute_workflow` (manual, webhook GET query {psid, text}). psid التجارب يبدا بـ `92000000000…`. Gemini المجاني: 15 طلب في الدقيقة.

### واش تصلح في هذه المحادثة (من محادثة زبون حقيقية + 20 تجربة)
- "واه" بلا ملخص ما يأكدش طلبية قديمة → يكمل يجمع المعلومات (هذا علاش الطلبية ما تسجلتش في Sheets).
- المقاس واللون يتقبلو غير إذا الزبون قالهم (ميديوم/لارج/كحلة/بيضا… يتفهمو).
- الطوطال يحسبو الكود: منتج + توصيل الولاية المعروفة.
- ما يعاودش "مرحبا بيك"؛ "هاو تصويرتو 👇" نقية؛ فلتر الكلمات ("خويا العزيز"، "حنا متجرنا"، "بنجاح"…).
- زبون بالفرنسية → رد بالفرنسية برك.
- "نحب نطلب …" → الكود يبدا الطلبية ويقترح المتوفر بالضبط إذا نفد (يقرا المنتج والمقاس واللون من كلام الزبون). **هذا التصليح الأخير راه في الـ repo وما تطلعش لـ n8n** (ngrok حبس).
- آخر commit فيه كلش: فرع `claude/brave-galileo-om83xy`.
