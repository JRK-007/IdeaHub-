// Pure deterministic 100-point Resume Rubric & Writing Originality Hints.
// Shared between Deno edge functions and the Vite React client so both
// use the exact same weights, criteria labels, and data types.

export const RESUME_RUBRIC_VERSION = "v1.0";

export type RubricCriterionKey =
  | "readable_text"
  | "contact_details"
  | "standard_sections"
  | "dates"
  | "action_verbs"
  | "measurable_results"
  | "length"
  | "links"
  | "keyword_match";

export interface ResumeRubricSpecItem {
  key: RubricCriterionKey;
  label: string;
  maxPoints: number;
  ruleSummary: string;
}

// Fixed 100-point rubric weights (sum = 100).
export const RESUME_RUBRIC_SPEC: ResumeRubricSpecItem[] = [
  {
    key: "readable_text",
    label: "Readable text",
    maxPoints: 10,
    ruleSummary: "Selectable, clean characters extracted directly from the PDF or DOCX.",
  },
  {
    key: "contact_details",
    label: "Contact details",
    maxPoints: 10,
    ruleSummary: "Email address (5 pts) plus phone number or city/location (5 pts).",
  },
  {
    key: "standard_sections",
    label: "Standard sections",
    maxPoints: 12,
    ruleSummary: "Clear headings for Education, Experience/Work, Skills, and Projects/Summary (3 pts each).",
  },
  {
    key: "dates",
    label: "Dates & timeline",
    maxPoints: 10,
    ruleSummary: "Consistent years/month-year ranges (2+ distinct date markers = 10 pts, 1 = 5 pts).",
  },
  {
    key: "action_verbs",
    label: "Action verbs",
    maxPoints: 12,
    ruleSummary: "Distinct strong action verbs driving bullets (scaled from 0 to 8+ distinct verbs).",
  },
  {
    key: "measurable_results",
    label: "Measurable results",
    maxPoints: 14,
    ruleSummary: "Bullets with quantified impact such as %, latency, scale, counts, or savings (0 to 4+ lines).",
  },
  {
    key: "length",
    label: "Length",
    maxPoints: 10,
    ruleSummary: "Concise word count between 220 and 950 words (full 10 pts; shorter/longer scaled).",
  },
  {
    key: "links",
    label: "Links",
    maxPoints: 8,
    ruleSummary: "Working URLs or embedded hyperlinks (GitHub, LinkedIn, portfolio; 2+ = 8 pts, 1 = 5 pts).",
  },
  {
    key: "keyword_match",
    label: "Job description match",
    maxPoints: 14,
    ruleSummary: "Exact normalized keyword overlap with the job description you paste (0/14 if none pasted).",
  },
];

export type RubricStatus = "full" | "partial" | "missing";

export interface ResumeRubricItemResult {
  key: RubricCriterionKey;
  label: string;
  earnedPoints: number;
  maxPoints: number;
  status: RubricStatus;
  finding: string;
  whyLost: string | null;
  howToFix: string | null;
  exampleLine: string | null;
  matchedDetails: string[];
  missingDetails: string[];
}

export interface WritingOriginalityHint {
  id: string;
  category: "cliche" | "repeated_phrase" | "generic_phrase";
  phrase: string;
  occurrences: number;
  snippet: string;
  suggestion: string;
}

export interface ResumeAiComments {
  overview: string;
  priorities: string[];
  roleFitNotes: string;
  generatedAt: string;
}

export interface ResumeReportResult {
  id?: string;
  resumeUrl: string | null;
  fileName: string | null;
  fileSha256: string;
  jobDescription: string;
  totalScore: number;
  rubricVersion: string;
  wordCount: number;
  rubricBreakdown: ResumeRubricItemResult[];
  originalityHints: WritingOriginalityHint[];
  aiComments: ResumeAiComments | null;
  updatedAt?: string;
}

