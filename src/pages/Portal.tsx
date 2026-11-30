import Header from "@/components/Header";
import Footer from "@/components/Footer";
import PortalDashboard from "@/components/portal/PortalDashboard";
import { Show, RedirectToSignIn } from "@clerk/react";

export default function Portal() {
  return (
    <div className="min-h-screen bg-background">
      <Header />
      <main className="container mx-auto px-4 py-8 max-w-6xl">
        <Show when="signed-in">
          <PortalDashboard />
        </Show>
        <Show when="signed-out">
          <RedirectToSignIn />
        </Show>
      </main>
      <Footer />
    </div>
  );
}
