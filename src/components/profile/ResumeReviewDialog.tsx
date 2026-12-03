import { useEffect, useMemo, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { Loader2, Sparkles, ArrowDown, Pencil, Check, RotateCcw, AlertTriangle } from "lucide-react";
import { cn } from "@/lib/utils";
import { validateParsedResume, type ResumeWarning } from "@/lib/resumeValidation";
import { deduplicateEducationList } from "@/lib/educationDedup";

export type ResumeExperienceEntry = {
  title?: string;
  company?: string;
  start_date?: string;
  end_date?: string;
  start?: string;
  end?: string;
  description?: string;
};

export type ResumeEducationEntry = {
  institution?: string;
  school?: string;
  degree?: string;
  field?: string;
  start_date?: string;
  end_date?: string;
  start?: string;
  end?: string;
};

export type ResumeProjectEntry = {
  title: string;
  description?: string;
  link?: string;
  technologies?: string[];
};

export type ResumeCertificationEntry = {
  name: string;
  issuer?: string;
  issue_date?: string;
  credential_url?: string;
};

export type ResumeLanguageEntry = {
  name: string;
  proficiency?: string;
};

export type ResumeLinkEntry = {
  label?: string;
  url: string;
  type?: string;
};

export type ParsedResume = {
  full_name?: string;
  email?: string;
  phone?: string;
  location?: string;
  about_me?: string;
  primary_domain?: string;
  skills?: { name: string; category?: string }[];
  projects?: ResumeProjectEntry[];
  experience?: ResumeExperienceEntry[];
  education?: ResumeEducationEntry[];
  certifications?: ResumeCertificationEntry[];
  languages?: ResumeLanguageEntry[];
  links?: ResumeLinkEntry[];
  recommended_tools?: string[];
  recommended_communities?: string[];
};

export type CurrentProfile = {
  full_name?: string;
  about_me?: string;
  background?: string;
  expertise?: string[];
  experience?: ResumeExperienceEntry[];
  education?: ResumeEducationEntry[];
  social_links?: ResumeLinkEntry[];
  professional_links?: ResumeLinkEntry[];
};

type Choice = "new" | "keep" | "custom";

export type ReviewPayload = {
  full_name?: string;
  about_me?: string;
  background?: string;
  skills?: { name: string; category?: string }[];
  experience?: ResumeExperienceEntry[];
  education?: ResumeEducationEntry[];
  projects?: ResumeProjectEntry[];
  certifications?: ResumeCertificationEntry[];
  languages?: ResumeLanguageEntry[];
  links?: ResumeLinkEntry[];
  primary_domain?: string;
  recommended_tools?: string[];
  recommended_communities?: string[];
  // Audit metadata
  choices?: Record<string, Choice>;
  validation_warnings?: ResumeWarning[];
};

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  parsed: ParsedResume | null;
  current?: CurrentProfile;
  onApply: (reviewed: ReviewPayload) => Promise<void>;
}

// helpers
const norm = (s?: string) => (s ?? "").trim().toLowerCase();
const uniqueBy = <T,>(arr: T[], key: (x: T) => string): T[] => {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const item of arr) {
    const k = key(item);
    if (!k || seen.has(k)) continue;
    seen.add(k);
    out.push(item);
  }
  return out;
};

