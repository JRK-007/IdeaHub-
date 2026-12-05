import { lazy, Suspense, useEffect, useState } from "react";
import Hero from "@/components/Hero";
import Header from "@/components/Header";
import Background3D from "@/components/Background3D";
import { useUser } from "@clerk/react";
import { useScrollAnimation } from "@/hooks/useScrollAnimation";
import { useReducedMotion } from "framer-motion";

const HomeFeed = lazy(() => import("@/components/feed/HomeFeed"));
const InterestCategories = lazy(() => import("@/components/InterestCategories"));
const StudyGroups = lazy(() => import("@/components/StudyGroups"));
const Features = lazy(() => import("@/components/Features"));
const CallToAction = lazy(() => import("@/components/CallToAction"));
const Footer = lazy(() => import("@/components/Footer"));
const AIchatbot = lazy(() => import("@/components/AIchatbot"));
const DailyReward = lazy(() => import("@/components/DailyReward"));

function SectionPlaceholder() {
  return <div className="container mx-auto px-4 py-12 max-w-6xl min-h-[160px]" aria-hidden="true" />;
}

const Index = () => {
  const { isSignedIn } = useUser();
  const shouldReduceMotion = useReducedMotion();
  const categoriesRef = useScrollAnimation();
  const groupsRef = useScrollAnimation();
  const featuresRef = useScrollAnimation();
  const ctaRef = useScrollAnimation();
  const [deferredReady, setDeferredReady] = useState(false);

  // Mount floating assistant and below-the-fold widgets right after first paint
  useEffect(() => {
    let cancelled = false;
    const activate = () => {
      if (!cancelled) setDeferredReady(true);
    };
    if ("requestIdleCallback" in window) {
      const id = window.requestIdleCallback(activate, { timeout: 600 });
      return () => {
        cancelled = true;
        window.cancelIdleCallback(id);
      };
    }
    const timer = window.setTimeout(activate, 50);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, []);

  const sectionMotionClass = (isVisible: boolean) => {
    if (shouldReduceMotion) {
      return "opacity-100 translate-y-0";
    }
    return `transition-all duration-300 ease-out ${
      isVisible ? "opacity-100 translate-y-0" : "opacity-0 translate-y-3"
    }`;
  };

  return (
    <div className="min-h-screen relative">
      <Background3D />
      <Header />
      {deferredReady && isSignedIn && (
        <div className="fixed top-20 right-4 z-40">
          <Suspense fallback={null}>
            <DailyReward />
          </Suspense>
        </div>
      )}
      <main>
        <Hero />
        <Suspense fallback={<SectionPlaceholder />}>
          <HomeFeed />
        </Suspense>
        <Suspense fallback={<SectionPlaceholder />}>
          <div ref={categoriesRef.ref} className={sectionMotionClass(categoriesRef.isVisible)}>
            <InterestCategories />
          </div>
          <div ref={groupsRef.ref} className={sectionMotionClass(groupsRef.isVisible)}>
            <StudyGroups />
          </div>
          <div ref={featuresRef.ref} className={sectionMotionClass(featuresRef.isVisible)}>
            <Features />
          </div>
          <div ref={ctaRef.ref} className={sectionMotionClass(ctaRef.isVisible)}>
            <CallToAction />
          </div>
        </Suspense>
      </main>
      <Suspense fallback={null}>
        <Footer />
      </Suspense>
      {deferredReady && (
        <Suspense fallback={null}>
          <AIchatbot />
        </Suspense>
      )}
    </div>
  );
};

export default Index;
