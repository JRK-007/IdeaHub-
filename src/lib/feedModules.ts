import {
  GraduationCap,
  Users,
  Briefcase,
  FlaskConical,
  FolderGit2,
  BriefcaseBusiness,
  Trophy,
  Megaphone,
  type LucideIcon,
} from "lucide-react";

export type FeedModuleKey =
  | "academic"
  | "community"
  | "professional"
  | "research"
  | "projects"
  | "internships"
  | "hackathon"
  | "announcements";

export type FeedModule = {
  key: FeedModuleKey;
  label: string;
  description: string;
  icon: LucideIcon;
};

export const FEED_MODULES: FeedModule[] = [
  {
    key: "academic",
    label: "Academic",
    description: "Courses, study material, exams and classroom updates.",
    icon: GraduationCap,
  },
  {
    key: "community",
    label: "Community",
    description: "Discussions and questions from communities you follow.",
    icon: Users,
  },
  {
    key: "professional",
    label: "Professional",
    description: "Career insights, mentorship and industry updates.",
    icon: Briefcase,
  },
  {
    key: "research",
    label: "Research",
    description: "Papers, labs, calls for collaboration and citations.",
    icon: FlaskConical,
  },
  {
    key: "projects",
    label: "Projects",
    description: "Build logs, open collaborations and showcases.",
    icon: FolderGit2,
  },
  {
    key: "internships",
    label: "Internships",
    description: "Internship openings and application deadlines.",
    icon: BriefcaseBusiness,
  },
  {
    key: "hackathon",
    label: "Hackathon",
    description: "Hackathons, contests and team-ups.",
    icon: Trophy,
  },
  {
    key: "announcements",
    label: "Announcements",
    description: "Official notices from IdeaHub+ and your institutions.",
    icon: Megaphone,
  },
];

export const ALL_MODULE_KEYS = FEED_MODULES.map((m) => m.key);

export const MODULE_MAP = Object.fromEntries(
  FEED_MODULES.map((m) => [m.key, m]),
) as Record<FeedModuleKey, FeedModule>;

export function moduleLabel(key?: string | null) {
  if (!key) return "Update";
  return MODULE_MAP[key as FeedModuleKey]?.label ?? key;
}

export type FeedKind = "post" | "question" | "short" | "announcement";

export const KIND_LABEL: Record<string, string> = {
  post: "Post",
  question: "Question",
  short: "Short update",
  announcement: "Announcement",
};
