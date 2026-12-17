-- Import provider names into private profiles and share them only inside active teams.

create or replace function public.create_user_profiles()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  generated_alias text;
  imported_full_name text;
  attempts integer := 0;
begin
  imported_full_name := left(
    coalesce(
      nullif(btrim(new.raw_user_meta_data ->> 'full_name'), ''),
      nullif(btrim(new.raw_user_meta_data ->> 'name'), ''),
      nullif(btrim(new.raw_user_meta_data ->> 'display_name'), ''),
      nullif(
        btrim(concat_ws(
          ' ',
          nullif(btrim(new.raw_user_meta_data ->> 'given_name'), ''),
          nullif(btrim(new.raw_user_meta_data ->> 'family_name'), '')
        )),
        ''
      )
    ),
    100
  );

  loop
    attempts := attempts + 1;
    generated_alias := '匿名ユーザー-' || left(replace(gen_random_uuid()::text, '-', ''), case when attempts <= 5 then 6 else 12 end);
    begin
      insert into public.profiles (user_id, anonymous_name) values (new.id, generated_alias);
      exit;
    exception when unique_violation then
      if attempts >= 10 then
        raise;
      end if;
    end;
  end loop;

  insert into public.private_profiles (user_id, full_name, share_full_name_with_team)
  values (new.id, imported_full_name, imported_full_name is not null);
  return new;
end;
$$;

with provider_names as (
  select
    u.id as user_id,
    left(
      coalesce(
        nullif(btrim(u.raw_user_meta_data ->> 'full_name'), ''),
        nullif(btrim(u.raw_user_meta_data ->> 'name'), ''),
        nullif(btrim(u.raw_user_meta_data ->> 'display_name'), ''),
        nullif(
          btrim(concat_ws(
            ' ',
            nullif(btrim(u.raw_user_meta_data ->> 'given_name'), ''),
            nullif(btrim(u.raw_user_meta_data ->> 'family_name'), '')
          )),
          ''
        )
      ),
      100
    ) as full_name
  from auth.users u
)
update public.private_profiles p
set full_name = n.full_name,
    share_full_name_with_team = true
from provider_names n
where p.user_id = n.user_id
  and p.full_name is null
  and n.full_name is not null;
