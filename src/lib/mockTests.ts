import {
  PLACEMENT_MOCK_DISCLAIMER,
  MOCK_TEST_DURATIONS,
  buildMockTestSectionBlueprint,
  getMockSectionLabel,
  getTotalTargetQuestionsForDuration,
  type MockSectionKey,
  type MockSectionBlueprint,
  type MockTestDuration,
} from "../../supabase/functions/_shared/mockTestConfig.ts";
import type { ProctorEventRecord } from "@/components/proctoring/ProctoredExamWrapper";

export {
  PLACEMENT_MOCK_DISCLAIMER,
  MOCK_TEST_DURATIONS,
  buildMockTestSectionBlueprint,
  getMockSectionLabel,
  getTotalTargetQuestionsForDuration,
  type MockSectionKey,
  type MockSectionBlueprint,
  type MockTestDuration,
};

export interface MockSectionScoreSummary {
  sectionKey: string;
  label: string;
  correctCount: number;
  totalCount: number;
  scorePercent: number;
  allocatedSeconds: number;
  spentSeconds: number;
}

export interface MockWeakTopicSummary {
  sectionKey: string;
  sectionLabel: string;
  topic: string;
  correctCount: number;
  totalCount: number;
  accuracyPercent: number;
}

export interface MockStudyRecommendation {
  topic: string;
  sectionLabel: string;
  action: string;
  why: string;
}

export interface MockGradedQuestionResult {
  questionId: string;
  position: number;
  prompt: string;
  options: string[];
  selectedIndex: number;
  correctIndex: number;
  isCorrect: boolean;
  explanation: string | null;
  sectionKey?: string | null;
  topicTag?: string | null;
}

export interface PlacementMockResultData {
  sectionScores: MockSectionScoreSummary[];
  weakTopics: MockWeakTopicSummary[];
  studyNext: MockStudyRecommendation[];
}

export interface PlacementMockSummary {
  id: string;
  quizId: string;
  company: string;
  role: string;
  durationMinutes: number;
  sections: MockSectionBlueprint[];
  totalTargetQuestions: number;
  generatedQuestions: number;
  generationStatus: "generating" | "ready" | "failed" | string;
  generationAttempts?: number;
  lastError: string | null;
  createdAt: string;
  activeSession?: {
    id: string;
    quiz_id: string;
    status: string;
    started_at: string;
    ends_at: string;
    violation_count: number;
  } | null;
  attemptCount?: number;
  latestAttempt?: {
    id: string;
    quiz_id: string;
    correct_count: number;
    total_questions: number;
    score_percent: number;
    duration_seconds: number | null;
    submission_reason: string | null;
    violation_count: number;
    created_at: string;
    mockResult: PlacementMockResultData | null;
  } | null;
}

export interface MockAttemptResultPayload {
  attemptId: string;
  quizId: string;
  sessionId?: string;
  createdAt: string;
  startedAt?: string;
  endsAt?: string;
  submissionReason?: string | null;
  violationCount?: number;
  proctorEvents: ProctorEventRecord[];
  correctCount: number;
  totalQuestions: number;
  scorePercent: number;
  durationSeconds: number | null;
  results: MockGradedQuestionResult[];
  mockResult: PlacementMockResultData | null;
  company: string;
  role: string;
  durationMinutes: number;
}

export function formatClockDuration(totalSeconds: number): string {
  const safe = Math.max(0, Math.round(totalSeconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hrs > 0) {
    return `${hrs}h ${String(mins).padStart(2, "0")}m ${String(secs).padStart(2, "0")}s`;
  }
  return `${mins}m ${String(secs).padStart(2, "0")}s`;
}
