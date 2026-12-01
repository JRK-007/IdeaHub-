// Shared section definitions and duration blueprints for Placement Mock Tests.
// Pure TypeScript with zero runtime-specific globals for both Deno and Vite React.

export const PLACEMENT_MOCK_DISCLAIMER =
  "Company-style practice made by AI. Not real or official company questions. Pattern and difficulty may differ.";

export const MOCK_TEST_DURATIONS = [60, 120, 180] as const;
export type MockTestDuration = (typeof MOCK_TEST_DURATIONS)[number];

export type MockSectionKey =
  | "aptitude"
  | "reasoning"
  | "verbal"
  | "core_subject"
  | "coding_theory";

export interface MockSectionBlueprint {
  key: MockSectionKey;
  label: string;
  description: string;
  targetCount: number;
  generatedCount: number;
  allocatedSeconds: number;
  order: number;
}

const SECTION_META: Array<{
  key: MockSectionKey;
  label: string;
  description: string;
}> = [
  {
    key: "aptitude",
    label: "Aptitude",
    description: "Quantitative problem solving, probability, ratios, percentages, and numerical speed.",
  },
  {
    key: "reasoning",
    label: "Reasoning",
    description: "Logical deduction, puzzles, series, pattern analysis, and analytical reasoning.",
  },
  {
    key: "verbal",
    label: "Verbal",
    description: "Reading comprehension, grammar precision, vocabulary in context, and technical clarity.",
  },
  {
    key: "core_subject",
    label: "Core Subject",
    description: "Role-specific fundamentals tailored to the target engineering or domain role.",
  },
  {
    key: "coding_theory",
    label: "Coding Theory",
    description: "Data structures, algorithms, complexity analysis, debugging, and software concepts.",
  },
];

const BLUEPRINT_BY_DURATION: Record<
  MockTestDuration,
  Record<MockSectionKey, { count: number; minutes: number }>
> = {
  60: {
    aptitude: { count: 6, minutes: 12 },
    reasoning: { count: 6, minutes: 12 },
    verbal: { count: 6, minutes: 10 },
    core_subject: { count: 6, minutes: 14 },
    coding_theory: { count: 6, minutes: 12 },
  },
  120: {
    aptitude: { count: 10, minutes: 24 },
    reasoning: { count: 10, minutes: 24 },
    verbal: { count: 10, minutes: 18 },
    core_subject: { count: 10, minutes: 30 },
    coding_theory: { count: 10, minutes: 24 },
  },
  180: {
    aptitude: { count: 15, minutes: 36 },
    reasoning: { count: 15, minutes: 36 },
    verbal: { count: 15, minutes: 26 },
    core_subject: { count: 15, minutes: 46 },
    coding_theory: { count: 15, minutes: 36 },
  },
};

export function buildMockTestSectionBlueprint(
  durationMinutes: MockTestDuration,
): MockSectionBlueprint[] {
  const plan = BLUEPRINT_BY_DURATION[durationMinutes];
  return SECTION_META.map((sec, idx) => ({
    key: sec.key,
    label: sec.label,
    description: sec.description,
    targetCount: plan[sec.key].count,
    generatedCount: 0,
    allocatedSeconds: plan[sec.key].minutes * 60,
    order: idx,
  }));
}

export function getMockSectionLabel(key: string | null | undefined): string {
  const found = SECTION_META.find((s) => s.key === key);
  return found ? found.label : "General";
}

export function getTotalTargetQuestionsForDuration(durationMinutes: MockTestDuration): number {
  const plan = BLUEPRINT_BY_DURATION[durationMinutes];
  return Object.values(plan).reduce((sum, item) => sum + item.count, 0);
}
