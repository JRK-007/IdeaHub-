# Builds the SQL files that load India districts, towns and colleges.
import json, csv, re, sys, collections, difflib, os
geo, out = sys.argv[1], sys.argv[2]
dist = json.load(open(f'{geo}/KTBsomen_Indian-state-district-json/india-states-districts-latest.json'))
colleges = json.load(open(f'{geo}/npmc/package/colleges.json'))
LGD = f'{geo}/planemad_india-local-government-directory'
key = lambda s: re.sub(r'[^a-z]', '', s.lower().replace('&', 'and'))
# State names used by the sources -> names already in the database.
SA = {'andamanandnicobarislands':'Andaman and Nicobar','chhatisgarh':'Chhattisgarh','uttrakhand':'Uttarakhand',
      'dadraandnagarhaveli':'Dadra and Nagar Haveli and Daman and Diu','damananddiu':'Dadra and Nagar Haveli and Daman and Diu',
      'thedadraandnagarhavelianddamananddiu':'Dadra and Nagar Haveli and Daman and Diu','pondicherry':'Puducherry','orissa':'Odisha'}
DB = """Andaman and Nicobar|Andhra Pradesh|Arunachal Pradesh|Assam|Bihar|Chandigarh|Chhattisgarh|Dadra and Nagar Haveli and Daman and Diu|Delhi|Goa|Gujarat|Haryana|Himachal Pradesh|Jammu and Kashmir|Jharkhand|Karnataka|Kerala|Ladakh|Lakshadweep|Madhya Pradesh|Maharashtra|Manipur|Meghalaya|Mizoram|Nagaland|Odisha|Puducherry|Punjab|Rajasthan|Sikkim|Tamil Nadu|Telangana|Tripura|Uttar Pradesh|Uttarakhand|West Bengal""".split('|')
byk = {key(n): n for n in DB}
def state(n):
    k = key(n); return SA.get(k) or byk.get(k)
# Common English spellings for names the source writes differently.
SPELL = {'Ntr':'NTR','MAUGANJ':'Mauganj','Anugola':'Angul','Baragada':'Bargarh','Debagada':'Deogarh','Kandhamala':'Kandhamal',
         'Kataka':'Cuttack','Kendrapada':'Kendrapara','Nayagada':'Nayagarh','Sundaragada':'Sundargarh','Jagatsinghapur':'Jagatsinghpur'}