export function ResumeReviewDialog({ open, onOpenChange, parsed, current, onApply }: Props) {
  const [applying, setApplying] = useState(false);

  // scalar choices default to "new" (replace after confirmation)
  const [nameChoice, setNameChoice] = useState<Choice>("new");
  const [aboutChoice, setAboutChoice] = useState<Choice>("new");
  const [bgChoice, setBgChoice] = useState<Choice>("new");
  const [nameCustom, setNameCustom] = useState("");
  const [aboutCustom, setAboutCustom] = useState("");
  const [bgCustom, setBgCustom] = useState("");

  // array data (already merged preview); user can toggle individual items off
  const [skills, setSkills] = useState<{ name: string; category?: string }[]>([]);
  const [experience, setExperience] = useState<ResumeExperienceEntry[]>([]);
  const [education, setEducation] = useState<ResumeEducationEntry[]>([]);
  const [projects, setProjects] = useState<ResumeProjectEntry[]>([]);
  const [certifications, setCertifications] = useState<ResumeCertificationEntry[]>([]);
  const [languages, setLanguages] = useState<ResumeLanguageEntry[]>([]);
  const [links, setLinks] = useState<ResumeLinkEntry[]>([]);

  useEffect(() => {
    if (!parsed || !open) return;
    setNameChoice("new");
    setAboutChoice("new");
    setBgChoice("new");
    setNameCustom(parsed.full_name ?? "");
    setAboutCustom(parsed.about_me ?? "");
    setBgCustom(parsed.primary_domain ?? "");
    setSkills(uniqueBy(parsed.skills ?? [], (s) => norm(s.name)));
    setExperience(
      uniqueBy(
        parsed.experience ?? [],
        (it) => [norm(it?.company), norm(it?.title), norm(it?.start_date ?? it?.start)].join("|"),
      ),
    );
    setEducation(deduplicateEducationList(parsed.education ?? []));
    setProjects(uniqueBy(parsed.projects ?? [], (it) => norm(it?.title)));
    setCertifications(uniqueBy(parsed.certifications ?? [], (it) => [norm(it?.name), norm(it?.issuer)].join("|")));
    setLanguages(uniqueBy(parsed.languages ?? [], (it) => norm(it?.name)));
    setLinks(uniqueBy(parsed.links ?? [], (it) => norm(it?.url)));
  }, [parsed, open]);

  const resolveScalar = (
    choice: Choice,
    newVal: string | undefined,
    curVal: string | undefined,
    custom: string,
  ): string | undefined => {
    if (choice === "keep") return curVal;
    if (choice === "custom") return custom;
    return newVal;
  };

  // Preview of merged skills (dedupe current + new)
  const mergedSkillsPreview = useMemo(() => {
    const cur = (current?.expertise ?? []).map((n) => ({ name: n }));
    return uniqueBy([...cur, ...skills], (s) => norm(s.name));
  }, [current, skills]);

  const warnings = useMemo(
    () => validateParsedResume({
      full_name: parsed?.full_name,
      email: parsed?.email,
      about_me: parsed?.about_me,
      skills,
      experience,
      education,
      projects,
      links,
    }),
    [parsed?.full_name, parsed?.email, parsed?.about_me, skills, experience, education, projects, links],
  );

  const apply = async () => {
    if (!parsed) return;
    setApplying(true);
    try {
      const payload: ReviewPayload = {
        full_name: resolveScalar(nameChoice, parsed.full_name, current?.full_name, nameCustom),
        about_me: resolveScalar(aboutChoice, parsed.about_me, current?.about_me, aboutCustom),
        background: resolveScalar(bgChoice, parsed.primary_domain, current?.background, bgCustom),
        skills: uniqueBy(skills, (s) => norm(s.name)),
        experience: uniqueBy(
          experience,
          (it) => [norm(it?.company), norm(it?.title), norm(it?.start_date ?? it?.start)].join("|"),
        ),
        education: deduplicateEducationList(education),
        projects,
        certifications,
        languages,
        links,
        primary_domain: parsed.primary_domain,
        recommended_tools: parsed.recommended_tools,
        recommended_communities: parsed.recommended_communities,
        choices: {
          full_name: nameChoice,
          about_me: aboutChoice,
          background: bgChoice,
        },
        validation_warnings: warnings,
      };
      await onApply(payload);
    } finally {
      setApplying(false);
    }
  };

  if (!parsed) return null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl max-h-[92dvh] flex flex-col overflow-hidden">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Sparkles className="h-5 w-5 text-primary" />
            Review resume changes
          </DialogTitle>
          <DialogDescription>
            Compare each field. Default is <b>replace after confirmation</b>. Arrays (experience,
            education, skills…) are intelligently merged — duplicates are removed and new items are
            added.
          </DialogDescription>
        </DialogHeader>

        {/* One scrolling area; the title and the buttons stay in view. */}
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain pr-2">
        {warnings.length > 0 && (
          <div className="rounded-md border border-amber-500/40 bg-amber-500/10 p-3 text-xs">
            <div className="flex items-center gap-2 mb-1 font-medium text-amber-500">
              <AlertTriangle className="h-4 w-4" />
              {warnings.length} validation {warnings.length === 1 ? "warning" : "warnings"}
            </div>
            <ul className="list-disc pl-5 space-y-0.5 max-h-24 overflow-y-auto">
              {warnings.slice(0, 20).map((w, i) => (
                <li key={i} className="text-muted-foreground">
                  <span className="font-mono text-[10px] mr-1">{w.field}</span>
                  {w.message}
                </li>
              ))}
              {warnings.length > 20 && (
                <li className="text-muted-foreground">…and {warnings.length - 20} more</li>
              )}
            </ul>
          </div>
        )}

          <div className="space-y-5 py-2">
            <DiffRow
              label="Full name"
              current={current?.full_name}
              incoming={parsed.full_name}
              choice={nameChoice}
              onChoice={setNameChoice}
              custom={nameCustom}
              onCustom={setNameCustom}
            />

            <DiffRow
              label="About me"
              multiline
              current={current?.about_me}
              incoming={parsed.about_me}
              choice={aboutChoice}
              onChoice={setAboutChoice}
              custom={aboutCustom}
              onCustom={setAboutCustom}
            />

            <DiffRow
              label="Background / domain"
              current={current?.background}
              incoming={parsed.primary_domain}
              choice={bgChoice}
              onChoice={setBgChoice}
              custom={bgCustom}
              onCustom={setBgCustom}
            />

            <Separator />

            <MergePreview
              title="Skills"
              hint="Merged & de-duplicated"
              count={mergedSkillsPreview.length}
              items={mergedSkillsPreview.map((s) => s.name)}
              onRemove={(i) => {
                // Remove from incoming list only (can't remove existing profile skills here)
                const curCount = (current?.expertise ?? []).length;
                if (i < curCount) return;
                const idxInNew = i - curCount;
                setSkills((prev) => prev.filter((_, j) => j !== idxInNew));
              }}
              readonlyBefore={(current?.expertise ?? []).length}
            />

            <ArrayDiff
              title="Experience"
              currentItems={current?.experience ?? []}
              incomingItems={experience}
              setIncoming={setExperience}
              keyOf={(it) =>
                [norm(it?.company), norm(it?.title), norm(it?.start_date ?? it?.start)].join("|")
              }
              render={(it) => (
                <>
                  <div className="font-medium">{it?.title || "—"}</div>
                  <div className="text-xs text-muted-foreground">
                    {[it?.company, it?.start_date ?? it?.start, it?.end_date ?? it?.end].filter(Boolean).join(" · ")}
                  </div>
                  {it?.description && <div className="text-xs mt-1 line-clamp-2">{it.description}</div>}
                </>
              )}
            />

            <ArrayDiff
              title="Education"
              currentItems={current?.education ?? []}
              incomingItems={education}
              setIncoming={setEducation}
              keyOf={(it) =>
                [norm(it?.institution ?? it?.school), norm(it?.degree), norm(it?.start_date ?? it?.start)].join("|")
              }
              render={(it) => (
                <>
                  <div className="font-medium">{it?.institution ?? it?.school ?? "—"}</div>
                  <div className="text-xs text-muted-foreground">
                    {[it?.degree, it?.field, it?.start_date ?? it?.start, it?.end_date ?? it?.end].filter(Boolean).join(" · ")}
                  </div>
                </>
              )}
            />

            <ArrayDiff
              title="Projects"
              currentItems={[]}
              incomingItems={projects}
              setIncoming={setProjects}
              keyOf={(it) => norm(it?.title)}
              render={(it) => (
                <>
                  <div className="font-medium">{it?.title}</div>
                  {it?.description && <div className="text-xs mt-1 line-clamp-2">{it.description}</div>}
                </>
              )}
            />

            <ArrayDiff
              title="Certifications"
              currentItems={[]}
              incomingItems={certifications}
              setIncoming={setCertifications}
              keyOf={(it) => [norm(it?.name), norm(it?.issuer)].join("|")}
              render={(it) => (
                <>
                  <div className="font-medium">{it?.name}</div>
                  <div className="text-xs text-muted-foreground">
                    {[it?.issuer, it?.issue_date].filter(Boolean).join(" · ")}
                  </div>
                </>
              )}
            />

            <ArrayDiff
              title="Languages"
              currentItems={[]}
              incomingItems={languages}
              setIncoming={setLanguages}
              keyOf={(it) => norm(it?.name)}
              render={(it) => (
                <>
                  <div className="font-medium">{it?.name}</div>
                  {it?.proficiency && (
                    <div className="text-xs text-muted-foreground">{it.proficiency}</div>
                  )}
                </>
              )}
            />

            <ArrayDiff
              title="Links"
              currentItems={[
                ...(current?.social_links ?? []),
                ...(current?.professional_links ?? []),
              ]}
              incomingItems={links}
              setIncoming={setLinks}
              keyOf={(it) => norm(it?.url)}
              render={(it) => (
                <div className="text-sm break-all">
                  <span className="font-medium">{it?.label ?? it?.type ?? "link"}</span>
                  <span className="ml-2 text-muted-foreground">{it?.url}</span>
                </div>
              )}
            />

            {(parsed.recommended_tools?.length || parsed.recommended_communities?.length) ? (
              <>
                <Separator />
                <section className="space-y-2">
                  <h4 className="text-sm font-semibold">AI recommendations</h4>
                  {parsed.recommended_tools?.length ? (
                    <div className="flex flex-wrap gap-2">
                      <span className="text-xs text-muted-foreground">Tools:</span>
                      {parsed.recommended_tools.map((t) => (
                        <Badge key={t} variant="outline">{t}</Badge>
                      ))}
                    </div>
                  ) : null}
                  {parsed.recommended_communities?.length ? (
                    <div className="flex flex-wrap gap-2">
                      <span className="text-xs text-muted-foreground">Communities:</span>
                      {parsed.recommended_communities.map((c) => (
                        <Badge key={c} variant="outline">{c}</Badge>
                      ))}
                    </div>
                  ) : null}
                </section>
              </>
            ) : null}
          </div>
        </div>

        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={applying}>
            Cancel
          </Button>
          <Button onClick={apply} disabled={applying}>
            {applying ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Applying...
              </>
            ) : (
              <>
                <Check className="mr-2 h-4 w-4" /> Confirm & save
              </>
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ---- subcomponents ----

function ChoiceChip({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "rounded-full border px-2.5 py-1 text-xs transition-colors",
        active
          ? "border-primary bg-primary/15 text-primary"
          : "border-border/60 text-muted-foreground hover:text-foreground",
      )}
    >
      {children}
    </button>
  );
}

