import Header from "@/components/Header";
import PortalDashboard from "@/components/portal/PortalDashboard";
import { SignedIn, SignedOut, RedirectToSignIn } from "@clerk/clerk-react";

export default function Portal() {
  return (
    <div className="min-h-screen bg-background">
      <Header />
      <main className="container mx-auto px-4 py-8 max-w-6xl">
        <SignedIn>
          <PortalDashboard />
        </SignedIn>
        <SignedOut>
          <RedirectToSignIn />
        </SignedOut>
      </main>
    </div>
  );
}
