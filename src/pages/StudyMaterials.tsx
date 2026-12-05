import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth, useUser } from "@clerk/react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import Header from "@/components/Header";
import Footer from "@/components/Footer";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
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
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useToast } from "@/components/ui/use-toast";
import { supabase } from "@/integrations/supabase/client";
import { useOnboardingProfile, type UserType } from "@/hooks/useOnboardingProfile";
import { usePolicyAcceptance } from "@/hooks/usePolicyAcceptance";
import { useUserBlocks } from "@/hooks/useUserBlocks";
import { PolicyAcceptanceDialog } from "@/components/safety/PolicyAcceptanceDialog";
import { ReportDialog, type ReportTarget } from "@/components/safety/ReportDialog";
import { SafetyWarningBanner } from "@/components/safety/SafetyWarningBanner";
import {
  useLiveContentModeration,
  verifyContentBeforeSend,
} from "@/lib/contentSafety";
import {
  COLLEGE_YEAR_OPTIONS,
  COMMON_BRANCH_OPTIONS,
  DEFAULT_BOARD_LABELS,
  MAX_STUDY_MATERIAL_BYTES,
  OFFICIAL_BOOK_PROVIDERS,
  OFFICIAL_PROVIDER_HOME_URL,
  SCHOOL_CLASS_OPTIONS,
  SEMESTER_OPTIONS,
  STUDY_MATERIAL_CATEGORIES,
  STUDY_MATERIAL_LICENCES,
  STUDY_MATERIAL_TYPES,
  audienceFromUserType,
  formatBytes,
  isOfficialProviderUrl,
  isStudyProfileMissing,
  scoreMaterialForStudent,
  type OfficialBookProvider,
  type StudentStudyProfile,
  type StudyMaterialAudience,
} from "@/lib/studyMaterials";
import { SAFETY_CONTACT_EMAIL } from "@/lib/policies";
import {
  AlertTriangle,
  BookOpenCheck,
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  FileText,
  Filter,
  Flag,
  GraduationCap,
  Link2,
  Loader2,
  Lock,
  MessageSquarePlus,
  Plus,
  Search,
  ShieldAlert,
  Sparkles,
  Trash2,
  Upload,
  X,
  XCircle,
} from "lucide-react";

const SUPABASE_URL =
  (import.meta.env.VITE_SUPABASE_URL as string | undefined) ||
  "https://zqfbkmabjhckeyjrnprh.supabase.co";

type ViewMode = "for_you" | "all" | "mine" | "pending";
type SubmitMode = "pdf" | "official_link";

interface BoardOption {
  id: string;
  key: string;
  label: string;
}

interface StudyMaterialItem {
  id: string;
  user_id: string;
  title: string;
  description: string | null;
  category: string;
  material_type: string;
  audience: string;
  board: string | null;
  class_level: string | null;
  branch: string | null;
  semester: string | null;
  subject: string | null;
  licence: string;
  source_url: string | null;
  official_provider: string | null;
  approval_status: string;
  rejection_reason: string | null;
  file_name: string | null;
  file_size_bytes: number | null;
  confirmed_rights: boolean;
  download_count: number;
  created_at: string;
  uploader_name: string | null;
}

interface StudyMaterialRequestItem {
  id: string;
  user_id: string;
  subject: string;
  audience: string;
  board: string | null;
  class_level: string | null;
  branch: string | null;
  semester: string | null;
  material_type: string | null;
  details: string | null;
  status: string;
  created_at: string;
  requester_name: string | null;
}

const ROLE_OPTIONS: { value: UserType; label: string }[] = [
  { value: "school_student", label: "School student (Class 5–12)" },
  { value: "college_student", label: "College / University student" },
  { value: "faculty", label: "Faculty / Teacher" },
  { value: "research_scholar", label: "Research scholar" },
  { value: "professional", label: "Working professional" },
  { value: "other", label: "Other learner" },
];

