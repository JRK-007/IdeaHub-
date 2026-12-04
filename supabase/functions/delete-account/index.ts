import { createClient, type SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";
import { verifyClerkToken } from "../_shared/auth.ts";
import { buildAppCorsHeaders } from "../_shared/cors.ts";

interface CommunityActionInput {
  action?: unknown;
  newAdminUserId?: unknown;
}

interface AdminCommunityCandidate {
  user_id: string;
  role: string;
  joined_at: string;
  display_name: string | null;
  avatar_url: string | null;
}

interface AdministeredCommunityInfo {
  id: string;
  name: string;
  description: string | null;
  member_count: number;
  created_at: string;
  candidates: AdminCommunityCandidate[];
}

const ROLE_ORDER: Record<string, number> = {
  admin: 0,
  moderator: 1,
  contributor: 2,
  member: 3,
  follower: 4,
};

const jsonResponse = (
  body: Record<string, unknown>,
  status: number,
  headers: Record<string, string>,
) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...headers, "Content-Type": "application/json" },
  });

function extractBucketPath(value: string | null | undefined, bucket: string): string | null {
  if (!value || typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed) return null;

  // Ignore external URLs that do not point to this project's storage bucket
  if (/^https?:\/\//i.test(trimmed)) {
    const markers = [
      `/storage/v1/object/public/${bucket}/`,
      `/storage/v1/object/sign/${bucket}/`,
      `/storage/v1/object/authenticated/${bucket}/`,
      `/storage/v1/object/${bucket}/`,
    ];
    for (const marker of markers) {
      const idx = trimmed.indexOf(marker);
      if (idx !== -1) {
        const rest = trimmed.slice(idx + marker.length).split("?")[0];
        return decodeURIComponent(rest).replace(/^\/+/, "") || null;
      }
    }
    return null;
  }

  return trimmed.replace(/^\/+/, "");
}

async function listBucketPrefixFiles(
  supa: SupabaseClient,
  bucket: string,
  prefix: string,
  depth = 0,
): Promise<string[]> {
  if (depth > 3) return [];
  const results: string[] = [];
  let offset = 0;
  const limit = 100;

  while (true) {
    const { data, error } = await supa.storage.from(bucket).list(prefix, {
      limit,
      offset,
      sortBy: { column: "name", order: "asc" },
    });

    if (error || !data || data.length === 0) break;

    for (const item of data) {
      if (!item.name) continue;
      const fullPath = prefix ? `${prefix}/${item.name}` : item.name;
      if (item.id === null) {
        // Folder entry
        const nested = await listBucketPrefixFiles(supa, bucket, fullPath, depth + 1);
        results.push(...nested);
      } else {
        results.push(fullPath);
      }
    }

    if (data.length < limit) break;
    offset += limit;
  }

  return results;
}

async function removeStoragePaths(
  supa: SupabaseClient,
  bucket: string,
  paths: Set<string>,
): Promise<number> {
  const unique = Array.from(paths).filter(Boolean);
  if (unique.length === 0) return 0;

  let removed = 0;
  for (let i = 0; i < unique.length; i += 100) {
    const chunk = unique.slice(i, i + 100);
    const { error } = await supa.storage.from(bucket).remove(chunk);
    if (error) {
      console.warn(`[delete-account] Storage cleanup warning (${bucket}):`, error.message);
    } else {
      removed += chunk.length;
    }
  }
  return removed;
}

function isMissingTableError(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  const code = error.code || "";
  const msg = (error.message || "").toLowerCase();
  return (
    code === "42P01" ||
    code === "PGRST205" ||
    msg.includes("does not exist") ||
    msg.includes("could not find the table")
  );
}

async function deleteRowsByEq(
  supa: SupabaseClient,
  table: string,
  column: string,
  value: string,
  optional = false,
): Promise<void> {
  const { error } = await supa.from(table).delete().eq(column, value);
  if (error) {
    if (optional && isMissingTableError(error)) return;
    throw new Error(`Failed to delete from ${table}: ${error.message}`);
  }
}

async function deleteRowsByIn(
  supa: SupabaseClient,
  table: string,
  column: string,
  values: string[],
  optional = false,
): Promise<void> {
  if (values.length === 0) return;
  for (let i = 0; i < values.length; i += 100) {
    const chunk = values.slice(i, i + 100);
    const { error } = await supa.from(table).delete().in(column, chunk);
    if (error) {
      if (optional && isMissingTableError(error)) return;
      throw new Error(`Failed to delete from ${table}: ${error.message}`);
    }
  }
}

