import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth, useUser } from "@clerk/react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useClerkSupabase } from "@/hooks/useClerkSupabase";
import { useAiQuota } from "@/hooks/useAiQuota";
import {
  cleanEduStr,
  deduplicateEducationList,
  findDuplicateEducationIndices,
  formatEducationSummary,
  normalizeEducationKey,
  type RawEducationItem,
} from "@/lib/educationDedup";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  CAREER_ROADMAP_DISCLAIMER,
  SUGGESTED_TARGET_ROLES,
  UNVERIFIED_GUIDANCE_LABEL,
  isSafeHttpsUrl,
  type PersonalizedRoadmap,
  type ProfileCareerSnapshot,
  type SkillRatingInput,
  type TrustedCareerSource,
} from "@/lib/career";
import {
  AlertCircle,
  BookOpen,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Circle,
  Compass,
  ExternalLink,
  FileText,
  FolderGit2,
  Info,
  Loader2,
  Plus,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";

const RATING_LABELS: Record<number, string> = {
  1: "1 · New",
  2: "2 · Basic",
  3: "3 · Working",
  4: "4 · Strong",
  5: "5 · Deep",
};

const QUICK_WEEKLY_HOURS = [5, 10, 15, 25] as const;

interface PersonalizedRoadmapSectionProps {
  refreshSignal?: number;
}

export function PersonalizedRoadmapSection({
  refreshSignal = 0,
}: PersonalizedRoadmapSectionProps) {
  const { user, isSignedIn, isLoaded } = useUser();
  const { getToken } = useAuth();
  const { invokeFunction } = useClerkSupabase();
  const quota = useAiQuota("career_roadmap");

  const [loadingContext, setLoadingContext] = useState(false);
  const [contextError, setContextError] = useState<string | null>(null);
  const [profileSnapshot, setProfileSnapshot] = useState<ProfileCareerSnapshot | null>(null);
  const [roadmaps, setRoadmaps] = useState<PersonalizedRoadmap[]>([]);
  const [trustedSources, setTrustedSources] = useState<TrustedCareerSource[]>([]);
  const [selectedRoadmapId, setSelectedRoadmapId] = useState<string | null>(null);

  // Education items management (shows duplicates & lets user delete right from Career)
  type CareerEduEntry = {
    uid: string;
    source: "profile" | "user_education";
    profileIndex?: number;
    rowId?: string;
    label: string;
    normKey: string;
    isDuplicate: boolean;
  };
  const [eduEntries, setEduEntries] = useState<CareerEduEntry[]>([]);
  const [rawProfileEdu, setRawProfileEdu] = useState<RawEducationItem[]>([]);
  const [showEduManager, setShowEduManager] = useState(false);
  const [mutatingEdu, setMutatingEdu] = useState(false);

  // Generator Form State
  const [targetRole, setTargetRole] = useState("");
  const [weeklyHours, setWeeklyHours] = useState<string>("10");
  const [skillRatings, setSkillRatings] = useState<SkillRatingInput[]>([]);
  const [newSkillText, setNewSkillText] = useState("");
  const [ratingsSeeded, setRatingsSeeded] = useState(false);
  const [generating, setGenerating] = useState(false);

  // Progress / Delete / Trusted sources drawer UI state
  const [togglingStepKey, setTogglingStepKey] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<PersonalizedRoadmap | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [showSourcesPanel, setShowSourcesPanel] = useState(false);

  const loadLocalRoadmaps = useCallback((): PersonalizedRoadmap[] => {
    if (!user?.id) return [];
    try {
      const raw = localStorage.getItem(`ideahub_local_roadmaps_${user.id}`);
      const parsed = raw ? (JSON.parse(raw) as PersonalizedRoadmap[]) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }, [user?.id]);

  const saveLocalRoadmap = useCallback(
    (rm: PersonalizedRoadmap) => {
      if (!user?.id) return;
      try {
        const current = loadLocalRoadmaps().filter((x) => x.id !== rm.id);
        localStorage.setItem(
          `ideahub_local_roadmaps_${user.id}`,
          JSON.stringify([rm, ...current].slice(0, 15)),
        );
      } catch {
        // Ignore
      }
    },
    [loadLocalRoadmaps, user?.id],
  );

  const loadEducationEntries = useCallback(async () => {
    if (!user?.id) return;
    try {
      const [{ data: prof }, { data: eduRows }] = await Promise.all([
        supabase.from("profiles").select("education").eq("user_id", user.id).maybeSingle(),
        supabase
          .from("user_education")
          .select("id, degree, class, department, graduation_year, institutions(name)")
          .eq("user_id", user.id),
      ]);

      const profArr: RawEducationItem[] = Array.isArray(prof?.education)
        ? (prof.education as RawEducationItem[])
        : [];
      setRawProfileEdu(profArr);

      const seen = new Set<string>();
      const list: CareerEduEntry[] = [];

      profArr.forEach((item, idx) => {
        const key = normalizeEducationKey(item);
        const dup = key.replace(/\|/g, "") ? seen.has(key) : false;
        if (key.replace(/\|/g, "")) seen.add(key);
        list.push({
          uid: `prof-${idx}`,
          source: "profile",
          profileIndex: idx,
          label: formatEducationSummary(item),
          normKey: key,
          isDuplicate: dup,
        });
      });

      ((eduRows ?? []) as Array<Record<string, unknown>>).forEach((row) => {
        const inst = row.institutions as { name?: string } | null;
        const item: RawEducationItem = {
          school: inst?.name || "",
          degree: cleanEduStr(row.degree || row.class),
          field: cleanEduStr(row.department),
          graduation_year: row.graduation_year as number | null,
        };
        const key = normalizeEducationKey(item);
        const dup = key.replace(/\|/g, "") ? seen.has(key) : false;
        if (key.replace(/\|/g, "")) seen.add(key);
        list.push({
          uid: `row-${String(row.id)}`,
          source: "user_education",
          rowId: String(row.id),
          label: formatEducationSummary(item),
          normKey: key,
          isDuplicate: dup,
        });
      });

      setEduEntries(list);
    } catch {
      // Ignore education load error
    }
  }, [user?.id]);

  const loadContext = useCallback(async () => {
    if (!isSignedIn) return;
    setLoadingContext(true);
    setContextError(null);

    const { data, error } = await invokeFunction<{
      success: boolean;
      profileSnapshot?: ProfileCareerSnapshot;
      roadmaps?: PersonalizedRoadmap[];
      trustedSources?: TrustedCareerSource[];
      error?: string;
    }>("career", {
      body: { action: "get_profile_career_context" },
    });

    setLoadingContext(false);

    if (error || !data?.success) {
      setContextError(error?.message || data?.error || "Could not load your career context.");
      return;
    }

    const snap = data.profileSnapshot ?? null;
    const remoteSaved = data.roadmaps ?? [];
    const localSaved = loadLocalRoadmaps().filter(
      (lr) => !remoteSaved.some((rr) => rr.id === lr.id),
    );
    const saved = [...remoteSaved, ...localSaved];

    setProfileSnapshot(snap);
    setRoadmaps(saved);
    setTrustedSources(data.trustedSources ?? []);

    setSelectedRoadmapId((prev) => {
      if (prev && saved.some((r) => r.id === prev)) return prev;
      return saved[0]?.id ?? null;
    });

    if (!ratingsSeeded && snap && snap.skills.length > 0) {
      setSkillRatings(
        snap.skills.slice(0, 8).map((skill) => ({
          skill,
          rating: 3,
        })),
      );
      setRatingsSeeded(true);
    }

    void loadEducationEntries();
  }, [invokeFunction, isSignedIn, loadEducationEntries, loadLocalRoadmaps, ratingsSeeded]);

  useEffect(() => {
    if (isLoaded && isSignedIn) {
      void loadContext();
    }
  }, [isLoaded, isSignedIn, loadContext, refreshSignal]);

  const handleDeleteSingleEducation = async (entry: (typeof eduEntries)[number]) => {
    if (!user?.id) return;
    setMutatingEdu(true);
    try {
      if (entry.source === "profile" && typeof entry.profileIndex === "number") {
        const nextArr = rawProfileEdu.filter((_, i) => i !== entry.profileIndex);
        const { error } = await supabase
          .from("profiles")
          .update({ education: nextArr } as never)
          .eq("user_id", user.id);
        if (error) throw error;
      } else if (entry.source === "user_education" && entry.rowId) {
        const { error } = await supabase
          .from("user_education")
          .delete()
          .eq("id", entry.rowId)
          .eq("user_id", user.id);
        if (error) throw error;
      }
      toast.success("Education entry deleted.");
      await loadContext();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not delete education entry.");
    } finally {
      setMutatingEdu(false);
    }
  };

  const handleDeduplicateEducation = async () => {
    if (!user?.id) return;
    setMutatingEdu(true);
    try {
      const dupIndices = findDuplicateEducationIndices(rawProfileEdu);
      const dedupedProfile = deduplicateEducationList(rawProfileEdu);
      if (dupIndices.length > 0) {
        const { error } = await supabase
          .from("profiles")
          .update({ education: dedupedProfile } as never)
          .eq("user_id", user.id);
        if (error) throw error;
      }

      const seenRowKeys = new Set<string>(dedupedProfile.map(normalizeEducationKey));
      const dupRowIds: string[] = [];
      for (const e of eduEntries) {
        if (e.source === "user_education" && e.rowId) {
          if (seenRowKeys.has(e.normKey)) dupRowIds.push(e.rowId);
          else seenRowKeys.add(e.normKey);
        }
      }
      if (dupRowIds.length > 0) {
        const { error } = await supabase
          .from("user_education")
          .delete()
          .in("id", dupRowIds)
          .eq("user_id", user.id);
        if (error) throw error;
      }

      toast.success("Removed duplicate education entries.");
      await loadContext();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not remove duplicates.");
    } finally {
      setMutatingEdu(false);
    }
  };

  const handleSetRating = (skillName: string, rating: number) => {
    setSkillRatings((prev) =>
      prev.map((item) =>
        item.skill.toLowerCase() === skillName.toLowerCase()
          ? { ...item, rating }
          : item,
      ),
    );
  };

  const handleAddSkillToRate = () => {
    const clean = newSkillText.trim().slice(0, 60);
    if (!clean) return;
    if (skillRatings.some((s) => s.skill.toLowerCase() === clean.toLowerCase())) {
      toast.info(`${clean} is already in your skill ratings.`);
      return;
    }
    if (skillRatings.length >= 20) {
      toast.info("You can rate up to 20 key skills per roadmap.");
      return;
    }
    setSkillRatings((prev) => [...prev, { skill: clean, rating: 2 }]);
    setNewSkillText("");
  };

  const handleRemoveSkill = (skillName: string) => {
    setSkillRatings((prev) =>
      prev.filter((item) => item.skill.toLowerCase() !== skillName.toLowerCase()),
    );
  };

  const handleGenerateRoadmap = async (e: React.FormEvent) => {
    e.preventDefault();
    const role = targetRole.trim();
    if (role.length < 2) {
      toast.error("Enter a target role (for example Embedded Engineer or Backend Developer).");
      return;
    }

    const hrs = Number(weeklyHours);
    if (!Number.isInteger(hrs) || hrs < 1 || hrs > 60) {
      toast.error("Weekly study hours must be a whole number between 1 and 60.");
      return;
    }

    if (quota.isLimitReached) {
      toast.error(quota.limitMessage);
      return;
    }

    setGenerating(true);
    const { data, error } = await invokeFunction<{
      success: boolean;
      roadmap?: PersonalizedRoadmap;
      quota?: { used: number; limit: number; remaining: number; resetAt: string };
      error?: string;
    }>("career", {
      body: {
        action: "generate_personalized_roadmap",
        targetRole: role,
        weeklyHours: hrs,
        skillRatings,
      },
    });

    if (data?.quota) {
      quota.applyServerQuota(data.quota);
    }

    if (!error && data?.success && data.roadmap) {
      setGenerating(false);
      const created = data.roadmap;
      setRoadmaps((prev) => [created, ...prev.filter((r) => r.id !== created.id)]);
      setSelectedRoadmapId(created.id);
      toast.success("Personalized roadmap generated and saved.");
      return;
    }

    // Fallback to local Express Gemini endpoint if remote Supabase function fails
    try {
      const token = await getToken();
      if (token) {
        const localRes = await fetch("/api/ai/career-roadmap", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            targetRole: role,
            weeklyHours: hrs,
            skillRatings,
            profileSnapshot: profileSnapshot ?? {},
          }),
        });
        const localJson = (await localRes.json().catch(() => ({}))) as {
          success?: boolean;
          data?: {
            starting_level?: "Beginner" | "Intermediate" | "Advanced";
            summary?: string;
            known_skills?: string[];
            skill_gaps?: string[];
            estimated_total_hours?: number;
            estimated_weeks?: number;
            steps?: Array<{
              title: string;
              description: string;
              estimated_hours: number;
              estimated_weeks: number;
              project_title: string;
              project_description: string;
              free_resource_label: string;
              free_resource_notes?: string;
            }>;
          };
          error?: string;
        };

        if (localRes.ok && localJson.success && localJson.data?.steps?.length) {
          const nowIso = new Date().toISOString();
          const d = localJson.data;
          const localRoadmap: PersonalizedRoadmap = {
            id: `local-${Date.now()}`,
            user_id: user?.id ?? "local",
            target_role: role,
            weekly_hours: hrs,
            skill_ratings: skillRatings,
            starting_level: d.starting_level || "Beginner",
            summary: d.summary || `Custom ${role} roadmap at ${hrs} hrs/week.`,
            known_skills: d.known_skills ?? [],
            skill_gaps: d.skill_gaps ?? [],
            profile_snapshot: profileSnapshot ?? {
              skills: [],
              educationCount: eduEntries.length,
              experienceCount: 0,
              educationSummary: [],
              experienceSummary: [],
              hasParsedResume: false,
              parsedResumeSkillsCount: 0,
              background: null,
            },
            estimated_total_hours: Number(d.estimated_total_hours) || 40,
            estimated_weeks: Number(d.estimated_weeks) || Math.max(1, Math.ceil(40 / hrs)),
            steps: d.steps.map((s, idx) => ({
              id: `step-${idx + 1}`,
              order: idx + 1,
              title: s.title,
              description: s.description,
              estimatedHours: Number(s.estimated_hours) || 8,
              estimatedWeeks: Number(s.estimated_weeks) || 1,
              projectTitle: s.project_title,
              projectDescription: s.project_description,
              freeResourceLabel: s.free_resource_label,
              freeResourceNotes: s.free_resource_notes ?? null,
              trustedSourceId: null,
              sourceTitle: null,
              sourcePublisher: null,
              sourceUrl: null,
              sourceDate: null,
              sourceVerified: false,
              guidanceLabel: UNVERIFIED_GUIDANCE_LABEL,
            })),
            completed_step_ids: [],
            created_at: nowIso,
            updated_at: nowIso,
          };
          saveLocalRoadmap(localRoadmap);
          setRoadmaps((prev) => [localRoadmap, ...prev]);
          setSelectedRoadmapId(localRoadmap.id);
          setGenerating(false);
          toast.success("Personalized roadmap generated!");
          return;
        }
      }
    } catch {
      // Fall through to error message
    }

    setGenerating(false);
    const errMsg = error?.message || data?.error || "Could not generate personalized roadmap.";
    if (errMsg.toLowerCase().includes("daily limit")) {
      quota.markLimitReached();
    }
    toast.error(errMsg);
  };

  const handleToggleStep = async (roadmapId: string, stepId: string) => {
    if (roadmapId.startsWith("local-")) {
      setRoadmaps((prev) =>
        prev.map((rm) => {
          if (rm.id !== roadmapId) return rm;
          const exists = rm.completed_step_ids.includes(stepId);
          const nextIds = exists
            ? rm.completed_step_ids.filter((x) => x !== stepId)
            : [...rm.completed_step_ids, stepId];
          const updated = { ...rm, completed_step_ids: nextIds };
          saveLocalRoadmap(updated);
          return updated;
        }),
      );
      return;
    }

    const busyKey = `${roadmapId}:${stepId}`;
    setTogglingStepKey(busyKey);

    const { data, error } = await invokeFunction<{
      success: boolean;
      roadmapId?: string;
      stepId?: string;
      completedStepIds?: string[];
      error?: string;
    }>("career", {
      body: {
        action: "toggle_personalized_step",
        roadmapId,
        stepId,
      },
    });

    setTogglingStepKey(null);

    if (error || !data?.success || !Array.isArray(data.completedStepIds)) {
      toast.error(error?.message || data?.error || "Could not update step progress.");
      return;
    }

    const nextIds = data.completedStepIds;
    setRoadmaps((prev) =>
      prev.map((rm) =>
        rm.id === roadmapId
          ? { ...rm, completed_step_ids: nextIds }
          : rm,
      ),
    );
  };

  const handleDeleteRoadmap = async () => {
    if (!deleteTarget) return;
    if (deleteTarget.id.startsWith("local-")) {
      if (user?.id) {
        const nextLocal = loadLocalRoadmaps().filter((r) => r.id !== deleteTarget.id);
        localStorage.setItem(`ideahub_local_roadmaps_${user.id}`, JSON.stringify(nextLocal));
      }
      const remainingList = roadmaps.filter((r) => r.id !== deleteTarget.id);
      setRoadmaps(remainingList);
      if (selectedRoadmapId === deleteTarget.id) {
        setSelectedRoadmapId(remainingList[0]?.id ?? null);
      }
      setDeleteTarget(null);
      toast.success("Roadmap deleted.");
      return;
    }

    setDeleting(true);
    const { data, error } = await invokeFunction<{
      success: boolean;
      deletedId?: string;
      error?: string;
    }>("career", {
      body: {
        action: "delete_personalized_roadmap",
        roadmapId: deleteTarget.id,
      },
    });
    setDeleting(false);

    if (error || !data?.success) {
      toast.error(error?.message || data?.error || "Could not delete roadmap.");
      return;
    }

    const remainingList = roadmaps.filter((r) => r.id !== deleteTarget.id);
    setRoadmaps(remainingList);
    if (selectedRoadmapId === deleteTarget.id) {
      setSelectedRoadmapId(remainingList[0]?.id ?? null);
    }
    setDeleteTarget(null);
    toast.success("Roadmap deleted.");
  };

  if (isLoaded && !isSignedIn) {
    return (
      <div className="rounded-lg border border-border bg-card p-8 text-center space-y-4">
        <Compass className="h-8 w-8 text-primary mx-auto" />
        <div className="space-y-1.5 max-w-lg mx-auto">
          <h2 className="text-lg font-semibold">Build Your Personalized Career Roadmap</h2>
          <p className="text-sm text-muted-foreground">
            Sign in so IdeaHub+ can read your profile skills, education, experience, and parsed
            resume to generate an ordered step-by-step plan starting from your current level.
          </p>
        </div>
        <Link to="/sign-in">
          <Button size="sm">Sign in to Continue</Button>
        </Link>
        <p className="text-xs text-muted-foreground pt-2">{CAREER_ROADMAP_DISCLAIMER}</p>
      </div>
    );
  }

  if (loadingContext && !profileSnapshot) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-28 w-full rounded-lg" />
        <Skeleton className="h-72 w-full rounded-lg" />
      </div>
    );
  }

  if (contextError && !profileSnapshot) {
    return (
      <div className="rounded-lg border border-border bg-card p-8 text-center space-y-3">
        <AlertCircle className="h-7 w-7 text-destructive mx-auto" />
        <p className="text-sm text-destructive">{contextError}</p>
        <Button type="button" size="sm" variant="outline" onClick={() => void loadContext()}>
          Retry
        </Button>
      </div>
    );
  }

  const activeRoadmap =
    roadmaps.find((r) => r.id === selectedRoadmapId) ?? roadmaps[0] ?? null;

  const activeTotalSteps = activeRoadmap?.steps.length ?? 0;
  const activeCompletedSet = new Set(activeRoadmap?.completed_step_ids ?? []);
  const activeCompletedCount =
    activeRoadmap?.steps.filter((s) => activeCompletedSet.has(s.id)).length ?? 0;
  const activeProgressPct =
    activeTotalSteps > 0 ? Math.round((activeCompletedCount / activeTotalSteps) * 100) : 0;

  return (
    <div className="space-y-6">
      {/* Honest Expectation Notice */}
      <div
        role="note"
        className="rounded-lg border border-border bg-muted/40 px-4 py-3 flex items-start gap-3 text-sm"
      >
        <Info className="h-4 w-4 text-primary shrink-0 mt-0.5" />
        <div className="space-y-0.5">
          <p className="font-medium text-foreground">{CAREER_ROADMAP_DISCLAIMER}</p>
          <p className="text-xs text-muted-foreground">
            Citations are restricted strictly to admin-verified trusted sources. Steps without a
            matching trusted source are clearly marked as &ldquo;{UNVERIFIED_GUIDANCE_LABEL}&rdquo;.
          </p>
        </div>
      </div>

      {/* Detected Profile & Resume Context + Generator Form */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <form
          onSubmit={handleGenerateRoadmap}
          className="lg:col-span-7 rounded-lg border border-border bg-card p-5 space-y-5"
        >
          <div className="flex flex-wrap items-start justify-between gap-2 border-b border-border pb-4">
            <div className="space-y-1">
              <h2 className="text-lg font-semibold flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-primary" />
                Generate Personalized Roadmap
              </h2>
              <p className="text-xs text-muted-foreground">
                Tailored to your existing profile, parsed resume, self-rated skills, and weekly
                study budget.
              </p>
            </div>
            <p className="text-xs font-medium text-muted-foreground tabular-nums">
              {quota.remaining} of {quota.limit} left today
            </p>
          </div>

          {/* Target Role */}
          <div className="space-y-2">
            <Label htmlFor="personalized-target-role">Target Role</Label>
            <Input
              id="personalized-target-role"
              value={targetRole}
              onChange={(e) => setTargetRole(e.target.value)}
              placeholder="e.g. Embedded Systems Engineer, Backend Developer, Data Analyst"
              maxLength={140}
              disabled={generating}
            />
            <div className="flex flex-wrap gap-1.5 pt-0.5">
              {SUGGESTED_TARGET_ROLES.map((role) => {
                const selected = targetRole.trim().toLowerCase() === role.toLowerCase();
                return (
                  <Button
                    key={role}
                    type="button"
                    size="sm"
                    variant={selected ? "default" : "outline"}
                    onClick={() => setTargetRole(role)}
                    disabled={generating}
                    className="h-7 px-2.5 text-xs"
                  >
                    {role}
                  </Button>
                );
              })}
            </div>
          </div>

          {/* Weekly Study Hours */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-end">
            <div className="space-y-1.5">
              <Label htmlFor="personalized-weekly-hours">Weekly Study Hours (1–60)</Label>
              <Input
                id="personalized-weekly-hours"
                type="number"
                min={1}
                max={60}
                value={weeklyHours}
                onChange={(e) => setWeeklyHours(e.target.value)}
                disabled={generating}
              />
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs text-muted-foreground mr-1">Quick set:</span>
              {QUICK_WEEKLY_HOURS.map((hrs) => (
                <Button
                  key={hrs}
                  type="button"
                  size="sm"
                  variant={Number(weeklyHours) === hrs ? "default" : "outline"}
                  onClick={() => setWeeklyHours(String(hrs))}
                  disabled={generating}
                  className="h-8 px-2.5 text-xs tabular-nums"
                >
                  {hrs}h/wk
                </Button>
              ))}
            </div>
          </div>

          {/* Skill Self-Rating */}
          <div className="space-y-3 border-t border-border pt-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <Label className="text-sm font-medium">
                  Self-Rate Key Skills (1 = New, 5 = Strong)
                </Label>
                <p className="text-xs text-muted-foreground">
                  Pre-filled from your profile and parsed resume. Add role skills you want weighed.
                </p>
              </div>
            </div>

            <div className="flex gap-2">
              <Input
                value={newSkillText}
                onChange={(e) => setNewSkillText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    handleAddSkillToRate();
                  }
                }}
                placeholder="Add a skill to rate (e.g. C++, SQL, Docker, RTOS)"
                maxLength={60}
                disabled={generating}
                aria-label="Add skill to self-rate"
              />
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleAddSkillToRate}
                disabled={generating || !newSkillText.trim()}
                className="shrink-0 gap-1"
              >
                <Plus className="h-3.5 w-3.5" />
                Add
              </Button>
            </div>

            {skillRatings.length === 0 ? (
              <p className="text-xs text-muted-foreground py-2">
                No skills added yet. Add 2–5 relevant skills above or keep your profile skills empty
                to start from foundational beginner steps.
              </p>
            ) : (
              <div className="divide-y divide-border rounded-md border border-border">
                {skillRatings.map((item) => (
                  <div
                    key={item.skill}
                    className="px-3 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                  >
                    <div className="flex items-center justify-between gap-2 min-w-0">
                      <span className="text-sm font-medium truncate">{item.skill}</span>
                      <span className="text-xs text-muted-foreground sm:hidden tabular-nums">
                        {RATING_LABELS[item.rating]}
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className="hidden sm:inline text-xs text-muted-foreground mr-1.5 tabular-nums">
                        {RATING_LABELS[item.rating]}
                      </span>
                      {[1, 2, 3, 4, 5].map((score) => (
                        <Button
                          key={score}
                          type="button"
                          size="sm"
                          variant={item.rating === score ? "default" : "outline"}
                          onClick={() => handleSetRating(item.skill, score)}
                          disabled={generating}
                          aria-label={`Rate ${item.skill} ${score} out of 5`}
                          aria-pressed={item.rating === score}
                          className="h-7 w-7 p-0 text-xs tabular-nums"
                        >
                          {score}
                        </Button>
                      ))}
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        onClick={() => handleRemoveSkill(item.skill)}
                        disabled={generating}
                        aria-label={`Remove ${item.skill}`}
                        className="h-7 w-7 text-muted-foreground hover:text-destructive"
                      >
                        <X className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {quota.isLimitReached && (
            <p className="text-xs text-destructive font-medium">{quota.limitMessage}</p>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <p className="text-xs text-muted-foreground">
              {trustedSources.length} active admin-verified{" "}
              {trustedSources.length === 1 ? "source" : "sources"} available for citation.
            </p>
            <Button
              type="submit"
              disabled={generating || quota.isLimitReached}
              className="gap-1.5"
            >
              {generating ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Building Roadmap...
                </>
              ) : (
                <>
                  <Sparkles className="h-4 w-4" />
                  Build My Roadmap
                </>
              )}
            </Button>
          </div>
        </form>

        {/* Detected Profile & Resume Context Panel */}
        <aside className="lg:col-span-5 space-y-4">
          <div className="rounded-lg border border-border bg-card p-5 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-1">
                <h3 className="text-base font-semibold flex items-center gap-2">
                  <FileText className="h-4 w-4 text-primary" />
                  Profile &amp; Resume Context Read
                </h3>
                <p className="text-xs text-muted-foreground">
                  Loaded from your profile and parsed resume data so your roadmap does not repeat
                  what you already know.
                </p>
              </div>
              <Link to="/profile#resume">
                <Button type="button" size="sm" variant="outline" className="h-7 px-2.5 text-xs">
                  Update
                </Button>
              </Link>
            </div>

            {profileSnapshot ? (
              <div className="space-y-3 text-sm">
                <div className="grid grid-cols-3 gap-2 text-center border border-border rounded-md p-2.5 tabular-nums">
                  <div>
                    <p className="text-base font-semibold">{profileSnapshot.skills.length}</p>
                    <p className="text-xs text-muted-foreground">Skills</p>
                  </div>
                  <div>
                    <p className="text-base font-semibold">{profileSnapshot.educationCount}</p>
                    <p className="text-xs text-muted-foreground">Education</p>
                  </div>
                  <div>
                    <p className="text-base font-semibold">{profileSnapshot.experienceCount}</p>
                    <p className="text-xs text-muted-foreground">Experience</p>
                  </div>
                </div>

                {profileSnapshot.background && (
                  <p className="text-xs text-muted-foreground">
                    <span className="font-medium text-foreground">Background:</span>{" "}
                    {profileSnapshot.background}
                  </p>
                )}

                {eduEntries.some((e) => e.isDuplicate) && (
                  <div className="rounded-md border border-amber-500/40 bg-amber-500/10 p-2.5 text-xs space-y-2">
                    <p className="font-medium text-amber-800 dark:text-amber-300">
                      Duplicate education entries detected ({eduEntries.filter((e) => e.isDuplicate).length} duplicate{" "}
                      {eduEntries.filter((e) => e.isDuplicate).length === 1 ? "copy" : "copies"}).
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={mutatingEdu}
                        onClick={() => void handleDeduplicateEducation()}
                        className="h-7 px-2.5 text-xs"
                      >
                        {mutatingEdu ? "Cleaning..." : "Remove Duplicates"}
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() => setShowEduManager(true)}
                        className="h-7 px-2 text-xs"
                      >
                        Manage All ({eduEntries.length})
                      </Button>
                    </div>
                  </div>
                )}

                {(profileSnapshot.educationSummary.length > 0 || eduEntries.length > 0) && (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-medium text-foreground">
                        Education detected ({eduEntries.length || profileSnapshot.educationSummary.length})
                      </p>
                      {eduEntries.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setShowEduManager((v) => !v)}
                          className="text-xs text-primary hover:underline"
                        >
                          {showEduManager ? "Hide items" : "Display & Delete"}
                        </button>
                      )}
                    </div>

                    {showEduManager && eduEntries.length > 0 ? (
                      <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
                        {eduEntries.map((entry) => (
                          <div
                            key={entry.uid}
                            className={`flex items-start justify-between gap-2 rounded border px-2.5 py-1.5 text-xs ${
                              entry.isDuplicate
                                ? "border-amber-500/40 bg-amber-500/10"
                                : "border-border bg-muted/20"
                            }`}
                          >
                            <div className="min-w-0">
                              <p className="text-foreground break-words">{entry.label}</p>
                              {entry.isDuplicate && (
                                <p className="text-[11px] text-amber-700 dark:text-amber-300">
                                  Duplicate entry
                                </p>
                              )}
                            </div>
                            <Button
                              type="button"
                              size="icon"
                              variant="ghost"
                              disabled={mutatingEdu}
                              onClick={() => void handleDeleteSingleEducation(entry)}
                              aria-label="Delete education entry"
                              className="h-6 w-6 shrink-0 text-muted-foreground hover:text-destructive"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <ul className="text-xs text-muted-foreground space-y-0.5 list-disc pl-4">
                        {profileSnapshot.educationSummary.slice(0, 3).map((line, i) => (
                          <li key={i}>{line}</li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}

                {profileSnapshot.experienceSummary.length > 0 && (
                  <div className="space-y-1">
                    <p className="text-xs font-medium text-foreground">Experience detected</p>
                    <ul className="text-xs text-muted-foreground space-y-0.5 list-disc pl-4">
                      {profileSnapshot.experienceSummary.slice(0, 3).map((line, i) => (
                        <li key={i}>{line}</li>
                      ))}
                    </ul>
                  </div>
                )}

                <p className="text-xs text-muted-foreground">
                  {profileSnapshot.hasParsedResume
                    ? `Parsed resume data included (${profileSnapshot.parsedResumeSkillsCount} resume skills detected).`
                    : "No parsed resume found yet. Upload one on your Profile to enrich skill detection."}
                </p>
              </div>
            ) : (
              <p className="text-xs text-muted-foreground">Profile details unavailable.</p>
            )}
          </div>

          {/* Trusted Sources Transparency Drawer */}
          <div className="rounded-lg border border-border bg-card overflow-hidden">
            <button
              type="button"
              onClick={() => setShowSourcesPanel((prev) => !prev)}
              aria-expanded={showSourcesPanel}
              className="w-full px-5 py-3.5 flex items-center justify-between text-left hover:bg-muted/40 transition-colors"
            >
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-primary" />
                <span className="text-sm font-medium">
                  Admin Trusted Sources ({trustedSources.length})
                </span>
              </div>
              {showSourcesPanel ? (
                <ChevronUp className="h-4 w-4 text-muted-foreground" />
              ) : (
                <ChevronDown className="h-4 w-4 text-muted-foreground" />
              )}
            </button>

            {showSourcesPanel && (
              <div className="border-t border-border divide-y divide-border max-h-72 overflow-y-auto">
                {trustedSources.length === 0 ? (
                  <p className="p-4 text-xs text-muted-foreground">
                    No active trusted sources configured yet. Steps will be marked as{" "}
                    {UNVERIFIED_GUIDANCE_LABEL}.
                  </p>
                ) : (
                  trustedSources.map((src) => {
                    const safeUrl = isSafeHttpsUrl(src.url);
                    return (
                      <div key={src.id} className="p-3.5 space-y-1">
                        <div className="flex items-start justify-between gap-2">
                          <p className="text-xs font-medium text-foreground">{src.title}</p>
                          <span className="text-[11px] text-muted-foreground shrink-0 tabular-nums">
                            {src.published_date}
                          </span>
                        </div>
                        <p className="text-xs text-muted-foreground">
                          {src.publisher} · Roles: {src.roles.join(", ")}
                        </p>
                        {safeUrl && (
                          <a
                            href={safeUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-xs text-primary hover:underline"
                          >
                            <ExternalLink className="h-3 w-3" />
                            Official source link
                          </a>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            )}
          </div>
        </aside>
      </div>

      {/* Saved Personalized Roadmaps Selector & Active View */}
      {roadmaps.length === 0 ? (
        <div className="rounded-lg border border-border bg-card p-10 text-center space-y-2">
          <Compass className="h-8 w-8 text-muted-foreground mx-auto" />
          <h3 className="text-base font-semibold">No personalized roadmaps yet</h3>
          <p className="text-sm text-muted-foreground max-w-md mx-auto">
            Enter your target role, weekly study hours, and skill self-ratings above to generate
            your first roadmap starting at your current level.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {/* Switcher if multiple roadmaps exist */}
          {roadmaps.length > 1 && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-medium text-muted-foreground">Your roadmaps:</span>
              {roadmaps.map((rm) => {
                const isSelected = activeRoadmap?.id === rm.id;
                return (
                  <Button
                    key={rm.id}
                    type="button"
                    size="sm"
                    variant={isSelected ? "default" : "outline"}
                    onClick={() => setSelectedRoadmapId(rm.id)}
                    className="h-8 text-xs"
                  >
                    {rm.target_role} · {rm.starting_level}
                  </Button>
                );
              })}
            </div>
          )}

          {activeRoadmap && (
            <article className="rounded-lg border border-border bg-card overflow-hidden">
              {/* Roadmap Header & Gap Analysis */}
              <div className="p-5 sm:p-6 space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                  <div className="space-y-1.5">
                    <p className="text-xs text-muted-foreground tabular-nums">
                      Starting Level: {activeRoadmap.starting_level} · {activeRoadmap.weekly_hours}{" "}
                      hrs/week · ~{activeRoadmap.estimated_total_hours} hrs total (~
                      {activeRoadmap.estimated_weeks}{" "}
                      {activeRoadmap.estimated_weeks === 1 ? "week" : "weeks"})
                    </p>
                    <h2 className="text-xl font-bold tracking-tight">
                      {activeRoadmap.target_role} Roadmap
                    </h2>
                    <p className="text-sm text-muted-foreground leading-relaxed max-w-3xl">
                      {activeRoadmap.summary}
                    </p>
                  </div>

                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => setDeleteTarget(activeRoadmap)}
                    className="text-destructive hover:text-destructive shrink-0 gap-1"
                  >
                    <Trash2 className="h-4 w-4" />
                    Delete
                  </Button>
                </div>

                {/* Progress Bar */}
                {activeTotalSteps > 0 && (
                  <div className="space-y-1.5 tabular-nums">
                    <div className="flex items-center justify-between text-xs text-muted-foreground">
                      <span>Your roadmap progress</span>
                      <span className="font-medium text-foreground">
                        {activeCompletedCount} / {activeTotalSteps} steps completed (
                        {activeProgressPct}%)
                      </span>
                    </div>
                    <Progress value={activeProgressPct} className="h-2" />
                  </div>
                )}

                {/* Skills Already Known & Skill Gaps */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-1">
                  <div className="rounded-md border border-border p-4 space-y-2">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      Skills Already Known
                    </h3>
                    {activeRoadmap.known_skills.length === 0 ? (
                      <p className="text-xs text-muted-foreground">
                        Starting fresh from fundamentals.
                      </p>
                    ) : (
                      <ul className="space-y-1 text-sm">
                        {activeRoadmap.known_skills.map((skill, idx) => (
                          <li key={idx} className="flex items-center gap-2">
                            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                            <span>{skill}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>

                  <div className="rounded-md border border-border p-4 space-y-2">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      Skill Gaps to Build Next
                    </h3>
                    {activeRoadmap.skill_gaps.length === 0 ? (
                      <p className="text-xs text-muted-foreground">
                        Focus on portfolio depth and interview readiness.
                      </p>
                    ) : (
                      <ul className="space-y-1 text-sm">
                        {activeRoadmap.skill_gaps.map((gap, idx) => (
                          <li key={idx} className="flex items-center gap-2">
                            <Circle className="h-3 w-3 text-primary shrink-0" />
                            <span>{gap}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>
              </div>

              {/* Ordered Steps List */}
              <div className="border-t border-border divide-y divide-border">
                {activeRoadmap.steps.map((step, sIdx) => {
                  const done = activeCompletedSet.has(step.id);
                  const isBusy = togglingStepKey === `${activeRoadmap.id}:${step.id}`;
                  const verifiedUrl = step.sourceVerified
                    ? isSafeHttpsUrl(step.sourceUrl)
                    : null;

                  return (
                    <div key={step.id} className="p-5 sm:p-6 space-y-4">
                      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                        <div className="space-y-1.5 min-w-0">
                          <p className="text-xs text-muted-foreground tabular-nums">
                            Step {step.order || sIdx + 1} · ~{step.estimatedHours} hrs (~
                            {step.estimatedWeeks}{" "}
                            {step.estimatedWeeks === 1 ? "week" : "weeks"})
                          </p>
                          <h3 className="text-base font-semibold leading-snug">{step.title}</h3>
                          <p className="text-sm text-muted-foreground leading-relaxed">
                            {step.description}
                          </p>
                        </div>

                        <Button
                          type="button"
                          size="sm"
                          variant={done ? "default" : "outline"}
                          disabled={isBusy}
                          onClick={() => void handleToggleStep(activeRoadmap.id, step.id)}
                          aria-pressed={done}
                          className="gap-1.5 shrink-0 self-start"
                        >
                          {done ? (
                            <>
                              <CheckCircle2 className="h-4 w-4" />
                              Completed
                            </>
                          ) : (
                            <>
                              <Circle className="h-4 w-4" />
                              Mark Done
                            </>
                          )}
                        </Button>
                      </div>

                      {/* Project + Free Resource */}
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-sm">
                        <div className="rounded-md border border-border bg-muted/20 p-3.5 space-y-1">
                          <p className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                            <FolderGit2 className="h-3.5 w-3.5 text-primary" />
                            Hands-on Project: {step.projectTitle}
                          </p>
                          <p className="text-xs text-muted-foreground leading-relaxed">
                            {step.projectDescription}
                          </p>
                        </div>

                        <div className="rounded-md border border-border bg-muted/20 p-3.5 space-y-1">
                          <p className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                            <BookOpen className="h-3.5 w-3.5 text-primary" />
                            Free Resource: {step.freeResourceLabel}
                          </p>
                          {step.freeResourceNotes && (
                            <p className="text-xs text-muted-foreground leading-relaxed">
                              {step.freeResourceNotes}
                            </p>
                          )}
                        </div>
                      </div>

                      {/* Strict Trusted Source Grounding Footer */}
                      <div className="pt-1 text-xs">
                        {step.sourceVerified && verifiedUrl ? (
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-muted-foreground">
                            <span className="inline-flex items-center gap-1 font-medium text-emerald-700 dark:text-emerald-400">
                              <ShieldCheck className="h-3.5 w-3.5" />
                              Verified source:
                            </span>
                            <a
                              href={verifiedUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 font-medium text-primary hover:underline"
                            >
                              {step.sourceTitle || "Official Source"}
                              <ExternalLink className="h-3 w-3" />
                            </a>
                            {step.sourcePublisher && <span>{step.sourcePublisher}</span>}
                            {step.sourceDate && (
                              <span className="inline-flex items-center gap-1 tabular-nums">
                                <Calendar className="h-3 w-3" />
                                Source date: {step.sourceDate}
                              </span>
                            )}
                          </div>
                        ) : (
                          <p className="inline-flex items-center gap-1.5 text-amber-700 dark:text-amber-400 font-medium">
                            <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
                            {UNVERIFIED_GUIDANCE_LABEL}
                          </p>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Bottom Honest Disclaimer */}
              <div className="border-t border-border bg-muted/30 px-5 py-3 text-xs text-muted-foreground">
                {CAREER_ROADMAP_DISCLAIMER}
              </div>
            </article>
          )}
        </div>
      )}

      {/* Delete Confirmation */}
      <AlertDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete personalized roadmap?</AlertDialogTitle>
            <AlertDialogDescription>
              This permanently removes your &ldquo;{deleteTarget?.target_role}&rdquo; roadmap and
              your completed step progress.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => {
                e.preventDefault();
                void handleDeleteRoadmap();
              }}
              disabled={deleting}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {deleting ? "Deleting..." : "Delete"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
