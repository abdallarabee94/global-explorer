-- Phase 7: accounts on a shared server, a record of who changed what, places and activities added by hand, and company families.
ALTER TABLE regions ADD COLUMN origin TEXT NOT NULL DEFAULT 'source';         -- source | user
ALTER TABLE cities ADD COLUMN origin TEXT NOT NULL DEFAULT 'source';
ALTER TABLE industries ADD COLUMN origin TEXT NOT NULL DEFAULT 'source';
ALTER TABLE sub_industries ADD COLUMN origin TEXT NOT NULL DEFAULT 'source';
ALTER TABLE company_relationships ADD COLUMN source_url TEXT;
ALTER TABLE company_relationships ADD COLUMN verified_at TEXT;
CREATE INDEX ix_relationships_child ON company_relationships(child_id);
CREATE INDEX ix_financials_metric ON company_financials(metric, company_id, fiscal_year);
CREATE INDEX ix_companies_created ON companies(created_at);
CREATE INDEX ix_companies_updated ON companies(updated_at);
CREATE INDEX ix_companies_size ON companies(COALESCE(size_class, 0) DESC, completeness DESC, id);      -- the order the directory opens with

ALTER TABLE users ADD COLUMN login TEXT;                                        -- the name a person signs in with
ALTER TABLE users ADD COLUMN must_change INTEGER NOT NULL DEFAULT 0;
CREATE UNIQUE INDEX ux_users_login ON users(login);
ALTER TABLE user_settings ADD COLUMN version INTEGER NOT NULL DEFAULT 1;
ALTER TABLE user_settings ADD COLUMN updated_at TEXT;
CREATE TABLE sessions (token_hash TEXT PRIMARY KEY, user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE, created_at TEXT NOT NULL, seen_at TEXT NOT NULL, expires_at TEXT NOT NULL, agent TEXT);
CREATE INDEX ix_sessions_user ON sessions(user_id);
CREATE TABLE audit_logs (id {{PK}}, at TEXT NOT NULL, user_id BIGINT, actor TEXT NOT NULL, action TEXT NOT NULL, detail TEXT, ip TEXT);
CREATE INDEX ix_audit_at ON audit_logs(at);
CREATE TABLE error_logs (id {{PK}}, at TEXT NOT NULL, place TEXT NOT NULL, message TEXT NOT NULL);
CREATE TABLE app_settings (name TEXT PRIMARY KEY, value TEXT NOT NULL);
