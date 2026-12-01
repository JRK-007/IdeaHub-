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

export const CAREER_ROADMAP_DISCLAIMER =
  "Following a roadmap improves preparation, but it cannot guarantee an internship or job.";

export const UNVERIFIED_GUIDANCE_LABEL = "General guidance not source verified";

export const AI_INTERVIEW_PRACTICE_LABEL = "AI generated practice";

export const PERSONALIZED_INTERVIEW_CATEGORIES = ["Technical", "Project", "HR"] as const;

export const SUGGESTED_TARGET_ROLES = [
  "Software Engineer",
  "Backend Developer",
  "Frontend Developer",
  "Embedded Engineer",
  "Data Analyst",
  "Cloud Engineer",
  "Machine Learning Engineer",
  "Product Designer",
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
  difficulty?: string | null;
  company_name?: string | null;
  source_url?: string | null;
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

export interface PersonalizedInterviewQuestion {
  id: string;
  category: "Technical" | "Project" | "HR";
  difficulty: "Beginner" | "Intermediate" | "Advanced";
  prompt: string;
  whatGoodAnswerCovers: string[];
  sampleAnswer: string;
  label: string;
}

export interface PersonalizedInterviewSet {
  id: string;
  user_id: string;
  target_role: string;
  level: "Beginner" | "Intermediate" | "Advanced";
  skills: string[];
  resume_projects: string[];
  questions: PersonalizedInterviewQuestion[];
  created_at: string;
  updated_at: string;
}

export interface InterviewAnswerFeedback {
  id: string;
  question_source: "admin" | "ai";
  admin_question_id: string | null;
  personalized_set_id: string | null;
  question_key: string;
  question_prompt: string;
  answer_text: string;
  summary: string;
  strengths: string[];
  gaps: string[];
  created_at: string;
  updated_at: string;
}

export interface TrustedCareerSource {
  id: string;
  title: string;
  publisher: string;
  url: string;
  published_date: string;
  roles: string[];
  notes: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface SkillRatingInput {
  skill: string;
  rating: number;
}

export interface ProfileCareerSnapshot {
  skills: string[];
  educationCount: number;
  experienceCount: number;
  educationSummary: string[];
  experienceSummary: string[];
  resumeProjects?: string[];
  hasParsedResume: boolean;
  parsedResumeSkillsCount: number;
  background: string | null;
}

export interface PersonalizedRoadmapStep {
  id: string;
  order: number;
  title: string;
  description: string;
  estimatedHours: number;
  estimatedWeeks: number;
  projectTitle: string;
  projectDescription: string;
  freeResourceLabel: string;
  freeResourceNotes?: string | null;
  trustedSourceId: string | null;
  sourceTitle: string | null;
  sourcePublisher: string | null;
  sourceUrl: string | null;
  sourceDate: string | null;
  sourceVerified: boolean;
  guidanceLabel: string;
}

export interface PersonalizedRoadmap {
  id: string;
  user_id: string;
  target_role: string;
  weekly_hours: number;
  skill_ratings: SkillRatingInput[];
  starting_level: "Beginner" | "Intermediate" | "Advanced";
  summary: string;
  known_skills: string[];
  skill_gaps: string[];
  profile_snapshot: ProfileCareerSnapshot;
  estimated_total_hours: number;
  estimated_weeks: number;
  steps: PersonalizedRoadmapStep[];
  completed_step_ids: string[];
  created_at: string;
  updated_at: string;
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

export function isSafeHttpsUrl(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "https:") {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}
