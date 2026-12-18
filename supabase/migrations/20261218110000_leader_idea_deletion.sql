-- An idea without a team belongs to its author. Once a team exists, only
-- its current leader can delete it, including after a leadership transfer.
create function spark_rls.can_delete_idea(target_idea uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select (select auth.uid()) is not null and spark_rls.is_allowed_ecc_account()
    and exists (
      select 1 from public.ideas i left join public.teams t on t.idea_id = i.id
      where i.id = target_idea and i.deleted_at is null
        and coalesce(t.leader_id, i.author_id) = (select auth.uid())
    )
$$;

-- Serialize deletion with team creation and leadership changes. Keep a
-- team-linked idea as an archived record because the team references it.
create function spark_rls.delete_idea_as_leader(target_idea uuid)
returns text language plpgsql security definer set search_path = ''
as $$
declare has_team boolean;
begin
  perform i.id from public.ideas i where i.id = target_idea and i.deleted_at is null for update;
  if not found then return 'not_found'; end if;
  perform t.id from public.teams t where t.idea_id = target_idea for update;
  has_team := found;
  if not spark_rls.can_delete_idea(target_idea) then return 'forbidden'; end if;
  if has_team then
    update public.ideas set status = 'archived', visibility = 'team_only', deleted_at = now()
      where id = target_idea;
  else
    delete from public.ideas where id = target_idea;
  end if;
  return 'deleted';
end;
$$;

-- Prevent direct writes from bypassing the deletion check. The existing
-- leader-only team dissolution flow also archives ideas.
revoke delete on public.ideas from authenticated, spark_api_authenticated;
revoke update (deleted_at) on public.ideas from authenticated, spark_api_authenticated;
create function spark_rls.guard_idea_archive()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if (select auth.uid()) is not null and not spark_rls.can_delete_idea(old.id) and (
    (new.status = 'archived' and old.status is distinct from new.status)
    or ((new.status = 'draft' and old.status is distinct from new.status
         or new.visibility = 'private' and old.visibility is distinct from new.visibility)
        and exists (select 1 from public.teams t where t.idea_id = old.id))
  ) then
    raise exception 'Only the current team leader can archive this idea' using errcode = '42501';
  end if;
  return new;
end;
$$;
create trigger guard_idea_archive before update on public.ideas
  for each row execute function spark_rls.guard_idea_archive();

-- Members retain access to their team’s archived idea through the team.
create function spark_rls.is_idea_team_member(target_idea uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.teams t join public.team_members m on m.team_id = t.id
    where t.idea_id = target_idea and t.status = 'active'
      and m.user_id = (select auth.uid()) and m.left_at is null
  )
$$;
create policy api_ideas_team_history on public.ideas for select to spark_api_authenticated
  using (spark_rls.is_idea_team_member(id));

revoke all on function spark_rls.can_delete_idea(uuid), spark_rls.delete_idea_as_leader(uuid),
  spark_rls.guard_idea_archive(), spark_rls.is_idea_team_member(uuid) from public;
grant execute on function spark_rls.can_delete_idea(uuid) to anon, authenticated;
grant execute on function spark_rls.delete_idea_as_leader(uuid), spark_rls.is_idea_team_member(uuid)
  to spark_api_authenticated;