const ACTION_VERBS = [
  "accelerated",
  "achieved",
  "administered",
  "analyzed",
  "architected",
  "automated",
  "benchmarked",
  "built",
  "calibrated",
  "collaborated",
  "compiled",
  "configured",
  "consolidated",
  "constructed",
  "coordinated",
  "created",
  "debugged",
  "decreased",
  "delivered",
  "deployed",
  "designed",
  "developed",
  "diagnosed",
  "documented",
  "doubled",
  "eliminated",
  "engineered",
  "enhanced",
  "established",
  "evaluated",
  "executed",
  "expanded",
  "fabricated",
  "facilitated",
  "formulated",
  "generated",
  "implemented",
  "improved",
  "increased",
  "integrated",
  "launched",
  "led",
  "maintained",
  "managed",
  "mentored",
  "migrated",
  "modeled",
  "modernized",
  "monitored",
  "negotiated",
  "optimized",
  "orchestrated",
  "organized",
  "overhauled",
  "performed",
  "pioneered",
  "planned",
  "presented",
  "programmed",
  "prototyped",
  "published",
  "reduced",
  "refactored",
  "reengineered",
  "resolved",
  "restructured",
  "scaled",
  "shipped",
  "simplified",
  "simulated",
  "solved",
  "standardized",
  "streamlined",
  "structured",
  "supervised",
  "tested",
  "trained",
  "transformed",
  "troubleshot",
  "tuned",
  "upgraded",
  "validated",
  "verified",
];

const JD_STOPWORDS = new Set([
  "a", "about", "above", "across", "after", "all", "also", "am", "an", "and", "any", "are",
  "as", "at", "be", "because", "been", "being", "below", "between", "both", "but", "by",
  "can", "candidate", "candidates", "company", "role", "position", "job", "description",
  "could", "day", "days", "degree", "demonstrated", "desired", "did", "do", "does", "doing",
  "each", "either", "ensure", "etc", "every", "excellent", "experience", "experienced",
  "familiar", "familiarity", "for", "from", "good", "great", "had", "has", "have", "having",
  "he", "her", "here", "high", "his", "how", "ideal", "if", "in", "including", "into", "is",
  "it", "its", "join", "just", "key", "knowledge", "looking", "may", "member", "more",
  "most", "must", "need", "new", "nice", "no", "not", "of", "on", "one", "only", "or",
  "other", "our", "out", "over", "own", "part", "per", "plus", "preferred", "qualifications",
  "required", "requirements", "responsibilities", "responsibility", "responsible", "same",
  "seeking", "she", "should", "skills", "some", "strong", "such", "team", "teams", "than",
  "that", "the", "their", "them", "then", "there", "these", "they", "this", "those",
  "through", "to", "too", "under", "understanding", "up", "use", "using", "very", "want",
  "was", "we", "well", "were", "what", "when", "where", "which", "while", "who", "will",
  "with", "within", "work", "working", "would", "year", "years", "you", "your",
]);

function cleanLines(text: string): string[] {
  return text
    .split(/\r?\n+/)
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter((line) => line.length > 0);
}

function stripUrlsAndPhonesForMetrics(line: string): string {
  return line
    .replace(/https?:\/\/\S+/gi, " ")
    .replace(/\bwww\.\S+/gi, " ")
    .replace(/\b(?:\+?\d[\d\s\-().]{7,}\d)\b/g, " ")
    .replace(/\b(?:19|20)\d{2}\b/g, " ");
}

