import {
  Award, BookOpenCheck, Brain, CalendarCheck, Flag, GraduationCap, MessagesSquare,
  ShieldCheck, Target, Users, type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";

type Design = { icon: LucideIcon; from: string; to: string; shape: string };

// Outlines on a 100 x 100 grid. Each badge has its own outline and colour.
const DESIGNS: Record<string, Design> = {
  first_goal_done: { icon: Flag, from: "#34d399", to: "#047857", shape: "M50 4 92 20V52C92 76 73 90 50 97 27 90 8 76 8 52V20Z" },
  goal_crusher_5: { icon: Target, from: "#fb7185", to: "#be123c", shape: "M50 3 63 14 80 13 84 30 97 41 89 56 94 73 77 79 70 95 53 89 38 97 28 83 11 80 12 63 3 48 15 36 15 19 32 17Z" },
  streak_7: { icon: CalendarCheck, from: "#fbbf24", to: "#c2410c", shape: "M50 3C62 22 90 36 90 62 90 82 72 97 50 97S10 82 10 62C10 46 22 36 30 24 33 34 38 38 43 38 40 24 44 12 50 3Z" },
  quiz_starter_1: { icon: Brain, from: "#38bdf8", to: "#1d4ed8", shape: "M50 3 91 26.5V73.5L50 97 9 73.5V26.5Z" },
  quiz_ace_80: { icon: GraduationCap, from: "#a78bfa", to: "#5b21b6", shape: "M50 3 97 50 50 97 3 50Z" },
  quiz_master_3: { icon: Award, from: "#f472b6", to: "#9d174d", shape: "M50 3 62 35 97 37 70 59 79 93 50 74 21 93 30 59 3 37 38 35Z" },
  material_contributor_1: { icon: BookOpenCheck, from: "#2dd4bf", to: "#115e59", shape: "M18 6H82Q94 6 94 18V82Q94 94 82 94H18Q6 94 6 82V18Q6 6 18 6Z" },
  community_voice_5: { icon: MessagesSquare, from: "#818cf8", to: "#3730a3", shape: "M50 6C77 6 96 23 96 47S77 88 50 88C44 88 39 87 34 86L12 96 18 76C9 69 4 59 4 47 4 23 23 6 50 6Z" },
  community_builder_1: { icon: Users, from: "#a3e635", to: "#3f6212", shape: "M30 4H70L96 30V70L70 96H30L4 70V30Z" },
  verified_member: { icon: ShieldCheck, from: "#60a5fa", to: "#0f766e", shape: "M50 3A47 47 0 1 1 49.9 3Z" },
};
const FALLBACK: Design = DESIGNS.verified_member;

interface Props {
  badgeKey: string;
  title: string;
  unlocked?: boolean;
  size?: number;
  className?: string;
}

export function AchievementBadge({ badgeKey, title, unlocked = true, size = 64, className }: Props) {
  const design = DESIGNS[badgeKey] ?? FALLBACK;
  const Icon = design.icon;
  const gradient = `badge-${badgeKey}`;
  return (
    <span
      role="img"
      aria-label={`${title} badge${unlocked ? "" : " (locked)"}`}
      title={title}
      className={cn("relative inline-flex shrink-0 items-center justify-center", !unlocked && "grayscale opacity-45", className)}
      style={{ width: size, height: size }}
    >
      <svg viewBox="0 0 100 100" className="absolute inset-0 h-full w-full" aria-hidden="true">
        <defs>
          <linearGradient id={gradient} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor={design.from} />
            <stop offset="1" stopColor={design.to} />
          </linearGradient>
        </defs>
        <path d={design.shape} fill={`url(#${gradient})`} />
        <path d={design.shape} fill="none" stroke="#ffffff" strokeOpacity="0.55" strokeWidth="2.5" transform="translate(7 7) scale(0.86)" />
      </svg>
      <Icon className="relative text-white" style={{ width: size * 0.36, height: size * 0.36 }} aria-hidden="true" />
    </span>
  );
}
