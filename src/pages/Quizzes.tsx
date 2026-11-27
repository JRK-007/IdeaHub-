import { PageScaffold, PlaceholderGrid } from "@/components/PageScaffold";

export default function Quizzes() {
  return (
    <PageScaffold
      title="Interactive Quizzes"
      description="Test your knowledge, climb the leaderboard, and earn coins."
      breadcrumbs={[{ label: "Quizzes" }]}
    >
      <PlaceholderGrid
        items={[
          { title: "Recommended quizzes" },
          { title: "Categories" },
          { title: "Difficulty levels" },
          { title: "Leaderboard" },
          { title: "Quiz history" },
          { title: "Coins earned" },
        ]}
      />
    </PageScaffold>
  );
}