function DiffRow({
  label,
  current,
  incoming,
  choice,
  onChoice,
  custom,
  onCustom,
  multiline,
}: {
  label: string;
  current?: string;
  incoming?: string;
  choice: Choice;
  onChoice: (c: Choice) => void;
  custom: string;
  onCustom: (v: string) => void;
  multiline?: boolean;
}) {
  const isSame = norm(current) === norm(incoming);
  const hasIncoming = !!(incoming && incoming.trim());
  const hasCurrent = !!(current && current.trim());

  return (
    <section className="rounded-lg border border-border/60 bg-card/30 p-3 space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-sm font-semibold">{label}</h4>
        <div className="flex flex-wrap items-center gap-1">
          <ChoiceChip active={choice === "new"} onClick={() => onChoice("new")}>
            <Check className="mr-1 inline h-3 w-3" /> Accept new
          </ChoiceChip>
          <ChoiceChip active={choice === "keep"} onClick={() => onChoice("keep")}>
            <RotateCcw className="mr-1 inline h-3 w-3" /> Keep existing
          </ChoiceChip>
          <ChoiceChip active={choice === "custom"} onClick={() => onChoice("custom")}>
            <Pencil className="mr-1 inline h-3 w-3" /> Edit
          </ChoiceChip>
        </div>
      </div>

      <div className="space-y-1.5 text-sm">
        <div>
          <div className="text-[10px] uppercase tracking-wide text-muted-foreground">Current</div>
          <div
            className={cn(
              "rounded border border-border/40 bg-background/40 px-2 py-1.5 text-sm",
              !hasCurrent && "italic text-muted-foreground",
            )}
          >
            {hasCurrent ? current : "empty"}
          </div>
        </div>
        <div className="flex justify-center text-muted-foreground">
          <ArrowDown className="h-4 w-4" />
        </div>
        <div>
          <div className="text-[10px] uppercase tracking-wide text-muted-foreground">
            From resume {isSame && hasIncoming ? "(same as current)" : ""}
          </div>
          <div
            className={cn(
              "rounded border px-2 py-1.5 text-sm",
              hasIncoming
                ? "border-primary/40 bg-primary/5"
                : "italic text-muted-foreground border-border/40 bg-background/40",
            )}
          >
            {hasIncoming ? incoming : "not found in resume"}
          </div>
        </div>
      </div>

      {choice === "custom" && (
        <div className="pt-1">
          {multiline ? (
            <Textarea
              rows={3}
              value={custom}
              onChange={(e) => onCustom(e.target.value)}
              placeholder="Type the value you want to save"
            />
          ) : (
            <Input
              value={custom}
              onChange={(e) => onCustom(e.target.value)}
              placeholder="Type the value you want to save"
            />
          )}
        </div>
      )}
    </section>
  );
}

