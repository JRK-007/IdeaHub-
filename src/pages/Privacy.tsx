import { Link } from "react-router-dom";
import Header from "@/components/Header";
import Footer from "@/components/Footer";
import { Card } from "@/components/ui/card";

const CONTACT_EMAIL = "ideahubplus@zohomail.in";

export default function Privacy() {
  return (
    <div className="min-h-screen flex flex-col bg-background text-foreground">
      <Header />

      <main className="flex-1 container mx-auto px-4 py-12 max-w-3xl space-y-10">
        <header className="border-b border-border pb-6 space-y-3">
          <p className="text-xs uppercase tracking-widest text-muted-foreground">
            IdeaHub+ · Privacy Policy · Updated November 26, 2026
          </p>
          <h1 className="text-3xl md:text-4xl font-bold tracking-tight">
            Privacy Policy
          </h1>
          <p className="text-muted-foreground leading-relaxed">
            This policy explains exactly what personal data IdeaHub+ collects, which third-party
            processors handle it, how long it is kept, and how you can permanently delete it.
          </p>
        </header>

        {/* 1. Data We Collect */}
        <section className="space-y-4">
          <h2 className="text-2xl font-semibold tracking-tight">1. Data We Collect</h2>
          <Card className="p-6 border border-border bg-card space-y-5 text-sm text-muted-foreground leading-relaxed">
            <div>
              <h3 className="font-semibold text-foreground mb-1">Account &amp; Identity Data</h3>
              <p>
                When you sign up via Clerk, we receive your Clerk user ID, full name, username,
                primary email address, email verification status, and profile avatar URL.
              </p>
            </div>

            <div>
              <h3 className="font-semibold text-foreground mb-1">
                Profile, Education &amp; Career Data
              </h3>
              <p>
                Information you choose to enter or import: bio (&ldquo;About Me&rdquo;), background
                summary, expertise tags, onboarding role type, optional phone number, country/state/city
                location, education records and institution selection, work experience, skills,
                projects, certifications, languages, professional/social links, cover image
                (stored in the <code className="text-xs font-mono">avatars</code> bucket), and
                uploaded resume PDF/DOCX files (stored in the private{" "}
                <code className="text-xs font-mono">resumes</code> bucket) along with parsed
                resume snapshots and import logs.
              </p>
            </div>

            <div>
              <h3 className="font-semibold text-foreground mb-1">
                Community, Goals &amp; Rewards Activity
              </h3>
              <p>
                Communities you create, administer, or join; community posts, comments, votes,
                uploaded images/videos (stored in the{" "}
                <code className="text-xs font-mono">post-media</code> bucket); personal goals,
                progress updates, and Pomodoro timer completions; coin balances, reward claims,
                daily login streaks; feed preferences and in-app notifications.
              </p>
            </div>

            <div>
              <h3 className="font-semibold text-foreground mb-1">
                Verification &amp; Portal Access Metadata
              </h3>
              <p>
                When you verify your email or upload a resume, we record verification status,
                verified email domain, and derived portal access tier so institutional or
                organizational portals match your verified domain.
              </p>
            </div>

            <div>
              <h3 className="font-semibold text-foreground mb-1">
                AI Tool Inputs &amp; Daily Usage Counters
              </h3>
              <p>
                Prompts, conversation turns, optional attached homework/study images, slide deck
                topics, background text for skill suggestions, and resumes you explicitly submit to
                our AI tools. To enforce daily rate limits (20 AI chat requests/day and 3 slide
                decks/day), we record your user ID, feature key, date, and request count in{" "}
                <code className="text-xs font-mono">ai_daily_usage</code>.
              </p>
            </div>

            <div>
              <h3 className="font-semibold text-foreground mb-1">Browser Storage</h3>
              <p>
                We store theme preference (<code className="text-xs font-mono">ideahub-theme</code>),
                language preference (<code className="text-xs font-mono">preferredLanguage</code>),
                and authentication/UI state in browser storage. User-scoped cache keys are cleared
                when you sign out or delete your account.
              </p>
            </div>
          </Card>
        </section>

        {/* 2. Processors & Third-Party Services */}
        <section className="space-y-4">
          <h2 className="text-2xl font-semibold tracking-tight">
            2. Data Processors &amp; Infrastructure
          </h2>
          <Card className="p-6 border border-border bg-card">
            <div className="divide-y divide-border text-sm">
              <div className="pb-4 space-y-1">
                <p className="font-semibold text-foreground">Clerk (Authentication &amp; Identity)</p>
                <p className="text-muted-foreground">
                  Handles user sign-up, login sessions, JWT issuance/verification, primary email
                  verification, and profile avatar storage.
                </p>
              </div>
              <div className="py-4 space-y-1">
                <p className="font-semibold text-foreground">
                  Supabase (Database, Storage &amp; Edge Functions)
                </p>
                <p className="text-muted-foreground">
                  Hosts the PostgreSQL database with Row-Level Security policies, server-side Edge
                  Functions, and object storage buckets (<code className="text-xs font-mono">avatars</code>,{" "}
                  <code className="text-xs font-mono">resumes</code>,{" "}
                  <code className="text-xs font-mono">post-media</code>).
                </p>
              </div>
              <div className="pt-4 space-y-1">
                <p className="font-semibold text-foreground">
                  Lovable AI Gateway / Google Gemini Models (AI Features)
                </p>
                <p className="text-muted-foreground">
                  Processes prompts, attached chat images, slide topics, expertise text, and resume
                  documents strictly when you trigger the AI Assistant, AI Presentation Maker,
                  AI expertise detection, or AI resume parser. We do not sell your personal data
                  to third parties or ad networks.
                </p>
              </div>
            </div>
          </Card>
        </section>

        {/* 3. Data Retention */}
        <section className="space-y-4">
          <h2 className="text-2xl font-semibold tracking-tight">3. Data Retention</h2>
          <Card className="p-6 border border-border bg-card space-y-3 text-sm text-muted-foreground leading-relaxed">
            <p>
              <span className="font-semibold text-foreground">Account &amp; Profile Content:</span>{" "}
              Retained for as long as your account remains active so your profile, communities,
              goals, and coins stay available across sessions.
            </p>
            <p>
              <span className="font-semibold text-foreground">AI Chat Messages:</span>{" "}
              AI Assistant chat messages stay only in your active browser view and are sent to the
              AI model for reply generation; IdeaHub+ does not persist a server-side chat transcript
              table. Only per-day request counts are kept to enforce daily limits.
            </p>
            <p>
              <span className="font-semibold text-foreground">Resumes &amp; Uploaded Media:</span>{" "}
              Stored until you replace or remove the file in your profile/post, or until you delete
              your account.
            </p>
            <p>
              <span className="font-semibold text-foreground">Account Deletion &amp; Backups:</span>{" "}
              Deleting your account immediately removes your live database rows, storage files, and
              Clerk user record. Automated infrastructure database backups roll off within 30 days.
            </p>
          </Card>
        </section>

        {/* 4. Your Controls & Contact */}
        <section className="space-y-4">
          <h2 className="text-2xl font-semibold tracking-tight">
            4. Your Controls &amp; Privacy Contact
          </h2>
          <Card className="p-6 border border-border bg-card space-y-3 text-sm text-muted-foreground leading-relaxed">
            <p>
              You can edit your profile fields anytime in{" "}
              <Link to="/profile" className="text-primary underline hover:text-primary/80">
                Profile
              </Link>
              , delete your account immediately in{" "}
              <Link to="/settings" className="text-primary underline hover:text-primary/80">
                Settings
              </Link>
              , or request off-app deletion following the steps on{" "}
              <Link to="/delete-account" className="text-primary underline hover:text-primary/80">
                /delete-account
              </Link>
              .
            </p>
            <p>
              For privacy questions or data removal requests, contact{" "}
              <a
                href={`mailto:${CONTACT_EMAIL}`}
                className="font-mono text-foreground underline hover:text-primary"
              >
                {CONTACT_EMAIL}
              </a>
              .
            </p>
          </Card>
        </section>
      </main>

      <Footer />
    </div>
  );
}
