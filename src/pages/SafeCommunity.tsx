import { PageScaffold, PlaceholderGrid } from "@/components/PageScaffold";

export default function SafeCommunity() {
  return (
    <PageScaffold
      title="Safe Environment"
      description="Guidelines, privacy, and safety tools that keep the community trustworthy."
      breadcrumbs={[{ label: "Safe Environment" }]}
    >
      <PlaceholderGrid
        items={[
          { title: "Community Guidelines", description: "Rules and expectations for all members." },
          { title: "Privacy Policy", description: "How we handle and protect your data." },
          { title: "Reporting & Blocking", description: "Tools to report or block bad actors." },
          { title: "Verification Process", description: "How verified badges are awarded." },
          { title: "Safety FAQ", description: "Answers to common safety questions." },
        ]}
      />
    </PageScaffold>
  );
}
