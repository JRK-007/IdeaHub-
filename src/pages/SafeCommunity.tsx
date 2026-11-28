import { Link } from "react-router-dom";
import Header from "@/components/Header";
import Footer from "@/components/Footer";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {
  COMMUNITY_GUIDELINES_RULES,
  CURRENT_GUIDELINES_VERSION,
  CURRENT_TERMS_VERSION,
  SAFETY_CONTACT_EMAIL,
  TERMS_SUMMARY_POINTS,
} from "@/lib/policies";
import {
  Ban,
  CheckCircle2,
  Flag,
  Mail,
  Scale,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";

export default function SafeCommunity() {
  return (
    <div className="min-h-screen flex flex-col bg-background text-foreground">
      <Header />

      <main className="flex-1 container mx-auto px-4 py-12 max-w-4xl space-y-10">
        <header className="border-b border-border pb-6 space-y-3">
          <p className="text-xs uppercase tracking-widest text-muted-foreground">
            IdeaHub+ · Safety &amp; Governance · Terms v{CURRENT_TERMS_VERSION} · Guidelines v
            {CURRENT_GUIDELINES_VERSION}
          </p>
          <h1 className="text-3xl md:text-4xl font-bold tracking-tight">
            Community Guidelines, Terms &amp; Safety Help
          </h1>
          <p className="text-muted-foreground leading-relaxed max-w-2xl">
            How IdeaHub+ keeps study groups, discussions, and uploads safe—and how to report
            abuse, block accounts, or appeal moderation actions.
          </p>
          <div className="flex flex-wrap gap-2 pt-2">
            <a href="#guidelines">
              <Button variant="outline" size="sm">
                Community Guidelines
              </Button>
            </a>
            <a href="#terms">
              <Button variant="outline" size="sm">
                Terms of Service
              </Button>
            </a>
            <a href="#reporting">
              <Button variant="outline" size="sm">
                Reporting &amp; Blocking
              </Button>
            </a>
            <a href="#appeals">
              <Button variant="outline" size="sm">
                Moderation &amp; Appeals
              </Button>
            </a>
          </div>
        </header>

        {/* 1. Community Guidelines */}
        <section id="guidelines" className="space-y-4">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-primary" />
            <h2 className="text-2xl font-semibold tracking-tight">
              1. Community Guidelines (v{CURRENT_GUIDELINES_VERSION})
            </h2>
          </div>
          <Card className="p-6 border border-border bg-card space-y-5">
            <p className="text-sm text-muted-foreground leading-relaxed">
              Before publishing your first post, comment, file upload, or community on IdeaHub+, you
              confirm agreement to the rules below. Your acceptance version and timestamp are stored
              on your account.
            </p>
            <div className="divide-y divide-border">
              {COMMUNITY_GUIDELINES_RULES.map((rule, idx) => (
                <div key={rule.title} className="py-4 first:pt-0 last:pb-0 space-y-1">
                  <h3 className="font-semibold text-foreground text-base flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-primary shrink-0" />
                    <span>
                      {idx + 1}. {rule.title}
                    </span>
                  </h3>
                  <p className="text-sm text-muted-foreground leading-relaxed pl-6">
                    {rule.summary}
                  </p>
                </div>
              ))}
            </div>
          </Card>
        </section>

        {/* 2. Terms of Service Summary */}
        <section id="terms" className="space-y-4">
          <div className="flex items-center gap-2">
            <Scale className="w-5 h-5 text-primary" />
            <h2 className="text-2xl font-semibold tracking-tight">
              2. Terms of Service Summary (v{CURRENT_TERMS_VERSION})
            </h2>
          </div>
          <Card className="p-6 border border-border bg-card space-y-4">
            <div className="divide-y divide-border">
              {TERMS_SUMMARY_POINTS.map((point) => (
                <div key={point.title} className="py-4 first:pt-0 last:pb-0 space-y-1">
                  <h3 className="font-semibold text-foreground text-base">{point.title}</h3>
                  <p className="text-sm text-muted-foreground leading-relaxed">{point.summary}</p>
                </div>
              ))}
            </div>
          </Card>
        </section>

        {/* 3. How to Report & Block */}
        <section id="reporting" className="space-y-4">
          <div className="flex items-center gap-2">
            <Flag className="w-5 h-5 text-primary" />
            <h2 className="text-2xl font-semibold tracking-tight">
              3. Reporting Content &amp; Blocking Users
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Card className="p-6 border border-border bg-card space-y-3">
              <div className="flex items-center gap-2 font-semibold text-foreground">
                <Flag className="w-4 h-4 text-destructive" />
                How to report a post, comment, user, or community
              </div>
              <ol className="list-decimal pl-5 space-y-2 text-sm text-muted-foreground leading-relaxed">
                <li>
                  Open the community, post, comment, or member list where the issue occurred and
                  select the <span className="font-medium text-foreground">Report</span> button.
                </li>
                <li>
                  Choose the violation category (harassment, hate speech, spam, unsafe media,
                  academic dishonesty, privacy violation, or other) and add optional context.
                </li>
                <li>
                  Submitted reports enter the administrator moderation queue immediately. Reporters
                  are kept confidential from reported users.
                </li>
              </ol>
            </Card>

            <Card className="p-6 border border-border bg-card space-y-3">
              <div className="flex items-center gap-2 font-semibold text-foreground">
                <Ban className="w-4 h-4 text-primary" />
                How two-way user blocking works
              </div>
              <ul className="list-disc pl-5 space-y-2 text-sm text-muted-foreground leading-relaxed">
                <li>
                  Select <span className="font-medium text-foreground">Block</span> from any post,
                  comment, member entry, or inside the Report dialog.
                </li>
                <li>
                  Blocking is enforced in the database in both directions: neither you nor the
                  blocked account can view each other&apos;s posts, comments, feed items, public
                  goals, communities administered by them, or profile details.
                </li>
                <li>
                  You can review and unblock accounts anytime in{" "}
                  <Link to="/settings" className="text-primary font-medium hover:underline">
                    Account Settings
                  </Link>
                  .
                </li>
              </ul>
            </Card>
          </div>
        </section>

        {/* 4. Moderation Enforcement & Appeals */}
        <section id="appeals" className="space-y-4">
          <div className="flex items-center gap-2">
            <ShieldAlert className="w-5 h-5 text-primary" />
            <h2 className="text-2xl font-semibold tracking-tight">
              4. Moderation Actions, Suspensions &amp; Appeals
            </h2>
          </div>
          <Card className="p-6 border border-border bg-card space-y-4 text-sm text-muted-foreground leading-relaxed">
            <p>
              IdeaHub+ administrators review open reports and may take one of four actions:
              <span className="text-foreground font-medium"> dismiss</span> reports that do not
              violate policy, <span className="text-foreground font-medium">hide</span> content from
              public views, permanently{" "}
              <span className="text-foreground font-medium">delete</span> violating posts,
              comments, or communities, or{" "}
              <span className="text-foreground font-medium">suspend</span> accounts for repeated or
              severe violations.
            </p>
            <p>
              Suspended accounts cannot create communities, post, comment, upload files, or submit
              catalog requests while the suspension is active.
            </p>
            <div className="rounded-md border border-border bg-muted/30 p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div>
                <p className="font-medium text-foreground">
                  Urgent safety issue or suspension appeal?
                </p>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Include a link or description of the content, or the email on your account.
                </p>
              </div>
              <a
                href={`mailto:${SAFETY_CONTACT_EMAIL}?subject=IdeaHub%2B%20Safety%20%2F%20Moderation%20Inquiry`}
              >
                <Button variant="outline" size="sm" className="gap-1.5 shrink-0">
                  <Mail className="w-4 h-4" />
                  {SAFETY_CONTACT_EMAIL}
                </Button>
              </a>
            </div>
          </Card>
        </section>

        {/* Related Governance Links */}
        <section className="flex flex-wrap gap-3 pt-2 border-t border-border">
          <Link to="/privacy">
            <Button variant="outline" size="sm">
              Privacy Policy
            </Button>
          </Link>
          <Link to="/settings">
            <Button variant="outline" size="sm">
              Blocked Users &amp; Account Settings
            </Button>
          </Link>
          <Link to="/delete-account">
            <Button variant="outline" size="sm">
              Delete Account
            </Button>
          </Link>
        </section>
      </main>

      <Footer />
    </div>
  );
}
