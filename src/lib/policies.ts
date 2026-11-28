export const CURRENT_TERMS_VERSION = "2026-11-26";
export const CURRENT_GUIDELINES_VERSION = "2026-11-26";

export const SAFETY_CONTACT_EMAIL = "ideahubplus@zohomail.in";

export const REPORT_REASONS = [
  "Harassment, bullying, or personal attacks",
  "Hate speech or discrimination",
  "Spam, scams, or deceptive links",
  "Explicit, violent, or unsafe media",
  "Academic dishonesty or impersonation",
  "Privacy violation or sharing private information",
  "Other policy violation",
] as const;

export const COMMUNITY_GUIDELINES_RULES = [
  {
    title: "Be respectful and constructive",
    summary:
      "Debate ideas, never attack people. Harassment, slurs, threats, targeted ridicule, and intimidation are strictly prohibited across posts, comments, profiles, and communities.",
  },
  {
    title: "Keep academic and career spaces honest",
    summary:
      "Do not plagiarize, impersonate faculty/institutions/employers, sell exam answers, or fabricate credentials and resume claims.",
  },
  {
    title: "No spam, scams, or malicious uploads",
    summary:
      "Do not flood communities with repetitive promotions, phishing links, pyramid schemes, or malware. Only upload images, videos, and documents you have the right to share.",
  },
  {
    title: "Protect everyone's privacy",
    summary:
      "Never post someone else's private contact details, grades, resumes, photos, or confidential institutional records without explicit permission.",
  },
  {
    title: "Zero tolerance for unsafe or illegal content",
    summary:
      "Sexually explicit material, graphic violence, self-harm encouragement, hate speech, and illegal activity result in immediate content removal and account suspension.",
  },
] as const;

export const TERMS_SUMMARY_POINTS = [
  {
    title: "Eligibility & Account Responsibility",
    summary:
      "You are responsible for activity under your IdeaHub+ account and for keeping your profile information accurate. Accounts found to violate our Community Guidelines may be restricted or suspended.",
  },
  {
    title: "User Content & Uploads",
    summary:
      "You retain ownership of posts, comments, resumes, and media you upload, and grant IdeaHub+ permission to store, display, and moderate that content as needed to operate the service.",
  },
  {
    title: "Moderation & Enforcement",
    summary:
      "Moderators and administrators review reported posts, comments, communities, and accounts and may dismiss reports, hide content, delete violating material, or suspend accounts.",
  },
] as const;
