import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { verifyClerkToken } from "../_shared/auth.ts";
import { buildAppCorsHeaders } from "../_shared/cors.ts";

const BUCKET = "study-materials";
const MAX_PDF_BYTES = 10 * 1024 * 1024; // 10 MB
const SIGNED_URL_TTL_SECONDS = 60;

const ALLOWED_CATEGORIES = new Set([
  "Engineering",
  "Medical",
  "Commerce",
  "Arts",
  "School",
  "Competitive Exams",
  "Programming",
  "Electronics",
  "Mechanical",
  "Civil",
  "Business",
  "Finance",
  "Other",
]);

const ALLOWED_TYPES = new Set([
  "Notes",
  "Previous Year Papers",
  "Books",
  "Cheat Sheets",
  "Lab Manuals",
  "Syllabus",
  "Question Banks",
  "Other",
]);

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const jsonResponse = (
  body: Record<string, unknown>,
  status: number,
  headers: Record<string, string>,
) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...headers, "Content-Type": "application/json" },
  });

function hasPdfMagicBytes(bytes: Uint8Array): boolean {
  if (bytes.length < 5) return false;
  // Allow optional UTF-8 BOM or leading ASCII whitespace before %PDF-
  const maxOffset = Math.min(bytes.length - 5, 32);
  for (let i = 0; i <= maxOffset; i += 1) {
    if (
      bytes[i] === 0x25 && // %
      bytes[i + 1] === 0x50 && // P
      bytes[i + 2] === 0x44 && // D
      bytes[i + 3] === 0x46 && // F
      bytes[i + 4] === 0x2d // -
    ) {
      return true;
    }
  }
  return false;
}

