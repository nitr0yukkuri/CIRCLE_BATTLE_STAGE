-- Run against a disposable local Supabase database after migrations:
-- psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/idea_rls.sql
-- All fixtures and assertions run in a transaction and are rolled back.
begin;

create function pg_temp.assert_count(actual bigint, expected bigint, label text) returns void
language plpgsql as $$ begin
  if actual is distinct from expected then
    raise exception '%: expected %, got %', label, expected, actual;
  end if;
end $$;
create function pg_temp.assert_denied(statement text, label text) returns void
language plpgsql as $$ begin
  begin
    execute statement;
  exception when insufficient_privilege then
    return;
  end;
  raise exception '%: expected permission denied', label;
end $$;

insert into auth.users (id) values
  ('10000000-0000-0000-0000-000000000001'),
  ('10000000-0000-0000-0000-000000000002');
insert into public.ideas (id, author_id, title, description, visibility, status, deleted_at) values
  ('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 'public', 'public', 'public', 'recruiting', null),
  ('20000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000001', 'private', 'private', 'private', 'draft', null),
  ('20000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000002', 'other private', 'private', 'private', 'draft', null),
  ('20000000-0000-0000-0000-000000000004', '10000000-0000-0000-0000-000000000001', 'closed', 'closed', 'public', 'closed', null),
  ('20000000-0000-0000-0000-000000000005', '10000000-0000-0000-0000-000000000001', 'deleted', 'deleted', 'public', 'recruiting', now());
insert into public.tags (id, name, slug) values
  ('30000000-0000-0000-0000-000000000001', 'test', 'rls-test'),
  ('30000000-0000-0000-0000-000000000002', 'test 2', 'rls-test-2');
insert into public.idea_tags (idea_id, tag_id)
  select id, '30000000-0000-0000-0000-000000000001' from public.ideas
  where id::text like '20000000-0000-0000-0000-00000000000%';
insert into public.idea_versions (idea_id, editor_id, title, description) values
  ('20000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000001', 'own', 'own'),
  ('20000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000002', 'other', 'other');
insert into public.idea_images (idea_id, storage_path) values
  ('20000000-0000-0000-0000-000000000002', 'rls-test-own'),
  ('20000000-0000-0000-0000-000000000003', 'rls-test-other');
insert into public.proposals (id, idea_id, author_id, body) values
  ('40000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 'public'),
  ('40000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000001', 'private'),
  ('40000000-0000-0000-0000-000000000003', '20000000-0000-0000-0000-000000000004', '10000000-0000-0000-0000-000000000001', 'closed'),
  ('40000000-0000-0000-0000-000000000004', '20000000-0000-0000-0000-000000000005', '10000000-0000-0000-0000-000000000001', 'deleted');
insert into public.proposal_replies (proposal_id, author_id, body)
  select id, '10000000-0000-0000-0000-000000000001', 'fixture' from public.proposals
  where id::text like '40000000-0000-0000-0000-00000000000%';
insert into public.teams (id,idea_id,leader_id) values
  ('50000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001'),
  ('50000000-0000-0000-0000-000000000002','20000000-0000-0000-0000-000000000003','10000000-0000-0000-0000-000000000002');
insert into public.team_members (team_id,user_id,role) values
  ('50000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','leader'),
  ('50000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000002','leader');
insert into public.messages (id,team_id,sender_id,body) values
  ('60000000-0000-0000-0000-000000000001','50000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','own team'),
  ('60000000-0000-0000-0000-000000000002','50000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000002','other team');

set local role anon;
select pg_temp.assert_count((select count(*) from public.idea_tags where idea_id::text like '20000000-0000-0000-0000-00000000000%'), 2, 'anonymous public tags');
select pg_temp.assert_count((select count(*) from public.proposals where id::text like '40000000-0000-0000-0000-00000000000%'), 2, 'anonymous public proposals');
select pg_temp.assert_count((select count(*) from public.proposal_replies where proposal_id::text like '40000000-0000-0000-0000-00000000000%'), 2, 'anonymous public replies');
select pg_temp.assert_denied('select author_id from public.ideas', 'anonymous author IDs');
select pg_temp.assert_denied('select deleted_at from public.ideas', 'anonymous deleted timestamps');
select pg_temp.assert_denied('select * from public.messages', 'anonymous team chat');

reset role;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000001', true);
select set_config('request.jwt.claims', '{"sub":"10000000-0000-0000-0000-000000000001","role":"authenticated","email":"tester@ecc.ac.jp"}', true);
set local role authenticated;
select pg_temp.assert_count((select count(*) from public.idea_versions where idea_id::text like '20000000-0000-0000-0000-00000000000%'), 1, 'own versions only');
select pg_temp.assert_count((select count(*) from public.idea_images where idea_id::text like '20000000-0000-0000-0000-00000000000%'), 1, 'own images only');
select pg_temp.assert_count((select count(*) from public.teams where id='50000000-0000-0000-0000-000000000001'), 1, 'own team read');
select pg_temp.assert_count((select count(*) from public.teams where id='50000000-0000-0000-0000-000000000002'), 0, 'other team hidden');
select pg_temp.assert_count((select count(*) from public.messages where team_id='50000000-0000-0000-0000-000000000001'), 1, 'own team messages');
select pg_temp.assert_count((select count(*) from public.messages where team_id='50000000-0000-0000-0000-000000000002'), 0, 'other team messages hidden');
select pg_temp.assert_denied($sql$insert into public.messages(team_id,sender_id,body) values ('50000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000001','blocked')$sql$, 'other team message insert');
select pg_temp.assert_count((select count(*) from public.idea_tags where idea_id = '20000000-0000-0000-0000-000000000002'), 1, 'own private tags');
select pg_temp.assert_count((select count(*) from public.idea_tags where idea_id = '20000000-0000-0000-0000-000000000003'), 0, 'other private tags');
insert into public.idea_tags (idea_id, tag_id) values ('20000000-0000-0000-0000-000000000002', '30000000-0000-0000-0000-000000000002');
select pg_temp.assert_denied($sql$insert into public.idea_tags (idea_id, tag_id) values ('20000000-0000-0000-0000-000000000003', '30000000-0000-0000-0000-000000000002')$sql$, 'other user tag');
insert into public.idea_images (idea_id, storage_path) values ('20000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000001/20000000-0000-0000-0000-000000000002/new.png');
select pg_temp.assert_denied($sql$insert into public.idea_images (idea_id, storage_path) values ('20000000-0000-0000-0000-000000000003', 'rls-test-other-new')$sql$, 'other user image');
insert into public.idea_versions (idea_id, title, description) values ('20000000-0000-0000-0000-000000000002', 'new', 'new');
select pg_temp.assert_denied($sql$insert into public.idea_versions (idea_id, title, description) values ('20000000-0000-0000-0000-000000000003', 'new', 'new')$sql$, 'other user version');
insert into public.proposals (idea_id, body) values ('20000000-0000-0000-0000-000000000001', 'new proposal');
select pg_temp.assert_denied($sql$insert into public.proposals (idea_id, body) values ('20000000-0000-0000-0000-000000000003', 'new proposal')$sql$, 'private proposal');
select pg_temp.assert_denied($sql$insert into public.proposals (idea_id, body) values ('20000000-0000-0000-0000-000000000004', 'new proposal')$sql$, 'closed proposal');
select pg_temp.assert_denied($sql$insert into public.proposals (idea_id, body) values ('20000000-0000-0000-0000-000000000005', 'new proposal')$sql$, 'deleted proposal');
insert into public.proposal_replies (proposal_id, body) values ('40000000-0000-0000-0000-000000000001', 'new reply');
select pg_temp.assert_denied($sql$insert into public.proposal_replies (proposal_id, body) values ('40000000-0000-0000-0000-000000000002', 'new reply')$sql$, 'private reply');
select pg_temp.assert_denied($sql$insert into public.proposal_replies (proposal_id, body) values ('40000000-0000-0000-0000-000000000003', 'new reply')$sql$, 'closed reply');
select pg_temp.assert_denied($sql$insert into public.proposal_replies (proposal_id, body) values ('40000000-0000-0000-0000-000000000004', 'new reply')$sql$, 'deleted reply');
select pg_temp.assert_denied('select author_id from public.ideas', 'authenticated author IDs');

rollback;
