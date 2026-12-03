export interface CatalogCity {
  name: string;
}

export interface CatalogDistrict {
  name: string;
  cities: string[];
}

export interface CatalogState {
  name: string;
  code: string;
  districts: CatalogDistrict[];
}

export interface CatalogInstitution {
  name: string;
  short_name: string | null;
  aliases: string[];
  type_key: "school" | "university" | "engineering" | "medical" | "mba" | "international" | "arts" | "research";
  country: string;
  state: string;
  city: string;
}

export const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isRealUuid(val: string | null | undefined): val is string {
  return typeof val === "string" && UUID_REGEX.test(val);
}

export function isCatalogId(val: string | null | undefined): boolean {
  return typeof val === "string" && val.startsWith("cat:");
}

export function makeCatalogId(kind: "country" | "state" | "district" | "city" | "inst", ...parts: string[]): string {
  return `cat:${kind}:${parts.map((p) => p.trim()).join("|")}`;
}

const COUNTRY_ALIASES: Record<string, string> = {
  in: "India",
  india: "India",
  gb: "United Kingdom",
  uk: "United Kingdom",
  "united kingdom": "United Kingdom",
  us: "United States",
  usa: "United States",
  "united states": "United States",
  "united states of america": "United States",
  ca: "Canada",
  canada: "Canada",
  au: "Australia",
  australia: "Australia",
  sg: "Singapore",
  singapore: "Singapore",
  ae: "United Arab Emirates",
  uae: "United Arab Emirates",
  "united arab emirates": "United Arab Emirates",
  de: "Germany",
  germany: "Germany",
};

export function canonicalCountryName(input?: string | null): string {
  if (!input) return "";
  const k = input.trim().toLowerCase();
  return COUNTRY_ALIASES[k] ?? input.trim();
}

