export interface BadgeDetailContent {
  recognises: string;
  whyItMatters: string;
  skillShown: string;
  howToEarn: string;
  actionPath: string;
  actionLabel: string;
}

export const BADGE_ACTIVITY_STATEMENT =
  "Shows verified activity on IdeaHub+. Badges record platform participation and milestones and do not claim company endorsement, academic credit, or hiring preference.";

const METRIC_LABELS: Record<string, string> = {
  goals_completed: "Goals completed",
  login_streak: "Consecutive daily check-in streak (days)",
  quizzes_completed: "Distinct published quizzes completed",
  quiz_high_scores: "Published quizzes scored >= 80%",
  materials_uploaded: "Study materials shared",
  community_interactions: "Community posts + comments published",
  communities_created: "Communities created",
  profile_verified: "Verified email address or uploaded resume",
};

const BADGE_COPY_FALLBACKS: Record<string, BadgeDetailContent> = {
  first_goal_done: {
    recognises: "Completing your first tracked learning or project milestone on IdeaHub+.",
    whyItMatters:
      "Turning an intention into a finished task builds early momentum and a habit of finishing.",
    skillShown: "Goal setting and initial execution on IdeaHub+",
    howToEarn: "Open Goals, create a personal goal, and mark it completed once you finish.",
    actionPath: "/goals",
    actionLabel: "Go to Goals",
  },
  goal_crusher_5: {
    recognises: "Following through on five distinct goals recorded in your Goal Planner.",
    whyItMatters:
      "Repeated completion shows follow-through across multiple study or project objectives.",
    skillShown: "Task planning, persistence, and milestone delivery",
    howToEarn: "Record and complete 5 separate goals in your Goal Planner.",
    actionPath: "/goals",
    actionLabel: "Track Goals",
  },
  streak_7: {
    recognises: "Checking in consistently across seven consecutive days on IdeaHub+.",
    whyItMatters: "Steady daily practice compounds learning far better than occasional cramming.",
    skillShown: "Consistent daily study habit and self-discipline",
    howToEarn:
      "Sign in and claim your daily check-in reward for 7 days in a row without breaking the streak.",
    actionPath: "/achievements",
    actionLabel: "View Daily Streak",
  },
  quiz_starter_1: {
    recognises: "Attempting and finishing your first server-scored knowledge quiz.",
    whyItMatters: "Testing what you study helps uncover gaps early and reinforces recall.",
    skillShown: "Active recall and self-assessment",
    howToEarn: "Open Quizzes, pick any published quiz, and submit your answers.",
    actionPath: "/quizzes",
    actionLabel: "Take a Quiz",
  },
  quiz_ace_80: {
    recognises: "Scoring 80% or higher on a published quiz evaluated by the server.",
    whyItMatters: "High accuracy shows strong command of the concepts covered in that quiz.",
    skillShown: "Subject comprehension and exam readiness",
    howToEarn:
      "Complete any published quiz with a server-calculated score of 80% or more.",
    actionPath: "/quizzes",
    actionLabel: "Browse Quizzes",
  },
  quiz_master_3: {
    recognises: "Completing three different published quizzes across IdeaHub+.",
    whyItMatters:
      "Practising across multiple quizzes reflects breadth and sustained self-assessment.",
    skillShown: "Broad topic revision and analytical practice",
    howToEarn: "Submit attempts on 3 distinct published quizzes in the Quizzes section.",
    actionPath: "/quizzes",
    actionLabel: "Explore Quizzes",
  },
  material_contributor_1: {
    recognises: "Sharing at least one original or openly licensed study resource for peers.",
    whyItMatters:
      "Organised notes and study guides help other students learn faster while keeping quality high.",
    skillShown: "Knowledge synthesis and clear academic documentation",
    howToEarn:
      "Share an original, permitted, or openly licensed study PDF on Study Materials.",
    actionPath: "/study-materials",
    actionLabel: "Open Study Materials",
  },
  community_voice_5: {
    recognises: "Contributing five helpful posts or comments inside IdeaHub+ communities.",
    whyItMatters:
      "Thoughtful questions, answers, and feedback keep peer learning communities active and welcoming.",
    skillShown: "Written communication and peer collaboration",
    howToEarn: "Join a community and publish a total of 5 posts or comments.",
    actionPath: "/explore",
    actionLabel: "Explore Communities",
  },
  community_builder_1: {
    recognises: "Creating and setting up a community space for fellow learners.",
    whyItMatters:
      "Creating a dedicated space gives learners with shared interests a place to collaborate.",
    skillShown: "Community organisation and peer leadership",
    howToEarn: "Create a new community around a study topic, branch, or interest.",
    actionPath: "/my-communities",
    actionLabel: "My Communities",
  },
  verified_member: {
    recognises: "Verifying your primary email address or uploading your resume on your IdeaHub+ profile.",
    whyItMatters:
      "Verified email details and complete profiles improve trust and accountability in peer discussions and collaborations.",
    skillShown: "Profile authenticity and account stewardship",
    howToEarn:
      "Verify your primary email address or upload your resume on your Profile.",
    actionPath: "/profile",
    actionLabel: "Open Profile",
  },
};

