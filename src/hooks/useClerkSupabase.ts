import { useAuth } from '@clerk/clerk-react';
import { useCallback } from 'react';

const SUPABASE_URL =
  (import.meta.env.VITE_SUPABASE_URL as string | undefined) ||
  "https://zqfbkmabjhckeyjrnprh.supabase.co";

/**
 * Hook to invoke Supabase edge functions with Clerk JWT authentication.
 * This ensures edge functions receive the proper Clerk JWT token for authentication
 * instead of just the Supabase anon key.
 */
export function useClerkSupabase() {
  const { getToken } = useAuth();

  /**
   * Invoke a Supabase edge function with Clerk JWT authentication
   * @param functionName - The name of the edge function to invoke
   * @param options - Optional body and headers for the request
   * @returns The response data or error
   */
  const invokeFunction = useCallback(async <T = unknown>(
    functionName: string,
    options?: {
      body?: Record<string, unknown>;
      method?: 'GET' | 'POST';
    }
  ): Promise<{ data: T | null; error: Error | null }> => {
    try {
      // Get the Clerk JWT token
      const token = await getToken();
      
      if (!token) {
        return { data: null, error: new Error('Not authenticated') };
      }

      const response = await fetch(
        `${SUPABASE_URL}/functions/v1/${functionName}`,
        {
          method: options?.method || 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${token}`,
          },
          body: options?.body ? JSON.stringify(options.body) : undefined,
        }
      );

      const data = await response.json();

      if (!response.ok) {
        return { data: null, error: new Error(data.error || 'Request failed') };
      }

      return { data: data as T, error: null };
    } catch (err) {
      return { 
        data: null, 
        error: err instanceof Error ? err : new Error('Unknown error') 
      };
    }
  }, [getToken]);

  return { invokeFunction };
}