function MergePreview({
  title,
  hint,
  count,
  items,
  onRemove,
  readonlyBefore,
}: {
  title: string;
  hint?: string;
  count: number;
  items: string[];
  onRemove: (i: number) => void;
  readonlyBefore: number;
}) {
  return (
    <section className="rounded-lg border border-border/60 bg-card/30 p-3 space-y-2">
      <div className="flex items-center justify-between">
        <h4 className="text-sm font-semibold">
          {title} <span className="text-muted-foreground">({count})</span>
        </h4>
        {hint && <span className="text-xs text-muted-foreground">{hint}</span>}
      </div>
      <div className="flex flex-wrap gap-1.5">
        {items.map((name, i) => {
          const existing = i < readonlyBefore;
          return (
            <Badge
              key={`${name}-${i}`}
              variant={existing ? "outline" : "secondary"}
              className={cn("gap-1", existing && "text-muted-foreground")}
            >
              {name}
              {!existing && (
                <button
                  onClick={() => onRemove(i)}
                  className="ml-1 opacity-60 hover:opacity-100"
                  aria-label="Remove"
                >
                  ×
                </button>
              )}
            </Badge>
          );
        })}
        {items.length === 0 && (
          <span className="text-xs text-muted-foreground">Nothing to add.</span>
        )}
      </div>
    </section>
  );
}

