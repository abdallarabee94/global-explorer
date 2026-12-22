# قاعدة البيانات

60 جدول، وبتشتغل على SQLite أو PostgreSQL. التعريف الكامل في `db/migrations`، والجداول بتترقى لوحدها أول ما السيرفر يشتغل.

| المجموعة | الجداول |
|---|---|
| المصادر | `data_sources` كل مصدر بترخيصه وتاريخه، `field_sources` كل معلومة عن الأماكن جاية منين |
| الأماكن | `continents` `countries` `regions` `cities` `transport_hubs` `currencies` `languages` `country_currencies` `country_languages` `country_timezones` `country_borders` |
| البحث | `search_names` أسماء موحّدة لكل دولة ومحافظة ومدينة وشركة |
| الشركات | `companies` `industries` `sub_industries` `company_industries` `company_presence` (بتشتغل فين) `company_branches` `company_contacts` `company_websites` `company_financials` (رقم وسنة وعملة ومصدر) `company_facts` (مصدر كل معلومة) `company_relationships` (الأم والتابعة) `company_merges` `company_distinct` |
| الوظائف | `job_sources` صفحات التوظيف، `jobs` الإعلانات وجُملها، `job_places` `job_counts` |
| الأخبار والأسعار | `company_news` `exchange_rates` |
| التحديث والمراجعة | `collect_tasks` `collect_settings` `collect_usage` `data_verification` `update_logs` |
| الحسابات | `users` (كلمة المرور متخزنة scrypt) `sessions` (بصمة الجلسة بس) `user_settings` (بيانات كل شخص) `app_settings` `audit_logs` `error_logs` |

الجداول دي موجودة من البداية وفاضية، لأن بياناتها بتتحفظ مع بيانات الشخص في `user_settings`: `favorites` `search_history` `saved_searches` `collections` `collection_items` `company_monitoring` `company_comparisons` `recruitment_contacts` `cv_files` `applications` `application_events` `alert_rules` `notifications` `ai_conversations`. وكمان `company_rankings` و`salary_data`، لأن الترتيب والرواتب بيتحسبوا من البيانات وقت السؤال.

## أرقام محجوزة
- شركة رقمها أكبر من 1,000,000,000 متضافة بإيد المستخدم.
- مدينة رقمها أكبر من 1,900,000,000، ومحافظة كودها فيه `.u`، متضافين بالإيد.

## ربط PostgreSQL
1. اعمل قاعدة فاضية.
2. `node dist/server.mjs copy-to postgres://USER:PASSWORD@HOST:5432/DB` بينقل كل البيانات.
3. حط نفس العنوان في `DATABASE_URL` جوه `.env` وشغّل السيرفر.

## ترقية الجداول
ملف جديد في `db/migrations` برقم أكبر. ما تعدلش ملف قديم اتنفذ. الرموز `{{PK}}` و`{{REAL}}` و`{{C}}` بتتبدل حسب نوع القاعدة.