function truncateLine(line: string, maxLen = 140): string {
  const clean = line.replace(/\s+/g, " ").trim();
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, maxLen - 1)}…`;
}

function pickCandidateBulletLine(lines: string[], fallback: string): string {
  const bullet = lines.find(
    (l) =>
      (/^[•\-–*]/.test(l) || l.split(/\s+/).length >= 5) &&
      l.length >= 24 &&
      l.length <= 220 &&
      !/@/.test(l) &&
      !/^https?:\/\//i.test(l),
  );
  if (!bullet) return fallback;
  return bullet.replace(/^[•\-–*]\s*/, "").trim();
}

function normalizeToken(token: string): string {
  return token.toLowerCase().replace(/^[^a-z0-9+#.]+|[^a-z0-9+#.]+$/g, "");
}

function extractTechAndDomainTokens(text: string): string[] {
  const rawTokens = text.toLowerCase().split(/[\s,;/|()[\]{}:"'<>!?]+/);
  const out: string[] = [];
  for (const raw of rawTokens) {
    const clean = normalizeToken(raw).replace(/\.$/, "");
    if (!clean) continue;
    if (clean.length < 2 && clean !== "c" && clean !== "r") continue;
    if (/^\d+$/.test(clean)) continue;
    if (JD_STOPWORDS.has(clean)) continue;
    out.push(clean);
  }
  return out;
}

function buildTargetJobKeywords(jobDescription: string): string[] {
  const tokens = extractTechAndDomainTokens(jobDescription);
  const freq = new Map<string, number>();
  for (const t of tokens) {
    freq.set(t, (freq.get(t) ?? 0) + 1);
  }

  // Add meaningful consecutive two-word phrases when frequency >= 1 and both words are valid
  const words = jobDescription
    .toLowerCase()
    .split(/[^a-z0-9+#.]+/)
    .map((w) => normalizeToken(w))
    .filter((w) => w.length >= 2);
  for (let i = 0; i < words.length - 1; i++) {
    const a = words[i];
    const b = words[i + 1];
    if (!a || !b || JD_STOPWORDS.has(a) || JD_STOPWORDS.has(b)) continue;
    const bigram = `${a} ${b}`;
    if (bigram.length >= 6) {
      freq.set(bigram, (freq.get(bigram) ?? 0) + 1);
    }
  }

  return [...freq.entries()]
    .sort((a, b) => {
      if (b[1] !== a[1]) return b[1] - a[1];
      if (b[0].length !== a[0].length) return b[0].length - a[0].length;
      return a[0].localeCompare(b[0]);
    })
    .slice(0, 30)
    .map(([kw]) => kw);
}

export function extractOriginalityHints(text: string): WritingOriginalityHint[] {
  const hints: WritingOriginalityHint[] = [];
  const lower = text.toLowerCase();
  const lines = cleanLines(text);

  // 1. Overused clichés & vague self-descriptions
  const clicheCatalog: Array<{ phrase: string; suggestion: string }> = [
    {
      phrase: "hardworking",
      suggestion: "Replace with a concrete deliverable or consistent workload example from your resume.",
    },
    {
      phrase: "team player",
      suggestion: "State the team size or cross-functional group you collaborated with and what you shipped.",
    },
    {
      phrase: "fast learner",
      suggestion: "Show a tool or technology you picked up and applied to a real project instead.",
    },
    {
      phrase: "quick learner",
      suggestion: "Show a tool or technology you picked up and applied to a real project instead.",
    },
    {
      phrase: "detail-oriented",
      suggestion: "Show QA checks, test coverage, code reviews, or accuracy checks you ran.",
    },
    {
      phrase: "detail oriented",
      suggestion: "Show QA checks, test coverage, code reviews, or accuracy checks you ran.",
    },
    {
      phrase: "self-starter",
      suggestion: "Mention an initiative, project, or automation you started on your own.",
    },
    {
      phrase: "results-driven",
      suggestion: "Let a real outcome or metric in your bullet prove the result directly.",
    },
    {
      phrase: "passionate about",
      suggestion: "Replace with specific projects, coursework, or contributions in that domain.",
    },
    {
      phrase: "think outside the box",
      suggestion: "Describe the concrete design trade-off or workaround you implemented.",
    },
    {
      phrase: "go-getter",
      suggestion: "Use direct action verbs and specific accomplishments instead of labels.",
    },
  ];

  for (const item of clicheCatalog) {
    const escaped = item.phrase.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const re = new RegExp(`\\b${escaped}\\b`, "gi");
    const matches = [...lower.matchAll(re)];
    if (matches.length > 0) {
      const sampleLine =
        lines.find((l) => l.toLowerCase().includes(item.phrase)) ?? item.phrase;
      hints.push({
        id: `cliche:${item.phrase}`,
        category: "cliche",
        phrase: item.phrase,
        occurrences: matches.length,
        snippet: truncateLine(sampleLine, 120),
        suggestion: item.suggestion,
      });
    }
  }

  // 2. Generic / passive filler openers
  const genericPhrases: Array<{ phrase: string; suggestion: string }> = [
    {
      phrase: "responsible for",
      suggestion: "Start with the specific action you performed (e.g., Built, Designed, Maintained) rather than 'Responsible for'.",
    },
    {
      phrase: "duties included",
      suggestion: "Replace 'Duties included' with direct action bullets describing what you produced.",
    },
    {
      phrase: "worked on",
      suggestion: "Specify your exact role—did you build, refactor, test, design, or deploy it?",
    },
    {
      phrase: "helped with",
      suggestion: "State the concrete component or task you delivered instead of 'Helped with'.",
    },
    {
      phrase: "assisted in",
      suggestion: "Clarify your direct contribution inside the collaboration.",
    },
    {
      phrase: "tasked with",
      suggestion: "Lead directly with the verb describing the work you completed.",
    },
  ];

  for (const item of genericPhrases) {
    const escaped = item.phrase.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const re = new RegExp(`\\b${escaped}\\b`, "gi");
    const matches = [...lower.matchAll(re)];
    if (matches.length > 0) {
      const sampleLine =
        lines.find((l) => l.toLowerCase().includes(item.phrase)) ?? item.phrase;
      hints.push({
        id: `generic:${item.phrase}`,
        category: "generic_phrase",
        phrase: item.phrase,
        occurrences: matches.length,
        snippet: truncateLine(sampleLine, 120),
        suggestion: item.suggestion,
      });
    }
  }

  // 3. Repeated line starters (>= 3 content lines starting with the same word)
  const starterCounts = new Map<string, { count: number; sample: string }>();
  for (const line of lines) {
    const stripped = line.replace(/^[•\-–*\d.)\s]+/, "").trim();
    if (stripped.split(/\s+/).length < 4) continue;
    const firstWordMatch = stripped.match(/^([A-Za-z]{3,})\b/);
    if (!firstWordMatch) continue;
    const w = firstWordMatch[1].toLowerCase();
    const existing = starterCounts.get(w);
    if (existing) {
      existing.count += 1;
    } else {
      starterCounts.set(w, { count: 1, sample: stripped });
    }
  }

  for (const [word, info] of [...starterCounts.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
    if (info.count >= 3) {
      hints.push({
        id: `repeat_starter:${word}`,
        category: "repeated_phrase",
        phrase: `Starts with "${word}" (${info.count} times)`,
        occurrences: info.count,
        snippet: truncateLine(info.sample, 120),
        suggestion: `Vary your sentence starters across bullets so "${word}" does not repeat ${info.count} times.`,
      });
    }
  }

  return hints.slice(0, 15);
}

export function computeDeterministicResumeReport(input: {
  text: string;
  embeddedLinks: string[];
  jobDescription?: string;
  fileSha256: string;
  fileName?: string | null;
  resumeUrl?: string | null;
}): ResumeReportResult {
  const rawText = (input.text || "").split(String.fromCharCode(0)).join(" ").trim();
  const jd = (input.jobDescription || "").trim().slice(0, 8000);
  const lines = cleanLines(rawText);
  const lowerText = rawText.toLowerCase();
  const words = rawText ? rawText.split(/\s+/).filter(Boolean) : [];
  const wordCount = words.length;
  const candidateLine = pickCandidateBulletLine(
    lines,
    "Developed a [project or feature name] using [your tools]",
  );

  // 1. Readable text (10 pts)
  const alphaNumMatches = rawText.match(/[A-Za-z0-9]/g) ?? [];
  const alphaNumCount = alphaNumMatches.length;
  const printableRatio = rawText.length > 0 ? alphaNumCount / rawText.replace(/\s+/g, "").length : 0;
  let readablePts = 0;
  let readableStatus: RubricStatus = "missing";
  let readableFinding = "";
  let readableWhy: string | null = null;
  let readableFix: string | null = null;
  let readableExample: string | null = null;

  if (alphaNumCount >= 80 && printableRatio >= 0.55) {
    readablePts = 10;
    readableStatus = "full";
    readableFinding = `${wordCount} readable words extracted cleanly (${alphaNumCount} alphanumeric characters).`;
  } else if (alphaNumCount >= 25 && printableRatio >= 0.35) {
    readablePts = 4;
    readableStatus = "partial";
    readableFinding = `Only limited selectable text could be read (${alphaNumCount} characters).`;
    readableWhy = "Part of the file appears non-selectable, image-based, or uses custom font encoding.";
    readableFix = "Re-export your resume directly from Google Docs, Word, or LaTeX as a selectable text PDF or DOCX.";
    readableExample = "File -> Download -> PDF Document (.pdf) or Microsoft Word (.docx) rather than scanning or screenshotting.";
  } else {
    readablePts = 0;
    readableStatus = "missing";
    readableFinding = "No selectable text could be extracted from this file.";
    readableWhy = "The uploaded PDF appears to be scanned/image-only or uses unsupported encoding, so text readers cannot read it.";
    readableFix = "Export a text-based PDF or DOCX directly from your editor instead of an image scan.";
    readableExample = "Export directly from Word, Google Docs, Figma text PDF, or Overleaf/LaTeX so text stays selectable.";
  }

  // 2. Contact details (10 pts)
  const emailMatch = rawText.match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/);
  const phoneMatch = rawText.match(/(?:\+?\d{1,3}[\s.-]?)?(?:\(?\d{3,5}\)?[\s.-]?)?\d{3,5}[\s.-]?\d{4}/);
  const locationCue = /\b(?:india|usa|uk|canada|germany|singapore|bengaluru|bangalore|hyderabad|pune|mumbai|delhi|chennai|noida|gurgaon|kolkata|remote|california|new york|texas|london|berlin|toronto|[A-Z][a-z]+,\s*[A-Z]{2})\b/i.test(
    rawText,
  );
  const hasEmail = Boolean(emailMatch);
  const hasPhoneOrLocation = Boolean(phoneMatch) || locationCue;
  const contactPts = (hasEmail ? 5 : 0) + (hasPhoneOrLocation ? 5 : 0);
  const contactMatched = [
    ...(emailMatch ? [`Email: ${emailMatch[0]}`] : []),
    ...(phoneMatch ? ["Phone number found"] : locationCue ? ["Location found"] : []),
  ];
  const contactMissing = [
    ...(!hasEmail ? ["Email address"] : []),
    ...(!hasPhoneOrLocation ? ["Phone number or city/location"] : []),
  ];

  // 3. Standard sections (12 pts: 3 pts x 4 buckets)
  const sectionBuckets: Array<{ label: string; patterns: RegExp }> = [
    { label: "Education", patterns: /\b(?:education|academic background|academics|qualifications)\b/i },
    { label: "Experience", patterns: /\b(?:experience|work history|employment|internships?)\b/i },
    { label: "Skills", patterns: /\b(?:skills|technical skills|core competencies|technologies|tech stack)\b/i },
    { label: "Projects / Summary", patterns: /\b(?:projects|personal projects|summary|profile|objective)\b/i },
  ];
  const matchedSections = sectionBuckets.filter((b) => b.patterns.test(rawText)).map((b) => b.label);
  const missingSections = sectionBuckets.filter((b) => !b.patterns.test(rawText)).map((b) => b.label);
  const sectionsPts = Math.min(12, matchedSections.length * 3);

  // 4. Dates & timeline (10 pts)
  const dateMatches = new Set<string>();
  for (const m of rawText.matchAll(/\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*[\s.,'-]+(?:19|20)\d{2}\b/gi)) {
    dateMatches.add(m[0].toLowerCase().trim());
  }
  for (const m of rawText.matchAll(/\b(?:19|20)\d{2}\s*(?:-|–|—|to)\s*(?:(?:19|20)\d{2}|present|current|ongoing)\b/gi)) {
    dateMatches.add(m[0].toLowerCase().trim());
  }
  for (const m of rawText.matchAll(/\b(?:0?[1-9]|1[0-2])\/(?:19|20)\d{2}\b/g)) {
    dateMatches.add(m[0]);
  }
  for (const m of rawText.matchAll(/\b(?:19|20)\d{2}\b/g)) {
    dateMatches.add(m[0]);
  }
  const dateCount = dateMatches.size;
  const datesPts = dateCount >= 2 ? 10 : dateCount === 1 ? 5 : 0;

  // 5. Action verbs (12 pts)
  const matchedVerbs: string[] = [];
  for (const verb of ACTION_VERBS) {
    const re = new RegExp(`\\b${verb}\\b`, "i");
    if (re.test(lowerText)) {
      matchedVerbs.push(verb);
    }
  }
  const verbCount = matchedVerbs.length;
  const verbsPts =
    verbCount >= 8 ? 12 :
    verbCount >= 5 ? 9 :
    verbCount >= 3 ? 6 :
    verbCount >= 1 ? 3 : 0;

  // 6. Measurable results (14 pts)
  const metricLineMatches: string[] = [];
  const metricPatterns = [
    /\b\d+(?:\.\d+)?\s*%/,
    /\b\d+(?:\.\d+)?\s*x\b/i,
    /[$₹€£]\s*\d[\d,.]*/,
    /\b\d[\d,]*\s*\+?\s*(?:users|students|customers|clients|requests|queries|ms|sec|seconds|minutes|hours|hrs|days|weeks|months|projects|members|teams|tickets|bugs|endpoints|models|records|rows|pages|fps|khz|mhz|kb|mb|gb)\b/i,
    /\b(?:reduced|decreased|cut|saved|increased|improved|boosted|grew|scaled)\b[^.\n]{0,40}\b\d+/i,
    /\btop\s+\d+(?:\s*%)?/i,
  ];
  for (const line of lines) {
    const cleaned = stripUrlsAndPhonesForMetrics(line);
    if (metricPatterns.some((re) => re.test(cleaned))) {
      metricLineMatches.push(truncateLine(line, 90));
    }
  }
  const metricCount = metricLineMatches.length;
  const measurablePts =
    metricCount >= 4 ? 14 :
    metricCount === 3 ? 11 :
    metricCount === 2 ? 8 :
    metricCount === 1 ? 4 : 0;

  // 7. Length (10 pts)
  let lengthPts = 0;
  if (wordCount >= 220 && wordCount <= 950) lengthPts = 10;
  else if ((wordCount >= 140 && wordCount < 220) || (wordCount > 950 && wordCount <= 1250)) lengthPts = 6;
  else if (wordCount >= 40) lengthPts = 2;
  else lengthPts = 0;

  // 8. Links (8 pts)
  const visibleUrls = [...rawText.matchAll(/\b(?:https?:\/\/|www\.)[^\s<>()]+/gi)].map((m) =>
    m[0].replace(/[.,;)]+$/, ""),
  );
  const domainShorthandUrls = [...rawText.matchAll(/\b(?:github\.com|linkedin\.com|gitlab\.com|leetcode\.com|behance\.net|dribbble\.com)\/[A-Za-z0-9_.\-/?=&%]+/gi)].map(
    (m) => `https://${m[0].replace(/[.,;)]+$/, "")}`,
  );
  const normalizedLinks = new Set<string>();
  for (const link of [...input.embeddedLinks, ...visibleUrls, ...domainShorthandUrls]) {
    const trimmed = (link || "").trim();
    if (!trimmed || trimmed.startsWith("mailto:") || trimmed.startsWith("tel:")) continue;
    const canonical = trimmed
      .replace(/^https?:\/\//i, "")
      .replace(/^www\./i, "")
      .replace(/\/+$/, "")
      .toLowerCase();
    if (canonical.includes(".")) {
      normalizedLinks.add(canonical);
    }
  }
  const uniqueLinks = [...normalizedLinks].slice(0, 10);
  const linksPts = uniqueLinks.length >= 2 ? 8 : uniqueLinks.length === 1 ? 5 : 0;

  // 9. Keyword match against pasted JD (14 pts)
  let keywordPts = 0;
  let targetKeywords: string[] = [];
  const matchedKeywords: string[] = [];
  const missingKeywords: string[] = [];
  const normalizedDocSearchSpace = `${lowerText} ${uniqueLinks.join(" ")}`.replace(/\s+/g, " ");

  if (jd.length >= 20) {
    targetKeywords = buildTargetJobKeywords(jd);
    for (const kw of targetKeywords) {
      const escaped = kw.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const re = kw.includes(" ")
        ? new RegExp(`\\b${escaped}\\b`, "i")
        : new RegExp(`(?:^|[^a-z0-9+#.])${escaped}(?:$|[^a-z0-9+#.])`, "i");
      if (re.test(normalizedDocSearchSpace)) {
        matchedKeywords.push(kw);
      } else {
        missingKeywords.push(kw);
      }
    }
    if (targetKeywords.length > 0) {
      keywordPts = Math.round((matchedKeywords.length / targetKeywords.length) * 14);
      keywordPts = Math.max(0, Math.min(14, keywordPts));
    }
  }

  const weakLineExampleBase = lines.find(
    (l) => /\b(worked on|helped with|responsible for|assisted in|created|built|made)\b/i.test(l) && l.length >= 20,
  ) ?? candidateLine;

  const breakdown: ResumeRubricItemResult[] = [
    {
      key: "readable_text",
      label: "Readable text",
      earnedPoints: readablePts,
      maxPoints: 10,
      status: readableStatus,
      finding: readableFinding,
      whyLost: readableWhy,
      howToFix: readableFix,
      exampleLine: readableExample,
      matchedDetails: readablePts > 0 ? [`${wordCount} words extracted`] : [],
      missingDetails: readablePts < 10 ? ["Clean selectable text layer"] : [],
    },
    {
      key: "contact_details",
      label: "Contact details",
      earnedPoints: contactPts,
      maxPoints: 10,
      status: contactPts === 10 ? "full" : contactPts > 0 ? "partial" : "missing",
      finding:
        contactPts === 10
          ? "Email plus phone or location details are clearly present."
          : `Missing: ${contactMissing.join(" and ")}.`,
      whyLost:
        contactPts < 10
          ? `Lost ${10 - contactPts} pts because ${contactMissing.join(" and ").toLowerCase()} could not be detected in the selectable text.`
          : null,
      howToFix:
        contactPts < 10
          ? `Place your ${contactMissing.join(" and ").toLowerCase()} in plain text in the top header (not inside an image).`
          : null,
      exampleLine:
        contactPts < 10
          ? "[Your Full Name] | [your.email@example.com] | [+XX XXXXX XXXXX] | [City, Country]"
          : null,
      matchedDetails: contactMatched,
      missingDetails: contactMissing,
    },
    {
      key: "standard_sections",
      label: "Standard sections",
      earnedPoints: sectionsPts,
      maxPoints: 12,
      status: sectionsPts === 12 ? "full" : sectionsPts > 0 ? "partial" : "missing",
      finding:
        matchedSections.length > 0
          ? `Detected ${matchedSections.length}/4 standard sections (${matchedSections.join(", ")}).`
          : "No standard section headings detected.",
      whyLost:
        sectionsPts < 12
          ? `Lost ${12 - sectionsPts} pts because these standard headings were not detected: ${missingSections.join(", ")}.`
          : null,
      howToFix:
        sectionsPts < 12
          ? `Add explicit headings (${missingSections.join(", ")}) on their own lines so both readers and parsers group your content properly.`
          : null,
      exampleLine:
        sectionsPts < 12
          ? `Add clear section headings such as: ${missingSections.join("  |  ")}`
          : null,
      matchedDetails: matchedSections,
      missingDetails: missingSections,
    },
    {
      key: "dates",
      label: "Dates & timeline",
      earnedPoints: datesPts,
      maxPoints: 10,
      status: datesPts === 10 ? "full" : datesPts > 0 ? "partial" : "missing",
      finding:
        dateCount >= 2
          ? `Detected ${dateCount} date markers across your timeline.`
          : dateCount === 1
            ? "Detected only 1 date marker across the resume."
            : "No years or month-year date ranges detected.",
      whyLost:
        datesPts < 10
          ? `Lost ${10 - datesPts} pts because fewer than 2 clear timeline dates/ranges were found.`
          : null,
      howToFix:
        datesPts < 10
          ? "Include consistent Month YYYY – Month YYYY (or Present) dates next to every degree, internship, or role."
          : null,
      exampleLine:
        datesPts < 10
          ? `${truncateLine(candidateLine, 70)} ([Month YYYY] – [Month YYYY or Present])`
          : null,
      matchedDetails: [...dateMatches].slice(0, 6),
      missingDetails: datesPts < 10 ? ["Consistent start/end dates on entries"] : [],
    },
    {
      key: "action_verbs",
      label: "Action verbs",
      earnedPoints: verbsPts,
      maxPoints: 12,
      status: verbsPts === 12 ? "full" : verbsPts > 0 ? "partial" : "missing",
      finding: `Detected ${verbCount} distinct strong action verbs (target: 8+ for full credit).`,
      whyLost:
        verbsPts < 12
          ? `Lost ${12 - verbsPts} pts because only ${verbCount} distinct strong action verbs appeared (full credit requires 8+).`
          : null,
      howToFix:
        verbsPts < 12
          ? "Start each project and work bullet with a specific past-tense verb showing what you owned (Built, Designed, Implemented, Automated, Tested)."
          : null,
      exampleLine:
        verbsPts < 12
          ? `Rewrite "${truncateLine(weakLineExampleBase, 75)}" -> "Implemented [specific module from this item] using [tools already listed]"`
          : null,
      matchedDetails: matchedVerbs.slice(0, 10),
      missingDetails: verbsPts < 12 ? [`Add ${Math.max(1, 8 - verbCount)} more distinct action verbs`] : [],
    },
    {
      key: "measurable_results",
      label: "Measurable results",
      earnedPoints: measurablePts,
      maxPoints: 14,
      status: measurablePts === 14 ? "full" : measurablePts > 0 ? "partial" : "missing",
      finding: `Detected ${metricCount} bullet/content lines with quantified results (target: 4+ for full credit).`,
      whyLost:
        measurablePts < 14
          ? `Lost ${14 - measurablePts} pts because only ${metricCount} line${metricCount === 1 ? "" : "s"} included concrete numbers, %, time, or scale metrics (full credit requires 4+).`
          : null,
      howToFix:
        measurablePts < 14
          ? "Add true, verifiable numbers you actually measured—such as response time, dataset size, test count, or users served—without inventing figures."
          : null,
      exampleLine:
        measurablePts < 14
          ? `Based on your line "${truncateLine(candidateLine, 68)}" -> "[Same action], supporting [actual count] users/items or cutting [metric] by [true %]"`
          : null,
      matchedDetails: metricLineMatches.slice(0, 5),
      missingDetails:
        measurablePts < 14
          ? [`Add verified metrics to ${Math.max(1, 4 - metricCount)} more bullets`]
          : [],
    },
    {
      key: "length",
      label: "Length",
      earnedPoints: lengthPts,
      maxPoints: 10,
      status: lengthPts === 10 ? "full" : lengthPts > 0 ? "partial" : "missing",
      finding: `Extracted ${wordCount} words (target range: 220–950 words).`,
      whyLost:
        lengthPts < 10
          ? wordCount < 220
            ? `Lost ${10 - lengthPts} pts because ${wordCount} words is brief (<220 words), leaving little evidence of your projects and skills.`
            : `Lost ${10 - lengthPts} pts because ${wordCount} words exceeds the concise 950-word target.`
          : null,
      howToFix:
        lengthPts < 10
          ? wordCount < 220
            ? "Expand your project and internship sections with 2–3 specific bullets each covering stack, scope, and verified results."
            : "Trim repetitive phrasing or older filler bullets so your strongest projects and roles stay within 1–2 concise pages."
          : null,
      exampleLine:
        lengthPts < 10
          ? wordCount < 220
            ? `Add 2 concrete bullets under an existing project or role: "Built [feature] with [stack]; verified [actual test/outcome]."`
            : `Tighten verbose sentences around "${truncateLine(candidateLine, 65)}" into a single crisp bullet.`
          : null,
      matchedDetails: [`${wordCount} words`],
      missingDetails: lengthPts < 10 ? ["Target 220–950 words"] : [],
    },
    {
      key: "links",
      label: "Links",
      earnedPoints: linksPts,
      maxPoints: 8,
      status: linksPts === 8 ? "full" : linksPts > 0 ? "partial" : "missing",
      finding:
        uniqueLinks.length > 0
          ? `Detected ${uniqueLinks.length} profile/project link${uniqueLinks.length === 1 ? "" : "s"}.`
          : "No clickable or plain-text GitHub, LinkedIn, or portfolio URLs detected.",
      whyLost:
        linksPts < 8
          ? `Lost ${8 - linksPts} pts because full credit requires at least 2 distinct professional or project URLs (e.g., GitHub + LinkedIn or live project).`
          : null,
      howToFix:
        linksPts < 8
          ? "Include full, clickable https:// links to your GitHub, LinkedIn, or portfolio in the header and next to projects."
          : null,
      exampleLine:
        linksPts < 8
          ? "https://github.com/[your-handle]  |  https://linkedin.com/in/[your-handle]"
          : null,
      matchedDetails: uniqueLinks.slice(0, 6),
      missingDetails: linksPts < 8 ? [`Add ${Math.max(1, 2 - uniqueLinks.length)} more working URL`] : [],
    },
    {
      key: "keyword_match",
      label: "Job description match",
      earnedPoints: keywordPts,
      maxPoints: 14,
      status: keywordPts === 14 ? "full" : keywordPts > 0 ? "partial" : "missing",
      finding:
        jd.length < 20
          ? "No job description pasted yet (0/14 without a target job description)."
          : `Matched ${matchedKeywords.length} of ${targetKeywords.length} key terms extracted from the pasted job description.`,
      whyLost:
        keywordPts < 14
          ? jd.length < 20
            ? "Lost 14 pts because no target job description was provided to measure keyword overlap."
            : `Lost ${14 - keywordPts} pts because ${missingKeywords.length} terms from the pasted job description did not appear in your resume text.`
          : null,
      howToFix:
        keywordPts < 14
          ? jd.length < 20
            ? "Paste a real job description above and refresh the report to measure exact keyword alignment."
            : "Where you genuinely have experience with a missing term from the job description, use that exact terminology in your Skills or project bullets."
          : null,
      exampleLine:
        keywordPts < 14
          ? jd.length < 20
            ? "Paste the Requirements / Skills section of the role you are applying to, then click Run Resume Report."
            : missingKeywords.length > 0
              ? `If you actually used "${missingKeywords.slice(0, 3).join(", ")}", mention it truthfully in your Skills line or project bullet.`
              : null
          : null,
      matchedDetails: matchedKeywords.slice(0, 15),
      missingDetails: missingKeywords.slice(0, 15),
    },
  ];

  const totalScore = breakdown.reduce((sum, item) => sum + item.earnedPoints, 0);
  const originalityHints = extractOriginalityHints(rawText);

  return {
    resumeUrl: input.resumeUrl ?? null,
    fileName: input.fileName ?? null,
    fileSha256: input.fileSha256,
    jobDescription: jd,
    totalScore,
    rubricVersion: RESUME_RUBRIC_VERSION,
    wordCount,
    rubricBreakdown: breakdown,
    originalityHints,
    aiComments: null,
  };
}
