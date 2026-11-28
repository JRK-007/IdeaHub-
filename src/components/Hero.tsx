import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Users, BookOpen, Target, MessageCircle } from "lucide-react";
import { Link } from "react-router-dom";
import heroImage from "@/assets/hero-students.jpg";
import { motion } from "framer-motion";
import { useUser } from "@clerk/clerk-react";

const Hero = () => {
  const { isSignedIn } = useUser();
  const joinHref = isSignedIn ? "/explore" : "/sign-up";
  return (
    <section className="relative min-h-screen flex items-center justify-center overflow-hidden">
      {/* Background Image with Overlay */}
      <div className="absolute inset-0 z-0">
        <img 
          src={heroImage} 
          alt="Students collaborating and sharing ideas" 
          className="w-full h-full object-cover"
        />
        <div className="absolute inset-0 bg-[image:var(--hero-overlay)]"></div>
      </div>
      
      {/* Content */}
      <div className="relative z-10 container mx-auto px-4 py-16 text-center">
        <motion.h1 
          initial={{ opacity: 0, y: 30 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.8, ease: "easeOut" }}
          className="text-4xl sm:text-5xl md:text-7xl font-bold mb-6 leading-tight"
        >
          <span className="text-white drop-shadow-[0_4px_12px_rgba(0,0,0,0.8)]">Discover Your</span>
          <motion.span 
            initial={{ opacity: 0, scale: 0.8 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.8, delay: 0.3 }}
            className="block bg-gradient-to-r from-yellow-300 via-orange-300 to-yellow-400 bg-clip-text text-transparent drop-shadow-[0_4px_16px_rgba(255,204,0,0.8)]"
          >
            Passion
          </motion.span>
        </motion.h1>
        
        <motion.p 
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.8, delay: 0.4 }}
          className="text-lg sm:text-xl md:text-2xl mb-8 max-w-3xl mx-auto leading-relaxed text-white font-semibold drop-shadow-[0_4px_12px_rgba(0,0,0,0.8)]"
        >
          Connect with like-minded students, explore your interests, join study groups, 
          and unlock your potential in a safe, supportive community.
        </motion.p>
        
        <motion.div 
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.8, delay: 0.6 }}
          className="flex flex-col sm:flex-row gap-3 sm:gap-4 justify-center mb-12"
        >
          <Link to={joinHref} className="w-full sm:w-auto">
            <Button size="lg" className="w-full sm:w-auto text-base sm:text-lg px-6 py-5 sm:px-8 sm:py-6 bg-primary hover:bg-primary/90 text-white font-bold shadow-[0_8px_30px_rgba(255,102,51,0.4)] hover:shadow-[0_12px_40px_rgba(255,102,51,0.6)] hover-lift hover:scale-105 transition-all">
              <Users className="mr-2 w-5 h-5 text-white shrink-0" />
              {isSignedIn ? "Explore Communities" : "Join Community"}
            </Button>
          </Link>
          <Link to="/explore" className="w-full sm:w-auto">
            <Button size="lg" className="w-full sm:w-auto text-base sm:text-lg px-6 py-5 sm:px-8 sm:py-6 bg-white/95 hover:bg-white text-black font-bold border-2 border-white shadow-[0_8px_30px_rgba(255,255,255,0.3)] hover:shadow-[0_12px_40px_rgba(255,255,255,0.5)] hover-lift hover:scale-105 transition-all dark:bg-white dark:hover:bg-white/90 dark:text-black">
              <BookOpen className="mr-2 w-5 h-5 text-black dark:text-black shrink-0" />
              Explore Interests
            </Button>
          </Link>
        </motion.div>
        
        {/* Stats Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 max-w-4xl mx-auto">
          <motion.div
            initial={{ opacity: 0, scale: 0.8, y: 20 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            transition={{ duration: 0.6, delay: 0.8 }}
          >
            <Card className="glass-card card-3d floating-3d p-6 text-center hover:scale-105 transition-transform cursor-pointer bg-white/20 backdrop-blur-md border-white/30">
              <Target className="w-8 h-8 mx-auto mb-3 text-yellow-300 drop-shadow-[0_2px_4px_rgba(0,0,0,0.3)]" />
              <div className="text-2xl font-bold text-white">10K+</div>
              <div className="text-sm text-white/90 font-semibold">Active Students</div>
            </Card>
          </motion.div>
          
          <motion.div
            initial={{ opacity: 0, scale: 0.8, y: 20 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            transition={{ duration: 0.6, delay: 1 }}
          >
            <Card className="glass-card card-3d floating-3d p-6 text-center hover:scale-105 transition-transform cursor-pointer bg-white/20 backdrop-blur-md border-white/30" style={{ animationDelay: '0.5s' }}>
              <Users className="w-8 h-8 mx-auto mb-3 text-green-300 drop-shadow-[0_2px_4px_rgba(0,0,0,0.3)]" />
              <div className="text-2xl font-bold text-white">500+</div>
              <div className="text-sm text-white/90 font-semibold">Study Groups</div>
            </Card>
          </motion.div>
          
          <motion.div
            initial={{ opacity: 0, scale: 0.8, y: 20 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            transition={{ duration: 0.6, delay: 1.2 }}
          >
            <Card className="glass-card card-3d floating-3d p-6 text-center hover:scale-105 transition-transform cursor-pointer bg-white/20 backdrop-blur-md border-white/30" style={{ animationDelay: '1s' }}>
              <MessageCircle className="w-8 h-8 mx-auto mb-3 text-blue-300 drop-shadow-[0_2px_4px_rgba(0,0,0,0.3)]" />
              <div className="text-2xl font-bold text-white">50+</div>
              <div className="text-sm text-white/90 font-semibold">Interest Categories</div>
            </Card>
          </motion.div>
        </div>
      </div>
    </section>
  );
};

export default Hero;