-- Align the API role's RLS policies with the multi-user workflows.
-- These policies do not grant write access to browser Data API roles.

create policy api_ideas_access on public.ideas for select to spark_api_authenticated
  using (spark_rls.can_access_idea(id));
create policy api_ideas_leader_update on public.ideas for update to spark_api_authenticated
  using (spark_rls.is_idea_team_leader(id))
  with check (spark_rls.is_idea_team_leader(id));
create policy api_applications_leader_read on public.applications for select to spark_api_authenticated
  using (spark_rls.is_idea_team_leader(idea_id));

-- A former member must be able to rejoin through a new invitation.
create policy api_team_members_self_read on public.team_members for select to spark_api_authenticated
  using (user_id = (select auth.uid()));

-- A transferred leader can change recruitment settings without changing idea content.
revoke update on public.ideas from spark_api_authenticated;
grant update (status, visibility, max_members, updated_at) on public.ideas to spark_api_authenticated;
create function spark_rls.guard_leader_idea_update()
returns trigger language plpgsql set search_path = ''
as $$
begin
  if current_user = 'spark_api_authenticated' and old.author_id is distinct from (select auth.uid())
    and (to_jsonb(new) - array['status','visibility','max_members','updated_at'])
        is distinct from (to_jsonb(old) - array['status','visibility','max_members','updated_at']) then
    raise exception 'Only the idea author may edit its content' using errcode = '42501';
  end if;
  return new;
end;
$$;
create trigger zz_guard_leader_idea_update before update on public.ideas
  for each row execute function spark_rls.guard_leader_idea_update();

-- Invitees can see only the invitation summary until they join the team.
create function spark_rls.pending_invitations()
returns table(id uuid, team_id uuid, idea_title text, inviter_name text, message text, status text, created_at timestamptz)
language sql stable security definer set search_path = ''
as $$
  select v.id, v.team_id, i.title, p.anonymous_name, v.message, v.status, v.created_at
  from public.invitations v
  join public.teams t on t.id = v.team_id
  join public.ideas i on i.id = t.idea_id
  join public.profiles p on p.user_id = v.inviter_id
  where v.invitee_id = (select auth.uid()) and v.status = 'pending'
    and t.status = 'active' and i.deleted_at is null
    and (select spark_rls.is_allowed_ecc_account())
$$;

-- Serialize acceptance against other joins and recheck the invitation after locking.
create function spark_rls.lock_pending_invitation(target_invitation uuid)
returns table(team_id uuid, leader_id uuid, team_status text, idea_title text,
              max_members smallint, deleted_at timestamptz, member_count bigint)
language plpgsql security definer set search_path = ''
as $$
begin
  if not spark_rls.is_allowed_ecc_account() then return; end if;
  perform i.id from public.invitations v
  join public.teams t on t.id = v.team_id
  join public.ideas i on i.id = t.idea_id
  where v.id = target_invitation and v.invitee_id = (select auth.uid()) and v.status = 'pending'
  for update of i;
  if not found then return; end if;
  perform v.id from public.invitations v
  where v.id = target_invitation and v.invitee_id = (select auth.uid()) and v.status = 'pending'
  for update;
  if not found then return; end if;
  return query
    select t.id, t.leader_id, t.status, i.title, i.max_members, i.deleted_at,
      (select count(*) from public.team_members m where m.team_id = t.id and m.left_at is null)
    from public.invitations v
    join public.teams t on t.id = v.team_id
    join public.ideas i on i.id = t.idea_id
    where v.id = target_invitation and v.invitee_id = (select auth.uid()) and v.status = 'pending';
end;
$$;

-- Only close recruitment once the caller has joined an active, full team.
create function spark_rls.close_team_idea_if_full(target_team uuid)
returns void language plpgsql security definer set search_path = ''
as $$
declare target_idea uuid;
begin
  if not spark_rls.is_allowed_ecc_account() or not spark_rls.is_team_member(target_team) then return; end if;
  select t.idea_id into target_idea from public.teams t where t.id = target_team and t.status = 'active';
  if not found then return; end if;
  perform i.id from public.ideas i where i.id = target_idea for update;
  update public.ideas i set status = 'closed'
  where i.id = target_idea and i.status = 'recruiting'
    and (select count(*) from public.team_members m where m.team_id = target_team and m.left_at is null) >= i.max_members;
end;
$$;

