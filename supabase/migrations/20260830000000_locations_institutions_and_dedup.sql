-- International & Indian states, districts, cities + country/city-matched schools & universities
-- + upgraded search_institutions RPC scoped cleanly by country, state, city, and type.

-- Ensure base countries exist -------------------------------------------------
INSERT INTO public.countries (name, iso2, phone_code) VALUES
  ('India','IN','+91'),
  ('United States','US','+1'),
  ('United Kingdom','GB','+44'),
  ('Canada','CA','+1'),
  ('Australia','AU','+61'),
  ('Singapore','SG','+65'),
  ('United Arab Emirates','AE','+971'),
  ('Germany','DE','+49')
ON CONFLICT (name) DO NOTHING;

-- Seed states/regions for non-India countries ---------------------------------
INSERT INTO public.states (country_id, name, code)
SELECT c.id, v.name, v.code
FROM public.countries c
JOIN (VALUES
  ('GB','England','ENG'),('GB','Scotland','SCT'),('GB','Wales','WLS'),('GB','Northern Ireland','NIR'),
  ('US','California','CA'),('US','Massachusetts','MA'),('US','New York','NY'),('US','Texas','TX'),
  ('US','Washington','WA'),('US','Illinois','IL'),('US','Pennsylvania','PA'),('US','New Hampshire','NH'),('US','Virginia','VA'),
  ('CA','Ontario','ON'),('CA','British Columbia','BC'),('CA','Quebec','QC'),('CA','Alberta','AB'),
  ('AU','New South Wales','NSW'),('AU','Victoria','VIC'),('AU','Queensland','QLD'),('AU','Australian Capital Territory','ACT'),
  ('SG','Central Region','SG-C'),('SG','West Region','SG-W'),
  ('AE','Dubai','DU'),('AE','Abu Dhabi','AZ'),('AE','Sharjah','SH'),
  ('DE','Bavaria','BY'),('DE','Berlin','BE'),('DE','Baden-Württemberg','BW')
) AS v(iso2, name, code) ON c.iso2 = v.iso2
ON CONFLICT (country_id, name) DO NOTHING;

-- Seed real districts/counties per country & state ----------------------------
INSERT INTO public.districts (state_id, name)
SELECT s.id, v.district_name
FROM public.states s
JOIN public.countries c ON c.id = s.country_id
JOIN (VALUES
  ('GB','England','Greater London'),('GB','England','Oxfordshire'),('GB','England','Cambridgeshire'),
  ('GB','England','Greater Manchester'),('GB','England','West Midlands'),('GB','England','West Yorkshire'),
  ('GB','England','Bristol'),('GB','England','Merseyside'),('GB','England','Kent'),('GB','England','Berkshire'),
  ('GB','Scotland','City of Edinburgh'),('GB','Scotland','Glasgow City'),('GB','Scotland','Fife'),
  ('GB','Wales','Cardiff'),('GB','Wales','Swansea'),
  ('GB','Northern Ireland','Belfast'),

  ('US','California','Santa Clara County'),('US','California','San Francisco County'),('US','California','Alameda County'),
  ('US','California','Los Angeles County'),('US','California','San Diego County'),
  ('US','Massachusetts','Middlesex County'),('US','Massachusetts','Suffolk County'),
  ('US','New York','New York County'),('US','New York','Tompkins County'),
  ('US','Texas','Travis County'),('US','Texas','Harris County'),('US','Texas','Dallas County'),
  ('US','Washington','King County'),('US','Illinois','Cook County'),
  ('US','Pennsylvania','Allegheny County'),('US','Pennsylvania','Philadelphia County'),
  ('US','New Hampshire','Rockingham County'),('US','Virginia','Fairfax County'),

  ('CA','Ontario','Toronto'),('CA','Ontario','Waterloo Region'),('CA','Ontario','Ottawa'),
  ('CA','British Columbia','Metro Vancouver'),('CA','Quebec','Montreal'),('CA','Alberta','Calgary'),

  ('AU','New South Wales','Greater Sydney'),('AU','Victoria','Greater Melbourne'),
  ('AU','Queensland','Greater Brisbane'),('AU','Australian Capital Territory','Canberra'),

  ('SG','Central Region','Central Singapore'),('SG','West Region','Jurong West'),
  ('AE','Dubai','Dubai'),('AE','Abu Dhabi','Abu Dhabi'),('AE','Sharjah','Sharjah'),
  ('DE','Bavaria','Upper Bavaria'),('DE','Berlin','Berlin'),('DE','Baden-Württemberg','Karlsruhe'),

  ('IN','Maharashtra','Mumbai'),('IN','Maharashtra','Pune'),('IN','Maharashtra','Nagpur'),
  ('IN','Karnataka','Bengaluru Urban'),('IN','Karnataka','Dakshina Kannada'),('IN','Karnataka','Udupi'),
  ('IN','Tamil Nadu','Chennai'),('IN','Tamil Nadu','Coimbatore'),('IN','Tamil Nadu','Vellore'),('IN','Tamil Nadu','Tiruchirappalli'),
  ('IN','Telangana','Hyderabad'),('IN','Telangana','Warangal'),
  ('IN','Delhi','New Delhi'),
  ('IN','West Bengal','Kolkata'),('IN','West Bengal','Paschim Medinipur'),
  ('IN','Uttar Pradesh','Kanpur Nagar'),('IN','Uttar Pradesh','Varanasi'),('IN','Uttar Pradesh','Gautam Buddha Nagar'),
  ('IN','Gujarat','Ahmedabad'),('IN','Gujarat','Gandhinagar'),
  ('IN','Rajasthan','Jhunjhunu'),('IN','Rajasthan','Jaipur'),
  ('IN','Kerala','Ernakulam'),('IN','Kerala','Thiruvananthapuram'),('IN','Kerala','Kozhikode'),
  ('IN','Uttarakhand','Haridwar'),('IN','Assam','Kamrup Metropolitan'),('IN','Odisha','Sundargarh')
) AS v(iso2, state_name, district_name)
  ON c.iso2 = v.iso2 AND s.name = v.state_name
