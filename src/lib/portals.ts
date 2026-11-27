import {
  GraduationCap,
  School,
  Briefcase,
  FlaskConical,
  Users,
  Building2,
  Rocket,
  UserSearch,
  Compass,
  BookOpen,
  Presentation,
  Bot,
  Target,
  Trophy,
  FileText,
  MessageSquare,
  ClipboardList,
  Landmark,
  type LucideIcon,
} from "lucide-react";
import type { UserType } from "@/hooks/useOnboardingProfile";

export type PortalKey =
  | "faculty"
  | "research"
  | "college"
  | "school"
  | "professional"
  | "mentor"
  | "recruiter"
  | "founder"
  | "institution"
  | "organization"
  | "explorer";

export interface PortalLink {
  label: string;
  description: string;
  to: string;
  icon: LucideIcon;
  /** Requires a verified institution/work email domain. */
  elevated?: boolean;
}

export interface PortalConfig {
  key: PortalKey;
  name: string;
  tagline: string;
  icon: LucideIcon;
  /** Semantic accent class pair used for the portal hero. */
  accent: string;
  feedModules: string[];
  primary: PortalLink[];
  tools: PortalLink[];
  /** Shown when the member has not verified their domain yet. */
  elevatedPitch: string;
}

const TOOL_CHATBOT: PortalLink = {
  label: "AI Assistant (voice + vision)",
  description: "Ask by voice, attach a photo of your notes, hear answers read aloud.",
  to: "/tools",
  icon: Bot,
};

const TOOL_PPT: PortalLink = {
  label: "AI PPT Maker",
  description: "Turn any topic into a ready-to-present slide deck and export to PowerPoint.",
  to: "/tools/ppt-maker",
  icon: Presentation,
};

