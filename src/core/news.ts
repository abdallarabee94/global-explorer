/** Company news and expansions: reads feeds and press pages, says what kind of news a title is, and answers the questions of the news screens. Titles only; the article itself stays on its own site. */
import type { Db, NewsFilter, NewsRow, NewsStats, Page, Param, Row } from './types.ts';
import { plainText, type Named3 } from './jobtext.ts';
import { coreName, norm } from './norm.ts';
import { placeReader } from './jobsync.ts';

export const NEWS_KINDS: Named3[] = [['branch', 'فروع جديدة', 'New branches'], ['market', 'دخول أسواق جديدة', 'New markets'], ['factory', 'مصانع ومراكز جديدة', 'New plants and sites'], ['expansion', 'توسعات', 'Expansion'], ['project', 'مشروعات', 'Projects'], ['invest', 'استثمارات', 'Investments'], ['funding', 'تمويل شركات ناشئة', 'Start-up funding'], ['hiring', 'توظيف', 'Hiring'], ['deal', 'استحواذ واندماج', 'Acquisitions and mergers'], ['partner', 'شراكات', 'Partnerships'], ['earnings', 'أرباح وإيرادات', 'Results'], ['other', 'أخبار تانية', 'Other news']];
export const GROWTH = ['branch', 'market', 'factory', 'expansion', 'project', 'invest', 'funding', 'hiring'];
/** News older than this is dropped, on a server and on a phone. */
export const NEWS_DAYS = 180;
const OPEN = String.raw`open(s|ed|ing)?|inaugurat\w+|launch\w*|unveils?|sets? up|establish\w*|builds?|building|to build|construct\w*|breaks? ground|new|first|second|third|flagship`;
const RULES: [string, RegExp][] = [
  ['funding', /\b(rais(es?|ed|ing)|secur(es|ed)|clos(es|ed)|lands?|bags?|nets?|gets?)\b.{0,60}\b(series [a-g]|(pre-?)?seed|funding|round|financing)\b|\b(series [a-g]|(pre-?)?seed|funding|financing) round\b|(جولة|جوله) (تمويل|استثمار)|تمويل(ا|اً)? (بقيمة|بقيمه|قدره|أولي|تأسيسي)|تجمع .{0,20}(مليون|مليار)/i],
  ['other', /\b(lay-?offs?|laying off|job (cuts?|losses)|(cut|cuts|cutting|axe|axes|slash|slashes|shed|sheds|eliminate\w*) .{0,30}\b(jobs?|staff|workforce|roles|positions)|redundanc\w+|bankrupt\w*|shut(s|ting)? down|to close|closes? (its|down|all|\d+)|closure|lawsuit|recall|strike)\b|تسريح|إفلاس|افلاس|إغلاق|اغلاق|تغلق|إضراب/i],
  ['deal', /\b(acquir\w+|acquisitions?|takeover|buy-?out|merg(e|er|ers|es|ing)|buys?|to buy|buying|(stake|shares) in|takes? over)\b|استحواذ|تستحوذ|يستحوذ|استحوذت|اندماج|حصة في|حصه في/i],
  ['earnings', /\b(q[1-4]|[1-4]q|quarter(ly)?|full-?year|half-?year|first half|annual|fiscal|fy ?\d\d)\b.{0,60}\b(results?|profits?|revenues?|earnings|sales|loss(es)?|income)\b|\b(results?|profits?|revenues?|earnings|sales|net income)\b.{0,50}\b(q[1-4]|quarter|half|year|rises?|falls?|jumps?|surges?|drops?|climbs?|up|down)\b|أرباح|ارباح|إيرادات|ايرادات|نتائج (أعمال|اعمال|الربع|النصف|مالية)/i],
  ['factory', new RegExp(String.raw`\b(${OPEN})\b.{0,60}\b(factory|factories|plants?|manufacturing (facility|site|hub|plant|cent(er|re))|production (line|facility|site)|assembly line|data cent(er|re)s?|warehouses?|distribution cent(er|re)|fulfil+ment cent(er|re)|logistics (hub|park|cent(er|re)))\b|مصنع|مصانع|خط إنتاج|خط انتاج|خطوط إنتاج|مركز بيانات|مراكز بيانات|مستودع|مركز لوجستي`, 'i')],
  ['branch', new RegExp(String.raw`\b(${OPEN})\b.{0,50}\b(branch(es)?|offices?|stores?|shops?|showrooms?|outlets?|headquarters|hq|hub|campus|clinics?|restaurants?|hotels?|locations?|(service|support|contact|call|innovation|technology|tech|training|delivery|engineering|r&d) cent(er|re))\b|(فرع|فروع|فرعا|فرعها|مقر|مقرا|مكتب|مكتبا|متجر|معرض)(ا|اً)? .{0,20}(جديد|الأول|الاول|ثان|ثالث|رابع)|(تفتتح|افتتاح|يفتتح|افتتحت|تفتح|تدشن|تدشين|دشنت|بافتتاح) .{0,30}(فرع|فروع|مقر|مكتب|متجر|معرض|مركز|فندق)`, 'i')],
  ['market', /\b(enters?|entering|entry (in)?to|expand(s|ed|ing)? (in)?to|expansion (in)?to|debut\w* in|makes? .{0,10}debut|moves? into|launch(es|ed)? (operations |services? |business )?in [A-Z])|دخول (السوق|أسواق|اسواق)|تدخل (السوق|أسواق|اسواق)|توسع .{0,20}(السوق|أسواق|اسواق)/],
  ['hiring', /\b(hiring|to hire|hires \d|recruit(s|ing|ment)?|job fair|creat(e|es|ing) .{0,30}\bjobs?|adds? .{0,20}\bjobs?|new jobs|[\d,]{2,} (new )?(jobs|positions|roles|vacancies))\b|فرصة عمل|فرص عمل|فرصه عمل|توظيف|تعيين \d|\d (وظيفة|وظائف)|توفر .{0,20}(وظيفة|وظائف)/i],
  ['expansion', /\b(expan(d|ds|ded|ding|sion)|scal(es?|ing) up|doubl(es?|ing) (capacity|footprint|its))\b|توسع|توسعات|تتوسع|التوسع|توسعة/i],
  ['invest', /\binvest(s|ed|ing|ments?)?\b|استثمار|تستثمر|يستثمر|ضخ .{0,20}(مليون|مليار)/i],
  ['partner', /\b(partner(s|ed|ing|ships?)?|teams? up|joint venture|collaborat\w*|mou|memorandum of understanding|alliance|signs? .{0,30}(agreement|deal))\b|شراكة|شراكه|اتفاقية|اتفاقيه|بروتوكول|مذكرة تفاهم|تتعاون|تعاون/i],
  ['project', /\b((wins?|awarded|secures?) .{0,40}(contract|project|tender)|(new|mega|major) projects?|breaks ground)\b|مشروع|مشروعات|مشاريع|تفوز بعقد|ترسية/i]];
