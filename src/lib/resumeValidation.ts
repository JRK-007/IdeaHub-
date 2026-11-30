// Client-side validation for parsed resume data.
// Produces warnings (non-blocking) that surface to the user before saving.

export type ResumeWarning = {
  level: "warning" | "error";
  field: string;
  message: string;
};

export interface ValidatableResumeLink {
  url?: string;
}

export interface ValidatableResumeExperience {
  company?: string;
  title?: string;
  start_date?: string;
  end_date?: string;
}

export interface ValidatableResumeEducation {
  institution?: string;
  degree?: string;
  start_date?: string;
  end_date?: string;
}

export interface ValidatableResumeSkill {
  name?: string;
}

export interface ValidatableResumeProject {
  title?: string;
  link?: string;
}

export interface ValidatableResume {
  full_name?: string;
  email?: string;
  about_me?: string;
  links?: ValidatableResumeLink[];
  experience?: ValidatableResumeExperience[];
  education?: ValidatableResumeEducation[];
  skills?: ValidatableResumeSkill[];
  projects?: ValidatableResumeProject[];
}

const URL_RE = /^(https?:\/\/)[^\s]+\.[^\s]+/i;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
// Accepts "2020", "2020-05", "05/2020", "May 2020", "Mar-2026", "Present"
const DATE_RE =
  /^(present|current|now|ongoing|\d{4}([-/]\d{1,2}){0,2}|\d{1,2}[-/]\d{4}|[A-Za-z]{3,9}\.?[\s\-/,']*\d{4})$/i;

const isEmpty = (v: unknown) =>
  v == null || (typeof v === "string" && v.trim() === "") || (Array.isArray(v) && v.length === 0);

export function validateParsedResume(parsed: ValidatableResume | null | undefined): ResumeWarning[] {
  const w: ResumeWarning[] = [];
  if (!parsed) return w;

  // Basics
  if (isEmpty(parsed.full_name)) w.push({ level: "warning", field: "full_name", message: "No name found in resume." });
  if (parsed.email && !EMAIL_RE.test(parsed.email)) {
    w.push({ level: "warning", field: "email", message: `Email looks malformed: “${parsed.email}”` });
  }
  if (isEmpty(parsed.about_me)) w.push({ level: "warning", field: "about_me", message: "No summary / about section extracted." });

  // Links
  const seenLinks = new Set<string>();
  (parsed.links ?? []).forEach((l, i) => {
    if (!l?.url || !URL_RE.test(l.url)) {
      w.push({ level: "warning", field: `links[${i}]`, message: `Malformed URL: “${l?.url ?? ""}”` });
    } else if (seenLinks.has(l.url.toLowerCase())) {
      w.push({ level: "warning", field: `links[${i}]`, message: `Duplicate link: ${l.url}` });
    } else {
      seenLinks.add(l.url.toLowerCase());
    }
  });

  // Experience
  const expSeen = new Set<string>();
  (parsed.experience ?? []).forEach((e, i) => {
    if (isEmpty(e?.company) && isEmpty(e?.title)) {
      w.push({ level: "warning", field: `experience[${i}]`, message: "Experience entry missing both company and title." });
    }
    for (const key of ["start_date", "end_date"] as const) {
      const val = e?.[key];
      if (val && !DATE_RE.test(String(val).trim())) {
        w.push({ level: "warning", field: `experience[${i}].${key}`, message: `Unrecognized date: “${val}”` });
      }
    }
    const key = `${(e?.company ?? "").toLowerCase()}|${(e?.title ?? "").toLowerCase()}|${e?.start_date ?? ""}`;
    if (expSeen.has(key)) w.push({ level: "warning", field: `experience[${i}]`, message: "Duplicate experience entry." });
    expSeen.add(key);
  });

  // Education
  const eduSeen = new Set<string>();
  (parsed.education ?? []).forEach((e, i) => {
    if (isEmpty(e?.institution)) {
      w.push({ level: "warning", field: `education[${i}]`, message: "Education entry missing institution." });
    }
    for (const key of ["start_date", "end_date"] as const) {
      const val = e?.[key];
      if (val && !DATE_RE.test(String(val).trim())) {
        w.push({ level: "warning", field: `education[${i}].${key}`, message: `Unrecognized date: “${val}”` });
      }
    }
    const k = `${(e?.institution ?? "").toLowerCase()}|${(e?.degree ?? "").toLowerCase()}|${e?.start_date ?? ""}`;
    if (eduSeen.has(k)) w.push({ level: "warning", field: `education[${i}]`, message: "Duplicate education entry." });
    eduSeen.add(k);
  });

  // Skills
  const skillSeen = new Set<string>();
  (parsed.skills ?? []).forEach((s, i) => {
    if (isEmpty(s?.name) || !s?.name) {
      w.push({ level: "warning", field: `skills[${i}]`, message: "Empty skill." });
      return;
    }
    const k = s.name.trim().toLowerCase();
    if (skillSeen.has(k)) w.push({ level: "warning", field: `skills[${i}]`, message: `Duplicate skill: ${s.name}` });
    skillSeen.add(k);
  });

  // Projects
  (parsed.projects ?? []).forEach((p, i) => {
    if (isEmpty(p?.title)) w.push({ level: "warning", field: `projects[${i}]`, message: "Project missing title." });
    if (p?.link && !URL_RE.test(p.link)) {
      w.push({ level: "warning", field: `projects[${i}].link`, message: `Malformed project link: “${p.link}”` });
    }
  });

  return w;
}