export default function StudyMaterials() {
  const { user, isSignedIn } = useUser();
  const { getToken } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { blockedSet } = useUserBlocks();
  const { profile: profileQuery, update: updateProfile } = useOnboardingProfile();

  const {
    gateOpen,
    setGateOpen,
    pendingActionLabel,
    acceptPolicies,
    isAccepting,
    isSuspended,
    suspensionReason,
    requirePolicyAcceptance,
  } = usePolicyAcceptance();

  // Check admin status
  const { data: isAdmin = false } = useQuery<boolean>({
    queryKey: ["is-admin", user?.id],
    enabled: Boolean(user?.id),
    queryFn: async () => {
      if (!user?.id) return false;
      const { data, error } = await supabase.rpc("has_role", {
        _user_id: user.id,
        _role: "admin",
      });
      if (error) return false;
      return Boolean(data);
    },
  });

  // Load official school boards
  const { data: boards = [] } = useQuery<BoardOption[]>({
    queryKey: ["study-boards"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("boards")
        .select("id, key, label")
        .order("label");
      if (error) throw error;
      return data ?? [];
    },
  });

  // Load signed-in user's current education row
  const { data: currentEducation, refetch: refetchEducation } = useQuery({
    queryKey: ["study-user-education", user?.id],
    enabled: Boolean(user?.id),
    queryFn: async () => {
      if (!user?.id) return null;
      const { data, error } = await supabase
        .from("user_education")
        .select("id, board_id, class, department, semester, boards(id, key, label)")
        .eq("user_id", user.id)
        .eq("is_current", true)
        .order("updated_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });

  const studentProfile: StudentStudyProfile | null = useMemo(() => {
    if (!isSignedIn || !user?.id) return null;
    const p = profileQuery.data;
    const joinedBoard = currentEducation?.boards as
      | { id: string; key: string; label: string }
      | null
      | undefined;

    return {
      userType: (p?.user_type as string | null | undefined) ?? null,
      board: joinedBoard?.label ?? null,
      boardId: currentEducation?.board_id ?? null,
      classLevel: currentEducation?.class ?? null,
      branch: currentEducation?.department ?? null,
      semester: currentEducation?.semester ?? null,
      expertise: Array.isArray(p?.expertise) ? p.expertise : [],
    };
  }, [currentEducation, isSignedIn, profileQuery.data, user?.id]);

  const profileStatus = useMemo(
    () => (isSignedIn ? isStudyProfileMissing(studentProfile) : null),
    [isSignedIn, studentProfile],
  );

  // Inline Study Profile Editor State
  const [editingProfile, setEditingProfile] = useState(false);
  const [profileRole, setProfileRole] = useState<string>("");
  const [profileBoardId, setProfileBoardId] = useState<string>("");
  const [profileClass, setProfileClass] = useState<string>("");
  const [profileBranch, setProfileBranch] = useState<string>("");
  const [profileSemester, setProfileSemester] = useState<string>("");
  const [savingProfile, setSavingProfile] = useState(false);

  useEffect(() => {
    if (!studentProfile) return;
    setProfileRole(studentProfile.userType ?? "");
    setProfileBoardId(studentProfile.boardId ?? "");
    setProfileClass(studentProfile.classLevel ?? "");
    setProfileBranch(studentProfile.branch ?? "");
    setProfileSemester(studentProfile.semester ?? "");
  }, [studentProfile]);

  const handleSaveStudyProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isSignedIn || !user?.id) return;

    if (!profileRole) {
      toast({
        title: "Role required",
        description: "Please choose your role so we can tailor study materials for you.",
        variant: "destructive",
      });
      return;
    }

    if (profileRole === "school_student" && (!profileClass.trim() || !profileBoardId)) {
      toast({
        title: "School details needed",
        description: "Please select both your Class and School Board.",
        variant: "destructive",
      });
      return;
    }

    if (profileRole === "college_student" && (!profileBranch.trim() || !profileClass.trim())) {
      toast({
        title: "College details needed",
        description: "Please enter your Branch / Department and Year.",
        variant: "destructive",
      });
      return;
    }

    setSavingProfile(true);
    try {
      await updateProfile.mutateAsync({
        user_type: profileRole as UserType,
      });

      if (profileRole === "school_student" || profileRole === "college_student") {
        const eduPayload = {
          user_id: user.id,
          level: profileRole === "school_student" ? "school" : "undergraduate",
          board_id: profileRole === "school_student" ? profileBoardId || null : null,
          class: profileClass.trim() || null,
          department: profileRole === "college_student" ? profileBranch.trim() || null : null,
          semester: profileRole === "college_student" ? profileSemester.trim() || null : null,
          is_current: true,
        };

        if (currentEducation?.id) {
          const { error } = await supabase
            .from("user_education")
            .update(eduPayload)
            .eq("id", currentEducation.id)
            .eq("user_id", user.id);
          if (error) throw error;
        } else {
          const { error } = await supabase.from("user_education").insert(eduPayload);
          if (error) throw error;
        }
      }

      await refetchEducation();
      setEditingProfile(false);
      setViewMode("for_you");
      toast({
        title: "Study profile saved",
        description: "Materials matching your profile will appear first in 'For you'.",
      });
    } catch (err) {
      toast({
        title: "Could not save profile",
        description: err instanceof Error ? err.message : "Please try again.",
        variant: "destructive",
      });
    } finally {
      setSavingProfile(false);
    }
  };

  // View Mode & Filters
  const [viewMode, setViewMode] = useState<ViewMode>(isSignedIn ? "for_you" : "all");
  const [showMoreFilters, setShowMoreFilters] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedAudience, setSelectedAudience] = useState<string>("all");
  const [selectedCategory, setSelectedCategory] = useState<string>("all");
  const [selectedType, setSelectedType] = useState<string>("all");
  const [selectedBoard, setSelectedBoard] = useState<string>("all");
  const [selectedClassLevel, setSelectedClassLevel] = useState<string>("all");
  const [selectedBranch, setSelectedBranch] = useState<string>("all");
  const [selectedSemester, setSelectedSemester] = useState<string>("all");
  const [selectedSubject, setSelectedSubject] = useState<string>("all");
  const [selectedLicence, setSelectedLicence] = useState<string>("all");

  useEffect(() => {
    if (!isSignedIn && (viewMode === "for_you" || viewMode === "mine" || viewMode === "pending")) {
      setViewMode("all");
    }
  }, [isSignedIn, viewMode]);

  // Upload / Official Book Link Dialog State
  const [uploadOpen, setUploadOpen] = useState(false);
  const [submitMode, setSubmitMode] = useState<SubmitMode>("pdf");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState<string>(STUDY_MATERIAL_CATEGORIES[0]);
  const [materialType, setMaterialType] = useState<string>(STUDY_MATERIAL_TYPES[0]);
  const [audience, setAudience] = useState<StudyMaterialAudience>("all");
  const [boardTag, setBoardTag] = useState("");
  const [classLevelTag, setClassLevelTag] = useState("");
  const [branchTag, setBranchTag] = useState("");
  const [semesterTag, setSemesterTag] = useState("");
  const [subjectTag, setSubjectTag] = useState("");
  const [licenceTag, setLicenceTag] = useState<string>(STUDY_MATERIAL_LICENCES[0]);
  const [sourceUrlInput, setSourceUrlInput] = useState("");
  const [officialProvider, setOfficialProvider] = useState<OfficialBookProvider>("NCERT");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [confirmedRights, setConfirmedRights] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  // Action states
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<StudyMaterialItem | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [reviewingId, setReviewingId] = useState<string | null>(null);
  const [rejectTarget, setRejectTarget] = useState<StudyMaterialItem | null>(null);
  const [rejectReason, setRejectReason] = useState("");
  const [reportTarget, setReportTarget] = useState<ReportTarget | null>(null);

  // Request material dialog state
  const [requestOpen, setRequestOpen] = useState(false);
  const [reqSubject, setReqSubject] = useState("");
  const [reqAudience, setReqAudience] = useState<StudyMaterialAudience>("all");
  const [reqBoard, setReqBoard] = useState("");
  const [reqClassLevel, setReqClassLevel] = useState("");
  const [reqBranch, setReqBranch] = useState("");
  const [reqSemester, setReqSemester] = useState("");
  const [reqType, setReqType] = useState<string>("Notes");
  const [reqDetails, setReqDetails] = useState("");
  const [submittingRequest, setSubmittingRequest] = useState(false);

  const uploadSafetyText = useMemo(
    () =>
      [title, subjectTag, description, boardTag, classLevelTag, branchTag, semesterTag]
        .filter(Boolean)
        .join("\n"),
    [title, subjectTag, description, boardTag, classLevelTag, branchTag, semesterTag],
  );
  const uploadSafety = useLiveContentModeration({
    text: uploadSafetyText,
    file: submitMode === "pdf" ? selectedFile : null,
    enabled: uploadOpen,
    toastOnFlag: true,
  });

  const requestSafetyText = useMemo(
    () =>
      [reqSubject, reqDetails, reqBoard, reqClassLevel, reqBranch, reqSemester]
        .filter(Boolean)
        .join("\n"),
    [reqSubject, reqDetails, reqBoard, reqClassLevel, reqBranch, reqSemester],
  );
  const requestSafety = useLiveContentModeration({
    text: requestSafetyText,
    enabled: requestOpen,
    toastOnFlag: true,
  });

  const queryKey = ["study-materials", user?.id ?? "anon"];
  const requestsQueryKey = ["study-material-requests", user?.id ?? "anon"];

  const {
    data: materials = [],
    isLoading,
    isError,
    refetch,
  } = useQuery<StudyMaterialItem[]>({
    queryKey,
    queryFn: async () => {
      const { data: rows, error } = await supabase
        .from("study_materials")
        .select(
          "id, user_id, title, description, category, material_type, audience, board, class_level, branch, semester, subject, licence, source_url, official_provider, approval_status, rejection_reason, file_name, file_size_bytes, confirmed_rights, download_count, created_at",
        )
        .eq("is_hidden", false)
        .order("created_at", { ascending: false })
        .limit(300);

      if (error) throw error;
      const list = rows ?? [];
      if (list.length === 0) return [];

      const uploaderIds = Array.from(new Set(list.map((item) => item.user_id)));
      const { data: profiles } = await supabase
        .from("public_profiles")
        .select("user_id, display_name")
        .in("user_id", uploaderIds);

      const nameMap = new Map<string, string | null>();
      for (const p of profiles ?? []) {
        nameMap.set(p.user_id, p.display_name);
      }

      return list.map((item) => ({
        ...item,
        uploader_name: nameMap.get(item.user_id) ?? null,
      }));
    },
  });

  const {
    data: materialRequests = [],
    isLoading: requestsLoading,
    refetch: refetchRequests,
  } = useQuery<StudyMaterialRequestItem[]>({
    queryKey: requestsQueryKey,
    queryFn: async () => {
      const { data: rows, error } = await supabase
        .from("study_material_requests")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(50);

      if (error) throw error;
      const list = rows ?? [];
      if (list.length === 0) return [];

      const requesterIds = Array.from(new Set(list.map((item) => item.user_id)));
      const { data: profiles } = await supabase
        .from("public_profiles")
        .select("user_id, display_name")
        .in("user_id", requesterIds);

      const nameMap = new Map<string, string | null>();
      for (const p of profiles ?? []) {
        nameMap.set(p.user_id, p.display_name);
      }

      return list.map((item) => ({
        ...item,
        requester_name: nameMap.get(item.user_id) ?? null,
      }));
    },
  });

  useEffect(() => {
    if (!uploadOpen) {
      setUploadError(null);
    }
  }, [uploadOpen]);

  const prefillSubmissionFromProfile = useCallback(
    (overrides?: {
      subject?: string;
      audience?: StudyMaterialAudience;
      board?: string | null;
      classLevel?: string | null;
      branch?: string | null;
      semester?: string | null;
      materialType?: string | null;
    }) => {
      const derivedAudience =
        overrides?.audience ?? audienceFromUserType(studentProfile?.userType) ?? "all";
      setAudience(derivedAudience);
      setBoardTag(overrides?.board ?? studentProfile?.board ?? "");
      setClassLevelTag(overrides?.classLevel ?? studentProfile?.classLevel ?? "");
      setBranchTag(overrides?.branch ?? studentProfile?.branch ?? "");
      setSemesterTag(overrides?.semester ?? studentProfile?.semester ?? "");
      if (overrides?.subject) setSubjectTag(overrides.subject);
      if (overrides?.materialType) setMaterialType(overrides.materialType);
    },
    [studentProfile],
  );

  const resetUploadForm = useCallback(() => {
    setSubmitMode("pdf");
    setTitle("");
    setDescription("");
    setCategory(STUDY_MATERIAL_CATEGORIES[0]);
    setMaterialType(STUDY_MATERIAL_TYPES[0]);
    setAudience(audienceFromUserType(studentProfile?.userType) ?? "all");
    setBoardTag(studentProfile?.board ?? "");
    setClassLevelTag(studentProfile?.classLevel ?? "");
    setBranchTag(studentProfile?.branch ?? "");
    setSemesterTag(studentProfile?.semester ?? "");
    setSubjectTag("");
    setLicenceTag(STUDY_MATERIAL_LICENCES[0]);
    setSourceUrlInput("");
    setOfficialProvider("NCERT");
    setSelectedFile(null);
    setConfirmedRights(false);
    setUploadError(null);
  }, [studentProfile]);

  const pendingCount = useMemo(
    () => materials.filter((m) => m.approval_status === "pending").length,
    [materials],
  );

  // Distinct dynamic filter options from existing records + sensible defaults
  const distinctSubjects = useMemo(() => {
    const set = new Set<string>();
    for (const m of materials) {
      if (m.subject?.trim()) set.add(m.subject.trim());
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [materials]);

  const distinctBranches = useMemo(() => {
    const set = new Set<string>(COMMON_BRANCH_OPTIONS);
    for (const m of materials) {
      if (m.branch?.trim()) set.add(m.branch.trim());
    }
    return Array.from(set);
  }, [materials]);

  const distinctBoards = useMemo(() => {
    const set = new Set<string>(DEFAULT_BOARD_LABELS);
    for (const b of boards) set.add(b.label);
    for (const m of materials) {
      if (m.board?.trim()) set.add(m.board.trim());
    }
    return Array.from(set);
  }, [boards, materials]);

  const displayedMaterials = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();

    const filtered = materials.filter((item) => {
      if (blockedSet.has(item.user_id)) return false;

      if (viewMode === "mine") {
        if (!user?.id || item.user_id !== user.id) return false;
      } else if (viewMode === "pending") {
        if (!isAdmin || item.approval_status !== "pending") return false;
      } else {
        if (item.approval_status !== "approved") return false;
      }

      if (selectedAudience !== "all" && item.audience !== selectedAudience && item.audience !== "all") {
        return false;
      }
      if (selectedCategory !== "all" && item.category !== selectedCategory) return false;
      if (selectedType !== "all" && item.material_type !== selectedType) return false;
      if (selectedBoard !== "all" && (item.board ?? "").toLowerCase() !== selectedBoard.toLowerCase()) {
        return false;
      }
      if (
        selectedClassLevel !== "all" &&
        (item.class_level ?? "").toLowerCase() !== selectedClassLevel.toLowerCase()
      ) {
        return false;
      }
      if (
        selectedBranch !== "all" &&
        !(item.branch ?? "").toLowerCase().includes(selectedBranch.toLowerCase())
      ) {
        return false;
      }
      if (
        selectedSemester !== "all" &&
        (item.semester ?? "").toLowerCase() !== selectedSemester.toLowerCase()
      ) {
        return false;
      }
      if (
        selectedSubject !== "all" &&
        (item.subject ?? "").toLowerCase() !== selectedSubject.toLowerCase()
      ) {
        return false;
      }
      if (selectedLicence !== "all" && item.licence !== selectedLicence) return false;

      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        (item.description ?? "").toLowerCase().includes(q) ||
        (item.subject ?? "").toLowerCase().includes(q) ||
        (item.board ?? "").toLowerCase().includes(q) ||
        (item.class_level ?? "").toLowerCase().includes(q) ||
        (item.branch ?? "").toLowerCase().includes(q) ||
        (item.semester ?? "").toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        item.material_type.toLowerCase().includes(q) ||
        (item.official_provider ?? "").toLowerCase().includes(q) ||
        (item.file_name ?? "").toLowerCase().includes(q) ||
        (item.uploader_name ?? "").toLowerCase().includes(q)
      );
    });

    const enriched = filtered.map((item) => {
      const match = scoreMaterialForStudent(item, studentProfile);
      return { item, match };
    });

    if (viewMode === "for_you" && studentProfile) {
      return enriched
        .filter((entry) => !entry.match.excludedFromForYou)
        .sort((a, b) => {
          if (b.match.score !== a.match.score) return b.match.score - a.match.score;
          return new Date(b.item.created_at).getTime() - new Date(a.item.created_at).getTime();
        });
    }

    return enriched;
  }, [
    blockedSet,
    isAdmin,
    materials,
    searchQuery,
    selectedAudience,
    selectedBoard,
    selectedBranch,
    selectedCategory,
    selectedClassLevel,
    selectedLicence,
    selectedSemester,
    selectedSubject,
    selectedType,
    studentProfile,
    user?.id,
    viewMode,
  ]);

  const hasActiveFilters =
    Boolean(searchQuery.trim()) ||
    selectedAudience !== "all" ||
    selectedCategory !== "all" ||
    selectedType !== "all" ||
    selectedBoard !== "all" ||
    selectedClassLevel !== "all" ||
    selectedBranch !== "all" ||
    selectedSemester !== "all" ||
    selectedSubject !== "all" ||
    selectedLicence !== "all";

  const clearFilters = () => {
    setSearchQuery("");
    setSelectedAudience("all");
    setSelectedCategory("all");
    setSelectedType("all");
    setSelectedBoard("all");
    setSelectedClassLevel("all");
    setSelectedBranch("all");
    setSelectedSemester("all");
    setSelectedSubject("all");
    setSelectedLicence("all");
  };

  const activeSubjectLabel =
    selectedSubject !== "all"
      ? selectedSubject
      : searchQuery.trim()
        ? searchQuery.trim()
        : null;

  const handleOpenUpload = (mode: SubmitMode = "pdf", prefill?: Parameters<typeof prefillSubmissionFromProfile>[0]) => {
    if (!isSignedIn || !user?.id) {
      toast({
        title: "Sign in required",
        description: "Please sign in to upload study materials or submit official book links.",
        variant: "destructive",
      });
      navigate("/sign-in");
      return;
    }

    void requirePolicyAcceptance("upload study materials", () => {
      resetUploadForm();
      setSubmitMode(mode);
      prefillSubmissionFromProfile(prefill);
      if (mode === "official_link") {
        setMaterialType("Books");
      }
      setUploadOpen(true);
    });
  };

  const handleOpenRequestModal = (subjectPrefill?: string) => {
    if (!isSignedIn || !user?.id) {
      toast({
        title: "Sign in required",
        description: "Please sign in to request study materials for a subject.",
        variant: "destructive",
      });
      navigate("/sign-in");
      return;
    }

    setReqSubject(subjectPrefill || (selectedSubject !== "all" ? selectedSubject : searchQuery.trim()));
    setReqAudience(
      selectedAudience !== "all"
        ? (selectedAudience as StudyMaterialAudience)
        : audienceFromUserType(studentProfile?.userType) ?? "all",
    );
    setReqBoard(selectedBoard !== "all" ? selectedBoard : studentProfile?.board ?? "");
    setReqClassLevel(
      selectedClassLevel !== "all" ? selectedClassLevel : studentProfile?.classLevel ?? "",
    );
    setReqBranch(selectedBranch !== "all" ? selectedBranch : studentProfile?.branch ?? "");
    setReqSemester(selectedSemester !== "all" ? selectedSemester : studentProfile?.semester ?? "");
    setReqType(selectedType !== "all" ? selectedType : "Notes");
    setReqDetails("");
    setRequestOpen(true);
  };

  const handleSubmitRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isSignedIn || !user?.id) return;

    const cleanSubject = reqSubject.trim();
    if (cleanSubject.length < 2 || cleanSubject.length > 120) {
      toast({
        title: "Subject required",
        description: "Please enter a subject name (2–120 characters).",
        variant: "destructive",
      });
      return;
    }

    const token = await getToken().catch(() => null);
    const reqSafetyCheck = await verifyContentBeforeSend({
      text: requestSafetyText,
      authToken: token,
    });
    if (!reqSafetyCheck.safe) {
      toast({
        title: "Sending disabled — unwanted content detected",
        description:
          reqSafetyCheck.reason || "Please remove flagged language before posting your request.",
        variant: "destructive",
      });
      return;
    }

    setSubmittingRequest(true);
    try {
      const { error } = await supabase.from("study_material_requests").insert({
        user_id: user.id,
        subject: cleanSubject,
        audience: reqAudience,
        board: reqBoard.trim() || null,
        class_level: reqClassLevel.trim() || null,
        branch: reqBranch.trim() || null,
        semester: reqSemester.trim() || null,
        material_type: reqType || null,
        details: reqDetails.trim() || null,
        status: "open",
      });

      if (error) throw error;

      toast({
        title: "Request posted",
        description: `Other learners and admins can now see your request for "${cleanSubject}".`,
      });
      setRequestOpen(false);
      await refetchRequests();
    } catch (err) {
      toast({
        title: "Could not submit request",
        description:
          (err && typeof err === "object" && "message" in err && typeof (err as { message: unknown }).message === "string"
            ? (err as { message: string }).message
            : "Please try again."),
        variant: "destructive",
      });
    } finally {
      setSubmittingRequest(false);
    }
  };

  const handleUpdateRequestStatus = async (
    requestId: string,
    status: "fulfilled" | "closed",
  ) => {
    try {
      const { error } = await supabase
        .from("study_material_requests")
        .update({ status })
        .eq("id", requestId);
      if (error) throw error;
      toast({
        title: status === "fulfilled" ? "Marked as fulfilled" : "Request closed",
      });
      await refetchRequests();
    } catch (err) {
      toast({
        title: "Action failed",
        description: err instanceof Error ? err.message : "Could not update request.",
        variant: "destructive",
      });
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setUploadError(null);
    const file = e.target.files?.[0] ?? null;
    if (!file) {
      setSelectedFile(null);
      return;
    }

    const isPdfMime = !file.type || file.type.toLowerCase() === "application/pdf";
    const isPdfName = file.name.toLowerCase().endsWith(".pdf");
    if (!isPdfMime || !isPdfName) {
      setSelectedFile(null);
      setUploadError("Only PDF (.pdf) documents are allowed.");
      e.target.value = "";
      return;
    }

    if (file.size <= 0) {
      setSelectedFile(null);
      setUploadError("The selected PDF file is empty.");
      e.target.value = "";
      return;
    }

    if (file.size > MAX_STUDY_MATERIAL_BYTES) {
      setSelectedFile(null);
      setUploadError("File exceeds the 10 MB maximum size limit.");
      e.target.value = "";
      return;
    }

    setSelectedFile(file);
    if (!title.trim()) {
      const cleaned = file.name.replace(/\.pdf$/i, "").replace(/[_-]+/g, " ").trim();
      if (cleaned.length >= 2) {
        setTitle(cleaned.slice(0, 120));
      }
    }
  };

  const handleUploadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setUploadError(null);

    if (!isSignedIn || !user?.id) {
      setUploadError("Please sign in to submit.");
      return;
    }

    const trimmedTitle = title.trim();
    if (trimmedTitle.length < 2 || trimmedTitle.length > 160) {
      setUploadError("Title must be between 2 and 160 characters.");
      return;
    }

    const trimmedSubject = subjectTag.trim();
    if (trimmedSubject.length < 2 || trimmedSubject.length > 120) {
      setUploadError("Subject is required (2–120 characters).");
      return;
    }

    const tokenForSafety = await getToken().catch(() => null);
    const uploadSafetyCheck = await verifyContentBeforeSend({
      text: uploadSafetyText,
      file: submitMode === "pdf" ? selectedFile : null,
      authToken: tokenForSafety,
    });
    if (!uploadSafetyCheck.safe) {
      const msg =
        uploadSafetyCheck.reason ||
        "Unwanted or unsafe content detected. Please edit or replace the text/PDF before submitting.";
      setUploadError(msg);
      toast({
        title: "Upload disabled — unwanted content detected",
        description: msg,
        variant: "destructive",
      });
      return;
    }

    setUploading(true);
    try {
      const token = await getToken();
      if (!token) {
        throw new Error("Authentication token unavailable. Please sign in again.");
      }

      if (submitMode === "official_link") {
        if (!isOfficialProviderUrl(sourceUrlInput, officialProvider)) {
          throw new Error(
            `Please enter a valid official https:// URL belonging to ${officialProvider} (for example: ${OFFICIAL_PROVIDER_HOME_URL[officialProvider]}).`,
          );
        }

        const response = await fetch(`${SUPABASE_URL}/functions/v1/study-materials`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            action: "submit_official_link",
            title: trimmedTitle,
            description: description.trim(),
            category,
            audience,
            board: boardTag.trim() || null,
            classLevel: classLevelTag.trim() || null,
            branch: branchTag.trim() || null,
            semester: semesterTag.trim() || null,
            subject: trimmedSubject,
            officialProvider,
            sourceUrl: sourceUrlInput.trim(),
          }),
        });

        const payload = (await response.json()) as {
          success?: boolean;
          code?: string;
          error?: string;
        };

        if (!response.ok || !payload.success) {
          if (payload.code === "POLICY_REQUIRED") {
            setUploadOpen(false);
            void requirePolicyAcceptance("submit official book links", () => {
              setUploadOpen(true);
            });
            return;
          }
          throw new Error(payload.error || "Could not submit official book link.");
        }

        toast({
          title: "Official link submitted for review",
          description: `"${trimmedTitle}" (${officialProvider}) is queued for admin approval.`,
        });
      } else {
        if (!selectedFile) {
          throw new Error("Please select a PDF file (max 10 MB).");
        }
        if (selectedFile.size > MAX_STUDY_MATERIAL_BYTES) {
          throw new Error("File exceeds the 10 MB maximum size limit.");
        }
        if (!confirmedRights) {
          throw new Error(
            "Please confirm that you own this document or have permission / an open licence to share it.",
          );
        }
        if (sourceUrlInput.trim() && !sourceUrlInput.trim().startsWith("https://")) {
          throw new Error("Optional source link must start with https://.");
        }

        const formData = new FormData();
        formData.append("file", selectedFile);
        formData.append("title", trimmedTitle);
        formData.append("description", description.trim());
        formData.append("category", category);
        formData.append("materialType", materialType);
        formData.append("audience", audience);
        formData.append("board", boardTag.trim());
        formData.append("classLevel", classLevelTag.trim());
        formData.append("branch", branchTag.trim());
        formData.append("semester", semesterTag.trim());
        formData.append("subject", trimmedSubject);
        formData.append("licence", licenceTag);
        formData.append("sourceUrl", sourceUrlInput.trim());
        formData.append("confirmedRights", "true");

        const response = await fetch(`${SUPABASE_URL}/functions/v1/study-materials`, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`,
          },
          body: formData,
        });

        const payload = (await response.json()) as {
          success?: boolean;
          code?: string;
          error?: string;
        };

        if (!response.ok || !payload.success) {
          if (payload.code === "POLICY_REQUIRED") {
            setUploadOpen(false);
            void requirePolicyAcceptance("upload study materials", () => {
              setUploadOpen(true);
            });
            return;
          }
          throw new Error(payload.error || "Upload failed.");
        }

        toast({
          title: "Uploaded & waiting for approval",
          description: `"${trimmedTitle}" has been submitted and will appear publicly after admin review.`,
        });
      }

      resetUploadForm();
      setUploadOpen(false);
      setViewMode("mine");
      await queryClient.invalidateQueries({ queryKey });
    } catch (err) {
      const message = err instanceof Error ? err.message : "Could not submit study material.";
      setUploadError(message);
    } finally {
      setUploading(false);
    }
  };

  const handleDownload = async (item: StudyMaterialItem) => {
    if (!isSignedIn || !user?.id) {
      toast({
        title: "Sign in to download",
        description: "Please sign in to generate a secure download link.",
      });
      navigate("/sign-in");
      return;
    }

    setDownloadingId(item.id);
    try {
      const token = await getToken();
      if (!token) {
        throw new Error("Authentication required. Please sign in again.");
      }

      const response = await fetch(`${SUPABASE_URL}/functions/v1/study-materials`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          action: "download",
          materialId: item.id,
        }),
      });

      const payload = (await response.json()) as {
        success?: boolean;
        signedUrl?: string;
        fileName?: string;
        error?: string;
      };

      if (!response.ok || !payload.success || !payload.signedUrl) {
        if (response.status === 403 || response.status === 404) {
          await refetch();
        }
        throw new Error(payload.error || "This material cannot be downloaded.");
      }

      const link = document.createElement("a");
      link.href = payload.signedUrl;
      link.download = payload.fileName || item.file_name || "study-material.pdf";
      link.rel = "noopener noreferrer";
      document.body.appendChild(link);
      link.click();
      link.remove();

      queryClient.setQueryData<StudyMaterialItem[]>(queryKey, (prev) =>
        (prev ?? []).map((m) =>
          m.id === item.id ? { ...m, download_count: m.download_count + 1 } : m,
        ),
      );
    } catch (err) {
      toast({
        title: "Download unavailable",
        description: err instanceof Error ? err.message : "Could not download file.",
        variant: "destructive",
      });
    } finally {
      setDownloadingId(null);
    }
  };

  const handleAdminReview = async (
    item: StudyMaterialItem,
    decision: "approved" | "rejected",
    reason?: string,
  ) => {
    setReviewingId(item.id);
    try {
      const token = await getToken();
      if (!token) throw new Error("Authentication required.");

      const response = await fetch(`${SUPABASE_URL}/functions/v1/study-materials`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          action: "review",
          materialId: item.id,
          decision,
          reason: reason?.trim() || undefined,
        }),
      });

      const payload = (await response.json()) as { success?: boolean; error?: string };
      if (!response.ok || !payload.success) {
        throw new Error(payload.error || "Review action failed.");
      }

      toast({
        title: decision === "approved" ? "Material approved" : "Material rejected",
        description:
          decision === "approved"
            ? `"${item.title}" is now visible to students.`
            : `"${item.title}" has been marked rejected.`,
      });
      setRejectTarget(null);
      setRejectReason("");
      await queryClient.invalidateQueries({ queryKey });
    } catch (err) {
      toast({
        title: "Review failed",
        description: err instanceof Error ? err.message : "Could not review material.",
        variant: "destructive",
      });
    } finally {
      setReviewingId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    const target = deleteTarget;
    setDeletingId(target.id);
    try {
      const token = await getToken();
      if (!token) {
        throw new Error("Authentication required.");
      }

      const response = await fetch(`${SUPABASE_URL}/functions/v1/study-materials`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          action: "delete",
          materialId: target.id,
        }),
      });

      const payload = (await response.json()) as {
        success?: boolean;
        error?: string;
      };

      if (!response.ok || !payload.success) {
        throw new Error(payload.error || "Could not remove study material.");
      }

      toast({
        title: "Study material removed",
        description: `"${target.title}" has been permanently removed.`,
      });
      setDeleteTarget(null);
      await queryClient.invalidateQueries({ queryKey });
    } catch (err) {
      toast({
        title: "Removal failed",
        description: err instanceof Error ? err.message : "Could not remove study material.",
        variant: "destructive",
      });
    } finally {
      setDeletingId(null);
    }
  };

  const showProfileForm =
    isSignedIn && (editingProfile || Boolean(profileStatus?.missing));

  return (
    <div className="min-h-screen flex flex-col bg-background text-foreground">
      <Header />

      <main className="flex-1 container mx-auto px-3 sm:px-4 py-6 sm:py-8 max-w-6xl space-y-5">
        {/* Top Bar */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-border pb-5">
          <div className="space-y-1.5">
            <p className="text-xs uppercase tracking-widest text-muted-foreground">
              IdeaHub+ · Library
            </p>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">Study Materials</h1>
            <p className="text-sm text-muted-foreground max-w-2xl">
              Personalised PDF notes, test papers, and official open textbook links (NCERT,
              OpenStax, NPTEL, National Digital Library). All member uploads require ownership or
              open-licence confirmation and admin approval.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {isSignedIn ? (
              <>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => handleOpenRequestModal()}
                  disabled={isSuspended}
                  className="gap-1.5"
                >
                  <MessageSquarePlus className="h-4 w-4" />
                  Request Material
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => handleOpenUpload("official_link")}
                  disabled={isSuspended}
                  className="gap-1.5"
                >
                  <Link2 className="h-4 w-4" />
                  Official Book Link
                </Button>
                <Button
                  type="button"
                  onClick={() => handleOpenUpload("pdf")}
                  disabled={isSuspended}
                  className="gap-1.5"
                >
                  <Plus className="h-4 w-4" />
                  Upload PDF
                </Button>
              </>
            ) : (
              <Link to="/sign-in">
                <Button className="gap-1.5">
                  <Upload className="h-4 w-4" />
                  Sign in to Contribute
                </Button>
              </Link>
            )}
          </div>
        </div>

        {/* Suspension Notice */}
        {isSuspended && (
          <div className="rounded-lg border border-destructive/40 bg-destructive/5 p-4 text-sm flex items-start gap-3">
            <AlertTriangle className="h-4 w-4 text-destructive shrink-0 mt-0.5" />
            <div>
              <p className="font-medium text-foreground">
                Uploading, requesting, and deleting are disabled while your account is suspended.
              </p>
              <p className="text-xs text-muted-foreground mt-0.5">
                {suspensionReason ? `Reason: ${suspensionReason}. ` : ""}
                To appeal, email {SAFETY_CONTACT_EMAIL}.
              </p>
            </div>
          </div>
        )}

        {/* Member Role & Education Profile Card (asks directly if any field is missing) */}
        {isSignedIn && (
          <section className="rounded-lg border border-border bg-card p-4">
            {!showProfileForm ? (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start sm:items-center gap-3">
                  <div className="rounded-md bg-primary/10 p-2 text-primary shrink-0">
                    <GraduationCap className="h-4 w-4" />
                  </div>
                  <div className="text-sm space-y-0.5">
                    <p className="font-medium text-foreground">
                      Tailored for:{" "}
                      <span className="text-primary">
                        {studentProfile?.userType === "school_student"
                          ? "School Student"
                          : studentProfile?.userType === "college_student"
                            ? "College Student"
                            : ROLE_OPTIONS.find((r) => r.value === studentProfile?.userType)?.label ??
                              "Member"}
                      </span>
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {studentProfile?.userType === "school_student" &&
                        [studentProfile.board, studentProfile.classLevel].filter(Boolean).join(" · ")}
                      {studentProfile?.userType === "college_student" &&
                        [studentProfile.branch, studentProfile.classLevel, studentProfile.semester]
                          .filter(Boolean)
                          .join(" · ")}
                      {studentProfile?.userType !== "school_student" &&
                        studentProfile?.userType !== "college_student" &&
                        "Update your student role & education anytime to personalize 'For you'."}
                    </p>
                  </div>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setEditingProfile(true)}
                  className="self-start sm:self-auto"
                >
                  Edit Study Profile
                </Button>
              </div>
            ) : (
              <form onSubmit={handleSaveStudyProfile} className="space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h2 className="text-sm font-semibold flex items-center gap-2">
                      <GraduationCap className="h-4 w-4 text-primary" />
                      {profileStatus?.missing
                        ? "Complete your study profile so we show your materials first"
                        : "Update your study profile"}
                    </h2>
                    {profileStatus?.missing && (
                      <p className="text-xs text-muted-foreground mt-0.5">
                        Missing: {profileStatus.missingFields.join(", ")}. Save this once to unlock
                        personalised &ldquo;For you&rdquo; recommendations.
                      </p>
                    )}
                  </div>
                  {!profileStatus?.missing && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => setEditingProfile(false)}
                    >
                      Cancel
                    </Button>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="study-profile-role">Role *</Label>
                    <Select value={profileRole} onValueChange={setProfileRole}>
                      <SelectTrigger id="study-profile-role">
                        <SelectValue placeholder="Select your role" />
                      </SelectTrigger>
                      <SelectContent>
                        {ROLE_OPTIONS.map((opt) => (
                          <SelectItem key={opt.value} value={opt.value}>
                            {opt.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  {profileRole === "school_student" && (
                    <>
                      <div className="space-y-1.5">
                        <Label htmlFor="study-profile-board">Board *</Label>
                        <Select value={profileBoardId} onValueChange={setProfileBoardId}>
                          <SelectTrigger id="study-profile-board">
                            <SelectValue placeholder="Select board" />
                          </SelectTrigger>
                          <SelectContent>
                            {boards.map((b) => (
                              <SelectItem key={b.id} value={b.id}>
                                {b.label}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>

                      <div className="space-y-1.5">
                        <Label htmlFor="study-profile-class">Class *</Label>
                        <Select value={profileClass} onValueChange={setProfileClass}>
                          <SelectTrigger id="study-profile-class">
                            <SelectValue placeholder="Select class" />
                          </SelectTrigger>
                          <SelectContent>
                            {SCHOOL_CLASS_OPTIONS.map((cls) => (
                              <SelectItem key={cls} value={cls}>
                                {cls}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    </>
                  )}

                  {profileRole === "college_student" && (
                    <>
                      <div className="space-y-1.5">
                        <Label htmlFor="study-profile-branch">Branch / Department *</Label>
                        <Input
                          id="study-profile-branch"
                          value={profileBranch}
                          onChange={(e) => setProfileBranch(e.target.value)}
                          placeholder="e.g., Computer Science"
                          list="common-branch-suggestions"
                        />
                      </div>

                      <div className="space-y-1.5">
                        <Label htmlFor="study-profile-year">Year *</Label>
                        <Select value={profileClass} onValueChange={setProfileClass}>
                          <SelectTrigger id="study-profile-year">
                            <SelectValue placeholder="Select year" />
                          </SelectTrigger>
                          <SelectContent>
                            {COLLEGE_YEAR_OPTIONS.map((yr) => (
                              <SelectItem key={yr} value={yr}>
                                {yr}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>

                      <div className="space-y-1.5">
                        <Label htmlFor="study-profile-semester">Semester (optional)</Label>
                        <Select
                          value={profileSemester || "none"}
                          onValueChange={(val) => setProfileSemester(val === "none" ? "" : val)}
                        >
                          <SelectTrigger id="study-profile-semester">
                            <SelectValue placeholder="Optional" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="none">Not specified</SelectItem>
                            {SEMESTER_OPTIONS.map((sem) => (
                              <SelectItem key={sem} value={sem}>
                                {sem}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    </>
                  )}
                </div>

                <div className="flex justify-end gap-2">
                  <Button type="submit" size="sm" disabled={savingProfile}>
                    {savingProfile && <Loader2 className="mr-2 h-3.5 w-3.5 animate-spin" />}
                    Save Study Profile
                  </Button>
                </div>
              </form>
            )}
          </section>
        )}

        {/* View Mode Switcher */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <Tabs value={viewMode} onValueChange={(v) => setViewMode(v as ViewMode)}>
            <TabsList className="flex flex-wrap h-auto gap-1">
              {isSignedIn && (
                <TabsTrigger value="for_you" className="gap-1.5">
                  <Sparkles className="h-3.5 w-3.5" />
                  For you
                </TabsTrigger>
              )}
              <TabsTrigger value="all">All Materials</TabsTrigger>
              {isSignedIn && <TabsTrigger value="mine">My Uploads</TabsTrigger>}
              {isAdmin && (
                <TabsTrigger value="pending" className="gap-1.5">
                  <Clock className="h-3.5 w-3.5" />
                  Pending Approval
                  {pendingCount > 0 && (
                    <span className="ml-1 rounded bg-primary/15 px-1.5 py-0.5 text-[11px] font-semibold text-primary tabular-nums">
                      {pendingCount}
                    </span>
                  )}
                </TabsTrigger>
              )}
            </TabsList>
          </Tabs>

          <span className="text-xs text-muted-foreground tabular-nums">
            {isLoading
              ? "Loading study materials…"
              : `${displayedMaterials.length} ${
                  displayedMaterials.length === 1 ? "material" : "materials"
                } shown`}
          </span>
        </div>

        {/* Search & Tag Filter Toolbar */}
        <div className="rounded-lg border border-border bg-card p-3.5 sm:p-4 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3">
            <div className="relative sm:col-span-2 lg:col-span-4">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search title, subject, branch, board…"
                className="pl-9"
                aria-label="Search study materials"
              />
            </div>

            <div className="lg:col-span-2">
              <Select value={selectedAudience} onValueChange={setSelectedAudience}>
                <SelectTrigger aria-label="Filter by audience">
                  <SelectValue placeholder="Audience" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Audiences</SelectItem>
                  <SelectItem value="school">School</SelectItem>
                  <SelectItem value="college">College</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="lg:col-span-2">
              <Select value={selectedType} onValueChange={setSelectedType}>
                <SelectTrigger aria-label="Filter by type">
                  <SelectValue placeholder="All Types" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Types</SelectItem>
                  {STUDY_MATERIAL_TYPES.map((type) => (
                    <SelectItem key={type} value={type}>
                      {type}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="lg:col-span-2">
              <Select value={selectedSubject} onValueChange={setSelectedSubject}>
                <SelectTrigger aria-label="Filter by subject">
                  <SelectValue placeholder="All Subjects" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Subjects</SelectItem>
                  {distinctSubjects.map((sub) => (
                    <SelectItem key={sub} value={sub}>
                      {sub}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="sm:col-span-2 lg:col-span-2 flex items-center gap-2 justify-end">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setShowMoreFilters((prev) => !prev)}
                className="gap-1.5 flex-1 lg:flex-none"
              >
                <Filter className="h-3.5 w-3.5" />
                {showMoreFilters ? "Less" : "More Filters"}
              </Button>
              {hasActiveFilters && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={clearFilters}
                  className="text-muted-foreground"
                >
                  <X className="h-4 w-4 mr-1" />
                  Reset
                </Button>
              )}
            </div>
          </div>

          {showMoreFilters && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 pt-2 border-t border-border">
              <Select value={selectedCategory} onValueChange={setSelectedCategory}>
                <SelectTrigger aria-label="Filter by category">
                  <SelectValue placeholder="All Categories" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Categories</SelectItem>
                  {STUDY_MATERIAL_CATEGORIES.map((cat) => (
                    <SelectItem key={cat} value={cat}>
                      {cat}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <Select value={selectedBoard} onValueChange={setSelectedBoard}>
                <SelectTrigger aria-label="Filter by board">
                  <SelectValue placeholder="All Boards" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Boards</SelectItem>
                  {distinctBoards.map((b) => (
                    <SelectItem key={b} value={b}>
                      {b}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <Select value={selectedClassLevel} onValueChange={setSelectedClassLevel}>
                <SelectTrigger aria-label="Filter by class or year">
                  <SelectValue placeholder="All Classes / Years" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Classes / Years</SelectItem>
                  {SCHOOL_CLASS_OPTIONS.map((cls) => (
                    <SelectItem key={cls} value={cls}>
                      {cls}
                    </SelectItem>
                  ))}
                  {COLLEGE_YEAR_OPTIONS.map((yr) => (
                    <SelectItem key={yr} value={yr}>
                      {yr}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <Select value={selectedBranch} onValueChange={setSelectedBranch}>
                <SelectTrigger aria-label="Filter by branch">
                  <SelectValue placeholder="All Branches" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Branches</SelectItem>
                  {distinctBranches.map((br) => (
                    <SelectItem key={br} value={br}>
                      {br}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <Select value={selectedSemester} onValueChange={setSelectedSemester}>
                <SelectTrigger aria-label="Filter by semester">
                  <SelectValue placeholder="All Semesters" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Semesters</SelectItem>
                  {SEMESTER_OPTIONS.map((sem) => (
                    <SelectItem key={sem} value={sem}>
                      {sem}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <Select value={selectedLicence} onValueChange={setSelectedLicence}>
                <SelectTrigger aria-label="Filter by licence">
                  <SelectValue placeholder="All Licences" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Licences</SelectItem>
                  {STUDY_MATERIAL_LICENCES.map((lic) => (
                    <SelectItem key={lic} value={lic}>
                      {lic}
                    </SelectItem>
                  ))}
                  <SelectItem value="Official Source Link">Official Source Link</SelectItem>
                </SelectContent>
              </Select>
            </div>
          )}
        </div>

        {/* Content List */}
        {isLoading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {Array.from({ length: 6 }).map((_, idx) => (
              <div
                key={idx}
                className="rounded-lg border border-border bg-card p-5 space-y-3"
              >
                <Skeleton className="h-5 w-3/4" />
                <Skeleton className="h-3.5 w-1/2" />
                <Skeleton className="h-10 w-full" />
                <div className="flex items-center justify-between pt-2">
                  <Skeleton className="h-8 w-28" />
                  <Skeleton className="h-8 w-16" />
                </div>
              </div>
            ))}
          </div>
        ) : isError ? (
          <div className="rounded-lg border border-border bg-card p-8 text-center space-y-3">
            <p className="text-sm text-muted-foreground">
              Could not load study materials right now.
            </p>
            <Button variant="outline" size="sm" onClick={() => void refetch()}>
              Try Again
            </Button>
          </div>
        ) : displayedMaterials.length === 0 ? (
          <div className="rounded-lg border border-border bg-card p-8 sm:p-10 text-center space-y-4">
            <FileText className="h-8 w-8 text-muted-foreground mx-auto" />
            <div className="space-y-1.5">
              <h2 className="text-base font-semibold">
                {viewMode === "pending"
                  ? "No materials waiting for approval"
                  : activeSubjectLabel
                    ? `No study materials available for "${activeSubjectLabel}" yet`
                    : hasActiveFilters
                      ? "No study materials match these filters"
                      : "No approved study materials yet"}
              </h2>
              <p className="text-sm text-muted-foreground max-w-lg mx-auto">
                {viewMode === "pending"
                  ? "New PDF uploads and official book link submissions will appear here for moderation."
                  : activeSubjectLabel
                    ? "You can request this subject so fellow students or admins can upload notes or add an official book link."
                    : "Request a subject you need, share your own notes, or submit an official link from NCERT, OpenStax, NPTEL, or National Digital Library."}
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
              {viewMode !== "pending" && (
                <Button
                  size="sm"
                  onClick={() => handleOpenRequestModal(activeSubjectLabel ?? undefined)}
                  disabled={isSuspended}
                  className="gap-1.5"
                >
                  <MessageSquarePlus className="h-4 w-4" />
                  {activeSubjectLabel
                    ? `Request "${activeSubjectLabel}"`
                    : "Request Study Material"}
                </Button>
              )}
              {hasActiveFilters && (
                <Button variant="outline" size="sm" onClick={clearFilters}>
                  Clear Filters
                </Button>
              )}
              {viewMode !== "pending" && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    handleOpenUpload("pdf", {
                      subject: activeSubjectLabel ?? undefined,
                    })
                  }
                  disabled={isSuspended}
                  className="gap-1.5"
                >
                  <Upload className="h-4 w-4" />
                  Upload PDF
                </Button>
              )}
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {displayedMaterials.map(({ item, match }) => {
              const isOwner = Boolean(user?.id && item.user_id === user.id);
              const isDownloading = downloadingId === item.id;
              const isDeleting = deletingId === item.id;
              const isReviewing = reviewingId === item.id;
              const isOfficialLink = Boolean(item.official_provider && item.source_url && !item.file_name);
              const canFreeDownload =
                !isOfficialLink &&
                (item.confirmed_rights ||
                  STUDY_MATERIAL_LICENCES.includes(
                    item.licence as (typeof STUDY_MATERIAL_LICENCES)[number],
                  ));

              const tagParts = [
                item.subject,
                item.audience === "school"
                  ? "School"
                  : item.audience === "college"
                    ? "College"
                    : "School & College",
                item.board,
                item.class_level,
                item.branch,
                item.semester,
              ].filter((v): v is string => Boolean(v && v.trim()));

              return (
                <article
                  key={item.id}
                  className="rounded-lg border border-border bg-card p-4 sm:p-5 flex flex-col justify-between gap-4 transition-colors hover:border-foreground/25"
                >
                  <div className="space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <h2 className="font-semibold text-base leading-snug text-foreground line-clamp-2">
                        {item.title}
                      </h2>
                      {isOfficialLink ? (
                        <BookOpenCheck className="h-4 w-4 text-primary shrink-0 mt-0.5" />
                      ) : (
                        <FileText className="h-4 w-4 text-muted-foreground shrink-0 mt-0.5" />
                      )}
                    </div>

                    {/* Approval status notice for owners & admins */}
                    {item.approval_status !== "approved" && (
                      <div
                        className={`rounded border px-2.5 py-1.5 text-xs ${
                          item.approval_status === "rejected"
                            ? "border-destructive/40 bg-destructive/5 text-destructive"
                            : "border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300"
                        }`}
                      >
                        <span className="font-medium">
                          {item.approval_status === "pending"
                            ? "Waiting for admin approval"
                            : "Rejected by moderation"}
                        </span>
                        {item.rejection_reason && (
                          <p className="mt-0.5 text-[11px] opacity-90">{item.rejection_reason}</p>
                        )}
                      </div>
                    )}

                    {/* Match highlights in For You */}
                    {viewMode === "for_you" && match.reasons.length > 0 && (
                      <p className="text-[11px] font-medium text-primary">
                        Matches your profile: {match.reasons.join(" · ")}
                      </p>
                    )}

                    <p className="text-xs text-muted-foreground tabular-nums">
                      <span className="font-medium text-foreground">{item.category}</span>
                      {" · "}
                      <span>{item.material_type}</span>
                      {" · "}
                      <span>
                        {isOfficialLink
                          ? `Official ${item.official_provider} Link`
                          : formatBytes(item.file_size_bytes)}
                      </span>
                    </p>

                    {tagParts.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {tagParts.map((tag, idx) => (
                          <span
                            key={`${item.id}-tag-${idx}`}
                            className="inline-block rounded bg-muted px-2 py-0.5 text-[11px] text-muted-foreground"
                          >
                            {tag}
                          </span>
                        ))}
                      </div>
                    )}

                    {item.description && (
                      <p className="text-sm text-muted-foreground line-clamp-2 leading-relaxed">
                        {item.description}
                      </p>
                    )}

                    <div className="text-xs text-muted-foreground space-y-0.5">
                      <p className="truncate">
                        Licence: <span className="text-foreground">{item.licence}</span>
                      </p>
                      {item.file_name && (
                        <p className="truncate" title={item.file_name}>
                          File: {item.file_name}
                        </p>
                      )}
                      {item.source_url && !isOfficialLink && (
                        <a
                          href={item.source_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-primary hover:underline"
                        >
                          Source link <ExternalLink className="h-3 w-3" />
                        </a>
                      )}
                    </div>
                  </div>

                  <div className="space-y-3 pt-2 border-t border-border">
                    <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground tabular-nums">
                      <span className="truncate">
                        By{" "}
                        <span className="text-foreground font-medium">
                          {isOwner ? "You" : item.uploader_name || "Member"}
                        </span>
                      </span>
                      <span className="shrink-0">
                        {!isOfficialLink &&
                          `${item.download_count} ${
                            item.download_count === 1 ? "download" : "downloads"
                          } · `}
                        {new Date(item.created_at).toLocaleDateString()}
                      </span>
                    </div>

                    {/* Admin approval buttons */}
                    {isAdmin && item.approval_status === "pending" && (
                      <div className="flex items-center gap-2">
                        <Button
                          size="sm"
                          variant="default"
                          disabled={isReviewing}
                          onClick={() => void handleAdminReview(item, "approved")}
                          className="flex-1 gap-1.5"
                        >
                          {isReviewing ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <CheckCircle2 className="h-3.5 w-3.5" />
                          )}
                          Approve
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={isReviewing}
                          onClick={() => {
                            setRejectTarget(item);
                            setRejectReason("");
                          }}
                          className="flex-1 gap-1.5 text-destructive hover:text-destructive"
                        >
                          <XCircle className="h-3.5 w-3.5" />
                          Reject
                        </Button>
                      </div>
                    )}

                    <div className="flex items-center justify-between gap-2">
                      {isOfficialLink && item.source_url ? (
                        <Button asChild size="sm" className="flex-1 gap-1.5">
                          <a
                            href={item.source_url}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            <ExternalLink className="h-3.5 w-3.5" />
                            Open Official {item.official_provider} Link
                          </a>
                        </Button>
                      ) : (
                        <Button
                          size="sm"
                          onClick={() => void handleDownload(item)}
                          disabled={
                            isDownloading ||
                            isDeleting ||
                            !canFreeDownload ||
                            (item.approval_status !== "approved" && !isOwner && !isAdmin)
                          }
                          className="flex-1 gap-1.5"
                        >
                          {isDownloading ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : isSignedIn ? (
                            <Download className="h-3.5 w-3.5" />
                          ) : (
                            <Lock className="h-3.5 w-3.5" />
                          )}
                          {isDownloading
                            ? "Preparing…"
                            : isSignedIn
                              ? "Download PDF"
                              : "Sign in to Download"}
                        </Button>
                      )}

                      {isAdmin && !isOwner && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            if (!isSignedIn || !user?.id) {
                              toast({
                                title: "Sign in required",
                                description: "Please sign in to report content.",
                                variant: "destructive",
                              });
                              navigate("/sign-in");
                              return;
                            }
                            setReportTarget({
                              targetType: "study_material",
                              targetId: item.id,
                              targetUserId: item.user_id,
                              label: item.title,
                            });
                          }}
                          aria-label={`Report ${item.title}`}
                          title="Report pirated, copyrighted, or unsafe material"
                        >
                          <Flag className="h-3.5 w-3.5" />
                        </Button>
                      )}

                      {(isOwner || isAdmin) && (
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={isSuspended || isDeleting}
                          onClick={() => setDeleteTarget(item)}
                          aria-label={isAdmin && !isOwner ? `Admin remove ${item.title}` : `Delete ${item.title}`}
                          title={isAdmin && !isOwner ? "Admin remove material" : "Delete material"}
                          className="text-destructive hover:text-destructive"
                        >
                          {isDeleting ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Trash2 className="h-3.5 w-3.5" />
                          )}
                        </Button>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}

        {/* Open Student Material Requests Section */}
        <section className="rounded-lg border border-border bg-card p-4 sm:p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold">Subject Material Requests</h2>
              <p className="text-xs text-muted-foreground">
                Can&apos;t find notes or official books for a subject? Post a request or upload
                verified materials for a peer&apos;s request.
              </p>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => handleOpenRequestModal()}
              disabled={isSuspended}
              className="gap-1.5 self-start sm:self-auto"
            >
              <MessageSquarePlus className="h-3.5 w-3.5" />
              Request a Subject
            </Button>
          </div>

          {requestsLoading ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <Skeleton className="h-20 w-full" />
              <Skeleton className="h-20 w-full" />
            </div>
          ) : materialRequests.length === 0 ? (
            <p className="text-sm text-muted-foreground py-2">
              No open subject requests right now.
            </p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {materialRequests.map((req) => {
                const isReqOwner = Boolean(user?.id && req.user_id === user.id);
                const reqTags = [
                  req.audience === "school"
                    ? "School"
                    : req.audience === "college"
                      ? "College"
                      : "All",
                  req.board,
                  req.class_level,
                  req.branch,
                  req.semester,
                  req.material_type,
                ].filter((v): v is string => Boolean(v && v.trim()));

                return (
                  <div
                    key={req.id}
                    className="rounded-md border border-border bg-background/60 p-3.5 flex flex-col justify-between gap-3"
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="text-sm font-semibold text-foreground">{req.subject}</h3>
                        <span className="text-[11px] uppercase tracking-wider text-muted-foreground shrink-0">
                          {req.status}
                        </span>
                      </div>
                      {reqTags.length > 0 && (
                        <p className="text-xs text-muted-foreground">{reqTags.join(" · ")}</p>
                      )}
                      {req.details && (
                        <p className="text-xs text-muted-foreground line-clamp-2">{req.details}</p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-border text-xs text-muted-foreground">
                      <span>
                        Requested by {isReqOwner ? "You" : req.requester_name || "Student"} ·{" "}
                        {new Date(req.created_at).toLocaleDateString()}
                      </span>
                      <div className="flex items-center gap-1.5">
                        {req.status === "open" && (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() =>
                              handleOpenUpload("pdf", {
                                subject: req.subject,
                                audience: req.audience as StudyMaterialAudience,
                                board: req.board,
                                classLevel: req.class_level,
                                branch: req.branch,
                                semester: req.semester,
                                materialType: req.material_type,
                              })
                            }
                            disabled={isSuspended}
                            className="h-7 px-2.5 text-xs"
                          >
                            Contribute
                          </Button>
                        )}
                        {(isReqOwner || isAdmin) && req.status === "open" && (
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            onClick={() => void handleUpdateRequestStatus(req.id, "fulfilled")}
                            className="h-7 px-2 text-xs"
                          >
                            Mark Fulfilled
                          </Button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </main>

      <Footer />

      {/* Shared branch suggestions datalist */}
      <datalist id="common-branch-suggestions">
        {COMMON_BRANCH_OPTIONS.map((b) => (
          <option key={b} value={b} />
        ))}
      </datalist>

      {/* Upload PDF / Official Book Link Dialog */}
      <Dialog
        open={uploadOpen}
        onOpenChange={(open) => {
          if (!uploading) {
            setUploadOpen(open);
            if (!open) resetUploadForm();
          }
        }}
      >
        <DialogContent className="sm:max-w-[580px] max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              {submitMode === "official_link" ? (
                <Link2 className="h-4 w-4 text-primary" />
              ) : (
                <Upload className="h-4 w-4 text-primary" />
              )}
              {submitMode === "official_link"
                ? "Add Official Textbook Link"
                : "Upload Study Material (PDF)"}
            </DialogTitle>
            <DialogDescription>
              {submitMode === "official_link"
                ? "Link directly to official open books from NCERT, OpenStax, NPTEL, or National Digital Library without re-hosting files."
                : "Upload your own notes, papers, or openly licensed study guides (max 10 MB). Submissions wait for admin approval."}
            </DialogDescription>
          </DialogHeader>

          {/* Mode Toggle */}
          <Tabs
            value={submitMode}
            onValueChange={(v) => {
              const next = v as SubmitMode;
              setSubmitMode(next);
              setUploadError(null);
              if (next === "official_link") {
                setMaterialType("Books");
              }
            }}
          >
            <TabsList className="grid grid-cols-2 w-full">
              <TabsTrigger value="pdf">Upload PDF</TabsTrigger>
              <TabsTrigger value="official_link">Official Book Link</TabsTrigger>
            </TabsList>
          </Tabs>

          <form onSubmit={handleUploadSubmit} className="space-y-4">
            {submitMode === "official_link" && (
              <div className="rounded-md border border-border bg-muted/30 p-3 space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="official-provider">Official Source *</Label>
                    <Select
                      value={officialProvider}
                      onValueChange={(v) => setOfficialProvider(v as OfficialBookProvider)}
                    >
                      <SelectTrigger id="official-provider">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {OFFICIAL_BOOK_PROVIDERS.map((p) => (
                          <SelectItem key={p} value={p}>
                            {p}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="official-url">Official HTTPS Link *</Label>
                    <Input
                      id="official-url"
                      type="url"
                      value={sourceUrlInput}
                      onChange={(e) => setSourceUrlInput(e.target.value)}
                      placeholder={OFFICIAL_PROVIDER_HOME_URL[officialProvider]}
                      required
                    />
                  </div>
                </div>
                <p className="text-[11px] text-muted-foreground">
                  Only official {officialProvider} HTTPS URLs are stored. Never upload or re-host
                  publisher PDFs.
                </p>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="material-title">Title *</Label>
                <Input
                  id="material-title"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g., Data Structures Unit 3 Notes"
                  maxLength={160}
                  required
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="material-subject">Subject *</Label>
                <Input
                  id="material-subject"
                  value={subjectTag}
                  onChange={(e) => setSubjectTag(e.target.value)}
                  placeholder="e.g., Physics, Algorithms, Accountancy"
                  maxLength={120}
                  required
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="material-audience">Audience *</Label>
                <Select
                  value={audience}
                  onValueChange={(v) => setAudience(v as StudyMaterialAudience)}
                >
                  <SelectTrigger id="material-audience">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">School &amp; College</SelectItem>
                    <SelectItem value="school">School</SelectItem>
                    <SelectItem value="college">College</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="material-category">Category *</Label>
                <Select value={category} onValueChange={setCategory}>
                  <SelectTrigger id="material-category">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {STUDY_MATERIAL_CATEGORIES.map((cat) => (
                      <SelectItem key={cat} value={cat}>
                        {cat}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="material-type">Resource Type *</Label>
                <Select
                  value={submitMode === "official_link" ? "Books" : materialType}
                  onValueChange={setMaterialType}
                  disabled={submitMode === "official_link"}
                >
                  <SelectTrigger id="material-type">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {STUDY_MATERIAL_TYPES.map((type) => (
                      <SelectItem key={type} value={type}>
                        {type}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            {/* Academic Tags */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {(audience === "school" || audience === "all") && (
                <div className="space-y-1.5">
                  <Label htmlFor="material-board">Board (school)</Label>
                  <Input
                    id="material-board"
                    value={boardTag}
                    onChange={(e) => setBoardTag(e.target.value)}
                    placeholder="e.g., CBSE, ICSE, State Board"
                    maxLength={80}
                  />
                </div>
              )}

              <div className="space-y-1.5">
                <Label htmlFor="material-class">
                  {audience === "school" ? "Class" : audience === "college" ? "Year" : "Class / Year"}
                </Label>
                <Input
                  id="material-class"
                  value={classLevelTag}
                  onChange={(e) => setClassLevelTag(e.target.value)}
                  placeholder={audience === "school" ? "e.g., Class 12" : "e.g., 2nd Year"}
                  maxLength={60}
                />
              </div>

              {(audience === "college" || audience === "all") && (
                <>
                  <div className="space-y-1.5">
                    <Label htmlFor="material-branch">Branch / Department</Label>
                    <Input
                      id="material-branch"
                      value={branchTag}
                      onChange={(e) => setBranchTag(e.target.value)}
                      placeholder="e.g., Computer Science"
                      list="common-branch-suggestions"
                      maxLength={100}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="material-semester">Semester</Label>
                    <Input
                      id="material-semester"
                      value={semesterTag}
                      onChange={(e) => setSemesterTag(e.target.value)}
                      placeholder="e.g., Sem 4"
                      maxLength={40}
                    />
                  </div>
                </>
              )}
            </div>

            {submitMode === "pdf" && (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="material-licence">Licence / Rights *</Label>
                    <Select value={licenceTag} onValueChange={setLicenceTag}>
                      <SelectTrigger id="material-licence">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {STUDY_MATERIAL_LICENCES.map((lic) => (
                          <SelectItem key={lic} value={lic}>
                            {lic}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="material-source-url">Reference Source Link (optional)</Label>
                    <Input
                      id="material-source-url"
                      type="url"
                      value={sourceUrlInput}
                      onChange={(e) => setSourceUrlInput(e.target.value)}
                      placeholder="https://..."
                      maxLength={500}
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="material-pdf">PDF File (max 10 MB) *</Label>
                  <Input
                    id="material-pdf"
                    type="file"
                    accept="application/pdf,.pdf"
                    onChange={handleFileChange}
                    className="cursor-pointer"
                  />
                  {selectedFile && (
                    <p className="text-xs text-muted-foreground tabular-nums">
                      Selected:{" "}
                      <span className="text-foreground font-medium">{selectedFile.name}</span> (
                      {formatBytes(selectedFile.size)})
                    </p>
                  )}
                </div>

                <div className="rounded-md border border-amber-500/30 bg-amber-500/5 p-3 text-xs text-muted-foreground flex items-start gap-2">
                  <ShieldAlert className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                  <span>
                    Never upload pirated or copyrighted textbooks (or re-upload NCERT, OpenStax,
                    NPTEL, or National Digital Library PDFs). New uploads wait for admin approval.
                  </span>
                </div>

                <div className="flex items-start gap-2.5 rounded-md border border-border bg-muted/30 p-3">
                  <Checkbox
                    id="confirm-rights-checkbox"
                    checked={confirmedRights}
                    onCheckedChange={(checked) => setConfirmedRights(checked === true)}
                  />
                  <Label
                    htmlFor="confirm-rights-checkbox"
                    className="text-xs leading-relaxed font-normal text-muted-foreground cursor-pointer"
                  >
                    I confirm that I created this PDF, have permission to share it, or it carries
                    the open licence selected above, and it does not infringe copyright under the{" "}
                    <Link
                      to="/safe-community"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-primary font-medium hover:underline"
                    >
                      Community Guidelines
                    </Link>
                    .
                  </Label>
                </div>
              </>
            )}

            <div className="space-y-1.5">
              <Label htmlFor="material-description">Description (optional)</Label>
              <Textarea
                id="material-description"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Topics covered, exam year, or syllabus notes (max 500 characters)…"
                maxLength={500}
                rows={2}
              />
            </div>

            <SafetyWarningBanner
              blocked={uploadSafety.blocked}
              checking={uploadSafety.checking}
              reason={uploadSafety.reason}
              compact
            />

            {uploadError && (
              <p className="text-xs text-destructive font-medium">{uploadError}</p>
            )}

            <DialogFooter className="gap-2 sm:gap-0">
              <Button
                type="button"
                variant="outline"
                onClick={() => setUploadOpen(false)}
                disabled={uploading}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={
                  uploading ||
                  uploadSafety.blocked ||
                  uploadSafety.checking ||
                  !title.trim() ||
                  !subjectTag.trim() ||
                  (submitMode === "pdf"
                    ? !selectedFile || !confirmedRights
                    : !sourceUrlInput.trim())
                }
              >
                {uploading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                {uploading
                  ? "Submitting…"
                  : submitMode === "official_link"
                    ? "Submit Official Link"
                    : "Submit PDF for Approval"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Request Material Dialog */}
      <Dialog open={requestOpen} onOpenChange={setRequestOpen}>
        <DialogContent className="sm:max-w-[500px] max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <MessageSquarePlus className="h-4 w-4 text-primary" />
              Request Study Material
            </DialogTitle>
            <DialogDescription>
              Ask fellow learners or admins for notes, test papers, or official book links for a
              subject that isn&apos;t available yet.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSubmitRequest} className="space-y-3.5">
            <div className="space-y-1.5">
              <Label htmlFor="req-subject">Subject *</Label>
              <Input
                id="req-subject"
                value={reqSubject}
                onChange={(e) => setReqSubject(e.target.value)}
                placeholder="e.g., Operating Systems, Class 12 Chemistry"
                maxLength={120}
                required
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="req-audience">Audience</Label>
                <Select
                  value={reqAudience}
                  onValueChange={(v) => setReqAudience(v as StudyMaterialAudience)}
                >
                  <SelectTrigger id="req-audience">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">School &amp; College</SelectItem>
                    <SelectItem value="school">School</SelectItem>
                    <SelectItem value="college">College</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="req-type">Preferred Format</Label>
                <Select value={reqType} onValueChange={setReqType}>
                  <SelectTrigger id="req-type">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {STUDY_MATERIAL_TYPES.map((t) => (
                      <SelectItem key={t} value={t}>
                        {t}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {reqAudience !== "college" && (
                <div className="space-y-1.5">
                  <Label htmlFor="req-board">Board</Label>
                  <Input
                    id="req-board"
                    value={reqBoard}
                    onChange={(e) => setReqBoard(e.target.value)}
                    placeholder="e.g., CBSE"
                    maxLength={80}
                  />
                </div>
              )}

              <div className="space-y-1.5">
                <Label htmlFor="req-class">Class / Year</Label>
                <Input
                  id="req-class"
                  value={reqClassLevel}
                  onChange={(e) => setReqClassLevel(e.target.value)}
                  placeholder="e.g., Class 12 or 2nd Year"
                  maxLength={60}
                />
              </div>

              {reqAudience !== "school" && (
                <>
                  <div className="space-y-1.5">
                    <Label htmlFor="req-branch">Branch / Department</Label>
                    <Input
                      id="req-branch"
                      value={reqBranch}
                      onChange={(e) => setReqBranch(e.target.value)}
                      placeholder="e.g., Computer Science"
                      maxLength={100}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="req-semester">Semester</Label>
                    <Input
                      id="req-semester"
                      value={reqSemester}
                      onChange={(e) => setReqSemester(e.target.value)}
                      placeholder="e.g., Sem 4"
                      maxLength={40}
                    />
                  </div>
                </>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="req-details">Details (optional)</Label>
              <Textarea
                id="req-details"
                value={reqDetails}
                onChange={(e) => setReqDetails(e.target.value)}
                placeholder="Specific units, exam paper year, or syllabus topics needed…"
                maxLength={500}
                rows={2}
              />
            </div>

            <SafetyWarningBanner
              blocked={requestSafety.blocked}
              checking={requestSafety.checking}
              reason={requestSafety.reason}
              compact
            />

            <DialogFooter className="gap-2 sm:gap-0">
              <Button
                type="button"
                variant="outline"
                onClick={() => setRequestOpen(false)}
                disabled={submittingRequest}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={
                  submittingRequest ||
                  !reqSubject.trim() ||
                  requestSafety.blocked ||
                  requestSafety.checking
                }
              >
                {submittingRequest && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Post Request
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Admin Reject Dialog */}
      <Dialog
        open={Boolean(rejectTarget)}
        onOpenChange={(open) => {
          if (!open && !reviewingId) {
            setRejectTarget(null);
            setRejectReason("");
          }
        }}
      >
        <DialogContent className="sm:max-w-[440px]">
          <DialogHeader>
            <DialogTitle>Reject Study Material</DialogTitle>
            <DialogDescription>
              Provide a clear reason for rejecting &ldquo;{rejectTarget?.title}&rdquo; (for example,
              copyright concern, incomplete tags, or unreadable PDF).
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="reject-reason">Reason</Label>
            <Textarea
              id="reject-reason"
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              placeholder="e.g., Appears to be a copyrighted textbook — please submit the official publisher link instead."
              maxLength={400}
              rows={3}
            />
          </div>
          <DialogFooter className="gap-2 sm:gap-0">
            <Button
              type="button"
              variant="outline"
              onClick={() => setRejectTarget(null)}
              disabled={Boolean(reviewingId)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={Boolean(reviewingId)}
              onClick={() =>
                rejectTarget && void handleAdminReview(rejectTarget, "rejected", rejectReason)
              }
            >
              {reviewingId && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Confirm Rejection
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete / Admin Remove Confirmation Dialog */}
      <AlertDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open && !deletingId) setDeleteTarget(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove this study material?</AlertDialogTitle>
            <AlertDialogDescription>
              This will permanently remove &ldquo;{deleteTarget?.title}&rdquo;
              {deleteTarget?.file_name ? " and its PDF file from private storage" : ""}.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={Boolean(deletingId)}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={Boolean(deletingId)}
              onClick={(e) => {
                e.preventDefault();
                void handleConfirmDelete();
              }}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {deletingId && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Remove permanently
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Report Study Material Dialog (Admin-only) */}
      {isAdmin && (
        <ReportDialog
          target={reportTarget}
          onOpenChange={(open) => {
            if (!open) setReportTarget(null);
          }}
          onReported={(_target, alsoBlocked) => {
            if (alsoBlocked) {
              void refetch();
            }
          }}
        />
      )}

      {/* Terms & Community Guidelines Gate */}
      <PolicyAcceptanceDialog
        open={gateOpen}
        onOpenChange={setGateOpen}
        actionLabel={pendingActionLabel}
        isSubmitting={isAccepting}
        onAccept={acceptPolicies}
      />
    </div>
  );
}
