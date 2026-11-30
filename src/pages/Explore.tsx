import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Search, Sparkles, X } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import Header from "@/components/Header";
import CreateCommunityDialog from "@/components/CreateCommunityDialog";
import AIchatbot from "@/components/AIchatbot";
import AboutFounder from "@/components/AboutFounder";
import Background3D from "@/components/Background3D";
import Footer from "@/components/Footer";
import { CommunityCard } from "@/components/CommunityCard";
import { ReportDialog, type ReportTarget } from "@/components/safety/ReportDialog";
import { useRankedCommunities, type ListedCommunity } from "@/hooks/useRankedCommunities";
import { useUser } from "@clerk/react";

const Explore = () => {
  const { isSignedIn, user } = useUser();
  const [params] = useSearchParams();
  const query = params.get("q") ?? "";
  const [searchTerm, setSearchTerm] = useState(query);
  const [category, setCategory] = useState<string | null>(null);
  const [reportTarget, setReportTarget] = useState<ReportTarget | null>(null);
  const { ranked, interests, isLoading, isError, refetch } = useRankedCommunities();

  useEffect(() => setSearchTerm(query), [query]);

  const categories = Array.from(new Set(ranked.flatMap((c) => (c.category ? [c.category] : [])))).sort();
  const words = searchTerm.toLowerCase().split(/\s+/).filter(Boolean);
  const filtered = ranked.filter((c) => {
    if (category && c.category !== category) return false;
    const text = `${c.name} ${c.description ?? ""} ${c.category ?? ""}`.toLowerCase();
    return words.every((w) => text.includes(w));
  });
  const filtering = words.length > 0 || category !== null;
  const recommended = filtering ? [] : filtered.filter((c) => c.score > 0).slice(0, 6);
  const others = filtered.filter((c) => !recommended.includes(c));

  const reportFor = (c: ListedCommunity) =>
    user && c.admin_user_id !== user.id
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
      <AboutFounder />
      <Footer />
      <AIchatbot />
      <ReportDialog
        target={reportTarget}
        onOpenChange={(open) => {
          if (!open) setReportTarget(null);
        }}
      />
    </div>
  );
};

export default Explore;