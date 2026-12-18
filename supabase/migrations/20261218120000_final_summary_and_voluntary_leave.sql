-- Allow Groq circuit tracking alongside Gemini.
alter table public.ai_provider_circuit drop constraint if exists ai_provider_circuit_provider_check;
alter table public.ai_provider_circuit add constraint ai_provider_circuit_provider_check
  check (provider in ('gemini', 'groq', 'openai'));

create table public.team_final_summaries (
  team_id uuid primary key references public.teams(id) on delete cascade,
  generation_id uuid not null,
  requested_by uuid not null references auth.users(id) on delete restrict,
  status text not null check (status in ('pending', 'ready', 'failed')),
  text text check (text is null or char_length(text) between 1 and 10000),
  provider text check (provider is null or provider in ('gemini', 'groq')),
  started_at timestamptz not null default now(),
  completed_at timestamptz,
  check (status <> 'ready' or (text is not null and provider is not null and completed_at is not null))
);
alter table public.team_final_summaries enable row level security;
revoke all on public.team_final_summaries from public, anon, authenticated;
grant select, insert, update on public.team_final_summaries to spark_api_authenticated;

-- A dissolved team remains readable to its members. A person who leaves
-- voluntarily loses access.
create function spark_rls.can_read_team_history(target_team uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select spark_rls.is_allowed_ecc_account() and exists (
    select 1 from public.team_members m join public.teams t on t.id=m.team_id
    where m.team_id=target_team and m.user_id=(select auth.uid())
      and m.left_at is null and t.status in ('active', 'dissolved')
  )
$$;
revoke all on function spark_rls.can_read_team_history(uuid) from public;
grant execute on function spark_rls.can_read_team_history(uuid) to spark_api_authenticated;

create policy api_team_history_read on public.teams for select to spark_api_authenticated
  using (spark_rls.can_read_team_history(id));
create policy api_team_members_history_read on public.team_members for select to spark_api_authenticated
  using (spark_rls.can_read_team_history(team_id));
create policy api_messages_history_read on public.messages for select to spark_api_authenticated
  using (spark_rls.can_read_team_history(team_id));
create policy api_decisions_history_read on public.decisions for select to spark_api_authenticated
  using (spark_rls.can_read_team_history(team_id));
create policy api_final_summary_read on public.team_final_summaries for select to spark_api_authenticated
  using (spark_rls.can_read_team_history(team_id));
create policy api_final_summary_insert on public.team_final_summaries for insert to spark_api_authenticated
  with check (spark_rls.is_team_member(team_id) and spark_rls.is_allowed_ecc_account()
    and requested_by=(select auth.uid()));
create policy api_final_summary_update on public.team_final_summaries for update to spark_api_authenticated
  using (spark_rls.is_team_member(team_id) and spark_rls.is_allowed_ecc_account())
  with check (spark_rls.is_team_member(team_id) and spark_rls.is_allowed_ecc_account());

create or replace function spark_rls.is_idea_team_member(target_idea uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.teams t
    where t.idea_id=target_idea and spark_rls.can_read_team_history(t.id)
  )
$$;
create policy api_team_idea_tags_history on public.idea_tags for select to spark_api_authenticated
  using (spark_rls.is_idea_team_member(idea_id));
create policy api_team_idea_images_history on public.idea_images for select to spark_api_authenticated
  using (spark_rls.is_idea_team_member(idea_id));

-- Use the same lock order as invitations, so a leader can transfer and leave
-- atomically while other members are leaving or joining.
create function spark_rls.lock_team_membership_change(target_team uuid)
returns boolean language plpgsql security definer set search_path = ''
as $$
begin
  if not spark_rls.is_allowed_ecc_account() or not spark_rls.is_team_member(target_team) then
    return false;
  end if;
  perform i.id from public.ideas i join public.teams t on t.idea_id=i.id
    where t.id=target_team for update of i;
  perform t.id from public.teams t where t.id=target_team for update;
  return spark_rls.is_team_member(target_team);
end;
$$;
revoke all on function spark_rls.lock_team_membership_change(uuid) from public;
grant execute on function spark_rls.lock_team_membership_change(uuid) to spark_api_authenticated;

-- No member, including a leader, may mark someone else as having left.
create function spark_rls.guard_voluntary_leave()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if (select auth.uid()) is not null and old.user_id <> (select auth.uid())
     and new.left_at is not null and new.left_at is distinct from old.left_at then
    raise exception 'Only a member can leave their own team' using errcode='42501';
  end if;
  return new;
end;
$$;
revoke all on function spark_rls.guard_voluntary_leave() from public;
create trigger guard_voluntary_leave before update of left_at on public.team_members
  for each row execute function spark_rls.guard_voluntary_leave();

-- A previous consent must not silently carry over when a member rejoins.
create function spark_rls.reset_consent_on_membership_change()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if old.left_at is distinct from new.left_at then
    update public.team_ai_consents set consented_at=null,updated_at=now()
      where team_id=new.team_id and user_id=new.user_id;
  end if;
  return new;
end;
$$;
revoke all on function spark_rls.reset_consent_on_membership_change() from public;
create trigger reset_consent_on_membership_change after update of left_at on public.team_members
  for each row execute function spark_rls.reset_consent_on_membership_change();