ON CONFLICT (state_id, name) DO NOTHING;

-- Seed real cities per district -----------------------------------------------
INSERT INTO public.cities (district_id, name)
SELECT d.id, v.city_name
FROM public.districts d
JOIN public.states s ON s.id = d.state_id
JOIN public.countries c ON c.id = s.country_id
JOIN (VALUES
  ('GB','Greater London','London'),('GB','Greater London','Westminster'),('GB','Greater London','Harrow'),
  ('GB','Oxfordshire','Oxford'),('GB','Cambridgeshire','Cambridge'),('GB','Greater Manchester','Manchester'),
  ('GB','West Midlands','Birmingham'),('GB','West Yorkshire','Leeds'),('GB','Bristol','Bristol'),
  ('GB','Merseyside','Liverpool'),('GB','Kent','Sevenoaks'),('GB','Berkshire','Windsor'),('GB','Berkshire','Reading'),
  ('GB','City of Edinburgh','Edinburgh'),('GB','Glasgow City','Glasgow'),('GB','Fife','St Andrews'),
  ('GB','Cardiff','Cardiff'),('GB','Belfast','Belfast'),

  ('US','Santa Clara County','Stanford'),('US','Santa Clara County','Palo Alto'),('US','Santa Clara County','San Jose'),
  ('US','San Francisco County','San Francisco'),('US','Alameda County','Berkeley'),('US','Los Angeles County','Los Angeles'),
  ('US','Los Angeles County','Pasadena'),('US','Middlesex County','Cambridge'),('US','Suffolk County','Boston'),
  ('US','New York County','New York City'),('US','Tompkins County','Ithaca'),('US','Travis County','Austin'),
  ('US','King County','Seattle'),('US','Cook County','Chicago'),('US','Allegheny County','Pittsburgh'),
  ('US','Rockingham County','Exeter'),('US','Fairfax County','Alexandria'),

  ('CA','Toronto','Toronto'),('CA','Waterloo Region','Waterloo'),('CA','Metro Vancouver','Vancouver'),('CA','Montreal','Montreal'),
  ('AU','Greater Sydney','Sydney'),('AU','Greater Melbourne','Melbourne'),('AU','Greater Brisbane','Brisbane'),('AU','Canberra','Canberra'),
  ('SG','Central Singapore','Singapore'),('SG','Central Singapore','Bishan'),('SG','Central Singapore','Bukit Timah'),('SG','Jurong West','Jurong'),
  ('AE','Dubai','Dubai'),('AE','Abu Dhabi','Abu Dhabi'),('AE','Sharjah','Sharjah'),
  ('DE','Upper Bavaria','Munich'),('DE','Berlin','Berlin'),('DE','Karlsruhe','Heidelberg'),

  ('IN','Mumbai','Mumbai'),('IN','Pune','Pune'),('IN','Bengaluru Urban','Bengaluru'),('IN','Dakshina Kannada','Surathkal'),
  ('IN','Udupi','Manipal'),('IN','Chennai','Chennai'),('IN','Coimbatore','Coimbatore'),('IN','Vellore','Vellore'),
  ('IN','Tiruchirappalli','Tiruchirappalli'),('IN','Hyderabad','Hyderabad'),('IN','Warangal','Warangal'),
  ('IN','New Delhi','New Delhi'),('IN','Kolkata','Kolkata'),('IN','Paschim Medinipur','Kharagpur'),
  ('IN','Kanpur Nagar','Kanpur'),('IN','Varanasi','Varanasi'),('IN','Ahmedabad','Ahmedabad'),
  ('IN','Jhunjhunu','Pilani'),('IN','Kozhikode','Calicut'),('IN','Haridwar','Roorkee'),
  ('IN','Kamrup Metropolitan','Guwahati'),('IN','Sundargarh','Rourkela')
) AS v(iso2, district_name, city_name)
  ON c.iso2 = v.iso2 AND d.name = v.district_name
