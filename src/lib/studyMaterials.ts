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
  "Test Papers",
  "Previous Year Papers",
  "Books",
  "Cheat Sheets",
  "Lab Manuals",
  "Syllabus",
  "Question Banks",
  "Other",
] as const;

export const STUDY_MATERIAL_AUDIENCES = ["all", "school", "college"] as const;
export type StudyMaterialAudience = (typeof STUDY_MATERIAL_AUDIENCES)[number];

export const STUDY_MATERIAL_LICENCES = [
  "Original / Own Work",
  "Permission Granted",
  "CC BY",
  "CC BY-SA",
  "Public Domain",
] as const;
export type StudyMaterialLicence = (typeof STUDY_MATERIAL_LICENCES)[number];

export const OFFICIAL_BOOK_PROVIDERS = [
  "NCERT",
  "OpenStax",
  "NPTEL",
  "National Digital Library",
] as const;
export type OfficialBookProvider = (typeof OFFICIAL_BOOK_PROVIDERS)[number];

export const OFFICIAL_PROVIDER_DOMAINS: Record<OfficialBookProvider, readonly string[]> = {
  NCERT: ["ncert.nic.in", "epathshala.nic.in", "epathshala.gov.in", "ciet.nic.in"],
  OpenStax: ["openstax.org"],
  NPTEL: ["nptel.ac.in"],
  "National Digital Library": ["ndl.iitkgp.ac.in", "ndli.gov.in", "ndl.gov.in"],
};

export const OFFICIAL_PROVIDER_HOME_URL: Record<OfficialBookProvider, string> = {
  NCERT: "https://ncert.nic.in/textbook.php",
  OpenStax: "https://openstax.org/subjects",
  NPTEL: "https://nptel.ac.in/courses",
  "National Digital Library": "https://ndl.iitkgp.ac.in",
};

export const SCHOOL_CLASS_OPTIONS = [
  "Class 5",
  "Class 6",
  "Class 7",
  "Class 8",
  "Class 9",
  "Class 10",
  "Class 11",
  "Class 12",
] as const;

export const COLLEGE_YEAR_OPTIONS = [
  "1st Year",
  "2nd Year",
  "3rd Year",
  "4th Year",
  "5th Year",
  "Postgraduate",
] as const;

export const SEMESTER_OPTIONS = [
  "Sem 1",
  "Sem 2",
  "Sem 3",
  "Sem 4",
  "Sem 5",
  "Sem 6",
  "Sem 7",
  "Sem 8",
] as const;

export const COMMON_BRANCH_OPTIONS = [
  "Computer Science",
  "Electronics & Communication",
  "Electrical Engineering",
  "Mechanical Engineering",
  "Civil Engineering",
  "Information Technology",
  "Artificial Intelligence & Data Science",
  "Biotechnology",
  "Commerce / Accounting",
  "Business / Management",
  "Science (PCM / PCB)",
  "Humanities / Arts",
  "General / All Branches",
] as const;

export const DEFAULT_BOARD_LABELS = [
  "CBSE",
  "ICSE / CISCE",
  "State Board",
  "International Baccalaureate",
  "Cambridge (CIE)",
  "NIOS",
] as const;

export type StudyMaterialCategory = (typeof STUDY_MATERIAL_CATEGORIES)[number];
export type StudyMaterialType = (typeof STUDY_MATERIAL_TYPES)[number];

export interface StudentStudyProfile {
  userType: string | null;
  board: string | null;
  boardId: string | null;
  classLevel: string | null;
  branch: string | null;
  semester: string | null;
  expertise: string[];
}

export interface StudyMaterialForMatching {
  title: string;
  description: string | null;
  category: string;
  material_type: string;
  audience: string;
  board: string | null;
  class_level: string | null;
  branch: string | null;
  semester: string | null;
  subject: string | null;
}

export function formatBytes(bytes: number | null | undefined): string {
  if (!bytes || !Number.isFinite(bytes) || bytes <= 0) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  const mb = kb / 1024;
  return `${mb.toFixed(2)} MB`;
}

