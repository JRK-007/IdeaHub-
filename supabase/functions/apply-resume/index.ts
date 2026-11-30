// Apply reviewed resume data with intelligent merging.
// Scalar fields arrive already resolved by the review UI (accept/keep/edit).
// Arrays are merged here by domain-specific keys: duplicates are updated,
// new entries appended. Coin rewards fire when sections actually gain data.
import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors';
import { verifyClerkToken } from '../_shared/auth.ts';
import { createClient } from 'npm:@supabase/supabase-js@2';
import {
  type EducationRow, type ExperienceRow, type LinkRow,
  isSocialUrl, linkKey, toEducation, toExperience, toLinks,
} from '../_shared/profileShape.ts';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SERVICE_ROLE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

type LinkItem = { label?: string; url: string; type?: string };
type Skill = { name: string; category?: string };
type ExperienceEntry = {
  title?: string;
  company?: string;
  start_date?: string;
  end_date?: string;
  start?: string;
  end?: string;
  description?: string;
};
type EducationEntry = {
  institution?: string;
  school?: string;
  degree?: string;
  field?: string;
  start_date?: string;
  end_date?: string;
  start?: string;
  end?: string;
};
type Cert = { name: string; issuer?: string; issue_date?: string; credential_url?: string };
type Lang = { name: string; proficiency?: string };
type Project = { title: string; description?: string; link?: string; technologies?: string[] };

type Payload = {
  // resolved scalars (undefined = no change; empty string = clear)
  full_name?: string;
  about_me?: string;
  background?: string;
  // arrays to intelligently merge
  skills?: Skill[];
  experience?: ExperienceEntry[];
  education?: EducationEntry[];
  projects?: Project[];
  certifications?: Cert[];
  languages?: Lang[];
  links?: LinkItem[];
  primary_domain?: string;
  recommended_tools?: string[];
  recommended_communities?: string[];
  // Audit metadata
  choices?: Record<string, string>;
  validation_warnings?: unknown[];
  file_name?: string;
  resume_url?: string;
  history_source?: string; // re-apply from previous history row
};

const norm = (s?: string) => (s ?? '').trim().toLowerCase();
const asArray = <T,>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : []);

