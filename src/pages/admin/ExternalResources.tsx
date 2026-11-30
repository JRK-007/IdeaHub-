import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, Navigate } from "react-router-dom";
import { useUser } from "@clerk/react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import Header from "@/components/Header";
import Footer from "@/components/Footer";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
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
import {
  isSafeHttpsUrl,
  type ExternalResourceAudience,
  type ExternalResourceKind,
  type RankableExternalResource,
} from "@/lib/recommend";
import {
  ArrowLeft,
  Edit,
  ExternalLink,
  Globe,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
} from "lucide-react";

const KIND_OPTIONS: Array<{ value: ExternalResourceKind; label: string }> = [
  { value: "course", label: "Course" },
  { value: "website", label: "Official learning website" },
  { value: "forum", label: "Forum" },
  { value: "community", label: "Community" },
  { value: "social", label: "Social / chat" },
];

const AUDIENCE_OPTIONS: Array<{ value: ExternalResourceAudience; label: string }> = [
  { value: "all", label: "All ages (including school students)" },
  { value: "college_and_above", label: "College & above only" },
];

const KIND_LABELS: Record<ExternalResourceKind, string> = {
  course: "Course",
  website: "Website",
  forum: "Forum",
  community: "Community",
  social: "Social",
};

interface ResourceFormState {
  title: string;
  url: string;
  kind: ExternalResourceKind;
  audience: ExternalResourceAudience;
  keywordsText: string;
  description: string;
  active: boolean;
}

const emptyForm = (): ResourceFormState => ({
  title: "",
  url: "",
  kind: "course",
  audience: "all",
  keywordsText: "",
  description: "",
  active: true,
});

