import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useUser, SignedIn, SignedOut, UserButton } from "@clerk/clerk-react";
import { useTranslation } from "react-i18next";
import { 
  Search, 
  Bell, 
  User, 
  Menu,
  BookOpen,
  Users,
  Trophy,
  Settings,
  Moon,
  Sun,
  Monitor,
  Target
} from "lucide-react";
import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";
import { useTheme } from "@/components/theme-provider";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

const Header = () => {
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const navigate = useNavigate();
  const { theme, setTheme } = useTheme();
  const { t } = useTranslation();

  return (
    <header className="sticky top-0 z-50 w-full border-b bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/60">
      <div className="container mx-auto px-4">
        <div className="flex h-16 items-center justify-between">
          {/* Logo */}
          <Link to="/" className="flex items-center gap-2 group">
            <motion.div 
              whileHover={{ rotate: 360 }}
              transition={{ duration: 0.5 }}
              className="w-8 h-8 bg-gradient-primary rounded-lg flex items-center justify-center"
            >
              <BookOpen className="w-5 h-5 text-white" />
            </motion.div>
            <span className="font-bold text-xl bg-gradient-primary bg-clip-text text-transparent group-hover:scale-105 transition-transform">
              IdeaHub+
            </span>
          </Link>
          
          {/* Navigation - Desktop */}
          <nav className="hidden md:flex items-center gap-2">
            <Link to="/">
              <Button variant="ghost" size="sm" className="hover:bg-primary/10 text-foreground dark:text-foreground font-semibold">
                Home
              </Button>
            </Link>
            <Link to="/explore">
              <Button variant="ghost" size="sm" className="hover:bg-primary/10 text-foreground dark:text-foreground font-semibold">
                Explore
              </Button>
            </Link>
            <Link to="/my-communities">
              <Button variant="ghost" size="sm" className="hover:bg-primary/10 text-foreground dark:text-foreground font-semibold">
                My Groups
              </Button>
            </Link>
            <Link to="/goals">
              <Button variant="ghost" size="sm" className="hover:bg-primary/10 text-foreground dark:text-foreground font-semibold">
                {t('header.goals')}
              </Button>
            </Link>
            <Link to="/tools">
              <Button variant="ghost" size="sm" className="hover:bg-primary/10 text-foreground dark:text-foreground font-semibold">
                AI Tools
              </Button>
            </Link>
            <Link to="/portal">
              <Button variant="ghost" size="sm" className="hover:bg-primary/10 text-foreground dark:text-foreground font-semibold">
                My Portal
              </Button>
            </Link>
          </nav>
          
          {/* Search */}
          <div className="hidden md:flex items-center bg-muted rounded-lg px-3 py-2 w-64 border border-border">
            <Search className="w-4 h-4 text-muted-foreground mr-2" />
            <input
              type="text"
              placeholder="Search interests, groups..."
              className="bg-transparent text-sm outline-none flex-1 text-foreground dark:text-foreground placeholder:text-muted-foreground"
            />
          </div>
          
          {/* Actions */}
          <div className="flex items-center gap-3">
            {/* Theme Toggle */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon" className="hover:scale-110 transition-transform">
                  {theme === "light" ? (
                    <Sun className="w-5 h-5" />
                  ) : theme === "dark" ? (
                    <Moon className="w-5 h-5" />
                  ) : (
                    <Monitor className="w-5 h-5" />
                  )}
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onClick={() => setTheme("light")}>
                  <Sun className="w-4 h-4 mr-2" />
                  Light
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => setTheme("dark")}>
                  <Moon className="w-4 h-4 mr-2" />
                  Dark
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => setTheme("system")}>
                  <Monitor className="w-4 h-4 mr-2" />
                  System
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            
            <SignedIn>
              {/* Notifications */}
              <motion.div whileHover={{ scale: 1.1 }} whileTap={{ scale: 0.95 }}>
                <Button variant="ghost" size="icon" className="relative">
                  <motion.div animate={{ rotate: [0, 10, -10, 0] }} transition={{ duration: 0.5, repeat: Infinity, repeatDelay: 3 }}>
                    <Bell className="w-5 h-5" />
                  </motion.div>
                  <motion.div
                    initial={{ scale: 0 }}
                    animate={{ scale: 1 }}
                    transition={{ type: "spring", stiffness: 500 }}
                  >
                    <Badge className="absolute -top-1 -right-1 w-5 h-5 p-0 flex items-center justify-center text-xs bg-destructive animate-pulse">
                      3
                    </Badge>
                  </motion.div>
                </Button>
              </motion.div>
              
              {/* User Button from Clerk */}
              <UserButton 
                appearance={{
                  elements: {
                    avatarBox: "w-10 h-10"
                  }
                }}
                userProfileMode="navigation"
                userProfileUrl="/profile"
              />
            </SignedIn>
            
            <SignedOut>
              {/* Login/Signup - Desktop */}
              <div className="hidden md:flex items-center gap-2">
                <Link to="/sign-in">
                  <Button variant="ghost" className="hover:scale-110 transition-transform text-foreground dark:text-foreground font-semibold">Login</Button>
                </Link>
                <Link to="/sign-up">
                  <Button className="hover:scale-110 transition-transform bg-primary hover:bg-primary/90 text-white font-bold shadow-md hover:shadow-glow">Sign Up</Button>
                </Link>
              </div>
            </SignedOut>
            
            {/* Mobile Menu */}
            <Button 
              variant="ghost" 
              size="icon" 
              className="md:hidden"
              onClick={() => setIsMenuOpen(!isMenuOpen)}
            >
              <Menu className="w-5 h-5" />
            </Button>
          </div>
        </div>
        
        {/* Mobile Menu */}
        <AnimatePresence>
          {isMenuOpen && (
            <motion.div 
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: "auto" }}
              exit={{ opacity: 0, height: 0 }}
              transition={{ duration: 0.3 }}
              className="md:hidden py-4 border-t overflow-hidden"
            >
              <nav className="space-y-2">
              <Link to="/" className="block">
                <Button variant="ghost" size="sm" className="w-full justify-start hover:bg-primary/10 text-foreground dark:text-foreground font-medium">
                  <BookOpen className="w-4 h-4 mr-2" />
                  Home
                </Button>
              </Link>
              <Link to="/explore" className="block">
                <Button variant="ghost" size="sm" className="w-full justify-start hover:bg-primary/10 text-foreground dark:text-foreground font-medium">
                  <BookOpen className="w-4 h-4 mr-2" />
                  Explore
                </Button>
              </Link>
              <Link to="/my-communities" className="block">
                <Button variant="ghost" size="sm" className="w-full justify-start hover:bg-primary/10 text-foreground dark:text-foreground font-medium">
                  <Users className="w-4 h-4 mr-2" />
                  My Groups
                </Button>
              </Link>
              <Link to="/goals" className="block">
                <Button variant="ghost" size="sm" className="w-full justify-start hover:bg-primary/10 text-foreground dark:text-foreground font-medium">
                  <Target className="w-4 h-4 mr-2" />
                  {t('header.goals')}
                </Button>
              </Link>
              <Link to="/portal" className="block">
                <Button variant="ghost" className="w-full justify-start">My Portal</Button>
              </Link>
              <Link to="/tools" className="block">
                <Button variant="ghost" size="sm" className="w-full justify-start hover:bg-primary/10 text-foreground dark:text-foreground font-medium">
                  <Trophy className="w-4 h-4 mr-2" />
                  AI Tools
                </Button>
              </Link>
              
              <SignedOut>
                <div className="flex items-center gap-2 pt-3 border-t">
                  <Link to="/sign-in" className="flex-1">
                    <Button variant="ghost" className="w-full text-foreground dark:text-foreground font-medium">Login</Button>
                  </Link>
                  <Link to="/sign-up" className="flex-1">
                    <Button className="w-full bg-primary hover:bg-primary/90 text-white font-bold">Sign Up</Button>
                  </Link>
                </div>
              </SignedOut>
            </nav>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </header>
  );
};

export default Header;