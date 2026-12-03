import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { useUser } from "@clerk/react";
import { supabase } from "@/integrations/supabase/client";
import { rankCommunities } from "@/lib/recommend";
import { useUserBlocks } from "@/hooks/useUserBlocks";

export interface ListedCommunity {
  id: string;
  name: string;
  description: string | null;
  purpose: string | null;
  member_count: number;
  admin_user_id: string;
  category: string | null;
}

/** Real communities from the database, closest to the member's interests first. */
export function useRankedCommunities() {
  const { user } = useUser();
  const { isBlocked } = useUserBlocks();

  const communities = useQuery({
    queryKey: ["listed-communities", user?.id ?? "anon"],
    queryFn: async (): Promise<ListedCommunity[]> => {
      const { data, error } = await supabase
        .from("communities")
        .select("id, name, description, purpose, member_count, admin_user_id, interest_categories (name)")
        .order("member_count", { ascending: false })
        .limit(200);
      if (error) throw error;
      return (data ?? []).map(({ interest_categories, ...row }) => ({
        ...row,
        category: (interest_categories as { name: string } | null)?.name ?? null,
      }));
    },
  });

  const interests = useQuery({
    queryKey: ["my-interests", user?.id],
    enabled: !!user?.id,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("profiles")
        .select("expertise")
        .eq("user_id", user!.id)
        .maybeSingle();
      if (error) throw error;
      return data?.expertise ?? [];
    },
  });

  const ranked = useMemo(
    () => rankCommunities((communities.data ?? []).filter((c) => !isBlocked(c.admin_user_id)), interests.data ?? []),
    [communities.data, interests.data, isBlocked],
  );

  return {
    ranked,
    interests: interests.data ?? [],
    isLoading: communities.isLoading,
    isError: communities.isError,
    refetch: communities.refetch,
  };
}