ON CONFLICT (district_id, name) DO NOTHING;

-- Backfill country/state/city on previously NULL international universities ----
WITH loc AS (
  SELECT
    ci.id AS city_id,
    ci.name AS city_name,
    s.id AS state_id,
    s.name AS state_name,
    co.id AS country_id,
    co.iso2 AS iso2
  FROM public.cities ci
  JOIN public.districts d ON d.id = ci.district_id
  JOIN public.states s ON s.id = d.state_id
  JOIN public.countries co ON co.id = s.country_id
)
UPDATE public.institutions i
SET country_id = l.country_id, state_id = l.state_id, city_id = l.city_id
FROM loc l
WHERE (
  (i.name = 'University of Oxford' AND l.iso2 = 'GB' AND l.city_name = 'Oxford') OR
  (i.name = 'University of Cambridge' AND l.iso2 = 'GB' AND l.city_name = 'Cambridge') OR
  (i.name = 'Massachusetts Institute of Technology' AND l.iso2 = 'US' AND l.city_name = 'Cambridge') OR
  (i.name = 'Harvard University' AND l.iso2 = 'US' AND l.city_name = 'Cambridge') OR
  (i.name = 'Stanford University' AND l.iso2 = 'US' AND l.city_name = 'Stanford') OR
  (i.name = 'University of California Berkeley' AND l.iso2 = 'US' AND l.city_name = 'Berkeley') OR
  (i.name = 'Carnegie Mellon University' AND l.iso2 = 'US' AND l.city_name = 'Pittsburgh') OR
  (i.name = 'National University of Singapore' AND l.iso2 = 'SG' AND l.city_name = 'Singapore') OR
  (i.name = 'Nanyang Technological University' AND l.iso2 = 'SG' AND l.city_name = 'Jurong') OR
  (i.name = 'University of Toronto' AND l.iso2 = 'CA' AND l.city_name = 'Toronto') OR
  (i.name = 'Indian Institute of Technology Bombay' AND l.iso2 = 'IN' AND l.city_name = 'Mumbai') OR
  (i.name = 'Indian Institute of Technology Delhi' AND l.iso2 = 'IN' AND l.city_name = 'New Delhi') OR
  (i.name = 'Indian Institute of Technology Madras' AND l.iso2 = 'IN' AND l.city_name = 'Chennai') OR
  (i.name = 'Indian Institute of Science' AND l.iso2 = 'IN' AND l.city_name = 'Bengaluru')
);

