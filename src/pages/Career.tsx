import { PageScaffold, PlaceholderGrid } from "@/components/PageScaffold";

export default function Career() {
  return (
    <PageScaffold
      title="Career Guidance"
      description="Roadmaps, resume tools, interview prep, and mentorship in one place."
      breadcrumbs={[{ label: "Career" }]}
    >
      <PlaceholderGrid
        items={[
          { title: "Career Roadmaps" },
          { title: "Resume Builder" },
          { title: "Resume Review" },
          { title: "ATS Checker" },
          { title: "Interview Preparation" },
          { title: "Mock Interviews" },
          { title: "Aptitude Practice" },
          { title: "Technical Questions" },
          { title: "Projects" },
          { title: "Internships" },
          { title: "Jobs" },
          { title: "Mentorship" },
          { title: "AI Career Advisor" },
        ]}
      />
    </PageScaffold>
  );
}