export const LOCATION_STATES_CATALOG: Record<string, CatalogState[]> = {
  "United Kingdom": [
    {
      name: "England",
      code: "ENG",
      districts: [
        { name: "Greater London", cities: ["London", "Westminster", "Croydon", "Greenwich", "Harrow"] },
        { name: "Oxfordshire", cities: ["Oxford", "Banbury", "Abingdon"] },
        { name: "Cambridgeshire", cities: ["Cambridge", "Peterborough", "Ely"] },
        { name: "Greater Manchester", cities: ["Manchester", "Salford", "Bolton", "Stockport"] },
        { name: "West Midlands", cities: ["Birmingham", "Coventry", "Wolverhampton"] },
        { name: "West Yorkshire", cities: ["Leeds", "Bradford", "Wakefield"] },
        { name: "Bristol", cities: ["Bristol", "Bath"] },
        { name: "Merseyside", cities: ["Liverpool", "Birkenhead"] },
        { name: "Kent", cities: ["Sevenoaks", "Canterbury", "Maidstone"] },
        { name: "Berkshire", cities: ["Reading", "Windsor", "Slough"] },
      ],
    },
    {
      name: "Scotland",
      code: "SCT",
      districts: [
        { name: "City of Edinburgh", cities: ["Edinburgh"] },
        { name: "Glasgow City", cities: ["Glasgow"] },
        { name: "Aberdeen City", cities: ["Aberdeen"] },
        { name: "Fife", cities: ["St Andrews", "Dunfermline"] },
      ],
    },
    {
      name: "Wales",
      code: "WLS",
      districts: [
        { name: "Cardiff", cities: ["Cardiff"] },
        { name: "Swansea", cities: ["Swansea"] },
        { name: "Newport", cities: ["Newport"] },
      ],
    },
    {
      name: "Northern Ireland",
      code: "NIR",
      districts: [
        { name: "Belfast", cities: ["Belfast"] },
        { name: "Derry City and Strabane", cities: ["Derry"] },
      ],
    },
  ],
  "United States": [
    {
      name: "California",
      code: "CA",
      districts: [
        { name: "Santa Clara County", cities: ["Stanford", "Palo Alto", "San Jose", "Mountain View"] },
        { name: "San Francisco County", cities: ["San Francisco"] },
        { name: "Alameda County", cities: ["Berkeley", "Oakland", "Fremont"] },
        { name: "Los Angeles County", cities: ["Los Angeles", "Pasadena", "Santa Monica"] },
        { name: "San Diego County", cities: ["San Diego", "La Jolla"] },
      ],
    },
    {
      name: "Massachusetts",
      code: "MA",
      districts: [
        { name: "Middlesex County", cities: ["Cambridge", "Somerville", "Newton"] },
        { name: "Suffolk County", cities: ["Boston"] },
      ],
    },
    {
      name: "New York",
      code: "NY",
      districts: [
        { name: "New York County", cities: ["New York City", "Manhattan", "Brooklyn"] },
        { name: "Tompkins County", cities: ["Ithaca"] },
      ],
    },
    {
      name: "Texas",
      code: "TX",
      districts: [
        { name: "Travis County", cities: ["Austin"] },
        { name: "Harris County", cities: ["Houston"] },
        { name: "Dallas County", cities: ["Dallas"] },
      ],
    },
    {
      name: "Washington",
      code: "WA",
      districts: [
        { name: "King County", cities: ["Seattle", "Bellevue", "Redmond"] },
      ],
    },
    {
      name: "Illinois",
      code: "IL",
      districts: [
        { name: "Cook County", cities: ["Chicago", "Evanston"] },
      ],
    },
    {
      name: "Pennsylvania",
      code: "PA",
      districts: [
        { name: "Allegheny County", cities: ["Pittsburgh"] },
        { name: "Philadelphia County", cities: ["Philadelphia"] },
      ],
    },
    {
      name: "New Hampshire",
      code: "NH",
      districts: [
        { name: "Rockingham County", cities: ["Exeter"] },
      ],
    },
    {
      name: "Virginia",
      code: "VA",
      districts: [
        { name: "Fairfax County", cities: ["Alexandria", "Fairfax"] },
      ],
    },
  ],
  Canada: [
    {
      name: "Ontario",
      code: "ON",
      districts: [
        { name: "Toronto", cities: ["Toronto"] },
        { name: "Waterloo Region", cities: ["Waterloo", "Kitchener"] },
        { name: "Ottawa", cities: ["Ottawa"] },
      ],
    },
    {
      name: "British Columbia",
      code: "BC",
      districts: [
        { name: "Metro Vancouver", cities: ["Vancouver", "Burnaby"] },
        { name: "Capital Regional District", cities: ["Victoria"] },
      ],
    },
    {
      name: "Quebec",
      code: "QC",
      districts: [
        { name: "Montreal", cities: ["Montreal"] },
        { name: "Quebec City", cities: ["Quebec City"] },
      ],
    },
    {
      name: "Alberta",
      code: "AB",
      districts: [
        { name: "Calgary", cities: ["Calgary"] },
        { name: "Edmonton", cities: ["Edmonton"] },
      ],
    },
  ],
  Australia: [
    {
      name: "New South Wales",
      code: "NSW",
      districts: [
        { name: "Greater Sydney", cities: ["Sydney", "Parramatta"] },
        { name: "Newcastle", cities: ["Newcastle"] },
      ],
    },
    {
      name: "Victoria",
      code: "VIC",
      districts: [
        { name: "Greater Melbourne", cities: ["Melbourne", "Clayton"] },
        { name: "Geelong", cities: ["Geelong"] },
      ],
    },
    {
      name: "Queensland",
      code: "QLD",
      districts: [
        { name: "Greater Brisbane", cities: ["Brisbane"] },
        { name: "Gold Coast", cities: ["Gold Coast"] },
      ],
    },
    {
      name: "Australian Capital Territory",
      code: "ACT",
      districts: [{ name: "Canberra", cities: ["Canberra"] }],
    },
  ],
  Singapore: [
    {
      name: "Central Region",
      code: "SG-C",
      districts: [{ name: "Central Singapore", cities: ["Singapore", "Bukit Timah", "Bishan"] }],
    },
    {
      name: "West Region",
      code: "SG-W",
      districts: [{ name: "Jurong West", cities: ["Clementi", "Jurong"] }],
    },
  ],
  "United Arab Emirates": [
    {
      name: "Dubai",
      code: "DU",
      districts: [{ name: "Dubai", cities: ["Dubai", "Dubai Internet City", "Al Quoz"] }],
    },
    {
      name: "Abu Dhabi",
      code: "AZ",
      districts: [{ name: "Abu Dhabi", cities: ["Abu Dhabi", "Saadiyat Island"] }],
    },
    {
      name: "Sharjah",
      code: "SH",
      districts: [{ name: "Sharjah", cities: ["Sharjah", "University City"] }],
    },
  ],
  Germany: [
    {
      name: "Bavaria",
      code: "BY",
      districts: [{ name: "Upper Bavaria", cities: ["Munich", "Garching"] }],
    },
    {
      name: "Berlin",
      code: "BE",
      districts: [{ name: "Berlin", cities: ["Berlin"] }],
    },
    {
      name: "Baden-Württemberg",
      code: "BW",
      districts: [
        { name: "Karlsruhe", cities: ["Heidelberg", "Karlsruhe"] },
        { name: "Stuttgart", cities: ["Stuttgart"] },
      ],
    },
  ],
  India: [
    {
      name: "Maharashtra",
      code: "MH",
      districts: [
        { name: "Mumbai", cities: ["Mumbai", "Navi Mumbai", "Thane"] },
        { name: "Pune", cities: ["Pune", "Pimpri-Chinchwad"] },
        { name: "Nagpur", cities: ["Nagpur"] },
      ],
    },
    {
      name: "Karnataka",
      code: "KA",
      districts: [
        { name: "Bengaluru Urban", cities: ["Bengaluru", "Electronic City", "Whitefield"] },
        { name: "Dakshina Kannada", cities: ["Mangalore", "Surathkal"] },
        { name: "Udupi", cities: ["Manipal", "Udupi"] },
        { name: "Mysuru", cities: ["Mysuru"] },
      ],
    },
    {
      name: "Tamil Nadu",
      code: "TN",
      districts: [
        { name: "Chennai", cities: ["Chennai"] },
        { name: "Coimbatore", cities: ["Coimbatore"] },
        { name: "Vellore", cities: ["Vellore"] },
        { name: "Tiruchirappalli", cities: ["Tiruchirappalli"] },
      ],
    },
    {
      name: "Telangana",
      code: "TS",
      districts: [
        { name: "Hyderabad", cities: ["Hyderabad", "Secunderabad"] },
        { name: "Warangal", cities: ["Warangal"] },
      ],
    },
    {
      name: "Delhi",
      code: "DL",
      districts: [
        { name: "New Delhi", cities: ["New Delhi", "Delhi"] },
      ],
    },
    {
      name: "West Bengal",
      code: "WB",
      districts: [
        { name: "Kolkata", cities: ["Kolkata"] },
        { name: "Paschim Medinipur", cities: ["Kharagpur"] },
      ],
    },
    {
      name: "Uttar Pradesh",
      code: "UP",
      districts: [
        { name: "Kanpur Nagar", cities: ["Kanpur"] },
        { name: "Varanasi", cities: ["Varanasi"] },
        { name: "Lucknow", cities: ["Lucknow"] },
        { name: "Gautam Buddha Nagar", cities: ["Noida", "Greater Noida"] },
      ],
    },
    {
      name: "Gujarat",
      code: "GJ",
      districts: [
        { name: "Ahmedabad", cities: ["Ahmedabad"] },
        { name: "Gandhinagar", cities: ["Gandhinagar"] },
        { name: "Surat", cities: ["Surat"] },
      ],
    },
    {
      name: "Rajasthan",
      code: "RJ",
      districts: [
        { name: "Jhunjhunu", cities: ["Pilani"] },
        { name: "Jaipur", cities: ["Jaipur"] },
        { name: "Jodhpur", cities: ["Jodhpur"] },
      ],
    },
    {
      name: "Kerala",
      code: "KL",
      districts: [
        { name: "Ernakulam", cities: ["Kochi"] },
        { name: "Thiruvananthapuram", cities: ["Thiruvananthapuram"] },
        { name: "Kozhikode", cities: ["Calicut", "Kozhikode"] },
      ],
    },
    {
      name: "Uttarakhand",
      code: "UK",
      districts: [
        { name: "Haridwar", cities: ["Roorkee", "Haridwar"] },
        { name: "Dehradun", cities: ["Dehradun"] },
      ],
    },
    {
      name: "Assam",
      code: "AS",
      districts: [{ name: "Kamrup Metropolitan", cities: ["Guwahati"] }],
    },
    {
      name: "Odisha",
      code: "OD",
      districts: [
        { name: "Sundargarh", cities: ["Rourkela"] },
        { name: "Khordha", cities: ["Bhubaneswar"] },
      ],
    },
  ],
};

