import type { AdContact } from './jobtext.ts';
export type Param = string | number | null;
export type Row = Record<string, any>;
/** The only thing the core needs from a database. Browser: sql.js. Server: SQLite or PostgreSQL. */
export interface Db { all(sql: string, params?: Param[]): Promise<Row[]> }

export interface WritableDb extends Db {
  engine: 'sqlite' | 'postgres';
  exec(sql: string): Promise<void>;
  insert(table: string, cols: string[], rows: Param[][]): Promise<void>;
  tx<T>(f: () => Promise<T>): Promise<T>;
  close(): Promise<void>;
}

export type Kind = 'country' | 'region' | 'city' | 'company';
export interface Named { name_en: string; name_ar: string | null }
export interface Continent extends Named { id: string; name_ar: string; countries: number; un_members: number; regions: number; cities: number; population: number }
export interface Currency extends Named { code: string; symbol: string | null }
export interface Language extends Named { code: string }
export interface Country extends Named {
  id: string; iso3: string; iso_num: string | null; continent_id: string; subregion_en: string | null; subregion_ar: string | null; name_ar: string;
  official_en: string | null; official_ar: string | null; capital_en: string | null; capital_ar: string | null; capital_city_id: number | null;
  population: number | null; population_year: number | null; population_source: string | null; gdp_usd: number | null; gdp_year: number | null; area_km2: number | null;
  lat: number; lon: number; landlocked: number; un_member: number; independent: number | null; phone: string | null; tld: string | null; income_group: string | null; gov_website: string | null;
  note_ar: string | null; note_en: string | null; region_count: number; city_count: number; verified_at: string;
  currencies: Currency[]; languages: Language[]; timezones: string[]; capital_tz: string | null; borders: string[];
}
export interface Region extends Named { id: string; country_id: string; iso: string | null; type_en: string | null; lat: number | null; lon: number | null; bbox: number[] | null; has_shape: number; wikidata: string | null; city_count: number; verified_at: string; largest_en?: string | null; largest_ar?: string | null }
export interface City extends Named { id: number; country_id: string; region_id: string | null; name_ar_source: string | null; lat: number; lon: number; population: number | null; tz: string | null; region_en?: string | null; region_ar?: string | null; distance?: number }
export interface Hub extends Named { id: number; kind: 'airport' | 'port'; country_id: string; iata: string | null; size: string | null; lat: number; lon: number }
export interface Source { id: string; name: string; url: string; licence: string; licence_url: string | null; version: string | null; retrieved_at: string; used_for_ar: string; used_for_en: string; obtained_via: string | null }
export interface Stats { continents: number; countries: number; un_members: number; regions: number; cities: number; airports: number; ports: number; languages: number; currencies: number; sources: number }

export interface CountryFilter { q?: string; continent?: string; subregion?: string; language?: string; currency?: string; un?: 'member' | 'other'; landlocked?: '1' | '0'; popMin?: number; popMax?: number; sort?: 'name' | 'population' | 'area' | 'gdp' | 'density' | 'cities' | 'regions'; dir?: 'asc' | 'desc' }
export interface CityFilter { country?: string; region?: string; q?: string; popMin?: number; popMax?: number; sort?: 'population' | 'name'; dir?: 'asc' | 'desc'; page?: number; size?: number }
export interface Page<T> { rows: T[]; total: number; page: number; size: number }
export interface Hit extends Named { kind: Kind; id: string; country_id: string | null; sub_id?: number | null; region_en?: string | null; region_ar?: string | null; population: number | null; fuzzy?: boolean }
export interface ListHint { type: 'regions' | 'cities' | 'countries' | 'companies' | 'jobs'; id: string; scope: 'country' | 'region' | 'continent' | 'filter'; count: number; name_en: string; name_ar: string | null; params?: Record<string, string> }
export interface SearchResult { hits: Hit[]; lists: ListHint[]; corrected: boolean }
export interface SearchFilter { kind?: Kind; continent?: string; country?: string; limit?: number }
export interface Coverage { continent_id: string; country_id: string; regions: number; cities: number; regions_ar: number; regions_shape: number; cities_ar: number; cities_pop: number }

