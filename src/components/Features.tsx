import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Shield,
  Trophy,
  BookOpen,
  Users,
  Bell,
  Target,
  Zap,
  Award,
} from "lucide-react";
import { motion, useReducedMotion } from "framer-motion";
import { useNavigate } from "react-router-dom";

const features = [
  {
    icon: Shield,
    title: "Safe Environment",
    description: "Connect with verified students in a secure, moderated community where privacy is protected.",
    color: "bg-gradient-success",
    href: "/safe-community",
  },
  {
    icon: Users,
    title: "Interest-Based Groups",
    description: "Form study groups with students who share your passions and academic interests.",
    color: "bg-gradient-info",
    href: "/communities",
  },
  {
    icon: Trophy,
    title: "Interactive Quizzes",
    description: "Test your knowledge with quizzes tailored to your interests and track your progress.",
    color: "bg-orange-600",
    href: "/quizzes",
  },
  {
    icon: BookOpen,
    title: "Study Materials",
    description: "Access curated educational content and resources for all grade levels and subjects.",
    color: "bg-purple-600",
    href: "/study-materials",
  },
  {
    icon: Target,
    title: "Goal Setting",
    description: "Set personal study goals and milestones related to your interests and track achievements.",
    color: "bg-pink-600",
    href: "/goals",
  },
  {
    icon: Bell,
    title: "Smart Notifications",
    description: "Get personalized content and reminders at times that work best for your schedule.",
    color: "bg-teal-600",
    href: "/notifications",
  },
  {
    icon: Award,
    title: "Earn Recognition",
    description: "Gain coins and badges by creating valuable content and helping other students learn.",
    color: "bg-amber-600",
    href: "/achievements",
  },
  {
    icon: Zap,
    title: "Career Guidance",
    description: "Discover career paths, get structured roadmaps, and practise role-specific questions.",
    color: "bg-rose-600",
    href: "/career",
  },
];

const Features = () => {
  const navigate = useNavigate();
  const shouldReduceMotion = useReducedMotion();

  return (
    <section className="py-20 bg-muted/30">
      <div className="container mx-auto px-4">
        <div className="text-center mb-14">
          <h2 className="text-3xl sm:text-4xl md:text-5xl font-bold mb-4 text-foreground">
            Everything You Need to{" "}
            <span className="text-primary">Succeed</span>
          </h2>
          <p className="text-lg sm:text-xl text-muted-foreground max-w-3xl mx-auto">
            Our platform provides all the tools and features students need to discover their interests,
            connect with peers, and achieve their academic and personal goals.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 sm:gap-8">
          {features.map((feature, index) => {
            const IconComponent = feature.icon;
            const go = () => navigate(feature.href);
            return (
              <motion.div
                key={feature.href}
                initial={shouldReduceMotion ? false : { opacity: 0, y: 12 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, margin: "-80px" }}
                transition={{
                  duration: 0.25,
                  delay: shouldReduceMotion ? 0 : Math.min(index * 0.03, 0.18),
                }}
              >
                <Card
                  role="link"
                  tabIndex={0}
                  aria-label={`${feature.title} — open page`}
                  onClick={go}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      go();
                    }
                  }}
                  className="group cursor-pointer h-full bg-card border-border transition-colors duration-200 hover:shadow-card hover:border-primary/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60"
                >
                  <CardHeader className="text-center">
                    <div
                      className={`w-14 h-14 mx-auto rounded-xl ${feature.color} flex items-center justify-center mb-3 shadow-sm`}
                    >
                      <IconComponent className="w-7 h-7 text-white" />
                    </div>
                    <CardTitle className="text-xl mb-1 group-hover:text-primary transition-colors">
                      {feature.title}
                    </CardTitle>
                  </CardHeader>
                  <CardContent>
                    <CardDescription className="text-center text-base leading-relaxed">
                      {feature.description}
                    </CardDescription>
                  </CardContent>
                </Card>
              </motion.div>
            );
          })}
        </div>
      </div>
    </section>
  );
};

export default Features;