export const INSTITUTIONS_CATALOG: CatalogInstitution[] = [
  // United Kingdom - Universities & Colleges
  { name: "University of Oxford", short_name: "Oxford", aliases: ["Oxford Univ", "Oxon"], type_key: "university", country: "United Kingdom", state: "England", city: "Oxford" },
  { name: "University of Cambridge", short_name: "Cambridge", aliases: ["Cambridge Univ", "Cantab"], type_key: "university", country: "United Kingdom", state: "England", city: "Cambridge" },
  { name: "Imperial College London", short_name: "Imperial", aliases: ["ICL"], type_key: "engineering", country: "United Kingdom", state: "England", city: "London" },
  { name: "University College London", short_name: "UCL", aliases: ["UCL London"], type_key: "university", country: "United Kingdom", state: "England", city: "London" },
  { name: "London School of Economics and Political Science", short_name: "LSE", aliases: ["LSE London"], type_key: "university", country: "United Kingdom", state: "England", city: "London" },
  { name: "King's College London", short_name: "KCL", aliases: ["Kings London"], type_key: "university", country: "United Kingdom", state: "England", city: "London" },
  { name: "Queen Mary University of London", short_name: "QMUL", aliases: ["Queen Mary"], type_key: "university", country: "United Kingdom", state: "England", city: "London" },
  { name: "London Business School", short_name: "LBS", aliases: ["LBS London"], type_key: "mba", country: "United Kingdom", state: "England", city: "London" },
  { name: "University of Manchester", short_name: "Manchester", aliases: ["UoM"], type_key: "university", country: "United Kingdom", state: "England", city: "Manchester" },
  { name: "University of Birmingham", short_name: "Birmingham", aliases: ["UoB"], type_key: "university", country: "United Kingdom", state: "England", city: "Birmingham" },
  { name: "University of Leeds", short_name: "Leeds", aliases: ["UoL"], type_key: "university", country: "United Kingdom", state: "England", city: "Leeds" },
  { name: "University of Bristol", short_name: "Bristol", aliases: ["UoB Bristol"], type_key: "university", country: "United Kingdom", state: "England", city: "Bristol" },
  { name: "University of Edinburgh", short_name: "Edinburgh", aliases: ["UoE"], type_key: "university", country: "United Kingdom", state: "Scotland", city: "Edinburgh" },
  { name: "University of Glasgow", short_name: "Glasgow", aliases: ["UofG"], type_key: "university", country: "United Kingdom", state: "Scotland", city: "Glasgow" },
  { name: "Cardiff University", short_name: "Cardiff", aliases: ["Cardiff Uni"], type_key: "university", country: "United Kingdom", state: "Wales", city: "Cardiff" },
  { name: "Queen's University Belfast", short_name: "QUB", aliases: ["Queens Belfast"], type_key: "university", country: "United Kingdom", state: "Northern Ireland", city: "Belfast" },
  { name: "University of St Andrews", short_name: "St Andrews", aliases: ["St Andrews Uni"], type_key: "university", country: "United Kingdom", state: "Scotland", city: "St Andrews" },
  { name: "University of Reading", short_name: "Reading", aliases: ["UoR"], type_key: "university", country: "United Kingdom", state: "England", city: "Reading" },
  { name: "University of Liverpool", short_name: "Liverpool", aliases: ["UoL Liverpool"], type_key: "university", country: "United Kingdom", state: "England", city: "Liverpool" },
  // United Kingdom - Schools
  { name: "Westminster School", short_name: "Westminster", aliases: ["Westminster London"], type_key: "school", country: "United Kingdom", state: "England", city: "London" },
  { name: "St Paul's School", short_name: "St Paul's", aliases: ["St Pauls London"], type_key: "school", country: "United Kingdom", state: "England", city: "London" },
  { name: "Harrow School", short_name: "Harrow", aliases: ["Harrow London"], type_key: "school", country: "United Kingdom", state: "England", city: "Harrow" },
  { name: "Eton College", short_name: "Eton", aliases: ["Eton Windsor"], type_key: "school", country: "United Kingdom", state: "England", city: "Windsor" },
  { name: "Sevenoaks School", short_name: "Sevenoaks", aliases: ["Sevenoaks IB"], type_key: "school", country: "United Kingdom", state: "England", city: "Sevenoaks" },
  { name: "The Manchester Grammar School", short_name: "MGS", aliases: ["Manchester Grammar"], type_key: "school", country: "United Kingdom", state: "England", city: "Manchester" },
  { name: "Magdalen College School", short_name: "MCS Oxford", aliases: ["Magdalen Oxford"], type_key: "school", country: "United Kingdom", state: "England", city: "Oxford" },
  { name: "The Perse School", short_name: "Perse", aliases: ["Perse Cambridge"], type_key: "school", country: "United Kingdom", state: "England", city: "Cambridge" },
  { name: "George Heriot's School", short_name: "Heriot's", aliases: ["George Heriots"], type_key: "school", country: "United Kingdom", state: "Scotland", city: "Edinburgh" },
  { name: "Cardiff Sixth Form College", short_name: "CSFC", aliases: ["Cardiff Sixth Form"], type_key: "school", country: "United Kingdom", state: "Wales", city: "Cardiff" },

  // United States - Universities & Schools
  { name: "Massachusetts Institute of Technology", short_name: "MIT", aliases: ["MIT USA"], type_key: "engineering", country: "United States", state: "Massachusetts", city: "Cambridge" },
  { name: "Harvard University", short_name: "Harvard", aliases: ["Harvard Univ"], type_key: "university", country: "United States", state: "Massachusetts", city: "Cambridge" },
  { name: "Boston University", short_name: "BU", aliases: ["Boston Univ"], type_key: "university", country: "United States", state: "Massachusetts", city: "Boston" },
  { name: "Stanford University", short_name: "Stanford", aliases: ["Stanford Univ"], type_key: "university", country: "United States", state: "California", city: "Stanford" },
  { name: "University of California, Berkeley", short_name: "UC Berkeley", aliases: ["Berkeley", "UCB"], type_key: "university", country: "United States", state: "California", city: "Berkeley" },
  { name: "California Institute of Technology", short_name: "Caltech", aliases: ["CIT Pasadena"], type_key: "engineering", country: "United States", state: "California", city: "Pasadena" },
  { name: "University of California, Los Angeles", short_name: "UCLA", aliases: ["UC Los Angeles"], type_key: "university", country: "United States", state: "California", city: "Los Angeles" },
  { name: "University of San Francisco", short_name: "USF", aliases: ["USF CA"], type_key: "university", country: "United States", state: "California", city: "San Francisco" },
  { name: "Columbia University", short_name: "Columbia", aliases: ["Columbia NYC"], type_key: "university", country: "United States", state: "New York", city: "New York City" },
  { name: "New York University", short_name: "NYU", aliases: ["NYU Manhattan"], type_key: "university", country: "United States", state: "New York", city: "New York City" },
  { name: "Cornell University", short_name: "Cornell", aliases: ["Cornell Ithaca"], type_key: "university", country: "United States", state: "New York", city: "Ithaca" },
  { name: "Carnegie Mellon University", short_name: "CMU", aliases: ["Carnegie Mellon"], type_key: "engineering", country: "United States", state: "Pennsylvania", city: "Pittsburgh" },
  { name: "University of Texas at Austin", short_name: "UT Austin", aliases: ["UT"], type_key: "university", country: "United States", state: "Texas", city: "Austin" },
  { name: "University of Washington", short_name: "UW", aliases: ["UW Seattle"], type_key: "university", country: "United States", state: "Washington", city: "Seattle" },
  { name: "University of Chicago", short_name: "UChicago", aliases: ["Chicago"], type_key: "university", country: "United States", state: "Illinois", city: "Chicago" },
  { name: "Stuyvesant High School", short_name: "Stuyvesant", aliases: ["Stuy NYC"], type_key: "school", country: "United States", state: "New York", city: "New York City" },
  { name: "Palo Alto High School", short_name: "Paly", aliases: ["Palo Alto High"], type_key: "school", country: "United States", state: "California", city: "Palo Alto" },
  { name: "The Harker School", short_name: "Harker", aliases: ["Harker San Jose"], type_key: "school", country: "United States", state: "California", city: "San Jose" },
  { name: "Phillips Exeter Academy", short_name: "Exeter", aliases: ["Phillips Exeter"], type_key: "school", country: "United States", state: "New Hampshire", city: "Exeter" },
  { name: "Thomas Jefferson High School for Science and Technology", short_name: "TJHSST", aliases: ["TJ High School"], type_key: "school", country: "United States", state: "Virginia", city: "Alexandria" },
  { name: "Boston Latin School", short_name: "BLS", aliases: ["Boston Latin"], type_key: "school", country: "United States", state: "Massachusetts", city: "Boston" },

  // Canada
  { name: "University of Toronto", short_name: "U of T", aliases: ["UofT", "Toronto"], type_key: "university", country: "Canada", state: "Ontario", city: "Toronto" },
  { name: "University of Waterloo", short_name: "Waterloo", aliases: ["UWaterloo"], type_key: "engineering", country: "Canada", state: "Ontario", city: "Waterloo" },
  { name: "University of British Columbia", short_name: "UBC", aliases: ["UBC Vancouver"], type_key: "university", country: "Canada", state: "British Columbia", city: "Vancouver" },
  { name: "McGill University", short_name: "McGill", aliases: ["McGill Montreal"], type_key: "university", country: "Canada", state: "Quebec", city: "Montreal" },
  { name: "Upper Canada College", short_name: "UCC", aliases: ["UCC Toronto"], type_key: "school", country: "Canada", state: "Ontario", city: "Toronto" },
  { name: "University of Toronto Schools", short_name: "UTS", aliases: ["UTS Toronto"], type_key: "school", country: "Canada", state: "Ontario", city: "Toronto" },

  // Australia
  { name: "University of Melbourne", short_name: "UniMelb", aliases: ["Melbourne Uni"], type_key: "university", country: "Australia", state: "Victoria", city: "Melbourne" },
  { name: "Monash University", short_name: "Monash", aliases: ["Monash Clayton"], type_key: "university", country: "Australia", state: "Victoria", city: "Melbourne" },
  { name: "University of Sydney", short_name: "USyd", aliases: ["Sydney Uni"], type_key: "university", country: "Australia", state: "New South Wales", city: "Sydney" },
  { name: "UNSW Sydney", short_name: "UNSW", aliases: ["University of New South Wales"], type_key: "engineering", country: "Australia", state: "New South Wales", city: "Sydney" },
  { name: "Australian National University", short_name: "ANU", aliases: ["ANU Canberra"], type_key: "university", country: "Australia", state: "Australian Capital Territory", city: "Canberra" },
  { name: "Sydney Grammar School", short_name: "Sydney Grammar", aliases: ["SGS"], type_key: "school", country: "Australia", state: "New South Wales", city: "Sydney" },
  { name: "Melbourne Grammar School", short_name: "MGS Melbourne", aliases: ["Melbourne Grammar"], type_key: "school", country: "Australia", state: "Victoria", city: "Melbourne" },

  // Singapore
  { name: "National University of Singapore", short_name: "NUS", aliases: ["NUS Singapore"], type_key: "university", country: "Singapore", state: "Central Region", city: "Singapore" },
  { name: "Nanyang Technological University", short_name: "NTU", aliases: ["NTU Singapore"], type_key: "engineering", country: "Singapore", state: "West Region", city: "Jurong" },
  { name: "Singapore Management University", short_name: "SMU", aliases: ["SMU Singapore"], type_key: "mba", country: "Singapore", state: "Central Region", city: "Singapore" },
  { name: "Raffles Institution", short_name: "RI", aliases: ["Raffles Singapore"], type_key: "school", country: "Singapore", state: "Central Region", city: "Bishan" },
  { name: "Hwa Chong Institution", short_name: "HCI", aliases: ["Hwa Chong"], type_key: "school", country: "Singapore", state: "Central Region", city: "Bukit Timah" },

  // UAE
  { name: "New York University Abu Dhabi", short_name: "NYUAD", aliases: ["NYU Abu Dhabi"], type_key: "university", country: "United Arab Emirates", state: "Abu Dhabi", city: "Abu Dhabi" },
  { name: "Khalifa University", short_name: "KU", aliases: ["Khalifa Abu Dhabi"], type_key: "engineering", country: "United Arab Emirates", state: "Abu Dhabi", city: "Abu Dhabi" },
  { name: "American University of Sharjah", short_name: "AUS", aliases: ["AUS Sharjah"], type_key: "university", country: "United Arab Emirates", state: "Sharjah", city: "Sharjah" },
  { name: "University of Dubai", short_name: "UD", aliases: ["Dubai Univ"], type_key: "university", country: "United Arab Emirates", state: "Dubai", city: "Dubai" },
  { name: "Dubai College", short_name: "DC", aliases: ["Dubai College School"], type_key: "school", country: "United Arab Emirates", state: "Dubai", city: "Dubai" },
  { name: "GEMS Wellington International School", short_name: "GEMS WIS", aliases: ["GEMS Dubai"], type_key: "school", country: "United Arab Emirates", state: "Dubai", city: "Dubai" },

  // Germany
  { name: "Technical University of Munich", short_name: "TUM", aliases: ["TU Munich"], type_key: "engineering", country: "Germany", state: "Bavaria", city: "Munich" },
  { name: "Ludwig Maximilian University of Munich", short_name: "LMU", aliases: ["LMU Munich"], type_key: "university", country: "Germany", state: "Bavaria", city: "Munich" },
  { name: "Humboldt University of Berlin", short_name: "HU Berlin", aliases: ["Humboldt Berlin"], type_key: "university", country: "Germany", state: "Berlin", city: "Berlin" },
  { name: "Technical University of Berlin", short_name: "TU Berlin", aliases: ["TUB"], type_key: "engineering", country: "Germany", state: "Berlin", city: "Berlin" },
  { name: "Heidelberg University", short_name: "Heidelberg", aliases: ["Uni Heidelberg"], type_key: "university", country: "Germany", state: "Baden-Württemberg", city: "Heidelberg" },
  { name: "Berlin Brandenburg International School", short_name: "BBIS", aliases: ["BBIS Berlin"], type_key: "school", country: "Germany", state: "Berlin", city: "Berlin" },
  { name: "Munich International School", short_name: "MIS", aliases: ["MIS Munich"], type_key: "school", country: "Germany", state: "Bavaria", city: "Munich" },

  // India - City-matched Colleges & Schools
  { name: "Indian Institute of Technology Bombay", short_name: "IIT Bombay", aliases: ["IITB", "IIT Mumbai"], type_key: "engineering", country: "India", state: "Maharashtra", city: "Mumbai" },
  { name: "Indian Institute of Technology Delhi", short_name: "IIT Delhi", aliases: ["IITD"], type_key: "engineering", country: "India", state: "Delhi", city: "New Delhi" },
  { name: "Indian Institute of Technology Madras", short_name: "IIT Madras", aliases: ["IITM", "IIT Chennai"], type_key: "engineering", country: "India", state: "Tamil Nadu", city: "Chennai" },
  { name: "Anna University", short_name: "Anna University", aliases: ["AU Chennai"], type_key: "university", country: "India", state: "Tamil Nadu", city: "Chennai" },
  { name: "PSG College of Technology", short_name: "PSG Tech", aliases: ["PSGCT"], type_key: "engineering", country: "India", state: "Tamil Nadu", city: "Coimbatore" },
  { name: "Amrita Vishwa Vidyapeetham", short_name: "Amrita University", aliases: ["Amrita Coimbatore"], type_key: "engineering", country: "India", state: "Tamil Nadu", city: "Coimbatore" },
  { name: "Vellore Institute of Technology", short_name: "VIT Vellore", aliases: ["VIT"], type_key: "engineering", country: "India", state: "Tamil Nadu", city: "Vellore" },
  { name: "National Institute of Technology Tiruchirappalli", short_name: "NIT Trichy", aliases: ["NITT"], type_key: "engineering", country: "India", state: "Tamil Nadu", city: "Tiruchirappalli" },
  { name: "Indian Institute of Science", short_name: "IISc Bangalore", aliases: ["IISc"], type_key: "university", country: "India", state: "Karnataka", city: "Bengaluru" },
  { name: "International Institute of Information Technology Bangalore", short_name: "IIIT Bangalore", aliases: ["IIITB"], type_key: "engineering", country: "India", state: "Karnataka", city: "Bengaluru" },
  { name: "Indian Institute of Management Bangalore", short_name: "IIM Bangalore", aliases: ["IIMB"], type_key: "mba", country: "India", state: "Karnataka", city: "Bengaluru" },
  { name: "RV College of Engineering", short_name: "RVCE", aliases: ["RVCE Bangalore"], type_key: "engineering", country: "India", state: "Karnataka", city: "Bengaluru" },
  { name: "Manipal Institute of Technology", short_name: "MIT Manipal", aliases: ["MAHE"], type_key: "engineering", country: "India", state: "Karnataka", city: "Manipal" },
  { name: "International Institute of Information Technology Hyderabad", short_name: "IIIT Hyderabad", aliases: ["IIITH"], type_key: "engineering", country: "India", state: "Telangana", city: "Hyderabad" },
  { name: "Indian School of Business", short_name: "ISB Hyderabad", aliases: ["ISB"], type_key: "mba", country: "India", state: "Telangana", city: "Hyderabad" },
  { name: "University of Delhi", short_name: "Delhi University", aliases: ["DU"], type_key: "university", country: "India", state: "Delhi", city: "New Delhi" },
  { name: "College of Engineering Pune", short_name: "COEP", aliases: ["COEP Technological University"], type_key: "engineering", country: "India", state: "Maharashtra", city: "Pune" },
  // India Schools
  { name: "Delhi Public School R.K. Puram", short_name: "DPS RK Puram", aliases: ["DPS RKP"], type_key: "school", country: "India", state: "Delhi", city: "New Delhi" },
  { name: "Dhirubhai Ambani International School", short_name: "DAIS", aliases: ["DAIS Mumbai"], type_key: "school", country: "India", state: "Maharashtra", city: "Mumbai" },
  { name: "Cathedral and John Connon School", short_name: "Cathedral Mumbai", aliases: ["Cathedral School"], type_key: "school", country: "India", state: "Maharashtra", city: "Mumbai" },
  { name: "The Bishop's School Pune", short_name: "Bishops Pune", aliases: ["Bishops School"], type_key: "school", country: "India", state: "Maharashtra", city: "Pune" },
  { name: "National Public School Indiranagar", short_name: "NPS Indiranagar", aliases: ["NPS Bangalore"], type_key: "school", country: "India", state: "Karnataka", city: "Bengaluru" },
  { name: "Bishop Cotton Boys' School", short_name: "Bishop Cotton", aliases: ["Cottons Bangalore"], type_key: "school", country: "India", state: "Karnataka", city: "Bengaluru" },
  { name: "Padma Seshadri Bala Bhavan", short_name: "PSBB Chennai", aliases: ["PSBB"], type_key: "school", country: "India", state: "Tamil Nadu", city: "Chennai" },
  { name: "The Hyderabad Public School", short_name: "HPS Begumpet", aliases: ["HPS Hyderabad"], type_key: "school", country: "India", state: "Telangana", city: "Hyderabad" },
  { name: "La Martiniere for Boys", short_name: "La Martiniere", aliases: ["LMB Kolkata"], type_key: "school", country: "India", state: "West Bengal", city: "Kolkata" },
];

