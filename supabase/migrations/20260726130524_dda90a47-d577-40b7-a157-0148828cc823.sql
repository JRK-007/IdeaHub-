REVOKE ALL ON FUNCTION public.fanout_feed_notifications() FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fanout_feed_notifications() TO service_role;