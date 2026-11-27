import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route, useLocation } from "react-router-dom";
import { ThemeProvider } from "@/components/theme-provider";
import { AnimatePresence, motion } from "framer-motion";
import Index from "./pages/Index";
import NotFound from "./pages/NotFound";
import SignIn from "./pages/SignIn";
import SignUp from "./pages/SignUp";
import Profile from "./pages/Profile";
import Explore from "./pages/Explore";
import Community from "./pages/Community";
import Goals from "./pages/Goals";
import Tools from "./pages/Tools";
import MyCommunities from "./pages/MyCommunities";
import OnboardingFlow from "./components/OnboardingFlow";
import { OnboardingWizard } from "./components/onboarding/OnboardingWizard";
import ModerationPage from "./pages/admin/Moderation";
import AboutFounders from "./pages/AboutFounders";
import SafeCommunity from "./pages/SafeCommunity";
import Anonymous from "./pages/Anonymous";
import Quizzes from "./pages/Quizzes";
import StudyMaterials from "./pages/StudyMaterials";
import Notifications from "./pages/Notifications";
import Achievements from "./pages/Achievements";
import Career from "./pages/Career";
import Portal from "./pages/Portal";
import AIPptMaker from "./pages/tools/AIPptMaker";
import { useUser } from "@clerk/clerk-react";
import { useClerkUserSync } from "@/hooks/useClerkUserSync";
import { useClerkSupabaseAuth } from "@/hooks/useClerkSupabaseAuth";
import OwlMascot from "@/components/OwlMascot";

const queryClient = new QueryClient();

const AUTH_ROUTES = ["/sign-in", "/sign-up", "/onboarding", "/forgot-password", "/reset-password", "/verify-email"];

const AnimatedRoutes = () => {
  useClerkUserSync();
  useClerkSupabaseAuth();
  const { user } = useUser();
  const location = useLocation();
  const userKey = user?.id ?? "anon";
  const showOwl = AUTH_ROUTES.some((p) => location.pathname.startsWith(p));


  



  
  return (
    <AnimatePresence mode="wait">
      <Routes location={location} key={location.pathname}>
        <Route path="/" element={
          <motion.div
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 1.05 }}
            transition={{ duration: 0.4, ease: "easeInOut" }}
          >
            <Index />
          </motion.div>
        } />
        <Route path="/sign-in" element={
          <motion.div
            initial={{ opacity: 0, rotateY: -90, scale: 0.9 }}
            animate={{ opacity: 1, rotateY: 0, scale: 1 }}
            exit={{ opacity: 0, rotateY: 90, scale: 0.9 }}
            transition={{ duration: 0.5, ease: [0.68, -0.55, 0.265, 1.55] }}
            style={{ transformStyle: "preserve-3d" }}
          >
            <SignIn />
          </motion.div>
        } />
        <Route path="/sign-up" element={
          <motion.div
            initial={{ opacity: 0, rotateY: 90, scale: 0.9 }}
            animate={{ opacity: 1, rotateY: 0, scale: 1 }}
            exit={{ opacity: 0, rotateY: -90, scale: 0.9 }}
            transition={{ duration: 0.5, ease: [0.68, -0.55, 0.265, 1.55] }}
            style={{ transformStyle: "preserve-3d" }}
          >
            <SignUp />
          </motion.div>
        } />
        <Route path="/profile" element={
          <motion.div
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.9 }}
            transition={{ duration: 0.15 }}
          >
            <Profile key={userKey} />
          </motion.div>
        } />
        <Route path="/explore" element={
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -20 }}
            transition={{ duration: 0.15 }}
          >
            <Explore />
          </motion.div>
        } />
        <Route path="/community/:id" element={
          <motion.div
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.95 }}
            transition={{ duration: 0.15 }}
          >
            <Community key={userKey} />
          </motion.div>
        } />
        <Route path="/onboarding" element={
          <motion.div
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.9 }}
            transition={{ duration: 0.15 }}
          >
            <OnboardingWizard />
          </motion.div>
        } />
        <Route path="/onboarding/legacy" element={<OnboardingFlow />} />
        <Route path="/admin/moderation" element={<ModerationPage />} />
        <Route path="/goals" element={
          <motion.div
            initial={{ opacity: 0, rotateY: 90 }}
            animate={{ opacity: 1, rotateY: 0 }}
            exit={{ opacity: 0, rotateY: -90 }}
            transition={{ duration: 0.25 }}
          >
            <Goals />
          </motion.div>
        } />
        <Route path="/tools" element={
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -20 }}
            transition={{ duration: 0.15 }}
          >
            <Tools />
          </motion.div>
        } />
        <Route path="/my-communities" element={
          <motion.div
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.95 }}
            transition={{ duration: 0.15 }}
          >
            <MyCommunities />
          </motion.div>
        } />
        <Route path="/about-founders" element={
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -20 }}
            transition={{ duration: 0.15 }}
          >
            <AboutFounders />
          </motion.div>
        } />
        <Route path="/safe-community" element={<SafeCommunity />} />
        <Route path="/communities" element={<Explore />} />
        <Route path="/anonymous" element={<Anonymous />} />
        <Route path="/quizzes" element={<Quizzes />} />
        <Route path="/study-materials" element={<StudyMaterials />} />
        <Route path="/notifications" element={<Notifications />} />
        <Route path="/achievements" element={<Achievements />} />
        <Route path="/portal" element={<Portal key={userKey} />} />
        <Route path="/tools/ppt-maker" element={<AIPptMaker />} />
        <Route path="/career" element={<Career />} />
        {/* ADD ALL CUSTOM ROUTES ABOVE THE CATCH-ALL "*" ROUTE */}
        <Route path="*" element={
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.15 }}
          >
            <NotFound />
          </motion.div>
        } />
      </Routes>
      {showOwl && <OwlMascot />}
    </AnimatePresence>
  );
};

const App = () => (
  <QueryClientProvider client={queryClient}>
    <ThemeProvider defaultTheme="system" storageKey="ideahub-theme">
      <TooltipProvider>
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

