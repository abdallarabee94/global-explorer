-- Structure for the later phases (sections 6 to 48 of the specification). Empty until each phase is built.
-- Every fact about a company or a job keeps its source, its date and its verification state.

CREATE TABLE users (
  id {{PK}}, email TEXT UNIQUE, password_hash TEXT, display_name TEXT,
  role TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('super_admin','admin','data_editor','data_reviewer','user','read_only')),
  created_at TEXT NOT NULL, last_login_at TEXT, disabled INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE user_settings (user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE, name TEXT NOT NULL, value TEXT NOT NULL, PRIMARY KEY (user_id, name));
CREATE TABLE favorites (
  user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE, kind TEXT NOT NULL, ref TEXT NOT NULL, added_at TEXT NOT NULL,
  PRIMARY KEY (user_id, kind, ref)
);
CREATE TABLE search_history (id {{PK}}, user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE, query TEXT NOT NULL, filters TEXT, at TEXT NOT NULL);
CREATE TABLE saved_searches (id {{PK}}, user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE, name TEXT NOT NULL, query TEXT NOT NULL, filters TEXT, created_at TEXT NOT NULL);

CREATE TABLE industries (id {{PK}}, slug TEXT NOT NULL UNIQUE, name_ar TEXT NOT NULL, name_en TEXT NOT NULL, sort INTEGER NOT NULL DEFAULT 0, active INTEGER NOT NULL DEFAULT 1);
CREATE TABLE sub_industries (id {{PK}}, industry_id BIGINT NOT NULL REFERENCES industries(id), slug TEXT NOT NULL UNIQUE, name_ar TEXT NOT NULL, name_en TEXT NOT NULL, sort INTEGER NOT NULL DEFAULT 0, active INTEGER NOT NULL DEFAULT 1);

