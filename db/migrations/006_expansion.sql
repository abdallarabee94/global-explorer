-- Phase 6: company news and expansions, branches read from official sites, exchange rates.
-- An expansion is a piece of news of certain kinds, so it is kept once, in company_news.
DROP TABLE company_expansions;
ALTER TABLE company_news ADD COLUMN norm TEXT;                       -- the title without case and signs, so one story from many papers is kept once
ALTER TABLE company_news ADD COLUMN country_id TEXT REFERENCES countries(id);  -- only when the title names the place
ALTER TABLE company_news ADD COLUMN city_id INTEGER REFERENCES cities(id);
ALTER TABLE company_news ADD COLUMN outlet_country TEXT REFERENCES countries(id);
ALTER TABLE company_news ADD COLUMN site TEXT;
ALTER TABLE company_news ADD COLUMN lang TEXT;
ALTER TABLE company_news ADD COLUMN amount {{REAL}};                 -- as written in the title
ALTER TABLE company_news ADD COLUMN currency TEXT;
ALTER TABLE company_news ADD COLUMN jobs INTEGER;
ALTER TABLE company_news ADD COLUMN official INTEGER NOT NULL DEFAULT 0;  -- 1 when the company itself published it
ALTER TABLE company_news ADD COLUMN seen_at TEXT;
CREATE INDEX ix_news_company ON company_news(company_id);
CREATE INDEX ix_news_date ON company_news(published_on);
CREATE INDEX ix_news_norm ON company_news(norm);
CREATE VIEW company_expansions AS SELECT id, company_id, category AS kind, country_id, city_id, published_on AS announced_on, amount AS investment, currency, jobs AS expected_jobs, source_id, source_url, seen_at AS verified_at FROM company_news WHERE category IN ('branch', 'expansion', 'market', 'factory', 'project', 'invest', 'funding', 'hiring');
CREATE TABLE exchange_rates (code TEXT PRIMARY KEY, per_usd {{REAL}} NOT NULL, on_date TEXT NOT NULL, source_id TEXT NOT NULL REFERENCES data_sources(id));
