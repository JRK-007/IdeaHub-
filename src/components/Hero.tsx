import { Button } from "@/components/ui/button";
import {
  ArrowRight,
  BookOpen,
  Briefcase,
  Compass,
  FileCheck2,
  Target,
  Users,
} from "lucide-react";
import { Link } from "react-router-dom";
import { motion, useReducedMotion } from "framer-motion";
import { useUser } from "@clerk/react";

const WORKSPACE_SHORTCUTS = [
  {
    icon: Compass,
    title: "Interest Communities",
    detail: "Peer study rooms grouped by academic domain and goal.",
    href: "/explore",
  },
  {
    icon: FileCheck2,
    title: "Timed Quizzes & Mocks",
    detail: "Domain assessments and role-tailored interview prep.",
    href: "/quizzes",
  },
  {
    icon: Target,
    title: "Structured Study Goals",
    detail: "Focused study timers, video notes, and milestone tracking.",
    href: "/goals",
  },
  {
    icon: Briefcase,
    title: "Career & Resume Readiness",
    detail: "Role roadmaps, practice questions, and rubric-based checks.",
    href: "/career",
  },
] as const;

const Hero = () => {
  const { isSignedIn } = useUser();
  const shouldReduceMotion = useReducedMotion();
  const joinHref = isSignedIn ? "/explore" : "/sign-up";

  return (
    <section className="relative overflow-hidden border-b border-border bg-background/90">
      {/* Calm CSS-only architectural surface */}
      <div className="absolute inset-0 hero-calm-wash pointer-events-none" aria-hidden="true" />
      <div
        className="absolute inset-0 hero-architectural-grid opacity-70 pointer-events-none"
        aria-hidden="true"
      />

      <div className="relative z-10 container mx-auto px-4 py-16 sm:py-20 lg:py-24">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
          <motion.div
            initial={shouldReduceMotion ? false : { opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.35, ease: "easeOut" }}
            className="lg:col-span-7 space-y-6"
          >
            <p className="inline-block text-xs font-semibold uppercase tracking-[0.18em] text-primary border-l-2 border-primary pl-3">
              Learning &amp; Career Workspace
            </p>

            <h1 className="text-4xl sm:text-5xl lg:text-[3.5rem] font-bold tracking-tight leading-[1.08] text-foreground">
              Discover Your{" "}
              <span className="text-primary">Passion</span>,{" "}
              Build With Focused Peers.
            </h1>

            <p className="text-lg sm:text-xl text-muted-foreground max-w-2xl leading-relaxed">
              Connect with like-minded students and mentors, practise with structured quizzes and
              study timers, and turn shared curiosity into measurable academic progress.
            </p>

            <div className="flex flex-col sm:flex-row gap-3 pt-2">
              <Link to={joinHref} className="w-full sm:w-auto">
                <Button size="lg" className="w-full sm:w-auto px-7 h-12 font-semibold gap-2">
                  <Users className="w-4 h-4 shrink-0" />
                  {isSignedIn ? "Explore Communities" : "Join Community"}
                </Button>
              </Link>
              <Link to="/explore" className="w-full sm:w-auto">
                <Button
                  variant="outline"
                  size="lg"
                  className="w-full sm:w-auto px-7 h-12 font-semibold gap-2 bg-card"
                >
                  <BookOpen className="w-4 h-4 shrink-0" />
                  Explore Interests
                </Button>
              </Link>
            </div>

            <div className="pt-4 grid grid-cols-3 gap-4 max-w-lg border-t border-border/80">
              <div>
                <p className="text-sm font-semibold text-foreground">Role Themes</p>
                <p className="text-xs text-muted-foreground mt-0.5">
                  School, College &amp; Pro
                </p>
              </div>
              <div>
                <p className="text-sm font-semibold text-foreground">Focused Prep</p>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Quizzes, Mocks &amp; Roadmaps
                </p>
              </div>
              <div>
                <p className="text-sm font-semibold text-foreground">Safe Space</p>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Moderated peer groups
                </p>
              </div>
            </div>
          </motion.div>

          <motion.div
            initial={shouldReduceMotion ? false : { opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.35, delay: shouldReduceMotion ? 0 : 0.08, ease: "easeOut" }}
            className="lg:col-span-5"
          >
            <div className="rounded-xl border border-border bg-card shadow-card overflow-hidden">
              <div className="px-5 py-4 border-b border-border bg-muted/40 flex items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Workspace Overview
                  </p>
                  <p className="text-sm font-semibold text-foreground mt-0.5">
                    Jump straight into your study workflow
                  </p>
                </div>
                <span className="h-2.5 w-2.5 rounded-sm bg-primary shrink-0" aria-hidden="true" />
              </div>

              <div className="divide-y divide-border">
                {WORKSPACE_SHORTCUTS.map((item) => {
                  const Icon = item.icon;
                  return (
                    <Link
                      key={item.href}
                      to={item.href}
                      className="flex items-start gap-3.5 p-4 sm:px-5 hover:bg-muted/40 transition-colors group"
                    >
                      <div className="w-9 h-9 rounded-lg bg-accent text-accent-foreground flex items-center justify-center shrink-0 mt-0.5">
                        <Icon className="w-4 h-4" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-semibold text-foreground group-hover:text-primary transition-colors">
                            {item.title}
                          </span>
                          <ArrowRight className="w-4 h-4 text-muted-foreground group-hover:text-primary transition-colors shrink-0" />
                        </div>
                        <p className="text-xs text-muted-foreground mt-0.5 leading-relaxed">
                          {item.detail}
                        </p>
                      </div>
                    </Link>
                  );
                })}
              </div>
            </div>
          </motion.div>
        </div>
      </div>
    </section>
  );
};

export default Hero;