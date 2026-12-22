"""Stage 1: read the open datasets and write normalised JSON to pipeline/out/.
Stage 2 is pipeline/build-db.ts, which loads the JSON into the database.

Usage: python3 -I pipeline/extract.py <sources-dir> <out-dir>
Nothing is invented here: a value that a source does not give stays null.
"""
import sys, json, re, csv, glob, os, unicodedata
import xml.etree.ElementTree as ET
from collections import Counter, defaultdict
import shapely
from shapely.geometry import shape, mapping, Point
from shapely.strtree import STRtree

SRC, OUT = sys.argv[1], sys.argv[2]
os.makedirs(OUT + '/regions', exist_ok=True)
def one(p):
    r = sorted(glob.glob(os.path.join(SRC, p)))
    assert r, 'missing source ' + p
    return r[0]
def load(p):
    with open(one(p), encoding='utf-8') as f: return json.load(f)

OV = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'overrides.json'), encoding='utf-8'))
NE = 'natural-earth-vector*/geojson/'
gc_countries = load('geonamescache*/geonamescache/data/countries.json')
gc_cities = load('geonamescache*/geonamescache/data/cities500.json')
mled = load('world-countries*/package/countries.json')
cldr = 'cldr-localenames-full*/package/main/'
ter = {l: load(cldr + l + '/territories.json')['main'][l]['localeDisplayNames']['territories'] for l in ('ar', 'en')}
lang = {l: load(cldr + l + '/languages.json')['main'][l]['localeDisplayNames']['languages'] for l in ('ar', 'en')}
cur_ar = {}
for m in glob.glob(os.path.join(SRC, 'iso-codes*/usr/share/locale/ar/LC_MESSAGES/iso_4217.mo')):
    import gettext
    cur_ar = gettext.GNUTranslations(open(m, 'rb'))
iso639 = {x['alpha_3']: x.get('alpha_2', x['alpha_3']) for x in load('iso-codes*/usr/share/iso-codes/json/iso_639-3.json')['639-3']}
iso4217 = {x['alpha_3']: x['name'] for x in load('iso-codes*/usr/share/iso-codes/json/iso_4217.json')['4217']}
iso3166_2 = load('iso-codes*/usr/share/iso-codes/json/iso_3166-2.json')['3166-2']

# newest GeoNames names/populations + admin1 names
with open(one('i18n-cities*/package/dist/data/cities-1000.js'), encoding='utf-8') as f: s = f.read()
m = re.search(r"JSON\.parse\('(.*)'\)", s, re.S)
fresh = json.loads(m.group(1).replace("\\'", "'").replace('\\\\', '\\'))
admin1 = fresh['regions']
fresh_city = {c[0]: c for c in fresh['cities']}

def sub_names(l):
    t = ET.parse(one(f'cldr-unicode*/common/subdivisions/{l}.xml')).getroot()
    return {e.get('type'): e.text for e in t.iter('subdivision')}
sub_ar, sub_en = sub_names('ar'), sub_names('en')

def wb(p):
    best = {}
    with open(one(p), encoding='utf-8') as f:
        for r in csv.DictReader(f):
            if r['Value'] and (r['Country Code'] not in best or int(r['Year']) > best[r['Country Code']][0]):
                best[r['Country Code']] = (int(r['Year']), float(r['Value']))
    return best
wb_pop, wb_gdp = wb('population*/data/population.csv'), wb('gdp*/data/gdp.csv')

# ---------- Arabic script helpers ----------
AR_ONLY = re.compile(r'^[\u0621-\u063A\u0641-\u064A\u064B-\u0652 \-()،]+$')
def clean_ar(s):
    s = re.sub('[\u064B-\u0652\u0640\u200e\u200f\u200c]', '', s or '')
    s = re.sub(r'\s+', ' ', s).strip()
    s = re.sub('[²³¹0-9]+$', '', s).strip()
    if s.startswith('تصنيف:'): s = s[6:].strip()
    s = re.sub('^امارة ', 'إمارة ', s)
    return re.sub('^مدينة (?=ال.{3})', '', s)
