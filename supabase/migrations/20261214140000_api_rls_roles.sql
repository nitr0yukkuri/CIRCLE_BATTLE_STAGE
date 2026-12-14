-- Use non-login roles for API requests so every request executes with RLS.
-- The backend connects as a trusted database owner and switches role inside
-- each transaction; these roles are never issued to browser clients.
do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'spark_api_anon') then
    create role spark_api_anon nologin inherit nobypassrls;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'spark_api_authenticated') then
    create role spark_api_authenticated nologin inherit nobypassrls;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then
    create role service_role nologin bypassrls;
  end if;
end;
$$;

alter role spark_api_anon nologin inherit nobypassrls;
alter role spark_api_authenticated nologin inherit nobypassrls;
grant anon to spark_api_anon;
grant authenticated to spark_api_authenticated;

grant usage on schema public, spark_rls to spark_api_anon, spark_api_authenticated;
grant select on all tables in schema public to spark_api_anon;
grant select, insert, update, delete on all tables in schema public to spark_api_authenticated;
grant usage, select on all sequences in schema public to spark_api_authenticated;

-- The API reads these columns only to join public aliases to their rows. The
-- internal roles are not part of the JWT role allow-list and never reach clients.
grant select on public.profiles to spark_api_anon, spark_api_authenticated;

-- Narrow system elevation is used only for the notification outbox and the
-- AI circuit/quota bookkeeping. User content continues under the API roles.
grant select, insert, update, delete on public.notification_outbox,
  public.notifications, public.notification_settings, public.push_subscriptions,
  public.ai_usage_daily, public.ai_provider_circuit to service_role;

-- API-only tag writes. Browser-facing authenticated clients retain read-only tags.
create policy api_tags_insert on public.tags for insert to spark_api_authenticated
  with check (slug = lower(slug) and char_length(btrim(name)) between 1 and 80);
create policy api_tags_update on public.tags for update to spark_api_authenticated
  using (true) with check (slug = lower(slug) and char_length(btrim(name)) between 1 and 80);

-- Profile creation and settings updates are restricted to the caller.
create policy api_profiles_insert_self on public.profiles for insert to spark_api_authenticated
  with check (user_id = (select auth.uid()));
create policy api_private_profiles_insert_self on public.private_profiles for insert to spark_api_authenticated
  with check (user_id = (select auth.uid()));
create or replace function spark_rls.is_current_teammate(target_user uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1
    from public.team_members own_member
    join public.team_members target_member on target_member.team_id = own_member.team_id
    join public.teams t on t.id = own_member.team_id
    where own_member.user_id = (select auth.uid()) and own_member.left_at is null
      and target_member.user_id = target_user and target_member.left_at is null and t.status = 'active'
  )
$$;
grant execute on function spark_rls.is_current_teammate(uuid) to authenticated;
create policy api_private_profiles_team_share on public.private_profiles for select to spark_api_authenticated
  using (user_id = (select auth.uid()) or spark_rls.is_current_teammate(user_id));
grant insert (user_id, anonymous_name) on public.profiles to spark_api_authenticated;
grant update (share_full_name_with_team, share_department_with_team) on public.private_profiles to spark_api_authenticated;

-- Team creation is tied to the idea owner. Team members can read their team,
-- and only the current leader or a valid invitee can change membership.
drop policy teams_member_read on public.teams;
create policy teams_member_read on public.teams for select to authenticated
  using (leader_id = (select auth.uid()) or spark_rls.is_team_member(id));
create policy api_teams_insert_owner on public.teams for insert to spark_api_authenticated
  with check (
    leader_id = (select auth.uid())
    and exists (select 1 from public.ideas i where i.id = idea_id and i.author_id = (select auth.uid()))
  );
create policy api_teams_update_leader on public.teams for update to spark_api_authenticated
  using (spark_rls.is_team_leader(id))
  with check (leader_id = (select auth.uid()) or spark_rls.is_team_member(id));
revoke insert, update, delete on public.teams from authenticated;
grant insert (idea_id, leader_id) on public.teams to spark_api_authenticated;
grant update (idea_id, leader_id, status) on public.teams to spark_api_authenticated;

create policy api_team_members_insert on public.team_members for insert to spark_api_authenticated
  with check (
    (role = 'leader' and user_id = (select auth.uid()) and spark_rls.is_team_leader(team_id))
    or (role = 'member' and spark_rls.is_team_leader(team_id))
    or (role = 'member' and user_id = (select auth.uid()) and exists (
      select 1 from public.invitations i
      where i.team_id = team_members.team_id and i.invitee_id = (select auth.uid()) and i.status = 'pending'
    ))
  );
create policy api_team_members_update on public.team_members for update to spark_api_authenticated
  using (spark_rls.is_team_leader(team_id) or user_id = (select auth.uid()))
  with check (
    (role in ('leader', 'member') and spark_rls.is_team_leader(team_id))
    or (role = 'member' and user_id = (select auth.uid()))
  );
revoke insert, update, delete on public.team_members from authenticated;
grant insert (team_id, user_id, role) on public.team_members to spark_api_authenticated;
grant update (role, joined_at, left_at) on public.team_members to spark_api_authenticated;

create or replace function spark_rls.is_idea_team_leader(target_idea uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.teams t
    where t.idea_id = target_idea and t.leader_id = (select auth.uid()) and t.status = 'active'
  )
$$;
grant execute on function spark_rls.is_idea_team_leader(uuid) to authenticated;

create policy api_applications_update on public.applications for update to spark_api_authenticated
  using (
    (status = 'pending' and (spark_rls.owns_idea(idea_id) or spark_rls.is_idea_team_leader(idea_id)))
    or (user_id = (select auth.uid()) and status = 'pending')
  )
  with check (
    (status in ('approved', 'rejected') and decided_at is not null
      and (spark_rls.owns_idea(idea_id) or spark_rls.is_idea_team_leader(idea_id)))
    or (user_id = (select auth.uid()) and status = 'withdrawn' and decided_at is not null)
  );
grant update (status, decided_at) on public.applications to spark_api_authenticated;

create policy api_invitations_update on public.invitations for update to spark_api_authenticated
  using (
    status = 'pending'
    and (invitee_id = (select auth.uid()) or (inviter_id = (select auth.uid()) and spark_rls.is_team_leader(team_id)))
  )
  with check (
    (invitee_id = (select auth.uid()) and status in ('accepted', 'declined') and decided_at is not null)
    or (inviter_id = (select auth.uid()) and status = 'cancelled' and decided_at is not null and spark_rls.is_team_leader(team_id))
  );
grant update (status, decided_at) on public.invitations to spark_api_authenticated;

-- Private image metadata is readable only by the API after idea-access checks.
create policy api_idea_images_read on public.idea_images for select to spark_api_authenticated
  using (spark_rls.can_access_idea(idea_id));
create policy api_anon_idea_images_read on public.idea_images for select to spark_api_anon
  using (spark_rls.can_access_idea(idea_id));
grant select (storage_path) on public.idea_images to spark_api_anon, spark_api_authenticated;