export function isOfficialProviderUrl(
  rawUrl: string,
  provider: OfficialBookProvider,
): boolean {
  const trimmed = rawUrl.trim();
  if (!trimmed.startsWith("https://")) return false;
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return false;
  }
  if (parsed.protocol !== "https:") return false;
  const host = parsed.hostname.toLowerCase();
  const allowedDomains = OFFICIAL_PROVIDER_DOMAINS[provider];
  return allowedDomains.some((domain) => host === domain || host.endsWith(`.${domain}`));
}

export function audienceFromUserType(userType: string | null | undefined): StudyMaterialAudience | null {
  if (userType === "school_student") return "school";
  if (userType === "college_student") return "college";
  return null;
}

export function isStudyProfileMissing(profile: StudentStudyProfile | null): {
  missing: boolean;
  missingRole: boolean;
  missingFields: string[];
} {
  if (!profile || !profile.userType) {
    return {
      missing: true,
      missingRole: true,
      missingFields: ["role", "education details"],
    };
  }

  const missingFields: string[] = [];
  if (profile.userType === "school_student") {
    if (!profile.classLevel?.trim()) missingFields.push("Class");
    if (!profile.board?.trim() && !profile.boardId) missingFields.push("Board");
  } else if (profile.userType === "college_student") {
    if (!profile.branch?.trim()) missingFields.push("Branch / Department");
    if (!profile.classLevel?.trim()) missingFields.push("Year");
  }

  return {
    missing: missingFields.length > 0,
    missingRole: false,
    missingFields,
  };
}

function norm(v: string | null | undefined): string {
  return (v ?? "").trim().toLowerCase();
}

function fuzzyMatch(a: string | null | undefined, b: string | null | undefined): boolean {
  const na = norm(a);
  const nb = norm(b);
  if (!na || !nb) return false;
  if (na === nb) return true;
  if (na.length >= 3 && nb.length >= 3 && (na.includes(nb) || nb.includes(na))) return true;
  return false;
}

export function scoreMaterialForStudent(
  material: StudyMaterialForMatching,
  profile: StudentStudyProfile | null,
): { score: number; excludedFromForYou: boolean; reasons: string[] } {
  if (!profile) {
    return { score: 0, excludedFromForYou: false, reasons: [] };
  }

  const expectedAudience = audienceFromUserType(profile.userType);
  const reasons: string[] = [];
  let score = 0;

  // Exclude materials explicitly targeted to the opposite school/college audience in "For you"
  if (expectedAudience === "school" && material.audience === "college") {
    return { score: -100, excludedFromForYou: true, reasons: [] };
  }
  if (expectedAudience === "college" && material.audience === "school") {
    return { score: -100, excludedFromForYou: true, reasons: [] };
  }

  if (expectedAudience && material.audience === expectedAudience) {
    score += 30;
    reasons.push(expectedAudience === "school" ? "School" : "College");
  } else if (material.audience === "all") {
    score += 5;
  }

  if (expectedAudience === "school") {
    if (fuzzyMatch(material.board, profile.board)) {
      score += 35;
      reasons.push(material.board ?? profile.board ?? "Board match");
    }
    if (fuzzyMatch(material.class_level, profile.classLevel)) {
      score += 40;
      reasons.push(material.class_level ?? profile.classLevel ?? "Class match");
    }
  } else if (expectedAudience === "college") {
    if (fuzzyMatch(material.branch, profile.branch)) {
      score += 40;
      reasons.push(material.branch ?? profile.branch ?? "Branch match");
    }
    if (fuzzyMatch(material.class_level, profile.classLevel)) {
      score += 25;
      reasons.push(material.class_level ?? profile.classLevel ?? "Year match");
    }
    if (fuzzyMatch(material.semester, profile.semester)) {
      score += 20;
      reasons.push(material.semester ?? profile.semester ?? "Semester match");
    }
  }

  const haystack = norm(
    [
      material.title,
      material.subject,
      material.category,
      material.branch,
      material.description,
    ]
      .filter(Boolean)
      .join(" "),
  );

  for (const topic of profile.expertise) {
    const t = norm(topic);
    if (t.length >= 2 && haystack.includes(t)) {
      score += 12;
      if (reasons.length < 3) reasons.push(topic);
      break;
    }
  }

  return { score, excludedFromForYou: false, reasons };
}