ARAB = set('EG SA AE QA KW BH OM YE IQ SY JO LB PS LY TN DZ MA SD MR SO DJ KM EH TD ER'.split())
def pick_ar(alts, cc):
    """Arabic-script alternate name. Persian/Urdu letters are rejected."""
    c = []
    for a in alts:
        a2 = clean_ar(a)
        if len(a2) >= 2 and AR_ONLY.match(a2) and 'سابقا' not in a2: c.append(a2)
    if not c: return None
    def score(a):
        k = 0
        if a.startswith(('مدينة ', 'مركز ', 'محافظة ', 'قرية ')): k += 5
        if re.search(r'ه( |$)', a) and any(b != a and b.replace('ة', 'ه') == a for b in c): k += 3
        if a.endswith('ى') and any(b != a and b[:-1] == a[:-1] and b.endswith('ي') for b in c): k += 1
        if re.match('^ا[^ل]', a) and any(b != a and re.sub('[أإآ]', 'ا', b) == a for b in c): k += 2
        if '(' in a or '،' in a or '-' in a: k += 4
        if cc in ARAB and not a.startswith('ال') and ('ال' + a) in c: k += 2
        return (k, len(a), a)
    return min(c, key=score)

# ---------- countries ----------
SUB = {'Northern Africa': '015', 'Western Africa': '011', 'Middle Africa': '017', 'Eastern Africa': '014', 'Southern Africa': '018',
 'North America': '021', 'Northern America': '021', 'Central America': '013', 'Caribbean': '029', 'South America': '005', 'Central Asia': '143', 'Eastern Asia': '030',
 'South-Eastern Asia': '035', 'Southern Asia': '034', 'Western Asia': '145', 'Eastern Europe': '151', 'Northern Europe': '154',
 'Southern Europe': '039', 'Western Europe': '155', 'Southeast Europe': '039', 'Central Europe': '151',
 'Australia and New Zealand': '053', 'Melanesia': '054', 'Micronesia': '057', 'Polynesia': '061'}
ne0 = load(NE + 'ne_10m_admin_0_countries.geojson')['features']
ne0_by = {}
for f in ne0:
    p = f['properties']; k = p['ISO_A2_EH']
    if k and k != '-99' and (k not in ne0_by or p['HOMEPART'] == 1): ne0_by[k] = p
ctz = load('countries-and-timezones*/package/dist/index.json') if glob.glob(os.path.join(SRC, 'countries-and-timezones*/package/dist/index.json')) else None
tz_by = defaultdict(Counter)
for c in gc_cities.values(): tz_by[c['countrycode']][c['timezone']] += (fresh_city.get(c['geonameid'], [0]*8)[6] or c['population'] or 0) + 1

ppl = load(NE + 'ne_10m_populated_places.geojson')['features']
ne_city = {}
for f in ppl:
    p = f['properties']
    if p.get('GEONAMESID', -1) and p['GEONAMESID'] > 0: ne_city[int(p['GEONAMESID'])] = p

def curname_ar(code, en):
    n = iso4217.get(code)
    if cur_ar and n:
        t = cur_ar.gettext(n)
        if t != n: return t
    return None
cldr_cur = None
g = glob.glob(os.path.join(SRC, cldr + 'ar/currencies.json')) or glob.glob(os.path.join(SRC, 'cldr-numbers-full*/package/main/ar/currencies.json'))
if g: cldr_cur = json.load(open(g[0], encoding='utf-8'))['main']['ar']['numbers']['currencies']

by3 = {c['cca3']: c['cca2'] for c in mled}
fold = lambda s: re.sub('[^a-z]', '', unicodedata.normalize('NFKD', s or '').encode('ascii', 'ignore').decode().lower())
city_by_cc = defaultdict(list)
for c in gc_cities.values(): city_by_cc[c['countrycode']].append(c)