# (state, name used by a source) -> district name above.
SD = {('Andhra Pradesh','Y.S.R.'):'Y.S.R. Kadapa', ('Maharashtra','Bid'):'Beed', ('Maharashtra','Raigarh'):'Raigad',
      ('Punjab','Sahibzada Ajit Singh Nagar'):'S.A.S Nagar', ('Punjab','Firozpur'):'Ferozepur', ('Punjab','Muktsar'):'Sri Muktsar Sahib',
      ('West Bengal','North Twenty Four Parganas'):'North 24 Parganas', ('West Bengal','South Twenty Four Parganas'):'South 24 Parganas',
      ('West Bengal','24 PARAGANAS NORTH'):'North 24 Parganas', ('West Bengal','24 PARAGANAS SOUTH'):'South 24 Parganas',
      ('West Bengal','Barddhaman'):'Purba Bardhaman', ('West Bengal','Hugli'):'Hooghly', ('West Bengal','Haora'):'Howrah',
      ('West Bengal','Darjiling'):'Darjeeling', ('West Bengal','Koch Bihar'):'Cooch Behar',
      ('West Bengal','DINAJPUR DAKSHIN'):'Dakshin Dinajpur', ('West Bengal','DINAJPUR UTTAR'):'Uttar Dinajpur',
      ('West Bengal','MEDINIPUR EAST'):'Purba Medinipur', ('West Bengal','MEDINIPUR WEST'):'Paschim Medinipur',
      ('Bihar','Kaimur (Bhabua)'):'Kaimur (Bhabua)', ('Puducherry','Mahe'):'Mahe', ('Puducherry','Yanam'):'Yanam',
      ('Odisha','Anugul'):'Angul', ('Odisha','Sonepur'):'Subarnapur', ('Odisha','Debagarh'):'Deogarh', ('Odisha','Baudh'):'Boudh',
      ('Rajasthan','Dhaulpur'):'Dholpur', ('Uttar Pradesh','Jyotiba Phule Nagar'):'Amroha',
      ('Uttar Pradesh','Sant Ravidas Nagar (Bhadohi)'):'Bhadohi', ('Uttar Pradesh','Kanshiram Nagar'):'Kasganj',
      ('Uttarakhand','Garhwal'):'Pauri Garhwal', ('Gujarat','DOHAD'):'Dahod', ('Gujarat','The Dangs'):'Dangs',
      ('Jharkhand','Purbi Singhbhum'):'East Singhbum', ('Jharkhand','Pashchimi Singhbhum'):'West Singhbhum', ('Jharkhand','Kodarma'):'Koderma',
      ('Assam','Kamrup Metropolitan'):'Kamrup Metro', ('Assam','Karimganj'):'Sribhumi',
      ('Madhya Pradesh','Khargone'):'Khargone (West Nimar)', ('Madhya Pradesh','Khandwa'):'Khandwa (East Nimar)',
      ('Madhya Pradesh','East Nimar'):'Khandwa (East Nimar)', ('Madhya Pradesh','Narsinghpur'):'Narsimhapur',
      ('Chhattisgarh','Koriya'):'Korea', ('Chhattisgarh','Balrampur'):'Balrampur-Ramanujganj', ('Chhattisgarh','Baloda Bazar'):'Balodabazar-Bhatapara',
      ('Chhattisgarh','Dantewada'):'Dakshin Bastar Dantewada', ('Chhattisgarh','Kanker'):'Uttar Bastar Kanker', ('Chhattisgarh','Kabirdham'):'Kabeerdham',
      ('Jammu and Kashmir','Punch'):'Poonch', ('Jammu and Kashmir','Shupiyan'):'Shopian',
      ('Ladakh','Leh(Ladakh)'):'Leh Ladakh', ('Ladakh','Kargil'):'Kargil', ('Jammu and Kashmir','Leh(Ladakh)'):'Leh Ladakh',
      ('Lakshadweep','Lakshadweep'):'Lakshadweep District', ('Mizoram','Saiha'):'Siaha', ('Puducherry','PONDICHERRY'):'Puducherry',
      ('Sikkim','East District'):'Gangtok', ('Sikkim','South District'):'Namchi', ('Sikkim','West District'):'Gyalshing', ('Sikkim','North District'):'Mangan'}
SD = {(s, d.lower()): v for (s, d), v in SD.items()}
districts = {}
for x in dist:
    s = state(x['state']); assert s, x['state']
    districts[s] = sorted({SPELL.get(d.strip(), d.strip()) for d in x['districts']})
assert set(districts) == set(DB)
districts['Puducherry'] = sorted({*districts['Puducherry'], 'Mahe', 'Yanam'})  # missing from the source
# Older or alternative spellings of district names.
DA = {'kanchipuram':'kancheepuram','kanyakumari':'kanniyakumari','pudukottai':'pudukkottai','thoothukudi':'thoothukkudi',
      'tuticorin':'thoothukkudi','nilgiris':'thenilgiris','tiruvallur':'thiruvallur','tiruvarur':'thiruvarur','villupuram':'viluppuram',
      'tirupattur':'tirupathur','sivagangai':'sivaganga','bangalore':'bengaluruurban','bangaloreurban':'bengaluruurban',
      'bangalorerural':'bengalururural','gulbarga':'kalaburagi','belgaum':'belagavi','mysore':'mysuru','shimoga':'shivamogga',
      'tumkur':'tumakuru','bellary':'ballari','bijapur':'vijayapura','chikmagalur':'chikkamagaluru','gurgaon':'gurugram',
      'allahabad':'prayagraj','faizabad':'ayodhya','ahmadnagar':'ahilyanagar','ahmednagar':'ahilyanagar','aurangabad':'chhatrapatisambhajinagar',
      'osmanabad':'dharashiv','hoshangabad':'narmadapuram','cuddapah':'yskadapa','kadapa':'yskadapa','anantapur':'ananthapuramu',
      'nellore':'sripottisriramulunellore','spsrnellore':'sripottisriramulunellore','ysr':'yskadapa','ramanagara':'bengalurusouth','paraganasnorth':'northtwentyfourparganas','warangalurban':'hanumakonda','mewat':'nuh'}
