begin;
create function pg_temp.assert_count(actual bigint, expected bigint, label text) returns void
language plpgsql as $$ begin
  if actual is distinct from expected then raise exception '%: expected %, got %', label, expected, actual; end if;
end $$;

insert into auth.users(id) values
  ('b3000000-0000-0000-0000-000000000001'), ('b3000000-0000-0000-0000-000000000002');
insert into public.ideas(id,author_id,title,description,visibility,status) values
  ('b4000000-0000-0000-0000-000000000001','b3000000-0000-0000-0000-000000000001','Public','Public','public','recruiting'),
  ('b4000000-0000-0000-0000-000000000002','b3000000-0000-0000-0000-000000000001','Draft','Draft','private','draft'),
  ('b4000000-0000-0000-0000-000000000003','b3000000-0000-0000-0000-000000000002','Other','Other','public','recruiting');
insert into public.idea_images(idea_id,storage_path,position) values
  ('b4000000-0000-0000-0000-000000000001','b3000000-0000-0000-0000-000000000001/b4000000-0000-0000-0000-000000000001/public.png',0),
  ('b4000000-0000-0000-0000-000000000002','b3000000-0000-0000-0000-000000000001/b4000000-0000-0000-0000-000000000002/draft.png',0);
insert into storage.objects(id,bucket_id,name)
select gen_random_uuid(),'idea-images',storage_path from public.idea_images
where idea_id in ('b4000000-0000-0000-0000-000000000001','b4000000-0000-0000-0000-000000000002');
-- A legacy malformed reference must never grant access to a different user's file.
insert into public.idea_images(idea_id,storage_path,position) values
  ('b4000000-0000-0000-0000-000000000003','b3000000-0000-0000-0000-000000000001/b4000000-0000-0000-0000-000000000002/legacy.png',0);
insert into storage.objects(id,bucket_id,name) values
  (gen_random_uuid(),'idea-images','b3000000-0000-0000-0000-000000000001/b4000000-0000-0000-0000-000000000002/legacy.png');

select set_config('storage.operation','storage.object.sign',true);
set local role anon;
select pg_temp.assert_count((select count(*) from storage.objects where bucket_id='idea-images'),1,'guest can sign only public images');
reset role;
select set_config('storage.operation','storage.object.list',true);
set local role anon;
select pg_temp.assert_count((select count(*) from storage.objects where bucket_id='idea-images'),0,'guest cannot list images');
reset role;

select set_config('request.jwt.claim.sub','b3000000-0000-0000-0000-000000000002',true);
select set_config('request.jwt.claims','{"sub":"b3000000-0000-0000-0000-000000000002","role":"authenticated","email":"b@ecc.ac.jp"}',true);
select set_config('storage.operation','storage.object.sign',true);
set local role authenticated;
select pg_temp.assert_count((select count(*) from storage.objects where bucket_id='idea-images'),1,'other student cannot sign draft images');
do $$ begin
  begin
    insert into public.idea_images(idea_id,storage_path,position) values
      ('b4000000-0000-0000-0000-000000000003','b3000000-0000-0000-0000-000000000001/b4000000-0000-0000-0000-000000000002/other.png',1);
    raise exception 'another user image was attached';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
set local role spark_api_authenticated;
select pg_temp.assert_count((select case when spark_rls.is_uploaded_idea_image(
  'b4000000-0000-0000-0000-000000000001',
  'b3000000-0000-0000-0000-000000000001/b4000000-0000-0000-0000-000000000001/public.png') then 1 else 0 end),0,'other student cannot attach image');
reset role;
select set_config('request.jwt.claim.sub','b3000000-0000-0000-0000-000000000001',true);
select set_config('request.jwt.claims','{"sub":"b3000000-0000-0000-0000-000000000001","role":"authenticated","email":"a@ecc.ac.jp"}',true);
set local role spark_api_authenticated;
select pg_temp.assert_count((select case when spark_rls.is_uploaded_idea_image(
  'b4000000-0000-0000-0000-000000000001',
  'b3000000-0000-0000-0000-000000000001/b4000000-0000-0000-0000-000000000001/public.png') then 1 else 0 end),1,'author can attach uploaded image');
select pg_temp.assert_count((select case when spark_rls.is_uploaded_idea_image(
  'b4000000-0000-0000-0000-000000000001',
  'b3000000-0000-0000-0000-000000000001/b4000000-0000-0000-0000-000000000001/missing.png') then 1 else 0 end),0,'missing file cannot be attached');
reset role;
rollback;
