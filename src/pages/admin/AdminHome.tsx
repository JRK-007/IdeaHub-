import { Link, Navigate } from "react-router-dom";
import { useUser } from "@clerk/react";
import { Globe, ShieldCheck, BookOpen, Briefcase, ListChecks } from "lucide-react";
import Header from "@/components/Header";
import Footer from "@/components/Footer";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useIsAdmin } from "@/hooks/useIsAdmin";

const TOOLS = [
  { to: "/admin/moderation", icon: ShieldCheck, title: "Moderation queue", text: "Reports, suspensions, hide or delete content." },
  { to: "/admin/external-resources", icon: Globe, title: "External links", text: "Manage outside communities and learning websites." },
  { to: "/study-materials", icon: BookOpen, title: "Study material approvals", text: "Approve or remove uploaded materials." },
  { to: "/career", icon: Briefcase, title: "Career content", text: "Roadmaps, interview lists and trusted sources." },
  { to: "/quizzes", icon: ListChecks, title: "Quizzes", text: "Review quizzes and reported questions." },
];

export default function AdminHome() {
  const { isLoaded, isSignedIn } = useUser();
  const isAdmin = useIsAdmin();
  if (isLoaded && !isSignedIn) return <Navigate to="/sign-in" replace />;
  return (
    <div className="min-h-screen flex flex-col bg-background">
      <Header />
      <main className="container mx-auto px-4 py-8 flex-1 space-y-6">
        <h1 className="text-2xl font-semibold tracking-tight">Admin</h1>
        {!isAdmin ? (
          <p className="text-sm text-muted-foreground">This area is only for IdeaHub+ administrators.</p>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {TOOLS.map(({ to, icon: Icon, title, text }) => (
              <Link key={to} to={to}>
                <Card className="h-full hover:border-primary/50 transition-colors">
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2 text-base">
                      <Icon className="h-4 w-4 text-primary" />
                      {title}
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="text-sm text-muted-foreground">{text}</CardContent>
                </Card>
              </Link>
            ))}
          </div>
        )}
      </main>
      <Footer />
    </div>
  );
}
