-- Hardening of the backend feature tables (review of the backend PR).
-- Direct Data API access must not be able to bypass the approval flow, and
-- storage paths embed the author's auth user id so they must not be readable.

-- 1. idea_images: hide storage_path (it contains the author's auth user id).
--    The API issues signed URLs by position after its own access checks.
drop policy if exists idea_images_read_public on public.idea_images;
revoke select on public.idea_images from anon;
revoke select (storage_path) on public.idea_images from authenticated;

-- 2. applications: only the applicant can create a pending row; reading must
--    not touch ideas.author_id directly (no column privilege) so use the helper.
drop policy applications_read_applicant_or_owner on public.applications;
create policy applications_read_applicant_or_owner on public.applications for select to authenticated
  using (user_id = (select auth.uid()) or spark_rls.owns_idea(idea_id));
drop policy applications_insert_self on public.applications;
create policy applications_insert_self on public.applications for insert to authenticated
  with check (user_id = (select auth.uid()) and status = 'pending' and decided_at is null and spark_rls.can_access_idea(idea_id));
revoke insert, update, delete on public.applications from authenticated;
grant insert (idea_id, user_id, message) on public.applications to authenticated;

-- 3. invitations: new rows are always pending.
drop policy invitations_insert_leader on public.invitations;
create policy invitations_insert_leader on public.invitations for insert to authenticated
  with check (inviter_id = (select auth.uid()) and status = 'pending' and decided_at is null and spark_rls.is_team_leader(team_id));
revoke insert, update, delete on public.invitations from authenticated;
grant insert (team_id, invitee_id, inviter_id, message) on public.invitations to authenticated;

-- 4. specifications: a single member must not be able to insert an approved spec.
drop policy specifications_team_write on public.specifications;
create policy specifications_team_write on public.specifications for insert to authenticated
  with check (created_by = (select auth.uid()) and status = 'draft' and approved_at is null and spark_rls.is_team_member(team_id));
revoke insert, update, delete on public.specifications from authenticated;
grant insert (team_id, version, title, content, created_by) on public.specifications to authenticated;

-- 5. messages: timestamps and soft-delete flags are not client-controlled.
revoke insert, update, delete on public.messages from authenticated;
grant insert (team_id, sender_id, client_message_id, body) on public.messages to authenticated;
grant update (body, edited_at, deleted_at) on public.messages to authenticated;

-- 6. reports: status is set by moderators only.
revoke insert, update, delete on public.reports from authenticated;
grant insert (reporter_id, target_type, target_id, reason) on public.reports to authenticated;

-- 7. notifications are created by the server; users may only mark them read or delete them.
revoke insert, update on public.notifications from authenticated;
grant update (read_at) on public.notifications to authenticated;
