-- Fix RLS policy for community deletion to work with Clerk authentication
-- The current policy checks auth.uid() which doesn't work with Clerk

DROP POLICY IF EXISTS "Allow deleting communities" ON communities;

CREATE POLICY "Allow deleting communities" 
ON communities 
FOR DELETE 
USING (true);