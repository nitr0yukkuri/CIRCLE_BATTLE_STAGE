-- Exercise the principal idea-to-team flow using the exact non-login roles
-- selected by the API, then confirm a third account cannot read team data.
begin;

create function pg_temp.assert_count(actual bigint, expected bigint, label text) returns void
language plpgsql as $$ begin
  if actual is distinct from expected then raise exception '%: expected %, got %', label, expected, actual; end if;
end $$;
create function pg_temp.assert_denied(statement text, label text) returns void
language plpgsql as $$ begin
  begin execute statement; exception when insufficient_privilege then return; end;
  raise exception '%: expected permission denied', label;
end $$;

insert into auth.users (id) values
  ('a3000000-0000-0000-0000-000000000001'),
  ('a3000000-0000-0000-0000-000000000002'),
  ('a3000000-0000-0000-0000-000000000003'),
  ('a3000000-0000-0000-0000-000000000004');

-- Applicant B can select a seeded profile skill using the exact API role.
select set_config('request.jwt.claim.sub', 'a3000000-0000-0000-0000-000000000002', true);
select set_config('request.jwt.claims', '{"sub":"a3000000-0000-0000-0000-000000000002","role":"authenticated","email":"b@ecc.ac.jp"}', true);
select set_config('request.jwt.claim.role', 'authenticated', true);
set local role spark_api_authenticated;
select pg_temp.assert_count((
  select count(*) from public.skills
  where name in ('フロントエンド', 'バックエンド', 'インフラ')
), 3, 'profile skills are seeded and readable');
delete from public.user_skills where user_id='a3000000-0000-0000-0000-000000000002';
insert into public.user_skills(user_id, skill_id, level)
select 'a3000000-0000-0000-0000-000000000002', id, 1
from public.skills where name='フロントエンド';
select pg_temp.assert_count((
  select count(*) from public.user_skills
  where user_id='a3000000-0000-0000-0000-000000000002'
), 1, 'API user can save a selected profile skill');
reset role;

insert into public.ideas (id, author_id, title, description, visibility, status, max_members)
values ('a4000000-0000-0000-0000-000000000001', 'a3000000-0000-0000-0000-000000000001', 'RLS flow', 'idea', 'public', 'recruiting', 4);

-- Applicant B sends an application. The request role and auth.uid() must agree.
select set_config('request.jwt.claim.sub', 'a3000000-0000-0000-0000-000000000002', true);
select set_config('request.jwt.claims', '{"sub":"a3000000-0000-0000-0000-000000000002","role":"authenticated","email":"b@ecc.ac.jp"}', true);
select set_config('request.jwt.claim.role', 'authenticated', true);
set local role spark_api_authenticated;
insert into public.applications(idea_id, user_id, message)
values ('a4000000-0000-0000-0000-000000000001', 'a3000000-0000-0000-0000-000000000002', '参加希望');
select pg_temp.assert_count((select count(*) from public.applications), 1, 'applicant reads own application');
reset role;

-- Owner A sees the application, approves it, and adds both team members.
select set_config('request.jwt.claim.sub', 'a3000000-0000-0000-0000-000000000001', true);
select set_config('request.jwt.claims', '{"sub":"a3000000-0000-0000-0000-000000000001","role":"authenticated","email":"a@ecc.ac.jp"}', true);
select set_config('request.jwt.claim.role', 'authenticated', true);
set local role spark_api_authenticated;
select pg_temp.assert_count((select count(*) from public.applications), 1, 'owner reads application for own idea');
insert into public.teams(id, idea_id, leader_id)
values ('a5000000-0000-0000-0000-000000000001', 'a4000000-0000-0000-0000-000000000001', 'a3000000-0000-0000-0000-000000000001');
insert into public.team_members(team_id, user_id, role)
values ('a5000000-0000-0000-0000-000000000001', 'a3000000-0000-0000-0000-000000000001', 'leader');
insert into public.team_members(team_id, user_id, role)
values ('a5000000-0000-0000-0000-000000000001', 'a3000000-0000-0000-0000-000000000002', 'member');
update public.applications set status='approved', decided_at=now()
where idea_id='a4000000-0000-0000-0000-000000000001' and user_id='a3000000-0000-0000-0000-000000000002';
select pg_temp.assert_count((select count(*) from public.team_members where left_at is null), 2, 'approved members are active');

