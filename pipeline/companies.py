"""Companies, stage 1: open datasets -> pipeline/out/companies.json. Usage: python3 -I pipeline/companies.py <sources-dir> <out-dir>
Run after extract.py (it uses out/cities.json, out/regions.json, out/countries.json).
Rules: nothing is guessed. A company keeps the source of every value; an unknown value stays null.
Sector: 'source' = from the source's own category, 'text' = the source's description or the name says so in clear words."""
import hashlib, sys, os, json, re, csv, io, bz2, glob, unicodedata, difflib
from collections import defaultdict, Counter
from urllib.parse import urlsplit
SRC, OUT = sys.argv[1], sys.argv[2]
HERE = os.path.dirname(os.path.abspath(__file__))
one = lambda p: sorted(glob.glob(os.path.join(SRC, p)))[0]
countries = json.load(open(OUT + '/countries.json', encoding='utf-8')); cities = json.load(open(OUT + '/cities.json', encoding='utf-8')); regions = json.load(open(OUT + '/regions.json', encoding='utf-8'))
SLUGS = {l.split('|')[0] for l in open(HERE + '/industries.txt', encoding='utf-8') if l.strip() and l[0] != '#'}
fold = lambda s: re.sub('[^a-z0-9]+', ' ', unicodedata.normalize('NFKD', (s or '').replace('ı', 'i').replace('ø', 'o').replace('ł', 'l').replace('ß', 'ss')).encode('ascii', 'ignore').decode().lower()).strip()

cname = {}
for c in countries:
    for n in [c['name_en'], c['official_en'], *c['aliases']]:
        if n: cname.setdefault(fold(n), c['id'])
cname.update({'macau': 'MO', 'hong kong': 'HK', 'czech republic': 'CZ', 'south korea': 'KR', 'russia': 'RU', 'vietnam': 'VN', 'united states': 'US', 'taiwan': 'TW', 'ivory coast': 'CI', 'laos': 'LA', 'curacao': 'CW', 'reunion': 'RE'})
CC = {c['id'] for c in countries}

city_ix = defaultdict(lambda: defaultdict(list))
for c in cities:
    for n in {fold(c[3]), *map(fold, c[9])} - {''}: city_ix[c[1]][n].append(c)
reg_ix = defaultdict(dict); reg_iso = {}
for r in regions:
    for n in {fold(r['name_en']), *map(fold, r['aliases'])} - {''}: reg_ix[r['country']].setdefault(n, r['id'])
    if r['iso']: reg_iso[r['iso']] = r['id']
def place(cc, city, state=None):
    """City and region ids, only when the name exists inside that country."""
    rid = None
    if state:
        rid = reg_iso.get(f'{cc}-{state.strip().upper()}') or (f'{cc}.{state.strip()}' if any(r == f'{cc}.{state.strip()}' for r in (reg_ix[cc].values() if cc in ('US',) else ())) else None) or reg_ix[cc].get(fold(state))
    if not city: return None, rid
    k = fold(city); cand = city_ix[cc].get(k) or city_ix[cc].get(re.sub(r' (city|town|shi|ku|si|gu)$', '', k)) or []
    if rid: cand = [c for c in cand if f'{c[1]}.{c[2]}' == rid] or ([] if cc in ('US', 'CA', 'AU') else cand)
    if not cand: return None, rid
    b = max(cand, key=lambda c: c[7] or 0); return b[0], (f'{b[1]}.{b[2]}' if b[2] else rid)

def site(u):
    u = (u or '').strip().split(' ')[0]
    if not u: return None
    if not re.match(r'^https?://', u, re.I): u = 'https://' + u
    try: p = urlsplit(u); h = p.hostname or ''
    except ValueError: return None
    if not re.match(r'^[a-z0-9.-]+\.[a-z0-9-]{2,}$', h, re.I) or p.username: return None
    path = p.path if p.path not in ('', '/') else ''
    return f"{p.scheme.lower()}://{h.lower()}{':' + str(p.port) if p.port else ''}{path}{'?' + p.query if p.query else ''}"
def dom(u): h = urlsplit(u).hostname or ''; return h[4:] if h.startswith('www.') else h

