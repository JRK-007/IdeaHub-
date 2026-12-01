export const QUIZ_CATEGORIES = [
  "Programming",
  "Engineering",
  "Science",
  "Mathematics",
  "Business & Finance",
  "Competitive Exams",
  "Career & Interviews",
  "General Knowledge",
] as const;

export const QUIZ_DIFFICULTIES = ["Beginner", "Intermediate", "Advanced"] as const;

export type QuizCategory = (typeof QUIZ_CATEGORIES)[number];
export type QuizDifficulty = (typeof QUIZ_DIFFICULTIES)[number];

export const AI_QUIZ_DISCLAIMER = "AI generated - may contain mistakes";
export const MAX_AI_QUIZ_FILE_BYTES = 10 * 1024 * 1024; // 10 MB
export const MIN_AI_QUIZ_QUESTIONS = 5;
export const MAX_AI_QUIZ_QUESTIONS = 30;

export function formatDuration(seconds: number | null | undefined): string {
  if (typeof seconds !== "number" || !Number.isFinite(seconds) || seconds < 0) return "—";
  const rounded = Math.round(seconds);
  const mins = Math.floor(rounded / 60);
  const secs = rounded % 60;
  if (mins === 0) return `${secs}s`;
  return `${mins}m ${String(secs).padStart(2, "0")}s`;
}

export interface RankableQuiz {
  title: string;
  description?: string | null;
  category: string;
  domain_tags?: string[] | null;
  source_label?: string | null;
}

const DOMAIN_RELATED: Record<string, string[]> = {
  programming: [
    "coding",
    "software",
    "web",
    "python",
    "javascript",
    "typescript",
    "react",
    "java",
    "c++",
    "rust",
    "algorithms",
    "data structures",
    "ai",
    "machine learning",
    "cybersecurity",
    "cloud",
    "devops",
    "database",
    "sql",
  ],
  engineering: [
    "embedded",
    "robotics",
    "electronics",
    "iot",
    "vlsi",
    "hardware",
    "signals",
    "mechanical",
    "civil",
    "electrical",
    "arduino",
    "esp32",
    "stm32",
    "pcb",
    "control",
  ],
  science: ["physics", "chemistry", "biology", "biotech", "astronomy", "research"],
  mathematics: [
    "maths",
    "math",
    "algebra",
    "calculus",
    "statistics",
    "probability",
    "linear algebra",
    "discrete",
  ],
  "business & finance": [
    "finance",
    "stock",
    "investment",
    "trading",
    "startup",
    "entrepreneur",
    "marketing",
    "accounting",
    "economics",
    "management",
    "commerce",
  ],
  "competitive exams": ["gate", "jee", "neet", "upsc", "cat", "gre", "aptitude", "reasoning"],
  "career & interviews": [
    "interview",
    "resume",
    "system design",
    "placement",
    "behavioral",
    "career",
  ],
};

const IGNORE_WORDS = new Set([
  "and",
  "the",
  "for",
  "with",
  "of",
  "in",
  "systems",
  "system",
  "engineering",
  "studies",
  "quiz",
]);

const cleanText = (value: string) =>
  ` ${value.toLowerCase().replace(/[^a-z0-9+#]+/g, " ").trim()} `;

const containsTerm = (text: string, term: string) =>
  text.includes(` ${term} `) || text.includes(` ${term}s `);

export function matchQuizToInterests(quiz: RankableQuiz, interests: string[]) {
  if (!interests.length) return { interestScore: 0, matchedInterests: [] as string[] };

  const title = cleanText(quiz.title);
  const category = cleanText(quiz.category);
  const body = cleanText(`${quiz.description ?? ""} ${quiz.source_label ?? ""}`);
  const tags = cleanText((quiz.domain_tags ?? []).join(" "));

  let interestScore = 0;
  const matchedInterests: string[] = [];

  for (const interest of interests) {
    const phrase = cleanText(interest).trim();
    if (!phrase) continue;
    let points = 0;

    if (containsTerm(title, phrase)) points += 6;
    if (containsTerm(category, phrase) || containsTerm(tags, phrase)) points += 5;
    if (containsTerm(body, phrase)) points += 4;

    if (!points) {
      for (const word of phrase.split(" ")) {
        if (word.length < 2 || IGNORE_WORDS.has(word)) continue;
        if (containsTerm(title, word) || containsTerm(category, word) || containsTerm(tags, word)) {
          points += 3;
        } else if (containsTerm(body, word)) {
          points += 2;
        }
      }
    }

    const related = DOMAIN_RELATED[quiz.category.toLowerCase()];
    if (related && related.some((term) => containsTerm(` ${phrase} `, term))) {
      points += 2;
    }

    if (points > 0) {
      interestScore += points;
      matchedInterests.push(interest.trim());
    }
  }

  return { interestScore, matchedInterests };
}

export function rankQuizzesByInterests<T extends RankableQuiz>(quizzes: T[], interests: string[]) {
  return quizzes
    .map((quiz) => ({
      ...quiz,
      ...matchQuizToInterests(quiz, interests),
    }))
    .sort((a, b) => b.interestScore - a.interestScore);
}

export function splitExplanationAndSource(explanation: string | null | undefined): {
  explanationText: string;
  sourceLine: string | null;
} {
  const raw = (explanation ?? "").trim();
  if (!raw) return { explanationText: "", sourceLine: null };

  const markerIndex = raw.lastIndexOf("\nSource:");
  if (markerIndex !== -1) {
    const main = raw.slice(0, markerIndex).trim();
    const src = raw.slice(markerIndex + "\nSource:".length).trim().replace(/^["']|["']$/g, "");
    return { explanationText: main, sourceLine: src || null };
  }

  if (raw.startsWith("Source:")) {
    return {
      explanationText: "",
      sourceLine: raw.slice("Source:".length).trim().replace(/^["']|["']$/g, "") || null,
    };
  }

  return { explanationText: raw, sourceLine: null };
}