/** Does the headline say that somebody does it? Asked only where no known company was found in it. */
export const acts = (t: string): boolean => /[\u0621-\u064a]/.test(t) || /\b(open(s|ed|ing)?|launch(es|ed|ing)?|inaugurat\w+|expand(s|ed|ing)?|build(s|ing)?|breaks? ground|set(s|ting)? up|establish(es|ed)?|invest(s|ed|ing)?|acquir\w+|buy(s|ing)?|bought|merg\w+|rais(es|ed|ing)|secur(es|ed|ing)|clos(es|ed)|hir(es|ing)|recruit(s|ing)?|creat(es|ed|ing)|adds?|enters?|unveils?|plans?)\b/i.test(t);
export const kindOf = (title: string): string => RULES.find(([, re]) => re.test(title))?.[0] ?? 'other';

const UNIT: Record<string, number> = { k: 1e3, thousand: 1e3, m: 1e6, mn: 1e6, mln: 1e6, million: 1e6, b: 1e9, bn: 1e9, bln: 1e9, billion: 1e9, trillion: 1e12, ألف: 1e3, الف: 1e3, مليون: 1e6, مليار: 1e9, تريليون: 1e12 };
const SIGN: [RegExp, string][] = [[/^(US\$|USD|\$)$/i, 'USD'], [/^(€|EUR)$/i, 'EUR'], [/^(£|GBP)$/i, 'GBP'], [/^(EGP|E£|LE)$/i, 'EGP'], [/^(SAR|SR)$/i, 'SAR'], [/^(AED|Dhs?)$/i, 'AED'], [/^QAR$/i, 'QAR'], [/^KWD$/i, 'KWD'], [/^(INR|₹|Rs\.?)$/i, 'INR']];
const NAMES: [RegExp, string | Record<string, string>][] = [[/^(US )?dollars?$|^دولار/i, 'USD'], [/^euros?$|^يورو/i, 'EUR'], [/^dirhams?$|^درهم/i, { AE: 'AED', MA: 'MAD' }], [/^(Saudi |Qatari |Omani )?ri(y)?als?$|^ريال/i, { SA: 'SAR', QA: 'QAR', OM: 'OMR', YE: 'YER' }], [/^(Egyptian )?pounds?$|^جنيه/i, { EG: 'EGP', GB: 'GBP', SD: 'SDG' }], [/^dinars?$|^دينار/i, { KW: 'KWD', BH: 'BHD', JO: 'JOD', IQ: 'IQD', TN: 'TND', DZ: 'DZD', LY: 'LYD' }]];
const amountOf = (s: string) => Number(s.replace(/,(?=\d{3}\b)/g, '').replace(',', '.'));
/** An amount written in the title. A currency that several countries share is given only when the place settles it. */
export function moneyOf(t: string, cc: string | null): { amount: number; currency: string } | null {
  const a = /(US\$|USD|\$|€|EUR|£|GBP|EGP|E£|LE|SAR|SR|AED|Dhs?|QAR|KWD|INR|₹|Rs\.?)\s?(\d[\d.,]*)\s?-?(k|thousand|million|mln|mn|m|billion|bln|bn|b|trillion)?\b/i.exec(t);
  if (a) { const n = amountOf(a[2]!.replace(/[.,]$/, '')) * (UNIT[(a[3] ?? '').toLowerCase()] ?? 1), c = SIGN.find(([re]) => re.test(a[1]!))?.[1]; if (c && n >= 10000) return { amount: n, currency: c }; }
  const b = /(\d[\d.,]*)\s?-?(thousand|million|mn|m|billion|bn|ألف|الف|مليون|مليار|تريليون)\s+((?:US|Saudi|Qatari|Omani|Egyptian) )?(dollars?|euros?|dirhams?|riy?als?|pounds?|dinars?|دولار|يورو|درهم|ريال|جنيه|دينار)/i.exec(t);
  if (b) { const said = ((b[3] ?? '') + b[4]).trim(), who = /سعودي/.test(t) ? 'SA' : /مصري/.test(t) ? 'EG' : /قطري/.test(t) ? 'QA' : /^Saudi/i.test(said) ? 'SA' : /^Qatari/i.test(said) ? 'QA' : /^Omani/i.test(said) ? 'OM' : /^Egyptian/i.test(said) ? 'EG' : cc, c = NAMES.find(([re]) => re.test(said) || re.test(b[4]!))?.[1], v = typeof c === 'string' ? c : c?.[who ?? '']; if (v) return { amount: amountOf(b[1]!) * (UNIT[b[2]!.toLowerCase()] ?? 1), currency: v }; }
  return null;
}
/** How many jobs the title promises. */
export function jobsOf(t: string): number | null { if (kindOf(t) === 'other') return null; const m = /(\d[\d,]*)\s*\+?\s*(?:new |more |direct |additional |skilled |tech )*(?:jobs|positions|roles|vacancies|job opportunities)\b/i.exec(t) ?? /\bhires?\s+(?:up to |over |more than )?(\d[\d,]*)\b/i.exec(t) ?? /(\d[\d,]*)\s*(?:فرصة عمل|فرصه عمل|وظيفة|وظيفه|فرص عمل)/.exec(t); const n = m ? Number(m[1]!.replace(/,/g, '')) : 0; return n >= 5 && n < 2_000_000 ? n : null; }