# ---------- 1. listed companies ----------
FD = {'Mining & Metals': 'mining', 'Capital Markets': 'investment', 'Software': 'software', 'Machinery': 'machinery', 'Biotechnology': 'biotech', 'Banks': 'banks', 'Real Estate Development & Services': 'real-estate', 'Oil, Gas & Fuels': 'oil-gas', 'Chemicals': 'chemicals', 'Food Products': 'food', 'Pharmaceuticals': 'pharma', 'Electronic Components & Instruments': 'electronics', 'Hospitality & Leisure': 'hospitality', 'Apparel & Luxury Goods': 'textiles', 'Construction & Engineering': 'contracting', 'IT Services': 'it-services', 'Medical Devices & Supplies': 'medical-supplies', 'Semiconductors & Chip Equipment': 'semiconductors', 'Electrical Equipment': 'electrical-equipment', 'Auto Parts': 'auto-parts', 'Insurance': 'insurance', 'Professional Services': 'consulting', 'Specialty Retail': 'specialty-retail', 'Fixed & Integrated Telecom': 'telecom', 'Wireless Telecom': 'telecom', 'Media': 'media', 'Entertainment': 'production', 'Health Care Providers': 'medical-groups', 'Household Durables': 'appliances', 'Commercial Services': 'commercial-services', 'Networking & Communications Equipment': 'networking', 'Beverages': 'beverages', 'Aerospace & Defense': 'aerospace', 'Consumer Lending': 'consumer-finance', 'General & Online Retail': 'retail', 'Power Producers & Renewables': 'renewables', 'Grocery & Drug Retail': 'supermarkets', 'Electric Utilities': 'electricity', 'Building Products': 'building-materials', 'Automobiles': 'automotive', 'Building Materials': 'building-materials', 'Oilfield Services & Equipment': 'oilfield', 'Computers & Hardware': 'computers', 'Internet Media & Services': 'internet', 'Shipping': 'shipping', 'Conglomerates': 'heavy', 'Freight & Logistics': 'freight', 'Paper & Wood Products': 'paper', 'Industrial Distribution & Rental': 'industrial-trade', 'Packaging': 'packaging', 'Rail & Road Transport': 'land-transport', 'Consumer Services': 'consumer-services', 'Household Products': 'detergents', 'Health Care Technology': 'healthtech', 'Transport Infrastructure': 'transport-infra', 'Payments & Specialty Finance': 'payments', 'Diversified REITs': 'reit', 'Airlines': 'airlines', 'Multi-Utilities': 'utilities', 'Gas Utilities': 'gas', 'Personal Care': 'cosmetics', 'Leisure Products': 'leisure-products', 'Retail REITs': 'reit', 'Life Science Tools': 'medical-research', 'Water Utilities': 'water', 'Office REITs': 'reit', 'Mortgage REITs': 'reit', 'Mortgage Finance': 'mortgage', 'Specialty REITs': 'reit', 'Tobacco': 'tobacco', 'Residential REITs': 'reit', 'Industrial REITs': 'reit', 'Hotel REITs': 'reit', 'Health Care REITs': 'reit', 'Wholesale Distributors': 'wholesale'}
# (sub-sector, words in the description or name, industries it may refine; None = also companies the source left without a sector)
TX = [
 ('cement', r'\bcements?\b', {'building-materials', 'contracting', None}), ('steel', r'\b(steel (maker|producer|products|manufactur\w+|mill)|iron and steel|steelmaker|crude steel|steel co)\b', {'mining', 'machinery', None}),
 ('dairy', r'\b(dairy|milk products|cheese)\b', {'food', None}), ('oils', r'\b(edible oils?|vegetable oils?|palm oil|olive oil)\b', {'food', None}), ('poultry', r'\b(poultry|broilers?)\b', {'food', None}), ('fertilizers', r'\bfertili[sz]ers?\b', {'chemicals', None}), ('plastics', r'\bplastics?\b', {'chemicals', 'packaging', None}),
 ('agriculture', r'\b(farmland|crop farming|plantations?|agricultural (products|company)|land reclamation|land reclamati)\b', {'food', None}), ('refining', r'\b(refiner(y|ies)|oil refining)\b', {'oil-gas', None}), ('solar', r'\bsolar\b', {'renewables', 'electricity', 'electrical-equipment'}), ('wind', r'\bwind (power|farms?|energy|turbines?)\b', {'renewables', 'electricity', 'electrical-equipment'}), ('nuclear', r'\bnuclear\b', {'renewables', 'electricity'}),
 ('ai', r'\b(artificial intelligence|machine learning)\b', {'software', 'it-services', 'internet'}), ('cloud', r'\bcloud\b', {'software', 'it-services'}), ('saas', r'\b(saas|software[- ]as[- ]a[- ]service)\b', {'software', 'it-services', 'internet'}), ('datacenters', r'\bdata cent(er|re)s?\b', {'it-services', 'telecom', 'reit'}), ('games', r'\b(video|mobile|online|computer) games?\b', {'production', 'software', 'internet'}), ('ecommerce', r'\be-?commerce\b', {'retail', 'specialty-retail', 'internet'}),
 ('forex', r'\b(forex|foreign exchange trading|fx trading|contracts? for differences?|cfds?)\b', {'investment', 'payments', 'consumer-finance'}), ('crypto', r'\b(crypto ?currenc\w+|bitcoin|digital assets?|crypto)\b', {'investment', 'payments', 'software', 'it-services', 'consumer-finance'}), ('fintech', r'\b(fintech|financial technology)\b', {'payments', 'software', 'consumer-finance', 'investment', 'it-services', 'banks'}), ('brokerage', r'\b(brokerage|securities brok\w+|stockbrok\w+)\b', {'investment', None}), ('asset-management', r'\b(asset|investment|wealth|fund) management\b', {'investment'}),
 ('customer-service', r'\b(call cent(er|re)s?|contact cent(er|re)s?|customer (care|engagement|experience) (services|solutions|outsourcing))\b', {'it-services', 'consulting', 'commercial-services', 'software'}), ('outsourcing', r'\b(business process (outsourcing|management|services)|bpo)\b', {'it-services', 'consulting', 'commercial-services'}), ('recruitment', r'\b(staffing|recruitment|temporary (staff|employment|help))\b', {'consulting', 'commercial-services'}), ('hr', r'\b(human resources?|payroll)\b', {'consulting', 'commercial-services', 'software'}), ('advertising', r'\badvertising\b', {'media', 'internet'}), ('security', r'\bsecurity (services|guards?)\b', {'commercial-services'}), ('waste', r'\b(waste (management|collection|disposal)|recycling)\b', {'commercial-services'}),
 ('hospitals', r'\bhospitals?\b', {'medical-groups', None}), ('labs', r'\b(clinical laborator(y|ies)|diagnostic (laborator(y|ies)|centers?)|diagnostics services)\b', {'medical-groups'}), ('home-care', r'\bhome (health|care)\b', {'medical-groups'}), ('health-insurance', r'\bhealth insurance\b', {'insurance', 'medical-groups'}), ('supplements', r'\b(dietary|nutritional|food) supplements?\b', {'cosmetics', 'food', 'pharma'}),
 ('hotels', r'\b(hotels?|resorts?)\b', {'hospitality', None}), ('restaurants', r'\brestaurants?\b', {'hospitality'}), ('universities', r'\b(universit(y|ies)|higher education)\b', {'consumer-services'}), ('training', r'\b(vocational|professional) (training|education)\b', {'consumer-services'}), ('schools', r'\b(k-12|kindergartens?|private schools?)\b', {'consumer-services'}),
 # only when the source gives no sector: plain words in the company's own name
 ('contracting', r'\b(contracting|construction|civil works)\b', {None}), ('real-estate', r'\b(real estate|housing|real e|development and rea|urban)\b', {None}), ('pharma', r'\b(pharma\w*|medical industries|chemical industries development|drugs?)\b', {None}), ('banks', r'\bbank\b', {None}), ('insurance', r'\binsurance\b', {None}), ('textiles', r'\b(spinning|weaving|textiles?|clothing|cotton)\b', {None}), ('food', r'\b(foods?|sugar|mills?|bakery|bisco misr)\b', {None}), ('chemicals', r'\b(chemicals?|paints?)\b', {None}), ('telecom', r'\btelecom\b', {None}), ('paper', r'\bpaper\b', {None}), ('tobacco', r'\b(tobacco|cigarettes?)\b', {None}), ('investment', r'\b(investments?|holding|capital|leasing)\b', {None}), ('mining', r'\bmining\b', {None}), ('engineering', r'\bengineering\b', {None}), ('travel', r'\btourism\b', {None}), ('ceramics', r'\bceramics?\b', {None}), ('freight', r'\b(cargo|container)\b', {None}), ('education', r'\beducation\w*\b', {None}),
]
TX = [({'ceramics': 'building-materials', 'education': 'schools'}.get(a, a), re.compile(b, re.I), c) for a, b, c in TX]; assert all(a in SLUGS for a, _, _ in TX), [a for a, _, _ in TX if a not in SLUGS]; assert set(FD.values()) <= SLUGS, set(FD.values()) - SLUGS
SKIP = re.compile(r'(blank check|special purpose acquisition|\bSPAC\b|exchange[- ]traded|closed[- ]end(ed)? (equity |fixed income |balanced |mutual )?(mutual )?fund|venture capital trust|investment trust launched)', re.I)
SKIPN = re.compile(r'(acquisition corp|\bETF\b|\bfund\b|\bfunds\b|warrants?\b|\bnotes?\b.*\b20\d\d|\bbonds?\b|depositary (shares|receipts)|\bpreferred\b|\bpref\b|\bunits?\b$|\brights?\b$|investment trust|\btrust plc|\bVCT\b|% )', re.I)
CORP = re.compile(r'\b(incorporated|inc|corporation|corp|company|co|limited|ltd|plc|s ?a ?e|s ?a|n ?v|a ?g|se|ab|asa|oyj|a s|s p a|spa|kgaa|bhd|berhad|sdn|pjsc|psc|q ?p ?s ?c|k ?s ?c ?p?|b ?s ?c|jsc|pjs|tbk|pt|holdings?|group|the|class [a-c]|ordinary shares|common stock)\b')
def nkey(n): k = re.sub(r'\s+', ' ', CORP.sub(' ', fold(n))).strip(); return k or fold(n)
def nice(n):
    n = re.sub(r'\s+', ' ', n).strip()
    n = re.sub(r'\s*[-,]?\s*\b(Common Stock|Ordinary Shares?|Class [A-C]( .*)?|American Depositary .*|ADR|ADS|Registered Shares?|Sponsored .*)$', '', n, flags=re.I).strip() or n
    if n.isupper() and len(n) > 5: n = ' '.join(w if len(w) <= 3 and not re.match('^(AND|FOR|THE|OF|CO|EL|AL|BY|IN|ON)$', w) else w.capitalize() if w not in ('AND', 'FOR', 'THE', 'OF', 'BY', 'IN', 'ON') else w.lower() for w in n.split())
    return n[:1].upper() + n[1:]
