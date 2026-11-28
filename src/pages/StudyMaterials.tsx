import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth, useUser } from "@clerk/clerk-react";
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
import { useToast } from "@/components/ui/use-toast";
import { supabase } from "@/integrations/supabase/client";
import { usePolicyAcceptance } from "@/hooks/usePolicyAcceptance";
import { useUserBlocks } from "@/hooks/useUserBlocks";
import { PolicyAcceptanceDialog } from "@/components/safety/PolicyAcceptanceDialog";
import { ReportDialog, type ReportTarget } from "@/components/safety/ReportDialog";
import {
  MAX_STUDY_MATERIAL_BYTES,
  STUDY_MATERIAL_CATEGORIES,
  STUDY_MATERIAL_TYPES,
  formatBytes,
} from "@/lib/studyMaterials";
import { SAFETY_CONTACT_EMAIL } from "@/lib/policies";
import {
  AlertTriangle,
  Download,
  FileText,
  Flag,
  Loader2,
  Lock,
  Plus,
  Search,
  Trash2,
  Upload,
  X,
} from "lucide-react";

const SUPABASE_URL =
  (import.meta.env.VITE_SUPABASE_URL as string | undefined) ||
  "https://zqfbkmabjhckeyjrnprh.supabase.co";

interface StudyMaterialItem {
  id: string;
  user_id: string;
  title: string;
  description: string | null;
  category: string;
  material_type: string;
  file_name: string;
  file_size_bytes: number;
  download_count: number;
  created_at: string;
  uploader_name: string | null;
}