def district(s, raw):
    ds = {key(d): d for d in districts[s]}
    alias = SD.get((s, (raw or '').strip().lower()))
    if alias in districts[s]: return alias
    k = key(re.sub(r'\(.*?\)', '', raw or ''))
    if not k: return None
    for c in (k, DA.get(k)):
        if c and c in ds: return ds[c]
    m = difflib.get_close_matches(k, list(ds), 1, 0.86)
    return ds[m[0]] if m else None
nice = lambda t: ' '.join(w if (w.isupper() and len(w) <= 3 and not t.isupper()) else w[:1].upper() + w[1:].lower() if (w.isupper() or w.islower()) else w for w in t.split())
towns = collections.defaultdict(dict)
miss = collections.Counter()
for path, sc, dc, nc in [(f'{LGD}/municipal-directory.csv','State Name','District Name','Localbody Name'),
                         (f'{LGD}/administrative/3-subdistrict.csv','State Name','District Name','Sub-district Name')]:
    for r in csv.DictReader(open(path, encoding='utf-8-sig', errors='replace')):
        r = {k.strip(): (v or '').strip() for k, v in r.items() if k}
        s = state(r.get(sc, ''))
        if not s: continue
        d = district(s, r.get(dc, ''))
        if not d: miss[(s, r.get(dc))] += 1; continue
        n = nice(r.get(nc, ''))
        if len(n) > 1: towns[(s, d)].setdefault(key(n) or n, n)
nofall = [(s, d) for s in DB for d in districts[s] if not towns.get((s, d))]
for s, d in nofall: towns[(s, d)] = {'x': f'{d} (district area)'}
q = lambda v: 'NULL' if v is None else "'" + v.replace("'", "''") + "'"
def values(rows): return ',\n'.join('(' + ','.join(q(v) for v in r) + ')' for r in rows)
IN = "(SELECT id FROM public.countries WHERE iso2 = 'IN')"
sql = ['-- India districts and towns. Safe to run again.', 'BEGIN;',
 'CREATE TEMP TABLE _d(state text, district text) ON COMMIT DROP;',
 'INSERT INTO _d VALUES\n' + values([(s, d) for s in DB for d in districts[s]]) + ';',
 f'''INSERT INTO public.districts (state_id, name)
SELECT s.id, _d.district FROM _d JOIN public.states s ON s.name = _d.state AND s.country_id = {IN}
ON CONFLICT (state_id, name) DO NOTHING;''',
 f'''-- Remove the placeholder districts that were only a copy of the state name.
DELETE FROM public.districts x USING public.states s
WHERE x.state_id = s.id AND x.name = s.name AND s.country_id = {IN}
  AND NOT EXISTS (SELECT 1 FROM _d WHERE _d.state = s.name AND _d.district = x.name);''',
 'CREATE TEMP TABLE _c(state text, district text, city text) ON COMMIT DROP;']
rows = [(s, d, c) for s in DB for d in districts[s] for c in sorted(towns[(s, d)].values())]
for i in range(0, len(rows), 1000): sql.append('INSERT INTO _c VALUES\n' + values(rows[i:i+1000]) + ';')
sql += [f'''INSERT INTO public.cities (district_id, name)
SELECT x.id, _c.city FROM _c
JOIN public.states s ON s.name = _c.state AND s.country_id = {IN}
JOIN public.districts x ON x.state_id = s.id AND x.name = _c.district
ON CONFLICT (district_id, name) DO NOTHING;''', 'COMMIT;',
 'SELECT (SELECT count(*) FROM public.districts) AS districts, (SELECT count(*) FROM public.cities) AS towns;']
