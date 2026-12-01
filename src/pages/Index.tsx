import Hero from "@/components/Hero";
import Header from "@/components/Header";
import InterestCategories from "@/components/InterestCategories";
import StudyGroups from "@/components/StudyGroups";
import Features from "@/components/Features";
import CallToAction from "@/components/CallToAction";
import Footer from "@/components/Footer";
import AIchatbot from "@/components/AIchatbot";
import DailyReward from "@/components/DailyReward";
import Background3D from "@/components/Background3D";
import HomeFeed from "@/components/feed/HomeFeed";
import { useUser } from "@clerk/react";
import { useScrollAnimation } from "@/hooks/useScrollAnimation";
import { useReducedMotion } from "framer-motion";

const Index = () => {
  const { isSignedIn } = useUser();
  const shouldReduceMotion = useReducedMotion();
  const categoriesRef = useScrollAnimation();
  const groupsRef = useScrollAnimation();
  const featuresRef = useScrollAnimation();
  const ctaRef = useScrollAnimation();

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
      {isSignedIn && (
        <div className="fixed top-20 right-4 z-40">
          <DailyReward />
        </div>
      )}
      <main>
        <Hero />
        <HomeFeed />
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
      </main>
      <Footer />
      <AIchatbot />
    </div>
  );
};

export default Index;
