import { PageScaffold, PlaceholderGrid } from "@/components/PageScaffold";

export default function Anonymous() {
  return (
    <PageScaffold
      title="Anonymous Sharing"
      description="Share thoughts without revealing your identity — email only."
      breadcrumbs={[{ label: "Anonymous" }]}
    >
      <PlaceholderGrid
        items={[
          { title: "Create anonymous post", description: "Share ideas privately." },
          { title: "Browse discussions", description: "See what others are sharing." },
          { title: "Filter by category", description: "Narrow the feed to your interests." },
          { title: "Report posts", description: "Flag content that breaks the rules." },
        ]}
      />
    </PageScaffold>
  );
}
