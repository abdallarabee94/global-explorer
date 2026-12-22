-- Phase 1: sources, places, search index.
-- One file for SQLite and PostgreSQL. {{PK}} {{REAL}} {{C}} {{NOROWID}} are replaced per engine (see src/server/migrate.ts).

CREATE TABLE data_sources (
  id           TEXT PRIMARY KEY,
  name         TEXT NOT NULL,
  url          TEXT NOT NULL,
  licence      TEXT NOT NULL,
  licence_url  TEXT,
  version      TEXT,
  retrieved_at TEXT NOT NULL,           -- when this app read the source
  used_for_ar  TEXT NOT NULL,
  used_for_en  TEXT NOT NULL,
  obtained_via TEXT                     -- package or repository the copy came from
);

CREATE TABLE continents (
  id      TEXT PRIMARY KEY,
  name_en TEXT NOT NULL,
  name_ar TEXT NOT NULL,
  sort    INTEGER NOT NULL
);

CREATE TABLE countries (
  id              TEXT PRIMARY KEY,     -- ISO 3166-1 alpha-2
  iso3            TEXT NOT NULL UNIQUE,
  iso_num         TEXT,
  geoname_id      INTEGER,
  continent_id    TEXT NOT NULL REFERENCES continents(id),
  subregion_en    TEXT,
  subregion_ar    TEXT,
  name_en         TEXT NOT NULL,
  name_ar         TEXT NOT NULL,
  official_en     TEXT,
  official_ar     TEXT,
  capital_en      TEXT,
  capital_city_id INTEGER,
  population      BIGINT,
  population_year INTEGER,
  population_source TEXT REFERENCES data_sources(id),
  gdp_usd         BIGINT,
  gdp_year        INTEGER,
  area_km2        {{REAL}},
  lat             {{REAL}},
  lon             {{REAL}},
  landlocked      INTEGER NOT NULL,
  un_member       INTEGER NOT NULL,
  independent     INTEGER,
  phone           TEXT,
  tld             TEXT,
  income_group    TEXT,
  gov_website     TEXT,
  note_ar         TEXT,
  note_en         TEXT,
  region_count    INTEGER NOT NULL DEFAULT 0,
  city_count      INTEGER NOT NULL DEFAULT 0,
  verified_at     TEXT NOT NULL
);
CREATE INDEX ix_countries_continent ON countries(continent_id);

CREATE TABLE currencies (code TEXT PRIMARY KEY, name_en TEXT NOT NULL, name_ar TEXT, symbol TEXT);
CREATE TABLE languages  (code TEXT PRIMARY KEY, name_en TEXT NOT NULL, name_ar TEXT);
CREATE TABLE country_currencies (country_id TEXT NOT NULL REFERENCES countries(id), currency_code TEXT NOT NULL REFERENCES currencies(code), PRIMARY KEY (country_id, currency_code));
CREATE TABLE country_languages  (country_id TEXT NOT NULL REFERENCES countries(id), language_code TEXT NOT NULL REFERENCES languages(code), PRIMARY KEY (country_id, language_code));
CREATE TABLE country_timezones  (country_id TEXT NOT NULL REFERENCES countries(id), tz TEXT NOT NULL, is_capital INTEGER NOT NULL, PRIMARY KEY (country_id, tz));
CREATE TABLE country_borders    (country_id TEXT NOT NULL REFERENCES countries(id), neighbour_id TEXT NOT NULL REFERENCES countries(id), PRIMARY KEY (country_id, neighbour_id));

-- which source gave which field of which record
CREATE TABLE field_sources (
  entity     TEXT NOT NULL,             -- country | region | city | transport | company ...
  field      TEXT NOT NULL,
  source_id  TEXT NOT NULL REFERENCES data_sources(id),
  PRIMARY KEY (entity, field, source_id)
);

CREATE TABLE regions (
  id         TEXT PRIMARY KEY,          -- GeoNames admin1, for example EG.18
  country_id TEXT NOT NULL REFERENCES countries(id),
  iso        TEXT,                      -- ISO 3166-2 when it could be matched
  name_en    TEXT NOT NULL,
  name_ar    TEXT,
  type_en    TEXT,
  lat        {{REAL}},
  lon        {{REAL}},
  bbox       TEXT,
  has_shape  INTEGER NOT NULL,
  wikidata   TEXT,
  city_count INTEGER NOT NULL DEFAULT 0,
  verified_at TEXT NOT NULL
);
CREATE INDEX ix_regions_country ON regions(country_id);

CREATE TABLE cities (
  id         INTEGER PRIMARY KEY,       -- GeoNames id
  country_id TEXT NOT NULL REFERENCES countries(id),
  region_id  TEXT REFERENCES regions(id),
  name_en    TEXT NOT NULL,
  name_ar    TEXT,
  name_ar_source TEXT,                  -- ne | geonames | manual
  lat        {{REAL}} NOT NULL,
  lon        {{REAL}} NOT NULL,
  population INTEGER,
  tz         TEXT
);
CREATE INDEX ix_cities_country ON cities(country_id, population);
CREATE INDEX ix_cities_region  ON cities(region_id, population);
CREATE INDEX ix_cities_lat     ON cities(lat);

CREATE TABLE transport_hubs (
  id         {{PK}},
  kind       TEXT NOT NULL,             -- airport | port
  country_id TEXT NOT NULL REFERENCES countries(id),
  name_en    TEXT NOT NULL,
  name_ar    TEXT,
  iata       TEXT,
  size       TEXT,
  lat        {{REAL}} NOT NULL,
  lon        {{REAL}} NOT NULL,
  rank       INTEGER
);
CREATE INDEX ix_hubs_country ON transport_hubs(country_id, kind);

-- Normalised names. A name of several words is stored once per starting word, so a prefix lookup matches any word.
CREATE TABLE search_names (
  norm  TEXT {{C}} NOT NULL,
  kind  TEXT NOT NULL,                  -- c country | r region | t city
  ref   TEXT NOT NULL,
  w     INTEGER NOT NULL,               -- ranking weight
  whole INTEGER NOT NULL,               -- 1 = the whole name, 0 = starts at a later word
  PRIMARY KEY (norm, kind, ref)
){{NOROWID}};

CREATE TABLE update_logs (
  id          {{PK}},
  source_id   TEXT REFERENCES data_sources(id),
  job         TEXT NOT NULL,
  started_at  TEXT NOT NULL,
  finished_at TEXT,
  status      TEXT NOT NULL,            -- running | ok | failed
  rows_ok     INTEGER NOT NULL DEFAULT 0,
  rows_failed INTEGER NOT NULL DEFAULT 0,
  cursor      TEXT,                     -- where to resume
  message     TEXT
);