export const PORTALS: Record<PortalKey, PortalConfig> = {
  faculty: {
    key: "faculty",
    name: "Faculty Console",
    tagline: "Teach, publish and mentor at scale.",
    icon: Landmark,
    accent: "from-primary/20 to-accent/10",
    feedModules: ["academic", "research", "announcements", "community"],
    primary: [
      { label: "Course communities", description: "Run class discussions and announcements.", to: "/my-communities", icon: Users },
      { label: "Study material library", description: "Publish notes, reading lists and past papers.", to: "/study-materials", icon: BookOpen },
      { label: "Assessments & quizzes", description: "Create quizzes and review student attempts.", to: "/quizzes", icon: ClipboardList, elevated: true },
      { label: "Moderation queue", description: "Approve institution and verification requests.", to: "/admin/moderation", icon: FileText, elevated: true },
    ],
    tools: [TOOL_PPT, TOOL_CHATBOT],
    elevatedPitch: "Verify your institution email to publish course material and open assessments.",
  },
  research: {
    key: "research",
    name: "Research Desk",
    tagline: "Track literature, collaborators and output.",
    icon: FlaskConical,
    accent: "from-accent/20 to-primary/10",
    feedModules: ["research", "academic", "projects", "announcements"],
    primary: [
      { label: "Research communities", description: "Find labs and reading groups in your field.", to: "/explore", icon: Users },
      { label: "Project collaboration", description: "Post a project and recruit collaborators.", to: "/career", icon: Rocket },
      { label: "Goals & deep work", description: "Paper milestones with Pomodoro tracking.", to: "/goals", icon: Target },
      { label: "Publish to research feed", description: "Share preprints and calls for participation.", to: "/study-materials", icon: FileText, elevated: true },
    ],
    tools: [TOOL_PPT, TOOL_CHATBOT],
    elevatedPitch: "Verify your .edu / .ac / .res email to publish into the research feed.",
  },
  college: {
    key: "college",
    name: "Student Hub",
    tagline: "Study smarter, build projects, land internships.",
    icon: GraduationCap,
    accent: "from-primary/20 to-secondary/10",
    feedModules: ["academic", "community", "internships", "hackathon", "projects"],
    primary: [
      { label: "Study materials", description: "Notes, cheatsheets and past papers by subject.", to: "/study-materials", icon: BookOpen },
      { label: "Internship board", description: "Openings, hackathons and campus drives.", to: "/career", icon: Briefcase },
      { label: "Goals & Pomodoro", description: "Set semester goals and run focus sessions.", to: "/goals", icon: Target },
      { label: "Quizzes & practice", description: "Self-test with AI generated quizzes.", to: "/quizzes", icon: ClipboardList },
      { label: "Achievements", description: "Coins, streaks and badges you have earned.", to: "/achievements", icon: Trophy },
    ],
    tools: [TOOL_PPT, TOOL_CHATBOT],
    elevatedPitch: "Verify your college email to unlock campus-only communities and drives.",
  },
  school: {
    key: "school",
    name: "School Space",
    tagline: "Homework help, safe communities, exam prep.",
    icon: School,
    accent: "from-secondary/20 to-primary/10",
    feedModules: ["academic", "community", "announcements"],
    primary: [
      { label: "Homework help", description: "Ask the AI tutor with a photo of your question.", to: "/tools", icon: Bot },
      { label: "Study materials", description: "Class-wise notes and revision packs.", to: "/study-materials", icon: BookOpen },
      { label: "Safe community", description: "Moderated spaces built for younger learners.", to: "/safe-community", icon: Users },
      { label: "Quizzes", description: "Practice tests with instant feedback.", to: "/quizzes", icon: ClipboardList },
    ],
    tools: [TOOL_CHATBOT, TOOL_PPT],
    elevatedPitch: "Verify your school email to join your school's private space.",
  },
  professional: {
    key: "professional",
    name: "Professional Studio",
    tagline: "Share what you know, grow where you work.",
    icon: Briefcase,
    accent: "from-primary/20 to-accent/10",
    feedModules: ["professional", "projects", "community", "announcements"],
    primary: [
      { label: "Knowledge sharing", description: "Publish playbooks and answer learner questions.", to: "/explore", icon: MessageSquare },
      { label: "Mentorship requests", description: "Offer 1:1 guidance to students.", to: "/career", icon: Users, elevated: true },
      { label: "Your profile", description: "Experience, skills and resume-driven autofill.", to: "/profile", icon: FileText },
      { label: "Goals", description: "Career goals with focus tracking.", to: "/goals", icon: Target },
    ],
    tools: [TOOL_PPT, TOOL_CHATBOT],
    elevatedPitch: "Verify your work email to open mentorship and publish professional guides.",
  },
  mentor: {
    key: "mentor",
    name: "Mentor Studio",
    tagline: "Turn your experience into sessions students can book.",
    icon: Users,
    accent: "from-accent/20 to-secondary/10",
    feedModules: ["professional", "community", "internships", "announcements"],
    primary: [
      { label: "Mentee requests", description: "Students asking for guidance in your areas.", to: "/career", icon: Users, elevated: true },
      { label: "Publish a masterclass", description: "Share a lesson, deck or walkthrough.", to: "/study-materials", icon: BookOpen, elevated: true },
      { label: "Your communities", description: "Run a mentorship circle.", to: "/my-communities", icon: MessageSquare },
      { label: "Profile & credibility", description: "Verification badges and experience.", to: "/profile", icon: FileText },
    ],
    tools: [TOOL_PPT, TOOL_CHATBOT],
    elevatedPitch: "Verify your work email so students can trust and book your mentorship.",
  },
  recruiter: {
    key: "recruiter",
    name: "Talent Desk",
    tagline: "Find and shortlist student talent.",
    icon: UserSearch,
    accent: "from-primary/20 to-accent/10",
    feedModules: ["internships", "professional", "announcements"],
    primary: [
      { label: "Post an opening", description: "Internships, jobs and campus drives.", to: "/career", icon: Briefcase, elevated: true },
      { label: "Browse talent", description: "Search profiles by skills and institution.", to: "/explore", icon: UserSearch },
      { label: "Company profile", description: "Keep your employer page current.", to: "/profile", icon: Building2 },
    ],
    tools: [TOOL_CHATBOT],
    elevatedPitch: "Verify your company email before posting roles to students.",
  },
  founder: {
    key: "founder",
    name: "Founder Bay",
    tagline: "Build the team, ship the product, tell the story.",
    icon: Rocket,
    accent: "from-accent/20 to-primary/10",
    feedModules: ["projects", "professional", "hackathon", "announcements"],
    primary: [
      { label: "Project collaboration", description: "Recruit co-builders and interns.", to: "/career", icon: Rocket },
      { label: "Founder communities", description: "Peer circles and build-in-public spaces.", to: "/explore", icon: Users },
      { label: "Goals", description: "Milestones with focus tracking.", to: "/goals", icon: Target },
    ],
    tools: [TOOL_PPT, TOOL_CHATBOT],
    elevatedPitch: "Verify your company domain to post roles and founder announcements.",
  },
  institution: {
    key: "institution",
    name: "Institution Portal",
    tagline: "Run your campus presence on IdeaHub+.",
    icon: Landmark,
    accent: "from-primary/20 to-secondary/10",
    feedModules: ["announcements", "academic", "community", "internships"],
    primary: [
      { label: "Announcements", description: "Broadcast to your students and faculty.", to: "/notifications", icon: MessageSquare, elevated: true },
      { label: "Moderation", description: "Approve institution and verification requests.", to: "/admin/moderation", icon: ClipboardList, elevated: true },
      { label: "Campus communities", description: "Departments, clubs and cohorts.", to: "/my-communities", icon: Users },
    ],
    tools: [TOOL_PPT, TOOL_CHATBOT],
    elevatedPitch: "Verify your official domain to broadcast institution-wide.",
  },
  organization: {
    key: "organization",
    name: "Organization Portal",
    tagline: "Programs, partnerships and outreach.",
    icon: Building2,
    accent: "from-secondary/20 to-accent/10",
    feedModules: ["announcements", "professional", "projects"],
    primary: [
      { label: "Announcements", description: "Publish programs and opportunities.", to: "/notifications", icon: MessageSquare, elevated: true },
      { label: "Communities", description: "Run your program cohorts.", to: "/my-communities", icon: Users },
      { label: "Profile", description: "Organization details and links.", to: "/profile", icon: Building2 },
    ],
    tools: [TOOL_PPT, TOOL_CHATBOT],
    elevatedPitch: "Verify your organization domain to publish programs.",
  },
  explorer: {
    key: "explorer",
    name: "Explorer",
    tagline: "Pick your role to personalise IdeaHub+.",
    icon: Compass,
    accent: "from-muted to-muted/40",
    feedModules: ["community", "academic", "announcements"],
    primary: [
      { label: "Finish onboarding", description: "Tell us who you are to unlock your portal.", to: "/onboarding", icon: Compass },
      { label: "Explore communities", description: "See what is happening across IdeaHub+.", to: "/explore", icon: Users },
    ],
    tools: [TOOL_CHATBOT],
    elevatedPitch: "Complete onboarding and verify your email to unlock your portal.",
  },
};