function ArrayDiff<T>({
  title,
  currentItems,
  incomingItems,
  setIncoming,
  keyOf,
  render,
}: {
  title: string;
  currentItems: T[];
  incomingItems: T[];
  setIncoming: (next: T[]) => void;
  keyOf: (item: T) => string;
  render: (item: T) => React.ReactNode;
}) {
  const currentKeys = new Set(currentItems.map(keyOf));
  const added: T[] = [];
  const updated: T[] = [];
  for (const it of incomingItems) {
    if (currentKeys.has(keyOf(it))) updated.push(it);
    else added.push(it);
  }
  const totalAfter =
    currentItems.length + added.length; // updated ones replace, count stays for adds only

  return (
    <section className="rounded-lg border border-border/60 bg-card/30 p-3 space-y-2">
      <div className="flex items-center justify-between">
        <h4 className="text-sm font-semibold">
          {title}{" "}
          <span className="text-muted-foreground">
            ({currentItems.length} → {totalAfter})
          </span>
        </h4>
        <div className="flex gap-2 text-xs text-muted-foreground">
          <span>+{added.length} new</span>
          <span>~{updated.length} updated</span>
        </div>
      </div>

      {incomingItems.length === 0 ? (
        <p className="text-xs text-muted-foreground">Nothing extracted.</p>
      ) : (
        <div className="space-y-1.5">
          {incomingItems.map((it, i) => {
            const isUpdate = currentKeys.has(keyOf(it));
            return (
              <div
                key={i}
                className={cn(
                  "relative rounded-md border p-2.5 pr-16 text-sm",
                  isUpdate
                    ? "border-amber-500/40 bg-amber-500/5"
                    : "border-emerald-500/40 bg-emerald-500/5",
                )}
              >
                <div className="absolute right-2 top-2 flex items-center gap-1">
                  <Badge variant="outline" className="text-[10px]">
                    {isUpdate ? "update" : "new"}
                  </Badge>
                  <button
                    onClick={() => setIncoming(incomingItems.filter((_, j) => j !== i))}
                    className="text-muted-foreground hover:text-foreground text-xs"
                    aria-label="Skip"
                  >
                    ×
                  </button>
                </div>
                {render(it)}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
