-- The backend connects with the local Supabase postgres credential, then
-- switches into one of these restricted roles for each request.
grant spark_api_anon, spark_api_authenticated to postgres;