-- Approval is valid only after every active member has approved the current draft.
create function spark_rls.all_active_members_approved(target_spec uuid, target_team uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select spark_rls.is_team_member(target_team)
    and exists (select 1 from public.team_members m where m.team_id = target_team and m.left_at is null)
    and not exists (
      select 1 from public.team_members m
      where m.team_id = target_team and m.left_at is null and not exists (
        select 1 from public.specification_approvals a
        where a.specification_id = target_spec and a.user_id = m.user_id
      )
    )
$$;
create policy api_specifications_update on public.specifications for update to spark_api_authenticated
  using (spark_rls.is_team_member(team_id))
  with check (
    spark_rls.is_team_member(team_id) and (
      (status = 'draft' and approved_at is null)
      or (status = 'approved' and approved_at is not null and spark_rls.all_active_members_approved(id, team_id))
    )
  );
create policy api_approvals_reset on public.specification_approvals for delete to spark_api_authenticated
  using (exists (select 1 from public.specifications s where s.id = specification_id
    and s.status = 'draft' and spark_rls.is_team_member(s.team_id)));
create policy api_exports_insert on public.spec_exports for insert to spark_api_authenticated
  with check (exists (select 1 from public.specifications s where s.id = specification_id
    and s.status = 'approved' and spark_rls.is_team_member(s.team_id)));
create policy api_exports_update on public.spec_exports for update to spark_api_authenticated
  using (exists (select 1 from public.specifications s where s.id = specification_id
    and s.status = 'approved' and spark_rls.is_team_member(s.team_id)))
  with check (exists (select 1 from public.specifications s where s.id = specification_id
    and s.status = 'approved' and spark_rls.is_team_member(s.team_id)));

create policy api_proposals_owner_adopt on public.proposals for update to spark_api_authenticated
  using (spark_rls.owns_idea(idea_id))
  with check (spark_rls.owns_idea(idea_id));
-- Proposal authors may edit their text; only the idea owner may change adoption.
revoke update on public.proposals from spark_api_authenticated;
grant update (adopted_at, updated_at) on public.proposals to spark_api_authenticated;
create function spark_rls.guard_proposal_update()
returns trigger language plpgsql set search_path = ''
as $$
begin
  if current_user = 'spark_api_authenticated' then
    if new.body is distinct from old.body and old.author_id is distinct from (select auth.uid()) then
      raise exception 'Only the proposal author may edit its text' using errcode = '42501';
    end if;
    if new.adopted_at is distinct from old.adopted_at and not spark_rls.owns_idea(old.idea_id) then
      raise exception 'Only the idea owner may change adoption' using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;
create trigger zz_guard_proposal_update before update on public.proposals
  for each row execute function spark_rls.guard_proposal_update();
revoke update, delete on public.skills from spark_api_authenticated;
create policy api_skills_insert on public.skills for insert to spark_api_authenticated
  with check (char_length(btrim(name)) between 1 and 80 and slug = lower(slug)
    and char_length(slug) between 1 and 100);

-- pgvector is optional on installations without the extension.
do $$
begin
  if to_regclass('public.idea_embeddings') is not null then
    execute 'create policy api_embeddings_read on public.idea_embeddings for select to spark_api_authenticated using (spark_rls.can_access_idea(idea_id))';
    execute 'create policy api_embeddings_insert on public.idea_embeddings for insert to spark_api_authenticated with check (spark_rls.owns_idea(idea_id))';
    execute 'create policy api_embeddings_update on public.idea_embeddings for update to spark_api_authenticated using (spark_rls.owns_idea(idea_id)) with check (spark_rls.owns_idea(idea_id))';
    execute 'create policy api_embeddings_delete on public.idea_embeddings for delete to spark_api_authenticated using (spark_rls.owns_idea(idea_id))';
  end if;
end;
$$;

revoke all on function spark_rls.guard_leader_idea_update(), spark_rls.guard_proposal_update() from public;
revoke all on function spark_rls.pending_invitations(), spark_rls.lock_pending_invitation(uuid),
  spark_rls.close_team_idea_if_full(uuid), spark_rls.all_active_members_approved(uuid, uuid) from public;
grant execute on function spark_rls.pending_invitations(), spark_rls.lock_pending_invitation(uuid),
  spark_rls.close_team_idea_if_full(uuid), spark_rls.all_active_members_approved(uuid, uuid) to spark_api_authenticated;
