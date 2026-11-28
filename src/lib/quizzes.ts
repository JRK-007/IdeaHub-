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

export function formatDuration(seconds: number | null | undefined): string {
  if (typeof seconds !== "number" || !Number.isFinite(seconds) || seconds < 0) return "—";
  const rounded = Math.round(seconds);
  const mins = Math.floor(rounded / 60);
  const secs = rounded % 60;
  if (mins === 0) return `${secs}s`;
  return `${mins}m ${String(secs).padStart(2, "0")}s`;
}