def brief(s):
    s = re.sub(r'\s+', ' ', s or '').strip()
    if len(s) <= 260: return s or None
    cut = s[:260]; m = max(cut.rfind('. '), -1); return cut[:m + 1] if m > 90 else cut.rsplit(' ', 1)[0] + '…'
CAP = {'Mega Cap': 6, 'Large Cap': 5, 'Mid Cap': 4, 'Small Cap': 3, 'Micro Cap': 2, 'Nano Cap': 1}
EXC = {}
comp = []; by_dom = defaultdict(list); by_name = {}
def new(**k):
    c = dict(name=None, name_ar=None, cc=None, city=None, region=None, subs={}, desc=None, desc_src=None, cap=None, exchange=None, ticker=None, isin=None, wikidata=None, sites=[], contacts=[], presence={}, worldwide=0, src=None, src_url=None, src_date=None, logo=None, remote=None, remote_region=None, size=None, aliases=set(), cik=None, founded=None, fin=[]); c.update(k); comp.append(c); return c
HQ = re.compile(r"(?:headquartered|headquarters|head office|based|located)(?: is| are)?(?: located)? in ([A-Z][\w'’ -]+?(?:, [A-Z][\w' -]+?){0,2})(?=[.;]| and | with |, (?:and|the|with|which|it)\b|$)")
rows = list(csv.DictReader(io.StringIO(bz2.open(one('financedatabase-equities.bz2'), 'rt', encoding='utf-8').read())))
stat = Counter(); HOMEX = {'CAI': 'EG', 'SAU': 'SA', 'DOH': 'QA', 'DFM': 'AE', 'ADX': 'AE', 'KUW': 'KW'}
rank = lambda x: (bool(x['website']), bool(x['summary']), bool(x['city']), bool(x['isin']), '.' not in x['symbol'], -len(x['symbol']))
def prefer(o, x, cc, isin):
    """The listing at home replaces a listing abroad."""
    if (o['isin'] or '')[:2] != cc and ((isin or '')[:2] == cc or HOMEX.get(x['exchange']) == cc) and o['src'] == 'finance_database': o['isin'] = isin or o['isin']; o['exchange'] = x['market'] or x['exchange'] or o['exchange']; o['ticker'] = x['symbol'] if not re.match(r'^[A-Z]{2}[A-Z0-9]{9}\d', x['symbol']) else None; stat['home listing preferred'] += 1
