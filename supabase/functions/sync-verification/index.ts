import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { verifyClerkToken } from '../_shared/auth.ts';
import { buildAppCorsHeaders } from '../_shared/cors.ts';

type ClerkEmailAddress = {
  id: string;
  email_address?: string;
  verification?: { status?: string } | null;
};

type ClerkUserResponse = {
  id: string;
  first_name?: string | null;
  last_name?: string | null;
  username?: string | null;
  image_url?: string | null;
  primary_email_address_id?: string | null;
  email_addresses?: ClerkEmailAddress[];
};

Deno.serve(async (req) => {
  const { allowed: originAllowed, headers: corsHeaders } = buildAppCorsHeaders(req);

  if (req.method === 'OPTIONS') {
    return new Response(null, { status: originAllowed ? 204 : 403, headers: corsHeaders });
  }

  if (!originAllowed) {
    return new Response(
      JSON.stringify({ success: false, error: 'Origin not allowed.' }),
      { status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
    );
  }

  if (req.method !== 'POST') {
    return new Response(
      JSON.stringify({ success: false, error: 'Method not allowed' }),
      { status: 405, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
    );
  }

  const respond = (status: number, body: Record<string, unknown>) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });

  try {
    let userId: string;
    try {
      userId = await verifyClerkToken(req.headers.get('Authorization'));
    } catch (e) {
      return respond(401, {
        success: false,
        error: e instanceof Error ? e.message : 'Unauthorized',
      });
    }

    const clerkSecretKey = Deno.env.get('CLERK_SECRET_KEY');
    const supabaseUrl = Deno.env.get('SUPABASE_URL');
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');

    if (!clerkSecretKey || !supabaseUrl || !serviceRoleKey) {
      console.error('Missing required server environment configuration');
      return respond(500, { success: false, error: 'Server configuration error' });
    }

    // Fetch authoritative user & primary email verification status from Clerk Backend API
    const clerkRes = await fetch(
      `https://api.clerk.com/v1/users/${encodeURIComponent(userId)}`,
      {
        headers: {
          Authorization: `Bearer ${clerkSecretKey}`,
          'Content-Type': 'application/json',
        },
      },
    );

    if (!clerkRes.ok) {
      console.error('Clerk user lookup failed with status:', clerkRes.status);
      return respond(502, { success: false, error: 'Could not verify account status' });
    }

    const clerkUser = (await clerkRes.json()) as ClerkUserResponse;
    const emails = Array.isArray(clerkUser.email_addresses) ? clerkUser.email_addresses : [];
    const primaryEmail =
      emails.find((e) => e.id === clerkUser.primary_email_address_id) ?? null;

    const email = primaryEmail?.email_address?.trim().toLowerCase() || null;
    const emailVerified = Boolean(
      email && primaryEmail?.verification?.status === 'verified',
    );

    // Only write email, email_verified, and user_verifications if the primary email is verified in Clerk
    if (!emailVerified || !email) {
      return respond(403, {
        success: false,
        verified: false,
        error: 'Primary email is not verified',
      });
    }

    const domain = email.includes('@') ? email.split('@')[1] : null;
    const derivedName =
      [clerkUser.first_name, clerkUser.last_name].filter(Boolean).join(' ').trim() ||
      clerkUser.username ||
      'User';

    const supa = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false },
    });

    const { data: existingProfile, error: fetchError } = await supa
      .from('profiles')
      .select('*')
      .eq('user_id', userId)
      .maybeSingle();

    if (fetchError) {
      console.error('Profile lookup failed:', fetchError.message);
      return respond(500, { success: false, error: 'Failed to load profile' });
    }

    let profile: Record<string, unknown> | null = null;
    const nowIso = new Date().toISOString();

    if (existingProfile) {
      const patch: Record<string, unknown> = {
        email,
        email_verified: true,
      };
      if (!existingProfile.display_name && derivedName) {
        patch.display_name = derivedName;
      }
      if (!existingProfile.avatar_url && clerkUser.image_url) {
        patch.avatar_url = clerkUser.image_url;
      }

      const { data: updated, error: updateError } = await supa
        .from('profiles')
        .update(patch)
        .eq('user_id', userId)
        .select('*')
        .single();

      if (updateError) {
        console.error('Profile update failed:', updateError.message);
        return respond(500, { success: false, error: 'Failed to sync profile' });
      }
      profile = updated;
    } else {
      const { data: inserted, error: insertError } = await supa
        .from('profiles')
        .insert({
          user_id: userId,
          display_name: derivedName,
          avatar_url: clerkUser.image_url ?? null,
          email,
          email_verified: true,
        })
        .select('*')
        .single();

      if (insertError) {
        console.error('Profile insert failed:', insertError.message);
        return respond(500, { success: false, error: 'Failed to create profile' });
      }
      profile = inserted;
    }

    const { data: existingVerif } = await supa
      .from('user_verifications')
      .select('verified_at')
      .eq('user_id', userId)
      .eq('kind', 'email')
      .maybeSingle();

    const { error: verifError } = await supa
      .from('user_verifications')
      .upsert(
        {
          user_id: userId,
          kind: 'email',
          status: 'verified',
          verified_at: existingVerif?.verified_at ?? nowIso,
          meta: {
            provider: 'clerk',
            domain,
          },
        },
        { onConflict: 'user_id,kind' },
      );

    if (verifError) {
      console.error('Verification record sync failed:', verifError.message);
      return respond(500, { success: false, error: 'Failed to sync verification record' });
    }

    const { data: portalAccess, error: portalError } = await supa.rpc(
      'refresh_portal_access',
      { p_user_id: userId },
    );

    if (portalError) {
      console.error('Portal access refresh failed:', portalError.message);
      return respond(500, { success: false, error: 'Failed to refresh portal access' });
    }

    // Detect & remove any other existing profiles that use the exact same verified email ID.
    const duplicateProfiles: Array<{
      user_id: string;
      display_name: string | null;
      email: string | null;
    }> = [];
    let duplicateDeleted = 0;

    const { data: sameEmailProfiles } = await supa
      .from('profiles')
      .select('user_id, display_name, email')
      .ilike('email', email)
      .neq('user_id', userId);

    const dupRows = (sameEmailProfiles ?? []) as Array<{
      user_id: string;
      display_name: string | null;
      email: string | null;
    }>;

    const safeDeleteEq = async (table: string, col: string, val: string) => {
      try {
        await supa.from(table).delete().eq(col, val);
      } catch {
        /* ignore optional/missing tables */
      }
    };

    for (const dup of dupRows) {
      const dupId = dup.user_id;
      if (!dupId || dupId === userId) continue;
      duplicateProfiles.push(dup);

      // Reassign any communities owned by the duplicate profile so FKs remain intact.
      try {
        await supa
          .from('communities')
          .update({ admin_user_id: userId })
          .eq('admin_user_id', dupId);
      } catch {
        /* ignore */
      }

      const { data: dupGoals } = await supa
        .from('goals')
        .select('id')
        .eq('user_id', dupId);
      const dupGoalIds = (dupGoals ?? []).map((g) => g.id as string);
      if (dupGoalIds.length > 0) {
        try {
          await supa.from('goal_progress').delete().in('goal_id', dupGoalIds);
          await supa.from('goal_completions').delete().in('goal_id', dupGoalIds);
        } catch {
          /* ignore */
        }
      }

      await safeDeleteEq('goal_completions', 'user_id', dupId);
      await safeDeleteEq('goals', 'user_id', dupId);
      await safeDeleteEq('community_posts', 'user_id', dupId);
      await safeDeleteEq('community_members', 'user_id', dupId);
      await safeDeleteEq('notifications', 'user_id', dupId);
      await safeDeleteEq('user_follows', 'follower_id', dupId);
      await safeDeleteEq('user_follows', 'following_id', dupId);
      await safeDeleteEq('direct_messages', 'sender_id', dupId);
      await safeDeleteEq('direct_messages', 'recipient_id', dupId);
      await safeDeleteEq('direct_conversations', 'participant_a', dupId);
      await safeDeleteEq('direct_conversations', 'participant_b', dupId);
      await safeDeleteEq('portal_access', 'user_id', dupId);
      await safeDeleteEq('user_verifications', 'user_id', dupId);
      await safeDeleteEq('user_roles', 'user_id', dupId);
      await safeDeleteEq('user_education', 'user_id', dupId);
      await safeDeleteEq('professional_profile', 'user_id', dupId);
      await safeDeleteEq('resume_import_history', 'user_id', dupId);
      await safeDeleteEq('resume_reports', 'user_id', dupId);
      await safeDeleteEq('user_appearance_settings', 'user_id', dupId);
      await safeDeleteEq('user_coins', 'user_id', dupId);
      await safeDeleteEq('daily_rewards', 'user_id', dupId);
      await safeDeleteEq('coin_transactions', 'user_id', dupId);

      const { error: delDupErr } = await supa
        .from('profiles')
        .delete()
        .eq('user_id', dupId);

      if (!delDupErr) {
        duplicateDeleted += 1;
      } else {
        console.warn('Could not delete duplicate profile:', dupId, delDupErr.message);
      }
    }

    return respond(200, {
      success: true,
      verified: true,
      profile,
      portal_access: portalAccess ?? null,
      duplicate_profiles_found: duplicateProfiles.length,
      duplicate_profiles_deleted: duplicateDeleted,
      duplicate_profiles: duplicateProfiles,
    });
  } catch (err) {
    console.error('sync-verification error:', err instanceof Error ? err.message : 'Unknown error');
    return respond(500, { success: false, error: 'Internal server error' });
  }
});