export function getBadgeDetailContent(
  key: string,
  dbRow?: {
    description?: string | null;
    recognises?: string | null;
    why_it_matters?: string | null;
    skill_shown?: string | null;
    how_to_earn?: string | null;
  },
): BadgeDetailContent {
  const fallback = BADGE_COPY_FALLBACKS[key] ?? {
    recognises: dbRow?.description || "Verified milestone activity on IdeaHub+.",
    whyItMatters:
      "Consistent participation and verifiable milestones help track your learning progress on IdeaHub+.",
    skillShown: "Active participation on IdeaHub+",
    howToEarn: dbRow?.description || "Meet the activity requirement shown in the rule above.",
    actionPath: "/achievements",
    actionLabel: "Back to Achievements",
  };

  return {
    recognises: dbRow?.recognises?.trim() || fallback.recognises,
    whyItMatters: dbRow?.why_it_matters?.trim() || fallback.whyItMatters,
    skillShown: dbRow?.skill_shown?.trim() || fallback.skillShown,
    howToEarn: dbRow?.how_to_earn?.trim() || fallback.howToEarn,
    actionPath: fallback.actionPath,
    actionLabel: fallback.actionLabel,
  };
}

export function formatExactBadgeRule(
  actionMetric: string,
  threshold: number,
  description?: string | null,
): {
  summary: string;
  formula: string;
  metricLabel: string;
} {
  const metricLabel = METRIC_LABELS[actionMetric] ?? actionMetric.replace(/_/g, " ");
  return {
    summary: description?.trim() || `${metricLabel} reaches ${threshold}`,
    formula: `${actionMetric} >= ${threshold}`,
    metricLabel,
  };
}

export function buildVerificationPath(code: string): string {
  return `/verify/${encodeURIComponent(code)}`;
}

export function buildVerificationUrl(code: string): string {
  const origin =
    typeof window !== "undefined" && window.location?.origin ? window.location.origin : "";
  return `${origin}${buildVerificationPath(code)}`;
}

export function buildLinkedInAddBadgeUrl(params: {
  badgeTitle: string;
  verificationUrl: string;
  code: string;
  awardedAt: string;
}): string {
  const url = new URL("https://www.linkedin.com/profile/add");
  url.searchParams.set("startTask", "CERTIFICATION_NAME");
  url.searchParams.set("name", `${params.badgeTitle} — IdeaHub+ Activity Badge`);
  url.searchParams.set("organizationName", "IdeaHub+");

  const date = new Date(params.awardedAt);
  if (!Number.isNaN(date.getTime())) {
    url.searchParams.set("issueYear", String(date.getUTCFullYear()));
    url.searchParams.set("issueMonth", String(date.getUTCMonth() + 1));
  }

  url.searchParams.set("certUrl", params.verificationUrl);
  url.searchParams.set("certId", params.code);
  return url.toString();
}
