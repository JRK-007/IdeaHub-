import { useEffect, useMemo, useState } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { useUser } from "@clerk/react";
import { motion, AnimatePresence } from "framer-motion";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { ChevronLeft, ChevronRight, GraduationCap, Briefcase, BookOpen, FlaskConical, User, ShieldCheck, Sparkles, Check, Search, Users, Rocket, Building2, AlertTriangle, Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { useOnboardingProfile, type UserType } from "@/hooks/useOnboardingProfile";
import { VerifyEmailGate } from "./VerifyEmailGate";
import { CascadingLocation, type LocationValue } from "./CascadingLocation";
import { InstitutionCombobox } from "./InstitutionCombobox";
import { CompanyCombobox } from "./CompanyCombobox";
import { VerificationBadge } from "./VerificationBadge";
import { PENDING_ROLE_KEY } from "@/components/auth/RoleChooser";
import { toLinks } from "../../../supabase/functions/_shared/profileShape";
import { isRealUuid } from "@/lib/locationCatalog";
import { deduplicateEducationList, normalizeEducationKey } from "@/lib/educationDedup";

const STEPS = [
  { key: "type", title: "You are…", subtitle: "Pick the option that describes you today" },
  { key: "location", title: "Where are you based?", subtitle: "Helps us match communities near you" },
  { key: "affiliation", title: "Your affiliation", subtitle: "School, college, employer, or lab" },
  { key: "details", title: "A bit more about you", subtitle: "Program, role, and interests" },
  { key: "review", title: "Review & finish", subtitle: "Verify your details before we set things up" },
] as const;

const USER_TYPES: { key: UserType; icon: React.ElementType; label: string; hint: string }[] = [
  { key: "school_student", icon: BookOpen, label: "School student", hint: "Class 5 – 12" },
  { key: "college_student", icon: GraduationCap, label: "College / University", hint: "UG / PG / diploma" },
  { key: "professional", icon: Briefcase, label: "Working professional", hint: "Full-time / contract" },
  { key: "faculty", icon: User, label: "Faculty / Teacher", hint: "Institution staff" },
  { key: "research_scholar", icon: FlaskConical, label: "Researcher / Scholar", hint: "PhD, postdoc, R&D" },
  { key: "industry_mentor", icon: Users, label: "Industry mentor", hint: "Guide students & juniors" },
  { key: "recruiter", icon: Search, label: "Recruiter", hint: "Hiring talent" },
  { key: "startup_founder", icon: Rocket, label: "Startup founder", hint: "Building a startup" },
  { key: "institution", icon: Building2, label: "Institution", hint: "School / college / university" },
  { key: "organization", icon: Building2, label: "Organization", hint: "Company or non-profit" },
  { key: "other", icon: Sparkles, label: "Other", hint: "Prefer not to categorize" },
];


export function OnboardingWizard() {
  const navigate = useNavigate();
  const { user, isLoaded } = useUser();
  const {
    profile,
    update,
    duplicateNotice,
    cleaningDuplicates,
    cleanupDuplicatesNow,
    dismissDuplicateNotice,
  } = useOnboardingProfile();
  const [stepIdx, setStepIdx] = useState(0);
  const [duplicateToastShown, setDuplicateToastShown] = useState(false);

  const [userType, setUserType] = useState<UserType | "">("");
  const [location, setLocation] = useState<LocationValue>({
    country_id: null, state_id: null, district_id: null, city_id: null,
  });
  const [institution, setInstitution] = useState<{ id: string; name: string } | null>(null);
  const [company, setCompany] = useState<{ id: string; name: string } | null>(null);
  const [program, setProgram] = useState("");
  const [gradeYear, setGradeYear] = useState("");
  const [startYear, setStartYear] = useState<string>("");
  const [endYear, setEndYear] = useState<string>("");
  const [role, setRole] = useState("");
  const [yearsExp, setYearsExp] = useState<string>("");
  const [linkedin, setLinkedin] = useState("");
  const [website, setWebsite] = useState("");
  const [interests, setInterests] = useState("");
  const [submitting, setSubmitting] = useState(false);

  // Prefill from existing profile
  useEffect(() => {
    const p = profile.data as {
      user_type?: UserType | null;
      country_id?: string | null;
      state_id?: string | null;
      district_id?: string | null;
      city_id?: string | null;
    } | null | undefined;
    if (!p) return;
    if (p.user_type) setUserType(p.user_type);
    setLocation({
      country_id: p.country_id ?? null,
      state_id: p.state_id ?? null,
      district_id: p.district_id ?? null,
      city_id: p.city_id ?? null,
    });
  }, [profile.data]);

  // Prefill user_type from role chosen at Sign In / Sign Up
  useEffect(() => {
    if (userType) return;
    try {
      const pending = localStorage.getItem(PENDING_ROLE_KEY) as UserType | null;
      if (pending && USER_TYPES.some((u) => u.key === pending)) {
        setUserType(pending);
      }
    } catch {
      /* ignore localStorage read errors */
    }
  }, [userType]);



  const emailVerified = user?.primaryEmailAddress?.verification?.status === "verified";
  const isStudentType = userType === "school_student" || userType === "college_student";
  const isPro = userType === "professional";
  const isFaculty = userType === "faculty";
  const isResearcher = userType === "research_scholar";
  const needsInstitution = isStudentType || isFaculty || isResearcher;

  const [statesAvailable, setStatesAvailable] = useState<boolean | null>(null);

  const canNext = useMemo(() => {
    switch (STEPS[stepIdx].key) {
      case "type": return !!userType;
      case "location": return !!location.country_id && (!!location.state_id || statesAvailable === false);
      case "affiliation":
        if (needsInstitution) return !!institution;
        if (isPro) return !!company && !!role.trim();
        return true;
      case "details":
        if (isStudentType) return !!program.trim() && !!gradeYear.trim();
        if (isPro) return !!yearsExp;
        if (isFaculty || isResearcher) return !!role.trim();
        return true;
      case "review": return true;
    }
  }, [stepIdx, userType, location, institution, company, program, gradeYear, role, yearsExp, needsInstitution, isStudentType, isPro, isFaculty, isResearcher]);

  useEffect(() => {
    if (!duplicateNotice || duplicateToastShown) return;
    setDuplicateToastShown(true);
    if (duplicateNotice.deletedCount > 0 && duplicateNotice.remainingProfiles.length === 0) {
      toast.info(
        `Existing profile found for ${duplicateNotice.email}. Removed ${duplicateNotice.deletedCount} duplicate profile(s) on this email ID.`,
      );
    } else if (duplicateNotice.foundProfiles.length > 0) {
      toast.warning(
        `Another existing account/profile was found for ${duplicateNotice.email}.`,
      );
    }
  }, [duplicateNotice, duplicateToastShown]);

  if (!isLoaded) return null;
  if (
    (profile.data as { onboarding_completed_at?: string | null } | null | undefined)
      ?.onboarding_completed_at
  ) {
    return <Navigate to="/" replace />;
  }
  if (!emailVerified) return <VerifyEmailGate />;

  const goNext = () => {
    if (!canNext) { toast.error("Please complete this step"); return; }
    if (stepIdx < STEPS.length - 1) setStepIdx(stepIdx + 1);
    else void handleFinish();
  };
  const goBack = () => {
    if (stepIdx > 0) {
      setStepIdx(stepIdx - 1);
    } else if (window.history.length > 1) {
      navigate(-1);
    } else {
      navigate("/");
    }
  };

  const handleFinish = async () => {
    if (!user?.id) return;
    setSubmitting(true);
    try {
      const interestsList = interests.split(",").map((s) => s.trim()).filter(Boolean);
      const locationLabel = [
        location.city_name,
        location.district_name,
        location.state_name,
        location.country_name,
      ]
        .filter((part, idx, arr) => Boolean(part) && arr.indexOf(part) === idx)
        .join(", ");

      const existingProfileRes = await supabase
        .from("profiles")
        .select("education, professional_links, background")
        .eq("user_id", user.id)
        .maybeSingle();

      const existingEdu = Array.isArray(existingProfileRes.data?.education)
        ? (existingProfileRes.data.education as Array<Record<string, unknown>>)
        : [];

      let nextEducation = existingEdu;
      let duplicateEducationNotice = false;
      if (isStudentType && institution?.name) {
        const incomingEdu = {
          school: institution.name,
          degree: program.trim() || (userType === "school_student" ? "School" : "Degree"),
          field: gradeYear.trim() || program.trim(),
          start: startYear.trim(),
          end: endYear.trim(),
          ...(locationLabel ? { location: locationLabel } : {}),
        };
        const incomingKey = normalizeEducationKey(incomingEdu);
        const alreadyPresent = existingEdu.some((item) => normalizeEducationKey(item) === incomingKey);
        if (alreadyPresent) {
          duplicateEducationNotice = true;
        }
        nextEducation = deduplicateEducationList([...existingEdu, incomingEdu]);
      }

      const given = toLinks([linkedin, website].filter((url) => url.trim()).map((url) => ({ url })));
      const mergedLinks = given.length
        ? (toLinks([...toLinks(existingProfileRes.data?.professional_links), ...given]) as never)
        : undefined;

      await update.mutateAsync({
        user_type: userType || null,
        country_id: isRealUuid(location.country_id) ? location.country_id : null,
        state_id: isRealUuid(location.state_id) ? location.state_id : null,
        district_id: isRealUuid(location.district_id) ? location.district_id : null,
        city_id: isRealUuid(location.city_id) ? location.city_id : null,
        expertise: interestsList,
        education: nextEducation as never,
        ...(mergedLinks ? { professional_links: mergedLinks } : {}),
        onboarding_step: STEPS.length,
        onboarding_completed_at: new Date().toISOString(),
      });

      if (duplicateEducationNotice) {
        toast.info("This education entry matched your existing record and was not duplicated.");
      }

      if (isStudentType && institution) {
        // Replace the current entry so that pressing Finish again does not duplicate it.
        const removed = await supabase.from("user_education").delete().eq("user_id", user.id).eq("is_current", true);
        if (removed.error) throw removed.error;
        if (isRealUuid(institution.id)) {
          const added = await supabase.from("user_education").insert({
            user_id: user.id,
            institution_id: institution.id,
            degree: program || null,
            class: gradeYear || null,
            department: program || null,
            graduation_year: /^\d{4}$/.test(endYear.trim()) ? Number(endYear) : null,
            is_current: true,
          });
          if (added.error) throw added.error;
        }
      }
      if (isPro || isFaculty || isResearcher) {
        const saved = await supabase.from("professional_profile").upsert({
          user_id: user.id,
          current_company_id: isPro ? company?.id ?? null : null,
          designation: role || null,
          years_experience: yearsExp ? Number(yearsExp) : null,
          linkedin_url: linkedin || null,
          website_url: website || null,
          department: program || null,
          faculty_subject: isFaculty ? program || null : null,
          research_area: isResearcher ? program || null : null,
        }, { onConflict: "user_id" });
        if (saved.error) throw saved.error;
      }

      await cleanupDuplicatesNow();
      toast.success("Welcome aboard!");
      navigate("/");
    } catch (e: unknown) {
      const msg = (e as { message?: string } | null)?.message || "Could not save your profile";
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const progress = ((stepIdx + 1) / STEPS.length) * 100;

  return (
    <div className="min-h-screen bg-[#0B1220] text-foreground">
      <div className="mx-auto max-w-3xl px-4 py-10">
        {/* Header */}
        <div className="mb-8">
          <div className="mb-2 flex items-center justify-between text-xs text-muted-foreground">
            <div className="flex items-center gap-3">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={goBack}
                disabled={submitting}
                className="h-7 px-2.5 text-xs border-white/20 bg-white/5 hover:bg-white/10 text-foreground"
              >
                <ChevronLeft className="mr-1 h-3.5 w-3.5" /> Back
              </Button>
              <span>Step {stepIdx + 1} of {STEPS.length}</span>
            </div>
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" /> Email verified
            </div>
          </div>
          <div className="h-1 w-full overflow-hidden rounded-full bg-white/5">
            <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${progress}%` }} />
          </div>
        </div>

        {duplicateNotice && (
          <Alert className="mb-6 border-amber-500/40 bg-amber-500/10 text-foreground">
            <AlertTriangle className="h-4 w-4 text-amber-400" />
            <AlertTitle className="text-sm font-semibold">
              Existing account detected for {duplicateNotice.email}
            </AlertTitle>
            <AlertDescription className="mt-1 space-y-2 text-xs text-muted-foreground">
              {duplicateNotice.remainingProfiles.length === 0 ? (
                <p>
                  Found {duplicateNotice.foundProfiles.length} duplicate profile(s) on this email ID
                  and automatically deleted them so only your current account stays active.
                </p>
              ) : (
                <p>
                  Found {duplicateNotice.remainingProfiles.length} other existing profile(s) on{" "}
                  <span className="font-medium text-foreground">{duplicateNotice.email}</span> (
                  {duplicateNotice.remainingProfiles
                    .map((p) => p.display_name || p.user_id)
                    .join(", ")}
                  ).
                </p>
              )}
              <div className="flex flex-wrap gap-2 pt-1">
                {duplicateNotice.remainingProfiles.length > 0 && (
                  <Button
                    type="button"
                    size="sm"
                    variant="destructive"
                    disabled={cleaningDuplicates}
                    onClick={() => void cleanupDuplicatesNow()}
                    className="h-7 text-xs gap-1"
                  >
                    <Trash2 className="h-3 w-3" />
                    {cleaningDuplicates ? "Removing..." : "Delete other profiles now"}
                  </Button>
                )}
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={dismissDuplicateNotice}
                  className="h-7 text-xs"
                >
                  Dismiss
                </Button>
              </div>
            </AlertDescription>
          </Alert>
        )}

        <div className="rounded-2xl border border-white/10 bg-[#1B2535] p-6 sm:p-8 shadow-xl">
          <h1 className="text-2xl font-semibold tracking-tight">{STEPS[stepIdx].title}</h1>
          <p className="mt-1 text-sm text-muted-foreground">{STEPS[stepIdx].subtitle}</p>

          <div className="mt-6 min-h-[300px]">
            <AnimatePresence mode="wait">
              <motion.div
                key={STEPS[stepIdx].key}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.15 }}
              >
                {STEPS[stepIdx].key === "type" && (
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    {USER_TYPES.map((t) => {
                      const Icon = t.icon;
                      const active = userType === t.key;
                      return (
                        <button
                          key={t.key}
                          onClick={() => setUserType(t.key)}
                          className={cn(
                            "group relative flex items-start gap-3 rounded-xl border p-4 text-left transition-all",
                            active
                              ? "border-primary bg-primary/10"
                              : "border-white/10 bg-[#162233] hover:border-white/20 hover:bg-[#182740]",
                          )}
                        >
                          <div className={cn(
                            "flex h-10 w-10 items-center justify-center rounded-lg",
                            active ? "bg-primary text-primary-foreground" : "bg-white/5 text-primary",
                          )}>
                            <Icon className="h-5 w-5" />
                          </div>
                          <div className="flex-1">
                            <div className="font-medium">{t.label}</div>
                            <div className="text-xs text-muted-foreground">{t.hint}</div>
                          </div>
                          {active && <Check className="h-4 w-4 text-primary" />}
                        </button>
                      );
                    })}
                  </div>
                )}

                {STEPS[stepIdx].key === "location" && (
                  <CascadingLocation value={location} onChange={setLocation} onStatesLoaded={setStatesAvailable} />
                )}

                {STEPS[stepIdx].key === "affiliation" && (
                  <div className="space-y-4">
                    {needsInstitution && (
                      <div>
                        <Label>Institution</Label>
                        <InstitutionCombobox
                          value={institution}
                          onChange={setInstitution}
                          countryId={location.country_id}
                          countryName={location.country_name}
                          stateId={location.state_id}
                          stateName={location.state_name}
                          cityId={location.city_id}
                          cityName={location.city_name}
                          typeKey={userType === "school_student" ? "school" : "higher_education"}
                          placeholder={userType === "school_student" ? "Search your school…" : "Search your college / institute…"}
                        />
                      </div>
                    )}
                    {isPro && (
                      <>
                        <div>
                          <Label>Company</Label>
                          <CompanyCombobox value={company} onChange={setCompany} />
                        </div>
                        <div>
                          <Label>Role / job title</Label>
                          <Input value={role} onChange={(e) => setRole(e.target.value)} placeholder="e.g. Product Designer" />
                        </div>
                      </>
                    )}
                    {userType === "other" && (
                      <p className="text-sm text-muted-foreground">No affiliation needed — you can add one later from your profile.</p>
                    )}
                  </div>
                )}

                {STEPS[stepIdx].key === "details" && (
                  <div className="space-y-4">
                    {isStudentType && (
                      <div className="grid gap-4 sm:grid-cols-2">
                        <div>
                          <Label>Program / stream / branch</Label>
                          <Input value={program} onChange={(e) => setProgram(e.target.value)} placeholder="e.g. Computer Science" />
                        </div>
                        <div>
                          <Label>Class / year</Label>
                          <Input value={gradeYear} onChange={(e) => setGradeYear(e.target.value)} placeholder={userType === "school_student" ? "e.g. Class 11" : "e.g. 2nd year"} />
                        </div>
                        <div>
                          <Label>Start year</Label>
                          <Input value={startYear} onChange={(e) => setStartYear(e.target.value)} placeholder="2023" inputMode="numeric" />
                        </div>
                        <div>
                          <Label>Expected end year</Label>
                          <Input value={endYear} onChange={(e) => setEndYear(e.target.value)} placeholder="2027" inputMode="numeric" />
                        </div>
                      </div>
                    )}
                    {(isFaculty || isResearcher) && (
                      <div className="grid gap-4 sm:grid-cols-2">
                        <div>
                          <Label>Role / designation</Label>
                          <Input value={role} onChange={(e) => setRole(e.target.value)} placeholder={isFaculty ? "e.g. Assistant Professor" : "e.g. PhD Scholar"} />
                        </div>
                        <div>
                          <Label>Department / lab</Label>
                          <Input value={program} onChange={(e) => setProgram(e.target.value)} placeholder="e.g. Physics dept." />
                        </div>
                      </div>
                    )}
                    {isPro && (
                      <div className="grid gap-4 sm:grid-cols-2">
                        <div>
                          <Label>Years of experience</Label>
                          <Select value={yearsExp} onValueChange={setYearsExp}>
                            <SelectTrigger><SelectValue placeholder="Select" /></SelectTrigger>
                            <SelectContent>
                              {["0","1","2","3","5","8","12","15","20"].map((y) => (
                                <SelectItem key={y} value={y}>{y}+ years</SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>
                      </div>
                    )}
                    <div className="grid gap-4 sm:grid-cols-2">
                      <div>
                        <Label>LinkedIn (optional)</Label>
                        <Input value={linkedin} onChange={(e) => setLinkedin(e.target.value)} placeholder="https://linkedin.com/in/…" />
                      </div>
                      <div>
                        <Label>Website / portfolio (optional)</Label>
                        <Input value={website} onChange={(e) => setWebsite(e.target.value)} placeholder="https://…" />
                      </div>
                    </div>
                    <div>
                      <Label>Interests (comma-separated)</Label>
                      <Textarea value={interests} onChange={(e) => setInterests(e.target.value)} rows={2} placeholder="AI, product design, robotics" />
                    </div>
                  </div>
                )}

                {STEPS[stepIdx].key === "review" && (
                  <div className="space-y-4 text-sm">
                    <div className="flex flex-wrap gap-2">
                      <VerificationBadge kind="email" status="verified" />
                      {isStudentType && <VerificationBadge kind="student" status="pending" />}
                      {isFaculty && <VerificationBadge kind="faculty" status="pending" />}
                      {isPro && <VerificationBadge kind="professional" status="pending" />}
                      {institution && <VerificationBadge kind="organization" status="pending" />}
                    </div>
                    <Summary label="Account type" value={USER_TYPES.find((u) => u.key === userType)?.label ?? "—"} />
                    <Summary label="Institution" value={institution?.name ?? "—"} />
                    <Summary label="Company" value={company?.name ?? "—"} />
                    <Summary label="Role / program" value={role || program || "—"} />
                    {isPro && <Summary label="Experience" value={yearsExp ? `${yearsExp}+ years` : "—"} />}
                    <Summary label="Interests" value={interests || "—"} />
                    <p className="pt-2 text-xs text-muted-foreground">
                      Extra verifications (student ID, faculty proof, professional proof) can be completed from your profile. You'll receive a verified badge once approved.
                    </p>
                  </div>
                )}
              </motion.div>
            </AnimatePresence>
          </div>

          {/* Nav */}
          <div className="mt-8 flex items-center justify-between gap-3">
            <Button
              type="button"
              variant="outline"
              onClick={goBack}
              disabled={submitting}
              className="border-white/20 bg-white/5 hover:bg-white/10 text-foreground"
            >
              <ChevronLeft className="mr-1 h-4 w-4" />
              {stepIdx === 0 ? "Back" : "Back"}
            </Button>
            <Button type="button" onClick={goNext} disabled={!canNext || submitting}>
              {stepIdx === STEPS.length - 1 ? (submitting ? "Setting up…" : "Finish") : (<>Continue <ChevronRight className="ml-1 h-4 w-4" /></>)}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}

function Summary({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-start justify-between gap-4 rounded-lg border border-white/5 bg-[#162233] px-4 py-3">
      <span className="text-xs uppercase tracking-wide text-muted-foreground">{label}</span>
      <span className="text-right text-sm">{value}</span>
    </div>
  );
}
