import { useState, useCallback } from "react";
import { useClerk, useUser } from "@clerk/clerk-react";
import { useQueryClient } from "@tanstack/react-query";
import { useNavigate, Link } from "react-router-dom";
import {
  AlertTriangle,
  ArrowRightLeft,
  Loader2,
  RefreshCw,
  Trash2,
  Users,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { useToast } from "@/components/ui/use-toast";
import { useClerkSupabase } from "@/hooks/useClerkSupabase";

interface AdminCommunityCandidate {
  user_id: string;
  role: string;
  joined_at: string;
  display_name: string | null;
  avatar_url: string | null;
}

interface AdministeredCommunityInfo {
  id: string;
  name: string;
  description: string | null;
  member_count: number;
  created_at: string;
  candidates: AdminCommunityCandidate[];
}

type CommunityChoice =
  | { action: "transfer"; newAdminUserId: string }
  | { action: "delete" };

export function DeleteAccountSection() {
  const { user } = useUser();
  const { signOut } = useClerk();
  const { invokeFunction } = useClerkSupabase();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const { toast } = useToast();

  const [dialogOpen, setDialogOpen] = useState(false);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [communities, setCommunities] = useState<AdministeredCommunityInfo[]>([]);
  const [decisions, setDecisions] = useState<Record<string, CommunityChoice>>({});
  const [typedConfirmation, setTypedConfirmation] = useState("");
  const [deleting, setDeleting] = useState(false);

  const loadPreview = useCallback(async () => {
    setLoadingPreview(true);
    setPreviewError(null);
    const { data, error } = await invokeFunction<{
      success: boolean;
      administeredCommunities?: AdministeredCommunityInfo[];
      error?: string;
    }>("delete-account", { body: { action: "preview" } });

    if (error || !data?.success) {
      setPreviewError(error?.message || data?.error || "Could not load your communities.");
      setLoadingPreview(false);
      return;
    }

    const list = data.administeredCommunities ?? [];
    setCommunities(list);

    // Pre-populate transfer default only when eligible members exist; otherwise leave explicit choice unset
    const initial: Record<string, CommunityChoice> = {};
    for (const c of list) {
      if (c.candidates.length > 0) {
        initial[c.id] = { action: "transfer", newAdminUserId: c.candidates[0].user_id };
      }
    }
    setDecisions(initial);
    setLoadingPreview(false);
  }, [invokeFunction]);

  const handleOpenDialog = () => {
    setTypedConfirmation("");
    setDialogOpen(true);
    void loadPreview();
  };

  const setCommunityAction = (communityId: string, choice: CommunityChoice) => {
    setDecisions((prev) => ({ ...prev, [communityId]: choice }));
  };

  const allCommunitiesResolved =
    !loadingPreview &&
    !previewError &&
    communities.every((c) => {
      const choice = decisions[c.id];
      if (!choice) return false;
      if (choice.action === "delete") return true;
      return Boolean(choice.newAdminUserId);
    });

  const confirmationMatches = typedConfirmation.trim() === "DELETE";
  const canSubmit = allCommunitiesResolved && confirmationMatches && !deleting;

  const handleConfirmDelete = async () => {
    if (!canSubmit || !user) return;
    setDeleting(true);

    const { data, error } = await invokeFunction<{
      success: boolean;
      error?: string;
      summary?: {
        transferredCommunities: number;
        deletedCommunities: number;
        removedFiles: number;
      };
    }>("delete-account", {
      body: {
        action: "delete",
        confirmation: typedConfirmation.trim(),
        communityActions: decisions,
      },
    });

    if (error || !data?.success) {
      setDeleting(false);
      toast({
        title: "Account deletion failed",
        description: error?.message || data?.error || "Please review your selections and try again.",
        variant: "destructive",
      });
      return;
    }

    // Clear all local/session caches before signing out
    queryClient.clear();
    try {
      const keys = Object.keys(localStorage);
      for (const k of keys) {
        if (
          k.startsWith("loginHistory_") ||
          k.startsWith("streak_") ||
          k.startsWith("profile_") ||
          k.startsWith("coins_") ||
          k.startsWith("goals_") ||
          k.startsWith("ideahub_")
        ) {
          localStorage.removeItem(k);
        }
      }
      sessionStorage.clear();
    } catch {
      /* ignore */
    }

    setDialogOpen(false);
    toast({
      title: "Account deleted",
      description: "Your IdeaHub+ profile, files, and account have been permanently erased.",
    });

    await signOut(() => navigate("/", { replace: true }));
  };

  return (
    <>
      <Card
        id="danger-zone"
        className="p-6 border border-destructive/40 bg-card/80 backdrop-blur-sm"
      >
        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
          <div className="space-y-2 max-w-2xl">
            <h2 className="text-xl font-semibold flex items-center gap-2 text-destructive">
              <AlertTriangle className="w-5 h-5 shrink-0" />
              Delete Account
            </h2>
            <p className="text-sm text-muted-foreground leading-relaxed">
              Permanently delete your IdeaHub+ account, profile, uploaded resume and images,
              community posts, comments, goals, coins, and verification records. Any communities
              you administer must be transferred to another member or deleted.
            </p>
            <p className="text-xs text-muted-foreground">
              Need to request deletion without signing in?{" "}
              <Link to="/delete-account" className="text-primary underline hover:text-primary/80">
                View account deletion instructions
              </Link>
              .
            </p>
          </div>

          <Button
            type="button"
            variant="destructive"
            onClick={handleOpenDialog}
            className="gap-2 whitespace-nowrap shrink-0 self-start"
          >
            <Trash2 className="w-4 h-4" />
            Delete account
          </Button>
        </div>
      </Card>

      <Dialog open={dialogOpen} onOpenChange={(open) => !deleting && setDialogOpen(open)}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-destructive">
              <AlertTriangle className="w-5 h-5" />
              Permanently Delete Your Account
            </DialogTitle>
            <DialogDescription>
              This action is irreversible. Your IdeaHub+ data and Clerk login will be permanently removed.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-5 py-2">
            {/* Summary of erased items */}
            <div className="rounded-lg border border-border bg-muted/40 p-4 text-sm space-y-2">
              <p className="font-medium text-foreground">What will be permanently deleted:</p>
              <ul className="list-disc pl-5 space-y-1 text-muted-foreground">
                <li>Your profile, education, experience, links, cover image, and avatar</li>
                <li>Uploaded resume PDF/DOCX files and AI resume import logs</li>
                <li>Your community posts, comments, votes, notifications, and uploaded post media</li>
                <li>Your goals, progress logs, goal completions, coins, and daily reward history</li>
                <li>Your email and domain verification records, portal access, and Clerk account</li>
              </ul>
            </div>

            {/* Administered communities handling */}
            {loadingPreview && (
              <div className="flex items-center gap-2 text-sm text-muted-foreground py-4">
                <Loader2 className="w-4 h-4 animate-spin" />
                Checking communities you administer...
              </div>
            )}

            {previewError && (
              <Alert variant="destructive">
                <AlertTriangle className="h-4 w-4" />
                <AlertTitle>Could not verify community ownership</AlertTitle>
                <AlertDescription className="flex items-center justify-between gap-3 mt-1">
                  <span>{previewError}</span>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => void loadPreview()}
                    className="gap-1.5 shrink-0"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    Retry
                  </Button>
                </AlertDescription>
              </Alert>
            )}

            {!loadingPreview && !previewError && communities.length > 0 && (
              <div className="space-y-3">
                <Alert variant="destructive">
                  <Users className="h-4 w-4" />
                  <AlertTitle>
                    You administer {communities.length}{" "}
                    {communities.length === 1 ? "community" : "communities"}
                  </AlertTitle>
                  <AlertDescription>
                    Choose whether to transfer admin ownership to another member or permanently delete
                    each community before closing your account.
                  </AlertDescription>
                </Alert>

                <div className="space-y-3">
                  {communities.map((comm) => {
                    const currentChoice = decisions[comm.id];
                    const hasCandidates = comm.candidates.length > 0;

                    return (
                      <div
                        key={comm.id}
                        className="rounded-lg border border-border p-4 space-y-3 bg-background"
                      >
                        <div className="flex flex-wrap items-baseline justify-between gap-2">
                          <h4 className="font-semibold text-foreground">{comm.name}</h4>
                          <span className="text-xs text-muted-foreground tabular-nums">
                            {comm.member_count} {comm.member_count === 1 ? "member" : "members"}
                          </span>
                        </div>

                        <div className="flex flex-wrap gap-2">
                          <Button
                            type="button"
                            size="sm"
                            variant={currentChoice?.action === "transfer" ? "default" : "outline"}
                            disabled={!hasCandidates || deleting}
                            onClick={() =>
                              setCommunityAction(comm.id, {
                                action: "transfer",
                                newAdminUserId:
                                  currentChoice?.action === "transfer"
                                    ? currentChoice.newAdminUserId
                                    : comm.candidates[0]?.user_id ?? "",
                              })
                            }
                            className="gap-1.5"
                          >
                            <ArrowRightLeft className="w-3.5 h-3.5" />
                            Transfer ownership
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant={currentChoice?.action === "delete" ? "destructive" : "outline"}
                            disabled={deleting}
                            onClick={() => setCommunityAction(comm.id, { action: "delete" })}
                            className="gap-1.5"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            Delete community
                          </Button>
                        </div>

                        {!hasCandidates && (
                          <p className="text-xs text-muted-foreground">
                            No other members belong to this community, so it cannot be transferred.
                            Select &ldquo;Delete community&rdquo; above to confirm removal.
                          </p>
                        )}

                        {currentChoice?.action === "transfer" && hasCandidates && (
                          <div className="space-y-1.5">
                            <Label htmlFor={`transfer-${comm.id}`} className="text-xs">
                              New community admin
                            </Label>
                            <Select
                              value={currentChoice.newAdminUserId}
                              onValueChange={(val) =>
                                setCommunityAction(comm.id, {
                                  action: "transfer",
                                  newAdminUserId: val,
                                })
                              }
                              disabled={deleting}
                            >
                              <SelectTrigger id={`transfer-${comm.id}`}>
                                <SelectValue placeholder="Select a member" />
                              </SelectTrigger>
                              <SelectContent>
                                {comm.candidates.map((cand) => (
                                  <SelectItem key={cand.user_id} value={cand.user_id}>
                                    {(cand.display_name || "Member") + " · " + cand.role}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </div>
                        )}

                        {currentChoice?.action === "delete" && (
                          <p className="text-xs text-destructive">
                            Warning: Deleting &ldquo;{comm.name}&rdquo; permanently removes all posts,
                            media, and memberships inside it for all members.
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Typed confirmation */}
            <div className="space-y-2 pt-2 border-t border-border">
              <Label htmlFor="delete-typed-confirmation" className="text-sm font-medium">
                Type <span className="font-mono font-bold text-destructive">DELETE</span> to confirm
              </Label>
              <Input
                id="delete-typed-confirmation"
                value={typedConfirmation}
                onChange={(e) => setTypedConfirmation(e.target.value)}
                placeholder="DELETE"
                autoComplete="off"
                disabled={deleting}
                className="font-mono"
              />
            </div>
          </div>

          <DialogFooter className="gap-2 sm:gap-0">
            <Button
              type="button"
              variant="outline"
              onClick={() => setDialogOpen(false)}
              disabled={deleting}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={!canSubmit}
              onClick={() => void handleConfirmDelete()}
              className="gap-2"
            >
              {deleting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Deleting account...
                </>
              ) : (
                <>
                  <Trash2 className="w-4 h-4" />
                  Permanently Delete Account
                </>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
