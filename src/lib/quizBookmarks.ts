import type { GradedQuestionResult } from "@/components/quizzes/QuizRunner";
import { splitExplanationAndSource } from "@/lib/quizzes";

export interface BookmarkedQuizQuestion {
  id: string;
  quizId: string;
  quizTitle: string;
  category: string;
  prompt: string;
  options: string[];
  correctIndex: number;
  explanation: string | null;
  savedAt: string;
}

function getStorageKey(userId?: string | null): string {
  return `ideahub_quiz_bookmarks_${userId || "anon"}`;
}

export function loadBookmarkedQuestions(userId?: string | null): BookmarkedQuizQuestion[] {
  try {
    const raw = localStorage.getItem(getStorageKey(userId));
    if (!raw) return [];
    const parsed = JSON.parse(raw) as BookmarkedQuizQuestion[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function toggleBookmarkedQuestion(
  userId: string | null | undefined,
  item: Omit<BookmarkedQuizQuestion, "savedAt">,
): { bookmarks: BookmarkedQuizQuestion[]; saved: boolean } {
  const current = loadBookmarkedQuestions(userId);
  const exists = current.some((b) => b.id === item.id);
  const next = exists
    ? current.filter((b) => b.id !== item.id)
    : [{ ...item, savedAt: new Date().toISOString() }, ...current].slice(0, 120);

  try {
    localStorage.setItem(getStorageKey(userId), JSON.stringify(next));
  } catch {
    // Ignore storage limits
  }
  return { bookmarks: next, saved: !exists };
}

export function loadMasteredMistakeIds(userId?: string | null): string[] {
  try {
    const raw = localStorage.getItem(`ideahub_quiz_mastered_${userId || "anon"}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as string[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveMasteredMistakeIds(userId: string | null | undefined, ids: string[]): void {
  try {
    localStorage.setItem(`ideahub_quiz_mastered_${userId || "anon"}`, JSON.stringify(ids.slice(0, 300)));
  } catch {
    // Ignore
  }
}

export function buildQuizStudyNotesText(
  title: string,
  scorePercent: number,
  results: GradedQuestionResult[],
): string {
  const lines: string[] = [
    `IdeaHub+ Quiz Revision & Mistake Sheet`,
    `Quiz: ${title}`,
    `Score: ${scorePercent}% (${results.filter((r) => r.isCorrect).length}/${results.length} correct)`,
    `Exported: ${new Date().toLocaleString()}`,
    `============================================================`,
    "",
  ];

  const missed = results.filter((r) => !r.isCorrect);
  if (missed.length > 0) {
    lines.push(`MISSED / REVIEW ITEMS (${missed.length}):`, "");
    missed.forEach((r, idx) => {
      const { explanationText, sourceLine } = splitExplanationAndSource(r.explanation);
      lines.push(`${idx + 1}. ${r.prompt}`);
      lines.push(
        `   Your answer: ${r.selectedIndex === -1 ? "Unanswered" : r.options[r.selectedIndex] ?? "—"}`,
      );
      lines.push(`   Correct answer: ${r.options[r.correctIndex] ?? "—"}`);
      if (explanationText) lines.push(`   Explanation: ${explanationText}`);
      if (sourceLine) lines.push(`   Source: "${sourceLine}"`);
      lines.push("");
    });
    lines.push(`============================================================`, "");
  }

  lines.push(`ALL QUESTIONS (${results.length}):`, "");
  results.forEach((r, idx) => {
    const { explanationText } = splitExplanationAndSource(r.explanation);
    lines.push(`Q${idx + 1}. ${r.prompt} [${r.isCorrect ? "Correct" : "Needs Review"}]`);
    lines.push(`   Correct Answer: ${r.options[r.correctIndex] ?? "—"}`);
    if (explanationText) lines.push(`   Why: ${explanationText}`);
    lines.push("");
  });

  return lines.join("\n");
}

export function triggerTextDownload(filename: string, content: string): void {
  const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
