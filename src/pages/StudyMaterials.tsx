import { PageScaffold, PlaceholderGrid } from "@/components/PageScaffold";
import { Input } from "@/components/ui/input";
import { Search } from "lucide-react";

const categories = [
  "Engineering", "Medical", "Commerce", "Arts", "School",
  "Competitive Exams", "Programming", "Electronics",
  "Mechanical", "Civil", "Business", "Finance",
];

const resources = [
  "Notes", "PDFs", "Previous Year Papers", "Books",
  "Cheat Sheets", "Video Links", "Flashcards",
];

export default function StudyMaterials() {
  return (
    <PageScaffold
      title="Study Materials"
      description="Curated notes, PDFs, papers, books, and video links across every stream."
      breadcrumbs={[{ label: "Study Materials" }]}
    >
      <div className="relative mb-6 max-w-md">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
        <Input placeholder="Search notes, papers, books…" className="pl-9" />
      </div>

      <h2 className="text-lg font-semibold mb-3">Categories</h2>
      <PlaceholderGrid items={categories.map((c) => ({ title: c }))} />

      <h2 className="text-lg font-semibold mt-8 mb-3">Resource types</h2>
      <PlaceholderGrid items={resources.map((r) => ({ title: r }))} />
    </PageScaffold>
  );
}
