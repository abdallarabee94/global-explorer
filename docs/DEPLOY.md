# النشر على الإنترنت

نسخة الويب بتتنشر لوحدها على GitHub Pages مع كل تعديل على `main`، ومرة كل يوم بالوظائف الجديدة، من `.github/workflows/pages.yml`. لتشغيل يدوي: Actions، ثم Publish web version، ثم Run workflow.

## الطريقة 1: ملفات ثابتة
محتوى `dist/web` بيشتغل لوحده من غير سيرفر. مناسبة للتصفح والبحث، وكل واحد بياناته على جهازه.
1. ارفع محتوى `dist/web` على استضافة ملفات بـ HTTPS.
2. افتح الرابط من الموبايل، ومن قائمة المتصفح اختار «تثبيت التطبيق».

أول فتحة بتنزّل حوالي 35 ميجا، وبعدها بيشتغل من غير إنترنت. المتصفح ما يقدرش يقرا المصادر بنفسه: الوظائف بتيجي من التشغيل اليومي، والأخبار من الـ APK أو من السيرفر.

## الطريقة 2: سيرفر
للحسابات، والتحديث التلقائي، ونفس البيانات على كل أجهزتك.
1. سيرفر فيه Node.js 22.13 أو أحدث وذاكرة 1 جيجا على الأقل. انقل ليه `dist/` و`db/` و`data/` و`package.json` و`.env`.
2. في `.env`: `HOST=127.0.0.1` و`TRUST_PROXY=1`. ولو هتستخدم PostgreSQL حط `DATABASE_URL`.
3. اعمل المدير الأول قبل ما تفتحه للناس: `node dist/server.mjs create-admin اسمك`.
4. شغّله كخدمة دائمة، بـ systemd مثلاً:
   ```
   [Service]
   WorkingDirectory=/opt/global-explorer
   ExecStart=/usr/bin/node --disable-warning=ExperimentalWarning dist/server.mjs
   Restart=always
   User=explorer
   ```
5. حط قدامه Caddy أو Nginx عشان HTTPS. ملف Caddy كامل:
   ```
   example.com {
     reverse_proxy 127.0.0.1:8080
   }
   ```
   Nginx لازم يبعت `Host` و`X-Forwarded-For` و`X-Forwarded-Proto`.
6. من لوحة الإدارة شغّل «التطبيق للمسجلين بس» لو مش عايزه مفتوح للكل.

## قبل ما تنشر
- ما ترفعش ملف `.env` ولا مفتاح توقيع الـ APK في أي مكان عام.
- `TRUST_PROXY=1` بس لو فيه Caddy أو Nginx قدام السيرفر، والبورت 8080 مقفول من بره.
- النسخ الاحتياطي الأسبوعي بيتحفظ على نفس السيرفر. انقل نسخة منه لمكان تاني كل فترة.