// Merge two arrays by a keying function. When keys collide, non-empty incoming
// values win, unless keepExisting is set: then they only fill blank fields.
// Non-colliding incoming rows are appended.
function mergeBy<T extends object>(
  existing: T[], incoming: T[], keyOf: (x: T) => string, keepExisting: boolean,
): {
  merged: T[];
  added: number;
  updated: number;
} {
  const map = new Map<string, T>();
  for (const e of existing) map.set(keyOf(e), e);
  let added = 0;
  let updated = 0;
  for (const n of incoming) {
    const k = keyOf(n);
    const prev = map.get(k);
    if (prev) {
      const filled = Object.fromEntries(Object.entries(n).filter(([, v]) => v !== ''));
      const kept = Object.fromEntries(Object.entries(prev).filter(([, v]) => v !== ''));
      map.set(k, keepExisting ? { ...prev, ...filled, ...kept } : { ...prev, ...filled });
      updated++;
    } else {
      map.set(k, n);
      added++;
    }
  }
  return { merged: Array.from(map.values()), added, updated };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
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
      return respond(401, { success: false, error: (e as Error).message });
    }

    const data: Payload = await req.json();
    const supa = createClient(SUPABASE_URL, SERVICE_ROLE, {
      auth: { persistSession: false },
    });

    const { data: existing } = await supa
      .from('profiles')
      .select(
        'display_name, about_me, background, expertise, social_links, professional_links, experience, education',
      )
      .eq('user_id', userId)
      .maybeSingle();

    const patch: Record<string, unknown> = {};

    // An automatic import never replaces anything the person already wrote.
    const automatic = (data as { choices?: { mode?: string } }).choices?.mode === 'automatic';
    const blank = (v: unknown) => typeof v !== 'string' || !v.trim();

    // Resolved scalars: only apply when caller actually sent a value
    if (typeof data.full_name === 'string' && data.full_name !== (existing?.display_name ?? '')
        && (!automatic || blank(existing?.display_name))) {
      patch.display_name = data.full_name;
    }
    if (typeof data.about_me === 'string' && data.about_me !== (existing?.about_me ?? '')
        && (!automatic || blank(existing?.about_me))) {
      patch.about_me = data.about_me;
    }
    if (typeof data.background === 'string' && data.background !== (existing?.background ?? '')
        && (!automatic || blank(existing?.background))) {
      patch.background = data.background;
    }

    // Skills / expertise: dedupe by lowercased name
    let skillsAdded = 0;
    if (data.skills?.length) {
      const curExp = asArray<string>(existing?.expertise);
      const curSet = new Set(curExp.map((n) => norm(n)));
      const additions: string[] = [];
      for (const s of data.skills) {
        const key = norm(s.name);
        if (!key || curSet.has(key)) continue;
        curSet.add(key);
        additions.push(s.name.trim());
      }
      if (additions.length) {
        patch.expertise = [...curExp, ...additions];
        skillsAdded = additions.length;
      }
    }

    // Experience: merge by (company + title + start)
    let expAdded = 0;
    let expUpdated = 0;
    const newExperience = toExperience(data.experience);
    if (newExperience.length) {
      const { merged, added, updated } = mergeBy<ExperienceRow>(
        toExperience(existing?.experience),
        newExperience,
        (it) => [norm(it.company), norm(it.title), norm(it.start)].join('|'),
        automatic,
      );
      patch.experience = merged;
      expAdded = added;
      expUpdated = updated;
    }

    // Education: merge by (school + degree + start)
    let eduAdded = 0;
    let eduUpdated = 0;
    const newEducation = toEducation(data.education);
    if (newEducation.length) {
      const { merged, added, updated } = mergeBy<EducationRow>(
        toEducation(existing?.education),
        newEducation,
        (it) => [norm(it.school), norm(it.degree), norm(it.start)].join('|'),
        automatic,
      );
      patch.education = merged;
      eduAdded = added;
      eduUpdated = updated;
    }

    // Links: only new addresses are added; ones already on the profile stay as they are.
    let linksAdded = 0;
    const newLinks = toLinks(data.links);
    if (newLinks.length) {
      const curSocial = toLinks(existing?.social_links);
      const curPro = toLinks(existing?.professional_links);
      const have = new Set([...curSocial, ...curPro].map((l: LinkRow) => linkKey(l.url)));
      const fresh = newLinks.filter((l) => !have.has(linkKey(l.url)));
      const social = fresh.filter((l) => isSocialUrl(l.url));
      const pro = fresh.filter((l) => !isSocialUrl(l.url));
      if (social.length) patch.social_links = [...curSocial, ...social];
      if (pro.length) patch.professional_links = [...curPro, ...pro];
      linksAdded = fresh.length;
    }

    if (Object.keys(patch).length) {
      const { error } = await supa.from('profiles').update(patch).eq('user_id', userId);
      if (error) throw new Error(`profile update: ${error.message}`);
    }

    // Normalized tables — dedupe by name/title
    const inserted: Record<string, number> = { skills: 0, projects: 0, certifications: 0, languages: 0 };

    if (data.skills?.length) {
      const rows = data.skills
        .filter((s) => s?.name?.trim())
        .map((s) => ({
          user_id: userId,
          name: s.name.trim(),
          category: s.category ?? null,
          source: 'resume',
          verification: 'pending',
        }));
      if (rows.length) {
        const { error, count } = await supa
          .from('user_skills')
          .upsert(rows, { onConflict: 'user_id,name', ignoreDuplicates: true, count: 'exact' });
        if (error) console.error('skills insert', error.message);
        inserted.skills = count ?? 0;
      }
    }

    if (data.projects?.length) {
      // Fetch existing project titles to avoid duplicates
      const { data: existingProjects } = await supa
        .from('user_projects')
        .select('id, title')
        .eq('user_id', userId);
      const byTitle = new Map<string, string>();
      for (const p of asArray<{ id: string; title: string }>(existingProjects)) {
        byTitle.set(norm(p.title), p.id);
      }
      let toInsert = 0;
      let updatedProjects = 0;
      for (const p of data.projects) {
        if (!p?.title?.trim()) continue;
        const id = byTitle.get(norm(p.title));
        if (id) {
          const { error } = await supa
            .from('user_projects')
            .update({
              description: p.description ?? null,
              link: p.link ?? null,
              technologies: p.technologies ?? [],
            })
            .eq('id', id);
          if (!error) updatedProjects++;
        } else {
          const { error } = await supa.from('user_projects').insert({
            user_id: userId,
            title: p.title.trim(),
            description: p.description ?? null,
            link: p.link ?? null,
            technologies: p.technologies ?? [],
            source: 'resume',
          });
          if (!error) toInsert++;
        }
      }
      inserted.projects = toInsert;
    }

    if (data.certifications?.length) {
      const rows = data.certifications
        .filter((c) => c?.name?.trim())
        .map((c) => ({
          user_id: userId,
          name: c.name.trim(),
          issuer: c.issuer ?? null,
          issue_date: c.issue_date ?? null,
          credential_url: c.credential_url ?? null,
          source: 'resume',
        }));
      if (rows.length) {
        // Best-effort dedupe: pre-fetch existing (name, issuer)
        const { data: existingCerts } = await supa
          .from('user_certifications')
          .select('name, issuer')
          .eq('user_id', userId);
        const seen = new Set(
          asArray<{ name: string; issuer?: string }>(existingCerts).map(
            (c) => `${norm(c.name)}|${norm(c.issuer)}`,
          ),
        );
        const filtered = rows.filter((r) => !seen.has(`${norm(r.name)}|${norm(r.issuer ?? '')}`));
        if (filtered.length) {
          const { error } = await supa.from('user_certifications').insert(filtered);
          if (error) console.error('certifications insert', error.message);
          else inserted.certifications = filtered.length;
        }
      }
    }

    if (data.languages?.length) {
      const rows = data.languages
        .filter((l) => l?.name?.trim())
        .map((l) => ({
          user_id: userId,
          name: l.name.trim(),
          proficiency: l.proficiency ?? null,
          source: 'resume',
        }));
      if (rows.length) {
        const { error, count } = await supa
          .from('user_languages')
          .upsert(rows, { onConflict: 'user_id,name', ignoreDuplicates: true, count: 'exact' });
        if (error) console.error('languages insert', error.message);
        inserted.languages = count ?? 0;
      }
    }

    // Coin rewards — only when something actually changed
    const awards: { key: string; amount: number }[] = [{ key: 'resume_parsed_approved', amount: 25 }];
    if (eduAdded > 0) awards.push({ key: 'resume_education_added', amount: 10 });
    if (inserted.projects > 0) awards.push({ key: 'resume_projects_added', amount: 10 });
    if (skillsAdded > 0) awards.push({ key: 'resume_skills_added', amount: 10 });
    if (linksAdded > 0) awards.push({ key: 'resume_links_added', amount: 10 });

    // Each resume reward is paid once per account, however often a resume is imported.
    const keys = awards.map((a) => a.key);
    const [paid, claimed] = await Promise.all([
      supa.from('coin_transactions').select('reward_key').eq('user_id', userId).in('reward_key', keys),
      supa.from('reward_claims').select('reward_key').eq('user_id', userId).in('reward_key', keys),
    ]);
    const done = new Set(
      [...(paid.data ?? []), ...(claimed.data ?? [])].map((r) => r.reward_key as string),
    );

    let coinsAwarded = 0;
    for (const a of awards) {
      if (paid.error || claimed.error || done.has(a.key)) continue;
      // The claim row is unique per user and reward, so insert it first.
      const claim = await supa.from('reward_claims').insert({ user_id: userId, reward_key: a.key });
      if (claim.error) continue;
      const { data: r, error } = await supa.rpc('award_coins', {
        p_user_id: userId,
        p_amount: a.amount,
        p_type: 'reward',
        p_reward_key: a.key,
        p_notes: 'Resume import',
      });
      if (!error && r && (r as { success?: boolean }).success) coinsAwarded += a.amount;
      else await supa.from('reward_claims').delete().eq('user_id', userId).eq('reward_key', a.key);
    }

    const changes = {
      experience: { added: expAdded, updated: expUpdated },
      education: { added: eduAdded, updated: eduUpdated },
      skills_added: skillsAdded,
      links_added: linksAdded,
    };

    // Persist audit / history record (best-effort — never fails the request)
    try {
      await supa.from('resume_import_history').insert({
        user_id: userId,
        resume_url: data.resume_url ?? null,
        file_name: data.file_name ?? null,
        parsed_data: {}, // parsed shape is subsumed by applied_data
        applied_data: data,
        choices: data.choices ?? {},
        changes,
        snapshot_before: existing ?? {},
        validation_warnings: data.validation_warnings ?? [],
        coins_awarded: coinsAwarded,
        status: data.history_source ? 're_applied' : 'applied',
      });
    } catch (histErr) {
      console.error('history insert failed', histErr);
    }

    return respond(200, {
      success: true,
      inserted,
      changes,
      coins_awarded: coinsAwarded,
      recommended_tools: data.recommended_tools ?? [],
      recommended_communities: data.recommended_communities ?? [],
    });
  } catch (err) {
    console.error('apply-resume error', err);
    return respond(500, { success: false, error: (err as Error).message ?? 'Server error' });
  }
});