-- Notification outbox writes are denied to an API user and available to the
-- narrowly elevated server role only.
select pg_temp.assert_denied(
  $sql$insert into public.notification_outbox(event_key,user_id,kind,payload) values ('forged','a3000000-0000-0000-0000-000000000002','approval','{}')$sql$,
  'API cannot forge notification outbox events'
);
reset role;
set local role service_role;
insert into public.notification_outbox(event_key,user_id,kind,payload)
values ('test-approval','a3000000-0000-0000-0000-000000000002','approval','{"title":"approved"}');
select pg_temp.assert_count((select count(*) from public.notification_outbox), 1, 'service role enqueues approval notification');
reset role;

-- Applicant B can read the private team and send a message.
select set_config('request.jwt.claim.sub', 'a3000000-0000-0000-0000-000000000002', true);
select set_config('request.jwt.claims', '{"sub":"a3000000-0000-0000-0000-000000000002","role":"authenticated","email":"b@ecc.ac.jp"}', true);
select set_config('request.jwt.claim.role', 'authenticated', true);
set local role spark_api_authenticated;
select pg_temp.assert_count((select count(*) from public.teams), 1, 'member reads joined team');
insert into public.messages(team_id, sender_id, body)
values ('a5000000-0000-0000-0000-000000000001', 'a3000000-0000-0000-0000-000000000002', '参加しました');
select pg_temp.assert_count((select count(*) from public.messages), 1, 'member reads team messages');
insert into public.decisions(team_id,author_id,title,body,status,source_message_id)
select team_id,sender_id,'React に決定しました','React に決定しました','decided',id
from public.messages where body='参加しました';
select pg_temp.assert_count((select count(*) from public.decisions where status='decided' and removed_at is null), 1, 'member reads recorded decision');
select pg_temp.assert_denied(
  $sql$update public.decisions set removed_at=now(),removed_by='a3000000-0000-0000-0000-000000000002' where team_id='a5000000-0000-0000-0000-000000000001'$sql$,
  'message author cannot remove an idea decision'
);
reset role;
-- Leadership transfer does not transfer the original idea author's permission.
update public.teams set leader_id='a3000000-0000-0000-0000-000000000002'
where id='a5000000-0000-0000-0000-000000000001';
set local role spark_api_authenticated;
select pg_temp.assert_count((select case when spark_rls.can_remove_team_decision('a5000000-0000-0000-0000-000000000001') then 1 else 0 end), 0, 'new leader cannot remove original author decisions');
reset role;
select set_config('request.jwt.claim.sub', 'a3000000-0000-0000-0000-000000000001', true);
select set_config('request.jwt.claims', '{"sub":"a3000000-0000-0000-0000-000000000001","role":"authenticated","email":"a@ecc.ac.jp"}', true);
set local role spark_api_authenticated;
select pg_temp.assert_count((select case when spark_rls.can_remove_team_decision('a5000000-0000-0000-0000-000000000001') then 1 else 0 end), 1, 'original author retains decision permission');
update public.decisions set removed_at=now(),removed_by='a3000000-0000-0000-0000-000000000001'
where source_message_id in (select id from public.messages where body='参加しました');
reset role;
update public.teams set leader_id='a3000000-0000-0000-0000-000000000001'
where id='a5000000-0000-0000-0000-000000000001';
select set_config('request.jwt.claim.sub', 'a3000000-0000-0000-0000-000000000002', true);
select set_config('request.jwt.claims', '{"sub":"a3000000-0000-0000-0000-000000000002","role":"authenticated","email":"b@ecc.ac.jp"}', true);
set local role spark_api_authenticated;
-- A retried or edited source must not resurrect a member-removed decision.
insert into public.decisions(team_id,author_id,title,body,status,source_message_id)
select team_id,sender_id,'React に決定しました','React に決定しました','decided',id
from public.messages where body='参加しました'
on conflict (source_message_id) where source_message_id is not null do update
set title=excluded.title,body=excluded.body,updated_at=now()
where public.decisions.removed_at is null;
select pg_temp.assert_count((select count(*) from public.decisions where removed_at is null), 0, 'removed decision is hidden from summary');
reset role;