export interface Sub extends Named { id: number; slug: string; industry_id: number; name_ar: string; n?: number }
export interface Industry extends Named { id: number; slug: string; name_ar: string; n?: number; subs: Sub[] }
export interface CompanyFilter { q?: string; country?: string; also?: string; region?: string; city?: number; continent?: string; group?: 'gulf'; rel?: 'hq' | 'any'; /** Head office in one of these: a country code, "c-EU" for a continent, or "gulf". */ from?: string; /** Works in every one of these, written the same way. */ within?: string; /** Works in at least this many continents. */ conts?: number; /** Has open jobs of this kind in this country, as "support:EG". */ hires?: string; industry?: string; sub?: string; size?: number; site?: '1' | '0'; careers?: '1'; remote?: '1'; contact?: string; multi?: '1' | 'world'; /** Added after this time. */ since?: string; source?: string; issue?: string; status?: string; origin?: string; ids?: string; /** Its record changed after this time. */ changed?: string; sort?: CompanySort; dir?: 'asc' | 'desc'; page?: number; limit?: number }
export type CompanySort = 'size' | 'name' | 'complete' | 'presence' | 'new' | 'revenue' | 'employees' | 'branches' | 'jobs' | 'founded';
export interface SectorRow { slug: string; parent: string | null; name_ar: string; name_en: string; active: boolean; own: boolean }
export interface Family { parents: CompanyRow[]; children: CompanyRow[]; sources: { source_id: string; source_url: string | null } | null }
export interface CompanyRow {
  /** The value the list was ordered by, when it is a figure. */
  fig?: { v: number; year: number | null; currency: string | null } | null;
  id: number; name_en: string | null; name_ar: string | null; country_id: string | null; region_id: string | null; city_id: number | null; city_text: string | null;
  city_en: string | null; city_ar: string | null; region_en: string | null; region_ar: string | null; sub_id: number | null; size_class: number | null; size_band: string | null; worldwide: number; is_multinational: number; countries_count: number | null;
  website: string | null; remote_policy: string | null; source_id: string; origin: string; completeness: number; logo_url: string | null;
}
export interface CompanyFull extends CompanyRow {
  legal_name: string | null; description_ar: string | null; description_en: string | null; description_source: string | null; founded_year: number | null; employees: number | null; employees_year: number | null; address: string | null;
  stock_exchange: string | null; ticker: string | null; isin: string | null; wikidata: string | null; remote_region: string | null; source_url: string | null; source_date: string | null; created_at: string; updated_at: string; verified_at: string | null; status: string; place_method: string | null; aliases: string[];
  subs: { id: number; method: string; is_main: number }[]; websites: { kind: string; url: string; source_id: string }[]; contacts: { kind: string; value: string; source_id: string; source_url: string }[]; presence: string[]; lei: string | null; registry_no: string | null;
  facts: { field: string; value: string; year: number | null; source_id: string; source_url: string | null; at: string }[]; figures: { metric: string; year: number; amount: number; currency: string; source_id: string; source_url: string | null }[];
}
export interface CompanyStats { companies: number; with_site: number; with_careers: number; with_email: number; remote: number; multinational: number; listed: number; countries: number; subs_used: number; subs: number; mine: number }
/** One company in an import file or in the "add a company" form. Everything is text, as it comes from a file. */
export interface CompanyInput { name_en?: string; name_ar?: string; country?: string; region?: string; city?: string; sector?: string; website?: string; careers?: string; email?: string; hr_email?: string; phone?: string; linkedin?: string; address?: string; description?: string; founded_year?: string; employees?: string; source_url?: string }
export interface Checked { row: CompanyInput; errors: string[]; warnings: string[]; duplicate: { id: number; name: string } | null; resolved: { country_id: string | null; region_id: string | null; city_id: number | null; sub_id: number | null } }