open(f'{out}/01_districts_towns.sql', 'w').write('\n'.join(sql) + '\n')
# Colleges and universities
def typ(n):
    for k, p in [('polytechnic', r'polytechnic|industrial training'), ('medical', r'medical|dental|nursing|pharmacy|ayurved|homoeo|physiotherap|paramedical|health science'),
                 ('law', r'\blaw\b'), ('engineering', r'engineering|technology|technical'), ('mba', r'management|business school'),
                 ('arts', r'arts|science|commerce|degree college')]:
        if re.search(p, n, re.I): return k
    return None
strip = lambda n: re.sub(r'\s*\(Id:[^)]*\)\s*', ' ', n).strip(' ,')
inst = {}; unis = {}
for c in colleges:
    s = state(c['state']); n = ' '.join(strip(c['college']).split()).lstrip("`'\" ")
    if not s or not n: continue
    d = district(s, c['district']) or c['district'].strip()
    inst.setdefault((n.lower(), s, d.lower()), (n, s, d, typ(n)))
    u = ' '.join(strip(c['university']).split())
    if u and u.lower() not in ('', 'none'): unis.setdefault(u, collections.Counter())[s] += 1
for u, states in unis.items():
    s = states.most_common(1)[0][0]
    place = u.split(',')[-1].strip() if ',' in u else ''
    inst.setdefault((u.lower(), s, place.lower()), (u, s, place, 'university'))
rows = sorted(inst.values(), key=lambda r: (r[1], r[0]))
size = 3500
for part, i in enumerate(range(0, len(rows), size), start=2):
    chunk = rows[i:i+size]
    body = ['-- India colleges and universities. Safe to run again.', 'BEGIN;',
      'CREATE TEMP TABLE _i(name text, state text, district text, type_key text) ON COMMIT DROP;',
      'INSERT INTO _i VALUES\n' + values(chunk) + ';',
      f"""-- Give a state to older entries that had none (only when the name is unambiguous).
UPDATE public.institutions e
SET state_id = s.id, country_id = s.country_id
FROM _i JOIN public.states s ON s.name = _i.state AND s.country_id = {IN}
WHERE e.state_id IS NULL AND lower(e.name) = lower(_i.name)
  AND (SELECT count(DISTINCT x.state) FROM _i x WHERE lower(x.name) = lower(_i.name)) = 1;""",
      f'''INSERT INTO public.institutions (name, aliases, country_id, state_id, type_id, source, verified, status)
SELECT _i.name, CASE WHEN _i.district = '' THEN '{{}}'::text[] ELSE ARRAY[_i.district] END,
       s.country_id, s.id, t.id, 'aishe-list', false, 'active'
FROM _i
JOIN public.states s ON s.name = _i.state AND s.country_id = {IN}
LEFT JOIN public.institution_types t ON t.key = _i.type_key
WHERE NOT EXISTS (
  SELECT 1 FROM public.institutions e
  WHERE lower(e.name) = lower(_i.name)
    AND (e.state_id IS NULL OR (e.state_id = s.id
         AND (e.source IS DISTINCT FROM 'aishe-list' OR _i.district = ''
              OR e.aliases @> ARRAY[_i.district]))));''',
      'COMMIT;', 'SELECT count(*) AS institutions FROM public.institutions;']
    open(f'{out}/{part:02d}_colleges.sql', 'w').write('\n'.join(body) + '\n')
print('districts', sum(map(len, districts.values())), 'TN', len(districts['Tamil Nadu']), 'towns', len(towns and [1 for v in towns.values() for _ in v]), 'inst', len(rows))
print('districts without town data', len(nofall), [d for s, d in nofall if s == 'Tamil Nadu'])
print('unmatched source districts', len(miss), miss.most_common(15))
print('Coimbatore towns', sorted(towns[('Tamil Nadu','Coimbatore')].values()))
