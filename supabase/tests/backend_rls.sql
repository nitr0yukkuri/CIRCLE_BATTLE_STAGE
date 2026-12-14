-- Regression checks for 20261214130000_harden_backend_rls.sql.
-- Run against a disposable database after migrations; everything is rolled back.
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
  ('a0000000-0000-0000-0000-000000000001'),
  ('a0000000-0000-0000-0000-000000000002');
insert into public.ideas (id, author_id, title, description, visibility, status) values
  ('a1000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001', 'idea', 'idea', 'public', 'recruiting');
insert into public.idea_images (idea_id, storage_path) values
  ('a1000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001/a1000000-0000-0000-0000-000000000001/x.png');
insert into public.teams (id, idea_id, leader_id) values
  ('a2000000-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001');
insert into public.team_members (team_id, user_id, role) values
  ('a2000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001', 'leader'),
  ('a2000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000002', 'member');

-- anonymous visitors cannot read image rows at all
set local role anon;
select pg_temp.assert_denied('select id from public.idea_images', 'anonymous image rows');
select pg_temp.assert_denied('select storage_path from public.idea_images', 'anonymous storage paths');

-- member B (not the idea owner)
reset role;
select set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-000000000002', true);
select set_config('request.jwt.claims', '{"sub":"a0000000-0000-0000-0000-000000000002","role":"authenticated","email":"b@ecc.ac.jp"}', true);
set local role authenticated;
select pg_temp.assert_denied('select storage_path from public.idea_images', 'authenticated storage paths');
select pg_temp.assert_denied($sql$insert into public.applications(idea_id,user_id,status,decided_at) values ('a1000000-0000-0000-0000-000000000001','a0000000-0000-0000-0000-000000000002','approved',now())$sql$, 'self-approved application');
insert into public.applications(idea_id,user_id,message) values ('a1000000-0000-0000-0000-000000000001','a0000000-0000-0000-0000-000000000002','hi');
select pg_temp.assert_count((select count(*) from public.applications), 1, 'applicant reads own application');
select pg_temp.assert_denied($sql$insert into public.specifications(team_id,version,status,title,created_by,approved_at) values ('a2000000-0000-0000-0000-000000000001',1,'approved','x','a0000000-0000-0000-0000-000000000002',now())$sql$, 'self-approved specification');
insert into public.specifications(team_id,version,title,created_by) values ('a2000000-0000-0000-0000-000000000001',1,'draft','a0000000-0000-0000-0000-000000000002');
select pg_temp.assert_denied($sql$insert into public.messages(team_id,sender_id,body,created_at) values ('a2000000-0000-0000-0000-000000000001','a0000000-0000-0000-0000-000000000002','hi','2020-01-01')$sql$, 'backdated message');
insert into public.messages(team_id,sender_id,body) values ('a2000000-0000-0000-0000-000000000001','a0000000-0000-0000-0000-000000000002','hi');
select pg_temp.assert_denied($sql$insert into public.notifications(user_id,kind,title) values ('a0000000-0000-0000-0000-000000000002','approval','forged')$sql$, 'forged notification');
select pg_temp.assert_denied($sql$insert into public.reports(reporter_id,target_type,target_id,reason,status) values ('a0000000-0000-0000-0000-000000000002','idea','a1000000-0000-0000-0000-000000000001','x','resolved')$sql$, 'report with status');

-- idea owner A can read the application
reset role;
select set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-000000000001', true);
select set_config('request.jwt.claims', '{"sub":"a0000000-0000-0000-0000-000000000001","role":"authenticated","email":"a@ecc.ac.jp"}', true);
set local role authenticated;
select pg_temp.assert_count((select count(*) from public.applications), 1, 'owner reads application');

rollback;
