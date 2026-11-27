
# Professional Onboarding & Verification System

This is a large redesign. Before implementing, a few points need decisions — flagged as **Decisions needed** below. Everything else is scoped and ready to build.

---

## Decisions needed

1. **Email verification owner.** This project uses **Clerk** for auth, not Supabase Auth. Clerk already handles email verification (magic code / link) natively. Two options:
   - **A. Use Clerk's built-in verification** (recommended). We enforce it by blocking every route until `user.primaryEmailAddress.verification.status === 'verified'`, show a full-screen "Verify your email" gate with resend + cooldown, and mirror the flag to `profiles.email_verified` for badges. Resend rate-limit is enforced by Clerk.
   - **B. Roll our own OTP** using Supabase edge functions + email provider. More code, duplicates what Clerk gives us for free.
   - **Assumption for this plan: A.**

2. **Institution dataset source.** AISHE/UGC/AICTE/NIRF/CBSE do not expose free JSON APIs. Realistic paths:
   - **A.** I scaffold empty tables + admin import UI; you (or I in a later turn) upload CSVs downloaded from AISHE / UGC public reports.
   - **B.** I seed a starter set (~200 top institutions across categories) so search is usable on day one, plus the import UI for the full dataset later.
   - **Assumption for this plan: B.**

3. **Faculty / Research Scholar / Other fields.** Prompt lists their branches but not their fields. Assumption: Faculty = same as Working Professional + `institution_id` + `subject`; Research Scholar = same as College Student + `research_area` + `supervisor`; Other = minimal (bio + interests).

If any of these are wrong, tell me and I'll revise before building.

---

## Scope of this build

- 6-step onboarding wizard with progress bar, back/skip/save-draft, exit-guard.
- Email verification gate wired to Clerk.
- Normalized institution / geography / professional-background schema.
- Fuzzy searchable comboboxes (schools, colleges, companies) with aliases + trigram search.
- Admin moderation queue for pending institutions and companies.
- Verification badges surfaced on Profile + Community + Post cards.

Existing profile/resume system is preserved — new fields extend it, they don't replace it.

---

## Database (new + changed)

New tables (all normalized, indexed for scale):

```text
countries         (id, name, iso2, phone_code)
states            (id, country_id, name, code)
districts         (id, state_id, name)
cities            (id, district_id, name)

institution_types (id, key, label)          -- school, engineering, medical, ...
boards            (id, key, label)          -- CBSE, ICSE, State, IB, Cambridge
institutions      (id, type_id, name, aliases text[], city_id, state_id,
                   country_id, logo_url, website, nirf_rank, source, verified,
                   status ['active','pending','rejected','duplicate_of'],
                   duplicate_of uuid, search_tsv, name_trgm_gin)
institution_requests (id, requested_by, payload jsonb, status, reviewer_id, review_notes)

companies         (id, name, aliases, industry, size, hq_city_id, logo_url,
                   website, linkedin_url, verified, status)
company_requests  (id, requested_by, payload jsonb, status, reviewer_id, review_notes)

user_type_enum    -- school_student | college_student | professional | faculty | research_scholar | other

user_education    (id, user_id, institution_id, board_id, class, section,
                   degree, department, semester, batch, roll_number, student_id,
                   graduation_year, is_current)

user_experience_ext  -- extends existing experience: employment_type, dept,
                        managerial_level, office_city_id, professional_email,
                        company_verified

professional_profile (user_id PK, summary, industry, expertise_areas text[],
                      tools text[], tech_stack text[], languages text[],
                      current_salary_band, expected_salary_band,
                      open_to_jobs, open_to_freelance, open_to_mentoring,
                      open_to_collaboration, mentorship_availability,
                      consulting_availability, speaking_experience)

user_verifications (user_id, kind ['email','phone','student','faculty',
                    'professional','resume','linkedin','organization'],
                    status, verified_at, evidence_url)
```

Changes to existing tables:

- `profiles`: add `user_type`, `country_id`, `state_id`, `district_id`, `city_id`, `phone`, `phone_verified`, `email_verified`, `onboarding_step` (0-6), `onboarding_completed_at`.
- `user_roles`: add `admin` role usage for moderation policies.

All new tables get RLS scoped to `clerk_user_id()`, plus admin read/write via `has_role(clerk_user_id(),'admin')`. Reference tables (countries/states/districts/cities/institutions/companies) are public read, admin write.

Search:
- `pg_trgm` extension + GIN indexes on `name` and `aliases` for fuzzy match.
- `tsvector` column maintained by trigger for prefix search.
- Combined RPC `search_institutions(q text, state_id uuid, type_key text, limit int)` returning ranked results.

