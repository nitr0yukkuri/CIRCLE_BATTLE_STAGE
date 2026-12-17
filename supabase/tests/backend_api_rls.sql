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
rollback;
