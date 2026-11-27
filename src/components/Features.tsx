import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Shield,
  MessageCircle,
  Trophy,
  BookOpen,
  Users,
  Bell,
  Target,
  Zap,
  Award,
} from "lucide-react";
import { motion } from "framer-motion";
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
    icon: MessageCircle,
    title: "Anonymous Sharing",
    description: "Share your thoughts and ideas without revealing personal contact details except email.",
    color: "bg-gradient-primary",
    href: "/anonymous",
  },
  {
    icon: Trophy,
    title: "Interactive Quizzes",
    description: "Test your knowledge with quizzes tailored to your interests and track your progress.",
    color: "bg-orange-500",
    href: "/quizzes",
  },
  {
    icon: BookOpen,
    title: "Study Materials",
    description: "Access curated educational content and resources for all grade levels and subjects.",
    color: "bg-purple-500",
    href: "/study-materials",
  },
  {
    icon: Target,
    title: "Goal Setting",
    description: "Set personal study goals and milestones related to your interests and track achievements.",
    color: "bg-pink-500",
    href: "/goals",
  },
  {
    icon: Bell,
    title: "Smart Notifications",
    description: "Get personalized content and reminders at times that work best for your schedule.",
    color: "bg-teal-500",
    href: "/notifications",
  },
  {
    icon: Award,
    title: "Earn Recognition",
    description: "Gain coins and badges by creating valuable content and helping other students learn.",
    color: "bg-yellow-500",
    href: "/achievements",
  },
  {
    icon: Zap,
    title: "Career Guidance",
    description: "Discover career paths, get live guidance sessions, and explore various professional fields.",
    color: "bg-red-500",
    href: "/career",
  },
];

const Features = () => {
  const navigate = useNavigate();

  return (
    <section className="py-20 bg-muted/30">
      <div className="container mx-auto px-4">
        <div className="text-center mb-16">
          <h2 className="text-4xl md:text-5xl font-bold mb-6 text-foreground">
            Everything You Need to
            <span className="bg-gradient-primary bg-clip-text text-transparent"> Succeed</span>
          </h2>
          <p className="text-xl text-muted-foreground max-w-3xl mx-auto">
            Our platform provides all the tools and features students need to discover their interests,
            connect with peers, and achieve their academic and personal goals.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
          {features.map((feature, index) => {
            const IconComponent = feature.icon;
            const go = () => navigate(feature.href);
            return (
              <motion.div
                key={feature.href}
                initial={{ opacity: 0, y: 30 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, margin: "-100px" }}
                transition={{ duration: 0.5, delay: index * 0.08 }}
                whileHover={{ y: -4 }}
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
                  className="group cursor-pointer h-full bg-card border-border transition-all duration-300 hover:shadow-elegant hover:border-primary/50 hover:ring-1 hover:ring-primary/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60"
                >
                  <CardHeader className="text-center">
                    <motion.div
                      whileHover={{ rotate: 360 }}
                      transition={{ duration: 0.6 }}
                      className={`w-16 h-16 mx-auto rounded-2xl ${feature.color} flex items-center justify-center mb-4 shadow-md group-hover:shadow-lg`}
                    >
                      <IconComponent className="w-8 h-8 text-white" />
                    </motion.div>
                    <CardTitle className="text-xl mb-2 group-hover:text-primary transition-colors">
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