CREATE TABLE companies (
  id {{PK}},
  name_en TEXT, name_ar TEXT, legal_name TEXT, norm TEXT {{C}} NOT NULL,
  wikidata TEXT UNIQUE, lei TEXT UNIQUE, registry_no TEXT,
  kind TEXT, is_factory INTEGER NOT NULL DEFAULT 0, is_multinational INTEGER NOT NULL DEFAULT 0,
  description_ar TEXT, description_en TEXT, history TEXT, founded_year INTEGER, founder TEXT, ceo TEXT,
  country_id TEXT REFERENCES countries(id), region_id TEXT REFERENCES regions(id), city_id INTEGER REFERENCES cities(id),
  address TEXT, lat {{REAL}}, lon {{REAL}}, logo_url TEXT, products TEXT, stock_exchange TEXT, ticker TEXT,
  branch_count INTEGER, countries_count INTEGER, employees INTEGER, employees_year INTEGER,
  completeness INTEGER NOT NULL DEFAULT 0, status TEXT NOT NULL DEFAULT 'unverified' CHECK (status IN ('unverified','pending_review','verified','rejected')),
  source_id TEXT NOT NULL REFERENCES data_sources(id), source_url TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL, verified_at TEXT,
  CHECK (name_en IS NOT NULL OR name_ar IS NOT NULL)
);
CREATE INDEX ix_companies_place ON companies(country_id, region_id, city_id);
CREATE INDEX ix_companies_city  ON companies(city_id);
CREATE INDEX ix_companies_norm  ON companies(norm);
CREATE TABLE company_industries (company_id BIGINT NOT NULL REFERENCES companies(id) ON DELETE CASCADE, sub_industry_id BIGINT NOT NULL REFERENCES sub_industries(id), is_main INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (company_id, sub_industry_id));
CREATE INDEX ix_company_industries_sub ON company_industries(sub_industry_id);
CREATE TABLE company_branches (id {{PK}}, company_id BIGINT NOT NULL REFERENCES companies(id) ON DELETE CASCADE, name TEXT, kind TEXT, country_id TEXT REFERENCES countries(id), region_id TEXT REFERENCES regions(id), city_id INTEGER REFERENCES cities(id), address TEXT, lat {{REAL}}, lon {{REAL}}, phone TEXT, email TEXT, source_id TEXT NOT NULL REFERENCES data_sources(id), source_url TEXT, verified_at TEXT);
CREATE INDEX ix_branches_company ON company_branches(company_id);
CREATE INDEX ix_branches_country ON company_branches(country_id);
CREATE TABLE company_contacts (id {{PK}}, company_id BIGINT NOT NULL REFERENCES companies(id) ON DELETE CASCADE, kind TEXT NOT NULL, value TEXT NOT NULL, source_id TEXT NOT NULL REFERENCES data_sources(id), source_url TEXT NOT NULL, verified_at TEXT, UNIQUE (company_id, kind, value));
CREATE TABLE company_websites (id {{PK}}, company_id BIGINT NOT NULL REFERENCES companies(id) ON DELETE CASCADE, kind TEXT NOT NULL, url TEXT NOT NULL, http_status INTEGER, checked_at TEXT, source_id TEXT NOT NULL REFERENCES data_sources(id), UNIQUE (company_id, kind, url));
CREATE TABLE company_financials (id {{PK}}, company_id BIGINT NOT NULL REFERENCES companies(id) ON DELETE CASCADE, metric TEXT NOT NULL, fiscal_year INTEGER NOT NULL, amount {{REAL}} NOT NULL, currency TEXT, source_id TEXT NOT NULL REFERENCES data_sources(id), source_url TEXT, verified_at TEXT, UNIQUE (company_id, metric, fiscal_year, source_id));
CREATE INDEX ix_financials_rank ON company_financials(metric, fiscal_year, amount);
CREATE TABLE company_rankings (id {{PK}}, list_name TEXT NOT NULL, criterion TEXT NOT NULL, year INTEGER NOT NULL, rank INTEGER NOT NULL, company_id BIGINT NOT NULL REFERENCES companies(id) ON DELETE CASCADE, source_id TEXT NOT NULL REFERENCES data_sources(id), source_url TEXT, UNIQUE (list_name, criterion, year, rank));
CREATE TABLE company_relationships (parent_id BIGINT NOT NULL REFERENCES companies(id) ON DELETE CASCADE, child_id BIGINT NOT NULL REFERENCES companies(id) ON DELETE CASCADE, kind TEXT NOT NULL, source_id TEXT NOT NULL REFERENCES data_sources(id), PRIMARY KEY (parent_id, child_id, kind));
CREATE TABLE company_expansions (id {{PK}}, company_id BIGINT NOT NULL REFERENCES companies(id) ON DELETE CASCADE, kind TEXT NOT NULL, country_id TEXT REFERENCES countries(id), city_id INTEGER REFERENCES cities(id), announced_on TEXT, investment {{REAL}}, currency TEXT, expected_jobs INTEGER, source_id TEXT NOT NULL REFERENCES data_sources(id), source_url TEXT NOT NULL, verified_at TEXT);
CREATE TABLE company_news (id {{PK}}, company_id BIGINT REFERENCES companies(id) ON DELETE CASCADE, category TEXT, title TEXT NOT NULL, published_on TEXT NOT NULL, source_id TEXT NOT NULL REFERENCES data_sources(id), source_url TEXT NOT NULL UNIQUE);
CREATE TABLE company_monitoring (user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE, company_id BIGINT NOT NULL REFERENCES companies(id) ON DELETE CASCADE, every_hours INTEGER NOT NULL DEFAULT 24, paused INTEGER NOT NULL DEFAULT 0, last_checked_at TEXT, last_status TEXT, PRIMARY KEY (user_id, company_id));
CREATE TABLE company_comparisons (id {{PK}}, user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE, name TEXT NOT NULL, company_ids TEXT NOT NULL, criteria TEXT, created_at TEXT NOT NULL);
CREATE TABLE collections (id {{PK}}, user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE, name TEXT NOT NULL, note TEXT, sort INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL, UNIQUE (user_id, name));
CREATE TABLE collection_items (collection_id BIGINT NOT NULL REFERENCES collections(id) ON DELETE CASCADE, company_id BIGINT NOT NULL REFERENCES companies(id) ON DELETE CASCADE, note TEXT, tags TEXT, sort INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (collection_id, company_id));
CREATE TABLE recruitment_contacts (id {{PK}}, company_id BIGINT NOT NULL REFERENCES companies(id) ON DELETE CASCADE, name TEXT NOT NULL, title TEXT, email TEXT, linkedin TEXT, city_id INTEGER REFERENCES cities(id), source_id TEXT NOT NULL REFERENCES data_sources(id), source_url TEXT NOT NULL, verified_at TEXT NOT NULL);

