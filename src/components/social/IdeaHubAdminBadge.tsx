import { cn } from "@/lib/utils";

export const OFFICIAL_ADMIN_AVATAR = "/ideahub-admin-avatar.svg";

export function getEffectiveAvatarUrl(
  avatarUrl: string | null | undefined,
  isAdmin?: boolean | null,
): string {
  const trimmed = avatarUrl?.trim();
  if (trimmed) return trimmed;
  if (isAdmin) return OFFICIAL_ADMIN_AVATAR;
  return "";
}

interface IdeaHubAdminBadgeProps {
  size?: "xs" | "sm" | "md";
  showLabel?: boolean;
  label?: string;
  className?: string;
}

export function IdeaHubAdminBadge({
  size = "sm",
  showLabel = true,
  label = "IdeaHub+ Official",
  className,
}: IdeaHubAdminBadgeProps) {
  const iconSize =
    size === "xs" ? "w-3.5 h-3.5" : size === "md" ? "w-4.5 h-4.5" : "w-4 h-4";
  const textClass =
    size === "xs"
      ? "text-[10px] px-1.5 py-0.5"
      : size === "md"
        ? "text-xs px-2.5 py-1"
        : "text-[11px] px-2 py-0.5";

  return (
    <span
      title="Verified IdeaHub+ Official Admin Account"
      className={cn(
        "inline-flex items-center gap-1 rounded-md border border-emerald-500/35 bg-gradient-to-r from-emerald-500/15 via-sky-500/10 to-amber-500/15 font-semibold text-emerald-700 dark:text-emerald-300 shrink-0",
        textClass,
        className,
      )}
    >
      <svg
        viewBox="0 0 24 24"
        fill="none"
        aria-hidden="true"
        className={cn("shrink-0", iconSize)}
      >
        <path
          d="M12 2L20 5.4V11.8C20 16.9 16.6 20.7 12 22.2C7.4 20.7 4 16.9 4 11.8V5.4L12 2Z"
          className="fill-emerald-500/20 stroke-emerald-600 dark:stroke-emerald-400"
          strokeWidth="1.8"
          strokeLinejoin="round"
        />
        <path
          d="M12 6.8L13.4 10.6L17.2 12L13.4 13.4L12 17.2L10.6 13.4L6.8 12L10.6 10.6L12 6.8Z"
          className="fill-amber-500 dark:fill-amber-400"
        />
      </svg>
      {showLabel && <span>{label}</span>}
    </span>
  );
}
