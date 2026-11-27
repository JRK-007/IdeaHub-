declare const process: { env: Record<string, string | undefined> };
import { defineMcp } from "@lovable.dev/mcp-js";
import searchInstitutions from "./tools/search-institutions";
import searchCompanies from "./tools/search-companies";
import listCommunities from "./tools/list-communities";
import listInterestCategories from "./tools/list-interest-categories";
import listRewardRules from "./tools/list-reward-rules";

export default defineMcp({
  name: "ideahub-plus-mcp",
  title: "IdeaHub+ MCP",
  version: "0.1.0",
  instructions:
    "Public read-only tools for IdeaHub+. Use these to search the public catalog of institutions and companies, list public communities and interest categories, and view coin-reward rules. No authentication is required and no per-user data is exposed.",
  tools: [
    searchInstitutions,
    searchCompanies,
    listCommunities,
    listInterestCategories,
    listRewardRules,
  ],
});
