import { ReactNode } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ChevronLeft, ChevronRight, Home } from "lucide-react";
import { Button } from "@/components/ui/button";
import { motion } from "framer-motion";

type Crumb = { label: string; to?: string };

export function PageScaffold({
  title,
  description,
  breadcrumbs = [],
  children,
  actions,
}: {
  title: string;
  description?: string;
  breadcrumbs?: Crumb[];
  children: ReactNode;
  actions?: ReactNode;
}) {
  const navigate = useNavigate();
  return (
    <div className="min-h-screen bg-background text-foreground">
      <div className="container mx-auto px-4 py-8 max-w-6xl">
        <nav className="flex items-center gap-1 text-sm text-muted-foreground mb-4 flex-wrap">
          <Link to="/" className="hover:text-foreground inline-flex items-center gap-1">
            <Home className="h-3.5 w-3.5" /> Home
          </Link>
          {breadcrumbs.map((c, i) => (
            <span key={i} className="inline-flex items-center gap-1">
              <ChevronRight className="h-3.5 w-3.5" />
              {c.to ? (
                <Link to={c.to} className="hover:text-foreground">{c.label}</Link>
              ) : (
                <span className="text-foreground">{c.label}</span>
              )}
            </span>
          ))}
        </nav>

        <div className="flex items-start justify-between gap-4 mb-6 flex-wrap">
          <div>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => navigate(-1)}
              className="mb-2 -ml-2 text-muted-foreground hover:text-foreground"
            >
              <ChevronLeft className="h-4 w-4 mr-1" /> Back
            </Button>
            <motion.h1
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.3 }}
              className="text-3xl md:text-4xl font-bold tracking-tight"
            >
              {title}
            </motion.h1>
            {description && (
              <p className="text-muted-foreground mt-2 max-w-2xl">{description}</p>
            )}
          </div>
          {actions}
        </div>

        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, delay: 0.05 }}
        >
          {children}
        </motion.div>
      </div>
    </div>
  );
}

export function PlaceholderGrid({
  items,
}: {
  items: { title: string; description?: string }[];
}) {
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
      {items.map((it, i) => (
        <div
          key={i}
          className="rounded-xl border border-border/60 bg-card/50 p-5 hover:border-primary/40 hover:shadow-md transition-all"
        >
          <h3 className="font-semibold mb-1">{it.title}</h3>
          {it.description && (
            <p className="text-sm text-muted-foreground">{it.description}</p>
          )}
          <div className="mt-3 text-xs text-muted-foreground/70">Coming soon</div>
        </div>
      ))}
    </div>
  );
}
