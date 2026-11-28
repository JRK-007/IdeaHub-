declare const process: { env: Record<string, string | undefined> };
import { createClient } from "@supabase/supabase-js";
import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";

function anonClient() {
  return createClient(
    process.env.SUPABASE_URL!,
    process.env.SUPABASE_PUBLISHABLE_KEY ?? process.env.SUPABASE_ANON_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
}

export default defineTool({
  name: "list_communities",
  title: "List communities",
  description:
    "List public communities on IdeaHub+. Optionally filter by a case-insensitive name substring. Returns community id, name, description, category, and member count.",
  inputSchema: {
    search: z.string().trim().optional().describe("Optional name substring filter."),
    limit: z.number().int().min(1).max(100).optional().describe("Max results (default 25)."),
  },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async ({ search, limit }) => {
    let q = anonClient()
      .from("communities")
      .select("id, name, description, category, member_count")
      .eq("is_hidden", false)
      .order("member_count", { ascending: false })
      .limit(limit ?? 25);
    if (search) q = q.ilike("name", `%${search}%`);
    const { data, error } = await q;
    if (error) {
      return { content: [{ type: "text", text: error.message }], isError: true };
    }
    return {
      content: [{ type: "text", text: JSON.stringify(data ?? []) }],
      structuredContent: { communities: data ?? [] },
    };
  },
});
