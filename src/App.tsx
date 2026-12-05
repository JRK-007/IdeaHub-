import { lazy, Suspense, useEffect } from "react";
import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route, useLocation } from "react-router-dom";
import { ThemeProvider } from "@/components/theme-provider";
import { useUser } from "@clerk/react";
import { useClerkUserSync } from "@/hooks/useClerkUserSync";
import { useClerkSupabaseAuth } from "@/hooks/useClerkSupabaseAuth";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { OfflineBanner } from "@/components/OfflineBanner";
import { PrivateBackgroundLayer } from "@/components/PrivateBackgroundLayer";
import { Loader2 } from "lucide-react";
import Index from "./pages/Index";

const NotFound = lazy(() => import("./pages/NotFound"));
const SignIn = lazy(() => import("./pages/SignIn"));
const SignUp = lazy(() => import("./pages/SignUp"));
const Profile = lazy(() => import("./pages/Profile"));
const Explore = lazy(() => import("./pages/Explore"));
const Community = lazy(() => import("./pages/Community"));
const Goals = lazy(() => import("./pages/Goals"));
const Tools = lazy(() => import("./pages/Tools"));
const MyCommunities = lazy(() => import("./pages/MyCommunities"));
const OnboardingFlow = lazy(() => import("./components/OnboardingFlow"));
const OnboardingWizard = lazy(() =>
  import("./components/onboarding/OnboardingWizard").then((m) => ({
    default: m.OnboardingWizard,
  })),
);
const ModerationPage = lazy(() => import("./pages/admin/Moderation"));
const AdminHome = lazy(() => import("./pages/admin/AdminHome"));
const ExternalResourcesAdminPage = lazy(() => import("./pages/admin/ExternalResources"));
const AboutFounders = lazy(() => import("./pages/AboutFounders"));
const SafeCommunity = lazy(() => import("./pages/SafeCommunity"));
const Quizzes = lazy(() => import("./pages/Quizzes"));
const PlacementMockTests = lazy(() => import("./pages/PlacementMockTests"));
const StudyMaterials = lazy(() => import("./pages/StudyMaterials"));
const Notifications = lazy(() => import("./pages/Notifications"));
const Achievements = lazy(() => import("./pages/Achievements"));
const BadgeDetail = lazy(() => import("./pages/BadgeDetail"));
const BadgeVerify = lazy(() => import("./pages/BadgeVerify"));
const Career = lazy(() => import("./pages/Career"));
const UserProfile = lazy(() => import("./pages/UserProfile"));
const Portal = lazy(() => import("./pages/Portal"));
const AIPptMaker = lazy(() => import("./pages/tools/AIPptMaker"));
const Settings = lazy(() => import("./pages/Settings"));
const Messages = lazy(() => import("./pages/Messages"));
const MeetRoom = lazy(() => import("./pages/MeetRoom"));
const DeleteAccount = lazy(() => import("./pages/DeleteAccount"));
const Privacy = lazy(() => import("./pages/Privacy"));

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 60_000,
      refetchOnWindowFocus: false,
    },
  },
});

function RouteFallback() {
  return (
    <div
      className="min-h-screen flex flex-col items-center justify-center gap-3 bg-background text-foreground p-6"
      role="status"
      aria-live="polite"
    >
      <Loader2 className="h-7 w-7 animate-spin text-primary" />
      <span className="text-sm text-muted-foreground">Loading page…</span>
    </div>
  );
}

const AnimatedRoutes = () => {
  useClerkUserSync();
  useClerkSupabaseAuth();
  const { user } = useUser();
  const location = useLocation();
  const userKey = user?.id ?? "anon";

  // Every page opens at its top, not wherever the previous page was scrolled.
  useEffect(() => {
    if (!location.hash) window.scrollTo(0, 0);
  }, [location.pathname, location.hash]);

  return (
    <>
      <PrivateBackgroundLayer />
      <ErrorBoundary key={location.pathname}>
        <Suspense fallback={<RouteFallback />}>
          <Routes location={location} key={location.pathname}>
            <Route path="/" element={<Index />} />
            <Route path="/sign-in" element={<SignIn />} />
            <Route path="/sign-up" element={<SignUp />} />
            <Route path="/profile" element={<Profile key={userKey} />} />
            <Route path="/explore" element={<Explore />} />
            <Route path="/community/:id" element={<Community key={userKey} />} />
            <Route path="/onboarding" element={<OnboardingWizard />} />
            <Route path="/onboarding/legacy" element={<OnboardingFlow />} />
            <Route path="/admin/moderation" element={<ModerationPage />} />
            <Route path="/admin" element={<AdminHome />} />
            <Route path="/admin/external-resources" element={<ExternalResourcesAdminPage />} />
            <Route path="/goals" element={<Goals />} />
            <Route path="/tools" element={<Tools />} />
            <Route path="/my-communities" element={<MyCommunities />} />
            <Route path="/user/:userId" element={<UserProfile />} />
            <Route path="/about-founders" element={<AboutFounders />} />
            <Route path="/safe-community" element={<SafeCommunity />} />
            <Route path="/terms" element={<SafeCommunity />} />
            <Route path="/communities" element={<Explore />} />
            <Route path="/quizzes" element={<Quizzes />} />
            <Route path="/mock-tests" element={<PlacementMockTests />} />
            <Route path="/study-materials" element={<StudyMaterials />} />
            <Route path="/notifications" element={<Notifications />} />
            <Route path="/achievements" element={<Achievements />} />
            <Route path="/badges/:key" element={<BadgeDetail />} />
            <Route path="/verify/:code" element={<BadgeVerify />} />
            <Route path="/portal" element={<Portal key={userKey} />} />
            <Route path="/tools/ppt-maker" element={<AIPptMaker />} />
            <Route path="/career" element={<Career />} />
            <Route path="/messages" element={<Messages key={userKey} />} />
            <Route path="/qa" element={<Messages key={userKey} />} />
            <Route path="/connect" element={<Messages key={userKey} />} />
            <Route path="/meet" element={<MeetRoom key={userKey} />} />
            <Route path="/meet/:roomId" element={<MeetRoom key={userKey} />} />
            <Route path="/settings" element={<Settings key={userKey} />} />
            <Route path="/delete-account" element={<DeleteAccount />} />
            <Route path="/privacy" element={<Privacy />} />
            {/* ADD ALL CUSTOM ROUTES ABOVE THE CATCH-ALL "*" ROUTE */}
            <Route path="*" element={<NotFound />} />
          </Routes>
        </Suspense>
      </ErrorBoundary>
    </>
  );
};

const App = () => (
  <QueryClientProvider client={queryClient}>
    <ThemeProvider defaultTheme="system" storageKey="ideahub-theme">
      <TooltipProvider>
        <OfflineBanner />
        <Toaster />
        <Sonner />
        <BrowserRouter>
          <AnimatedRoutes />
        </BrowserRouter>
      </TooltipProvider>
    </ThemeProvider>
  </QueryClientProvider>
);

export default App;