countries = []
for c in mled:
    a2 = c['cca2']; g = gc_countries.get(a2); n = ne0_by.get(a2, {})
    if not g: print('no geonames row', a2)
    cap_en = (c['capital'] or [None])[0]; cap = None
    if cap_en:
        k = {fold(cap_en), fold(g['capital']) if g else ''} - {''}
        cand = [x for x in city_by_cc[a2] if fold(x['name']) in k or any(fold(a) in k for a in x['alternatenames'])]
        exact = [x for x in cand if fold(x['name']) in k]
        cand = cand and max(cand, key=lambda x: (x['population'], x in exact))
        cap = cand or None
    if a2 in OV['capital_geoname']: cap = next(x for x in city_by_cc[a2] if x['geonameid'] == OV['capital_geoname'][a2]); cap_en = cap['name']
    pop = wb_pop.get({'XKX': 'XKX', 'UNK': 'XKX'}.get(c['cca3'], c['cca3'])); gdp = wb_gdp.get({'UNK': 'XKX'}.get(c['cca3'], c['cca3']))
    idd = c['idd'].get('root') or ''
    suf = c['idd'].get('suffixes') or []
    phone = idd + suf[0] if len(suf) == 1 else idd
    if a2 in ('US', 'CA'): phone = '+1'
    if a2 in ('RU', 'KZ'): phone = '+7'
    if a2 == 'VA': phone = '+379 / +39 06698'
    curs = [{'code': k, 'name_en': v['name'], 'symbol': v.get('symbol'),
             'name_ar': (cldr_cur or {}).get(k, {}).get('displayName') or curname_ar(k, v['name'])} for k, v in (c.get('currencies') or {}).items()]
    langs = [{'code': k, 'name_en': v, 'name_ar': lang['ar'].get(iso639.get(k, k)) or lang['ar'].get(k)} for k, v in (c.get('languages') or {}).items()]
    sub = c['subregion'] or None
    countries.append(dict(
        id=a2, iso3=c['cca3'], iso_num=c['ccn3'] or None, geoname_id=g and g['geonameid'], continent=g and g['continentcode'],
        subregion_en=sub, subregion_ar=ter['ar'].get(SUB.get(sub, '')) , name_en=c['name']['common'], name_ar=ter['ar'].get(a2) if a2 != 'PS' else c['translations']['ara']['common'],
        official_en=c['name']['official'], official_ar=c['translations'].get('ara', {}).get('official'),
        native=sorted({v['common'] for v in (c['name'].get('native') or {}).values()}),
        aliases=sorted({*c['altSpellings'], *OV['country_alias'].get(a2, []), c['translations'].get('ara', {}).get('common') or '', ter['ar'].get(a2) or '', ter['ar'].get(a2 + '-alt-variant') or '', ter['ar'].get(a2 + '-alt-short') or '', ter['en'].get(a2) or '', ter['en'].get(a2 + '-alt-short') or '', c['cioc'] or ''} - {''}),
        capital_en=cap_en, capital_city=cap and cap['geonameid'],
        population=int(pop[1]) if pop else (g['population'] or None if g else None), population_year=pop[0] if pop else None, population_src='worldbank' if pop else 'geonames',
        gdp_usd=round(gdp[1]) if gdp else None, gdp_year=gdp[0] if gdp else None,
        area_km2=c['area'] if c['area'] and c['area'] > 0 else None, lat=c['latlng'][0], lon=c['latlng'][1], landlocked=c['landlocked'], un_member=c['unMember'] and a2 not in OV['un_member_false'], note_ar=OV['country_note_ar'].get(a2), note_en=OV['country_note_en'].get(a2), independent=c['independent'],
        phone=phone or None, tld=c['tld'], currencies=curs, languages=langs, borders=[by3[b] for b in c['borders'] if b in by3],
        timezones=[t for t, _ in tz_by[a2].most_common()], capital_tz=cap['timezone'] if cap else (tz_by[a2].most_common(1)[0][0] if tz_by[a2] else None),
        income_group=(n.get('INCOME_GRP') or '')[3:] or None))
C = {c['id']: c for c in countries}
print('countries', len(countries), 'UN', sum(c['un_member'] for c in countries), 'no ar', [c['id'] for c in countries if not c['name_ar']], 'no capital city', [c['id'] for c in countries if c['capital_en'] and not c['capital_city']],
      'no wb pop', len([1 for c in countries if c['population_src'] != 'worldbank']), 'no gdp', len([1 for c in countries if not c['gdp_usd']]), 'cur no ar', {x['code'] for c in countries for x in c['currencies'] if not x['name_ar']}, 'lang no ar', {x['name_en'] for c in countries for x in c['languages'] if not x['name_ar']})

