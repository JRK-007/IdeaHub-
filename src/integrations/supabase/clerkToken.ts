// Module-level Clerk token provider. Set via useClerkSupabaseAuth() from a
// React tree that has Clerk's useAuth available. The Supabase JS SDK calls
// this on every request and forwards the token as Authorization: Bearer <jwt>,
// which lets RLS policies read auth.jwt() ->> 'sub' (the Clerk user id).
let clerkTokenProvider: (() => Promise<string | null>) | null = null;

export function setClerkTokenProvider(fn: (() => Promise<string | null>) | null) {
  clerkTokenProvider = fn;
}

export async function getClerkAccessToken(): Promise<string | null> {
  if (!clerkTokenProvider) return null;
  try {
    return await clerkTokenProvider();
  } catch {
    return null;
  }
}