async function loadAdministeredCommunities(
  supa: SupabaseClient,
  userId: string,
): Promise<AdministeredCommunityInfo[]> {
  const { data: communities, error } = await supa
    .from("communities")
    .select("id, name, description, member_count, created_at")
    .eq("admin_user_id", userId)
    .order("created_at", { ascending: true });

  if (error) {
    throw new Error(`Failed to query administered communities: ${error.message}`);
  }

  if (!communities || communities.length === 0) return [];

  const communityIds = communities.map((c) => c.id as string);
  const { data: memberRows, error: membersErr } = await supa
    .from("community_members")
    .select("community_id, user_id, role, joined_at")
    .in("community_id", communityIds)
    .neq("user_id", userId);

  if (membersErr) {
    throw new Error(`Failed to query community members: ${membersErr.message}`);
  }

  const candidateUserIds = Array.from(
    new Set((memberRows ?? []).map((m) => m.user_id as string)),
  );

  const profileMap = new Map<
    string,
    { display_name: string | null; avatar_url: string | null }
  >();

  if (candidateUserIds.length > 0) {
    const { data: profiles, error: profErr } = await supa
      .from("profiles")
      .select("user_id, display_name, avatar_url")
      .in("user_id", candidateUserIds);

    if (profErr) {
      throw new Error(`Failed to load candidate profiles: ${profErr.message}`);
    }

    for (const p of profiles ?? []) {
      profileMap.set(p.user_id as string, {
        display_name: (p.display_name as string | null) ?? null,
        avatar_url: (p.avatar_url as string | null) ?? null,
      });
    }
  }

  return communities.map((c) => {
    const candidates: AdminCommunityCandidate[] = (memberRows ?? [])
      .filter((m) => m.community_id === c.id && profileMap.has(m.user_id as string))
      .map((m) => {
        const prof = profileMap.get(m.user_id as string)!;
        return {
          user_id: m.user_id as string,
          role: (m.role as string) || "member",
          joined_at: m.joined_at as string,
          display_name: prof.display_name,
          avatar_url: prof.avatar_url,
        };
      })
      .sort((a, b) => {
        const rankDiff = (ROLE_ORDER[a.role] ?? 9) - (ROLE_ORDER[b.role] ?? 9);
        if (rankDiff !== 0) return rankDiff;
        return a.joined_at.localeCompare(b.joined_at);
      });

    return {
      id: c.id as string,
      name: c.name as string,
      description: (c.description as string | null) ?? null,
      member_count: Number(c.member_count ?? 0),
      created_at: c.created_at as string,
      candidates,
    };
  });
}

async function recomputeCommunityMemberCount(
  supa: SupabaseClient,
  communityId: string,
): Promise<void> {
  const { count, error } = await supa
    .from("community_members")
    .select("*", { count: "exact", head: true })
    .eq("community_id", communityId);

  if (!error && typeof count === "number") {
    await supa
      .from("communities")
      .update({ member_count: count })
      .eq("id", communityId);
  }
}

