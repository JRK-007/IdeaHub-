// Shared authentication utilities for Clerk JWT verification
// This file provides secure JWT validation for edge functions

import { verifyToken } from "https://esm.sh/@clerk/backend@1.18.1";

/**
 * Verifies a Clerk JWT token and returns the user ID
 * This function cryptographically verifies the JWT signature
 * preventing token forgery attacks
 * 
 * @param authHeader - The Authorization header from the request
 * @returns The verified user ID
 * @throws Error if token is invalid, expired, or missing
 */
export async function verifyClerkToken(authHeader: string | null): Promise<string> {
  if (!authHeader) {
    throw new Error('Authorization header required');
  }

  if (!authHeader.startsWith('Bearer ')) {
    throw new Error('Invalid authorization format');
  }

  const token = authHeader.replace('Bearer ', '');
  const clerkSecretKey = Deno.env.get('CLERK_SECRET_KEY');
  
  if (!clerkSecretKey) {
    console.error('CLERK_SECRET_KEY not configured');
    throw new Error('Authentication service not configured');
  }

  try {
    // Cryptographically verify the JWT signature using Clerk's SDK
    const payload = await verifyToken(token, {
      secretKey: clerkSecretKey,
    });
    
    const userId = payload.sub;
    if (!userId) {
      throw new Error('No user ID in token');
    }
    
    return userId;
  } catch (error) {
    console.error('JWT verification failed:', error instanceof Error ? error.message : 'Unknown error');
    throw new Error('Invalid or expired token');
  }
}