# ---------- cities ----------
cities = []
for c in gc_cities.values():
    cc = c['countrycode']
    if cc not in C: continue
    i = c['geonameid']; f = fresh_city.get(i); n = ne_city.get(i)
    a1 = (f[5] if f else c['admin1code']) or ''
    if f'{cc}.{a1}' not in admin1: a1 = c['admin1code'] if f"{cc}.{c['admin1code']}" in admin1 else ''
    ar = (n and clean_ar(n.get('NAME_AR'))) or pick_ar(c['alternatenames'], cc)
    if ar and not AR_ONLY.match(ar): ar = pick_ar(c['alternatenames'], cc)
    en = f[1] if f else c['name']
    if n and n.get('NAME_EN') and cc in ARAB: en = n['NAME_EN']
    src = 'ne' if ar and n and clean_ar(n.get('NAME_AR')) == ar else ('geonames' if ar else None)
    fix = OV['city_name'].get(str(i))
    if fix: en, ar, src = fix['en'], fix['ar'], 'manual'
    elif cc == 'EG' and not ar and en in OV['eg_city_ar']: ar, src = OV['eg_city_ar'][en], 'manual'
    pop = (f[6] if f else c['population']) or None
    big = cc in ARAB or (pop or 0) >= 100000
    alias = {c['name']} | ({f[1]} if f else set()) | ({n['NAME_EN']} if n and n.get('NAME_EN') else set())
    for a in c['alternatenames']:
        if re.search('[\u0621-\u064A]', a):
            if AR_ONLY.match(clean_ar(a)): alias.add(clean_ar(a))
        elif big and re.match(r"^[A-Za-zÀ-ž '\-.`’]{3,}$", a): alias.add(a)
    cities.append([i, cc, a1, en, ar, f[2] if f else c['latitude'], f[3] if f else c['longitude'], pop, f[7] if f else c['timezone'], sorted(alias - {en, ar}), src])
seen = {c[0] for c in cities}
for i, f in fresh_city.items():       # places added to GeoNames after the base snapshot
    if i in seen or f[4] not in C: continue
    n = ne_city.get(i)
    cities.append([i, f[4], f[5] if f'{f[4]}.{f[5]}' in admin1 else '', f[1], (n and clean_ar(n.get('NAME_AR'))) or None, f[2], f[3], f[6] or None, f[7], [], 'ne' if n and n.get('NAME_AR') else None])
print('cities', len(cities), 'with ar', sum(1 for c in cities if c[4]), 'no region', sum(1 for c in cities if not c[2]))
print('EG cities', sum(1 for c in cities if c[1] == 'EG'), 'ar', sum(1 for c in cities if c[1] == 'EG' and c[4]))

# ---------- regions: GeoNames admin1, joined to ISO 3166-2 / CLDR / Natural Earth ----------
ne1 = load(NE + 'ne_10m_admin_1_states_provinces.geojson')['features']
geoms = [shapely.make_valid(shape(f['geometry'])) for f in ne1]
props = [f['properties'] for f in ne1]
tree = STRtree(geoms)
votes = defaultdict(Counter)
pts = shapely.points([c[6] for c in cities], [c[5] for c in cities])
ci, gi = tree.query(pts, predicate='intersects')
for a, b in zip(ci, gi):
    c = cities[a]
    if c[2]: votes[int(b)][(c[1], c[2])] += 1
poly_region = {}
for k, p in enumerate(props):
    code = (p.get('gn_a1_code') or '').replace(' ', '')
    if votes[k]:
        (key, v) = votes[k].most_common(1)[0]
        # the source's own code wins when some of its cities agree with it
        if '.' in code:
            kk = tuple(code.split('.', 1))
            if votes[k].get(kk, 0) >= v * 0.5: key = kk
        poly_region[k] = key
    elif '.' in code and code in admin1 and code.split('.')[0] in C: poly_region[k] = tuple(code.split('.', 1))
members = defaultdict(list)
for k, key in poly_region.items(): members[key].append(k)
iso_by_name = defaultdict(dict)
for s in iso3166_2:
    cc = s['code'][:2]
    iso_by_name[cc].setdefault(fold(s['name']), s['code'])
for k, v in sub_en.items():
    if k[:2].isalpha(): iso_by_name[k[:2].upper()].setdefault(fold(v), k[:2].upper() + '-' + k[2:].upper())