CREATE TABLE job_sources (id {{PK}}, company_id BIGINT REFERENCES companies(id) ON DELETE CASCADE, system TEXT NOT NULL, board TEXT NOT NULL, terms_url TEXT, active INTEGER NOT NULL DEFAULT 1, last_ok_at TEXT, last_error TEXT, UNIQUE (system, board));
CREATE TABLE jobs (
  id {{PK}}, job_source_id BIGINT NOT NULL REFERENCES job_sources(id), external_id TEXT NOT NULL, company_id BIGINT REFERENCES companies(id) ON DELETE CASCADE,
  title TEXT NOT NULL, country_id TEXT REFERENCES countries(id), region_id TEXT REFERENCES regions(id), city_id INTEGER REFERENCES cities(id), location_text TEXT,
  workplace TEXT, employment TEXT, level TEXT, years_min INTEGER, language TEXT, skills TEXT, qualifications TEXT, description TEXT,
  salary_min {{REAL}}, salary_max {{REAL}}, salary_currency TEXT, salary_period TEXT,
  egypt_ok INTEGER, egypt_evidence TEXT, visa INTEGER, relocation INTEGER,
  apply_url TEXT NOT NULL, posted_on TEXT, expires_on TEXT, first_seen_at TEXT NOT NULL, verified_at TEXT NOT NULL, closed_at TEXT,
  UNIQUE (job_source_id, external_id)
);
CREATE INDEX ix_jobs_open    ON jobs(closed_at, country_id, workplace);
CREATE INDEX ix_jobs_company ON jobs(company_id);
CREATE TABLE salary_data (id {{PK}}, job_id BIGINT REFERENCES jobs(id) ON DELETE CASCADE, company_id BIGINT REFERENCES companies(id) ON DELETE CASCADE, title TEXT NOT NULL, country_id TEXT REFERENCES countries(id), amount_min {{REAL}}, amount_max {{REAL}}, currency TEXT NOT NULL, period TEXT NOT NULL, is_estimate INTEGER NOT NULL DEFAULT 0, source_id TEXT NOT NULL REFERENCES data_sources(id), source_url TEXT, seen_on TEXT NOT NULL);

CREATE TABLE cv_files (id {{PK}}, user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE, name TEXT NOT NULL, mime TEXT NOT NULL, storage_key TEXT NOT NULL, parsed TEXT, based_on BIGINT REFERENCES cv_files(id), created_at TEXT NOT NULL);
CREATE TABLE applications (id {{PK}}, user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE, job_id BIGINT REFERENCES jobs(id), company_id BIGINT REFERENCES companies(id), company_name TEXT NOT NULL, title TEXT NOT NULL, country_id TEXT REFERENCES countries(id), city_id INTEGER REFERENCES cities(id), status TEXT NOT NULL, applied_on TEXT, job_url TEXT, cv_id BIGINT REFERENCES cv_files(id), cover_letter TEXT, email_used TEXT, salary_expected TEXT, salary_offered TEXT, interview_at TEXT, follow_up_at TEXT, notes TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
CREATE TABLE application_events (id {{PK}}, application_id BIGINT NOT NULL REFERENCES applications(id) ON DELETE CASCADE, at TEXT NOT NULL, from_status TEXT, to_status TEXT, note TEXT);

CREATE TABLE alert_rules (id {{PK}}, user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE, name TEXT NOT NULL, event TEXT NOT NULL, filters TEXT, channel TEXT NOT NULL DEFAULT 'app', active INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL);
CREATE TABLE notifications (id {{PK}}, user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE, rule_id BIGINT REFERENCES alert_rules(id) ON DELETE SET NULL, title TEXT NOT NULL, body TEXT, link TEXT, created_at TEXT NOT NULL, read_at TEXT);
CREATE TABLE ai_conversations (id {{PK}}, user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE, title TEXT, messages TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
CREATE TABLE data_verification (id {{PK}}, entity TEXT NOT NULL, ref TEXT NOT NULL, field TEXT, result TEXT NOT NULL, method TEXT NOT NULL, evidence_url TEXT, checked_at TEXT NOT NULL, checked_by BIGINT REFERENCES users(id));
CREATE INDEX ix_verification_ref ON data_verification(entity, ref);
