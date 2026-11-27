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
import { useUser } from "@clerk/clerk-react";
import { useScrollAnimation } from "@/hooks/useScrollAnimation";

const Index = () => {
  const { isSignedIn } = useUser();
  const categoriesRef = useScrollAnimation();
  const groupsRef = useScrollAnimation();
  const featuresRef = useScrollAnimation();
  const ctaRef = useScrollAnimation();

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
        <div 
          ref={categoriesRef.ref} 
          className={`transition-all duration-1000 ${categoriesRef.isVisible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-10'}`}
        >
          <InterestCategories />
        </div>
        <div 
          ref={groupsRef.ref} 
          className={`transition-all duration-1000 ${groupsRef.isVisible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-10'}`}
        >
          <StudyGroups />
        </div>
        <div 
          ref={featuresRef.ref} 
          className={`transition-all duration-1000 ${featuresRef.isVisible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-10'}`}
        >
          <Features />
        </div>
        <div 
          ref={ctaRef.ref} 
          className={`transition-all duration-1000 ${ctaRef.isVisible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-10'}`}
        >
          <CallToAction />
        </div>
      </main>
      <Footer />
      <AIchatbot />
    </div>
  );
};

export default Index;