iso_info = {s['code']: s for s in iso3166_2}
GEN = re.compile(r'\b(province|region|state|governorate|department|county|district|division|parish|prefecture|oblast|muhafazat|emirate)\b', re.I)
ISO_FIX = {}
regions = []
for key, name in admin1.items():
    cc, a1 = key.split('.', 1)
    if cc not in C: continue
    ks = members.get((cc, a1), [])
    iso = None; ar = None; how = None
    exact = [k for k in ks if (props[k].get('gn_a1_code') or '') == key]
    if len(ks) == 1 and re.match(r'^[A-Z]{2}-[A-Z0-9]+$', props[ks[0]]['iso_3166_2'] or '') and props[ks[0]]['iso_3166_2'].startswith(cc):
        iso = props[ks[0]]['iso_3166_2']; ar = props[ks[0]].get('name_ar'); how = 'geometry'
    else:
        for t in (fold(name), fold(GEN.sub('', name))):
            if t in iso_by_name[cc]: iso = iso_by_name[cc][t]; how = 'name'; break
        if not iso and exact and len(exact) == 1: ar = props[exact[0]].get('name_ar')
    if key in OV['region_iso']: iso = OV['region_iso'][key]
    if iso: ar = sub_ar.get(iso.replace('-', '').lower()) or ar
    if cc == 'EG' and len(ks) == 1: ar = props[ks[0]].get('name_ar') or ar
    ar = clean_ar(ar) or None
    if ar and not re.search('[\u0621-\u064A]', ar): ar = None
    ty = Counter(props[k].get('type_en') for k in ks if props[k].get('type_en')).most_common(1) if len(ks) == 1 else None
    regions.append(dict(id=key, country=cc, code=a1, iso=iso, name_en=name, name_ar=ar, type_en=(iso_info.get(iso, {}).get('type') if iso else None) or (ty and ty[0][0]) or None, _k=ks,
        aliases=sorted({props[k]['name'] or '' for k in ks if len(ks) == 1} | ({props[ks[0]].get('name_en') or '', props[ks[0]].get('name_ar') or ''} if len(ks) == 1 else set()) | ({sub_en.get(iso.replace('-', '').lower()) or ''} if iso else set()) - {''}),
        wikidata=props[ks[0]].get('wikidataid') if len(ks) == 1 else None))
import difflib
def ne_ar(r):
    a = clean_ar(props[r['_k'][0]].get('name_ar')) if len(r['_k']) == 1 else ''
    return a if re.search('[\u0621-\u064A]', a) else None
# Natural Earth still gives the code of the old, larger unit to the parts of a unit that was split
dup = Counter(r['iso'] for r in regions if r['iso']); fixed = 0
for code in [k for k, v in dup.items() if v > 1]:
    grp = [r for r in regions if r['iso'] == code]
    sim = lambda r: difflib.SequenceMatcher(None, fold(GEN.sub('', r['name_en'])), fold((iso_info.get(code) or {}).get('name', '') or sub_en.get(code.replace('-', '').lower(), ''))).ratio()
    keep = max(grp, key=sim)
    for r in grp:
        if r is keep and sim(r) >= 0.75: continue
        r['iso'] = None; r['name_ar'] = ne_ar(r); r['type_en'] = None; fixed += 1
taken = {r['iso'] for r in regions if r['iso']}
for r in regions:
    if not r['iso']:
        for t in (fold(r['name_en']), fold(GEN.sub('', r['name_en']))):
            c = iso_by_name[r['country']].get(t)
            if c and c not in taken:
                r['iso'] = c; taken.add(c); r['type_en'] = iso_info.get(c, {}).get('type'); r['name_ar'] = clean_ar(sub_ar.get(c.replace('-', '').lower())) or r['name_ar']; break
print('split units corrected', fixed)
print('regions', len(regions), 'iso', sum(1 for r in regions if r['iso']), 'ar', sum(1 for r in regions if r['name_ar']), 'poly', sum(1 for r in regions if r['_k']))

# polygons, simplified with shared borders kept shared
bycc = defaultdict(list)
for r in regions:
    if r['_k']: bycc[r['country']].append(r)
