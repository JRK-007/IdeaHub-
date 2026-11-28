export const CAREER_TRACKS = [
  "Software Engineering",
  "Data & AI",
  "Product & Design",
  "Cloud & DevOps",
  "Core Engineering",
  "Business & Finance",
  "Research & Academia",
] as const;

export const CAREER_LEVELS = ["Beginner", "Intermediate", "Advanced"] as const;

export const INTERVIEW_QUESTION_TYPES = [
  "Technical",
  "System Design",
  "Behavioral",
  "Case Study",
  "Problem Solving",
] as const;

export interface RoadmapStep {
  id: string;
  roadmap_id: string;
  position: number;
  title: string;
  description: string;
  estimated_hours: number | null;
  resource_label: string | null;
  resource_url: string | null;
}

export interface CareerRoadmap {
  id: string;
  title: string;
  summary: string;
  track: string;
  level: string;
  estimated_weeks: number | null;
  is_published: boolean;
  created_at: string;
  updated_at: string;
  steps: RoadmapStep[];
}

export interface InterviewQuestion {
  id: string;
  list_id: string;
  position: number;
  prompt: string;
  question_type: string;
  key_points: string | null;
  sample_answer: string;
}

export interface InterviewQuestionList {
  id: string;
  title: string;
  description: string;
  role_track: string;
  difficulty: string;
  is_published: boolean;
  created_at: string;
  updated_at: string;
  questions: InterviewQuestion[];
}

export function isSafeHttpUrl(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}
