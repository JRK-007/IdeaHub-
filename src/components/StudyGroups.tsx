import { Link } from "react-router-dom";
import { useUser } from "@clerk/react";
import { Button } from "@/components/ui/button";
import { CommunityCard } from "@/components/CommunityCard";
import CreateCommunityDialog from "@/components/CreateCommunityDialog";
import { useRankedCommunities } from "@/hooks/useRankedCommunities";

const StudyGroups = () => {
  const { isSignedIn } = useUser();
  const { ranked, interests, isLoading, refetch } = useRankedCommunities();
  const top = ranked.slice(0, 6);
  const personal = top.some((c) => c.score > 0);

  return (
    <section className="py-16 bg-background">
      <div className="container mx-auto px-4">
        <div className="text-center mb-10">
          <h2 className="text-3xl md:text-4xl font-bold mb-3 text-foreground">
            {personal ? "Communities for your interests" : "Study communities"}
          </h2>
          {personal && (
            <p className="text-muted-foreground">Based on: {interests.join(", ")}</p>
          )}
        </div>
        {isLoading ? (
          <p className="text-center text-muted-foreground">Loading communities…</p>
        ) : top.length ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {top.map((community) => (
              <CommunityCard key={community.id} community={community} />
            ))}
          </div>
        ) : (
          <p className="text-center text-muted-foreground">No communities yet. Start the first one.</p>
        )}
        <div className="flex flex-wrap justify-center gap-3 mt-10">
          <Button asChild variant="outline" size="lg">
            <Link to="/explore">See all communities</Link>
          </Button>
          {isSignedIn ? (
            <CreateCommunityDialog onCommunityCreated={() => void refetch()}>
              <Button size="lg">Create a community</Button>
            </CreateCommunityDialog>
          ) : (
            <Button asChild size="lg">
              <Link to="/sign-in">Sign in to create one</Link>
            </Button>
          )}
        </div>
      </div>
    </section>
  );
};

export default StudyGroups;
