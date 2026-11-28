import { useState } from "react";
import { Link } from "react-router-dom";
import { Check, Copy, Mail, ShieldAlert, Trash2 } from "lucide-react";
import Header from "@/components/Header";
import Footer from "@/components/Footer";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

const CONTACT_EMAIL = "ideahubplus@zohomail.in";

export default function DeleteAccount() {
  const [copied, setCopied] = useState(false);

  const handleCopyEmail = async () => {
    try {
      await navigator.clipboard.writeText(CONTACT_EMAIL);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      /* clipboard may be blocked in some contexts */
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-background text-foreground">
      <Header />

      <main className="flex-1 container mx-auto px-4 py-12 max-w-3xl space-y-10">
        <header className="border-b border-border pb-6 space-y-3">
          <p className="text-xs uppercase tracking-widest text-muted-foreground">
            IdeaHub+ · Account &amp; Data Deletion
          </p>
          <h1 className="text-3xl md:text-4xl font-bold tracking-tight">
            Delete Your IdeaHub+ Account
          </h1>
          <p className="text-muted-foreground leading-relaxed">
            You can permanently delete your IdeaHub+ account directly inside the app or by sending
            an email deletion request if you can no longer sign in.
          </p>
        </header>

        {/* Option 1: Request deletion without the app */}
        <section className="space-y-4">
          <h2 className="text-2xl font-semibold tracking-tight">
            Option 1: Request Deletion Without Signing In
          </h2>
          <Card className="p-6 border border-border bg-card space-y-4">
            <p className="text-sm text-muted-foreground leading-relaxed">
              If you have lost access to your login or prefer to request erasure outside the app,
              email our privacy team from your registered email address:
            </p>

            <div className="flex flex-wrap items-center gap-3 p-4 rounded-lg border border-border bg-muted/40">
              <Mail className="w-5 h-5 text-primary shrink-0" />
              <a
                href={`mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent(
                  "IdeaHub+ Account Deletion Request",
                )}&body=${encodeURIComponent(
                  "Registered email address:\nFull name or username:\nCommunities you administer (Transfer to [member name/email] or Delete):\n\nPlease permanently delete my IdeaHub+ account and associated data.",
                )}`}
                className="font-mono text-sm font-medium text-foreground underline hover:text-primary"
              >
                {CONTACT_EMAIL}
              </a>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void handleCopyEmail()}
                className="ml-auto gap-1.5"
              >
                {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                {copied ? "Copied" : "Copy address"}
              </Button>
            </div>

            <div className="space-y-2 text-sm">
              <p className="font-medium text-foreground">What to include in your email:</p>
              <ol className="list-decimal pl-5 space-y-1.5 text-muted-foreground">
                <li>
                  Use the subject line <span className="font-medium text-foreground">IdeaHub+ Account Deletion Request</span>.
                </li>
                <li>
                  Send the message from your <span className="font-medium text-foreground">registered primary email address</span> (or state it clearly if emailing from another address so we can verify ownership).
                </li>
                <li>
                  If you administer any IdeaHub+ communities, tell us whether you want ownership transferred to a named existing member or the community deleted.
                </li>
              </ol>
            </div>

            <div className="pt-2">
              <a
                href={`mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent(
                  "IdeaHub+ Account Deletion Request",
                )}`}
              >
                <Button className="gap-2">
                  <Mail className="w-4 h-4" />
                  Email {CONTACT_EMAIL}
                </Button>
              </a>
            </div>
          </Card>
        </section>

        {/* Option 2: Self-service in app */}
        <section className="space-y-4">
          <h2 className="text-2xl font-semibold tracking-tight">
            Option 2: Delete Instantly Inside the App
          </h2>
          <Card className="p-6 border border-border bg-card space-y-4">
            <ol className="list-decimal pl-5 space-y-1.5 text-sm text-muted-foreground">
              <li>Sign in to your IdeaHub+ account and open Settings.</li>
              <li>Scroll to the Delete Account section and click &ldquo;Delete account&rdquo;.</li>
              <li>Choose to transfer or delete any communities you administer.</li>
              <li>Type <span className="font-mono font-semibold text-foreground">DELETE</span> and submit to erase your account immediately.</li>
            </ol>
            <div className="flex flex-wrap gap-3">
              <Link to="/settings">
                <Button variant="outline" className="gap-2">
                  <Trash2 className="w-4 h-4" />
                  Go to Settings
                </Button>
              </Link>
              <Link to="/privacy">
                <Button variant="ghost">Read Privacy Policy</Button>
              </Link>
            </div>
          </Card>
        </section>

        {/* Data removed & timeline */}
        <section className="space-y-4">
          <h2 className="text-2xl font-semibold tracking-tight">
            What Gets Deleted &amp; Processing Timeline
          </h2>
          <Card className="p-6 border border-border bg-card space-y-4 text-sm text-muted-foreground leading-relaxed">
            <p>
              Once verified, we permanently delete your profile, cover image, avatar, uploaded resume
              PDF/DOCX files and import logs, community posts, comments, votes, post media files,
              goals, progress and completion records, coins balance and reward history, email/domain
              verifications, portal access record, AI daily usage counters, and your Clerk
              authentication user.
            </p>
            <div className="flex items-start gap-2.5 pt-2 border-t border-border">
              <ShieldAlert className="w-4 h-4 text-foreground shrink-0 mt-0.5" />
              <p>
                In-app deletions execute immediately across live databases and storage buckets.
                Email requests sent to <span className="font-medium text-foreground">{CONTACT_EMAIL}</span>{" "}
                are verified and completed within <span className="font-medium text-foreground">7 business days</span>.
                Encrypted infrastructure database backups automatically expire within 30 days.
              </p>
            </div>
          </Card>
        </section>
      </main>

      <Footer />
    </div>
  );
}
