-- Create daily rewards tracking table
CREATE TABLE public.daily_rewards (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id text NOT NULL,
  claimed_date date NOT NULL,
  coins_earned integer NOT NULL DEFAULT 50,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  UNIQUE(user_id, claimed_date)
);

-- Create user coins table
CREATE TABLE public.user_coins (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id text NOT NULL UNIQUE,
  total_coins integer NOT NULL DEFAULT 0,
  streak integer NOT NULL DEFAULT 0,
  last_claim_date date,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now()
);

-- Enable RLS for daily_rewards
ALTER TABLE public.daily_rewards ENABLE ROW LEVEL SECURITY;

-- Enable RLS for user_coins
ALTER TABLE public.user_coins ENABLE ROW LEVEL SECURITY;

-- RLS policies for daily_rewards
CREATE POLICY "Users can view their own daily rewards"
ON public.daily_rewards
FOR SELECT
USING (user_id = (auth.jwt() ->> 'sub'::text));

CREATE POLICY "Users can insert their own daily rewards"
ON public.daily_rewards
FOR INSERT
WITH CHECK (user_id = (auth.jwt() ->> 'sub'::text));

-- RLS policies for user_coins
CREATE POLICY "Users can view their own coins"
ON public.user_coins
FOR SELECT
USING (user_id = (auth.jwt() ->> 'sub'::text));

CREATE POLICY "Users can insert their own coin record"
ON public.user_coins
FOR INSERT
WITH CHECK (user_id = (auth.jwt() ->> 'sub'::text));

CREATE POLICY "Users can update their own coins"
ON public.user_coins
FOR UPDATE
USING (user_id = (auth.jwt() ->> 'sub'::text));

-- Create function to update timestamps automatically
CREATE OR REPLACE FUNCTION public.update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SET search_path = public;

-- Create trigger for automatic timestamp updates on user_coins
CREATE TRIGGER update_user_coins_updated_at
BEFORE UPDATE ON public.user_coins
FOR EACH ROW
EXECUTE FUNCTION public.update_updated_at_column();