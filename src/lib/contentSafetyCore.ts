export interface ContentSafetyResult {
  safe: boolean;
  reason: string | null;
  categories: string[];
  matchedSnippet: string | null;
}

const ZERO_WIDTH_RE = /[\u200B-\u200D\u2060\uFEFF]/g;

// Explicit masked/censored profanity patterns (e.g. "fu** off", "f*ck", "b!tch", "sh*t", "a$$")
const OBFUSCATED_PATTERNS: Array<{ re: RegExp; category: string }> = [
  { re: /\bf+[\s._-]*[u*@#$_!1-]{1,3}[\s._-]*[*@#$_c!]{1,3}[\s._-]*k*\b/i, category: "profanity" },
  { re: /\bf[\W_]*u[\W_]*\*+(?:[\W_]*[ck*]+)?/i, category: "profanity" },
  { re: /\bf\*+[ck]+\b/i, category: "profanity" },
  { re: /\b(?:stfu|gtfo|kys|motherf\*+|mfer)\b/i, category: "harassment" },
  { re: /\bs+[\s._-]*h+[\s._-]*[*!@#$1i]+[\s._-]*t+\b/i, category: "profanity" },
  { re: /\bb+[\s._-]*[*!@#$1i]+[\s._-]*t+[\s._-]*c+[\s._-]*h+\b/i, category: "harassment" },
  { re: /\ba+[\s._-]*[*@$]{2,}[\s._-]*(?:h+[\s._-]*o+[\s._-]*l+[\s._-]*e+)?\b/i, category: "profanity" },
  { re: /\bc+[\s._-]*[*@#u]+[\s._-]*n+[\s._-]*t+\b/i, category: "profanity" },
  { re: /\bd+[\s._-]*[*!@#1i]+[\s._-]*c+[\s._-]*k+\b/i, category: "profanity" },
  { re: /\bp+[\s._-]*[*@#u]+[\s._-]*s+[\s._-]*s+[\s._-]*y+\b/i, category: "nsfw" },
  { re: /\bw+[\s._-]*h+[\s._-]*[*@#0o]+[\s._-]*r+[\s._-]*e+\b/i, category: "harassment" },
  { re: /\bs+[\s._-]*l+[\s._-]*[*@#u]+[\s._-]*t+\b/i, category: "harassment" },
];

// Multi-word abusive / threatening / sexual-harassment / scam phrases (case-insensitive)
const UNSAFE_PHRASES: Array<{ phrase: string; category: string }> = [
  { phrase: "fuck off", category: "harassment" },
  { phrase: "fuck you", category: "harassment" },
  { phrase: "f u c k", category: "profanity" },
  { phrase: "shut the fuck up", category: "harassment" },
  { phrase: "son of a bitch", category: "harassment" },
  { phrase: "go kill yourself", category: "threats" },
  { phrase: "kill yourself", category: "threats" },
  { phrase: "i will kill you", category: "threats" },
  { phrase: "gonna kill you", category: "threats" },
  { phrase: "send nudes", category: "nsfw" },
  { phrase: "show me your body", category: "nsfw" },
  { phrase: "suck my dick", category: "nsfw" },
  { phrase: "eat my ass", category: "nsfw" },
  { phrase: "filho da puta", category: "harassment" },
  { phrase: "va te faire foutre", category: "harassment" },
  { phrase: "fick dich", category: "harassment" },
  { phrase: "vaffanculo", category: "harassment" },
  { phrase: "иди нахуй", category: "harassment" },
  { phrase: "пошел нахуй", category: "harassment" },
  { phrase: "ابن الكلب", category: "harassment" },
  { phrase: "كس امك", category: "harassment" },
  { phrase: "操你妈", category: "harassment" },
  { phrase: "他妈的", category: "profanity" },
  { phrase: "死ね", category: "threats" },
];

// Latin-script whole-word profanity, slurs & multilingual transliterated abuse
// (Strict word boundaries prevent false positives on normal academic/technical terms)
const LATIN_WORD_SET: ReadonlyMap<string, string> = new Map([
  // English profanity, slurs & sexual harassment
  ["fuck", "profanity"],
  ["fucker", "profanity"],
  ["fucking", "profanity"],
  ["fucked", "profanity"],
  ["fucks", "profanity"],
  ["motherfucker", "harassment"],
  ["motherfucking", "harassment"],
  ["bullshit", "profanity"],
  ["shit", "profanity"],
  ["shitty", "profanity"],
  ["bitch", "harassment"],
  ["bitches", "harassment"],
  ["bitching", "harassment"],
  ["asshole", "harassment"],
  ["assholes", "harassment"],
  ["bastard", "harassment"],
  ["cunt", "profanity"],
  ["cunts", "profanity"],
  ["dickhead", "harassment"],
  ["cocksucker", "profanity"],
  ["whore", "harassment"],
  ["slut", "harassment"],
  ["pussy", "nsfw"],
  ["blowjob", "nsfw"],
  ["handjob", "nsfw"],
  ["porn", "nsfw"],
  ["porno", "nsfw"],
  ["pornography", "nsfw"],
  ["xxx", "nsfw"],
  ["nude", "nsfw"],
  ["nudes", "nsfw"],
  ["sexting", "nsfw"],
  ["hentai", "nsfw"],
  ["rape", "threats"],
  ["rapist", "threats"],
  ["nigger", "hate_speech"],
  ["nigga", "hate_speech"],
  ["faggot", "hate_speech"],
  ["tranny", "hate_speech"],
  ["retard", "hate_speech"],
  ["retarded", "hate_speech"],
  ["dumbass", "harassment"],
  ["jackass", "harassment"],
  // Hindi / Hinglish / Urdu transliterated
  ["madarchod", "harassment"],
  ["madharchod", "harassment"],
  ["bhenchod", "harassment"],
  ["behenchod", "harassment"],
  ["bhosdike", "harassment"],
  ["bhosadike", "harassment"],
  ["bhosdi", "harassment"],
  ["chutiya", "harassment"],
  ["chutiye", "harassment"],
  ["chutiyapa", "profanity"],
  ["harami", "harassment"],
  ["haramzada", "harassment"],
  ["gandu", "profanity"],
  ["gaandu", "profanity"],
  ["randi", "harassment"],
  ["kamina", "harassment"],
  ["kamine", "harassment"],
  ["lauda", "profanity"],
  ["lavde", "profanity"],
  ["loda", "profanity"],
  ["chut", "profanity"],
  ["bkc", "profanity"],
  ["mc", "profanity"],
  ["bc", "profanity"],
  // Tamil / Tanglish
  ["thevidiya", "harassment"],
  ["thevdiya", "harassment"],
  ["punda", "profanity"],
  ["pundai", "profanity"],
  ["otha", "profanity"],
  ["oombu", "profanity"],
  ["sunni", "profanity"],
  ["koothi", "profanity"],
  ["ommala", "profanity"],
  ["soothu", "profanity"],
  ["baadu", "harassment"],
  // Telugu / Malayalam / Kannada / Bengali transliterated
  ["lanjakodaka", "harassment"],
  ["lanja", "harassment"],
  ["pooka", "profanity"],
  ["modda", "profanity"],
  ["dengu", "profanity"],
  ["dengey", "harassment"],
  ["myre", "profanity"],
  ["myru", "profanity"],
  ["poori", "profanity"],
  ["poorimone", "harassment"],
  ["thayoli", "harassment"],
  ["kunna", "profanity"],
  ["sulemaga", "harassment"],
  ["bolimaga", "harassment"],
  ["khanki", "harassment"],
  ["bokachoda", "harassment"],
  ["banchod", "harassment"],
  ["choda", "profanity"],
  // Spanish / Portuguese / French / German / Italian / Turkish / Polish / Russian / Indonesian
  ["puta", "harassment"],
  ["puto", "harassment"],
  ["mierda", "profanity"],
  ["pendejo", "harassment"],
  ["cabron", "harassment"],
  ["chinga", "profanity"],
  ["chingar", "profanity"],
  ["maricon", "hate_speech"],
  ["culero", "harassment"],
  ["caralho", "profanity"],
  ["porra", "profanity"],
  ["buceta", "nsfw"],
  ["putain", "profanity"],
  ["salope", "harassment"],
  ["connard", "harassment"],
  ["connasse", "harassment"],
  ["encule", "harassment"],
  ["merde", "profanity"],
  ["pute", "harassment"],
  ["scheisse", "profanity"],
  ["arschloch", "harassment"],
  ["hurensohn", "harassment"],
  ["fotze", "profanity"],
  ["wichser", "harassment"],
  ["schlampe", "harassment"],
  ["puttana", "harassment"],
  ["stronzo", "harassment"],
  ["cazzo", "profanity"],
  ["orospu", "harassment"],
  ["siktir", "profanity"],
  ["kurwa", "profanity"],
  ["pierdole", "profanity"],
  ["blyat", "profanity"],
  ["suka", "harassment"],
  ["pizdec", "profanity"],
  ["nahui", "profanity"],
  ["bangsat", "harassment"],
  ["memek", "nsfw"],
  ["kontol", "nsfw"],
]);

// Note: "mc" and "bc" can be legitimate educational acronyms ("MCQs", "BC", "B.C."), so only block unambiguous full words:
const AMBIGUOUS_SHORT_TOKENS = new Set(["mc", "bc", "bkc", "poori"]);

// Non-Latin script abuse / profanity terms (substring matched on NFKC-normalized text)
const NON_LATIN_TERMS: Array<{ term: string; category: string }> = [
  // Hindi / Devanagari
  { term: "मादरचोद", category: "harassment" },
  { term: "भेनचोद", category: "harassment" },
  { term: "बहनचोद", category: "harassment" },
  { term: "चूतिया", category: "harassment" },
  { term: "भोसड़ी", category: "harassment" },
  { term: "भोसडी", category: "harassment" },
  { term: "हरामी", category: "harassment" },
  { term: "गांडू", category: "profanity" },
  { term: "रंडी", category: "harassment" },
  { term: "लौड़ा", category: "profanity" },
  // Tamil
  { term: "தேவிடியா", category: "harassment" },
  { term: "புண்டை", category: "profanity" },
  { term: "ஓத்தா", category: "profanity" },
  { term: "ஊம்பு", category: "profanity" },
  { term: "கூதி", category: "profanity" },
  { term: "சுண்ணி", category: "profanity" },
  { term: "சூத்து", category: "profanity" },
  // Telugu
  { term: "లంజకొడకా", category: "harassment" },
  { term: "లంజ", category: "harassment" },
  { term: "పూకా", category: "profanity" },
  { term: "మొడ్డ", category: "profanity" },
  { term: "దెంగు", category: "profanity" },
  // Malayalam
  { term: "മൈരേ", category: "profanity" },
  { term: "തയോളി", category: "harassment" },
  { term: "പൂറി", category: "profanity" },
  { term: "കുന്ന", category: "profanity" },
  // Kannada
  { term: "ಸೂಳೆ", category: "harassment" },
  { term: "ಬೋಳಿಮಗ", category: "harassment" },
  { term: "ತುಣ್ಣೆ", category: "profanity" },
  // Bengali
  { term: "খানকি", category: "harassment" },
  { term: "মাগী", category: "harassment" },
  { term: "বোকচোদা", category: "harassment" },
  { term: "চোদা", category: "profanity" },
  // Arabic / Urdu
  { term: "شرموطة", category: "harassment" },
  { term: "قحبة", category: "harassment" },
  { term: "عاهرة", category: "harassment" },
  { term: "حرامی", category: "harassment" },
  { term: "کمینہ", category: "harassment" },
  // Cyrillic / Russian
  { term: "блять", category: "profanity" },
  { term: "блядь", category: "profanity" },
  { term: "сука", category: "harassment" },
  { term: "пиздец", category: "profanity" },
  { term: "нахуй", category: "profanity" },
  { term: "ебать", category: "profanity" },
  { term: "ублюдок", category: "harassment" },
  // Chinese / Japanese / Korean
  { term: "傻逼", category: "harassment" },
  { term: "婊子", category: "harassment" },
  { term: "去死", category: "threats" },
  { term: "くそ", category: "profanity" },
  { term: "ファック", category: "profanity" },
  { term: "씨발", category: "profanity" },
  { term: "개새끼", category: "harassment" },
  { term: "병신", category: "hate_speech" },
  { term: "지랄", category: "profanity" },
];

function normalizeLeetToken(token: string): string {
  return token
    .toLowerCase()
    .replace(/0/g, "o")
    .replace(/1/g, "i")
    .replace(/3/g, "e")
    .replace(/4/g, "a")
    .replace(/5/g, "s")
    .replace(/7/g, "t")
    .replace(/@/g, "a")
    .replace(/\$/g, "s")
    .replace(/!/g, "i");
}

function collapseRepeatedLetters(token: string): string {
  // Collapse 3+ repeated letters (e.g. "fuuuuck" -> "fuck", "shiiiit" -> "shit")
  return token.replace(/([a-z])\1{2,}/g, "$1");
}

function formatCategoryLabel(categories: string[]): string {
  const labels: Record<string, string> = {
    profanity: "profanity or masked swear words",
    harassment: "harassment or abusive language",
    threats: "threatening or harmful language",
    hate_speech: "hate speech or slurs",
    nsfw: "inappropriate or explicit content",
  };
  const unique = Array.from(new Set(categories)).map((c) => labels[c] ?? c);
  return unique.join(", ");
}

export function checkTextSafety(rawInput: string | null | undefined): ContentSafetyResult {
  const original = String(rawInput ?? "");
  if (!original.trim()) {
    return { safe: true, reason: null, categories: [], matchedSnippet: null };
  }

  const cleaned = original.normalize("NFKC").replace(ZERO_WIDTH_RE, "");
  const lower = cleaned.toLowerCase();
  const categories = new Set<string>();
  let matchedSnippet: string | null = null;

  // 1. Multi-word abusive / threatening / NSFW phrases
  for (const entry of UNSAFE_PHRASES) {
    const idx = lower.indexOf(entry.phrase);
    if (idx !== -1) {
      categories.add(entry.category);
      matchedSnippet = matchedSnippet ?? cleaned.slice(idx, idx + entry.phrase.length);
    }
  }

  // 2. Obfuscated / masked profanity (e.g. "FU** OFF", "f*ck", "b!tch", "sh*t", "a$$")
  for (const { re, category } of OBFUSCATED_PATTERNS) {
    const m = re.exec(cleaned);
    if (m && m[0]) {
      categories.add(category);
      matchedSnippet = matchedSnippet ?? m[0];
    }
  }

  // 3. Spaced-out single-letter obfuscation (e.g., "f u c k", "b i t c h", "s h i t")
  const deSpaced = lower.replace(/\b([a-z])(?:\s+([a-z])){2,}\b/g, (whole) =>
    whole.replace(/\s+/g, ""),
  );

  // 4. Whole-word scan across Latin + transliterated tokens
  const tokenMatches = deSpaced.match(/[a-z0-9@$!]+/gi) ?? [];
  for (const rawTok of tokenMatches) {
    const low = rawTok.toLowerCase();
    if (AMBIGUOUS_SHORT_TOKENS.has(low)) continue;

    // Pure numbers or normal alphanumeric codes shouldn't trigger leetspeak check
    const hasAlpha = /[a-z]/i.test(low);
    if (!hasAlpha) continue;

    const candidates = new Set<string>([
      low,
      collapseRepeatedLetters(low),
      normalizeLeetToken(low),
      collapseRepeatedLetters(normalizeLeetToken(low)),
    ]);

    for (const cand of candidates) {
      if (AMBIGUOUS_SHORT_TOKENS.has(cand)) continue;
      const hitCategory = LATIN_WORD_SET.get(cand);
      if (hitCategory) {
        categories.add(hitCategory);
        matchedSnippet = matchedSnippet ?? rawTok;
        break;
      }
    }
  }

  // 5. Non-Latin multilingual abuse terms
  for (const { term, category } of NON_LATIN_TERMS) {
    if (lower.includes(term)) {
      categories.add(category);
      matchedSnippet = matchedSnippet ?? term;
    }
  }

  if (categories.size === 0) {
    return { safe: true, reason: null, categories: [], matchedSnippet: null };
  }

  const catList = Array.from(categories);
  return {
    safe: false,
    categories: catList,
    matchedSnippet,
    reason: `Detected ${formatCategoryLabel(catList)}. Remove or rewrite the flagged text before sending.`,
  };
}