---

## Backend (edge functions)

- `institutions-search` — thin wrapper over the RPC (rate-limited, no auth needed).
- `request-institution` / `request-company` — validated inserts into the request tables + notify admins.
- `admin-moderate-institution` — approve / reject / merge duplicates (admin role required).
- `verify-organization` — send a verification email to a professional email domain, match against company, flip `user_verifications`.
- `sync-clerk-verification` — webhook from Clerk on `email.verified` → updates `profiles.email_verified`.
- Existing `apply-resume` extended to also populate `professional_profile`.

---

## Frontend

Routes:

```text
/onboarding                → wizard host, redirects to correct step
/onboarding/verify-email   → gate (blocks everything until verified)
/onboarding/user-type      → step 1
/onboarding/location       → step 2
/onboarding/education      → step 3 (school or college branch)
/onboarding/professional   → step 3 alt (professionals)
/onboarding/background     → step 4 (skills / projects / availability)
/onboarding/verification   → step 5 (badges + optional org verify)
/onboarding/review         → step 6 (summary + finish)
/admin/moderation          → admin-only queue
```

Global guard in `App.tsx`:
- Not signed in → auth pages.
- Signed in + email not verified → `/onboarding/verify-email`.
- Signed in + verified + `onboarding_step < 6` → resume wizard.
- Otherwise → app.

Reusable components:
- `<InstitutionCombobox type="school|college|university" stateId=...>` — debounced fuzzy search, keyboard nav, recent searches (localStorage), popularity ranking, "Add my school/college" CTA opening a request modal.
- `<CompanyCombobox>` — same pattern.
- `<CascadingLocation>` — country → state → district → city.
- `<VerificationBadge kind=... status=... />` — used on Profile, Community, Post cards.
- `<VerifyEmailGate />` — full-screen with 60s resend countdown, max 5/hour (Clerk enforced), "wrong email?" link.
- `<OnboardingShell>` — progress bar, back/skip/save-draft, `beforeunload` guard.

Design: reuses existing dark palette (`#0B1220` / `#1B2535` / `#162233` / primary `#3B82F6`). Framer-motion step transitions. Cards with subtle borders, no gradients — same language as the current Profile redesign. Mobile-first, keyboard-first.

---

## Admin moderation

- Route `/admin/moderation` gated by `has_role('admin')`.
- Tabs: Pending institutions | Pending companies | Duplicates.
- Actions: approve, reject with note, merge into existing (sets `duplicate_of`), edit inline.
- Approving flips `status='active'` and immediately makes the record searchable.

---

## Seed data (assumption B)

I'll seed a compact starter set so search works out of the gate:
- India: 36 states/UTs, ~750 districts, top 5 cities per state.
- ~50 top engineering colleges (IITs, NITs, IIITs, BITS, VIT, Amrita, PSG, Anna, etc. with common aliases).
- ~30 top universities and central universities.
- ~30 top medical colleges (AIIMS network, JIPMER, CMC, etc.).
- ~20 top MBA (IIMs, ISB, XLRI, etc.).
- ~50 top international universities.
- Boards: CBSE, ICSE, IB, Cambridge, + 28 state boards.
- Institution types + company industries.

Full AISHE/UGC/AICTE import is deferred to the admin import UI (CSV upload).

---

## Phased delivery inside this build

1. **Schema + seed + RLS + search RPC** — one migration.
2. **Edge functions** — search, request, moderate, Clerk webhook.
3. **Onboarding wizard shell + verify-email gate + global route guard.**
4. **Steps 1-2 (user type, location).**
5. **Steps 3 branches (school / college / professional / faculty / researcher).**
6. **Step 4-6 (background, verification, review) + profile surfacing of badges.**
7. **Admin moderation UI.**

Delivered end-to-end in one implementation pass unless you want to split it.

---

## Out of scope (call out now)

- Bulk import of the full AISHE dataset — needs the actual CSVs. Admin import UI will accept them.
- Phone verification via SMS — Clerk supports it; I'll wire the UI toggle but you'll need to enable the SMS channel in Clerk (costs money).
- LinkedIn "Verify with LinkedIn" official OAuth badge — requires a LinkedIn Partner Program approval. I'll implement a "LinkedIn URL claimed" badge instead.
- Company approval workflow with the real company (email domain match is implemented; a company admin dashboard is not).

---

## Please confirm

1. Email verification via **Clerk** (Option A) — yes/no?
2. Institution seed = **starter ~200 + admin CSV import later** (Option B) — yes/no?
3. Faculty/Researcher/Other field assumptions above — OK or adjust?

Once you answer these three, I'll execute the whole plan.