export const PORTAL_BY_USER_TYPE: Record<UserType, PortalKey> = {
  school_student: "school",
  college_student: "college",
  professional: "professional",
  faculty: "faculty",
  research_scholar: "research",
  industry_mentor: "mentor",
  recruiter: "recruiter",
  startup_founder: "founder",
  institution: "institution",
  organization: "organization",
  other: "explorer",
};

export function getPortal(key: string | null | undefined): PortalConfig {
  return PORTALS[(key as PortalKey) ?? "explorer"] ?? PORTALS.explorer;
}

/** System-prompt persona used by the AI assistant per portal. */
export function portalPersona(key: PortalKey): string {
  switch (key) {
    case "faculty":
      return "The user is university faculty. Speak peer-to-peer, cite literature, help with lesson design, rubrics, grading and research writing. Skip beginner explanations.";
    case "research":
      return "The user is a research scholar. Be technical and precise, discuss methodology, related work and publication strategy.";
    case "college":
      return "The user is a college student. Explain concepts step by step with examples, exam tips, project ideas and internship guidance.";
    case "school":
      return "The user is a school student. Use simple language, short sentences, friendly tone and safe, age-appropriate examples.";
    case "professional":
      return "The user is a working professional. Be pragmatic and outcome-focused: frameworks, trade-offs, career growth and how to teach what they know.";
    case "mentor":
      return "The user is an industry mentor sharing knowledge with students. Help them structure lessons, explain concepts simply and prepare mentoring sessions.";
    case "recruiter":
      return "The user is a recruiter. Help with job descriptions, screening criteria and candidate outreach.";
    case "founder":
      return "The user is a startup founder. Be concise and execution-focused: product, hiring, fundraising and go-to-market.";
    default:
      return "Adapt to the user's level and keep answers practical.";
  }
}
