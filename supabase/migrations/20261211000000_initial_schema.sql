-- Initial schema for AUTH, IDEA and SOC. Private user information is separated from public aliases.

create extension if not exists pg_trgm with schema extensions;
create extension if not exists vector with schema extensions;

create table public.profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  public_id uuid not null unique default gen_random_uuid(),
  anonymous_name text not null unique,
  avatar_path text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.private_profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  username text,
  full_name text,
  department text,
  avatar_path text,
  share_full_name_with_team boolean not null default false,
  share_department_with_team boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint private_profiles_username_length check (username is null or char_length(username) between 1 and 32)
);

create function public.create_user_profiles()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  generated_alias text;
begin
  generated_alias := '匿名ユーザー-' || left(replace(gen_random_uuid()::text, '-', ''), 6);
  insert into public.profiles (user_id, anonymous_name) values (new.id, generated_alias);
  insert into public.private_profiles (user_id) values (new.id);
  return new;
end;
$$;

create trigger on_auth_user_created_create_profiles
  after insert on auth.users
  for each row execute function public.create_user_profiles();

create table public.ideas (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null default auth.uid() references auth.users (id) on delete restrict,
  title text not null,
  description text not null,
  background text,
  status text not null default 'draft' check (status in ('draft', 'recruiting', 'closed', 'archived')),
  visibility text not null default 'private' check (visibility in ('private', 'public', 'team_only')),
  max_members smallint not null default 4 check (max_members between 2 and 30),
  deleted_at timestamptz,
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint ideas_title_length check (char_length(btrim(title)) between 1 and 80),
  constraint ideas_description_length check (char_length(btrim(description)) between 1 and 5000)
);

create index ideas_public_feed_idx on public.ideas (published_at desc, id desc)
  where visibility = 'public' and status in ('recruiting', 'closed') and deleted_at is null;
create index ideas_author_idx on public.ideas (author_id, updated_at desc);
create index ideas_title_trgm_idx on public.ideas using gin (title extensions.gin_trgm_ops);
create index ideas_description_trgm_idx on public.ideas using gin (description extensions.gin_trgm_ops);

create table public.idea_versions (
  id uuid primary key default gen_random_uuid(),
  idea_id uuid not null references public.ideas (id) on delete cascade,
  editor_id uuid not null default auth.uid() references auth.users (id) on delete restrict,
  title text not null,
  description text not null,
  background text,
  created_at timestamptz not null default now()
);

create index idea_versions_idea_created_idx on public.idea_versions (idea_id, created_at desc);

create table public.tags (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text not null unique check (slug = lower(slug)),
  created_at timestamptz not null default now(),
  constraint tags_name_length check (char_length(btrim(name)) between 1 and 40)
);