for x in sorted(rows, key=rank, reverse=True):
    stat['rows'] += 1
    if x['delisted'] == 'True': stat['delisted'] += 1; continue
    if SKIPN.search(x['name']) or SKIP.search(x['summary'][:600]) or not x['name'].strip(): stat['fund, shell or security'] += 1; continue
    cc = cname.get(fold(x['country'])); isin = x['isin'] if re.match(r'^[A-Z]{2}[A-Z0-9]{9}\d$', x['isin']) else None
    if not cc: stat['no country'] += 1; continue
    if not x['city'] and (isin or '')[:2] != cc and HOMEX.get(x['exchange']) != cc: stat['country not confirmed'] += 1; continue
    u = site(x['website']); k = (cc, nkey(nice(x['name'])))
    if k in by_name:
        o = by_name[k]; stat['same company, other listing'] += 1; o['cap'] = max(o['cap'] or 0, CAP.get(x['market_cap'], 0)) or None; 
        prefer(o, x, cc, isin)
        o['isin'] = o['isin'] or isin; continue
    if u:
        same = [o for o in by_dom[dom(u)] if o['cc'] == cc and (difflib.SequenceMatcher(None, nkey(o['name']), k[1]).ratio() > .6 or k[1].split()[0:1] == nkey(o['name']).split()[0:1])]
        if same: by_name[k] = same[0]; same[0]['aliases'].add(nice(x['name'])); prefer(same[0], x, cc, isin); stat['same company, other name'] += 1; continue
    city, reg = place(cc, x['city'], x['state'])
    how = 'source'
    if not city and x['summary']:   # the source's own description often names the head office
        g = HQ.search(x['summary'])
        if g:
            parts = [q.strip() for q in g.group(1).split(',')]
            if len(parts) > 1 and cname.get(fold(parts[-1])) == cc or len(parts) == 1 and not cname.get(fold(parts[0])):
                a, b = place(cc, parts[0], parts[1] if len(parts) > 2 else None)
                if a: city, reg, how = a, b, 'text'; x['city'] = parts[0]; stat['city from the description'] += 1
    subs = {}; main = FD.get(x['industry'])
    if main: subs[main] = 'source'
    text = x['name'] + '. ' + x['summary'][:420]
    for s, rx, on in TX:
        if (main in on and rx.search(text)) or (not main and None in on and rx.search(x['name'])): subs.setdefault(s, 'text')
    shown = nice(x['name'])
    if len(x['name'].strip()) in (28, 30) and x['exchange'] in ('CAI', 'AQS', 'TAL') or not x['summary'] and len(x['name'].strip()) in (28, 30):   # the source cuts long names here; its description may hold the whole one
        g = re.match(r'(?:the )?(' + re.escape(x['name'].strip()) + r"[^(;:,]{0,70}?)(?=\s*(?:\(|,|;|:|\b(?:is|was|are|has|operates|engages|provides|develops|manufactures|produces|through|together|offers|specializes|focuses)\b))", x['summary'].strip(), re.I)
        if g and len(g.group(1)) > len(x['name'].strip()): shown = nice(g.group(1).strip().rstrip('.')) if g.group(1).isupper() or not x['name'].isupper() else g.group(1).strip().rstrip('.'); stat['whole name from the description'] += shown != nice(x['name'])
        else: shown += '…'
    c = new(name=shown, place_method=how, cc=cc, city=city, region=reg, city_text=x['city'] or None, subs=subs, desc=brief(x['summary']), desc_src='finance_database' if x['summary'] else None, cap=CAP.get(x['market_cap']), exchange=x['market'] or x['exchange'] or None, ticker=x['symbol'] if not re.match(r'^[A-Z]{2}[A-Z0-9]{9}\d', x['symbol']) else None, isin=isin, src='finance_database', src_url='https://github.com/JerBouma/FinanceDatabase')
    if u: c['sites'].append(('official', u, 'finance_database')); by_dom[dom(u)].append(c)
    by_name[k] = c; stat['kept'] += 1
