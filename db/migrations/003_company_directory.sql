-- Phase 2: what the open sources give about companies, and companies the person adds or imports.
ALTER TABLE companies ADD COLUMN city_text TEXT;
ALTER TABLE companies ADD COLUMN place_method TEXT;            -- source | text (named in the source's description) | manual (added by hand, see pipeline/overrides.json)
ALTER TABLE companies ADD COLUMN size_class INTEGER;           -- 6 mega ... 1 nano: market value class given by the source
ALTER TABLE companies ADD COLUMN size_band TEXT;               -- staff range given by the source, for example 51-200
ALTER TABLE companies ADD COLUMN worldwide INTEGER NOT NULL DEFAULT 0;
ALTER TABLE companies ADD COLUMN isin TEXT;
ALTER TABLE companies ADD COLUMN remote_policy TEXT;
ALTER TABLE companies ADD COLUMN remote_region TEXT;
ALTER TABLE companies ADD COLUMN description_source TEXT;
ALTER TABLE companies ADD COLUMN source_date TEXT;             -- date the source itself gives for the record
ALTER TABLE companies ADD COLUMN origin TEXT NOT NULL DEFAULT 'base';  -- base | user
ALTER TABLE companies ADD COLUMN aliases TEXT;
ALTER TABLE company_industries ADD COLUMN method TEXT NOT NULL DEFAULT 'source';  -- source | text | user
CREATE INDEX ix_companies_region ON companies(region_id);

-- countries where the company or its brand works, other than its head office country
CREATE TABLE company_presence (
  company_id BIGINT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  country_id TEXT NOT NULL REFERENCES countries(id),
  source_id  TEXT NOT NULL REFERENCES data_sources(id),
  PRIMARY KEY (company_id, country_id)
){{NOROWID}};
CREATE INDEX ix_presence_country ON company_presence(country_id);