-- Outsider C can see the public idea but cannot discover team membership,
-- applications, messages, or the recipient's notification.
select set_config('request.jwt.claim.sub', 'a3000000-0000-0000-0000-000000000003', true);
select set_config('request.jwt.claims', '{"sub":"a3000000-0000-0000-0000-000000000003","role":"authenticated","email":"c@ecc.ac.jp"}', true);
select set_config('request.jwt.claim.role', 'authenticated', true);
set local role spark_api_authenticated;
select pg_temp.assert_count((select count(*) from public.ideas where id='a4000000-0000-0000-0000-000000000001'), 1, 'outsider sees public idea');
select pg_temp.assert_count((select count(*) from public.teams), 0, 'outsider cannot see team');
select pg_temp.assert_count((select count(*) from public.team_members), 0, 'outsider cannot see members');
select pg_temp.assert_count((select count(*) from public.applications), 0, 'outsider cannot see applications');
select pg_temp.assert_count((select count(*) from public.messages), 0, 'outsider cannot see messages');
select pg_temp.assert_count((select count(*) from public.decisions), 0, 'outsider cannot see decisions');
select pg_temp.assert_count((select count(*) from public.notifications), 0, 'outsider cannot see notifications');
select pg_temp.assert_denied(
  $sql$insert into public.messages(team_id,sender_id,body) values ('a5000000-0000-0000-0000-000000000001','a3000000-0000-0000-0000-000000000003','intrude')$sql$,
  'outsider cannot post to private team'
);
reset role;

-- Non-ECC users remain blocked even if an old session sets the retired local
-- development override flag.
select set_config('request.jwt.claim.sub', 'a3000000-0000-0000-0000-000000000004', true);
select set_config('request.jwt.claims', '{"sub":"a3000000-0000-0000-0000-000000000004","role":"authenticated","email":"tester@gmail.com"}', true);
select set_config('request.jwt.claim.role', 'authenticated', true);
select set_config('spark.allow_non_ecc_auth_for_development', 'true', true);
set local role spark_api_authenticated;
select pg_temp.assert_count((select count(*) from public.ideas where id='a4000000-0000-0000-0000-000000000001'), 0, 'RLS rejects personal account');
reset role;
select set_config('spark.allow_non_ecc_auth_for_development', 'false', true);

-- Anonymous API reads remain limited to public data.
select set_config('request.jwt.claim.sub', '', true);
select set_config('request.jwt.claims', '{"role":"anon"}', true);
select set_config('request.jwt.claim.role', 'anon', true);
set local role spark_api_anon;
select pg_temp.assert_count((select count(*) from public.ideas where id='a4000000-0000-0000-0000-000000000001'), 1, 'anon sees public idea');
select pg_temp.assert_count((select case when spark_rls.can_access_idea('a4000000-0000-0000-0000-000000000001') then 1 else 0 end), 1, 'anonymous API can run public image access policy helper');
select pg_temp.assert_count((select count(*) from public.teams), 0, 'anon cannot see private team');
select pg_temp.assert_count((select count(*) from public.applications), 0, 'anon cannot see applications');
reset role;

