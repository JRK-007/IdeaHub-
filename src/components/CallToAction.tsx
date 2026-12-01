import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ArrowRight, BookOpen, Compass, Target, Users } from "lucide-react";
import { Link } from "react-router-dom";
import { motion, useReducedMotion } from "framer-motion";
import { useUser } from "@clerk/react";

const CallToAction = () => {
  const { isSignedIn } = useUser();
  const shouldReduceMotion = useReducedMotion();

  return (
    <section className="py-20 bg-muted/40 border-t border-border text-foreground relative">
      <div className="container mx-auto px-4">
        <div className="max-w-4xl mx-auto text-center">
          <p className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.16em] text-primary border border-border bg-card rounded-md px-3.5 py-1.5 mb-6">
            <BookOpen className="w-3.5 h-3.5" />
            Learn, practise and grow together
          </p>

          <motion.h2
            initial={shouldReduceMotion ? false : { opacity: 0, y: 10 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ duration: 0.25 }}
            className="text-3xl sm:text-4xl md:text-5xl font-bold mb-5 leading-tight text-foreground"
          >
            Ready to Discover Your{" "}
            <span className="text-primary">True Potential?</span>
          </motion.h2>

          <p className="text-lg sm:text-xl text-muted-foreground mb-12 max-w-2xl mx-auto leading-relaxed">
            Start your journey today. Connect with like-minded peers, explore your interests,
            and build the skills that will shape your future.
          </p>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-5 mb-12 text-left">
            <Card className="bg-card border-border p-6 h-full hover:border-primary/40 transition-colors">
              <div className="w-10 h-10 rounded-lg bg-accent text-accent-foreground flex items-center justify-center mb-4">
                <Users className="w-5 h-5" />
              </div>
              <div className="font-semibold text-foreground mb-1.5">Join Communities</div>
              <p className="text-sm text-muted-foreground leading-relaxed">
                Connect with students and mentors who share your academic interests.
              </p>
            </Card>

            <Card className="bg-card border-border p-6 h-full hover:border-primary/40 transition-colors">
              <div className="w-10 h-10 rounded-lg bg-accent text-accent-foreground flex items-center justify-center mb-4">
                <Target className="w-5 h-5" />
              </div>
              <div className="font-semibold text-foreground mb-1.5">Set Clear Goals</div>
              <p className="text-sm text-muted-foreground leading-relaxed">
                Track weekly milestones, study blocks, and skill progress steadily.
              </p>
            </Card>

            <Card className="bg-card border-border p-6 h-full hover:border-primary/40 transition-colors">
              <div className="w-10 h-10 rounded-lg bg-accent text-accent-foreground flex items-center justify-center mb-4">
                <Compass className="w-5 h-5" />
              </div>
              <div className="font-semibold text-foreground mb-1.5">Prepare With Focus</div>
              <p className="text-sm text-muted-foreground leading-relaxed">
                Practise quizzes, career roadmaps, and resume checks in one calm workspace.
              </p>
            </Card>
          </div>

          <div className="flex flex-col sm:flex-row gap-3 justify-center">
            <Link to={isSignedIn ? "/portal" : "/sign-up"}>
              <Button size="lg" className="w-full sm:w-auto px-8 h-12 font-semibold gap-2">
                {isSignedIn ? "Open My Portal" : "Get Started Free"}
                <ArrowRight className="w-4 h-4" />
              </Button>
            </Link>
            <Link to="/explore">
              <Button variant="outline" size="lg" className="w-full sm:w-auto px-8 h-12 font-semibold bg-card">
                Explore Communities
              </Button>
            </Link>
          </div>

          <p className="text-sm text-muted-foreground mt-6">
            Free for learners • Private controls • Safe &amp; moderated
          </p>
        </div>
      </div>
    </section>
  );
};

export default CallToAction;