print('listed', dict(stat))

# ---------- 2. brands and operators (OpenStreetMap name-suggestion-index + Wikidata) ----------
P = '''shop/supermarket supermarkets;shop/convenience convenience;shop/kiosk convenience;shop/department_store department;shop/variety_store department;shop/general department;shop/mall department;shop/wholesale wholesale;shop/trade diy;shop/doityourself diy;shop/hardware diy;shop/paint diy;shop/tiles diy;shop/electrical diy;shop/tool_hire industrial-trade
shop/clothes fashion;shop/shoes fashion;shop/bag fashion;shop/fashion_accessories fashion;shop/baby_goods fashion;shop/furniture furniture-retail;shop/bed furniture-retail;shop/kitchen furniture-retail;shop/houseware furniture-retail;shop/interior_decoration furniture-retail;shop/household_linen furniture-retail;shop/carpet furniture-retail;shop/curtain furniture-retail
shop/electronics electronics-retail;shop/computer electronics-retail;shop/mobile_phone electronics-retail;shop/appliance electronics-retail;shop/hifi electronics-retail;shop/video_games games;shop/telecommunication telecom;office/telecommunication telecom;shop/books books;shop/stationery books;shop/newsagent books;shop/copyshop books;shop/jewelry jewellery;shop/watches jewellery;shop/cosmetics beauty-retail;shop/perfumery beauty-retail;shop/beauty beauty-retail;shop/chemist beauty-retail;shop/hairdresser beauty-retail;shop/hairdresser_supply beauty-retail;shop/massage beauty-retail
shop/car car-dealers;shop/car_repair car-dealers;shop/car_parts car-dealers;shop/tyres car-dealers;shop/motorcycle car-dealers;shop/truck car-dealers;shop/truck_repair car-dealers;amenity/car_wash car-dealers;amenity/vehicle_inspection car-dealers;shop/caravan car-dealers;shop/bicycle specialty-retail;shop/sports specialty-retail;shop/outdoor specialty-retail;shop/toys specialty-retail;shop/pet specialty-retail;shop/gift specialty-retail;shop/craft specialty-retail;shop/fabric specialty-retail;shop/florist specialty-retail;shop/garden_centre specialty-retail;shop/musical_instrument specialty-retail;shop/party specialty-retail;shop/photo specialty-retail;shop/second_hand specialty-retail;shop/country_store specialty-retail;shop/agrarian agriculture;shop/games specialty-retail
shop/butcher food;shop/deli food;shop/greengrocer food;shop/dairy dairy;shop/frozen_food food;shop/seafood food;shop/tea beverages;shop/coffee beverages;shop/beverages beverages;shop/confectionery bakeries;shop/chocolate bakeries;shop/pastry bakeries;shop/bakery bakeries;shop/health_food supplements;shop/nutrition_supplements supplements;shop/herbalist supplements
shop/optician opticians;shop/hearing_aids medical-supplies;shop/medical_supply medical-supplies;amenity/pharmacy pharmacies;healthcare/laboratory labs;healthcare/sample_collection labs;amenity/clinic clinics;amenity/doctors clinics;amenity/dentist clinics;healthcare/physiotherapist clinics;healthcare/dialysis clinics;amenity/veterinary clinics;amenity/hospital hospitals;healthcare/blood_donation medical-groups;office/healthcare medical-groups
amenity/bank banks;amenity/bureau_de_change exchange;shop/money_lender consumer-finance;shop/pawnbroker consumer-finance;amenity/money_transfer payments;amenity/payment_centre payments;amenity/payment_terminal payments;office/insurance insurance;office/financial financial-services;office/financial_advisor accounting;office/accountant accounting;office/tax_advisor accounting;office/estate_agent estate-agents;office/employment_agency recruitment;office/consulting consulting;office/lawyer legal;office/coworking commercial-services;office/it it;office/company commercial-services;office/courier delivery;office/logistics freight;office/moving_company freight;office/security security;office/travel_agent travel;office/architect architecture;office/engineer engineering;office/construction_company contracting;office/newspaper press;office/ngo ngo;office/charity ngo;office/water_utility water;office/energy_supplier electricity;office/educational_institution institutes;office/tutoring training;office/graphic_design advertising;office/advertising_agency advertising
shop/travel_agency travel;tourism/hotel hotels;tourism/hostel hotels;tourism/motel hotels;tourism/apartment hotels;tourism/chalet hotels;amenity/restaurant restaurants;amenity/fast_food fast-food;amenity/food_court restaurants;amenity/cafe cafes;amenity/ice_cream cafes;amenity/pub restaurants;amenity/cinema cinemas;amenity/fuel fuel-stations;shop/gas gas;amenity/charging_station ev-charging;amenity/car_rental car-rental;amenity/car_sharing car-rental;amenity/post_office post;amenity/post_depot post;amenity/parcel_locker delivery;shop/storage_rental storage;shop/dry_cleaning cleaning;shop/laundry cleaning;amenity/language_school languages;amenity/prep_school training;amenity/driving_school training;amenity/music_school training;amenity/college institutes;amenity/university universities;amenity/kindergarten childcare;amenity/childcare childcare;leisure/fitness_centre sports;leisure/sports_centre sports;leisure/bowling_alley sports;leisure/trampoline_park sports;leisure/amusement_arcade games;amenity/recycling waste;amenity/waste_disposal waste;amenity/waste_transfer_station waste;landuse/landfill waste;man_made/wastewater_plant water;man_made/water_works water;man_made/works heavy;telecom/data_center datacenters;telecom/exchange telecom;power/plant renewables;power/substation electricity;route/railway land-transport;landuse/quarry mining;landuse/industrial heavy;emergency/ambulance_station medical-groups;craft/electronics_repair tech-support;shop/funeral_directors consumer-services;shop/ticket consumer-services;shop/rental industrial-trade'''
NS = dict(p.split(' ') for p in re.split('[;\n]', P)); assert set(NS.values()) <= SLUGS, set(NS.values()) - SLUGS
OPS = {'amenity/hospital', 'amenity/clinic', 'amenity/university', 'office/water_utility', 'office/energy_supplier', 'telecom/data_center', 'telecom/exchange', 'power/plant', 'amenity/charging_station', 'man_made/works', 'route/railway', 'landuse/quarry', 'landuse/industrial', 'emergency/ambulance_station', 'man_made/water_works', 'man_made/wastewater_plant', 'healthcare/dialysis', 'shop/mobile_phone', 'power/substation', 'amenity/post_office', 'amenity/college'}
nsi = json.load(open(one('name-suggestion-index/dist/json/nsi.json'), encoding='utf-8'))['nsi']; WD = json.load(open(one('name-suggestion-index/dist/wikidata/wikidata.json'), encoding='utf-8')); nsi_date = WD['_meta']['generated'][:10]; WD = WD['wikidata']; DIS = {k for k, v in WD.items() if v.get('dissolutions')}
brand = {}; ns = Counter()
GOV = re.compile(r'\b(government agency|ministry|municipal(ity)?|city council|police|county in|political party|local authority|human settlement|council|commun(e|es|ity of)|intermunicipal|mancomunidad|comarca|syndicat|administrative (body|division)|public body|public institution of inter)\b', re.I)
for path, v in nsi.items():
    t, p = path.split('/', 1)
    if p not in NS or not (t == 'brands' or (t == 'operators' and p in OPS)): ns['other category'] += len(v['items']); continue
    for it in v['items']:
        q = it['tags'].get('brand:wikidata' if t == 'brands' else 'operator:wikidata')
        if not q or q not in WD: ns['no Wikidata item'] += 1; continue
        if q in DIS: ns['dissolved'] += 1; continue
        if GOV.search((WD[q].get('description') or '') + ' ' + (WD[q].get('label') or '')): ns['public body'] += 1; continue
        b = brand.setdefault(q, dict(names=Counter(), ar=Counter(), subs={}, inc=set(), ww=0)); b['names'][it['displayName']] += 1; b['subs'][NS[p]] = 'source'
        for kk in ('name:ar', 'brand:ar', 'operator:ar'):
            if it['tags'].get(kk): b['ar'][it['tags'][kk]] += 1
        if re.search('[\u0621-\u064a]', it['displayName']) and not re.search('[\u06a9\u06af\u067e\u0686\u06cc]', it['displayName']): b['ar'][it['displayName']] += 1
        for l in it['locationSet'].get('include', []):
            if not isinstance(l, str): continue
            if l == '001': b['ww'] = 1; continue
            m = re.match(r'^([a-z]{2})(-[a-z0-9]+)?(\.geojson)?$', l)
            if l == 'fx': m = re.match('(fr)', 'fr')
            if m and m.group(1).upper() in CC: b['inc'].add(m.group(1).upper())
            elif m and m.group(1) == 'uk': b['inc'].add('GB')
        b['exc'] = b.get('exc', set()) | {x.upper() for x in it['locationSet'].get('exclude', []) if isinstance(x, str) and len(x) == 2}