/** The place a title names: after "in", "into", "at" and their Arabic sisters, or a country named anywhere. */
export function newsPlaces(db: Db) {
  let names: Promise<Map<string, string>> | null = null; const read = placeReader(db); const one = async (x: string) => { const w = (await read([{ text: x }]))[0]; return w ? { cc: w.cc, city: w.city } : null; };
  return async (title: string): Promise<{ cc: string; city: number | null } | null> => {
    const ar = /[\u0621-\u064a]/.test(title), tries: string[] = [];
    for (const m of title.matchAll(ar ? /(?:^|\s)(?:في|إلى|الى|داخل|ب(?=ال)|ب(?=[\u0621-\u064a]{3}))\s?([\u0621-\u064a]+(?:\s[\u0621-\u064a]+){0,2})/g : /\b(?:in|into|to|at|across|near|enters?)\s+(?:the\s+)?([\p{Lu}][\p{L}'’.-]*(?:\s[\p{Lu}][\p{L}'’.-]*){0,2})/gu)) { const w = m[1]!.replace(/[’']s\b/g, '').split(/\s/); for (let n = w.length; n > 0; n--) tries.push(w.slice(0, n).join(' ')); }
    for (const x of tries) { const p = await one(x); if (p) return p; }
    const words = title.replace(/[’']s\b/g, '').split(/[\s,:;()–—-]+/).filter(Boolean); for (let n = 3; n > 0; n--) for (let i = 0; i + n <= words.length; i++) { const x = words.slice(i, i + n).join(' '); if (!ar && !/^\p{Lu}/u.test(x)) continue; if (await country(x)) return { cc: (await country(x))!, city: null }; } return null;
  };
  async function country(x: string): Promise<string | null> { const k = norm(x); if (k.length < 3 && !/^(US|UK)$/.test(x)) return null; const m = await (names ??= db.all(`SELECT norm, ref FROM search_names WHERE kind = 'c' AND whole = 1 AND w >= 300`).then((r) => new Map(r.map((y) => [y.norm as string, y.ref as string])))); return x === 'US' ? 'US' : x === 'UK' ? 'GB' : x === 'UAE' ? 'AE' : m.get(k) ?? null; }
}

/** Common words that are also company names: one of these alone in a title is not a sign of the company. */
const PLAIN = new Set('target orange apple gap next shell visa block square meta alphabet oracle sage unity match delta progress global national first general united standard premier summit alliance energy capital bank group holdings international world the new city state union central market future vision star sun moon light power water gold silver green blue red black white best smart digital data cloud tech technologies technology health care medical pharma media news times post express direct live open core edge point one key link net web mobile auto motors air sea land home house building construction engineering services solutions systems industries company business finance financial insurance investment trust fund partners ventures labs studio design fashion food foods drinks coffee tea sugar salt oil gas steel iron copper real estate properties development egypt cairo dubai saudi emirates qatar kuwait bahrain oman africa europe asia america china india japan germany france italy spain turkey london paris berlin government ministry president minister university school hospital hotel airport railway police court report study year month week day today how why what who when where this that these those with from after before over under into opens signs plans expands acquires launches raises'.split(' '));
/** Finds a company of the directory in a title: a name of two words or more anywhere, a single word only where the title starts with it. */
const short = (x: string) => { const a = coreName(coreName(x.replace(/\([^)]*\)/g, ' ')).replace(/(^| )(aktiengesellschaft|public|p q s c|p s c|bank)(?= |$)/g, ' ').trim()); return a && !PLAIN.has(a) ? a : ''; };
export function companyFinder(db: Db) {
  let map: Promise<Map<string, number>> | null = null;
  const load = () => (map ??= db.all(`SELECT id, name_en, name_ar, COALESCE(size_class, 0) AS size, completeness AS full FROM companies WHERE size_class >= 3 OR logo_url IS NOT NULL OR origin = 'user' OR country_id IN ('EG', 'SA', 'AE', 'QA', 'KW', 'BH', 'OM') ORDER BY COALESCE(size_class, 0) DESC, COALESCE(countries_count, 1) DESC, completeness DESC`).then((rows) => { const m = new Map<string, number>(); for (const r of rows) for (const x of [r.name_en, r.name_ar]) if (x && !String(x).endsWith('…')) for (const k of [coreName(x), short(x)]) if (k.length > 2 && !m.has(k)) m.set(k, Number(r.id)); return m; }));
  return { async find(title: string): Promise<number | null> {
    const m = await load(), w = title.replace(/[’']s\b/g, '').split(/[\s,:;|()"“”–—]+/).filter(Boolean), up = (x: string) => /^[\p{Lu}\d]/u.test(x) || /[\u0621-\u064a]/.test(x);
    for (let n = Math.min(5, w.length); n > 1; n--) for (let i = 0; i + n <= w.length; i++) { const p = w.slice(i, i + n); if (!up(p[0]!) || !up(p[n - 1]!)) continue; const k = coreName(p.join(' ')); if (k.split(' ').length < 2 || k.split(' ').every((x) => PLAIN.has(x))) continue; const id = m.get(k); if (id) return id; }
    for (let i = 0; i < Math.min(2, w.length); i++) { const k = norm(w[i]!); if (i > 0 && !/^(شركة|شركه|مجموعة|بنك)$/.test(w[0]!)) break; if (k.length > 2 && !PLAIN.has(k) && up(w[i]!)) { const id = m.get(k); if (id) return id; } } return null;
  }, forget() { map = null; } };
}

export interface RawNews { title: string; url: string; on: string }
const attr = (tag: string, a: string) => { const m = new RegExp(`\\b${a}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i').exec(tag); return (m?.[1] ?? m?.[2] ?? m?.[3] ?? '').replace(/&amp;/g, '&').trim(); };
const day = (s: string | null | undefined): string | null => { if (!s) return null; const t = Date.parse(s.trim()); if (Number.isNaN(t) || t > Date.now() + 2 * 864e5) return null; return new Date(t).toISOString().slice(0, 10); };
const web = (u: string, base: string): string | null => { try { const x = new URL(u, base); x.hash = ''; for (const k of [...x.searchParams.keys()]) if (/^utm_|^fbclid$/.test(k)) x.searchParams.delete(k); return /^https?:$/.test(x.protocol) && !x.username && x.href.length < 900 ? x.href : null; } catch { return null; } };
/** RSS and Atom. Only items with a title, a link and a date count. */
export function readFeed(xml: string, at: string): RawNews[] {
  const out: RawNews[] = [], tag = (b: string, n: string) => { const m = new RegExp(`<(?:\\w+:)?${n}\\b[^>]*>([\\s\\S]*?)</(?:\\w+:)?${n}>`, 'i').exec(b); return m ? m[1]!.replace(/^\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*$/, '$1') : null; };
  for (const m of xml.matchAll(/<(item|entry)\b[^>]*>([\s\S]*?)<\/\1>/gi)) { const b = m[2]!, title = plainText(tag(b, 'title')).replace(/\s+/g, ' ').trim(), links = [...b.matchAll(/<link\b[^>]*>/gi)].map((x) => x[0]), href = plainText(tag(b, 'link')).trim() || attr(links.find((x) => !/rel\s*=\s*["']?(self|enclosure|replies)/i.test(x)) ?? '', 'href'), url = href ? web(href, at) : null, on = day(tag(b, 'pubDate') ?? tag(b, 'published') ?? tag(b, 'date') ?? tag(b, 'updated')); if (title && url && on) out.push({ title: title.slice(0, 300), url, on }); if (out.length >= 60) break; } return out;
}
const NEWSY = /(^|[^a-z])(news(room)?|press([ -]?(room|releases?|cent(er|re)))?|media ?cent(er|re)|announcements?|presse|noticias|actualit[eé]s|aktuelles)([^a-z]|$)|أخبار|الأخبار|اخبار|المركز الإعلامي|المركز الاعلامي|بيانات صحفية/i;
/** Where a company's front page keeps its news: a feed when it names one, else the press page. */
export function newsLinks(html: string, at: string): { feed: string | null; page: string | null } {
  let feed: string | null = null, page: string | null = null; const host = new URL(at).hostname.replace(/^www\./, '').split('.').slice(-2).join('.');
  for (const m of html.matchAll(/<link\b[^>]*>/gi)) if (/application\/(rss|atom)\+xml/i.test(m[0]) && !/comment/i.test(attr(m[0], 'title') + attr(m[0], 'href'))) { feed = web(attr(m[0], 'href'), at); if (feed) break; }
  for (const m of html.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)) { const u = web(attr(`<a ${m[1]}>`, 'href'), at); if (!u || u === at) continue; const x = new URL(u); if (!x.hostname.endsWith(host)) continue; const t = plainText(m[2]).trim(); if ((t.length < 40 && NEWSY.test(t)) || /\/(news(room)?|press(-?(room|releases?|center|centre))?|media-?cent(er|re))\/?$/i.test(x.pathname)) { page = u; break; } } return { feed, page };
}
/** A press page: structured articles first, then links that stand beside a date. */
export function readNewsPage(html: string, at: string): RawNews[] {
  const out = new Map<string, RawNews>(), put = (title: string, u: string, d: string | null | undefined) => { const url = web(u, at), on = day(d), t = plainText(title).replace(/\s+/g, ' ').trim(); if (url && on && t.length > 12 && t.length < 300 && !out.has(url) && url !== at) out.set(url, { title: t, url, on }); };
  for (const m of html.matchAll(/<script[^>]*ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) try { const walk = (x: any): void => { if (!x || typeof x !== 'object') return; if (Array.isArray(x)) { x.forEach(walk); return; } for (const k of ['@graph', 'itemListElement', 'item', 'blogPost', 'hasPart', 'mainEntity']) if (x[k]) walk(x[k]); if (/Article|BlogPosting|PressRelease/.test(String(x['@type'])) && (x.headline || x.name)) put(String(x.headline ?? x.name), String(x.url ?? x.mainEntityOfPage?.['@id'] ?? x['@id'] ?? ''), x.datePublished); }; walk(JSON.parse(m[1]!.trim())); } catch { /* damaged data on the page is skipped */ }
  for (const m of html.matchAll(/<(article|li|tr)\b[^>]*>([\s\S]*?)<\/\1>/gi)) { const b = m[2]!, d = /<time\b[^>]*datetime\s*=\s*["']([^"']+)["']/i.exec(b)?.[1] ?? /\b(\d{1,2} (?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)\w* 20\d\d|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)\w*\.? \d{1,2},? 20\d\d|20\d\d-\d\d-\d\d)\b/i.exec(plainText(b))?.[1]; if (!d) continue; const l = [...b.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)].map((x) => [attr(`<a ${x[1]}>`, 'href'), plainText(x[2]).replace(/\s+/g, ' ').trim()] as const).filter((x) => x[0]), best = l.sort((a, c) => c[1].length - a[1].length)[0]; if (!best) continue; const h = /<h[1-6]\b[^>]*>([\s\S]*?)<\/h[1-6]>/i.exec(b)?.[1]; put(h ? h : best[1], best[0], d); if (out.size >= 60) break; }
  return [...out.values()].slice(0, 60);
}

// ---------- open news index (GDELT) ----------
const ASK = ['("new branch" OR "new office" OR "new factory" OR "new plant" OR "new headquarters" OR "expands into" OR "expansion plan" OR "new jobs")', '(acquires OR acquisition OR "funding round" OR "new investment" OR "strategic partnership" OR "hiring plan")'];
export const NEWS_ASKS = ASK.length;
export const newsUrl = (country: string, n: number, days: number) => `https://api.gdeltproject.org/api/v2/doc/doc?query=${encodeURIComponent(`${ASK[n]} sourcecountry:${country.toLowerCase().replace(/[^a-z]/g, '')}`)}&mode=artlist&format=json&maxrecords=250&sort=datedesc&timespan=${days}d`;
export function readIndex(text: string): (RawNews & { site: string; lang: string })[] {
  const s = text.trim(); if (!s || s === '{}') return []; if (!s.startsWith('{')) throw new Error('gdelt: ' + s.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').slice(0, 90)); const out: (RawNews & { site: string; lang: string })[] = [];
  for (const a of (JSON.parse(s.replace(/\\(?!["\\/bfnrtu])/g, '')).articles ?? []) as any[]) { const url = web(String(a.url ?? ''), 'https://x.invalid/'), d = /^(\d{4})(\d\d)(\d\d)/.exec(String(a.seendate ?? '')), title = plainText(String(a.title ?? '')).replace(/\s+([,.:;!?'’%])/g, '$1').replace(/\s+/g, ' ').trim(); if (url && d && title.length > 12) out.push({ title: title.slice(0, 300), url, on: `${d[1]}-${d[2]}-${d[3]}`, site: String(a.domain ?? new URL(url).hostname), lang: String(a.language ?? '') }); } return out;
}
const CODES: Record<string, string> = { english: 'en', arabic: 'ar', french: 'fr', german: 'de', spanish: 'es', italian: 'it', portuguese: 'pt', dutch: 'nl', turkish: 'tr', greek: 'el', russian: 'ru', chinese: 'zh', japanese: 'ja', korean: 'ko' };
export const langCode = (l: string, title = '') => CODES[l.toLowerCase()] ?? (/[\u0621-\u064a]/.test(title) ? 'ar' : l ? null : 'en');

// ---------- exchange rates ----------
/** The European Central Bank's daily list, turned into units per US dollar. */
export function readEcb(xml: string): { on: string; rates: Record<string, number> } | null { const on = /time=['"](\d{4}-\d\d-\d\d)['"]/.exec(xml)?.[1], eur = Number(/currency=['"]USD['"]\s+rate=['"]([\d.]+)['"]/.exec(xml)?.[1]); if (!on || !(eur > 0)) return null; const rates: Record<string, number> = { USD: 1, EUR: 1 / eur }; for (const m of xml.matchAll(/currency=['"]([A-Z]{3})['"]\s+rate=['"]([\d.]+)['"]/g)) if (m[1] !== 'USD' && Number(m[2]) > 0) rates[m[1]!] = Number(m[2]) / eur; return { on, rates }; }

// ---------- questions of the screens ----------
const GULF = ['SA', 'AE', 'QA', 'KW', 'BH', 'OM'], num = (v: unknown) => (v == null ? null : Number(v)), LOGO = 'https://commons.wikimedia.org/wiki/Special:FilePath/';
const COLS = `x.id, x.company_id, x.category, x.title, x.published_on, x.source_id, x.source_url, x.country_id, x.city_id, x.outlet_country, x.site, x.lang, x.amount, x.currency, x.jobs, x.official, x.seen_at, k.name_en, k.name_ar, k.logo_url, k.country_id AS company_country, t.name_en AS city_en, t.name_ar AS city_ar, (SELECT url FROM company_websites w WHERE w.company_id = x.company_id AND w.kind = 'careers' LIMIT 1) AS careers`;
export function newsApi(db: Db) {
  const where = (f: NewsFilter) => {
    const w: string[] = [], p: Param[] = [], add = (s: string, ...v: Param[]) => { w.push(s); p.push(...v); }, list = (l: string[]) => l.map(() => '?').join(','), here = (l: string[]) => add(`(x.country_id IN (${list(l)}) OR (x.country_id IS NULL AND (k.country_id IN (${list(l)}) OR (x.company_id IS NULL AND x.outlet_country IN (${list(l)})))))`, ...l, ...l, ...l);
    if (f.kind) { const l = f.kind === 'growth' ? GROWTH : f.kind.split(',').slice(0, 12); add(`x.category IN (${list(l)})`, ...l); } if (f.country) here(f.country.split(',').slice(0, 60)); if (f.group === 'gulf') here(GULF);
    if (f.continent) add('COALESCE(x.country_id, k.country_id, x.outlet_country) IN (SELECT id FROM countries WHERE continent_id = ?)', f.continent); if (f.company) add('x.company_id = ?', Number(f.company)); if (f.known) add('x.company_id IS NOT NULL'); if (f.official) add('x.official = 1');
    if (f.watch != null) { const l = f.watch.split(',').map(Number).filter(Number.isSafeInteger).slice(0, 2000); add(l.length ? `x.company_id IN (${l.join(',')})` : '1 = 0'); }
    if (f.industry) add('x.company_id IN (SELECT i.company_id FROM company_industries i JOIN sub_industries s ON s.id = i.sub_industry_id JOIN industries n ON n.id = s.industry_id WHERE n.slug = ?)', f.industry);
    if (f.days) add('x.published_on >= ?', new Date(Date.now() - Number(f.days) * 864e5).toISOString().slice(0, 10)); if (f.since) add('x.seen_at > ?', f.since);
    if (f.q) for (const q of norm(f.q, true).split(' ').filter(Boolean).slice(0, 6)) { const v = `%${q.replace(/[%_]/g, '')}%`; add('(x.norm LIKE ? OR k.norm LIKE ?)', v, v); } return { sql: w.length ? 'WHERE ' + w.join(' AND ') : '', p };
  };
  const from = 'FROM company_news x LEFT JOIN companies k ON k.id = x.company_id LEFT JOIN cities t ON t.id = x.city_id';
  const row = (r: Row): NewsRow => { for (const c of ['id', 'company_id', 'city_id', 'amount', 'jobs', 'official']) r[c] = num(r[c]); if (r.logo_url && !/^(https?|data):/.test(r.logo_url)) r.logo_url = LOGO + r.logo_url; return r as NewsRow; };
  return {
    async news(f: NewsFilter = {}): Promise<Page<NewsRow>> { const { sql, p } = where(f), page = Math.max(1, Math.floor(f.page ?? 1)), size = Math.min(500, Math.max(1, Math.floor(f.limit ?? 30))), total = Number((await db.all(`SELECT COUNT(*) AS n ${from} ${sql}`, p))[0]!.n); return { rows: total ? (await db.all(`SELECT ${COLS} ${from} ${sql} ORDER BY ${f.sort === 'amount' ? 'CASE WHEN x.amount IS NULL THEN 1 ELSE 0 END, x.amount DESC, ' : f.sort === 'found' ? 'x.seen_at DESC, ' : ''}x.published_on DESC, x.official DESC, x.id DESC LIMIT ? OFFSET ?`, [...p, size, (page - 1) * size])).map(row) : [], total, page, size }; },
    async newsStats(f: NewsFilter = {}): Promise<NewsStats> { const { sql, p } = where({ ...f, kind: undefined }), a = await db.all(`SELECT x.category AS key, COUNT(*) AS n ${from} ${sql} GROUP BY x.category`, p), m = (await db.all(`SELECT COUNT(*) AS n, MAX(x.seen_at) AS last, COUNT(DISTINCT x.company_id) AS c ${from} ${sql}`, p))[0]!; return { total: Number(m.n), companies: Number(m.c), last: m.last ?? null, kinds: Object.fromEntries(a.map((r) => [r.key, Number(r.n)])) }; },
  };
}
