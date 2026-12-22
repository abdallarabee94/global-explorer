# الـ API

العنوان: `http://localhost:8080/api/v1/`

## القراية
`GET /api/v1/<method>?args=<JSON array>`، والرد JSON.

```
curl 'http://localhost:8080/api/v1/country?args=["EG"]'
curl -G 'http://localhost:8080/api/v1/companies' --data-urlencode 'args=[{"country":"EG","industry":"health","sort":"size","limit":20}]'
curl -G 'http://localhost:8080/api/v1/search' --data-urlencode 'args=["شركات الأدوية في مصر"]'
```

| الموضوع | الأسماء |
|---|---|
| الأماكن | `stats` `continents` `countries` `country` `regions` `region` `cities` `city` `nearby` `hubs` `search` `coverage` `placeEdits` |
| الشركات | `companies` `companiesFull` `company` `companyStats` `companyCounts` `industries` `allSectors` `family` `branches` `compare` `rankings` `rankingOptions` |
| الجودة | `quality` `duplicates` `coverageCompanies` `checksOf` `sources` `fieldSources` `history` |
| الوظائف | `jobs` `job` `jobMap` `jobGroup` `jobStats` `jobFields` `hiring` `jobBoards` `findBoards` `watched` `salaries` `recruiters` |
| الأخبار | `news` `newsStats` `rates` |

الفلاتر مكتوبة بأنواعها في `src/core/types.ts`: `CompanyFilter` و`JobFilter` و`NewsFilter` و`RankFilter`. القوايم بترجع `{ rows, total, page, size }`.

اللي بياخد ملفك المهني بيتبعت في جسم الطلب عشان ما يظهرش في العنوان: `POST /api/v1/match/<method>` بالجسم `{ "args": [...] }`، والأسماء `matches` `matchOne` `matchCounts` `matchCompanies` `ask`.

## الكتابة
| الطلب | الصلاحية |
|---|---|
| `POST /changes` بالجسم `{ "changes": [...] }` | محرر، والمراجع لحالة السجل والدمج بس |
| `POST /companies` بالجسم `{ "rows": [...], "replace": id }` و`DELETE /companies/:id` | محرر |
| `POST /companies/check` (مراجعة قبل الحفظ، ما بتحفظش) | الكل |
| `POST /jobs/read` بالجسم `{ "company": id }` | مستخدم |
| `GET /updates` و`POST /updates/start`، `pause`، `stop`، `retry`، `settings` | القراية للكل، والتشغيل لمدير |

قبل أول حساب: الكتابة من جهاز السيرفر نفسه بس. ومن برنامج تاني: الهيدر `X-Admin-Token` بقيمة `ADMIN_TOKEN`.

## الحسابات
`GET /auth/state`، و`POST /auth/setup`، `signup`، `login`، `logout`، `password`، `leave`. الجلسة في كوكي `HttpOnly` و`SameSite=Strict`.

بيانات الشخص: `GET /me/data`، و`GET` و`PUT` و`DELETE /me/data/:name`، والاسم `state` أو `cv:<id>`. الـ `PUT` بياخد `{ value, version }`، ولو فيه نسخة أحدث بيرد 409.

الإدارة: `GET` و`POST /admin/users`، `GET /admin/audit`، `GET /admin/system`، `POST /admin/settings`، `POST /admin/backup`، `POST /admin/restore`.

## الأخطاء
400 بيانات غلط، 401 محتاج دخول، 403 مش مسموح، 404 مش موجود، 409 فيه نسخة أحدث أو اسم مستخدم، 413 المساحة خلصت، 429 طلبات كتير.