SOC = {'facebook': 'https://www.facebook.com/{}', 'instagram': 'https://www.instagram.com/{}/', 'twitter': 'https://x.com/{}', 'linkedin': 'https://www.linkedin.com/company/{}/', 'youtube': 'https://www.youtube.com/channel/{}'}
for q, b in brand.items():
    w = WD[q]; label = w.get('label') or b['names'].most_common(1)[0][0]; latin = [n for n, _ in b['names'].most_common() if re.search('[A-Za-z]', n)]
    name = label if re.search('[A-Za-z]', label) else (latin[0] if latin else label)
    sites = [s for s in map(site, w.get('officialWebsites') or []) if s]; ar = b['ar'].most_common(1)[0][0] if b['ar'] else None; c = None
    if sites:
        for o in by_dom.get(dom(sites[0]), []):
            if o['wikidata'] is None and (difflib.SequenceMatcher(None, nkey(o['name']), nkey(name)).ratio() > .62 or nkey(name) and nkey(name) in nkey(o['name'])): c = o; break
    if c: ns['merged with a listed company'] += 1; c['aliases'].add(name)
    else:
        c = new(name=name, src='nsi', src_url=f'https://www.wikidata.org/wiki/{q}', src_date=nsi_date); ns['kept'] += 1
        if sites: by_dom[dom(sites[0])].append(c)
    c['wikidata'] = q; c['name_ar'] = c['name_ar'] or ar; c['worldwide'] = max(c['worldwide'], b['ww'])
    for s, h in b['subs'].items(): c['subs'].setdefault(s, h)
    if not c['desc'] and w.get('description'): c['desc'] = w['description'][:1].upper() + w['description'][1:260]; c['desc_src'] = 'nsi'
    for s in sites[:1]:
        if all(dom(s) != dom(x[1]) for x in c['sites']): c['sites'].append(('official', s, 'nsi'))
    for cc in b['inc'] - b.get('exc', set()): c['presence'][cc] = 'nsi'
    for n in b['names']: c['aliases'].add(n)
    for k, v in (w.get('identities') or {}).items():
        if k in SOC and re.match(r'^[A-Za-z0-9_.\-]{2,100}$', str(v)) and (k != 'youtube' or v.startswith('UC')): c['contacts'].append((k, SOC[k].format(v), 'nsi', f'https://www.wikidata.org/wiki/{q}'))
    c['logo'] = (w.get('logos') or {}).get('wikidata')