-- Idempotently seed country & city-matched Schools + Colleges/Universities -----
WITH loc AS (
  SELECT
    ci.id AS city_id,
    ci.name AS city_name,
    s.id AS state_id,
    s.name AS state_name,
    co.id AS country_id,
    co.iso2 AS iso2
  FROM public.cities ci
  JOIN public.districts d ON d.id = ci.district_id
  JOIN public.states s ON s.id = d.state_id
  JOIN public.countries co ON co.id = s.country_id
),
seed_rows(type_key, name, short_name, aliases, iso2, city_name, popularity) AS (
  VALUES
  -- UK Universities & Schools
  ('engineering','Imperial College London','Imperial',ARRAY['ICL'], 'GB','London',96),
  ('university','University College London','UCL',ARRAY['UCL London'], 'GB','London',95),
  ('university','London School of Economics and Political Science','LSE',ARRAY['LSE London'], 'GB','London',94),
  ('university','King''s College London','KCL',ARRAY['Kings London'], 'GB','London',92),
  ('university','University of Manchester','Manchester',ARRAY['UoM'], 'GB','Manchester',92),
  ('university','University of Birmingham','Birmingham',ARRAY['UoB'], 'GB','Birmingham',88),
  ('university','University of Leeds','Leeds',ARRAY['UoL'], 'GB','Leeds',86),
  ('university','University of Bristol','Bristol',ARRAY['UoB Bristol'], 'GB','Bristol',88),
  ('university','University of Edinburgh','Edinburgh',ARRAY['UoE'], 'GB','Edinburgh',94),
  ('university','University of Glasgow','Glasgow',ARRAY['UofG'], 'GB','Glasgow',88),
  ('university','Cardiff University','Cardiff',ARRAY['Cardiff Uni'], 'GB','Cardiff',85),
  ('university','Queen''s University Belfast','QUB',ARRAY['Queens Belfast'], 'GB','Belfast',84),
  ('school','Westminster School','Westminster',ARRAY['Westminster London'], 'GB','London',90),
  ('school','St Paul''s School','St Paul''s',ARRAY['St Pauls London'], 'GB','London',90),
  ('school','Harrow School','Harrow',ARRAY['Harrow London'], 'GB','Harrow',88),
  ('school','Eton College','Eton',ARRAY['Eton Windsor'], 'GB','Windsor',92),
  ('school','Sevenoaks School','Sevenoaks',ARRAY['Sevenoaks IB'], 'GB','Sevenoaks',86),
  ('school','The Manchester Grammar School','MGS',ARRAY['Manchester Grammar'], 'GB','Manchester',85),
  ('school','Magdalen College School','MCS Oxford',ARRAY['Magdalen Oxford'], 'GB','Oxford',85),
  ('school','The Perse School','Perse',ARRAY['Perse Cambridge'], 'GB','Cambridge',85),
  -- US Universities & Schools
  ('engineering','California Institute of Technology','Caltech',ARRAY['CIT Pasadena'], 'US','Pasadena',96),
  ('university','University of California, Los Angeles','UCLA',ARRAY['UC Los Angeles'], 'US','Los Angeles',95),
  ('university','Columbia University','Columbia',ARRAY['Columbia NYC'], 'US','New York City',96),
  ('university','New York University','NYU',ARRAY['NYU Manhattan'], 'US','New York City',94),
  ('university','Cornell University','Cornell',ARRAY['Cornell Ithaca'], 'US','Ithaca',94),
  ('university','University of Texas at Austin','UT Austin',ARRAY['UT'], 'US','Austin',90),
  ('university','University of Washington','UW',ARRAY['UW Seattle'], 'US','Seattle',90),
  ('university','University of Chicago','UChicago',ARRAY['Chicago'], 'US','Chicago',94),
  ('school','Stuyvesant High School','Stuyvesant',ARRAY['Stuy NYC'], 'US','New York City',90),
  ('school','Palo Alto High School','Paly',ARRAY['Palo Alto High'], 'US','Palo Alto',86),
  ('school','Phillips Exeter Academy','Exeter',ARRAY['Phillips Exeter'], 'US','Exeter',90),
  ('school','Thomas Jefferson High School for Science and Technology','TJHSST',ARRAY['TJ High School'], 'US','Alexandria',90),
  -- CA / AU / SG / AE / DE
  ('engineering','University of Waterloo','Waterloo',ARRAY['UWaterloo'], 'CA','Waterloo',92),
  ('university','University of British Columbia','UBC',ARRAY['UBC Vancouver'], 'CA','Vancouver',92),
  ('university','McGill University','McGill',ARRAY['McGill Montreal'], 'CA','Montreal',92),
  ('school','Upper Canada College','UCC',ARRAY['UCC Toronto'], 'CA','Toronto',86),
  ('university','University of Melbourne','UniMelb',ARRAY['Melbourne Uni'], 'AU','Melbourne',92),
  ('university','University of Sydney','USyd',ARRAY['Sydney Uni'], 'AU','Sydney',92),
  ('engineering','UNSW Sydney','UNSW',ARRAY['University of New South Wales'], 'AU','Sydney',90),
  ('university','Australian National University','ANU',ARRAY['ANU Canberra'], 'AU','Canberra',90),
  ('school','Sydney Grammar School','Sydney Grammar',ARRAY['SGS'], 'AU','Sydney',85),
  ('mba','Singapore Management University','SMU',ARRAY['SMU Singapore'], 'SG','Singapore',88),
  ('school','Raffles Institution','RI',ARRAY['Raffles Singapore'], 'SG','Bishan',90),
  ('university','New York University Abu Dhabi','NYUAD',ARRAY['NYU Abu Dhabi'], 'AE','Abu Dhabi',90),
  ('university','American University of Sharjah','AUS',ARRAY['AUS Sharjah'], 'AE','Sharjah',85),
  ('school','Dubai College','DC',ARRAY['Dubai College School'], 'AE','Dubai',88),
  ('engineering','Technical University of Munich','TUM',ARRAY['TU Munich'], 'DE','Munich',94),
  ('university','Humboldt University of Berlin','HU Berlin',ARRAY['Humboldt Berlin'], 'DE','Berlin',90),
  ('university','Heidelberg University','Heidelberg',ARRAY['Uni Heidelberg'], 'DE','Heidelberg',90),
  ('school','Munich International School','MIS',ARRAY['MIS Munich'], 'DE','Munich',85),
  -- India Schools
  ('school','Delhi Public School R.K. Puram','DPS RK Puram',ARRAY['DPS RKP'], 'IN','New Delhi',90),
  ('school','Dhirubhai Ambani International School','DAIS',ARRAY['DAIS Mumbai'], 'IN','Mumbai',90),
  ('school','National Public School Indiranagar','NPS Indiranagar',ARRAY['NPS Bangalore'], 'IN','Bengaluru',88),
  ('school','Padma Seshadri Bala Bhavan','PSBB Chennai',ARRAY['PSBB'], 'IN','Chennai',88),
  ('school','The Hyderabad Public School','HPS Begumpet',ARRAY['HPS Hyderabad'], 'IN','Hyderabad',88),
  ('school','La Martiniere for Boys','La Martiniere',ARRAY['LMB Kolkata'], 'IN','Kolkata',88)
)
INSERT INTO public.institutions (type_id, name, short_name, aliases, country_id, state_id, city_id, popularity, source)
SELECT
  (SELECT id FROM public.institution_types WHERE key = sr.type_key LIMIT 1),
  sr.name,
  sr.short_name,
  sr.aliases,
  l.country_id,
  l.state_id,
  l.city_id,
  sr.popularity,
  'seed'
