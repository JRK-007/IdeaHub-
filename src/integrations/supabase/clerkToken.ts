// Module-level Clerk token provider. Set via useClerkSupabaseAuth() from a
// React tree that has Clerk's useAuth available. The Supabase JS SDK calls
// this on every request and forwards the token as Authorization: Bearer <jwt>,
// which lets RLS policies read auth.jwt() ->> 'sub' (the Clerk user id).
import { useEffect, useState } from "react";

let clerkTokenProvider: (() => Promise<string | null>) | null = null;
const listeners = new Set<() => void>();

function notifyListeners() {
  listeners.forEach((fn) => {
    try {
      fn();
    } catch {
      // ignore listener errors
    }
  });
}

export function setClerkTokenProvider(fn: (() => Promise<string | null>) | null) {
  clerkTokenProvider = fn;
  notifyListeners();
}

export function isClerkTokenProviderReady(): boolean {
  return clerkTokenProvider !== null;
}

export async function getClerkAccessToken(): Promise<string | null> {
  if (!clerkTokenProvider) return null;
  try {
    return await clerkTokenProvider();
  } catch {
    return null;
  }
}

export function useClerkTokenReady(): boolean {
  const [ready, setReady] = useState<boolean>(() => clerkTokenProvider !== null);

  useEffect(() => {
    setReady(clerkTokenProvider !== null);
    const handler = () => setReady(clerkTokenProvider !== null);
    listeners.add(handler);
    return () => {
      listeners.delete(handler);
    };
  }, []);

  return ready;
}
