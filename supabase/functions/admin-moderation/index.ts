import { createClient, type SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";
import { verifyClerkToken } from "../_shared/auth.ts";
import { buildAppCorsHeaders } from "../_shared/cors.ts";

type TargetType = "post" | "comment" | "user" | "community" | "study_material";
type Decision = "dismiss" | "hide" | "delete" | "suspend";

interface ReportRow {
  id: string;
  reporter_user_id: string;
  target_type: TargetType;
  target_id: string;
  target_user_id: string | null;
  community_id: string | null;
  reason: string;
  details: string | null;
  status: string;
  resolution_action: string | null;
  resolution_note: string | null;
  resolved_by: string | null;
  resolved_at: string | null;
  created_at: string;
}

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

async function resolveTargetOwner(
  supa: SupabaseClient,
  report: ReportRow,
): Promise<string | null> {
  if (report.target_user_id) return report.target_user_id;
  if (report.target_type === "user") return report.target_id;
  if (report.target_type === "post") {
    const { data } = await supa
      .from("community_posts")
      .select("user_id")
      .eq("id", report.target_id)
      .maybeSingle();
    return (data?.user_id as string | undefined) ?? null;
  }
  if (report.target_type === "comment") {
    const { data } = await supa
      .from("post_comments")
      .select("user_id")
      .eq("id", report.target_id)
      .maybeSingle();
    return (data?.user_id as string | undefined) ?? null;
  }
  if (report.target_type === "community") {
    const { data } = await supa
      .from("communities")
      .select("admin_user_id")
      .eq("id", report.target_id)
      .maybeSingle();
    return (data?.admin_user_id as string | undefined) ?? null;
  }
  if (report.target_type === "study_material") {
    const { data } = await supa
      .from("study_materials")
      .select("user_id")
      .eq("id", report.target_id)
      .maybeSingle();
    return (data?.user_id as string | undefined) ?? null;
  }
  return null;
}

async function deletePostMedia(
  supa: SupabaseClient,
  media: unknown,
  communityId: string,
  authorId: string,
): Promise<void> {
  if (!Array.isArray(media)) return;
  const paths: string[] = [];
  for (const item of media) {
    if (item && typeof item === "object") {
      const m = item as Record<string, unknown>;
      const p =
        extractBucketPath(typeof m.path === "string" ? m.path : null, "post-media") ??
        extractBucketPath(typeof m.url === "string" ? m.url : null, "post-media");
      // Media paths are user-supplied: only remove files in this author's own folder.
      if (p && !p.includes("..") && p.startsWith(`${communityId}/${authorId}/`)) paths.push(p);
    }
  }
  if (paths.length > 0) {
    await supa.storage.from("post-media").remove(paths);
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

  let callerUserId: string;
  try {
    callerUserId = await verifyClerkToken(req.headers.get("Authorization"));
  } catch (e) {
    return jsonResponse(
      { success: false, error: e instanceof Error ? e.message : "Authentication required." },
      401,
      corsHeaders,
    );
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !serviceRoleKey) {
    return jsonResponse({ success: false, error: "Server configuration error." }, 500, corsHeaders);
  }

  const supa = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false },
  });

  // Enforce admin role server-side using has_role()
  const { data: isAdmin, error: roleErr } = await supa.rpc("has_role", {
    _user_id: callerUserId,
    _role: "admin",
  });
  if (roleErr || !isAdmin) {
    return jsonResponse(
      { success: false, error: "Forbidden: administrator access required." },
      403,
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

  const action = typeof body.action === "string" ? body.action : "list";

  try {
    if (action === "list") {
      const [
        { data: reports, error: reportsErr },
        { data: suspensions, error: suspErr },
        { data: instRows, error: instErr },
        { data: compRows, error: compErr },
      ] = await Promise.all([
        supa
          .from("content_reports")
          .select("*")
          .order("created_at", { ascending: false })
          .limit(200),
        supa
          .from("user_suspensions")
          .select("*")
          .order("created_at", { ascending: false })
          .limit(100),
        supa
          .from("institution_requests")
          .select("*")
          .eq("status", "pending")
          .order("created_at", { ascending: true }),
        supa
          .from("company_requests")
          .select("*")
          .eq("status", "pending")
          .order("created_at", { ascending: true }),
      ]);

      if (reportsErr) throw reportsErr;
      if (suspErr) throw suspErr;
      if (instErr) throw instErr;
      if (compErr) throw compErr;

      const typedReports = (reports ?? []) as ReportRow[];
      const userIds = new Set<string>();
      const postIds = new Set<string>();
      const commentIds = new Set<string>();
      const communityIds = new Set<string>();
      const studyMaterialIds = new Set<string>();

      for (const r of typedReports) {
        userIds.add(r.reporter_user_id);
        if (r.target_user_id) userIds.add(r.target_user_id);
        if (r.target_type === "user") userIds.add(r.target_id);
        if (r.target_type === "post") postIds.add(r.target_id);
        if (r.target_type === "comment") commentIds.add(r.target_id);
        if (r.target_type === "community") communityIds.add(r.target_id);
        if (r.target_type === "study_material") studyMaterialIds.add(r.target_id);
        if (r.community_id) communityIds.add(r.community_id);
      }
      for (const s of suspensions ?? []) {
        userIds.add(s.user_id as string);
      }

      const [profilesRes, postsRes, commentsRes, communitiesRes, materialsRes] = await Promise.all([
        userIds.size > 0
          ? supa
              .from("profiles")
              .select("user_id, display_name, email, avatar_url")
              .in("user_id", Array.from(userIds))
          : Promise.resolve({ data: [] }),
        postIds.size > 0
          ? supa
              .from("community_posts")
              .select("id, title, content, user_id, community_id, is_hidden, created_at")
              .in("id", Array.from(postIds))
          : Promise.resolve({ data: [] }),
        commentIds.size > 0
          ? supa
              .from("post_comments")
              .select("id, content, user_id, post_id, community_id, is_hidden, created_at")
              .in("id", Array.from(commentIds))
          : Promise.resolve({ data: [] }),
        communityIds.size > 0
          ? supa
              .from("communities")
              .select("id, name, description, admin_user_id, member_count, is_hidden")
              .in("id", Array.from(communityIds))
          : Promise.resolve({ data: [] }),
        studyMaterialIds.size > 0
          ? supa
              .from("study_materials")
              .select("id, title, category, material_type, file_name, file_size_bytes, user_id, is_hidden, created_at")
              .in("id", Array.from(studyMaterialIds))
          : Promise.resolve({ data: [] }),
      ]);

      const profileMap = new Map<
        string,
        { user_id: string; display_name: string | null; email: string | null; avatar_url: string | null }
      >();
      for (const p of profilesRes.data ?? []) {
        profileMap.set(p.user_id as string, {
          user_id: p.user_id as string,
          display_name: (p.display_name as string | null) ?? null,
          email: (p.email as string | null) ?? null,
          avatar_url: (p.avatar_url as string | null) ?? null,
        });
      }

      const postMap = new Map<string, Record<string, unknown>>();
      for (const p of postsRes.data ?? []) {
        postMap.set(p.id as string, p as Record<string, unknown>);
      }

      const commentMap = new Map<string, Record<string, unknown>>();
      for (const c of commentsRes.data ?? []) {
        commentMap.set(c.id as string, c as Record<string, unknown>);
      }

      const communityMap = new Map<string, Record<string, unknown>>();
      for (const c of communitiesRes.data ?? []) {
        communityMap.set(c.id as string, c as Record<string, unknown>);
      }

      const materialMap = new Map<string, Record<string, unknown>>();
      for (const m of materialsRes.data ?? []) {
        materialMap.set(m.id as string, m as Record<string, unknown>);
      }

      const activeSuspensionSet = new Set<string>(
        (suspensions ?? [])
          .filter(
            (s) =>
              s.active === true &&
              (!s.suspended_until || new Date(s.suspended_until as string).getTime() > Date.now()),
          )
          .map((s) => s.user_id as string),
      );

      const enrichedReports = typedReports.map((r) => {
        const reporter = profileMap.get(r.reporter_user_id) ?? null;
        const targetUserId = r.target_user_id || (r.target_type === "user" ? r.target_id : null);
        const targetUser = targetUserId ? profileMap.get(targetUserId) ?? null : null;

        let targetPreview: Record<string, unknown> | null = null;
        if (r.target_type === "post") {
          targetPreview = postMap.get(r.target_id) ?? null;
        } else if (r.target_type === "comment") {
          targetPreview = commentMap.get(r.target_id) ?? null;
        } else if (r.target_type === "community") {
          targetPreview = communityMap.get(r.target_id) ?? null;
        } else if (r.target_type === "study_material") {
          targetPreview = materialMap.get(r.target_id) ?? null;
        } else if (r.target_type === "user") {
          targetPreview = targetUser
            ? { ...targetUser, is_suspended: activeSuspensionSet.has(r.target_id) }
            : { user_id: r.target_id, is_suspended: activeSuspensionSet.has(r.target_id) };
        }

        const communityInfo = r.community_id ? communityMap.get(r.community_id) ?? null : null;

        return {
          ...r,
          reporter,
          target_user: targetUser,
          target_user_suspended: targetUserId ? activeSuspensionSet.has(targetUserId) : false,
          target_preview: targetPreview,
          community_name: (communityInfo?.name as string | undefined) ?? null,
        };
      });

      const enrichedSuspensions = (suspensions ?? []).map((s) => ({
        ...s,
        user: profileMap.get(s.user_id as string) ?? null,
      }));

      return jsonResponse(
        {
          success: true,
          reports: enrichedReports,
          suspensions: enrichedSuspensions,
          institutionRequests: instRows ?? [],
          companyRequests: compRows ?? [],
        },
        200,
        corsHeaders,
      );
    }

    if (action === "resolve_report") {
      const reportId = typeof body.reportId === "string" ? body.reportId.trim() : "";
      const decision = typeof body.decision === "string" ? (body.decision as Decision) : null;
      const note = typeof body.note === "string" ? body.note.trim().slice(0, 500) : "";
      const suspendDays =
        typeof body.suspendDays === "number" && Number.isFinite(body.suspendDays) && body.suspendDays > 0
          ? Math.min(Math.round(body.suspendDays), 3650)
          : null;
      const hideTarget = Boolean(body.hideTarget);

      if (!reportId || !decision || !["dismiss", "hide", "delete", "suspend"].includes(decision)) {
        return jsonResponse(
          { success: false, error: "Invalid moderation decision." },
          400,
          corsHeaders,
        );
      }

      const { data: reportRow, error: fetchErr } = await supa
        .from("content_reports")
        .select("*")
        .eq("id", reportId)
        .maybeSingle();

      if (fetchErr || !reportRow) {
        return jsonResponse({ success: false, error: "Report not found." }, 404, corsHeaders);
      }

      const report = reportRow as ReportRow;
      const nowIso = new Date().toISOString();

      if (decision === "dismiss") {
        const { error: updErr } = await supa
          .from("content_reports")
          .update({
            status: "dismissed",
            resolution_action: "dismiss",
            resolution_note: note || null,
            resolved_by: callerUserId,
            resolved_at: nowIso,
          })
          .eq("id", report.id);
        if (updErr) throw updErr;

        return jsonResponse({ success: true, action: "dismiss" }, 200, corsHeaders);
      }

      if (decision === "hide") {
        if (report.target_type === "post") {
          await supa
            .from("community_posts")
            .update({ is_hidden: true })
            .eq("id", report.target_id);
        } else if (report.target_type === "comment") {
          await supa
            .from("post_comments")
            .update({ is_hidden: true })
            .eq("id", report.target_id);
        } else if (report.target_type === "community") {
          await supa
            .from("communities")
            .update({ is_hidden: true })
            .eq("id", report.target_id);
        } else if (report.target_type === "study_material") {
          await supa
            .from("study_materials")
            .update({ is_hidden: true })
            .eq("id", report.target_id);
        } else if (report.target_type === "user") {
          const targetUid = await resolveTargetOwner(supa, report);
          if (targetUid) {
            await Promise.all([
              supa.from("community_posts").update({ is_hidden: true }).eq("user_id", targetUid),
              supa.from("post_comments").update({ is_hidden: true }).eq("user_id", targetUid),
              supa.from("feed_items").update({ is_hidden: true }).eq("author_user_id", targetUid),
              supa.from("communities").update({ is_hidden: true }).eq("admin_user_id", targetUid),
              supa.from("study_materials").update({ is_hidden: true }).eq("user_id", targetUid),
            ]);
          }
        }

        const { error: updErr } = await supa
          .from("content_reports")
          .update({
            status: "action_taken",
            resolution_action: "hide",
            resolution_note: note || "Target hidden by moderator",
            resolved_by: callerUserId,
            resolved_at: nowIso,
          })
          .eq("id", report.id);
        if (updErr) throw updErr;

        return jsonResponse({ success: true, action: "hide" }, 200, corsHeaders);
      }

      if (decision === "delete") {
        if (report.target_type === "user") {
          return jsonResponse(
            {
              success: false,
              error: "User accounts cannot be deleted from the report queue; suspend the user instead.",
            },
            400,
            corsHeaders,
          );
        }

        if (report.target_type === "post") {
          const { data: post } = await supa
            .from("community_posts")
            .select("id, media, community_id, user_id")
            .eq("id", report.target_id)
            .maybeSingle();
          if (post) {
            await deletePostMedia(supa, post.media, post.community_id as string, post.user_id as string);
            await supa.from("post_comments").delete().eq("post_id", report.target_id);
            await supa.from("community_posts").delete().eq("id", report.target_id);
          }
        } else if (report.target_type === "comment") {
          await supa.from("post_comments").delete().eq("id", report.target_id);
        } else if (report.target_type === "community") {
          const { data: commPosts } = await supa
            .from("community_posts")
            .select("id, media, community_id, user_id")
            .eq("community_id", report.target_id);
          for (const cp of commPosts ?? []) {
            await deletePostMedia(supa, cp.media, cp.community_id as string, cp.user_id as string);
          }
          await supa.from("feed_items").delete().eq("community_id", report.target_id);
          await supa.from("communities").delete().eq("id", report.target_id);
        } else if (report.target_type === "study_material") {
          const { data: mat } = await supa
            .from("study_materials")
            .select("id, storage_path")
            .eq("id", report.target_id)
            .maybeSingle();
          if (mat?.storage_path) {
            await supa.storage.from("study-materials").remove([mat.storage_path as string]);
          }
          await supa.from("study_materials").delete().eq("id", report.target_id);
        }

        const { error: updErr } = await supa
          .from("content_reports")
          .update({
            status: "action_taken",
            resolution_action: "delete",
            resolution_note: note || "Target deleted by moderator",
            resolved_by: callerUserId,
            resolved_at: nowIso,
          })
          .eq("id", report.id);
        if (updErr) throw updErr;

        return jsonResponse({ success: true, action: "delete" }, 200, corsHeaders);
      }

      // decision === "suspend"
      const targetUid = await resolveTargetOwner(supa, report);
      if (!targetUid) {
        return jsonResponse(
          { success: false, error: "Could not determine the user associated with this report." },
          400,
          corsHeaders,
        );
      }
      if (targetUid === callerUserId) {
        return jsonResponse(
          { success: false, error: "You cannot suspend your own administrator account." },
          400,
          corsHeaders,
        );
      }

      const suspendedUntil = suspendDays
        ? new Date(Date.now() + suspendDays * 86_400_000).toISOString()
        : null;

      const { error: suspErr } = await supa.from("user_suspensions").upsert(
        {
          user_id: targetUid,
          reason: note || report.reason,
          suspended_by: callerUserId,
          suspended_until: suspendedUntil,
          active: true,
        },
        { onConflict: "user_id" },
      );
      if (suspErr) throw suspErr;

      if (hideTarget) {
        if (report.target_type === "post") {
          await supa.from("community_posts").update({ is_hidden: true }).eq("id", report.target_id);
        } else if (report.target_type === "comment") {
          await supa.from("post_comments").update({ is_hidden: true }).eq("id", report.target_id);
        } else if (report.target_type === "community") {
          await supa.from("communities").update({ is_hidden: true }).eq("id", report.target_id);
        } else if (report.target_type === "study_material") {
          await supa.from("study_materials").update({ is_hidden: true }).eq("id", report.target_id);
        }
      }

      const { error: updErr } = await supa
        .from("content_reports")
        .update({
          status: "action_taken",
          resolution_action: "suspend",
          resolution_note: note || `User suspended${suspendDays ? ` for ${suspendDays} days` : " indefinitely"}`,
          resolved_by: callerUserId,
          resolved_at: nowIso,
        })
        .eq("id", report.id);
      if (updErr) throw updErr;

      return jsonResponse({ success: true, action: "suspend", targetUserId: targetUid }, 200, corsHeaders);
    }

    if (action === "unhide_target") {
      const targetType = typeof body.targetType === "string" ? body.targetType : "";
      const targetId = typeof body.targetId === "string" ? body.targetId.trim() : "";
      if (!targetId || !["post", "comment", "community", "study_material"].includes(targetType)) {
        return jsonResponse({ success: false, error: "Invalid unhide request." }, 400, corsHeaders);
      }
      if (targetType === "post") {
        await supa.from("community_posts").update({ is_hidden: false }).eq("id", targetId);
      } else if (targetType === "comment") {
        await supa.from("post_comments").update({ is_hidden: false }).eq("id", targetId);
      } else if (targetType === "study_material") {
        await supa.from("study_materials").update({ is_hidden: false }).eq("id", targetId);
      } else {
        await supa.from("communities").update({ is_hidden: false }).eq("id", targetId);
      }
      return jsonResponse({ success: true }, 200, corsHeaders);
    }

    if (action === "unsuspend_user") {
      const targetUserId = typeof body.targetUserId === "string" ? body.targetUserId.trim() : "";
      if (!targetUserId) {
        return jsonResponse({ success: false, error: "targetUserId is required." }, 400, corsHeaders);
      }
      const { error: unsuspErr } = await supa
        .from("user_suspensions")
        .update({ active: false })
        .eq("user_id", targetUserId);
      if (unsuspErr) throw unsuspErr;
      return jsonResponse({ success: true }, 200, corsHeaders);
    }

    if (action === "decide_catalog_request") {
      const table = typeof body.table === "string" ? body.table : "";
      const requestId = typeof body.requestId === "string" ? body.requestId.trim() : "";
      const approve = Boolean(body.approve);

      if (!requestId || (table !== "institution_requests" && table !== "company_requests")) {
        return jsonResponse({ success: false, error: "Invalid request parameters." }, 400, corsHeaders);
      }

      const { data: reqRow, error: fetchErr } = await supa
        .from(table)
        .select("*")
        .eq("id", requestId)
        .maybeSingle();

      if (fetchErr || !reqRow) {
        return jsonResponse({ success: false, error: "Catalog request not found." }, 404, corsHeaders);
      }

      if (approve) {
        const target = table === "institution_requests" ? "institutions" : "companies";
        const p = (reqRow.payload ?? {}) as Record<string, string>;
        const insertBody: Record<string, unknown> = { name: p.name, status: "active" };
        if (target === "companies") {
          if (p.industry) insertBody.industry = p.industry;
          if (p.website) insertBody.website = p.website;
        }
        const { error: insErr } = await supa.from(target).insert(insertBody);
        if (insErr) throw insErr;
      }

      const { error: updErr } = await supa
        .from(table)
        .update({
          status: approve ? "approved" : "rejected",
          reviewer_id: callerUserId,
          reviewed_at: new Date().toISOString(),
        })
        .eq("id", requestId);
      if (updErr) throw updErr;

      return jsonResponse({ success: true, approved: approve }, 200, corsHeaders);
    }

    return jsonResponse({ success: false, error: "Unsupported action." }, 400, corsHeaders);
  } catch (err) {
    console.error("[admin-moderation] Error:", err instanceof Error ? err.message : "Unknown error");
    return jsonResponse(
      {
        success: false,
        error: err instanceof Error ? err.message : "Moderation action failed.",
      },
      500,
      corsHeaders,
    );
  }
});
