-- The 6-hex-digit alias can collide (unique constraint), which would abort the
-- auth.users insert and fail sign-up. Retry with a new alias on collision.
create or replace function public.create_user_profiles()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  generated_alias text;
  attempts integer := 0;
begin
  loop
    attempts := attempts + 1;
    -- Grow the suffix after repeated collisions so the loop always terminates.
    generated_alias := '匿名ユーザー-' || left(replace(gen_random_uuid()::text, '-', ''), case when attempts <= 5 then 6 else 12 end);
    begin
      insert into public.profiles (user_id, anonymous_name) values (new.id, generated_alias);
      exit;
    exception when unique_violation then
      -- Only the alias can collide here: user_id is new and public_id is a fresh UUID.
      if attempts >= 10 then
        raise;
      end if;
    end;
  end loop;

  insert into public.private_profiles (user_id) values (new.id);
  return new;
end;
$$;