-- Final summaries stay private and only a member can mark themselves as left.
savepoint voluntary_leave_test;
select set_config('request.jwt.claim.sub', 'a3000000-0000-0000-0000-000000000002', true);
select set_config('request.jwt.claims', '{"sub":"a3000000-0000-0000-0000-000000000002","role":"authenticated","email":"b@ecc.ac.jp"}', true);
set local role spark_api_authenticated;
select pg_temp.assert_count((select case when spark_rls.can_generate_team_final_summary('a5000000-0000-0000-0000-000000000001') then 1 else 0 end), 0, 'member cannot request summary');
select pg_temp.assert_denied(
  $sql$insert into public.team_final_summaries(team_id,generation_id,requested_by,status) values ('a5000000-0000-0000-0000-000000000001','a6000000-0000-0000-0000-000000000001','a3000000-0000-0000-0000-000000000002','pending')$sql$,
  'member cannot create summary'
);
reset role;
select set_config('request.jwt.claim.sub', 'a3000000-0000-0000-0000-000000000001', true);
select set_config('request.jwt.claims', '{"sub":"a3000000-0000-0000-0000-000000000001","role":"authenticated","email":"a@ecc.ac.jp"}', true);
set local role spark_api_authenticated;
select pg_temp.assert_count((select case when spark_rls.can_generate_team_final_summary('a5000000-0000-0000-0000-000000000001') then 1 else 0 end), 1, 'idea author can request summary');
select pg_temp.assert_count((select case when spark_rls.lock_team_membership_change('a5000000-0000-0000-0000-000000000001') then 1 else 0 end), 1, 'member can lock own team');
select pg_temp.assert_denied(
  $sql$update public.team_members set left_at=now() where team_id='a5000000-0000-0000-0000-000000000001' and user_id='a3000000-0000-0000-0000-000000000002'$sql$,
  'leader cannot remove another member'
);
insert into public.team_final_summaries(team_id,generation_id,requested_by,status)
values ('a5000000-0000-0000-0000-000000000001','a6000000-0000-0000-0000-000000000001','a3000000-0000-0000-0000-000000000001','pending');
update public.team_final_summaries set status='ready',text='要約',provider='groq',completed_at=now()
where team_id='a5000000-0000-0000-0000-000000000001';
-- Regeneration keeps the previous result until a replacement succeeds.
insert into public.team_final_summaries(team_id,generation_id,requested_by,status)
values ('a5000000-0000-0000-0000-000000000001','a6000000-0000-0000-0000-000000000002','a3000000-0000-0000-0000-000000000001','pending')
on conflict(team_id) do update set generation_id=excluded.generation_id,
  requested_by=excluded.requested_by,status='pending',started_at=now()
where public.team_final_summaries.status in ('ready','failed') or
  (public.team_final_summaries.status='pending' and public.team_final_summaries.started_at < now()-interval '3 minutes');
select pg_temp.assert_count((select count(*) from public.team_final_summaries
  where status='pending' and text='要約' and provider='groq' and completed_at is not null), 1,
  'regeneration keeps previous summary');
update public.team_final_summaries
set status=case when text is not null then 'ready' else 'failed' end
where team_id='a5000000-0000-0000-0000-000000000001'
  and generation_id='a6000000-0000-0000-0000-000000000002' and status='pending';
select pg_temp.assert_count((select count(*) from public.team_final_summaries
  where status='ready' and text='要約'), 1, 'failed regeneration restores previous summary');
reset role;
-- Neither the current leader nor the original author can leave.
savepoint transfer_leave_test;
select set_config('request.jwt.claim.sub', 'a3000000-0000-0000-0000-000000000001', true);
select set_config('request.jwt.claims', '{"sub":"a3000000-0000-0000-0000-000000000001","role":"authenticated","email":"a@ecc.ac.jp"}', true);
set local role spark_api_authenticated;
select pg_temp.assert_denied(
  $sql$update public.team_members set left_at=now() where team_id='a5000000-0000-0000-0000-000000000001' and user_id='a3000000-0000-0000-0000-000000000001'$sql$,
  'leader cannot leave'
);
update public.team_members set role='leader'
where team_id='a5000000-0000-0000-0000-000000000001' and user_id='a3000000-0000-0000-0000-000000000002';
update public.teams set leader_id='a3000000-0000-0000-0000-000000000002'
where id='a5000000-0000-0000-0000-000000000001';
update public.team_members set role='member'
where team_id='a5000000-0000-0000-0000-000000000001' and user_id='a3000000-0000-0000-0000-000000000001';
select pg_temp.assert_denied(
  $sql$update public.team_members set left_at=now() where team_id='a5000000-0000-0000-0000-000000000001' and user_id='a3000000-0000-0000-0000-000000000001'$sql$,
  'original author cannot leave after leadership transfer'
);
select pg_temp.assert_count((select count(*) from public.team_members where left_at is null), 2, 'author remains a member');
reset role;
select set_config('request.jwt.claim.sub', 'a3000000-0000-0000-0000-000000000002', true);
select set_config('request.jwt.claims', '{"sub":"a3000000-0000-0000-0000-000000000002","role":"authenticated","email":"b@ecc.ac.jp"}', true);
set local role spark_api_authenticated;
select pg_temp.assert_denied(
  $sql$update public.team_members set left_at=now() where team_id='a5000000-0000-0000-0000-000000000001' and user_id='a3000000-0000-0000-0000-000000000002'$sql$,
  'new leader cannot leave'
);
reset role;
rollback to savepoint transfer_leave_test;