Deno.serve(async (req) => {
  const { allowed: originAllowed, headers: corsHeaders } = buildAppCorsHeaders(req);

  if (req.method === "OPTIONS") {
    return new Response(null, { status: originAllowed ? 204 : 403, headers: corsHeaders });
  }

  if (!originAllowed) {
    return jsonResponse({ success: false, error: "Origin not allowed." }, 403, corsHeaders);
  }

  if (req.method !== "POST") {
    return jsonResponse({ success: false, error: "Method not allowed." }, 405, corsHeaders);
  }

  // Verify Clerk JWT server-side; ignore any x-user-id header
  let userId: string;
  try {
    userId = await verifyClerkToken(req.headers.get("Authorization"));
  } catch (e) {
    return jsonResponse(
      {
        success: false,
        error: e instanceof Error ? e.message : "Authentication required.",
      },
      401,
      corsHeaders,
    );
  }

  const clerkSecretKey = Deno.env.get("CLERK_SECRET_KEY");
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

  if (!clerkSecretKey || !supabaseUrl || !serviceRoleKey) {
    console.error("[delete-account] Missing server configuration");
    return jsonResponse(
      { success: false, error: "Server configuration error." },
      500,
      corsHeaders,
    );
  }

  let body: Record<string, unknown> = {};
  try {
    const raw = await req.text();
    if (raw.length > 65_536) {
      return jsonResponse({ success: false, error: "Request body too large." }, 413, corsHeaders);
    }
    body = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
  } catch {
    return jsonResponse({ success: false, error: "Invalid JSON body." }, 400, corsHeaders);
  }

  const action = typeof body.action === "string" ? body.action : "delete";
  const supa = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false },
  });

  try {
    if (action === "preview") {
      const administeredCommunities = await loadAdministeredCommunities(supa, userId);
      return jsonResponse(
        {
          success: true,
          administeredCommunities,
        },
        200,
        corsHeaders,
      );
    }

    if (action !== "delete") {
      return jsonResponse({ success: false, error: "Unsupported action." }, 400, corsHeaders);
    }

    // 1. Validate typed confirmation
    const confirmation = typeof body.confirmation === "string" ? body.confirmation.trim() : "";
    if (confirmation !== "DELETE") {
      return jsonResponse(
        {
          success: false,
          error: 'Please type "DELETE" exactly to confirm permanent account deletion.',
        },
        400,
        corsHeaders,
      );
    }

    // 2. Validate handling for every community administered by this user
    const administered = await loadAdministeredCommunities(supa, userId);
    const rawActions =
      body.communityActions && typeof body.communityActions === "object" && !Array.isArray(body.communityActions)
        ? (body.communityActions as Record<string, CommunityActionInput>)
        : {};

    const validatedDecisions = new Map<
      string,
      { action: "transfer"; newAdminUserId: string } | { action: "delete" }
    >();

    for (const comm of administered) {
      const choice = rawActions[comm.id];
      const choiceAction = choice && typeof choice.action === "string" ? choice.action : null;

      if (choiceAction !== "transfer" && choiceAction !== "delete") {
        return jsonResponse(
          {
            success: false,
            error: `Choose whether to transfer or delete "${comm.name}" before deleting your account.`,
          },
          400,
          corsHeaders,
        );
      }

      if (choiceAction === "transfer") {
        const targetId =
          typeof choice.newAdminUserId === "string" ? choice.newAdminUserId.trim() : "";
        if (!targetId || targetId === userId) {
          return jsonResponse(
            {
              success: false,
              error: `Select another member to receive admin ownership of "${comm.name}".`,
            },
            400,
            corsHeaders,
          );
        }
        const isEligible = comm.candidates.some((c) => c.user_id === targetId);
        if (!isEligible) {
          return jsonResponse(
            {
              success: false,
              error: `Selected recipient is not an active member of "${comm.name}".`,
            },
            400,
            corsHeaders,
          );
        }
        validatedDecisions.set(comm.id, { action: "transfer", newAdminUserId: targetId });
      } else {
        validatedDecisions.set(comm.id, { action: "delete" });
      }
    }

    // 3. Collect storage paths before removing database records
    const avatarPaths = new Set<string>();
    const resumePaths = new Set<string>();
    const postMediaPaths = new Set<string>();
    const studyMaterialPaths = new Set<string>();

    const { data: profileRow } = await supa
      .from("profiles")
      .select("avatar_url, cover_url, resume_url")
      .eq("user_id", userId)
      .maybeSingle();

    if (profileRow) {
      const av = extractBucketPath(profileRow.avatar_url as string | null, "avatars");
      if (av) avatarPaths.add(av);
      const cov = extractBucketPath(profileRow.cover_url as string | null, "avatars");
      if (cov) avatarPaths.add(cov);
      const res = extractBucketPath(profileRow.resume_url as string | null, "resumes");
      if (res) resumePaths.add(res);
    }

    const [{ data: verifRows }, { data: histRows }, { data: logRows }] = await Promise.all([
      supa.from("user_verifications").select("evidence_url").eq("user_id", userId),
      supa.from("resume_import_history").select("resume_url").eq("user_id", userId),
      supa.from("resume_parsing_logs").select("resume_url").eq("user_id", userId),
    ]);

    for (const row of verifRows ?? []) {
      const p = extractBucketPath(row.evidence_url as string | null, "resumes");
      if (p) resumePaths.add(p);
    }
    for (const row of [...(histRows ?? []), ...(logRows ?? [])]) {
      const p = extractBucketPath(row.resume_url as string | null, "resumes");
      if (p) resumePaths.add(p);
    }

    const { data: userPosts } = await supa
      .from("community_posts")
      .select("id, community_id, media")
      .eq("user_id", userId);

    for (const post of userPosts ?? []) {
      const mediaList = Array.isArray(post.media) ? post.media : [];
      for (const item of mediaList) {
        if (item && typeof item === "object") {
          const m = item as Record<string, unknown>;
          const p =
            extractBucketPath(typeof m.path === "string" ? m.path : null, "post-media") ??
            extractBucketPath(typeof m.url === "string" ? m.url : null, "post-media");
          if (p) postMediaPaths.add(p);
        }
      }
    }

    const { data: userMemberships } = await supa
      .from("community_members")
      .select("community_id")
      .eq("user_id", userId);

    const affectedMemberCommunities = Array.from(
      new Set((userMemberships ?? []).map((m) => m.community_id as string)),
    );

    const { data: userStudyMaterials } = await supa
      .from("study_materials")
      .select("storage_path")
      .eq("user_id", userId);

    for (const mat of userStudyMaterials ?? []) {
      const p = extractBucketPath(mat.storage_path as string | null, "study-materials");
      if (p) studyMaterialPaths.add(p);
    }

    // List user-prefixed storage objects across all buckets
    const [listedAvatars, listedResumes, listedPostMedia, listedStudyMaterials] = await Promise.all([
      listBucketPrefixFiles(supa, "avatars", userId),
      listBucketPrefixFiles(supa, "resumes", userId),
      listBucketPrefixFiles(supa, "post-media", userId),
      listBucketPrefixFiles(supa, "study-materials", userId),
    ]);
    listedAvatars.forEach((p) => avatarPaths.add(p));
    listedResumes.forEach((p) => resumePaths.add(p));
    listedPostMedia.forEach((p) => postMediaPaths.add(p));
    listedStudyMaterials.forEach((p) => studyMaterialPaths.add(p));

    // Community.tsx uploads post-media to "<community_id>/<user_id>/..."
    const postCommunityIds = Array.from(
      new Set([
        ...affectedMemberCommunities,
        ...(userPosts ?? []).map((p) => p.community_id as string),
      ]),
    );
    for (const cid of postCommunityIds) {
      const files = await listBucketPrefixFiles(supa, "post-media", `${cid}/${userId}`);
      files.forEach((p) => postMediaPaths.add(p));
    }

    // 4. Transfer or delete communities administered by this user
    let transferredCommunities = 0;
    let deletedCommunities = 0;

    for (const comm of administered) {
      const decision = validatedDecisions.get(comm.id)!;
      if (decision.action === "transfer") {
        const { error: transferErr } = await supa
          .from("communities")
          .update({ admin_user_id: decision.newAdminUserId })
          .eq("id", comm.id)
          .eq("admin_user_id", userId);

        if (transferErr) {
          throw new Error(`Failed to transfer community "${comm.name}": ${transferErr.message}`);
        }

        const { error: promoteErr } = await supa
          .from("community_members")
          .update({ role: "admin" })
          .eq("community_id", comm.id)
          .eq("user_id", decision.newAdminUserId);

        if (promoteErr) {
          throw new Error(`Failed to promote new admin in "${comm.name}": ${promoteErr.message}`);
        }

        await supa
          .from("community_members")
          .delete()
          .eq("community_id", comm.id)
          .eq("user_id", userId);

        await recomputeCommunityMemberCount(supa, comm.id);
        transferredCommunities += 1;
      } else {
        // Delete community: collect all community banner & post media files first
        const { data: commRow } = await supa
          .from("communities")
          .select("banner_url")
          .eq("id", comm.id)
          .maybeSingle();

        if (commRow?.banner_url) {
          const bAvatar = extractBucketPath(commRow.banner_url as string, "avatars");
          if (bAvatar) avatarPaths.add(bAvatar);
          const bMedia = extractBucketPath(commRow.banner_url as string, "post-media");
          if (bMedia) postMediaPaths.add(bMedia);
        }

        const { data: commPosts } = await supa
          .from("community_posts")
          .select("id, media")
          .eq("community_id", comm.id);

        const commPostIds = (commPosts ?? []).map((p) => p.id as string);
        for (const p of commPosts ?? []) {
          const mediaList = Array.isArray(p.media) ? p.media : [];
          for (const item of mediaList) {
            if (item && typeof item === "object") {
              const m = item as Record<string, unknown>;
              const mp =
                extractBucketPath(typeof m.path === "string" ? m.path : null, "post-media") ??
                extractBucketPath(typeof m.url === "string" ? m.url : null, "post-media");
              if (mp) postMediaPaths.add(mp);
            }
          }
        }

        const commFiles = await listBucketPrefixFiles(supa, "post-media", comm.id);
        commFiles.forEach((p) => postMediaPaths.add(p));

        // Clean optional legacy post_comments/post_votes for posts in this deleted community
        await deleteRowsByIn(supa, "post_comments", "post_id", commPostIds, true);
        await deleteRowsByIn(supa, "post_votes", "post_id", commPostIds, true);

        await deleteRowsByEq(supa, "feed_items", "community_id", comm.id);
        const { error: delCommErr } = await supa
          .from("communities")
          .delete()
          .eq("id", comm.id)
          .eq("admin_user_id", userId);

        if (delCommErr) {
          throw new Error(`Failed to delete community "${comm.name}": ${delCommErr.message}`);
        }
        deletedCommunities += 1;
      }
    }

    // 5. Delete storage files across all buckets.
    // Stored paths come from user-editable rows, so only remove files inside folders
    // that belong to this user (or to a community being deleted here).
    const ownOnly = (paths: Set<string>) =>
      new Set(Array.from(paths).filter((p) => !p.includes("..") && p.startsWith(`${userId}/`)));
    const removedCommunityIds = new Set(
      administered
        .filter((c) => validatedDecisions.get(c.id)?.action === "delete")
        .map((c) => c.id),
    );
    const ownPostMedia = new Set(
      Array.from(postMediaPaths).filter((p) => {
        const [first, second] = p.split("/");
        return !p.includes("..") &&
          (first === userId || second === userId || removedCommunityIds.has(first));
      }),
    );
    const backgroundPaths = new Set(
      await listBucketPrefixFiles(supa, "user-backgrounds", userId),
    );
    await removeStoragePaths(supa, "user-backgrounds", backgroundPaths);

    // Clean dm-media files uploaded by this user (<conversation_id>/<user_id>/...)
    const dmMediaPaths = new Set<string>();
    const { data: userConvos } = await supa
      .from("direct_conversations")
      .select("id")
      .or(`participant_a.eq.${userId},participant_b.eq.${userId}`);
    for (const c of userConvos ?? []) {
      const files = await listBucketPrefixFiles(supa, "dm-media", `${c.id as string}/${userId}`);
      files.forEach((p) => dmMediaPaths.add(p));
    }

    const [removedAvatars, removedResumes, removedPostMedia, removedStudyMaterials, removedDmMedia] =
      await Promise.all([
        removeStoragePaths(supa, "avatars", ownOnly(avatarPaths)),
        removeStoragePaths(supa, "resumes", ownOnly(resumePaths)),
        removeStoragePaths(supa, "post-media", ownPostMedia),
        removeStoragePaths(supa, "study-materials", ownOnly(studyMaterialPaths)),
        removeStoragePaths(supa, "dm-media", dmMediaPaths),
      ]);
    void removedDmMedia;

    // 6. Delete all user-owned database rows
    const userPostIds = (userPosts ?? []).map((p) => p.id as string);

    // Optional legacy tables (comments, votes, milestones) if present in DB
    await deleteRowsByEq(supa, "post_comments", "user_id", userId, true);
    await deleteRowsByIn(supa, "post_comments", "post_id", userPostIds, true);
    await deleteRowsByEq(supa, "post_votes", "user_id", userId, true);
    await deleteRowsByIn(supa, "post_votes", "post_id", userPostIds, true);

    const { data: userGoals } = await supa
      .from("goals")
      .select("id")
      .eq("user_id", userId);
    const goalIds = (userGoals ?? []).map((g) => g.id as string);

    await deleteRowsByIn(supa, "goal_milestones", "goal_id", goalIds, true);
    await deleteRowsByIn(supa, "goal_progress", "goal_id", goalIds);
    await deleteRowsByEq(supa, "goal_completions", "user_id", userId);
    await deleteRowsByIn(supa, "goal_completions", "goal_id", goalIds);
    await deleteRowsByEq(supa, "goals", "user_id", userId);
    await deleteRowsByEq(supa, "career_roadmap_progress", "user_id", userId, true);

    // Community posts & remaining memberships (in communities not deleted/transferred above)
    await deleteRowsByEq(supa, "community_posts", "user_id", userId);
    await deleteRowsByEq(supa, "community_members", "user_id", userId);

    const deletedCommIds = new Set(
      administered
        .filter((c) => validatedDecisions.get(c.id)?.action === "delete")
        .map((c) => c.id),
    );
    for (const cid of affectedMemberCommunities) {
      if (!deletedCommIds.has(cid)) {
        await recomputeCommunityMemberCount(supa, cid);
      }
    }

    // Notifications, feed, preferences
    await deleteRowsByEq(supa, "notifications", "user_id", userId);
    await deleteRowsByEq(supa, "feed_items", "author_user_id", userId);
    await deleteRowsByEq(supa, "feed_preferences", "user_id", userId);

    // Coins, transactions, rewards
    await deleteRowsByEq(supa, "reward_claims", "user_id", userId);
    await deleteRowsByEq(supa, "coin_transactions", "user_id", userId);
    await deleteRowsByEq(supa, "daily_rewards", "user_id", userId);
    await deleteRowsByEq(supa, "user_coins", "user_id", userId);

    // Verifications, portal access, roles, usage limits
    await deleteRowsByEq(supa, "ai_daily_usage", "user_id", userId, true);
    await deleteRowsByEq(supa, "portal_access", "user_id", userId);
    await deleteRowsByEq(supa, "user_verifications", "user_id", userId);
    await deleteRowsByEq(supa, "user_roles", "user_id", userId);

    // Resume, skills, education, professional profile, catalog requests
    await deleteRowsByEq(supa, "resume_import_history", "user_id", userId);
    await deleteRowsByEq(supa, "resume_parsing_logs", "user_id", userId);
    await deleteRowsByEq(supa, "user_skills", "user_id", userId);
    await deleteRowsByEq(supa, "user_projects", "user_id", userId);
    await deleteRowsByEq(supa, "user_certifications", "user_id", userId);
    await deleteRowsByEq(supa, "user_languages", "user_id", userId);
    await deleteRowsByEq(supa, "user_education", "user_id", userId);
    await deleteRowsByEq(supa, "professional_profile", "user_id", userId);
    await deleteRowsByEq(supa, "institution_requests", "requested_by", userId);
    await deleteRowsByEq(supa, "company_requests", "requested_by", userId);

    // Newer feature data
    await deleteRowsByEq(supa, "user_chat_preferences", "user_id", userId, true);
    await deleteRowsByEq(supa, "official_group_followers", "user_id", userId, true);
    await deleteRowsByEq(supa, "meet_rooms", "created_by", userId, true);
    await deleteRowsByEq(supa, "quiz_question_reports", "user_id", userId, true);
    await deleteRowsByEq(supa, "quiz_proctor_events", "user_id", userId, true);
    await deleteRowsByEq(supa, "quiz_sessions", "user_id", userId, true);
    await deleteRowsByEq(supa, "placement_mock_results", "user_id", userId, true);
    await deleteRowsByEq(supa, "placement_mock_tests", "user_id", userId, true);
    await deleteRowsByEq(supa, "video_study_sessions", "user_id", userId, true);
    await deleteRowsByEq(supa, "interview_answer_feedback", "user_id", userId, true);
    await deleteRowsByEq(supa, "personalized_interview_sets", "user_id", userId, true);
    await deleteRowsByEq(supa, "personalized_roadmaps", "user_id", userId, true);
    await deleteRowsByEq(supa, "resume_reports", "user_id", userId, true);
    await deleteRowsByEq(supa, "user_appearance_settings", "user_id", userId, true);
    await deleteRowsByEq(supa, "study_material_requests", "user_id", userId, true);
    await deleteRowsByEq(supa, "badge_verifications", "user_id", userId, true);

    // Study materials, quizzes & badges
    await deleteRowsByEq(supa, "study_materials", "user_id", userId, true);
    await deleteRowsByEq(supa, "quiz_coin_awards", "user_id", userId, true);
    await deleteRowsByEq(supa, "quiz_attempts", "user_id", userId, true);
    await deleteRowsByEq(supa, "user_badges", "user_id", userId, true);
    const { error: aiQuizErr } = await supa
      .from("quizzes")
      .delete()
      .eq("created_by", userId)
      .eq("is_ai_generated", true);
    if (aiQuizErr && !isMissingTableError(aiQuizErr)) {
      console.warn("[delete-account] AI quiz cleanup warning:", aiQuizErr.message);
    }

    // Safety, policy acceptances, blocks, reports, suspensions
    await deleteRowsByEq(supa, "user_policy_acceptances", "user_id", userId, true);
    await deleteRowsByEq(supa, "user_blocks", "blocker_user_id", userId, true);
    await deleteRowsByEq(supa, "user_blocks", "blocked_user_id", userId, true);
    await deleteRowsByEq(supa, "content_reports", "reporter_user_id", userId, true);
    await deleteRowsByEq(supa, "content_reports", "target_user_id", userId, true);
    await deleteRowsByEq(supa, "user_suspensions", "user_id", userId, true);

    // Social graph, direct messaging & Quora Q&A
    await deleteRowsByEq(supa, "user_follows", "follower_id", userId, true);
    await deleteRowsByEq(supa, "user_follows", "following_id", userId, true);
    await deleteRowsByEq(supa, "direct_messages", "sender_id", userId, true);
    await deleteRowsByEq(supa, "direct_messages", "recipient_id", userId, true);
    await deleteRowsByEq(supa, "direct_conversations", "participant_a", userId, true);
    await deleteRowsByEq(supa, "direct_conversations", "participant_b", userId, true);
    await deleteRowsByEq(supa, "qa_answer_comments", "author_id", userId, true);
    await deleteRowsByEq(supa, "qa_bookmarks", "user_id", userId, true);
    await deleteRowsByEq(supa, "qa_question_follows", "user_id", userId, true);
    await deleteRowsByEq(supa, "qa_topic_follows", "user_id", userId, true);
    await deleteRowsByEq(supa, "qa_answer_requests", "requester_id", userId, true);
    await deleteRowsByEq(supa, "qa_answer_requests", "requested_user_id", userId, true);
    await deleteRowsByEq(supa, "qa_question_downvotes", "user_id", userId, true);
    await deleteRowsByEq(supa, "qa_answer_downvotes", "user_id", userId, true);
    await deleteRowsByEq(supa, "qa_question_upvotes", "user_id", userId, true);
    await deleteRowsByEq(supa, "qa_answer_upvotes", "user_id", userId, true);
    await deleteRowsByEq(supa, "qa_answers", "author_id", userId, true);
    await deleteRowsByEq(supa, "qa_questions", "author_id", userId, true);

    // Profile last
    await deleteRowsByEq(supa, "profiles", "user_id", userId);

    // 7. Delete the Clerk authentication user
    const clerkRes = await fetch(
      `https://api.clerk.com/v1/users/${encodeURIComponent(userId)}`,
      {
        method: "DELETE",
        headers: {
          Authorization: `Bearer ${clerkSecretKey}`,
          "Content-Type": "application/json",
        },
      },
    );

    if (!clerkRes.ok && clerkRes.status !== 404) {
      console.error("[delete-account] Clerk user deletion failed with status:", clerkRes.status);
      return jsonResponse(
        {
          success: false,
          error:
            "Your IdeaHub+ data was erased, but we could not remove your authentication login. Please email ideahubplus@zohomail.in to complete removal.",
        },
        502,
        corsHeaders,
      );
    }

    return jsonResponse(
      {
        success: true,
        summary: {
          transferredCommunities,
          deletedCommunities,
          removedFiles: removedAvatars + removedResumes + removedPostMedia + removedStudyMaterials,
        },
      },
      200,
      corsHeaders,
    );
  } catch (err) {
    console.error(
      "[delete-account] Error:",
      err instanceof Error ? err.message : "Unknown error",
    );
    return jsonResponse(
      {
        success: false,
        error:
          err instanceof Error
            ? err.message
            : "Could not complete account deletion. Please try again.",
      },
      500,
      corsHeaders,
    );
  }
});
