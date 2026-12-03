/** Ranks communities against a member's interests. Pure text matching, no AI cost. */
export interface RankableCommunity {
  name: string;
  description?: string | null;
  purpose?: string | null;
  category?: string | null;
  member_count?: number | null;
}

// Common study interests and the built-in category they belong to.
const RELATED: Record<string, string[]> = {
  technology: ["embedded", "robotics", "programming", "coding", "software", "electronics", "iot", "vlsi", "ai", "machine learning", "data", "web", "cyber", "computer", "semiconductor", "cloud"],
  business: ["stock", "investment", "finance", "marketing", "startup", "entrepreneur", "trading", "management", "commerce", "economics"],
  science: ["physics", "chemistry", "biology", "research", "astronomy", "climate", "biotech", "medicine", "genetics"],
  mathematics: ["maths", "math", "algebra", "calculus", "statistics", "aptitude", "data science"],
  arts: ["design", "drawing", "painting", "photography", "ui", "ux", "figma", "prototyping"],
  literature: ["writing", "poetry", "books", "reading", "literature", "essay"],
  "health & fitness": ["fitness", "yoga", "sports", "nutrition", "health", "medicine", "anatomy"],
  languages: ["english", "tamil", "hindi", "german", "french", "japanese", "spanish"],
};
const IGNORE = new Set(["and", "the", "for", "with", "of", "in", "systems", "system", "engineering", "studies"]);

const clean = (value: string) => ` ${value.toLowerCase().replace(/[^a-z0-9+#]+/g, " ").trim()} `;
const has = (text: string, term: string) => text.includes(` ${term} `) || text.includes(` ${term}s `);

export function matchCommunity(community: RankableCommunity, interests: string[]) {
  const name = clean(community.name);
  const body = clean(`${community.description ?? ""} ${community.purpose ?? ""}`);
  const category = clean(community.category ?? "");
  let score = 0;
  const matched: string[] = [];
  for (const interest of interests) {
    const phrase = clean(interest).trim();
    if (!phrase) continue;
    let points = 0;
    if (has(name, phrase)) points += 6;
    if (has(category, phrase)) points += 5;
    if (has(body, phrase)) points += 4;
    if (!points) {
      for (const word of phrase.split(" ")) {
        if (word.length < 2 || IGNORE.has(word)) continue;
        if (has(name, word) || has(category, word)) points += 3;
        else if (has(body, word)) points += 2;
      }
    }
    for (const [group, words] of Object.entries(RELATED)) {
      if (clean(group) === category && words.some((w) => has(` ${phrase} `, w))) points += 1;
    }
    if (points) {
      score += points;
      matched.push(interest.trim());
    }
  }
  return { score, matched };
}

export function rankCommunities<T extends RankableCommunity>(communities: T[], interests: string[]) {
  return communities
    .map((community) => ({ ...community, ...matchCommunity(community, interests) }))
    .sort((a, b) => b.score - a.score || (b.member_count ?? 0) - (a.member_count ?? 0));
}

export type ExternalResourceKind = "forum" | "community" | "course" | "website" | "social";
export type ExternalResourceAudience = "all" | "college_and_above";

export interface RankableExternalResource {
  id: string;
  title: string;
  url: string;
  kind: ExternalResourceKind;
  topic_keywords: string[];
  description: string;
  audience: ExternalResourceAudience;
  active: boolean;
}

export function isSafeHttpsUrl(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 500) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:") return null;
    if (!parsed.hostname || !parsed.hostname.includes(".")) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

export function isAllowedForSchoolStudent(
  resource: Pick<RankableExternalResource, "kind" | "audience">,
): boolean {
  return (
    (resource.kind === "course" || resource.kind === "website") &&
    resource.audience === "all"
  );
}

export function matchExternalResource(
  resource: Pick<RankableExternalResource, "title" | "description" | "topic_keywords">,
  interests: string[],
) {
  const title = clean(resource.title);
  const body = clean(resource.description ?? "");
  const keywordTexts = resource.topic_keywords.map((kw) => clean(kw));
  const combinedKeywords = clean(resource.topic_keywords.join(" "));
  let score = 0;
  const matched: string[] = [];

  for (const interest of interests) {
    const phrase = clean(interest).trim();
    if (!phrase) continue;
    let points = 0;
    if (has(title, phrase)) points += 6;
    if (has(combinedKeywords, phrase)) points += 5;
    if (has(body, phrase)) points += 4;
    if (!points) {
      for (const word of phrase.split(" ")) {
        if (word.length < 2 || IGNORE.has(word)) continue;
        if (has(title, word) || has(combinedKeywords, word)) points += 3;
        else if (has(body, word)) points += 2;
      }
    }
    for (const [group, words] of Object.entries(RELATED)) {
      const cleanGroup = clean(group);
      if (keywordTexts.includes(cleanGroup) && words.some((w) => has(` ${phrase} `, w))) {
        points += 1;
      }
    }
    if (points) {
      score += points;
      matched.push(interest.trim());
    }
  }
  return { score, matched };
}

export function rankExternalResources<
  T extends Pick<RankableExternalResource, "title" | "description" | "topic_keywords">,
>(resources: T[], interests: string[]) {
  return resources
    .map((resource) => ({ ...resource, ...matchExternalResource(resource, interests) }))
    .sort((a, b) => b.score - a.score || a.title.localeCompare(b.title));
}