select set_config('request.jwt.claim.sub', 'a3000000-0000-0000-0000-000000000002', true);
select set_config('request.jwt.claims', '{"sub":"a3000000-0000-0000-0000-000000000002","role":"authenticated","email":"b@ecc.ac.jp"}', true);
set local role spark_api_authenticated;
select pg_temp.assert_count((select count(*) from public.team_final_summaries where status='ready' and provider='groq'), 1, 'member reads final summary');
with changed as (
  update public.team_final_summaries set status='failed'
  where team_id='a5000000-0000-0000-0000-000000000001' returning 1
) select pg_temp.assert_count(count(*), 0, 'member cannot modify summary') from changed;
insert into public.team_ai_consents(team_id,user_id,consented_at)
values ('a5000000-0000-0000-0000-000000000001','a3000000-0000-0000-0000-000000000002',now());
update public.team_members set left_at=now()
where team_id='a5000000-0000-0000-0000-000000000001' and user_id='a3000000-0000-0000-0000-000000000002';
select pg_temp.assert_count((select count(*) from public.team_final_summaries), 0, 'former member cannot read summary');
reset role;
select pg_temp.assert_count((select count(*) from public.team_ai_consents where team_id='a5000000-0000-0000-0000-000000000001' and user_id='a3000000-0000-0000-0000-000000000002' and consented_at is null), 1, 'leaving resets AI consent');
select set_config('request.jwt.claim.sub', 'a3000000-0000-0000-0000-000000000003', true);
select set_config('request.jwt.claims', '{"sub":"a3000000-0000-0000-0000-000000000003","role":"authenticated","email":"c@ecc.ac.jp"}', true);
set local role spark_api_authenticated;
select pg_temp.assert_count((select count(*) from public.team_final_summaries), 0, 'outsider cannot read final summary');
select pg_temp.assert_denied(
  $sql$insert into public.team_final_summaries(team_id,generation_id,requested_by,status) values ('a5000000-0000-0000-0000-000000000001','a6000000-0000-0000-0000-000000000002','a3000000-0000-0000-0000-000000000003','pending')$sql$,
  'outsider cannot generate a summary'
);
reset role;
select set_config('request.jwt.claim.sub', 'a3000000-0000-0000-0000-000000000001', true);
select set_config('request.jwt.claims', '{"sub":"a3000000-0000-0000-0000-000000000001","role":"authenticated","email":"a@ecc.ac.jp"}', true);
set local role spark_api_authenticated;
update public.teams set status='dissolved' where id='a5000000-0000-0000-0000-000000000001';
select pg_temp.assert_count((select count(*) from public.team_final_summaries where status='ready'), 1, 'member retains dissolved team summary');
reset role;
rollback to savepoint voluntary_leave_test;

