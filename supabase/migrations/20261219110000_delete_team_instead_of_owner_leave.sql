-- Deleting a group hides it and its associated idea from all members. Keep
-- the underlying records for referential integrity and operational recovery.
alter table public.teams add column deleted_at timestamptz;

create function spark_rls.team_not_deleted(target_team uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.teams t where t.id=target_team and t.deleted_at is null)
$$;

create function spark_rls.can_delete_team(target_team uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select spark_rls.is_allowed_ecc_account() and exists (
    select 1 from public.teams t join public.ideas i on i.id=t.idea_id
    join public.team_members m on m.team_id=t.id and m.user_id=(select auth.uid())
    where t.id=target_team and t.deleted_at is null and m.left_at is null
      and (t.leader_id=(select auth.uid()) or i.author_id=(select auth.uid()))
  )
$$;

create or replace function spark_rls.can_read_team_history(target_team uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select spark_rls.is_allowed_ecc_account() and exists (
    select 1 from public.team_members m join public.teams t on t.id=m.team_id
    where m.team_id=target_team and m.user_id=(select auth.uid())
      and m.left_at is null and t.deleted_at is null and t.status in ('active','dissolved')
  )
$$;

create or replace function spark_rls.can_delete_idea(target_idea uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select (select auth.uid()) is not null and spark_rls.is_allowed_ecc_account()
    and exists (
      select 1 from public.ideas i left join public.teams t on t.idea_id=i.id
      where i.id=target_idea and i.deleted_at is null and (
        (t.id is null and i.author_id=(select auth.uid()))
        or (t.id is not null and spark_rls.can_delete_team(t.id))
      )
    )
$$;

-- A creator or current leader must delete the group instead of leaving,
-- including after a transfer of leadership.
create function spark_rls.guard_team_owner_departure()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if (select auth.uid()) is not null and new.left_at is not null
     and new.left_at is distinct from old.left_at and exists (
       select 1 from public.teams t join public.ideas i on i.id=t.idea_id
       where t.id=old.team_id and (t.leader_id=old.user_id or i.author_id=old.user_id)
     ) then
    raise exception 'The idea author and current leader cannot leave the group' using errcode='42501';
  end if;
  return new;
end;
$$;
create trigger guard_team_owner_departure before update of left_at on public.team_members
  for each row execute function spark_rls.guard_team_owner_departure();

-- Match the lock order used by joining and leadership changes.
create function spark_rls.delete_team_as_owner(target_team uuid)
returns text language plpgsql security definer set search_path = ''
as $$
declare target_idea uuid;
begin
  select t.idea_id into target_idea from public.teams t where t.id=target_team and t.deleted_at is null;
  if not found then return 'not_found'; end if;
  perform i.id from public.ideas i where i.id=target_idea for update;
  perform t.id from public.teams t where t.id=target_team and t.deleted_at is null for update;
  if not found then return 'not_found'; end if;
  if not spark_rls.can_delete_team(target_team) then return 'forbidden'; end if;

  update public.ideas set status='archived',visibility='team_only',deleted_at=now() where id=target_idea;
  update public.recruitments set status='closed',updated_at=now() where team_id=target_team and status='open';
  update public.invitations set status='cancelled',decided_at=now() where team_id=target_team and status='pending';
  update public.applications set status='withdrawn',decided_at=now() where idea_id=target_idea and status='pending';
  update public.teams set status='dissolved',deleted_at=now() where id=target_team;
  return 'deleted';
end;
$$;

create or replace function spark_rls.delete_idea_as_leader(target_idea uuid)
returns text language plpgsql security definer set search_path = ''
as $$
declare target_team uuid;
begin
  perform i.id from public.ideas i where i.id=target_idea and i.deleted_at is null for update;
  if not found then return 'not_found'; end if;
  select t.id into target_team from public.teams t where t.idea_id=target_idea for update;
  if found then return spark_rls.delete_team_as_owner(target_team); end if;
  if not spark_rls.can_delete_idea(target_idea) then return 'forbidden'; end if;
  delete from public.ideas where id=target_idea;
  return 'deleted';
end;
$$;

-- Some existing policies allow an invitation recipient or former leader to
-- read rows directly. Restrictive policies also hide those rows after deletion.
create policy hide_deleted_teams on public.teams as restrictive for all to authenticated
  using (deleted_at is null) with check (deleted_at is null);
do $$
declare table_name text;
begin
  foreach table_name in array array['team_members','invitations','recruitments','messages','decisions',
    'requirements','technology_selections','team_ai_consents','specifications','team_final_summaries']
  loop
    execute format('create policy hide_deleted_team on public.%I as restrictive for all to authenticated '
      'using (spark_rls.team_not_deleted(team_id)) with check (spark_rls.team_not_deleted(team_id))', table_name);
  end loop;
end;
$$;

revoke all on function spark_rls.team_not_deleted(uuid), spark_rls.can_delete_team(uuid),
  spark_rls.guard_team_owner_departure(), spark_rls.delete_team_as_owner(uuid) from public;
grant execute on function spark_rls.team_not_deleted(uuid), spark_rls.can_delete_team(uuid) to authenticated;
grant execute on function spark_rls.delete_team_as_owner(uuid) to spark_api_authenticated;
