// Single source of truth for per-user daily AI limits.
// Keep pure TypeScript with no runtime-specific globals so both Deno edge
// functions and the Vite React client import the exact same values.

export type AiFeatureKey =
  | "chat"
  | "slides"
  | "resume_parse"
  | "expertise"
  | "quiz_generate"
  | "placement_mock"
  | "career_roadmap"
  | "interview_generate"
  | "interview_feedback"
  | "resume_report_ai";

export const AI_DAILY_LIMITS: Record<AiFeatureKey, number> = {
  chat: 20,
  slides: 3,
  resume_parse: 5,
  expertise: 15,
  quiz_generate: 5,
  placement_mock: 1,
  career_roadmap: 3,
  interview_generate: 5,
  interview_feedback: 15,
  resume_report_ai: 5,
};

export const AI_FEATURE_LABELS: Record<
  AiFeatureKey,
  { singular: string; plural: string }
> = {
  chat: { singular: "message", plural: "messages" },
  slides: { singular: "slide deck", plural: "slide decks" },
  resume_parse: { singular: "resume scan", plural: "resume scans" },
  expertise: { singular: "suggestion check", plural: "suggestion checks" },
  quiz_generate: { singular: "AI quiz", plural: "AI quizzes" },
  placement_mock: { singular: "mock test", plural: "mock tests" },
  career_roadmap: { singular: "personalized roadmap", plural: "personalized roadmaps" },
  interview_generate: { singular: "AI interview set", plural: "AI interview sets" },
  interview_feedback: { singular: "answer feedback", plural: "answer feedbacks" },
  resume_report_ai: { singular: "AI resume comment", plural: "AI resume comments" },
};

export interface AiQuotaStatus {
  feature: AiFeatureKey;
  used: number;
  limit: number;
  remaining: number;
  resetAt: string | null;
}

export function formatAiLimitReachedMessage(feature: AiFeatureKey): string {
  const limit = AI_DAILY_LIMITS[feature];
  const label = AI_FEATURE_LABELS[feature].plural;
  return `Daily limit reached (${limit}/${limit} ${label} used today). Your limit resets tomorrow.`;
}
