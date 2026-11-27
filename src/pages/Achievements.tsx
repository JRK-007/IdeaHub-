import { PageScaffold, PlaceholderGrid } from "@/components/PageScaffold";

export default function Achievements() {
  return (
    <PageScaffold
      title="Earn Recognition"
      description="Coins, badges, XP, and leaderboards for contributions that help others learn."
      breadcrumbs={[{ label: "Achievements" }]}
    >
      <PlaceholderGrid
        items={[
          { title: "Coins" },
          { title: "Badges" },
          { title: "XP" },
          { title: "Leaderboard" },
          { title: "Top Contributors" },
          { title: "Certificates" },
          { title: "Community Reputation" },
          { title: "Weekly Rankings" },
          { title: "Monthly Rankings" },
        ]}
      />
    </PageScaffold>
  );
}
