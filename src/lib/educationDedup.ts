export interface RawEducationItem {
  school?: string;
  institution?: string;
  degree?: string;
  class?: string;
  field?: string;
  department?: string;
  start?: string;
  end?: string;
  start_year?: string;
  end_year?: string;
  year?: string;
  graduation_year?: number | string | null;
  semester?: string;
  gpa?: string;
  description?: string;
  source?: string;
  verified?: boolean;
}

export function cleanEduStr(val: unknown): string {
  return typeof val === "string" ? val.trim().replace(/\s+/g, " ") : "";
}

export function normalizeEducationKey(item: RawEducationItem): string {
  const school = cleanEduStr(item.school || item.institution).toLowerCase();
  const degree = cleanEduStr(item.degree || item.class).toLowerCase();
  const field = cleanEduStr(item.field || item.department).toLowerCase();
  const year = String(
    item.end || item.end_year || item.year || item.graduation_year || item.start || item.start_year || "",
  )
    .trim()
    .toLowerCase();
  return [school, degree, field, year].join("|");
}

export function formatEducationSummary(item: RawEducationItem): string {
  const degree = cleanEduStr(item.degree || item.class);
  const field = cleanEduStr(item.field || item.department);
  const school = cleanEduStr(item.school || item.institution);
  const start = String(item.start || item.start_year || "").trim();
  const end = String(item.end || item.end_year || item.year || item.graduation_year || "").trim();
  const span = start && end ? `${start}–${end}` : end || start;
  const main = [degree, field].filter(Boolean).join(" in ");
  const parts = [main, school, span ? `(${span})` : ""].filter(Boolean);
  return parts.join(" — ") || "Education entry";
}

export function findDuplicateEducationIndices<T extends RawEducationItem>(items: T[]): number[] {
  const seen = new Set<string>();
  const duplicates: number[] = [];
  items.forEach((item, idx) => {
    const key = normalizeEducationKey(item);
    if (!key.replace(/\|/g, "")) return;
    if (seen.has(key)) {
      duplicates.push(idx);
    } else {
      seen.add(key);
    }
  });
  return duplicates;
}

export function deduplicateEducationList<T extends RawEducationItem>(items: T[]): T[] {
  const seen = new Set<string>();
  const result: T[] = [];
  for (const item of items) {
    const key = normalizeEducationKey(item);
    if (!key.replace(/\|/g, "")) continue;
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(item);
  }
  return result;
}
