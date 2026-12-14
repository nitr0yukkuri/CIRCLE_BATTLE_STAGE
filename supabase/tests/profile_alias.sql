-- Sign-up creates both profile rows with the replaced trigger function.
-- Collision retry itself is random and not forced here.
begin;

insert into auth.users (id) select ('50000000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid from generate_series(1, 200) n;
do $$ begin
  if (select count(*) from public.profiles where user_id::text like '50000000-%') <> 200
     or (select count(*) from public.private_profiles where user_id::text like '50000000-%') <> 200 then
    raise exception 'profiles were not created for every new user';
  end if;
end $$;

rollback;