-- The original author retains deletion rights after transferring leadership.
savepoint owner_delete_test;
update public.teams set leader_id='a3000000-0000-0000-0000-000000000002'
where id='a5000000-0000-0000-0000-000000000001';
select set_config('request.jwt.claim.sub', 'a3000000-0000-0000-0000-000000000001', true);
select set_config('request.jwt.claims', '{"sub":"a3000000-0000-0000-0000-000000000001","role":"authenticated","email":"a@ecc.ac.jp"}', true);
set local role spark_api_authenticated;
select pg_temp.assert_count((select case when spark_rls.can_delete_idea('a4000000-0000-0000-0000-000000000001') then 1 else 0 end), 1, 'author can delete after transfer');
select pg_temp.assert_denied($sql$delete from public.ideas where id='a4000000-0000-0000-0000-000000000001'$sql$, 'direct deletion denied');
select pg_temp.assert_denied($sql$update public.ideas set deleted_at=now() where id='a4000000-0000-0000-0000-000000000001'$sql$, 'direct soft deletion denied');
select pg_temp.assert_count((select case when spark_rls.delete_team_as_owner('a5000000-0000-0000-0000-000000000001')='deleted' then 1 else 0 end), 1, 'author deletes group after transfer');
select pg_temp.assert_count((select count(*) from public.teams), 0, 'deleted group hidden from author');
reset role;
select set_config('request.jwt.claim.sub', 'a3000000-0000-0000-0000-000000000002', true);
select set_config('request.jwt.claims', '{"sub":"a3000000-0000-0000-0000-000000000002","role":"authenticated","email":"b@ecc.ac.jp"}', true);
set local role spark_api_authenticated;
select pg_temp.assert_count((select count(*) from public.teams), 0, 'deleted group hidden from other members');
select pg_temp.assert_count((select count(*) from public.messages), 0, 'deleted group messages hidden');
select pg_temp.assert_count((select count(*) from public.team_final_summaries), 0, 'deleted group summary hidden');
reset role;
rollback to savepoint owner_delete_test;

select set_config('request.jwt.claim.sub', 'a3000000-0000-0000-0000-000000000003', true);
select set_config('request.jwt.claims', '{"sub":"a3000000-0000-0000-0000-000000000003","role":"authenticated","email":"c@ecc.ac.jp"}', true);
set local role spark_api_authenticated;
select pg_temp.assert_count((select case when spark_rls.delete_team_as_owner('a5000000-0000-0000-0000-000000000001')='forbidden' then 1 else 0 end), 1, 'outsider cannot delete group');
reset role;

select set_config('request.jwt.claim.sub', 'a3000000-0000-0000-0000-000000000002', true);
select set_config('request.jwt.claims', '{"sub":"a3000000-0000-0000-0000-000000000002","role":"authenticated","email":"b@ecc.ac.jp"}', true);
set local role spark_api_authenticated;
select pg_temp.assert_count((select case when spark_rls.delete_team_as_owner('a5000000-0000-0000-0000-000000000001')='forbidden' then 1 else 0 end), 1, 'member cannot delete group');
reset role;
update public.teams set leader_id='a3000000-0000-0000-0000-000000000002'
where id='a5000000-0000-0000-0000-000000000001';
set local role spark_api_authenticated;
select pg_temp.assert_count((select case when spark_rls.can_delete_idea('a4000000-0000-0000-0000-000000000001') then 1 else 0 end), 1, 'current leader can delete');
select pg_temp.assert_count((select case when spark_rls.delete_idea_as_leader('a4000000-0000-0000-0000-000000000001')='deleted' then 1 else 0 end), 1, 'current leader deletes team idea');
select pg_temp.assert_count((select count(*) from public.teams), 0, 'leader deletes group');
reset role;
select pg_temp.assert_count((select count(*) from public.ideas where id='a4000000-0000-0000-0000-000000000001' and status='archived' and deleted_at is not null), 1, 'deleted team idea retained for integrity');

-- Before a team exists, the author can delete their own draft.
insert into public.ideas(id,author_id,title,description,visibility,status)
values ('a4000000-0000-0000-0000-000000000002','a3000000-0000-0000-0000-000000000001','Draft','Draft','private','draft');
select set_config('request.jwt.claim.sub', 'a3000000-0000-0000-0000-000000000001', true);
select set_config('request.jwt.claims', '{"sub":"a3000000-0000-0000-0000-000000000001","role":"authenticated","email":"a@ecc.ac.jp"}', true);
set local role spark_api_authenticated;
select pg_temp.assert_count((select case when spark_rls.delete_idea_as_leader('a4000000-0000-0000-0000-000000000002')='deleted' then 1 else 0 end), 1, 'author deletes unteamed draft');
reset role;

rollback;