export default function ExternalResourcesAdmin() {
  const { user, isLoaded } = useUser();
  const queryClient = useQueryClient();

  const [isAdmin, setIsAdmin] = useState<boolean | null>(null);
  const [rows, setRows] = useState<RankableExternalResource[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const [searchTerm, setSearchTerm] = useState("");
  const [kindFilter, setKindFilter] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "disabled">("all");

  const [editorOpen, setEditorOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<ResourceFormState>(emptyForm);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!user?.id) {
      if (isLoaded) setIsAdmin(false);
      return;
    }
    supabase
      .rpc("has_role", { _user_id: user.id, _role: "admin" })
      .then(({ data }) => setIsAdmin(Boolean(data)));
  }, [user?.id, isLoaded]);

  const loadResources = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const { data, error } = await supabase
        .from("external_resources")
        .select("id, title, url, kind, topic_keywords, description, audience, active")
        .order("active", { ascending: false })
        .order("title", { ascending: true });

      if (error) throw error;
      setRows(
        (data ?? []).map((r) => ({
          id: r.id,
          title: r.title,
          url: r.url,
          kind: r.kind as ExternalResourceKind,
          topic_keywords: Array.isArray(r.topic_keywords) ? r.topic_keywords : [],
          description: r.description,
          audience: r.audience as ExternalResourceAudience,
          active: r.active,
        })),
      );
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Could not load external resources.";
      setLoadError(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (isAdmin) {
      void loadResources();
    }
  }, [isAdmin, loadResources]);

  const filtered = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return rows.filter((r) => {
      if (kindFilter !== "all" && r.kind !== kindFilter) return false;
      if (statusFilter === "active" && !r.active) return false;
      if (statusFilter === "disabled" && r.active) return false;
      if (!q) return true;
      const hay = `${r.title} ${r.url} ${r.description} ${r.topic_keywords.join(" ")}`.toLowerCase();
      return hay.includes(q);
    });
  }, [rows, searchTerm, kindFilter, statusFilter]);

  const openCreate = () => {
    setEditingId(null);
    setForm(emptyForm());
    setEditorOpen(true);
  };

  const openEdit = (item: RankableExternalResource) => {
    setEditingId(item.id);
    setForm({
      title: item.title,
      url: item.url,
      kind: item.kind,
      audience: item.audience,
      keywordsText: item.topic_keywords.join(", "),
      description: item.description,
      active: item.active,
    });
    setEditorOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const title = form.title.trim();
    if (title.length < 2 || title.length > 140) {
      toast.error("Title must be between 2 and 140 characters.");
      return;
    }

    const safeUrl = isSafeHttpsUrl(form.url);
    if (!safeUrl) {
      toast.error("URL must be a valid https:// address.");
      return;
    }

    const keywords = Array.from(
      new Set(
        form.keywordsText
          .split(",")
          .map((k) => k.trim().toLowerCase())
          .filter(Boolean),
      ),
    );
    if (keywords.length < 1 || keywords.length > 20) {
      toast.error("Enter between 1 and 20 comma-separated topic keywords.");
      return;
    }

    const description = form.description.trim();
    if (description.length < 5 || description.length > 500) {
      toast.error("Description must be between 5 and 500 characters.");
      return;
    }

    const audience: ExternalResourceAudience =
      form.kind === "forum" || form.kind === "community" || form.kind === "social"
        ? "college_and_above"
        : form.audience;

    setSaving(true);
    try {
      if (editingId) {
        const { error } = await supabase
          .from("external_resources")
          .update({
            title,
            url: safeUrl,
            kind: form.kind,
            audience,
            topic_keywords: keywords,
            description,
            active: form.active,
          })
          .eq("id", editingId);
        if (error) throw error;
        toast.success("External link updated.");
      } else {
        const { error } = await supabase.from("external_resources").insert({
          title,
          url: safeUrl,
          kind: form.kind,
          audience,
          topic_keywords: keywords,
          description,
          active: form.active,
        });
        if (error) throw error;
        toast.success("External link added.");
      }

      setEditorOpen(false);
      await loadResources();
      void queryClient.invalidateQueries({ queryKey: ["external-resources"] });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Could not save external link.";
      toast.error(msg);
    } finally {
      setSaving(false);
    }
  };

  const toggleActive = async (item: RankableExternalResource) => {
    setBusyId(item.id);
    try {
      const { error } = await supabase
        .from("external_resources")
        .update({ active: !item.active })
        .eq("id", item.id);
      if (error) throw error;
      toast.success(!item.active ? "External link enabled." : "External link disabled.");
      await loadResources();
      void queryClient.invalidateQueries({ queryKey: ["external-resources"] });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to update link status.");
    } finally {
      setBusyId(null);
    }
  };

  if (!isLoaded || isAdmin === null) {
    return (
      <div className="min-h-screen flex flex-col bg-background">
        <Header />
        <main className="flex-1 flex items-center justify-center p-6 text-muted-foreground">
          <Loader2 className="h-6 w-6 animate-spin mr-2" />
          Checking admin access…
        </main>
        <Footer />
      </div>
    );
  }

  if (!isAdmin) {
    return <Navigate to="/" replace />;
  }

  return (
    <div className="min-h-screen flex flex-col bg-background text-foreground">
      <Header />
      <main className="flex-1 container mx-auto px-4 py-8 max-w-5xl space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-border pb-5">
          <div className="space-y-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="ghost" size="sm" asChild className="-ml-2">
                <Link to="/explore">
                  <ArrowLeft className="h-4 w-4 mr-1" />
                  Back to Explore
                </Link>
              </Button>
              <Button variant="ghost" size="sm" asChild>
                <Link to="/admin/moderation">Moderation Queue</Link>
              </Button>
            </div>
            <h1 className="text-2xl font-bold flex items-center gap-2">
              <Globe className="h-6 w-6 text-primary shrink-0" />
              <span>Outside IdeaHub+ Links</span>
            </h1>
            <p className="text-sm text-muted-foreground">
              Add, edit, or disable external communities and learning sites shown to signed-in members.
              School students automatically see only courses and official websites marked for all ages.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => void loadResources()}
              disabled={loading}
            >
              <RefreshCw className={`h-4 w-4 mr-1.5 ${loading ? "animate-spin" : ""}`} />
              Refresh
            </Button>
            <Button size="sm" onClick={openCreate}>
              <Plus className="h-4 w-4 mr-1.5" />
              Add link
            </Button>
          </div>
        </div>

        {/* Filters */}
        <Card>
          <CardContent className="p-4 grid gap-3 sm:grid-cols-3">
            <div className="relative sm:col-span-1">
              <Search className="h-4 w-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
              <Input
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search title, keyword, URL..."
                aria-label="Search external links"
                className="pl-9"
              />
            </div>
            <Select value={kindFilter} onValueChange={setKindFilter}>
              <SelectTrigger aria-label="Filter by kind">
                <SelectValue placeholder="All kinds" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All kinds</SelectItem>
                {KIND_OPTIONS.map((opt) => (
                  <SelectItem key={opt.value} value={opt.value}>
                    {opt.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select
              value={statusFilter}
              onValueChange={(v) => setStatusFilter(v as "all" | "active" | "disabled")}
            >
              <SelectTrigger aria-label="Filter by status">
                <SelectValue placeholder="All statuses" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All statuses ({rows.length})</SelectItem>
                <SelectItem value="active">
                  Active ({rows.filter((r) => r.active).length})
                </SelectItem>
                <SelectItem value="disabled">
                  Disabled ({rows.filter((r) => !r.active).length})
                </SelectItem>
              </SelectContent>
            </Select>
          </CardContent>
        </Card>

        {loading ? (
          <div className="py-12 text-center text-muted-foreground flex items-center justify-center gap-2">
            <Loader2 className="h-5 w-5 animate-spin" />
            Loading external links…
          </div>
        ) : loadError ? (
          <Card className="border-destructive/40">
            <CardContent className="p-6 text-center space-y-3">
              <p className="text-sm text-destructive">{loadError}</p>
              <Button variant="outline" size="sm" onClick={() => void loadResources()}>
                Retry
              </Button>
            </CardContent>
          </Card>
        ) : filtered.length === 0 ? (
          <Card>
            <CardContent className="p-8 text-center text-sm text-muted-foreground">
              No external resources match your current filters.
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-3">
            {filtered.map((item) => {
              const safeUrl = isSafeHttpsUrl(item.url);
              const schoolSafe =
                (item.kind === "course" || item.kind === "website") &&
                item.audience === "all";
              return (
                <Card
                  key={item.id}
                  className={!item.active ? "opacity-70 border-dashed" : undefined}
                >
                  <CardHeader className="pb-2">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="space-y-1 min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <CardTitle className="text-base break-words">{item.title}</CardTitle>
                          <Badge variant="secondary">{KIND_LABELS[item.kind]}</Badge>
                          <Badge variant={item.active ? "default" : "outline"}>
                            {item.active ? "Active" : "Disabled"}
                          </Badge>
                          {schoolSafe ? (
                            <Badge variant="outline" className="gap-1">
                              <ShieldCheck className="h-3 w-3 text-primary" />
                              School-safe
                            </Badge>
                          ) : (
                            <Badge variant="outline">College & above</Badge>
                          )}
                        </div>
                        {safeUrl && (
                          <a
                            href={safeUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-xs text-primary hover:underline break-all"
                          >
                            {safeUrl}
                            <ExternalLink className="h-3 w-3 shrink-0" />
                          </a>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => openEdit(item)}
                          disabled={busyId === item.id}
                        >
                          <Edit className="h-3.5 w-3.5 mr-1" />
                          Edit
                        </Button>
                        <Button
                          variant={item.active ? "outline" : "default"}
                          size="sm"
                          onClick={() => void toggleActive(item)}
                          disabled={busyId === item.id}
                        >
                          {busyId === item.id
                            ? "Saving…"
                            : item.active
                              ? "Disable"
                              : "Enable"}
                        </Button>
                      </div>
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-2 pt-0">
                    <p className="text-sm text-muted-foreground break-words">
                      {item.description}
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {item.topic_keywords.map((kw) => (
                        <Badge key={kw} variant="outline" className="text-xs font-normal">
                          {kw}
                        </Badge>
                      ))}
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}
      </main>
      <Footer />

      <Dialog open={editorOpen} onOpenChange={setEditorOpen}>
        <DialogContent className="sm:max-w-[540px] max-h-[92dvh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              {editingId ? "Edit external link" : "Add external link"}
            </DialogTitle>
            <DialogDescription>
              Only verified HTTPS links are allowed. Open forums, communities, and social links
              are automatically restricted to college and above.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={(e) => void handleSave(e)} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="ext-title">Title *</Label>
              <Input
                id="ext-title"
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                placeholder="e.g. Arduino Forum"
                maxLength={140}
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="ext-url">HTTPS URL *</Label>
              <Input
                id="ext-url"
                type="url"
                value={form.url}
                onChange={(e) => setForm({ ...form, url: e.target.value })}
                placeholder="https://example.org"
                maxLength={500}
                required
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="ext-kind">Kind *</Label>
                <Select
                  value={form.kind}
                  onValueChange={(val) => {
                    const nextKind = val as ExternalResourceKind;
                    const forceAdult =
                      nextKind === "forum" ||
                      nextKind === "community" ||
                      nextKind === "social";
                    setForm({
                      ...form,
                      kind: nextKind,
                      audience: forceAdult ? "college_and_above" : form.audience,
                    });
                  }}
                >
                  <SelectTrigger id="ext-kind">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {KIND_OPTIONS.map((opt) => (
                      <SelectItem key={opt.value} value={opt.value}>
                        {opt.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="ext-audience">Audience *</Label>
                <Select
                  value={form.audience}
                  onValueChange={(val) =>
                    setForm({ ...form, audience: val as ExternalResourceAudience })
                  }
                  disabled={
                    form.kind === "forum" ||
                    form.kind === "community" ||
                    form.kind === "social"
                  }
                >
                  <SelectTrigger id="ext-audience">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {AUDIENCE_OPTIONS.map((opt) => (
                      <SelectItem key={opt.value} value={opt.value}>
                        {opt.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="ext-keywords">Topic keywords * (comma-separated)</Label>
              <Input
                id="ext-keywords"
                value={form.keywordsText}
                onChange={(e) => setForm({ ...form, keywordsText: e.target.value })}
                placeholder="embedded, electronics, microcontrollers, technology"
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="ext-desc">Description *</Label>
              <Textarea
                id="ext-desc"
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                placeholder="Short summary of what learners find on this site..."
                rows={3}
                maxLength={500}
                required
              />
            </div>

            <div className="flex items-center justify-between rounded-lg border border-border p-3">
              <div>
                <Label htmlFor="ext-active" className="cursor-pointer">
                  Active
                </Label>
                <p className="text-xs text-muted-foreground">
                  Disabled links stay hidden from members.
                </p>
              </div>
              <Switch
                id="ext-active"
                checked={form.active}
                onCheckedChange={(checked) => setForm({ ...form, active: checked })}
              />
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setEditorOpen(false)}
                disabled={saving}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={saving}>
                {saving ? "Saving…" : editingId ? "Save changes" : "Add link"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
