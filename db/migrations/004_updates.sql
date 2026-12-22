-- Phase 3: figures with a year, facts that keep their own source, collection runs, checks and merges.

-- one row per fact that did not come with the company's own source record
CREATE TABLE company_facts (
  company_id BIGINT NOT NULL REFERENCES companies(id) ON DELETE CASCADE, field TEXT NOT NULL, value TEXT NOT NULL, year INTEGER,
  source_id TEXT NOT NULL REFERENCES data_sources(id), source_url TEXT, at TEXT NOT NULL,
  PRIMARY KEY (company_id, field)
){{NOROWID}};
CREATE INDEX ix_companies_registry ON companies(registry_no);
CREATE INDEX ix_companies_status ON companies(status);

-- what the collector did: one row per task, kept so a stopped run goes on where it was
CREATE TABLE collect_tasks (
  id TEXT PRIMARY KEY, kind TEXT NOT NULL, country_id TEXT, position TEXT, state TEXT NOT NULL DEFAULT 'waiting' CHECK (state IN ('waiting','done','failed')),
  sort INTEGER NOT NULL DEFAULT 0, tries INTEGER NOT NULL DEFAULT 0, done INTEGER NOT NULL DEFAULT 0, added INTEGER NOT NULL DEFAULT 0, changed INTEGER NOT NULL DEFAULT 0, failed INTEGER NOT NULL DEFAULT 0,
  error TEXT, updated_at TEXT
);
CREATE TABLE collect_settings (name TEXT PRIMARY KEY, value TEXT NOT NULL);
-- requests per day and service, so use can be watched (section 43)
CREATE TABLE collect_usage (day TEXT NOT NULL, service TEXT NOT NULL, requests INTEGER NOT NULL DEFAULT 0, bytes BIGINT NOT NULL DEFAULT 0, PRIMARY KEY (day, service));
-- a merged company leaves its number behind, so saved lists and links still open the right page
CREATE TABLE company_merges (old_id BIGINT PRIMARY KEY, new_id BIGINT NOT NULL REFERENCES companies(id) ON DELETE CASCADE, at TEXT NOT NULL, method TEXT NOT NULL);
-- pairs the person said are two different companies
CREATE TABLE company_distinct (a BIGINT NOT NULL, b BIGINT NOT NULL, at TEXT NOT NULL, PRIMARY KEY (a, b));