FROM seed_rows sr
JOIN loc l ON l.iso2 = sr.iso2 AND lower(l.city_name) = lower(sr.city_name)
WHERE NOT EXISTS (
  SELECT 1 FROM public.institutions existing WHERE lower(existing.name) = lower(sr.name)
);

-- Upgrade search_institutions to support p_country_id and p_city_id scoping ---
CREATE INDEX IF NOT EXISTS idx_institutions_country ON public.institutions(country_id);
CREATE INDEX IF NOT EXISTS idx_institutions_city ON public.institutions(city_id);

CREATE OR REPLACE FUNCTION public.search_institutions(
  q text,
  p_state_id uuid DEFAULT NULL,
  p_type_key text DEFAULT NULL,
  p_limit integer DEFAULT 20,
  p_country_id uuid DEFAULT NULL,
  p_city_id uuid DEFAULT NULL
)
RETURNS TABLE (
  id uuid, name text, short_name text, aliases text[], logo_url text,
  city_name text, state_name text, type_key text, score real
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT
    i.id, i.name, i.short_name, i.aliases, i.logo_url,
    c.name, s.name, t.key,
    (
      GREATEST(
        similarity(i.search_text, lower(coalesce(q,''))),
        CASE WHEN i.search_text ILIKE lower(coalesce(q,'')) || '%' THEN 1.0 ELSE 0 END,
        CASE WHEN i.search_text ILIKE '%' || lower(coalesce(q,'')) || '%' THEN 0.5 ELSE 0 END
      )
      + CASE WHEN p_city_id IS NOT NULL AND i.city_id = p_city_id THEN 2.0 ELSE 0 END
      + CASE WHEN p_state_id IS NOT NULL AND i.state_id = p_state_id THEN 0.5 ELSE 0 END
    )::real
  FROM public.institutions i
  LEFT JOIN public.cities c ON c.id = i.city_id
  LEFT JOIN public.states s ON s.id = i.state_id
  LEFT JOIN public.institution_types t ON t.id = i.type_id
  WHERE i.status = 'active'
    AND (p_country_id IS NULL OR i.country_id = p_country_id)
    AND (p_state_id IS NULL OR i.state_id = p_state_id OR i.state_id IS NULL)
    AND (
      p_type_key IS NULL
      OR (p_type_key = 'school' AND t.key = 'school')
      OR (p_type_key <> 'school' AND coalesce(t.key, '') <> 'school')
    )
    AND (
      coalesce(q,'') = ''
      OR i.search_text % lower(q)
      OR i.search_text ILIKE '%' || lower(q) || '%'
    )
  ORDER BY 9 DESC, i.popularity DESC, i.name ASC
  LIMIT p_limit;
$$;

REVOKE EXECUTE ON FUNCTION public.search_institutions(text, uuid, text, integer, uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.search_institutions(text, uuid, text, integer, uuid, uuid) TO anon, authenticated, service_role;
