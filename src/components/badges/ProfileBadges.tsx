import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { AchievementBadge } from "./AchievementBadge";

/** Badges a member has earned. `own` reads the member's private rows, otherwise the public view. */
export function ProfileBadges({ userId, own = false }: { userId: string; own?: boolean }) {
  const { data } = useQuery({
    queryKey: ["profile-badges", userId, own],
    enabled: !!userId,
    queryFn: async () => {
      // `public_badges` is newer than the generated database types.
      const client = supabase as unknown as {
        from: (table: string) => {
          select: (columns: string) => {
            eq: (column: string, value: string) => Promise<{ data: { badge_key: string }[] | null; error: Error | null }>;
          };
        };
      };
      const earned = await client.from(own ? "user_badges" : "public_badges").select("badge_key").eq("user_id", userId);
      if (earned.error) throw earned.error;
      const keys = new Set((earned.data ?? []).map((row) => row.badge_key));
      if (!keys.size) return [];
      const definitions = await supabase.from("badge_definitions").select("key, title").order("sort_order");
      if (definitions.error) throw definitions.error;
      return (definitions.data ?? []).filter((d) => keys.has(d.key));
    },
  });

  if (!data) return null;
  if (!data.length && !own) return null;
  return (
    <section className="space-y-3">
      <h2 className="text-lg font-semibold text-foreground">Badges</h2>
      {data.length ? (
        <ul className="flex flex-wrap gap-3">
          {data.map((badge) => (
            <li key={badge.key}>
              <Link
                to={`/badges/${badge.key}`}
                className="group flex w-24 flex-col items-center gap-1.5 rounded-lg p-2 text-center transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <AchievementBadge
                  badgeKey={badge.key}
                  title={badge.title}
                  className="transition-transform group-hover:scale-105"
                />
                <span className="text-xs text-muted-foreground group-hover:text-foreground">
                  {badge.title}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">
          No badges yet. <Link to="/achievements" className="text-primary underline">See how to earn them</Link>.
        </p>
      )}
    </section>
  );
}
