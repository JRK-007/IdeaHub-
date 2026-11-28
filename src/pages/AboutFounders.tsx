import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Mail, Linkedin, Twitter, Globe, BookOpen, Instagram, ArrowLeft } from "lucide-react";
import { Link } from "react-router-dom";
import Header from "@/components/Header";
import Footer from "@/components/Footer";
import Background3D from "@/components/Background3D";
import { motion } from "framer-motion";

const AboutFounders = () => {
  return (
    <div className="min-h-screen relative bg-background">
      <Background3D />
      <Header />
      
      <main className="container mx-auto px-4 py-8">
        <Link to="/">
          <Button variant="ghost" className="mb-6 hover:scale-105 transition-transform">
            <ArrowLeft className="w-4 h-4 mr-2" />
            Back to Home
          </Button>
        </Link>

        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5 }}
          className="max-w-4xl mx-auto"
        >
          <div className="text-center mb-12">
            <h1 className="text-4xl font-bold mb-4 bg-gradient-primary bg-clip-text text-transparent">
              About the Founder
            </h1>
            <p className="text-muted-foreground text-lg">
              Meet the visionary behind IdeaHub+
            </p>
          </div>

          <Card className="p-5 sm:p-8 bg-card/50 backdrop-blur-sm border-border/50 hover:shadow-glow transition-all duration-500">
            <div className="flex flex-col md:flex-row gap-6 sm:gap-8 items-center">
              <div className="w-32 h-32 sm:w-48 sm:h-48 rounded-full overflow-hidden border-4 border-primary shadow-glow flex-shrink-0">
                <div className="w-full h-full bg-gradient-primary flex items-center justify-center">
                  <span className="text-4xl sm:text-6xl font-bold text-primary-foreground">RK</span>
                </div>
              </div>

              <div className="flex-1 min-w-0 text-center md:text-left">
                <h2 className="text-2xl sm:text-3xl font-bold mb-2 text-foreground">Rahul Krishna J</h2>
                <p className="text-primary font-semibold mb-4">Founder & CEO</p>
                
                <p className="text-muted-foreground mb-4 leading-relaxed">
                  🎓 Third-year Electronics & Communication Engineering student with a deep curiosity for solving real-world problems through technology.
                </p>

                <div className="text-muted-foreground mb-4 leading-relaxed">
                  <p className="font-semibold mb-2 text-foreground">Currently exploring:</p>
                  <ul className="space-y-1 sm:ml-4 text-left">
                    <li>• 🧠 AI & Generative AI (Azure, Prompt Engineering)</li>
                    <li>• 💻 VLSI & Digital System Design</li>
                    <li>• 🌐 Full-Stack Web Development</li>
                    <li>• 📊 Digital Marketing</li>
                    <li>• ✍️ Blogging & Content Creation</li>
                  </ul>
                </div>

                <div className="text-muted-foreground mb-6 leading-relaxed">
                  <p className="font-semibold mb-2 text-foreground">🎯 Key Areas of Interest:</p>
                  <ul className="space-y-1 sm:ml-4 text-left">
                    <li>• Defense Technologies</li>
                    <li>• VLSI</li>
                    <li>• Analog Mixed-Signal Circuit Design</li>
                    <li>• AI & ML</li>
                  </ul>
                </div>

                <p className="text-muted-foreground mb-6 italic">
                  📚 Always learning | 💡 Innovation-driven | 🤝 Open to collaboration
                </p>

                <div className="flex flex-wrap gap-3 justify-center md:justify-start">
                  <Button
                    asChild
                    variant="outline"
                    size="icon"
                    className="hover:scale-110 transition-transform duration-300 hover:border-primary hover:text-primary"
                  >
                    <a href="mailto:rahulkrishnaj@zohomail.in" title="Email" aria-label="Email Rahul Krishna J">
                      <Mail className="w-5 h-5" />
                    </a>
                  </Button>
                  <Button
                    asChild
                    variant="outline"
                    size="icon"
                    className="sparkle-hover hover:scale-110 transition-transform duration-300 hover:border-primary hover:text-primary"
                  >
                    <a href="https://jrk-007.github.io/myportfolio/" target="_blank" rel="noopener noreferrer" title="Portfolio" aria-label="Visit Portfolio">
                      <Globe className="w-5 h-5" />
                    </a>
                  </Button>
                  <Button
                    asChild
                    variant="outline"
                    size="icon"
                    className="hover:scale-110 transition-transform duration-300 hover:border-primary hover:text-primary"
                  >
                    <a href="https://linkedin.com/in/rahul-krishna-j" target="_blank" rel="noopener noreferrer" title="LinkedIn" aria-label="Connect on LinkedIn">
                      <Linkedin className="w-5 h-5" />
                    </a>
                  </Button>
                  <Button
                    asChild
                    variant="outline"
                    size="icon"
                    className="sparkle-hover hover:scale-110 transition-transform duration-300 hover:border-primary hover:text-primary"
                  >
                    <a href="https://x.com/JRK__007" target="_blank" rel="noopener noreferrer" title="Twitter/X" aria-label="Follow on X">
                      <Twitter className="w-5 h-5" />
                    </a>
                  </Button>
                  <Button
                    asChild
                    variant="outline"
                    size="icon"
                    className="sparkle-hover hover:scale-110 transition-transform duration-300 hover:border-primary hover:text-primary"
                  >
                    <a href="https://rkandblogs.blogspot.com" target="_blank" rel="noopener noreferrer" title="Blog" aria-label="Read Blog">
                      <BookOpen className="w-5 h-5" />
                    </a>
                  </Button>
                  <Button
                    asChild
                    variant="outline"
                    size="icon"
                    className="sparkle-hover hover:scale-110 transition-transform duration-300 hover:border-primary hover:text-primary"
                  >
                    <a href="https://www.instagram.com/jrk007_/" target="_blank" rel="noopener noreferrer" title="Instagram" aria-label="Follow on Instagram">
                      <Instagram className="w-5 h-5" />
                    </a>
                  </Button>
                </div>
              </div>
            </div>
          </Card>

          <div className="grid md:grid-cols-3 gap-6 mt-8">
            <Card className="p-6 text-center bg-card/50 backdrop-blur-sm border-border/50 hover:shadow-glow transition-all duration-300">
              <div className="text-4xl font-bold text-primary mb-2">10K+</div>
              <div className="text-muted-foreground">Students Empowered</div>
            </Card>
            <Card className="p-6 text-center bg-card/50 backdrop-blur-sm border-border/50 hover:shadow-glow transition-all duration-300">
              <div className="text-4xl font-bold text-primary mb-2">500+</div>
              <div className="text-muted-foreground">Communities Created</div>
            </Card>
            <Card className="p-6 text-center bg-card/50 backdrop-blur-sm border-border/50 hover:shadow-glow transition-all duration-300">
              <div className="text-4xl font-bold text-primary mb-2">50+</div>
              <div className="text-muted-foreground">Interest Categories</div>
            </Card>
          </div>
        </motion.div>
      </main>

      <Footer />
    </div>
  );
};

export default AboutFounders;