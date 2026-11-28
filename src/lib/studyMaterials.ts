export const MAX_STUDY_MATERIAL_BYTES = 10 * 1024 * 1024; // 10 MB

export const STUDY_MATERIAL_CATEGORIES = [
  "Engineering",
  "Medical",
  "Commerce",
  "Arts",
  "School",
  "Competitive Exams",
  "Programming",
  "Electronics",
  "Mechanical",
  "Civil",
  "Business",
  "Finance",
  "Other",
] as const;

export const STUDY_MATERIAL_TYPES = [
  "Notes",
  "Previous Year Papers",
  "Books",
  "Cheat Sheets",
  "Lab Manuals",
  "Syllabus",
  "Question Banks",
  "Other",
] as const;

export type StudyMaterialCategory = (typeof STUDY_MATERIAL_CATEGORIES)[number];
export type StudyMaterialType = (typeof STUDY_MATERIAL_TYPES)[number];

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  const mb = kb / 1024;
  return `${mb.toFixed(2)} MB`;
}
