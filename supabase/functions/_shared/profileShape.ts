// Pure helpers shared by the resume edge functions and the web app.
// The profile screens store experience as {title, company, start, end, description}
// and education as {school, degree, field, start, end}.

export type ExperienceRow = { title: string; company: string; start: string; end: string; description: string };
export type EducationRow = { school: string; degree: string; field: string; start: string; end: string };
export type LinkRow = { label: string; url: string };

type Raw = Record<string, unknown>;

const text = (...values: unknown[]): string => {
  for (const v of values) if (typeof v === 'string' && v.trim()) return v.trim();
  return '';
};
const rows = (v: unknown): Raw[] =>
  Array.isArray(v) ? (v.filter((x) => x && typeof x === 'object') as Raw[]) : [];

/** "Mar-2026" and "Mar.2026" become "Mar 2026". Other formats are left as written. */
export const tidyDate = (value: string) =>
  value.trim().replace(/^([A-Za-z]{3,9})\.?[\s\-/,']*(\d{4})$/, '$1 $2');

export const toExperience = (v: unknown): ExperienceRow[] =>
  rows(v)
    .map((r) => ({
      title: text(r.title),
      company: text(r.company),
      start: tidyDate(text(r.start, r.start_date)),
      end: tidyDate(text(r.end, r.end_date)),
      description: text(r.description),
    }))
    .filter((r) => r.title || r.company || r.description);

export const toEducation = (v: unknown): EducationRow[] =>
  rows(v)
    .map((r) => ({
      school: text(r.school, r.institution),
      degree: text(r.degree),
      field: text(r.field),
      start: tidyDate(text(r.start, r.start_date)),
      end: tidyDate(text(r.end, r.end_date)),
    }))
    .filter((r) => r.school || r.degree);

/** Returns a clean web address, or null for e-mail, phone and non-web text. */
export function cleanUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  let s = raw.trim().replace(/[)\].,;]+$/, '');
  if (!s || /\s/.test(s) || /^(mailto|tel|file|javascript|data):/i.test(s)) return null;
  if (!/^https?:\/\//i.test(s)) {
    if (s.includes('@') || !/^([\w-]+\.)+[a-z]{2,}(\/|$)/i.test(s)) return null;
    s = `https://${s}`;
  }
  try {
    const u = new URL(s);
    return u.hostname.includes('.') && !u.username ? s : null;
  } catch {
    return null;
  }
}

export const linkKey = (url: string) =>
  url.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/\/+$/, '');

const SITE_NAMES: [RegExp, string][] = [
  [/(^|\.)linkedin\.com$/, 'LinkedIn'],
  [/(^|\.)github\.com$/, 'GitHub'],
  [/(^|\.)gitlab\.com$/, 'GitLab'],
  [/(^|\.)(twitter|x)\.com$/, 'X (Twitter)'],
  [/(^|\.)instagram\.com$/, 'Instagram'],
  [/(^|\.)(facebook|fb)\.com$/, 'Facebook'],
  [/(^|\.)(youtube\.com|youtu\.be)$/, 'YouTube'],
  [/(^|\.)(t\.me|telegram\.me)$/, 'Telegram'],
  [/(^|\.)leetcode\.com$/, 'LeetCode'],
  [/(^|\.)hackerrank\.com$/, 'HackerRank'],
  [/(^|\.)codechef\.com$/, 'CodeChef'],
  [/(^|\.)codeforces\.com$/, 'Codeforces'],
  [/(^|\.)kaggle\.com$/, 'Kaggle'],
  [/(^|\.)behance\.net$/, 'Behance'],
  [/(^|\.)dribbble\.com$/, 'Dribbble'],
  [/(^|\.)medium\.com$/, 'Medium'],
];
const SOCIAL = new Set(['X (Twitter)', 'Instagram', 'Facebook', 'YouTube', 'Telegram']);

const hostOf = (url: string) => {
  try {
    return new URL(url).hostname.toLowerCase().replace(/^www\./, '');
  } catch {
    return '';
  }
};

export function siteName(url: string): string | null {
  const host = hostOf(url);
  return SITE_NAMES.find(([re]) => re.test(host))?.[1] ?? null;
}

export const isSocialUrl = (url: string) => SOCIAL.has(siteName(url) ?? '');

/** Clean, label and de-duplicate any list of links. */
export function toLinks(v: unknown): LinkRow[] {
  const seen = new Set<string>();
  const out: LinkRow[] = [];
  for (const r of rows(v)) {
    const url = cleanUrl(r.url);
    if (!url || seen.has(linkKey(url))) continue;
    seen.add(linkKey(url));
    out.push({ label: text(r.label) || siteName(url) || hostOf(url), url });
  }
  return out;
}
