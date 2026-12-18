-- Only the original idea author, while still on the team, can remove a
-- recorded decision. Leadership transfer does not change this permission.
create function spark_rls.can_remove_team_decision(target_team uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select spark_rls.is_allowed_ecc_account() and spark_rls.is_team_member(target_team)
    and exists (
      select 1 from public.teams t join public.ideas i on i.id=t.idea_id
      where t.id=target_team and i.author_id=(select auth.uid()) and i.deleted_at is null
    )
$$;
revoke all on function spark_rls.can_remove_team_decision(uuid) from public;
grant execute on function spark_rls.can_remove_team_decision(uuid) to spark_api_authenticated;

create function spark_rls.guard_decision_removal()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if (select auth.uid()) is not null and (
    new.removed_at is distinct from old.removed_at
    or new.removed_by is distinct from old.removed_by
    or (old.status='decided' and new.status is distinct from old.status)
  ) then
    if not spark_rls.can_remove_team_decision(old.team_id) then
      raise exception 'Only the idea author can remove a recorded decision' using errcode='42501';
    end if;
    if new.removed_at is distinct from old.removed_at
       and (new.removed_at is null or new.removed_by is distinct from (select auth.uid())) then
      raise exception 'A decision removal must record the idea author' using errcode='42501';
    end if;
  end if;
  return new;
end;
$$;
revoke all on function spark_rls.guard_decision_removal() from public;
create trigger guard_decision_removal before update on public.decisions
  for each row execute function spark_rls.guard_decision_removal();