export type Metric = 'revenue' | 'net_income' | 'operating_income' | 'assets' | 'equity' | 'market_cap' | 'employees' | 'growth' | 'countries';
export interface RankOption { metric: Metric; year: number; currency: string; n: number }
export interface RankFilter { metric: Metric; year?: number; currency?: string; country?: string; continent?: string; region?: string; city?: number; industry?: string; sub?: string; page?: number; limit?: number }
export interface RankRow extends CompanyRow { rank: number; amount: number; year: number | null; currency: string | null; fig_source: string | null; fig_url: string | null }
/** One thing the collector, a check or the person changed. News of no known company, and exchange rates, have number 0. The same list is applied to a server database and to the copy on a phone. */
export type Change = { id: number } & (
  | { t: 'fact'; field: FactField; value: string; year?: number | null; src: string; url?: string | null }
  | { t: 'fin'; metric: string; year: number; amount: number; currency: string; src: string; url?: string | null }
  | { t: 'site'; kind: 'official' | 'careers'; url: string; src: string }
  | { t: 'contact'; kind: string; value: string; src: string; url: string }
  | { t: 'sub'; sub: string; src: string; method: 'source' | 'text' | 'user' }
  | { t: 'check'; field: string; result: 'ok' | 'broken' | 'blocked' | 'unread' | 'registry' | 'manual'; status?: number; url?: string }
  | { t: 'new'; name_en: string | null; name_ar: string | null; country_id: string | null; wikidata?: string | null; src: string; url: string | null }
  | { t: 'state'; status: 'verified' | 'unverified' | 'pending_review' }
  | { t: 'news'; kind: string; title: string; on: string; url: string; src: string; site: string; lang: string | null; cc: string | null; city: number | null; outlet: string | null; amount: number | null; cur: string | null; jobs: number | null; official: 0 | 1 }
  | { t: 'branch'; name: string | null; cc: string | null; city: number | null; address: string; phone: string | null; email: string | null; src: string; url: string }
  | { t: 'rate'; code: string; per_usd: number; on: string; src: string }
  | { t: 'rel'; other: number; src: string; url: string | null; off?: 1 }
  | { t: 'place'; kind: 'country' | 'region' | 'city'; ref: string; set: Record<string, string | number | null> }
  | { t: 'sector'; slug: string; parent: string | null; name_ar: string; name_en: string; active: 0 | 1 }
  | { t: 'merge'; into: number; method: string } | { t: 'distinct'; other: number });
export type FactField = 'legal_name' | 'lei' | 'registry_no' | 'address' | 'founded_year' | 'employees' | 'country_id' | 'region_id' | 'city_id' | 'city_text' | 'name_ar' | 'name_en' | 'wikidata' | 'description_ar' | 'description_en' | 'wikidata_read' | 'isin' | 'jobs_read' | 'news_read' | 'logo_url' | 'parent_text';
export interface CollectTask { id: string; kind: TaskKind; country_id: string | null; state: 'waiting' | 'done' | 'failed'; sort: number; tries: number; done: number; added: number; changed: number; failed: number; error: string | null; updated_at: string | null; position: string | null }
export type TaskKind = 'registry' | 'facts' | 'discover' | 'sites' | 'sec' | 'jobs_watch' | 'jobs_remote' | 'jobs_boards' | 'news_watch' | 'news_world' | 'news_rates';
export type RunWhat = 'all' | 'jobs' | 'news' | 'data' | 'watch';
export interface CollectStatus { running: boolean; paused: boolean; now: string | null; tasks: CollectTask[]; settings: CollectSettings; usage: { day: string; service: string; requests: number; bytes: number }[]; next: string | null; last: string | null; jobs_last: string | null; news_last: string | null }
export interface CollectSettings { countries: string[]; sectors: string[]; kinds: TaskKind[]; auto: boolean; every_days: number; contact: string;
  /** Which jobs to look for and keep: countries, followed companies, kinds of work (none = all), how many boards a round reads, and after how many hours a board is read again. */
  jobs: { countries: string[]; watch: number[]; /** Followed companies that are not read for now. */ off: number[]; fields: string[]; words: string[]; remote: boolean; boards: number; hours: number; /** The daily run only: jobs outside the person's kinds of work are kept only in these countries, or when open to Egypt. */ focus?: string[] };
  news: { countries: string[]; world: boolean; hours: number } }