print('brands', dict(ns))

# ---------- 3. universities ----------
us = Counter(); EGU = json.load(open(HERE + '/overrides.json', encoding='utf-8'))['eg_universities']
for x in json.load(open(one('university-domains-list/world_universities_and_domains.json'), encoding='utf-8')):
    cc = x['alpha_two_code']; u = site((x['web_pages'] or [''])[0])
    if cc not in CC: us['unknown country'] += 1; continue
    k = (cc, nkey(x['name'].replace('’', "'")))
    if k in by_name and 'universities' in by_name[k]['subs']: us['repeated'] += 1; continue
    city, reg = place(cc, None, x.get('state-province'))
    man = EGU.get(x['name']) if cc == 'EG' else None
    if man: reg = man[0]
    c = by_name[k] = new(name=re.sub(r'\s+', ' ', x['name']).strip(), cc=cc, region=reg, subs={'universities': 'source'}, src='universities', name_ar=man and man[1], place_method='manual' if man else 'source', src_url='https://github.com/Hipo/university-domains-list')
    if u: c['sites'].append(('official', u, 'universities'))
    us['kept'] += 1
print('universities', dict(us))

# ---------- 4. companies that hire remotely ----------
rs = Counter(); SIZE = {'tiny': '1-10', 'small': '11-50', 'medium': '51-200', 'large': '201-1000', 'enterprise': '1000+'}
for f in sorted(glob.glob(one('remote-jobs/src/companies') + '/*.md')):
    t = open(f, encoding='utf-8').read(); h, body = t.split('---', 2)[1:]; g = lambda k: (re.search(rf'^{k}: *"?(.*?)"?\s*$', h, re.M) or [None, None])[1]
    u, cu, name = site(g('website')), site(g('careers_url')), (g('title') or '').strip()
    if not name or not u: rs['no name or site'] += 1; continue
    m = re.search(r'## Company blurb\s+(.*?)(?=\n## |\Z)', body, re.S); d = re.sub(r'\[([^\]]+)\]\([^)]*\)', r'\1', m.group(1)).strip() if m else ''; d = re.sub(r'[*_#`>]|<[^>]+>', '', d)
    if cu is None and re.search(r'/(careers?|jobs?)\b', u): cu = u
    root = f"https://{urlsplit(u).hostname}" if re.search(r'/(careers?|jobs?)\b', u) and not re.search(r'(greenhouse|lever|ashbyhq|workable|breezy|bamboohr|recruitee)', u) else u
    c = next((o for o in by_dom.get(dom(u), []) if nkey(name).split()[:1] == nkey(o['name']).split()[:1]), None)
    if c: rs['merged'] += 1
    else: c = new(name=name, src='remote_jobs', src_url='https://github.com/remoteintech/remote-jobs', src_date=g('updatedAt') or g('addedAt')); c['sites'].append(('official', root, 'remote_jobs')); by_dom[dom(u)].append(c); rs['kept'] += 1
    c['subs'].setdefault('remote-work', 'source'); c['remote'] = g('remote_policy'); c['remote_region'] = g('region'); c['size'] = SIZE.get(g('company_size') or ''); c['remote_date'] = g('updatedAt') or g('addedAt')
    if cu: c['sites'].append(('careers', cu, 'remote_jobs'))
    if not c['desc'] and d: c['desc'] = brief(d); c['desc_src'] = 'remote_jobs'
print('remote', dict(rs))

# ---------- 5. figures from annual reports: the 500 largest US companies (SEC) and the S&P 500 ----------
fs = Counter(); tick = {}; words = lambda n: set(nkey(re.sub(r'/.*$', '', n)).split()) - {'and', 'of', 'com'}
for c in comp:
    if c['cc'] and c['ticker'] and '.' not in c['ticker']: tick.setdefault(c['ticker'], c)
