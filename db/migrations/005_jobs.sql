-- Phase 4: open jobs. A job source is one employer's page in a recruitment system, or a feed.
ALTER TABLE job_sources ADD COLUMN region TEXT;                 -- eu | com for boards that live on the system's other site
ALTER TABLE job_sources ADD COLUMN name TEXT;
ALTER TABLE job_sources ADD COLUMN website TEXT;
ALTER TABLE job_sources ADD COLUMN match_method TEXT;           -- site | name_site | name | page: how the board was tied to the company
ALTER TABLE job_sources ADD COLUMN sort INTEGER NOT NULL DEFAULT 999999;
ALTER TABLE job_sources ADD COLUMN checked_at TEXT;
ALTER TABLE job_sources ADD COLUMN open_jobs INTEGER;           -- all open jobs the board shows
ALTER TABLE job_sources ADD COLUMN kept_jobs INTEGER;           -- those kept here by the person's choice of countries and kinds of work
CREATE INDEX ix_job_sources_company ON job_sources(company_id);
CREATE INDEX ix_job_sources_sort ON job_sources(sort);
ALTER TABLE jobs ADD COLUMN company_name TEXT;
ALTER TABLE jobs ADD COLUMN department TEXT;
ALTER TABLE jobs ADD COLUMN field TEXT;                         -- kind of work, read from the title
ALTER TABLE jobs ADD COLUMN norm TEXT;
ALTER TABLE jobs ADD COLUMN pay_year {{REAL}};                  -- the highest advertised pay counted for a year, only to filter and sort
ALTER TABLE jobs ADD COLUMN evidence TEXT;                      -- the advert's own words behind the readings
ALTER TABLE jobs ADD COLUMN has_text INTEGER NOT NULL DEFAULT 0; -- 1 when the whole advert was read, not only its title and place
CREATE INDEX ix_jobs_source ON jobs(job_source_id);
CREATE INDEX ix_jobs_field ON jobs(field);
CREATE TABLE job_places (job_id BIGINT NOT NULL REFERENCES jobs(id) ON DELETE CASCADE, country_id TEXT NOT NULL REFERENCES countries(id), region_id TEXT REFERENCES regions(id), city_id INTEGER REFERENCES cities(id));
CREATE INDEX ix_job_places_job ON job_places(job_id);
CREATE INDEX ix_job_places_country ON job_places(country_id);
CREATE TABLE job_counts (job_source_id BIGINT NOT NULL REFERENCES job_sources(id) ON DELETE CASCADE, day TEXT NOT NULL, open_jobs INTEGER NOT NULL, added INTEGER NOT NULL, closed INTEGER NOT NULL, PRIMARY KEY (job_source_id, day)){{NOROWID}};
