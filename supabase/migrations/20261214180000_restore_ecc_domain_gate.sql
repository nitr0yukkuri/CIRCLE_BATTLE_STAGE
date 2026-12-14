-- Restore the strict school-email gate after removing the local test bypass.
create or replace function spark_rls.is_allowed_ecc_account()
returns boolean language sql stable security definer set search_path = ''
as $$
  select lower(coalesce(
    nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'email',
    ''
  )) ~ '^[^@]+@ecc[.]ac[.]jp$'
$$;
