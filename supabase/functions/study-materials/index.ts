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
  "Test Papers",
  "Previous Year Papers",
  "Books",
  "Cheat Sheets",
  "Lab Manuals",
  "Syllabus",
  "Question Banks",
  "Other",
]);

const ALLOWED_AUDIENCES = new Set(["school", "college", "all"]);

const ALLOWED_UPLOAD_LICENCES = new Set([
  "Original / Own Work",
  "Permission Granted",
  "CC BY",
  "CC BY-SA",
  "Public Domain",
]);

const OFFICIAL_PROVIDER_DOMAINS: Record<string, string[]> = {
  NCERT: ["ncert.nic.in", "epathshala.nic.in", "epathshala.gov.in", "ciet.nic.in"],
  OpenStax: ["openstax.org"],
  NPTEL: ["nptel.ac.in"],
  "National Digital Library": ["ndl.iitkgp.ac.in", "ndli.gov.in", "ndl.gov.in"],
};

const OFFICIAL_BOOK_TEXT_BLOCKLIST =
  /\b(ncert|openstax|nptel|national digital library|ndli|epathshala)\b/i;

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

function cleanOptionalTag(raw: unknown, maxLen: number): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  return trimmed.slice(0, maxLen);
}

function validateOfficialSourceUrl(rawUrl: unknown, provider: string): string | null {
  if (typeof rawUrl !== "string") return null;
  const trimmed = rawUrl.trim();
  if (!trimmed.startsWith("https://") || trimmed.length > 500) return null;

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }
  if (parsed.protocol !== "https:") return null;

  const host = parsed.hostname.toLowerCase();
  const allowedDomains = OFFICIAL_PROVIDER_DOMAINS[provider];
  if (!allowedDomains) return null;
  const matchesDomain = allowedDomains.some(
    (domain) => host === domain || host.endsWith(`.${domain}`),
  );
  return matchesDomain ? parsed.toString() : null;
}

function validateOptionalHttpsUrl(rawUrl: unknown): string | null {
  if (typeof rawUrl !== "string") return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  if (!trimmed.startsWith("https://") || trimmed.length > 500) return null;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "https:" ? parsed.toString() : null;
  } catch {
    return null;
  }
}

