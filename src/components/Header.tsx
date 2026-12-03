import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Show, UserButton } from "@clerk/react";
import { useTranslation } from "react-i18next";
import {
  Search,
  Bell,
  Menu,
  BookOpen,
  Users,
  ArrowLeft,
  Settings,
  Target,
  Compass,
  MessageSquare,
  ListChecks,
} from "lucide-react";
import { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
import { useNotifications } from "@/hooks/useNotifications";
import { useUnreadDmCount } from "@/hooks/useDirectMessages";
import { useIsAdmin } from "@/hooks/useIsAdmin";
import { PWAInstallButton } from "@/components/PWAInstallButton";
import { BrandEmblem } from "@/components/BrandIcons";

const Header = () => {
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const { t } = useTranslation();
  const { unreadCount } = useNotifications();
  const unreadDmCount = useUnreadDmCount();
  const isAdmin = useIsAdmin();
  const shouldReduceMotion = useReducedMotion();

  const closeMenu = () => setIsMenuOpen(false);
  const navigate = useNavigate();
  const { pathname } = useLocation();
  // `idx` is the position in this app's history; 0 means there is nothing to go back to.
  const goBack = () => {
    if ((window.history.state?.idx ?? 0) > 0) navigate(-1);
    else navigate("/");
  };

  return (
    <header className="sticky top-0 z-50 w-full border-b bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/60">
      <div className="container mx-auto px-3 sm:px-4">
        <div className="flex h-16 items-center justify-between gap-2">
          {pathname !== "/" && (
            <Button variant="ghost" size="icon" onClick={goBack} aria-label="Go back" title="Go back" className="h-10 w-10 shrink-0">
              <ArrowLeft className="w-5 h-5" />
            </Button>
          )}

          {/* Logo */}
          <Link to="/" className="flex items-center gap-2 group shrink-0">
            <div className="w-8 h-8 shrink-0 bg-gradient-primary rounded-lg flex items-center justify-center shadow-xs">
              <BrandEmblem className="w-5 h-5 text-primary-foreground" />
            </div>
            <span className="font-bold text-lg sm:text-xl bg-gradient-primary bg-clip-text text-transparent whitespace-nowrap">
              IdeaHub+
            </span>
          </Link>

          {/* Navigation - Desktop */}
          <nav className="hidden md:flex items-center gap-0.5 lg:gap-1 shrink-0" aria-label="Main navigation">
            <Link to="/">
              <Button variant="ghost" size="sm" className="hover:bg-primary/10 text-foreground font-semibold px-2 lg:px-3 text-xs lg:text-sm whitespace-nowrap">
                Home
              </Button>
            </Link>
            <Link to="/explore">
              <Button variant="ghost" size="sm" className="hover:bg-primary/10 text-foreground font-semibold px-2 lg:px-3 text-xs lg:text-sm whitespace-nowrap">
                Explore
              </Button>
            </Link>
            <Link to="/my-communities">
              <Button variant="ghost" size="sm" className="hover:bg-primary/10 text-foreground font-semibold px-2 lg:px-3 text-xs lg:text-sm whitespace-nowrap">
                My Groups
              </Button>
            </Link>
            <Link to="/goals">
              <Button variant="ghost" size="sm" className="hover:bg-primary/10 text-foreground font-semibold px-2 lg:px-3 text-xs lg:text-sm whitespace-nowrap">
                {t("header.goals")}
              </Button>
            </Link>
            <Link to="/quizzes">
              <Button variant="ghost" size="sm" className="hover:bg-primary/10 text-foreground font-semibold px-2 lg:px-3 text-xs lg:text-sm whitespace-nowrap">
                Quizzes
              </Button>
            </Link>
            <Link to="/portal">
              <Button variant="ghost" size="sm" className="hover:bg-primary/10 text-foreground font-semibold px-2 lg:px-3 text-xs lg:text-sm whitespace-nowrap">
                My Portal
              </Button>
            </Link>
            {isAdmin && (
              <Link to="/admin">
                <Button variant="ghost" size="sm" className="hover:bg-primary/10 text-primary font-semibold px-2 lg:px-3 text-xs lg:text-sm whitespace-nowrap">
                  Admin
                </Button>
              </Link>
            )}
          </nav>

          {/* Search */}
          <form
            role="search"
            onSubmit={(e) => {
              e.preventDefault();
              const q = String(new FormData(e.currentTarget).get("q") ?? "").trim();
              navigate(q ? `/explore?q=${encodeURIComponent(q)}` : "/explore");
            }}
            className="hidden xl:flex items-center bg-muted rounded-lg px-3 py-2 w-56 border border-border shrink-0"
          >
            <Search className="w-4 h-4 text-muted-foreground mr-2 shrink-0" />
            <input
              type="search"
              name="q"
              aria-label="Search interests or groups"
              placeholder="Search interests, groups..."
              className="bg-transparent text-sm outline-none flex-1 min-w-0 text-foreground placeholder:text-muted-foreground"
            />
          </form>

          {/* Actions */}
          <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
            <PWAInstallButton className="hidden sm:inline-flex" />

            <Show when="signed-in">
              {/* Direct Messages (symbol-only quick button) */}
              <Link to="/messages" aria-label="Messages">
                <Button
                  variant="ghost"
                  size="icon"
                  className="relative h-10 w-10"
                  aria-label={
                    unreadDmCount > 0
                      ? `Messages (${unreadDmCount} unread)`
                      : "Messages"
                  }
                  title="Messages"
                >
                  <MessageSquare className="w-5 h-5" />
                  {unreadDmCount > 0 && (
                    <Badge className="absolute -top-1 -right-1 min-w-5 h-5 px-1 flex items-center justify-center text-xs bg-emerald-600 text-white hover:bg-emerald-600">
                      {unreadDmCount > 99 ? "99+" : unreadDmCount}
                    </Badge>
                  )}
                </Button>
              </Link>

              {/* Notifications */}
              <Link to="/notifications" aria-label="Notifications">
                <Button
                  variant="ghost"
                  size="icon"
                  className="relative h-10 w-10"
                  aria-label={
                    unreadCount > 0
                      ? `Notifications (${unreadCount} unread)`
                      : "Notifications"
                  }
                >
                  <Bell className="w-5 h-5" />
                  {unreadCount > 0 && (
                    <Badge className="absolute -top-1 -right-1 min-w-5 h-5 px-1 flex items-center justify-center text-xs bg-destructive">
                      {unreadCount > 99 ? "99+" : unreadCount}
                    </Badge>
                  )}
                </Button>
              </Link>

              {/* Settings (desktop quick link; on mobile it lives inside menu) */}
              <Link to="/settings" aria-label="Settings" className="hidden sm:inline-flex">
                <Button variant="ghost" size="icon" aria-label="Settings" className="h-10 w-10">
                  <Settings className="w-5 h-5" />
                </Button>
              </Link>

              {/* User Button from Clerk */}
              <UserButton
                appearance={{
                  elements: {
                    avatarBox: "w-9 h-9 sm:w-10 sm:h-10",
                  },
                }}
                userProfileMode="navigation"
                userProfileUrl="/profile"
              />
            </Show>

            <Show when="signed-out">
              {/* Login/Signup - Desktop */}
              <div className="hidden md:flex items-center gap-2">
                <Link to="/sign-in">
                  <Button variant="ghost" className="text-foreground font-semibold">
                    Login
                  </Button>
                </Link>
                <Link to="/sign-up">
                  <Button className="bg-primary hover:bg-primary/90 text-primary-foreground font-semibold shadow-sm">
                    Sign Up
                  </Button>
                </Link>
              </div>
            </Show>

            {/* Mobile Menu */}
            <Button
              variant="ghost"
              size="icon"
              className="md:hidden h-10 w-10"
              aria-label={isMenuOpen ? "Close menu" : "Open menu"}
              aria-expanded={isMenuOpen}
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
              initial={shouldReduceMotion ? false : { opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: "auto" }}
              exit={shouldReduceMotion ? undefined : { opacity: 0, height: 0 }}
              transition={{ duration: shouldReduceMotion ? 0 : 0.2 }}
              className="md:hidden py-4 border-t overflow-hidden"
            >
              <nav className="space-y-1.5" aria-label="Mobile navigation">
                <Link to="/" className="block" onClick={closeMenu}>
                  <Button variant="ghost" size="sm" className="w-full justify-start min-h-[44px] font-medium">
                    <BookOpen className="w-4 h-4 mr-2" />
                    Home
                  </Button>
                </Link>
                <Link to="/explore" className="block" onClick={closeMenu}>
                  <Button variant="ghost" size="sm" className="w-full justify-start min-h-[44px] font-medium">
                    <Compass className="w-4 h-4 mr-2" />
                    Explore
                  </Button>
                </Link>
                <Link to="/my-communities" className="block" onClick={closeMenu}>
                  <Button variant="ghost" size="sm" className="w-full justify-start min-h-[44px] font-medium">
                    <Users className="w-4 h-4 mr-2" />
                    My Groups
                  </Button>
                </Link>
                <Link to="/goals" className="block" onClick={closeMenu}>
                  <Button variant="ghost" size="sm" className="w-full justify-start min-h-[44px] font-medium">
                    <Target className="w-4 h-4 mr-2" />
                    {t("header.goals")}
                  </Button>
                </Link>
                <Link to="/quizzes" className="block" onClick={closeMenu}>
                  <Button variant="ghost" size="sm" className="w-full justify-start min-h-[44px] font-medium">
                    <ListChecks className="w-4 h-4 mr-2" />
                    Quizzes
                  </Button>
                </Link>
                <Link to="/portal" className="block" onClick={closeMenu}>
                  <Button variant="ghost" size="sm" className="w-full justify-start min-h-[44px] font-medium">
                    My Portal
                  </Button>
                </Link>
                {isAdmin && (
                  <Link to="/admin" className="block" onClick={closeMenu}>
                    <Button variant="ghost" size="sm" className="w-full justify-start min-h-[44px] font-medium text-primary">
                      Admin
                    </Button>
                  </Link>
                )}
                <Show when="signed-in">
                  <Link to="/notifications" className="block" onClick={closeMenu}>
                    <Button variant="ghost" size="sm" className="w-full justify-start min-h-[44px] font-medium">
                      <Bell className="w-4 h-4 mr-2" />
                      Notifications
                      {unreadCount > 0 && (
                        <Badge className="ml-auto bg-destructive text-destructive-foreground">
                          {unreadCount}
                        </Badge>
                      )}
                    </Button>
                  </Link>
                  <Link to="/settings" className="block" onClick={closeMenu}>
                    <Button variant="ghost" size="sm" className="w-full justify-start min-h-[44px] font-medium">
                      <Settings className="w-4 h-4 mr-2" />
                      Settings
                    </Button>
                  </Link>
                </Show>

                <Show when="signed-out">
                  <div className="flex flex-wrap items-center gap-2 pt-3 border-t">
                    <Link to="/sign-in" className="flex-1 min-w-[120px]" onClick={closeMenu}>
                      <Button variant="ghost" className="w-full min-h-[44px] font-medium">
                        Login
                      </Button>
                    </Link>
                    <Link to="/sign-up" className="flex-1 min-w-[120px]" onClick={closeMenu}>
                      <Button className="w-full min-h-[44px] bg-primary hover:bg-primary/90 text-primary-foreground font-semibold">
                        Sign Up
                      </Button>
                    </Link>
                  </div>
                </Show>
                <div className="pt-1">
                  <PWAInstallButton variant="outline" fullWidth />
                </div>
              </nav>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </header>
  );
};

export default Header;