rnd = lambda o: [rnd(x) for x in o] if isinstance(o, (list, tuple)) else round(o, 3)
total = 0
for cc, rs in bycc.items():
    gs = [shapely.union_all([geoms[k] for k in r['_k']]) for r in rs]
    b = shapely.total_bounds(gs); span = min(max(b[2]-b[0], b[3]-b[1]), 60)
    tol = max(0.0015, span / 2200)
    try: ss = shapely.coverage_simplify(gs, tol)
    except Exception: ss = [g.simplify(tol) for g in gs]
    feats = []
    for r, g, o in zip(rs, ss, gs):
        parts = [p for p in getattr(g, 'geoms', [g]) if p.geom_type == 'Polygon']
        if len(parts) > 1:
            mx = max(p.area for p in parts); parts = [p for p in parts if p.area > mx * 0.0008]
        g = shapely.MultiPolygon(parts) if len(parts) > 1 else (parts[0] if parts else o)
        q = o.representative_point(); r['lat'], r['lon'] = round(q.y, 4), round(q.x, 4)
        bb = o.bounds; r['bbox'] = [round(x, 3) for x in bb]
        feats.append(dict(type='Feature', id=r['id'], properties={}, geometry=dict(type=g.geom_type, coordinates=rnd(mapping(g)['coordinates']))))
    s = json.dumps(dict(type='FeatureCollection', features=feats), separators=(',', ':')); total += len(s)
    open(f'{OUT}/regions/{cc}.json', 'w').write(s)
print('region files', len(bycc), total // 1024, 'KB')
for r in regions: r['has_shape'] = bool(r.pop('_k')); r.setdefault('lat', None); r.setdefault('lon', None); r.setdefault('bbox', None)

# ---------- world map ----------
w50 = load(NE + 'ne_50m_admin_0_countries.geojson')['features']
wg = shapely.coverage_simplify([shapely.make_valid(shape(f['geometry'])) for f in w50], 0.06)
wf = []
for f, g in zip(w50, wg):
    p = f['properties']; k = p['ISO_A2_EH']; k = 'XK' if p['NAME'] == 'Kosovo' else k
    r2 = lambda o: [r2(x) for x in o] if isinstance(o, (list, tuple)) else round(o, 2)
    parts = [q for q in getattr(g, 'geoms', [g]) if q.geom_type == 'Polygon']
    wf.append(dict(type='Feature', id=k if k in C else None, properties=dict(name=p['NAME']), geometry=dict(type='MultiPolygon', coordinates=r2(mapping(shapely.MultiPolygon(parts))['coordinates']))))
json.dump(dict(type='FeatureCollection', features=wf), open(OUT + '/world.json', 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
drawn = {f['id'] for f in wf}
print('world map', len(wf), 'countries drawn', len(drawn & set(C)), 'KB', os.path.getsize(OUT + '/world.json') // 1024, 'too small to draw:', ' '.join(sorted(set(C) - drawn)))

# ---------- transport (Natural Earth) ----------
g0 = [shapely.make_valid(shape(f['geometry'])) for f in ne0]; t0 = STRtree(g0)
def cc_of(pt):
    h = t0.query(pt, predicate='intersects'); i = h[0] if len(h) else t0.nearest(pt)
    if not len(h) and g0[i].distance(pt) > 1: return None
    k = ne0[i]['properties']['ISO_A2_EH']; return k if k in C else None
tr = []
for kind, fn in (('airport', 'ne_10m_airports.geojson'), ('port', 'ne_10m_ports.geojson')):
    for f in load(NE + fn)['features']:
        p = f['properties']; x, y = f['geometry']['coordinates'][:2]
        if kind == 'airport' and 'military' in (p['type'] or ''): continue
        cc = cc_of(Point(x, y))
        if cc: tr.append([kind, cc, p['name'], p.get('name_en'), clean_ar(p.get('name_ar')) or None, p.get('iata_code') or None, p.get('type'), round(y, 4), round(x, 4), p['scalerank']])
print('transport', Counter(t[0] for t in tr))
conts = [dict(id=k, name_en=e, name_ar=a) for k, e, a in (('AF', 'Africa', 'أفريقيا'), ('AS', 'Asia', 'آسيا'), ('EU', 'Europe', 'أوروبا'), ('NA', 'North America', 'أمريكا الشمالية'), ('SA', 'South America', 'أمريكا الجنوبية'), ('OC', 'Oceania', 'أوقيانوسيا'), ('AN', 'Antarctica', 'القارة القطبية الجنوبية'))]
for n, o in (('continents', conts), ('countries', countries), ('regions', regions), ('cities', cities), ('transport', tr)):
    json.dump(o, open(f'{OUT}/{n}.json', 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