plain = lambda n: n.replace('–', '-').replace('—', '-').replace('’', "'")
def find(ticker, name, cik):
    name = plain(name)
    for c in (by_cik.get(cik), tick.get(ticker), by_name.get(('US', nkey(nice(name))))):
        if c and (c['cik'] in (None, cik) or nkey(name) == nkey(plain(c['name']))) and (c['cik'] == cik or words(name) & words(c['name']) or any(words(name) & words(a) for a in c['aliases']) or difflib.SequenceMatcher(None, nkey(name), nkey(c['name'])).ratio() > .7): return c
by_cik = {}
SEC = 'https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&CIK={:010d}&type=10-K'
sp = {int(x['CIK']): x for x in csv.DictReader(open(one('s-and-p-500-companies/data/constituents.csv'), encoding='utf-8'))}
STATE = {}
def sec(ticker, name, cik, state, src):
    c = find(ticker, name, cik); fs['matched' if c else 'new'] += 1
    if not c:
        shown = nice(sp[cik]['Security'] if cik in sp else re.sub(r'\s*/.*$', '', name))
        c = new(name=shown, cc='US', region=reg_iso.get('US-' + state) if state else None, ticker=ticker, src=src, src_url=SEC.format(cik)); by_name.setdefault(('US', nkey(shown)), c)
    c['cik'] = c['cik'] or cik; by_cik[cik] = c; return c
def money(v): return None if v in ('', None) else float(v)
for x in csv.DictReader(open(one('largest-us-companies/data/largest-us-companies.csv'), encoding='utf-8')):
    cik = int(x['cik']); c = sec(x['ticker'], x['company'], cik, x['state'], 'sec_largest'); u = SEC.format(cik)
    for m, y, v in (('revenue', 2025, x['revenue_usd']), ('revenue', 2024, x['revenue_prior_year_usd']), ('net_income', 2025, x['net_income_usd'])):
        if money(v) is not None: c['fin'].append((m, y, money(v), 'USD', 'sec_largest', u))
for x in csv.DictReader(open(one('s-and-p-500-companies-financials/data/constituents-financials.csv'), encoding='utf-8')):
    cik = int(x['CIK']); c = by_cik.get(cik) or sec(x['Symbol'], x['Name'], cik, None, 'sp500'); u = SEC.format(cik)
    if not x['Fiscal Year End']: continue
    y = (__import__('datetime').date.fromisoformat(x['Fiscal Year End']) - __import__('datetime').timedelta(days=183)).year   # the calendar year that holds the middle of the fiscal year, as the SEC counts it
    for m, k in (('revenue', 'Revenue'), ('net_income', 'Net Income'), ('assets', 'Total Assets'), ('equity', 'Stockholders Equity'), ('operating_income', 'Operating Income')):
        if money(x[k]) is not None and not any(f[0] == m and f[1] == y for f in c['fin']): c['fin'].append((m, y, money(x[k]), 'USD', 'sp500', u))
for cik, x in sp.items():
    c = by_cik.get(cik)
    if not c: continue
    if re.fullmatch(r'1[5-9]\d\d|20[0-2]\d', x['Founded'].strip()): c['founded'] = int(x['Founded'])
    if not c['city'] and c['cc'] == 'US':
        p_ = [q.strip() for q in x['Headquarters Location'].split(',')]; a, b = place('US', p_[0], p_[1] if len(p_) > 1 else None)
        if a: c['city'], c['region'], c['place_method'] = a, b, 'sp500'
print('figures', dict(fs), 'companies with revenue', sum(1 for c in comp if any(f[0] == 'revenue' for f in c['fin'])), 'founded', sum(1 for c in comp if c['founded']))

KEYS = ['name', 'name_ar', 'cc', 'region', 'city', 'subs', 'desc', 'cap', 'sites', 'contacts']
used = set()
for c in comp:
    # the number stays the same when the data is rebuilt, because saved lists refer to it
    key = f"{c['src']}|{c['wikidata'] if c['src'] == 'nsi' else (c['cc'] or '') + '|' + nkey(c['name'].rstrip('…'))}"; i = int(hashlib.sha1(key.encode()).hexdigest()[:12], 16) % 899_999_999 + 1
    while i in used: i += 1
    used.add(i); c['id'] = i
    c['aliases'] = sorted(a for a in c['aliases'] if a and a not in (c['name'], c['name_ar']))[:6]
    if c['cc'] and c['presence']: c['presence'].pop(c['cc'], None)
    # the ten facts that make a card useful: how many of them are present
    have = [c['name'], c['name_ar'], c['cc'] or c['presence'], c['region'], c['city'], c['subs'], c['desc'], any(s[0] == 'official' for s in c['sites']), any(s[0] == 'careers' for s in c['sites']), c['contacts']]; c['complete'] = 10 * sum(1 for v in have if v)
json.dump(comp, open(OUT + '/companies.json', 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
here = Counter(c['cc'] for c in comp); pr = Counter(x for c in comp for x in c['presence']); print('total', len(comp), 'with site', sum(1 for c in comp if c['sites']), 'with sector', sum(1 for c in comp if c['subs']), 'city', sum(1 for c in comp if c['city']), 'region', sum(1 for c in comp if c['region']))
print({k: (here[k], pr[k]) for k in 'EG SA AE QA KW BH OM DE GB FR NL CY CH IE US CA AU'.split()}); print(Counter(s for c in comp for s in c['subs']).most_common(200)); print('never used', sorted(SLUGS - {s for c in comp for s in c['subs']}))