async function ensureProfileRow(
  supa: ReturnType<typeof createClient>,
  userId: string,
): Promise<void> {
  const { data: existingProfile } = await supa
    .from("profiles")
    .select("user_id")
    .eq("user_id", userId)
    .maybeSingle();

  if (!existingProfile) {
    const { error: profErr } = await supa
      .from("profiles")
      .insert({ user_id: userId });
    if (profErr) {
      throw new Error(`Could not prepare user profile: ${profErr.message}`);
    }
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
    // 1. Multipart Upload Action (strict server-side PDF, 10 MB, rights & anti-piracy enforcement)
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

      const audienceRaw = form.get("audience");
      const boardRaw = form.get("board");
      const classLevelRaw = form.get("classLevel");
      const branchRaw = form.get("branch");
      const semesterRaw = form.get("semester");
      const subjectRaw = form.get("subject");
      const licenceRaw = form.get("licence");
      const sourceUrlRaw = form.get("sourceUrl");

      if (confirmedRightsRaw !== "true") {
        return jsonResponse(
          {
            success: false,
            error: "You must confirm that you own this PDF or have permission / an open licence to share it.",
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

      const audience = typeof audienceRaw === "string" ? audienceRaw.trim().toLowerCase() : "all";
      if (!ALLOWED_AUDIENCES.has(audience)) {
        return jsonResponse(
          { success: false, error: "Please select a valid audience (school, college, or all)." },
          400,
          corsHeaders,
        );
      }

      const licence = typeof licenceRaw === "string" ? licenceRaw.trim() : "";
      if (!ALLOWED_UPLOAD_LICENCES.has(licence)) {
        return jsonResponse(
          {
            success: false,
            error: "Please select a valid licence confirming ownership, permission, or open access (CC BY, CC BY-SA, Public Domain).",
          },
          400,
          corsHeaders,
        );
      }

      const subject = cleanOptionalTag(subjectRaw, 120);
      if (!subject || subject.length < 2) {
        return jsonResponse(
          { success: false, error: "Subject is required (at least 2 characters)." },
          400,
          corsHeaders,
        );
      }

      const board = cleanOptionalTag(boardRaw, 80);
      const classLevel = cleanOptionalTag(classLevelRaw, 60);
      const branch = cleanOptionalTag(branchRaw, 100);
      const semester = cleanOptionalTag(semesterRaw, 40);

      let sourceUrl: string | null = null;
      if (typeof sourceUrlRaw === "string" && sourceUrlRaw.trim().length > 0) {
        sourceUrl = validateOptionalHttpsUrl(sourceUrlRaw);
        if (!sourceUrl) {
          return jsonResponse(
            { success: false, error: "Optional source link must be a valid https:// URL." },
            400,
            corsHeaders,
          );
        }
      }

      if (!(fileEntry instanceof File)) {
        return jsonResponse(
          { success: false, error: "A PDF file upload is required." },
          400,
          corsHeaders,
        );
      }

      // Prevent re-hosting official books (NCERT, OpenStax, NPTEL, National Digital Library)
      const combinedText = `${title} ${description} ${fileEntry.name}`;
      if (materialType === "Books" && OFFICIAL_BOOK_TEXT_BLOCKLIST.test(combinedText)) {
        return jsonResponse(
          {
            success: false,
            error:
              "Do not upload or re-host NCERT, OpenStax, NPTEL, or National Digital Library PDFs. Use 'Add Official Book Link' to share their official link instead.",
          },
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

      await ensureProfileRow(supa, callerUserId);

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
          audience,
          board,
          class_level: classLevel,
          branch,
          semester,
          subject,
          licence,
          source_url: sourceUrl,
          official_provider: null,
          approval_status: "pending",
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
        await supa.storage.from(BUCKET).remove([storagePath]);
        throw new Error(insertErr?.message || "Failed to save study material record.");
      }

      return jsonResponse({ success: true, material: insertedRow }, 201, corsHeaders);
    }

    // 2. JSON Actions: submit_official_link | download | delete | review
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

    // 2a. Submit official book link (NCERT, OpenStax, NPTEL, National Digital Library; never re-hosted)
    if (action === "submit_official_link") {
      const [{ data: suspended }, { data: accepted }] = await Promise.all([
        supa.rpc("is_user_suspended", { p_user_id: callerUserId }),
        supa.rpc("has_accepted_current_policies", { p_user_id: callerUserId }),
      ]);

      if (suspended) {
        return jsonResponse(
          { success: false, error: "Your account is currently suspended." },
          403,
          corsHeaders,
        );
      }

      if (!accepted) {
        return jsonResponse(
          {
            success: false,
            code: "POLICY_REQUIRED",
            error: "Please accept the Terms of Service and Community Guidelines before submitting links.",
          },
          403,
          corsHeaders,
        );
      }

      const officialProvider =
        typeof body.officialProvider === "string" ? body.officialProvider.trim() : "";
      if (!Object.prototype.hasOwnProperty.call(OFFICIAL_PROVIDER_DOMAINS, officialProvider)) {
        return jsonResponse(
          {
            success: false,
            error: "Official provider must be NCERT, OpenStax, NPTEL, or National Digital Library.",
          },
          400,
          corsHeaders,
        );
      }

      const validatedUrl = validateOfficialSourceUrl(body.sourceUrl, officialProvider);
      if (!validatedUrl) {
        return jsonResponse(
          {
            success: false,
            error: `Source link must be an official https:// link for ${officialProvider}.`,
          },
          400,
          corsHeaders,
        );
      }

      const title = typeof body.title === "string" ? body.title.trim() : "";
      if (title.length < 2 || title.length > 160) {
        return jsonResponse(
          { success: false, error: "Title must be between 2 and 160 characters." },
          400,
          corsHeaders,
        );
      }

      const description = typeof body.description === "string" ? body.description.trim() : "";
      if (description.length > 500) {
        return jsonResponse(
          { success: false, error: "Description must be 500 characters or fewer." },
          400,
          corsHeaders,
        );
      }

      const category = typeof body.category === "string" ? body.category.trim() : "";
      if (!ALLOWED_CATEGORIES.has(category)) {
        return jsonResponse(
          { success: false, error: "Please select a valid category." },
          400,
          corsHeaders,
        );
      }

      const audience = typeof body.audience === "string" ? body.audience.trim().toLowerCase() : "all";
      if (!ALLOWED_AUDIENCES.has(audience)) {
        return jsonResponse(
          { success: false, error: "Please select a valid audience." },
          400,
          corsHeaders,
        );
      }

      const subject = cleanOptionalTag(body.subject, 120);
      if (!subject || subject.length < 2) {
        return jsonResponse(
          { success: false, error: "Subject is required (at least 2 characters)." },
          400,
          corsHeaders,
        );
      }

      await ensureProfileRow(supa, callerUserId);

      const { data: insertedRow, error: insertErr } = await supa
        .from("study_materials")
        .insert({
          user_id: callerUserId,
          title,
          description: description || null,
          category,
          material_type: "Books",
          audience,
          board: cleanOptionalTag(body.board, 80),
          class_level: cleanOptionalTag(body.classLevel, 60),
          branch: cleanOptionalTag(body.branch, 100),
          semester: cleanOptionalTag(body.semester, 40),
          subject,
          licence: "Official Source Link",
          source_url: validatedUrl,
          official_provider: officialProvider,
          approval_status: "pending",
          storage_path: null,
          file_name: null,
          file_size_bytes: null,
          mime_type: null,
          confirmed_rights: false,
          confirmed_rights_at: null,
        })
        .select("*")
        .single();

      if (insertErr || !insertedRow) {
        throw new Error(insertErr?.message || "Failed to submit official book link.");
      }

      return jsonResponse({ success: true, material: insertedRow }, 201, corsHeaders);
    }

    const materialId = typeof body.materialId === "string" ? body.materialId.trim() : "";
    if (!UUID_REGEX.test(materialId)) {
      return jsonResponse({ success: false, error: "Valid materialId is required." }, 400, corsHeaders);
    }

    // 2b. Download PDF (gated by approval, rights/open licence, moderation, and blocks)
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

      const { data: isAdminData } = await supa.rpc("has_role", {
        _user_id: callerUserId,
        _role: "admin",
      });
      const isAdmin = Boolean(isAdminData);
      const isOwner = row.user_id === callerUserId;

      if (row.is_hidden && !isAdmin) {
        return jsonResponse(
          {
            success: false,
            error: "This study material is hidden by moderation and cannot be downloaded.",
          },
          403,
          corsHeaders,
        );
      }

      if (row.approval_status !== "approved" && !isOwner && !isAdmin) {
        return jsonResponse(
          {
            success: false,
            error: "This study material is still waiting for admin approval.",
          },
          403,
          corsHeaders,
        );
      }

      if (!row.storage_path) {
        return jsonResponse(
          {
            success: false,
            error: "This entry links to an official external source. Open its official link instead.",
          },
          400,
          corsHeaders,
        );
      }

      const hasValidLicence =
        row.confirmed_rights === true || ALLOWED_UPLOAD_LICENCES.has(String(row.licence ?? ""));
      if (!hasValidLicence) {
        return jsonResponse(
          {
            success: false,
            error: "Free download is disabled because ownership/open licence verification is missing.",
          },
          403,
          corsHeaders,
        );
      }

      const { data: removedReports, error: reportErr } = await supa
        .from("content_reports")
        .select("id")
        .eq("target_type", "study_material")
        .eq("target_id", materialId)
        .eq("status", "action_taken")
        .in("resolution_action", ["hide", "delete"])
        .limit(1);

      if (reportErr) throw reportErr;

      if ((removedReports ?? []).length > 0 && !isAdmin) {
        return jsonResponse(
          {
            success: false,
            error: "This study material was removed following moderation review and cannot be downloaded.",
          },
          403,
          corsHeaders,
        );
      }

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

    // 2c. Admin Review (approve or reject pending uploads / links)
    if (action === "review") {
      const { data: isAdmin } = await supa.rpc("has_role", {
        _user_id: callerUserId,
        _role: "admin",
      });

      if (!isAdmin) {
        return jsonResponse(
          { success: false, error: "Admin permissions are required to review materials." },
          403,
          corsHeaders,
        );
      }

      const decision = typeof body.decision === "string" ? body.decision.trim() : "";
      if (decision !== "approved" && decision !== "rejected") {
        return jsonResponse(
          { success: false, error: "Decision must be 'approved' or 'rejected'." },
          400,
          corsHeaders,
        );
      }

      const reason =
        typeof body.reason === "string" ? body.reason.trim().slice(0, 400) : null;

      const { data: updated, error: updErr } = await supa
        .from("study_materials")
        .update({
          approval_status: decision,
          reviewed_by: callerUserId,
          reviewed_at: new Date().toISOString(),
          rejection_reason: decision === "rejected" ? reason || "Did not meet library guidelines." : null,
          is_hidden: false,
        })
        .eq("id", materialId)
        .select("*")
        .maybeSingle();

      if (updErr) throw updErr;
      if (!updated) {
        return jsonResponse({ success: false, error: "Study material not found." }, 404, corsHeaders);
      }

      return jsonResponse({ success: true, material: updated }, 200, corsHeaders);
    }

    // 2d. Delete (owner or admin)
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
