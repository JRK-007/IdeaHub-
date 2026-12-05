import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { ExternalLink, Globe, Search, Settings2, Sparkles, X } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import Header from "@/components/Header";
import CreateCommunityDialog from "@/components/CreateCommunityDialog";
import AIchatbot from "@/components/AIchatbot";
import Background3D from "@/components/Background3D";
import Footer from "@/components/Footer";
import { CommunityCard } from "@/components/CommunityCard";
import { ReportDialog, type ReportTarget } from "@/components/safety/ReportDialog";
import { useRankedCommunities, type ListedCommunity } from "@/hooks/useRankedCommunities";
import { useExternalResources } from "@/hooks/useExternalResources";
import { isSafeHttpsUrl, type ExternalResourceKind } from "@/lib/recommend";
import { supabase } from "@/integrations/supabase/client";
import { useUser } from "@clerk/react";

const EXTERNAL_KIND_LABELS: Record<ExternalResourceKind, string> = {
  course: "Course",
  website: "Learning website",
  forum: "Forum",
  community: "Community",
  social: "Social",
};

const Explore = () => {
  const { isSignedIn, user } = useUser();
  const [params] = useSearchParams();
  const query = params.get("q") ?? "";
  const [searchTerm, setSearchTerm] = useState(query);
  const [category, setCategory] = useState<string | null>(null);
  const [reportTarget, setReportTarget] = useState<ReportTarget | null>(null);
  const { ranked, interests, isLoading, isError, refetch } = useRankedCommunities();
  const {
    ranked: rankedExternal,
    isSchoolStudent,
    isLoading: loadingExternal,
    isError: errorExternal,
    refetch: refetchExternal,
  } = useExternalResources(interests);

  const { data: isAdmin = false } = useQuery<boolean>({
    queryKey: ["explore-is-admin", user?.id ?? "anon"],
    enabled: Boolean(isSignedIn && user?.id),
    queryFn: async () => {
      if (!user?.id) return false;
      const { data } = await supabase.rpc("has_role", {
        _user_id: user.id,
        _role: "admin",
      });
      return Boolean(data);
    },
  });

  useEffect(() => setSearchTerm(query), [query]);

  const categories = Array.from(new Set(ranked.flatMap((c) => (c.category ? [c.category] : [])))).sort();
  const words = searchTerm.toLowerCase().split(/\s+/).filter(Boolean);
  const filtered = ranked.filter((c) => {
    if (category && c.category !== category) return false;
    const text = `${c.name} ${c.description ?? ""} ${c.purpose ?? ""} ${c.category ?? ""}`.toLowerCase();
    return words.every((w) => text.includes(w));
  });
  const filtering = words.length > 0 || category !== null;
  const recommended = filtering ? [] : filtered.filter((c) => c.score > 0).slice(0, 6);
  const others = filtered.filter((c) => !recommended.includes(c));

  const matchedExternal = rankedExternal.filter((item) => {
    if (!words.length) return item.score > 0;
    const text = `${item.title} ${item.description} ${item.topic_keywords.join(" ")}`.toLowerCase();
    return words.every((w) => text.includes(w));
  });

  const reportFor = (c: ListedCommunity) =>
    isAdmin && user && c.admin_user_id !== user.id
      ? () =>
          setReportTarget({
            targetType: "community",
            targetId: c.id,
            targetUserId: c.admin_user_id,
            communityId: c.id,
            label: c.name,
          })
      : undefined;

  const grid = (list: typeof ranked) => (
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
      {list.map((c) => (
        <CommunityCard key={c.id} community={c} onReport={reportFor(c)} />
      ))}
    </div>
  );

  return (
    <div className="min-h-screen bg-gradient-subtle relative">
      <Background3D />
      <Header />
      
      <main className="container mx-auto px-4 py-8">
        <div className="max-w-6xl mx-auto space-y-8">
          {/* Hero Section */}
          <div className="text-center space-y-4">
            <h1 className="text-3xl sm:text-4xl md:text-5xl font-bold bg-gradient-primary bg-clip-text text-transparent">
              Explore Communities
            </h1>
            <p className="text-base sm:text-lg text-muted-foreground max-w-2xl mx-auto">
              Discover amazing communities, connect with like-minded students, and find your passion
            </p>
          </div>

          {/* Search Section */}
          <Card className="p-4 sm:p-6 bg-card border-border space-y-3">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-muted-foreground w-4 h-4" />
              <Input
                aria-label="Search communities"
                placeholder="Search communities, interests, or topics..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="pl-10 h-12"
              />
            </div>
            {categories.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {categories.map((name) => (
                  <Button
                    key={name}
                    type="button"
                    size="sm"
                    variant={category === name ? "default" : "outline"}
                    aria-pressed={category === name}
                    onClick={() => setCategory(category === name ? null : name)}
                  >
                    {name}
                  </Button>
                ))}
              </div>
            )}
          </Card>

          {isLoading ? (
            <p className="text-center text-muted-foreground">Loading communities…</p>
          ) : isError ? (
            <Card className="p-6 text-center border-destructive/40 space-y-3">
              <p className="text-sm text-destructive font-medium">Could not load communities.</p>
              <Button variant="outline" size="sm" onClick={() => void refetch()}>Retry</Button>
            </Card>
          ) : (
            <>
              {recommended.length > 0 && (
                <section className="space-y-4">
                  <h2 className="text-2xl font-bold flex items-center gap-2">
                    <Sparkles className="w-6 h-6 text-primary" /> Recommended for you
                  </h2>
                  {grid(recommended)}
                </section>
              )}
              {isSignedIn && !interests.length && (
                <p className="text-sm text-muted-foreground">
                  <Link to="/profile" className="text-primary underline">Add your interests</Link> to see matching communities first.
                </p>
              )}

              <section className="space-y-4" aria-labelledby="outside-ideahub-heading">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <h2
                      id="outside-ideahub-heading"
                      className="text-2xl font-bold flex items-center gap-2"
                    >
                      <Globe className="w-6 h-6 text-primary shrink-0" />
                      <span>Outside IdeaHub+</span>
                    </h2>
                    <p className="text-sm text-muted-foreground">
                      {isSchoolStudent
                        ? "Curated courses and official learning websites matched to your interests. Default links are managed exclusively by IdeaHub+ Admins."
                        : "Curated outside communities and learning sites matched to your interests. Default links are managed exclusively by IdeaHub+ Admins."}
                    </p>
                  </div>
                  {isAdmin && (
                    <Button variant="outline" size="sm" asChild>
                      <Link to="/admin/external-resources">
                        <Settings2 className="w-4 h-4 mr-1.5" />
                        Manage links
                      </Link>
                    </Button>
                  )}
                </div>

                {!isSignedIn ? (
                  <Card className="p-6 text-center space-y-3">
                    <p className="text-sm text-muted-foreground">
                      Sign in to see external communities and learning websites matched to your profile interests.
                    </p>
                    <Button asChild size="sm">
                      <Link to="/sign-in">Sign in to view external matches</Link>
                    </Button>
                  </Card>
                ) : loadingExternal ? (
                  <p className="text-sm text-muted-foreground">Loading outside resources…</p>
                ) : errorExternal ? (
                  <Card className="p-6 text-center border-destructive/40 space-y-3">
                    <p className="text-sm text-destructive font-medium">
                      Could not load outside resources.
                    </p>
                    <Button variant="outline" size="sm" onClick={() => void refetchExternal()}>
                      Retry
                    </Button>
                  </Card>
                ) : !interests.length && words.length === 0 ? (
                  <Card className="p-6 text-center space-y-2">
                    <p className="text-sm text-muted-foreground">
                      <Link to="/profile" className="text-primary underline font-medium">
                        Add your interests in your profile
                      </Link>{" "}
                      or type any topic in the search bar above to discover matching default resources outside IdeaHub+.
                    </p>
                  </Card>
                ) : matchedExternal.length === 0 ? (
                  <Card className="p-6 text-center space-y-2">
                    <p className="text-sm text-muted-foreground">
                      {words.length > 0
                        ? "No matching outside sites fit your current search."
                        : isSchoolStudent
                          ? "No courses or official learning websites match your current interests yet."
                          : "No outside communities or learning sites match your current interests yet."}
                    </p>
                  </Card>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                    {matchedExternal.map((item) => {
                      const safeUrl = isSafeHttpsUrl(item.url);
                      if (!safeUrl) return null;
                      const hostname = new URL(safeUrl).hostname.replace(/^www\./, "");
                      return (
                        <Card
                          key={item.id}
                          className="p-5 flex flex-col justify-between gap-4 border-border bg-card min-w-0"
                        >
                          <div className="space-y-2.5 min-w-0">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <Badge variant="secondary">
                                {EXTERNAL_KIND_LABELS[item.kind]}
                              </Badge>
                              <Badge variant="outline" className="gap-1 text-xs">
                                <ExternalLink className="w-3 h-3" />
                                External link
                              </Badge>
                            </div>
                            <h3 className="font-semibold text-lg leading-snug break-words">
                              {item.title}
                            </h3>
                            <p className="text-sm text-muted-foreground break-words">
                              {item.description}
                            </p>
                            {item.matched.length > 0 && (
                              <div className="flex flex-wrap gap-1.5 pt-1">
                                {item.matched.slice(0, 4).map((term) => (
                                  <Badge key={term} variant="outline" className="text-xs font-normal">
                                    Matches: {term}
                                  </Badge>
                                ))}
                              </div>
                            )}
                          </div>

                          <div className="pt-2 border-t border-border/60 flex items-center justify-between gap-2">
                            <span className="text-xs text-muted-foreground truncate">
                              {hostname}
                            </span>
                            <Button asChild size="sm" variant="outline" className="shrink-0 gap-1.5">
                              <a
                                href={safeUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                              >
                                Visit site
                                <ExternalLink className="w-3.5 h-3.5" />
                              </a>
                            </Button>
                          </div>
                        </Card>
                      );
                    })}
                  </div>
                )}
              </section>

              <section className="space-y-4">
                <h2 className="text-2xl font-bold">{recommended.length ? "Other communities" : "Communities"}</h2>
                {others.length ? (
                  grid(others)
                ) : (
                  <Card className="p-6 text-center space-y-3">
                    <p className="text-sm text-muted-foreground">
                      {filtering ? "No communities match your search." : "No other communities yet."}
                    </p>
                    {filtering && (
                      <Button variant="outline" size="sm" onClick={() => { setSearchTerm(""); setCategory(null); }}>
                        <X className="w-4 h-4 mr-1" /> Clear search
                      </Button>
                    )}
                  </Card>
                )}
              </section>
            </>
          )}

          {/* Create Group CTA */}
          <Card className="p-8 text-center bg-gradient-primary text-white border-none">
            <h3 className="text-2xl font-bold mb-4">Start Your Own Community</h3>
            <p className="mb-6 opacity-90">
              Have a unique interest or idea? Create your own study group and connect with others who share your passion.
            </p>
            {isSignedIn ? (
              <CreateCommunityDialog>
                <Button variant="secondary" size="lg" className="hover:scale-110 transition-transform">
                  Create Your Group
                </Button>
              </CreateCommunityDialog>
            ) : (
              <Link to="/sign-in">
                <Button variant="secondary" size="lg" className="hover:scale-110 transition-transform">
                  Sign In to Create Group
                </Button>
              </Link>
            )}
          </Card>
        </div>
      </main>
      <Footer />
      <AIchatbot />
      {isAdmin && (
        <ReportDialog
          target={reportTarget}
          onOpenChange={(open) => {
            if (!open) setReportTarget(null);
          }}
        />
      )}
    </div>
  );
};

export default Explore;