export interface JobFilter { q?: string; country?: string; region?: string; city?: number; continent?: string; group?: 'gulf'; industry?: string; sub?: string; field?: string; /** One of the person's kinds of work, or 'mine' for all of them. */ focus?: string; company?: number; board?: number; work?: string; type?: string; level?: string; years?: number; paid?: '1'; cur?: string; pay?: number; egypt?: '1' | '2'; intl?: '1'; visa?: '1'; move?: '1'; lang?: string; days?: number; since?: string; watch?: string; ids?: string; old?: '1'; sort?: 'new' | 'found' | 'pay' | 'company' | 'near'; page?: number; limit?: number }
export interface JobRow {
  id: number; /** How many countries the advert names. */ lands: number | null; job_source_id: number; system: string; title: string; company_id: number | null; company_name: string | null; company_ar: string | null; logo_url: string | null; country_id: string | null; city_en: string | null; city_ar: string | null; location_text: string | null; workplace: string | null; employment: string | null; level: string | null; field: string; focus: string[]; years_min: number | null;
  salary_min: number | null; salary_max: number | null; salary_currency: string | null; salary_period: string | null; pay_year: number | null; egypt_ok: number | null; visa: number | null; relocation: number | null; language: string[]; posted_on: string | null; expires_on: string | null; first_seen_at: string; verified_at: string; apply_url: string;
}
export interface JobFull extends JobRow { external_id: string; department: string | null; skills: string[]; qualifications: string[]; egypt_evidence: string | null; evidence: { visa?: string; relocation?: string; years?: string; pay?: string; growth?: string; shifts?: string; contact?: AdContact; perks?: string[]; focus?: Record<string, string> }; has_text: number; board_url: string; match_method: string | null; places: { country_id: string; region_en: string | null; region_ar: string | null; city_id: number | null; city_en: string | null; city_ar: string | null }[]; other: number }
export interface JobCountry { country_id: string; jobs: number; companies: number; remote: number; egypt: number; visa: number; move: number }
export interface JobGroup { jobs: number; companies: number; remote: number; egypt: number; visa: number; move: number; fields: { key: string; n: number }[]; titles: { key: string; n: number }[]; employers: { company_id: number | null; name: string; source: number; n: number }[]; pay: { currency: string; period: string; n: number; low: number; high: number }[] }
export interface HiringRow { key: string; company_id: number | null; source: number; name: string; logo_url: string | null; jobs: number; day: number; week: number; month: number; before: number; remote: number; egypt: number; intl: number; countries: number }
export interface JobBoard { id: number; system: string; name: string | null; url: string; checked_at: string | null; last_error: string | null; open_jobs: number | null; kept_jobs: number | null; match_method: string | null }
export interface JobStats { jobs: number; employers: number; remote: number; egypt: number; paid: number; boards: number; read: number; failed: number; newest: string | null; today: number; hidden: number; mine: number; mine_egypt: number; mine_today: number; focus: Record<string, number> }

export interface NewsFilter { q?: string; kind?: string; country?: string; group?: 'gulf'; continent?: string; company?: number; industry?: string; watch?: string; known?: '1'; official?: '1'; days?: number; since?: string; sort?: 'new' | 'found' | 'amount'; page?: number; limit?: number }
/** One piece of news: the title as its site wrote it. The place, amount and jobs are there only when the title says them. */
export interface NewsRow { id: number; company_id: number | null; category: string; title: string; published_on: string; source_id: string; source_url: string; country_id: string | null; city_id: number | null; city_en: string | null; city_ar: string | null; outlet_country: string | null; site: string; lang: string | null; amount: number | null; currency: string | null; jobs: number | null; official: number; seen_at: string; name_en: string | null; name_ar: string | null; logo_url: string | null; company_country: string | null; careers: string | null }
export interface NewsStats { total: number; companies: number; last: string | null; kinds: Record<string, number> }
export interface Branch { id: number; name: string | null; country_id: string | null; city_id: number | null; city_en: string | null; city_ar: string | null; address: string | null; phone: string | null; email: string | null; source_id: string; source_url: string | null; verified_at: string | null }
export interface Rate { code: string; per_usd: number; on_date: string; source_id: string }
export interface CompareRow { c: CompanyFull; jobs: { read: string | null; open: number; remote: number; egypt: number; intl: number; month: number; before: number; countries: number }; pay: { field: string; currency: string; period: string; n: number; low: number; high: number }[]; perks: Record<string, number>; growth: { pct: number; from: number; to: number } | null; news: number; expansions: number; branches: number }
/** Yearly amounts in the report's currency. `converted` says how many of the adverts were in another one. */
export interface PayGroup { key: string; n: number; median: number; q1: number; q3: number; low: number; high: number; converted: number; name_en: string | null; name_ar: string | null }
export interface PayReport { by: string; to: string; jobs: number; paid: number; lost: number; median: number | null; currencies: { code: string; n: number }[]; rates: Rate[]; rows: PayGroup[] }
export interface RecruiterFilter extends Omit<JobFilter, 'q'> { q?: string; agency?: '1'; people?: '1' }
export interface RecruiterRow { key: string; name: string | null; title: string | null; email: string | null; said: string; company: string | null; company_ar: string | null; company_id: number | null; logo_url: string | null; country_id: string | null; city_en: string | null; city_ar: string | null; job_id: number; job: string; url: string; careers: string | null; linkedin: string | null; checked_at: string; jobs: number }
export interface HistoryRow { day: string; companies: number; updated: number; jobs: number; open: number; news: number }
export interface WatchRow { id: number; name_en: string | null; name_ar: string | null; logo_url: string | null; country_id: string | null; boards: number; checked_at: string | null; board_error: string | null; jobs: number; fresh: number; remote: number; closed: number; careers: string | null; site: string | null; news: number; growth: number; press_at: string | null; press: string | null; site_at: string | null; site_state: string | null; contacts: number }
