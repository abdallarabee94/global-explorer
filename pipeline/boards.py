"""Career pages of employers, from the open employer registry, tied to the companies of the directory.
Reads the registry and pipeline/out/companies.json; writes pipeline/out/boards.json and the careers links to add."""
import collections, glob, json, os, re, sys, unicodedata
src, out = sys.argv[1], sys.argv[2]
READ = ('greenhouse', 'lever', 'ashby', 'workable', 'smartrecruiters', 'personio')   # systems with a public, documented way to read the open jobs
LEGAL = re.compile(r'\b(incorporated|inc|corporation|corp|company|co|limited|ltd|plc|llc|lp|llp|sae|sal|sas|sa|nv|bv|ag|se|ab|asa|oyj|spa|srl|gmbh|kgaa|kg|bhd|berhad|sdn|pjsc|jsc|pty|pt|holdings?|group|the|careers?|jobs)\b')
def core(s):
    s = unicodedata.normalize('NFKD', s or '').lower(); s = ''.join(c for c in s if not unicodedata.combining(c)); s = re.sub(r"['’`.]", '', s.replace('&', ' and ')); s = re.sub(r'[^\w]+', ' ', s).strip()
    k = re.sub(r'\s+', ' ', LEGAL.sub(' ', s)).strip(); return k or s
tight = lambda s: re.sub(r'[^a-z0-9]', '', s.lower())
def label(u):
    h = re.sub(r'^https?://', '', u or '').split('/')[0].split(':')[0].lower(); p = [x for x in h.split('.') if x != 'www']
    if len(p) > 2 and p[-2] in ('co', 'com', 'net', 'org', 'gov', 'edu', 'ac'): p = p[:-1]
    return (p[-2] if len(p) > 1 else ''), '.'.join(p[-2:])
comp = json.load(open(out + '/companies.json')); names = collections.defaultdict(set); info = {}
for c in comp:
    site = next((s[1] for s in c['sites'] if s[0] == 'official'), None); info[c['id']] = (c, *(label(site) if site else ('', '')))
    for n in [c['name'], *c['aliases']]:
        if n and not n.endswith('…'): names[core(n)].add(c['id'])
rows = []
for f in sorted(glob.glob(src + '/employers/boards/*/*.ndjson')):
    for l in open(f, encoding='utf8'):
        r = json.loads(l)
        if not r.get('retired'): rows.append(r)
how = collections.Counter(); keep = []; extra = {}
for r in rows:
    k = core(r['name']); ids = names.get(k, set()); slug = tight(r['board'].split('/')[0].split('|')[0]); hit = None; way = None
    if r.get('website'):
        _, d = label(r['website']); m = [i for i in ids if info[i][2] and info[i][2] == d]
        if len(m) == 1: hit, way = m[0], 'site'
    if not hit:   # the name, and the board's address is the company's own web name
        m = [i for i in ids if info[i][1] and tight(info[i][1]) in (slug, tight(k))]
        if len(m) == 1: hit, way = m[0], 'name_site'
    if not hit and len(ids) == 1 and len(k.split()) >= 2 and len(k) >= 9: hit, way = next(iter(ids)), 'name'
    how[way or 'none'] += 1
    if hit and hit not in extra: extra[hit] = [r['careers_url'], r['ats']]
    if r['ats'] in READ: keep.append(dict(system=r['ats'], region=r.get('region') if r.get('region') not in (None, 'us') else None, board=r['board'], name=r['name'].strip()[:120], url=r['careers_url'], company=hit, match=way, site=r.get('website')))
print(how); print(collections.Counter((b['system'], b['match']) for b in keep if b['match']).most_common()); print('boards', len(keep), 'companies with a careers page', len(extra))
# Which boards to read first. A public count of open adverts (JOBS_SEEN: system, employer, place) says which employers advertise in Egypt, the Gulf or for remote work; no advert is copied from it.
EG = re.compile(r'\b(egypt|cairo|giza|alexandria, (egypt|eg|alexandria gov\w*))\b', re.I); GULF = re.compile(r'\b(saudi|riyadh|jeddah|dammam|uae|dubai|abu dhabi|sharjah|emirates|qatar|doha|kuwait|bahrain|manama|oman|muscat)\b', re.I); FREE = re.compile(r'^\W*(remote|anywhere|world ?wide|global|fully remote)?[ ,/()-]*(remote|anywhere|world ?wide|global|emea|mena)\W*$', re.I); NEAR = re.compile(r'\b(germany|berlin|munich|hamburg|frankfurt|united kingdom|london|france|paris|netherlands|amsterdam|cyprus|limassol|nicosia|switzerland|zurich|geneva|ireland|dublin)\b', re.I)
pts = collections.Counter()
if os.environ.get('JOBS_SEEN'):
    for sys_, who, title, place, *_ in json.load(open(os.environ['JOBS_SEEN'])): pts[(sys_.lower(), core(who) if sys_ == 'Workable' else who.lower())] += 40 if EG.search(place) else 8 if GULF.search(place) else 2 if FREE.match(place) else .3 if NEAR.search(place) else .01
def score(b): v = pts.get((b['system'], core(b['name']) if b['system'] == 'workable' else b['board'].lower()), 0); return min(v, 400) + (6 if b['company'] else 0) + (.5 if b['system'] in ('smartrecruiters', 'personio') else 0)
keep.sort(key=lambda b: (-score(b), b['system'], b['board'])); print('boards with a sign of jobs in Egypt', sum(1 for k, v in pts.items() if v >= 40), 'scored', sum(1 for b in keep if score(b) >= 1)); print([(b['system'], b['name'], round(score(b), 1)) for b in keep[:40]])
json.dump(dict(boards=keep, careers=extra), open(out + '/boards.json', 'w'), ensure_ascii=False)
if os.environ.get('SHOW'):
    import random; random.seed(3)
    for w in ('name', 'name_site', 'site'):
        for b in random.sample([b for b in keep if b['match'] == w], 14): c = info[b['company']][0]; print(w, '|', b['name'], '|', b['url'], '=>', c['name'], c['cc'], info[b['company']][2])