function sanitizePdfFilename(rawName: string): string {
  const base = rawName
    .split(/[\\/]/)
    .pop()
    ?.replace(/[^\w.\- ()]+/g, "_")
    .replace(/_{2,}/g, "_")
    .trim();
  const safeBase = base && base.length > 0 ? base : "study-material.pdf";
  const withExt = safeBase.toLowerCase().endsWith(".pdf") ? safeBase : `${safeBase}.pdf`;
  return withExt.slice(0, 180);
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

  // Always verify Clerk JWT server-side; ignore any x-user-id header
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

  const contentType = (req.headers.get("content-type") || "").toLowerCase();

  try {
    // 1. Multipart Upload Action (strict server-side PDF & 10 MB enforcement)
    if (contentType.includes("multipart/form-data")) {
      const [{ data: suspended }, { data: accepted }] = await Promise.all([
        supa.rpc("is_user_suspended", { p_user_id: callerUserId }),
        supa.rpc("has_accepted_current_policies", { p_user_id: callerUserId }),
      ]);

      if (suspended) {
        return jsonResponse(
          {
            success: false,
            error: "Your account is currently suspended from uploading study materials.",
          },
          403,
          corsHeaders,
        );
      }

      if (!accepted) {
        return jsonResponse(
          {
            success: false,
            code: "POLICY_REQUIRED",
            error: "Please accept the Terms of Service and Community Guidelines before uploading.",
          },
          403,
          corsHeaders,
        );
      }

      const form = await req.formData();
      const fileEntry = form.get("file");
      const titleRaw = form.get("title");
      const descriptionRaw = form.get("description");
      const categoryRaw = form.get("category");
      const materialTypeRaw = form.get("materialType");
      const confirmedRightsRaw = form.get("confirmedRights");

      if (confirmedRightsRaw !== "true") {
        return jsonResponse(
          {
            success: false,
            error: "You must confirm that you have the legal right to share this PDF.",
          },
          400,
          corsHeaders,
        );
      }

      const title = typeof titleRaw === "string" ? titleRaw.trim() : "";
      if (title.length < 2 || title.length > 160) {
        return jsonResponse(
          { success: false, error: "Title must be between 2 and 160 characters." },
          400,
          corsHeaders,
        );
      }

      const description = typeof descriptionRaw === "string" ? descriptionRaw.trim() : "";
      if (description.length > 500) {
        return jsonResponse(
          { success: false, error: "Description must be 500 characters or fewer." },
          400,
          corsHeaders,
        );
      }

      const category = typeof categoryRaw === "string" ? categoryRaw.trim() : "";
      if (!ALLOWED_CATEGORIES.has(category)) {
        return jsonResponse(
          { success: false, error: "Please select a valid study category." },
          400,
          corsHeaders,
        );
      }

      const materialType = typeof materialTypeRaw === "string" ? materialTypeRaw.trim() : "";
      if (!ALLOWED_TYPES.has(materialType)) {
        return jsonResponse(
          { success: false, error: "Please select a valid resource type." },
          400,
          corsHeaders,
        );
      }

      if (!(fileEntry instanceof File)) {
        return jsonResponse(
          { success: false, error: "A PDF file upload is required." },
          400,
          corsHeaders,
        );
      }

      if (fileEntry.size <= 0) {
        return jsonResponse(
          { success: false, error: "The selected PDF file is empty." },
          400,
          corsHeaders,
        );
      }

      if (fileEntry.size > MAX_PDF_BYTES) {
        return jsonResponse(
          { success: false, error: "PDF exceeds the 10 MB maximum file size." },
          413,
          corsHeaders,
        );
      }

      const declaredType = (fileEntry.type || "").toLowerCase();
      const lowerName = (fileEntry.name || "").toLowerCase();
      if (
        (declaredType && declaredType !== "application/pdf") ||
        (!lowerName.endsWith(".pdf") && declaredType !== "application/pdf")
      ) {
        return jsonResponse(
          { success: false, error: "Only PDF files (application/pdf) are accepted." },
          400,
          corsHeaders,
        );
      }

      const buffer = await fileEntry.arrayBuffer();
      const bytes = new Uint8Array(buffer);

      if (bytes.length === 0 || bytes.length > MAX_PDF_BYTES) {
        return jsonResponse(
          { success: false, error: "PDF exceeds the 10 MB maximum file size." },
          413,
          corsHeaders,
        );
      }

      if (!hasPdfMagicBytes(bytes)) {
        return jsonResponse(
          {
            success: false,
            error: "Invalid file signature. Please upload a genuine PDF document.",
          },
          400,
          corsHeaders,
        );
      }

      // Ensure caller has a profiles row for FK integrity
      const { data: existingProfile } = await supa
        .from("profiles")
        .select("user_id")
        .eq("user_id", callerUserId)
        .maybeSingle();

      if (!existingProfile) {
        const { error: profErr } = await supa
          .from("profiles")
          .insert({ user_id: callerUserId });
        if (profErr) {
          throw new Error(`Could not prepare user profile: ${profErr.message}`);
        }
      }

      const safeFileName = sanitizePdfFilename(fileEntry.name || `${title}.pdf`);
      const storagePath = `${callerUserId}/${crypto.randomUUID()}.pdf`;

      const { error: uploadErr } = await supa.storage.from(BUCKET).upload(storagePath, bytes, {
        contentType: "application/pdf",
        upsert: false,
      });

      if (uploadErr) {
        throw new Error(`Storage upload failed: ${uploadErr.message}`);
      }

      const nowIso = new Date().toISOString();
      const { data: insertedRow, error: insertErr } = await supa
        .from("study_materials")
        .insert({
          user_id: callerUserId,
          title,
          description: description || null,
          category,
          material_type: materialType,
          storage_path: storagePath,
          file_name: safeFileName,
          file_size_bytes: bytes.length,
          mime_type: "application/pdf",
          confirmed_rights: true,
          confirmed_rights_at: nowIso,
        })
        .select("*")
        .single();

      if (insertErr || !insertedRow) {
        // Roll back storage object if DB insert fails
        await supa.storage.from(BUCKET).remove([storagePath]);
        throw new Error(insertErr?.message || "Failed to save study material record.");
      }

      return jsonResponse({ success: true, material: insertedRow }, 201, corsHeaders);
    }

    // 2. JSON Actions: download | delete
    let body: Record<string, unknown> = {};
    try {
      const raw = await req.text();
      if (raw.length > 32_768) {
        return jsonResponse({ success: false, error: "Request body too large." }, 413, corsHeaders);
      }
      body = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
    } catch {
      return jsonResponse({ success: false, error: "Invalid JSON body." }, 400, corsHeaders);
    }

    const action = typeof body.action === "string" ? body.action : "";
    const materialId = typeof body.materialId === "string" ? body.materialId.trim() : "";

    if (!UUID_REGEX.test(materialId)) {
      return jsonResponse({ success: false, error: "Valid materialId is required." }, 400, corsHeaders);
    }

    if (action === "download") {
      const { data: row, error: fetchErr } = await supa
        .from("study_materials")
        .select("*")
        .eq("id", materialId)
        .maybeSingle();

      if (fetchErr) throw fetchErr;

      if (!row) {
        return jsonResponse(
          { success: false, error: "Study material not found or has been removed." },
          404,
          corsHeaders,
        );
      }

      if (row.is_hidden) {
        return jsonResponse(
          {
            success: false,
            error: "This study material is hidden by moderation and cannot be downloaded.",
          },
          403,
          corsHeaders,
        );
      }

      // Explicitly verify no open-to-removed moderation decision exists
      const { data: removedReports, error: reportErr } = await supa
        .from("content_reports")
        .select("id")
        .eq("target_type", "study_material")
        .eq("target_id", materialId)
        .eq("status", "action_taken")
        .in("resolution_action", ["hide", "delete"])
        .limit(1);

      if (reportErr) throw reportErr;

      if ((removedReports ?? []).length > 0) {
        return jsonResponse(
          {
            success: false,
            error: "This study material was removed following moderation review and cannot be downloaded.",
          },
          403,
          corsHeaders,
        );
      }

      // Enforce bidirectional blocks
      const { data: isBlocked, error: blockErr } = await supa.rpc("is_blocked_between", {
        p_user_a: callerUserId,
        p_user_b: row.user_id as string,
      });

      if (blockErr) throw blockErr;
      if (isBlocked) {
        return jsonResponse(
          { success: false, error: "This study material is unavailable." },
          403,
          corsHeaders,
        );
      }

      const safeDownloadName = sanitizePdfFilename((row.file_name as string) || `${row.title}.pdf`);
      const { data: signedData, error: signErr } = await supa.storage
        .from(BUCKET)
        .createSignedUrl(row.storage_path as string, SIGNED_URL_TTL_SECONDS, {
          download: safeDownloadName,
        });

      if (signErr || !signedData?.signedUrl) {
        return jsonResponse(
          { success: false, error: "Could not generate download link for this file." },
          500,
          corsHeaders,
        );
      }

      // Increment download_count best-effort
      await supa
        .from("study_materials")
        .update({ download_count: Number(row.download_count ?? 0) + 1 })
        .eq("id", materialId);

      return jsonResponse(
        {
          success: true,
          signedUrl: signedData.signedUrl,
          fileName: safeDownloadName,
          expiresInSeconds: SIGNED_URL_TTL_SECONDS,
        },
        200,
        corsHeaders,
      );
    }

    if (action === "delete") {
      const { data: suspended } = await supa.rpc("is_user_suspended", { p_user_id: callerUserId });
      if (suspended) {
        return jsonResponse(
          { success: false, error: "Suspended accounts cannot delete materials." },
          403,
          corsHeaders,
        );
      }

      const { data: row, error: fetchErr } = await supa
        .from("study_materials")
        .select("id, user_id, storage_path")
        .eq("id", materialId)
        .maybeSingle();

      if (fetchErr) throw fetchErr;
      if (!row) {
        return jsonResponse({ success: false, error: "Study material not found." }, 404, corsHeaders);
      }

      let allowedToDelete = row.user_id === callerUserId;
      if (!allowedToDelete) {
        const { data: isAdmin } = await supa.rpc("has_role", {
          _user_id: callerUserId,
          _role: "admin",
        });
        allowedToDelete = Boolean(isAdmin);
      }

      if (!allowedToDelete) {
        return jsonResponse(
          { success: false, error: "You can only delete your own study materials." },
          403,
          corsHeaders,
        );
      }

      if (row.storage_path) {
        const { error: rmErr } = await supa.storage.from(BUCKET).remove([row.storage_path as string]);
        if (rmErr) {
          console.warn("[study-materials] Storage delete warning:", rmErr.message);
        }
      }

      const { error: delErr } = await supa.from("study_materials").delete().eq("id", materialId);
      if (delErr) throw delErr;

      return jsonResponse({ success: true, deletedId: materialId }, 200, corsHeaders);
    }

    return jsonResponse({ success: false, error: "Unsupported action." }, 400, corsHeaders);
  } catch (err) {
    console.error("[study-materials] Error:", err instanceof Error ? err.message : "Unknown error");
    return jsonResponse(
      {
        success: false,
        error: err instanceof Error ? err.message : "Study materials request failed.",
      },
      500,
      corsHeaders,
    );
  }
});
