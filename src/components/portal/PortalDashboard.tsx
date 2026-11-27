import { Link } from "react-router-dom";
import { motion } from "framer-motion";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Skeleton } from "@/components/ui/skeleton";
import { BadgeCheck, Lock, ShieldAlert, ArrowRight } from "lucide-react";
import { usePortalAccess } from "@/hooks/usePortalAccess";
import type { PortalLink } from "@/lib/portals";

const LinkCard = ({ item, locked }: { item: PortalLink; locked: boolean }) => {
  const Icon = item.icon;
  const body = (
    <Card
      className={`h-full transition-all border-border/60 ${
        locked ? "opacity-60" : "hover:border-primary/50 hover:shadow-lg hover:-translate-y-0.5"
      }`}
    >
      <CardHeader className="pb-3">
        <div className="flex items-start justify-between gap-2">
          <div className="w-10 h-10 rounded-lg bg-primary/10 flex items-center justify-center">
            <Icon className="w-5 h-5 text-primary" />
          </div>
          {locked && <Lock className="w-4 h-4 text-muted-foreground" aria-label="Requires verification" />}
        </div>
        <CardTitle className="text-base mt-3">{item.label}</CardTitle>
        <CardDescription>{item.description}</CardDescription>
      </CardHeader>
    </Card>
  );
  if (locked) return <div aria-disabled>{body}</div>;
  return (
    <Link to={item.to} className="block h-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-lg">
      {body}
    </Link>
  );
};

export default function PortalDashboard() {
  const { isLoading, config, elevated, verifiedDomain, reason, portalKey } = usePortalAccess();
  const Icon = config.icon;

  if (isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-28 w-full" />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-36 w-full" />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <motion.section
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        className={`rounded-2xl border border-border/60 bg-gradient-to-br ${config.accent} p-6`}
      >
        <div className="flex flex-wrap items-center gap-4">
          <div className="w-14 h-14 rounded-xl bg-background/60 border border-border/60 flex items-center justify-center">
            <Icon className="w-7 h-7 text-primary" />
          </div>
          <div className="flex-1 min-w-[220px]">
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-2xl font-bold">{config.name}</h1>
              {elevated ? (
                <Badge className="gap-1">
                  <BadgeCheck className="w-3.5 h-3.5" />
                  Verified {verifiedDomain}
                </Badge>
              ) : (
                <Badge variant="secondary">Unverified</Badge>
              )}
            </div>
            <p className="text-muted-foreground mt-1">{config.tagline}</p>
          </div>
          <Link to="/profile">
            <Button variant="outline" className="gap-2">
              Manage profile <ArrowRight className="w-4 h-4" />
            </Button>
          </Link>
        </div>
      </motion.section>

      {!elevated && (
        <Alert>
          <ShieldAlert className="h-4 w-4" />
          <AlertTitle>Unlock your full {config.name}</AlertTitle>
          <AlertDescription>
            {config.elevatedPitch} {reason ? <span className="block mt-1 text-muted-foreground">{reason}</span> : null}
          </AlertDescription>
        </Alert>
      )}

      <section>
        <h2 className="text-lg font-semibold mb-3">Built for you</h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {config.primary.map((item) => (
            <LinkCard key={item.label} item={item} locked={!!item.elevated && !elevated} />
          ))}
        </div>
      </section>

      <section>
        <h2 className="text-lg font-semibold mb-3">AI tools in your portal</h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {config.tools.map((item) => (
            <LinkCard key={item.label} item={item} locked={!!item.elevated && !elevated} />
          ))}
        </div>
      </section>

      <p className="text-xs text-muted-foreground">
        Portal: <span className="font-mono">{portalKey}</span> — based on your member type and verified email domain.
      </p>
    </div>
  );
}
