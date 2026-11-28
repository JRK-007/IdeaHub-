import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { 
  BookOpen, 
  Mail, 
  Phone, 
  MapPin,
  Facebook,
  Twitter,
  Instagram,
  Youtube,
  Linkedin,
  Globe
} from "lucide-react";
import { motion } from "framer-motion";
import { Link } from "react-router-dom";
import LogoLoop from "./LogoLoop";

const Footer = () => {
  return (
    <motion.footer 
      initial={{ opacity: 0 }}
      whileInView={{ opacity: 1 }}
      viewport={{ once: true }}
      transition={{ duration: 0.6 }}
      className="bg-foreground text-background"
    >
      <div className="container mx-auto px-4 py-16">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-8">
          {/* Brand Section */}
          <div className="space-y-4">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 bg-gradient-primary rounded-lg flex items-center justify-center">
                <BookOpen className="w-5 h-5 text-white" />
              </div>
              <span className="font-bold text-xl">IdeaHub+</span>
            </div>
            <p className="text-sm text-muted-foreground">
              Empowering students to discover their passions, connect with peers, 
              and build the future through collaborative learning.
            </p>
            <div className="flex space-x-3">
              <Button variant="ghost" size="icon" className="text-background hover:text-primary hover:scale-110 transition-all">
                <Facebook className="w-4 h-4" />
              </Button>
              <Button variant="ghost" size="icon" className="text-background hover:text-primary hover:scale-110 transition-all">
                <Twitter className="w-4 h-4" />
              </Button>
              <Button variant="ghost" size="icon" className="text-background hover:text-primary hover:scale-110 transition-all">
                <Instagram className="w-4 h-4" />
              </Button>
              <Button variant="ghost" size="icon" className="text-background hover:text-primary hover:scale-110 transition-all">
                <Youtube className="w-4 h-4" />
              </Button>
            </div>
          </div>
          
          {/* Quick Links */}
          <div className="space-y-4">
            <h3 className="font-semibold text-lg">Quick Links</h3>
            <nav className="space-y-2">
              <Link to="/explore" className="block text-sm text-muted-foreground hover:text-primary transition-colors">
                Explore Interests
              </Link>
              <Link to="/my-communities" className="block text-sm text-muted-foreground hover:text-primary transition-colors">
                Study Groups
              </Link>
              <Link to="/study-materials" className="block text-sm text-muted-foreground hover:text-primary transition-colors">
                Study Materials
              </Link>
              <Link to="/career" className="block text-sm text-muted-foreground hover:text-primary transition-colors">
                Career Guidance
              </Link>
              <Link to="/goals" className="block text-sm text-muted-foreground hover:text-primary transition-colors">
                Quizzes &amp; Goals
              </Link>
            </nav>
          </div>
          
          {/* Support */}
          <div className="space-y-4">
            <h3 className="font-semibold text-lg">Support</h3>
            <nav className="space-y-2">
              <Link to="/safe-community" className="block text-sm text-muted-foreground hover:text-primary transition-colors">
                Terms &amp; Safety Guidelines
              </Link>
              <Link to="/privacy" className="block text-sm text-muted-foreground hover:text-primary transition-colors">
                Privacy Policy
              </Link>
              <Link to="/delete-account" className="block text-sm text-muted-foreground hover:text-primary transition-colors">
                Delete Account
              </Link>
              <Link to="/settings" className="block text-sm text-muted-foreground hover:text-primary transition-colors">
                Account Settings
              </Link>
              <Link to="/about-founders" className="block text-sm text-muted-foreground hover:text-primary transition-colors font-medium">
                About the Founder
              </Link>
            </nav>
          </div>
          
          {/* Newsletter */}
          <div className="space-y-4">
            <h3 className="font-semibold text-lg">Stay Updated</h3>
            <p className="text-sm text-muted-foreground">
              Get the latest updates on new features, study materials, and community events.
            </p>
            <div className="space-y-2">
              <Input 
                type="email" 
                placeholder="Enter your email"
                className="bg-background text-foreground"
              />
              <Button variant="glow" className="w-full hover-lift hover:scale-105 transition-all">
                Subscribe
              </Button>
            </div>
          </div>
        </div>
        
        {/* Founder's Social Links Loop */}
        <div className="border-t border-muted mt-12 pt-8 mb-8">
          <div className="text-center mb-6">
            <h3 className="font-semibold text-lg mb-2">Connect with the Founder</h3>
            <p className="text-sm text-muted-foreground">Follow Rahul Krishna J's journey</p>
          </div>
          <LogoLoop
            logos={[
              {
                node: <Mail className="w-6 h-6" />,
                href: "mailto:rahulkrishnaj@zohomail.in",
                title: "Email",
                ariaLabel: "Email Rahul Krishna J"
              },
              {
                node: <Globe className="w-6 h-6" />,
                href: "https://jrk-007.github.io/myportfolio/",
                title: "Portfolio",
                ariaLabel: "Visit Portfolio"
              },
              {
                node: <Linkedin className="w-6 h-6" />,
                href: "https://linkedin.com/in/rahul-krishna-j",
                title: "LinkedIn",
                ariaLabel: "Connect on LinkedIn"
              },
              {
                node: <Twitter className="w-6 h-6" />,
                href: "https://x.com/JRK__007",
                title: "Twitter/X",
                ariaLabel: "Follow on X"
              },
              {
                node: <Instagram className="w-6 h-6" />,
                href: "https://www.instagram.com/jrk007_/",
                title: "Instagram",
                ariaLabel: "Follow on Instagram"
              },
              {
                node: <BookOpen className="w-6 h-6" />,
                href: "https://rkandblogs.blogspot.com",
                title: "Blog",
                ariaLabel: "Read Blog"
              }
            ]}
            speed={50}
            direction="left"
            logoHeight={32}
            gap={48}
            pauseOnHover={true}
            scaleOnHover={true}
            fadeOut={true}
            ariaLabel="Founder's social media links"
          />
        </div>

        {/* Bottom Section */}
        <div className="border-t border-muted pt-8">
          <div className="flex flex-col md:flex-row justify-between items-center gap-4 text-center md:text-left">
            <div className="text-sm text-muted-foreground">
              © 2024 IdeaHub+. All rights reserved. Made with ❤️ for students worldwide.
            </div>
            <div className="flex flex-wrap items-center justify-center md:justify-end gap-4 sm:gap-6 text-sm text-muted-foreground">
              <a
                href="mailto:ideahubplus@zohomail.in"
                className="flex items-center gap-2 hover:text-primary transition-colors break-all"
              >
                <Mail className="w-4 h-4 shrink-0" />
                ideahubplus@zohomail.in
              </a>
              <div className="flex items-center gap-2 shrink-0">
                <Phone className="w-4 h-4 shrink-0" />
                +1 (555) 123-4567
              </div>
            </div>
          </div>
        </div>
      </div>
    </motion.footer>
  );
};

export default Footer;