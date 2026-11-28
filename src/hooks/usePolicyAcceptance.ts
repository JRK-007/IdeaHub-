import { useCallback, useRef, useState } from "react";
import { useUser } from "@clerk/clerk-react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/components/ui/use-toast";
import {
  CURRENT_GUIDELINES_VERSION,
  CURRENT_TERMS_VERSION,
  SAFETY_CONTACT_EMAIL,
} from "@/lib/policies";

interface PolicyAcceptanceState {
  termsAcceptedAt: string | null;
  guidelinesAcceptedAt: string | null;
  accepted: boolean;
  isSuspended: boolean;
  suspensionReason: string | null;
  suspendedUntil: string | null;
}

export function usePolicyAcceptance() {
  const { user, isSignedIn } = useUser();
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const [gateOpen, setGateOpen] = useState(false);
  const [pendingActionLabel, setPendingActionLabel] = useState("continue");
  const pendingCallbackRef = useRef<(() => void | Promise<void>) | null>(null);

  const queryKey = ["policy-acceptance", user?.id ?? "anon"];

  const { data, isLoading, refetch } = useQuery<PolicyAcceptanceState>({
    queryKey,
    enabled: Boolean(isSignedIn && user?.id),
    staleTime: 60_000,
    queryFn: async (): Promise<PolicyAcceptanceState> => {
      if (!user?.id) {
        return {
          termsAcceptedAt: null,
          guidelinesAcceptedAt: null,
          accepted: false,
          isSuspended: false,
          suspensionReason: null,
          suspendedUntil: null,
        };
      }

      const [acceptRes, suspRes] = await Promise.all([
        supabase
          .from("user_policy_acceptances")
          .select("policy_key, version, accepted_at")
          .eq("user_id", user.id),
        supabase
          .from("user_suspensions")
          .select("active, reason, suspended_until")
          .eq("user_id", user.id)
          .maybeSingle(),
      ]);

      const rows = acceptRes.data ?? [];
      const termsRow = rows.find(
        (r) => r.policy_key === "terms" && r.version === CURRENT_TERMS_VERSION,
      );
      const guidelinesRow = rows.find(
        (r) =>
          r.policy_key === "community_guidelines" &&
          r.version === CURRENT_GUIDELINES_VERSION,
      );

      const susp = suspRes.data;
      const isSuspended = Boolean(
        susp &&
          susp.active &&
          (!susp.suspended_until ||
            new Date(susp.suspended_until).getTime() > Date.now()),
      );

      return {
        termsAcceptedAt: termsRow?.accepted_at ?? null,
        guidelinesAcceptedAt: guidelinesRow?.accepted_at ?? null,
        accepted: Boolean(termsRow && guidelinesRow),
        isSuspended,
        suspensionReason: isSuspended ? susp?.reason ?? null : null,
        suspendedUntil: isSuspended ? susp?.suspended_until ?? null : null,
      };
    },
  });

  const acceptMutation = useMutation({
    mutationFn: async () => {
      if (!user?.id) throw new Error("Sign in required.");
      const nowIso = new Date().toISOString();
      const { error } = await supabase.from("user_policy_acceptances").upsert(
        [
          {
            user_id: user.id,
            policy_key: "terms",
            version: CURRENT_TERMS_VERSION,
            accepted_at: nowIso,
          },
          {
            user_id: user.id,
            policy_key: "community_guidelines",
            version: CURRENT_GUIDELINES_VERSION,
            accepted_at: nowIso,
          },
        ],
        { onConflict: "user_id,policy_key" },
      );
      if (error) throw error;
      return nowIso;
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey });
      setGateOpen(false);
      const cb = pendingCallbackRef.current;
      pendingCallbackRef.current = null;
      if (cb) {
        await cb();
      }
    },
    onError: (err) => {
      toast({
        title: "Could not record acceptance",
        description:
          err instanceof Error
            ? err.message
            : "Please try again or contact support.",
        variant: "destructive",
      });
    },
  });

  const requirePolicyAcceptance = useCallback(
    async (
      actionLabel: string,
      onProceed: () => void | Promise<void>,
    ): Promise<boolean> => {
      if (!user?.id) {
        toast({
          title: "Sign in required",
          description: `Please sign in to ${actionLabel}.`,
          variant: "destructive",
        });
        return false;
      }

      let current = data;
      if (!current) {
        const refreshed = await refetch();
        current = refreshed.data;
      }

      if (current?.isSuspended) {
        toast({
          title: "Account suspended",
          description: current.suspensionReason
            ? `Your account is currently suspended (${current.suspensionReason}). Email ${SAFETY_CONTACT_EMAIL} to appeal.`
            : `Your account is currently suspended. Email ${SAFETY_CONTACT_EMAIL} to appeal.`,
          variant: "destructive",
        });
        return false;
      }

      if (current?.accepted) {
        await onProceed();
        return true;
      }

      pendingCallbackRef.current = onProceed;
      setPendingActionLabel(actionLabel);
      setGateOpen(true);
      return false;
    },
    [data, refetch, toast, user?.id],
  );

  const handleDialogOpenChange = useCallback((open: boolean) => {
    setGateOpen(open);
    if (!open) {
      pendingCallbackRef.current = null;
    }
  }, []);

  return {
    isLoading,
    accepted: data?.accepted ?? false,
    termsAcceptedAt: data?.termsAcceptedAt ?? null,
    guidelinesAcceptedAt: data?.guidelinesAcceptedAt ?? null,
    isSuspended: data?.isSuspended ?? false,
    suspensionReason: data?.suspensionReason ?? null,
    suspendedUntil: data?.suspendedUntil ?? null,
    gateOpen,
    setGateOpen: handleDialogOpenChange,
    pendingActionLabel,
    acceptPolicies: () => acceptMutation.mutate(),
    isAccepting: acceptMutation.isPending,
    requirePolicyAcceptance,
  };
}