export default function StudyMaterials() {
  const { user, isSignedIn } = useUser();
  const { getToken } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { blockedSet } = useUserBlocks();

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

  // Filter & search state
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<string>("all");
  const [selectedType, setSelectedType] = useState<string>("all");
  const [onlyMine, setOnlyMine] = useState(false);

  // Upload dialog state
  const [uploadOpen, setUploadOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState<string>(STUDY_MATERIAL_CATEGORIES[0]);
  const [materialType, setMaterialType] = useState<string>(STUDY_MATERIAL_TYPES[0]);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [confirmedRights, setConfirmedRights] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  // Action states
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<StudyMaterialItem | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [reportTarget, setReportTarget] = useState<ReportTarget | null>(null);

  const queryKey = ["study-materials", user?.id ?? "anon"];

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
          "id, user_id, title, description, category, material_type, file_name, file_size_bytes, download_count, created_at",
        )
        .eq("is_hidden", false)
        .order("created_at", { ascending: false })
        .limit(200);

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

  useEffect(() => {
    if (!uploadOpen) {
      setUploadError(null);
    }
  }, [uploadOpen]);

  const resetUploadForm = useCallback(() => {
    setTitle("");
    setDescription("");
    setCategory(STUDY_MATERIAL_CATEGORIES[0]);
    setMaterialType(STUDY_MATERIAL_TYPES[0]);
    setSelectedFile(null);
    setConfirmedRights(false);
    setUploadError(null);
  }, []);

  const filteredMaterials = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return materials.filter((item) => {
      if (blockedSet.has(item.user_id)) return false;
      if (onlyMine && user?.id && item.user_id !== user.id) return false;
      if (selectedCategory !== "all" && item.category !== selectedCategory) return false;
      if (selectedType !== "all" && item.material_type !== selectedType) return false;
      if (!q) return true;

      return (
        item.title.toLowerCase().includes(q) ||
        (item.description ?? "").toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        item.material_type.toLowerCase().includes(q) ||
        item.file_name.toLowerCase().includes(q) ||
        (item.uploader_name ?? "").toLowerCase().includes(q)
      );
    });
  }, [blockedSet, materials, onlyMine, searchQuery, selectedCategory, selectedType, user?.id]);

  const hasActiveFilters =
    Boolean(searchQuery.trim()) ||
    selectedCategory !== "all" ||
    selectedType !== "all" ||
    onlyMine;

  const clearFilters = () => {
    setSearchQuery("");
    setSelectedCategory("all");
    setSelectedType("all");
    setOnlyMine(false);
  };

  const handleOpenUpload = () => {
    if (!isSignedIn || !user?.id) {
      toast({
        title: "Sign in required",
        description: "Please sign in to upload study materials.",
        variant: "destructive",
      });
      navigate("/sign-in");
      return;
    }

    void requirePolicyAcceptance("upload study materials", () => {
      setUploadOpen(true);
    });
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
      setUploadError("Please sign in to upload.");
      return;
    }

    const trimmedTitle = title.trim();
    if (trimmedTitle.length < 2 || trimmedTitle.length > 160) {
      setUploadError("Title must be between 2 and 160 characters.");
      return;
    }

    if (!selectedFile) {
      setUploadError("Please select a PDF file (max 10 MB).");
      return;
    }

    if (selectedFile.size > MAX_STUDY_MATERIAL_BYTES) {
      setUploadError("File exceeds the 10 MB maximum size limit.");
      return;
    }

    if (!confirmedRights) {
      setUploadError("Please confirm that you have the right to share this material.");
      return;
    }

    setUploading(true);
    try {
      const token = await getToken();
      if (!token) {
        throw new Error("Authentication token unavailable. Please sign in again.");
      }

      const formData = new FormData();
      formData.append("file", selectedFile);
      formData.append("title", trimmedTitle);
      formData.append("description", description.trim());
      formData.append("category", category);
      formData.append("materialType", materialType);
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
        title: "Study material uploaded",
        description: `"${trimmedTitle}" is now available in the library.`,
      });
      resetUploadForm();
      setUploadOpen(false);
      await queryClient.invalidateQueries({ queryKey });
    } catch (err) {
      const message = err instanceof Error ? err.message : "Could not upload PDF.";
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
      link.download = payload.fileName || item.file_name;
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
        throw new Error(payload.error || "Could not delete study material.");
      }

      toast({
        title: "Study material deleted",
        description: `"${target.title}" and its PDF file have been removed.`,
      });
      setDeleteTarget(null);
      await queryClient.invalidateQueries({ queryKey });
    } catch (err) {
      toast({
        title: "Delete failed",
        description: err instanceof Error ? err.message : "Could not delete study material.",
        variant: "destructive",
      });
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-background text-foreground">
      <Header />

      <main className="flex-1 container mx-auto px-4 py-8 max-w-6xl space-y-6">
        {/* Top Bar */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-border pb-6">
          <div className="space-y-1.5">
            <p className="text-xs uppercase tracking-widest text-muted-foreground">
              IdeaHub+ · Library
            </p>
            <h1 className="text-3xl font-bold tracking-tight">Study Materials</h1>
            <p className="text-sm text-muted-foreground max-w-2xl">
              Browse, search, and download community-shared PDF notes, past papers, books, and
              study guides. All uploads are stored privately and scanned for format and size limits.
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {isSignedIn ? (
              <Button
                onClick={handleOpenUpload}
                disabled={isSuspended}
                className="whitespace-nowrap gap-1.5"
              >
                <Plus className="h-4 w-4" />
                Upload PDF
              </Button>
            ) : (
              <Link to="/sign-in">
                <Button className="whitespace-nowrap gap-1.5">
                  <Upload className="h-4 w-4" />
                  Sign in to Upload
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
                Uploading and deleting are disabled while your account is suspended.
              </p>
              <p className="text-xs text-muted-foreground mt-0.5">
                {suspensionReason ? `Reason: ${suspensionReason}. ` : ""}
                To appeal, email {SAFETY_CONTACT_EMAIL}.
              </p>
            </div>
          </div>
        )}

        {/* Search & Filter Toolbar */}
        <div className="rounded-lg border border-border bg-card p-4 space-y-3">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
            <div className="relative md:col-span-5">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search by title, subject, file name, or uploader…"
                className="pl-9"
                aria-label="Search study materials"
              />
            </div>

            <div className="md:col-span-3">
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
            </div>

            <div className="md:col-span-3">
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

            <div className="md:col-span-1 flex items-center justify-end">
              {hasActiveFilters && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={clearFilters}
                  className="w-full md:w-auto text-muted-foreground"
                >
                  <X className="h-4 w-4 mr-1" />
                  Reset
                </Button>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs text-muted-foreground">
            <span className="tabular-nums">
              {isLoading
                ? "Loading study materials…"
                : `${filteredMaterials.length} ${
                    filteredMaterials.length === 1 ? "material" : "materials"
                  } available`}
            </span>

            {isSignedIn && (
              <div className="flex items-center gap-2">
                <Checkbox
                  id="only-my-uploads"
                  checked={onlyMine}
                  onCheckedChange={(checked) => setOnlyMine(checked === true)}
                />
                <Label htmlFor="only-my-uploads" className="text-xs font-normal cursor-pointer">
                  Show only my uploads
                </Label>
              </div>
            )}
          </div>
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
        ) : filteredMaterials.length === 0 ? (
          <div className="rounded-lg border border-border bg-card p-10 text-center space-y-3">
            <FileText className="h-8 w-8 text-muted-foreground mx-auto" />
            <div className="space-y-1">
              <h2 className="text-base font-semibold">
                {hasActiveFilters
                  ? "No study materials match your filters"
                  : "No study materials uploaded yet"}
              </h2>
              <p className="text-sm text-muted-foreground max-w-md mx-auto">
                {hasActiveFilters
                  ? "Try adjusting your search keywords, category, or resource type."
                  : "Share your PDF notes, past papers, or study guides (up to 10 MB) to help fellow learners."}
              </p>
            </div>
            <div className="pt-1">
              {hasActiveFilters ? (
                <Button variant="outline" size="sm" onClick={clearFilters}>
                  Clear Filters
                </Button>
              ) : (
                <Button size="sm" onClick={handleOpenUpload} disabled={isSuspended}>
                  <Upload className="h-4 w-4 mr-1.5" />
                  Upload First PDF
                </Button>
              )}
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredMaterials.map((item) => {
              const isOwner = Boolean(user?.id && item.user_id === user.id);
              const isDownloading = downloadingId === item.id;
              const isDeleting = deletingId === item.id;

              return (
                <article
                  key={item.id}
                  className="rounded-lg border border-border bg-card p-5 flex flex-col justify-between gap-4 transition-colors hover:border-foreground/25"
                >
                  <div className="space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <h2 className="font-semibold text-base leading-snug text-foreground line-clamp-2">
                        {item.title}
                      </h2>
                      <FileText className="h-4 w-4 text-muted-foreground shrink-0 mt-0.5" />
                    </div>

                    <p className="text-xs text-muted-foreground tabular-nums">
                      <span className="font-medium text-foreground">{item.category}</span>
                      {" · "}
                      <span>{item.material_type}</span>
                      {" · "}
                      <span>{formatBytes(item.file_size_bytes)}</span>
                    </p>

                    {item.description && (
                      <p className="text-sm text-muted-foreground line-clamp-2 leading-relaxed">
                        {item.description}
                      </p>
                    )}

                    <p className="text-xs text-muted-foreground truncate" title={item.file_name}>
                      File: {item.file_name}
                    </p>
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
                        {item.download_count}{" "}
                        {item.download_count === 1 ? "download" : "downloads"} ·{" "}
                        {new Date(item.created_at).toLocaleDateString()}
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-2">
                      <Button
                        size="sm"
                        onClick={() => void handleDownload(item)}
                        disabled={isDownloading || isDeleting}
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

                      {isOwner ? (
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={isSuspended || isDeleting}
                          onClick={() => setDeleteTarget(item)}
                          aria-label={`Delete ${item.title}`}
                          className="text-destructive hover:text-destructive"
                        >
                          {isDeleting ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Trash2 className="h-3.5 w-3.5" />
                          )}
                        </Button>
                      ) : (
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
                          title="Report material"
                        >
                          <Flag className="h-3.5 w-3.5" />
                        </Button>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </main>

      <Footer />

      {/* Upload PDF Dialog */}
      <Dialog
        open={uploadOpen}
        onOpenChange={(open) => {
          if (!uploading) {
            setUploadOpen(open);
            if (!open) resetUploadForm();
          }
        }}
      >
        <DialogContent className="sm:max-w-[520px]">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Upload className="h-4 w-4 text-primary" />
              Upload Study Material (PDF)
            </DialogTitle>
            <DialogDescription>
              Share PDF notes, papers, or study guides up to 10 MB. Files are stored in private
              storage and delivered via short-lived signed download links.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleUploadSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="material-title">Title *</Label>
              <Input
                id="material-title"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., Data Structures & Algorithms Unit 3 Notes"
                maxLength={160}
                required
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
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
                <Select value={materialType} onValueChange={setMaterialType}>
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

            <div className="space-y-1.5">
              <Label htmlFor="material-description">Description (optional)</Label>
              <Textarea
                id="material-description"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Topics covered, exam year, or syllabus notes (max 500 characters)..."
                maxLength={500}
                rows={2}
              />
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
                  Selected: <span className="text-foreground font-medium">{selectedFile.name}</span>{" "}
                  ({formatBytes(selectedFile.size)})
                </p>
              )}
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
                I confirm that I created this document or have the legal right and permission to
                share it, and that it does not infringe copyright or privacy under the{" "}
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
                disabled={uploading || !selectedFile || !confirmedRights || !title.trim()}
              >
                {uploading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                {uploading ? "Uploading PDF…" : "Upload PDF"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation Dialog */}
      <AlertDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open && !deletingId) setDeleteTarget(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this study material?</AlertDialogTitle>
            <AlertDialogDescription>
              This will permanently remove &ldquo;{deleteTarget?.title}&rdquo; and its PDF file
              from private storage. Existing download links will stop working immediately.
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
              Delete permanently
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Report Study Material Dialog */}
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
