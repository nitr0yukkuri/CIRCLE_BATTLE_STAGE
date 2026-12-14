-- The public feed joins idea image metadata. Its RLS policy calls this
-- SECURITY DEFINER helper, so the non-login anonymous API role needs EXECUTE.
grant execute on function spark_rls.can_access_idea(uuid) to spark_api_anon;