create table public.idea_tags (
  idea_id uuid not null references public.ideas (id) on delete cascade,
  tag_id uuid not null references public.tags (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (idea_id, tag_id)
);

create table public.idea_images (
  id uuid primary key default gen_random_uuid(),
  idea_id uuid not null references public.ideas (id) on delete cascade,
  storage_path text not null unique,
  position smallint not null default 0 check (position >= 0),
  alt_text text,
  created_at timestamptz not null default now()
);

create table public.likes (
  idea_id uuid not null references public.ideas (id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (idea_id, user_id)
);

create table public.bookmarks (
  idea_id uuid not null references public.ideas (id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (idea_id, user_id)
);

create table public.proposals (
  id uuid primary key default gen_random_uuid(),
  idea_id uuid not null references public.ideas (id) on delete cascade,
  author_id uuid not null default auth.uid() references auth.users (id) on delete restrict,
  body text not null,
  adopted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint proposals_body_length check (char_length(btrim(body)) between 1 and 2000)
);

create index proposals_idea_created_idx on public.proposals (idea_id, created_at desc);

create table public.proposal_likes (
  proposal_id uuid not null references public.proposals (id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (proposal_id, user_id)
);

create table public.proposal_replies (
  id uuid primary key default gen_random_uuid(),
  proposal_id uuid not null references public.proposals (id) on delete cascade,
  author_id uuid not null default auth.uid() references auth.users (id) on delete restrict,
  body text not null,
  created_at timestamptz not null default now(),
  constraint proposal_replies_body_length check (char_length(btrim(body)) between 1 and 2000)
);

create index proposal_replies_parent_created_idx on public.proposal_replies (proposal_id, created_at asc);

create function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger profiles_set_updated_at before update on public.profiles
  for each row execute function public.set_updated_at();
create trigger private_profiles_set_updated_at before update on public.private_profiles
  for each row execute function public.set_updated_at();
create trigger ideas_set_updated_at before update on public.ideas
  for each row execute function public.set_updated_at();
create trigger proposals_set_updated_at before update on public.proposals
  for each row execute function public.set_updated_at();

alter table public.profiles enable row level security;
alter table public.private_profiles enable row level security;
alter table public.ideas enable row level security;
alter table public.idea_versions enable row level security;
alter table public.tags enable row level security;
alter table public.idea_tags enable row level security;
alter table public.idea_images enable row level security;
alter table public.likes enable row level security;
alter table public.bookmarks enable row level security;
alter table public.proposals enable row level security;
alter table public.proposal_likes enable row level security;
alter table public.proposal_replies enable row level security;

revoke all on public.profiles, public.private_profiles, public.ideas, public.idea_versions,
  public.tags, public.idea_tags, public.idea_images, public.likes, public.bookmarks,
  public.proposals, public.proposal_likes, public.proposal_replies from anon, authenticated;

grant select (id, idea_id, title, description, background, created_at) on public.idea_versions to authenticated;
grant insert (idea_id, title, description, background) on public.idea_versions to authenticated;
create policy idea_versions_read_own on public.idea_versions for select to authenticated
  using (exists (select 1 from public.ideas i where i.id = idea_id and i.author_id = (select auth.uid())));
create policy idea_versions_insert_own on public.idea_versions for insert to authenticated
  with check (editor_id = (select auth.uid()) and exists (select 1 from public.ideas i where i.id = idea_id and i.author_id = (select auth.uid())));

-- Expose anonymous display fields only; auth user IDs and real names stay private.
grant select (public_id, anonymous_name, avatar_path) on public.profiles to anon, authenticated;
grant update (avatar_path) on public.profiles to authenticated;
create policy profiles_public_read on public.profiles for select to anon, authenticated using (true);
create policy profiles_update_self on public.profiles for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

grant select (username, full_name, department, avatar_path, share_full_name_with_team, share_department_with_team)
  on public.private_profiles to authenticated;
grant update (username, full_name, department, avatar_path, share_full_name_with_team, share_department_with_team)
  on public.private_profiles to authenticated;
create policy private_profiles_read_self on public.private_profiles for select to authenticated
  using (user_id = (select auth.uid()));
create policy private_profiles_update_self on public.private_profiles for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

grant select (id, title, description, background, status, visibility, max_members, published_at, created_at, updated_at)
  on public.ideas to anon, authenticated;
grant insert (title, description, background, status, visibility, max_members, published_at)
  on public.ideas to authenticated;
grant update (title, description, background, status, visibility, max_members, published_at, deleted_at)
  on public.ideas to authenticated;
grant delete on public.ideas to authenticated;
create policy ideas_read_public on public.ideas for select to anon, authenticated
  using (visibility = 'public' and status in ('recruiting', 'closed') and deleted_at is null);
create policy ideas_read_own on public.ideas for select to authenticated
  using (author_id = (select auth.uid()));
create policy ideas_insert_own on public.ideas for insert to authenticated
  with check (author_id = (select auth.uid()));
create policy ideas_update_own on public.ideas for update to authenticated
  using (author_id = (select auth.uid())) with check (author_id = (select auth.uid()));
create policy ideas_delete_own on public.ideas for delete to authenticated
  using (author_id = (select auth.uid()));

grant select (id, name, slug) on public.tags to anon, authenticated;
create policy tags_public_read on public.tags for select to anon, authenticated using (true);

grant select (idea_id, tag_id, created_at) on public.idea_tags to anon, authenticated;
grant insert (idea_id, tag_id) on public.idea_tags to authenticated;
grant delete on public.idea_tags to authenticated;
create policy idea_tags_read_public on public.idea_tags for select to anon, authenticated
  using (exists (select 1 from public.ideas i where i.id = idea_id and i.visibility = 'public' and i.status in ('recruiting', 'closed') and i.deleted_at is null));
create policy idea_tags_manage_own on public.idea_tags for all to authenticated
  using (exists (select 1 from public.ideas i where i.id = idea_id and i.author_id = (select auth.uid())))
  with check (exists (select 1 from public.ideas i where i.id = idea_id and i.author_id = (select auth.uid())));

grant select (id, idea_id, storage_path, position, alt_text, created_at) on public.idea_images to authenticated;
grant insert (idea_id, storage_path, position, alt_text) on public.idea_images to authenticated;
grant update (storage_path, position, alt_text) on public.idea_images to authenticated;
grant delete on public.idea_images to authenticated;
create policy idea_images_manage_own on public.idea_images for all to authenticated
  using (exists (select 1 from public.ideas i where i.id = idea_id and i.author_id = (select auth.uid())))
  with check (exists (select 1 from public.ideas i where i.id = idea_id and i.author_id = (select auth.uid())));

grant select (idea_id, user_id, created_at), insert (idea_id, user_id), delete on public.likes to authenticated;
create policy likes_read_self on public.likes for select to authenticated using (user_id = (select auth.uid()));
create policy likes_insert_self on public.likes for insert to authenticated with check (user_id = (select auth.uid()));
create policy likes_delete_self on public.likes for delete to authenticated using (user_id = (select auth.uid()));

grant select (idea_id, user_id, created_at), insert (idea_id, user_id), delete on public.bookmarks to authenticated;
create policy bookmarks_read_self on public.bookmarks for select to authenticated using (user_id = (select auth.uid()));
create policy bookmarks_insert_self on public.bookmarks for insert to authenticated with check (user_id = (select auth.uid()));
create policy bookmarks_delete_self on public.bookmarks for delete to authenticated using (user_id = (select auth.uid()));

grant select (id, idea_id, body, adopted_at, created_at, updated_at) on public.proposals to anon, authenticated;
grant insert (idea_id, body) on public.proposals to authenticated;
grant update (body) on public.proposals to authenticated;
grant delete on public.proposals to authenticated;
create policy proposals_read_public on public.proposals for select to anon, authenticated
  using (exists (select 1 from public.ideas i where i.id = idea_id and i.visibility = 'public' and i.status in ('recruiting', 'closed') and i.deleted_at is null));
create policy proposals_insert_self on public.proposals for insert to authenticated
  with check (author_id = (select auth.uid()) and exists (select 1 from public.ideas i where i.id = idea_id and i.visibility = 'public' and i.status = 'recruiting' and i.deleted_at is null));
create policy proposals_update_self on public.proposals for update to authenticated
  using (author_id = (select auth.uid())) with check (author_id = (select auth.uid()));
create policy proposals_delete_self on public.proposals for delete to authenticated
  using (author_id = (select auth.uid()));

grant select (proposal_id, user_id, created_at), insert (proposal_id, user_id), delete on public.proposal_likes to authenticated;
create policy proposal_likes_read_self on public.proposal_likes for select to authenticated using (user_id = (select auth.uid()));
create policy proposal_likes_insert_self on public.proposal_likes for insert to authenticated with check (user_id = (select auth.uid()));
create policy proposal_likes_delete_self on public.proposal_likes for delete to authenticated using (user_id = (select auth.uid()));

grant select (id, proposal_id, body, created_at) on public.proposal_replies to anon, authenticated;
grant insert (proposal_id, body) on public.proposal_replies to authenticated;
grant delete on public.proposal_replies to authenticated;
create policy proposal_replies_read_public on public.proposal_replies for select to anon, authenticated
  using (exists (
    select 1 from public.proposals p join public.ideas i on i.id = p.idea_id
    where p.id = proposal_id and i.visibility = 'public' and i.status in ('recruiting', 'closed') and i.deleted_at is null
  ));
create policy proposal_replies_insert_self on public.proposal_replies for insert to authenticated
  with check (author_id = (select auth.uid()) and exists (
    select 1 from public.proposals p join public.ideas i on i.id = p.idea_id
    where p.id = proposal_id and i.visibility = 'public' and i.status = 'recruiting' and i.deleted_at is null
  ));

-- The idea-images bucket is private. The API issues signed URLs after checking access.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('idea-images', 'idea-images', false, 10485760, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

create policy idea_images_upload_own_folder on storage.objects for insert to authenticated
  with check (bucket_id = 'idea-images' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy idea_images_read_own_folder on storage.objects for select to authenticated
  using (bucket_id = 'idea-images' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy idea_images_update_own_folder on storage.objects for update to authenticated
  using (bucket_id = 'idea-images' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'idea-images' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy idea_images_delete_own_folder on storage.objects for delete to authenticated
  using (bucket_id = 'idea-images' and (storage.foldername(name))[1] = (select auth.uid())::text);