export function getCatalogStates(countryName?: string | null): CatalogState[] {
  const canonical = canonicalCountryName(countryName);
  return LOCATION_STATES_CATALOG[canonical] ?? [];
}

export function getCatalogDistricts(countryName?: string | null, stateName?: string | null): CatalogDistrict[] {
  const states = getCatalogStates(countryName);
  const sNorm = (stateName ?? "").trim().toLowerCase();
  if (!sNorm) return [];
  return states.find((s) => s.name.toLowerCase() === sNorm)?.districts ?? [];
}

export function getCatalogCities(
  countryName?: string | null,
  stateName?: string | null,
  districtName?: string | null,
): string[] {
  const districts = getCatalogDistricts(countryName, stateName);
  const dNorm = (districtName ?? "").trim().toLowerCase();
  if (dNorm) {
    const exact = districts.find((d) => d.name.toLowerCase() === dNorm);
    if (exact) return exact.cities;
  }
  return Array.from(new Set(districts.flatMap((d) => d.cities)));
}

export function searchCatalogInstitutions(params: {
  query?: string;
  countryName?: string | null;
  stateName?: string | null;
  cityName?: string | null;
  typeKey?: string | null;
  limit?: number;
}) {
  const q = (params.query ?? "").trim().toLowerCase();
  const cNorm = canonicalCountryName(params.countryName).toLowerCase();
  const sNorm = (params.stateName ?? "").trim().toLowerCase();
  const cityNorm = (params.cityName ?? "").trim().toLowerCase();
  const typeNorm = (params.typeKey ?? "").trim().toLowerCase();

  return INSTITUTIONS_CATALOG.filter((item) => {
    if (cNorm && item.country.toLowerCase() !== cNorm) return false;
    if (typeNorm === "school" && item.type_key !== "school") return false;
    if (typeNorm && typeNorm !== "school" && item.type_key === "school") return false;

    if (q) {
      const hay = `${item.name} ${item.short_name ?? ""} ${item.aliases.join(" ")} ${item.city} ${item.state}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  })
    .map((item) => {
      let score = 0;
      if (cityNorm && item.city.toLowerCase() === cityNorm) score += 100;
      else if (sNorm && item.state.toLowerCase() === sNorm) score += 40;
      if (q) {
        const lowerName = item.name.toLowerCase();
        if (lowerName.startsWith(q)) score += 30;
        else if (lowerName.includes(q)) score += 15;
      }
      return {
        id: makeCatalogId("inst", item.country, item.city, item.name),
        name: item.name,
        short_name: item.short_name,
        aliases: item.aliases,
        logo_url: null,
        country_name: item.country,
        city_name: item.city,
        state_name: item.state,
        type_key: item.type_key,
        score,
      };
    })
    .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name))
    .slice(0, params.limit ?? 20);
}
