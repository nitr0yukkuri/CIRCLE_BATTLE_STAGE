-- Backend feature schema for Spark. Image metadata remains optional.

create table public.teams (
  id uuid primary key default gen_random_uuid(),
  idea_id uuid not null unique references public.ideas(id) on delete restrict,
  leader_id uuid not null references auth.users(id) on delete restrict,
  status text not null default 'active' check (status in ('active', 'dissolved')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.team_members (
  team_id uuid not null references public.teams(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete restrict,
  role text not null default 'member' check (role in ('leader', 'member')),
  joined_at timestamptz not null default now(),
  left_at timestamptz,
  primary key (team_id, user_id)
);
create unique index team_members_active_user_idx on public.team_members(team_id, user_id) where left_at is null;

create table public.applications (
  id uuid primary key default gen_random_uuid(),
  idea_id uuid not null references public.ideas(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  message text not null default '' check (char_length(message) <= 1000),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'withdrawn')),
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  unique (idea_id, user_id)
);
create index applications_idea_status_idx on public.applications(idea_id, status, created_at);

create table public.invitations (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams(id) on delete cascade,
  invitee_id uuid not null references auth.users(id) on delete cascade,
  inviter_id uuid not null references auth.users(id) on delete restrict,
  message text not null default '' check (char_length(message) <= 1000),
  status text not null default 'pending' check (status in ('pending', 'accepted', 'declined', 'cancelled')),
  created_at timestamptz not null default now(),
  decided_at timestamptz
);
create unique index invitations_one_pending_idx on public.invitations(team_id, invitee_id) where status = 'pending';

create table public.recruitments (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams(id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 100),
  description text not null default '' check (char_length(description) <= 2000),
  open_positions smallint not null default 1 check (open_positions between 1 and 30),
  status text not null default 'open' check (status in ('open', 'closed')),
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.messages (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams(id) on delete cascade,
  sender_id uuid not null references auth.users(id) on delete restrict,
  client_message_id uuid,
  body text not null check (char_length(btrim(body)) between 1 and 5000),
  created_at timestamptz not null default now(),
  edited_at timestamptz,
  deleted_at timestamptz
);
create unique index messages_idempotency_idx on public.messages(team_id, sender_id, client_message_id) where client_message_id is not null;
create index messages_team_created_idx on public.messages(team_id, created_at desc, id desc);

create table public.decisions (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams(id) on delete cascade,
  author_id uuid not null references auth.users(id) on delete restrict,
  title text not null check (char_length(btrim(title)) between 1 and 160),
  body text not null check (char_length(btrim(body)) between 1 and 5000),
  status text not null default 'undecided' check (status in ('undecided', 'decided')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.skills (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check (char_length(btrim(name)) between 1 and 80),
  slug text not null unique check (slug = lower(slug)),
  created_at timestamptz not null default now()
);
create table public.user_skills (
  user_id uuid not null references auth.users(id) on delete cascade,
  skill_id uuid not null references public.skills(id) on delete cascade,
  level smallint not null default 1 check (level between 1 and 5),
  created_at timestamptz not null default now(),
  primary key (user_id, skill_id)
);
create table public.requirements (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams(id) on delete cascade,
  skill_id uuid references public.skills(id) on delete set null,
  title text not null check (char_length(btrim(title)) between 1 and 120),
  description text not null default '' check (char_length(description) <= 2000),
  required boolean not null default true,
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now()
);
create table public.technology_selections (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams(id) on delete cascade,
  category text not null check (char_length(btrim(category)) between 1 and 80),
  technology text not null check (char_length(btrim(technology)) between 1 and 120),
  notes text not null default '' check (char_length(notes) <= 2000),
  status text not null default 'candidate' check (status in ('candidate', 'selected', 'rejected')),
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  actor_id uuid references auth.users(id) on delete set null,
  kind text not null check (kind in ('application', 'approval', 'invitation', 'chat_message')),
  title text not null check (char_length(title) between 1 and 160),
  body text not null default '' check (char_length(body) <= 500),
  reference_type text,
  reference_id uuid,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index notifications_user_created_idx on public.notifications(user_id, created_at desc, id desc);
create table public.notification_settings (
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('application', 'approval', 'invitation', 'chat_message')),
  in_app_enabled boolean not null default true,
  push_enabled boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (user_id, kind)
);
create function public.create_default_notification_settings()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.notification_settings(user_id, kind)
  values
    (new.id, 'application'),
    (new.id, 'approval'),
    (new.id, 'invitation'),
    (new.id, 'chat_message')
  on conflict (user_id, kind) do nothing;
  return new;
end;
$$;
create trigger on_auth_user_created_notification_settings after insert on auth.users
for each row execute function public.create_default_notification_settings();
insert into public.notification_settings(user_id, kind)
select u.id, k.kind
from auth.users u
cross join (values ('application'), ('approval'), ('invitation'), ('chat_message')) as k(kind)
on conflict (user_id, kind) do nothing;
create table public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth_secret text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table public.notification_outbox (
  id uuid primary key default gen_random_uuid(),
  event_key text not null unique,
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('application', 'approval', 'invitation', 'chat_message')),
  payload jsonb not null,
  attempts smallint not null default 0 check (attempts between 0 and 20),
  next_attempt_at timestamptz not null default now(),
  locked_until timestamptz,
  processed_at timestamptz,
  last_error text,
  created_at timestamptz not null default now()
);
create index notification_outbox_pending_idx on public.notification_outbox(next_attempt_at, created_at) where processed_at is null;
alter table public.notifications add column outbox_id uuid references public.notification_outbox(id) on delete set null;
create unique index notifications_outbox_unique_idx on public.notifications(outbox_id) where outbox_id is not null;

create table public.user_idea_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  idea_id uuid not null references public.ideas(id) on delete cascade,
  event_type text not null check (event_type in ('view', 'search', 'like', 'bookmark', 'application')),
  created_at timestamptz not null default now()
);
create index user_idea_events_rank_idx on public.user_idea_events(user_id, event_type, created_at desc);

create table public.ai_usage_daily (
  user_id uuid not null references auth.users(id) on delete cascade,
  usage_date date not null default current_date,
  request_count smallint not null default 0 check (request_count >= 0),
  primary key (user_id, usage_date)
);
create table public.ai_provider_circuit (
  provider text primary key check (provider in ('gemini', 'openai', 'groq')),
  failure_count smallint not null default 0,
  open_until timestamptz,
  updated_at timestamptz not null default now()
);
create table public.team_ai_consents (
  team_id uuid not null references public.teams(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  consented_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key (team_id, user_id)
);

create table public.specifications (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams(id) on delete cascade,
  version integer not null check (version > 0),
  status text not null default 'draft' check (status in ('draft', 'approved')),
  title text not null check (char_length(btrim(title)) between 1 and 160),
  content jsonb not null default '{}'::jsonb,
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  approved_at timestamptz,
  unique (team_id, version)
);
create index specifications_team_version_idx on public.specifications(team_id, version desc);
create table public.specification_approvals (
  specification_id uuid not null references public.specifications(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  approved_at timestamptz not null default now(),
  primary key (specification_id, user_id)
);
create table public.spec_exports (
  id uuid primary key default gen_random_uuid(),
  specification_id uuid not null references public.specifications(id) on delete cascade,
  document_type text not null check (document_type in ('common', 'frontend', 'backend')),
  storage_path text not null unique,
  created_at timestamptz not null default now(),
  unique (specification_id, document_type)
);

create table public.reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references auth.users(id) on delete cascade,
  target_type text not null check (target_type in ('idea', 'user', 'proposal', 'message')),
  target_id uuid not null,
  reason text not null check (char_length(btrim(reason)) between 1 and 1000),
  status text not null default 'submitted' check (status in ('submitted', 'reviewing', 'resolved', 'dismissed')),
  created_at timestamptz not null default now(),
  unique (reporter_id, target_type, target_id)
);
create table public.blocks (
  blocker_id uuid not null references auth.users(id) on delete cascade,
  blocked_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);
create table public.inquiries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  subject text not null check (char_length(btrim(subject)) between 1 and 160),
  body text not null check (char_length(btrim(body)) between 1 and 5000),
  status text not null default 'open' check (status in ('open', 'closed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table public.inquiry_replies (
  id uuid primary key default gen_random_uuid(),
  inquiry_id uuid not null references public.inquiries(id) on delete cascade,
  author_id uuid not null references auth.users(id) on delete restrict,
  body text not null check (char_length(btrim(body)) between 1 and 5000),
  created_at timestamptz not null default now()
);
create table public.moderation_logs (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid not null references auth.users(id) on delete restrict,
  target_type text not null,
  target_id uuid not null,
  action text not null,
  reason text,
  created_at timestamptz not null default now()
);
create table public.terms_acceptances (
  user_id uuid not null references auth.users(id) on delete cascade,
  terms_version text not null,
  accepted_at timestamptz not null default now(),
  primary key (user_id, terms_version)
);
create table public.user_roles (
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('admin')),
  granted_at timestamptz not null default now(),
  primary key (user_id, role)
);

-- pgvector is installed by the initial migration. Dynamic SQL keeps the SQL
-- regression fixture usable when its lightweight PostgreSQL engine omits it.
do $$
begin
  if exists (select 1 from pg_type where typname = 'vector') then
    execute 'create table public.idea_embeddings (idea_id uuid primary key references public.ideas(id) on delete cascade, embedding extensions.vector(768) not null, model text not null, updated_at timestamptz not null default now())';
    execute 'alter table public.idea_embeddings enable row level security';
    execute 'revoke all on public.idea_embeddings from anon, authenticated';
  end if;
end;
$$;

create or replace function spark_rls.is_team_member(target_team uuid)
returns boolean language sql stable security definer set search_path = ''
as $$ select exists (select 1 from public.team_members m join public.teams t on t.id=m.team_id where m.team_id=target_team and m.user_id=(select auth.uid()) and m.left_at is null and t.status='active') $$;
create or replace function spark_rls.is_team_leader(target_team uuid)
returns boolean language sql stable security definer set search_path = ''
as $$ select exists (select 1 from public.teams t where t.id=target_team and t.leader_id=(select auth.uid()) and t.status='active') $$;
create or replace function spark_rls.can_access_idea(target_idea uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.ideas i where i.id=target_idea and i.deleted_at is null and (
      (select auth.uid()) is null or not exists (
        select 1 from public.blocks b
        where (b.blocker_id=(select auth.uid()) and b.blocked_id=i.author_id)
           or (b.blocker_id=i.author_id and b.blocked_id=(select auth.uid()))
      )
    ) and (
      (i.visibility='public' and i.status in ('recruiting','closed'))
      or i.author_id=(select auth.uid())
      or exists (select 1 from public.teams t join public.team_members m on m.team_id=t.id
        where t.idea_id=i.id and t.status='active' and m.user_id=(select auth.uid()) and m.left_at is null)
    )
  )
$$;
create or replace function spark_rls.is_blocked_either_way(first_user uuid, second_user uuid)
returns boolean language sql stable security definer set search_path = ''
as $$ select exists (select 1 from public.blocks b where (b.blocker_id=first_user and b.blocked_id=second_user) or (b.blocker_id=second_user and b.blocked_id=first_user)) $$;
create or replace function spark_rls.is_admin()
returns boolean language sql stable security definer set search_path = ''
as $$ select exists (select 1 from public.user_roles r where r.user_id=(select auth.uid()) and r.role='admin') $$;
create or replace function spark_rls.is_allowed_ecc_account()
returns boolean language sql stable security definer set search_path = ''
as $$
  select lower(coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'email', '')) ~ '^[^@]+@ecc[.]ac[.]jp$'
$$;

revoke all on function spark_rls.is_team_member(uuid), spark_rls.is_team_leader(uuid), spark_rls.can_access_idea(uuid), spark_rls.is_blocked_either_way(uuid,uuid), spark_rls.is_admin() from public;
grant execute on function spark_rls.is_team_member(uuid), spark_rls.is_team_leader(uuid), spark_rls.can_access_idea(uuid), spark_rls.is_blocked_either_way(uuid,uuid) to authenticated;
grant execute on function spark_rls.is_admin() to authenticated;
revoke all on function spark_rls.is_allowed_ecc_account() from public;
grant execute on function spark_rls.is_allowed_ecc_account() to authenticated;

create or replace function public.prevent_approved_specification_changes()
returns trigger language plpgsql set search_path = ''
as $$
begin
  if old.status = 'approved' then
    raise exception 'Approved specifications are immutable' using errcode = '55000';
  end if;
  return new;
end;
$$;
create trigger specifications_approved_immutable before update on public.specifications
for each row execute function public.prevent_approved_specification_changes();

create trigger teams_set_updated_at before update on public.teams for each row execute function public.set_updated_at();
create trigger recruitments_set_updated_at before update on public.recruitments for each row execute function public.set_updated_at();
create trigger decisions_set_updated_at before update on public.decisions for each row execute function public.set_updated_at();
create trigger technology_selections_set_updated_at before update on public.technology_selections for each row execute function public.set_updated_at();
create trigger inquiries_set_updated_at before update on public.inquiries for each row execute function public.set_updated_at();

alter table public.teams enable row level security;
alter table public.team_members enable row level security;
alter table public.applications enable row level security;
alter table public.invitations enable row level security;
alter table public.recruitments enable row level security;
alter table public.messages enable row level security;
alter table public.decisions enable row level security;
alter table public.skills enable row level security;
alter table public.user_skills enable row level security;
alter table public.requirements enable row level security;
alter table public.technology_selections enable row level security;
alter table public.notifications enable row level security;
alter table public.notification_settings enable row level security;
alter table public.push_subscriptions enable row level security;
alter table public.notification_outbox enable row level security;
alter table public.user_idea_events enable row level security;
alter table public.ai_usage_daily enable row level security;
alter table public.ai_provider_circuit enable row level security;
alter table public.team_ai_consents enable row level security;
alter table public.specifications enable row level security;
alter table public.specification_approvals enable row level security;
alter table public.spec_exports enable row level security;
alter table public.reports enable row level security;
alter table public.blocks enable row level security;
alter table public.inquiries enable row level security;
alter table public.inquiry_replies enable row level security;
alter table public.moderation_logs enable row level security;
alter table public.terms_acceptances enable row level security;
alter table public.user_roles enable row level security;

-- API authentication checks the same domain. A restrictive RLS gate also
-- protects direct Supabase Data API access using the public anon key.
do $$
declare
  target_table record;
begin
  for target_table in
    select c.relname
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind in ('r', 'p') and c.relrowsecurity
  loop
    execute format(
      'create policy ecc_domain_gate on public.%I as restrictive for all to authenticated using (spark_rls.is_allowed_ecc_account()) with check (spark_rls.is_allowed_ecc_account())',
      target_table.relname
    );
  end loop;

  if exists (
    select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'storage' and c.relname = 'objects' and c.relrowsecurity
  ) then
    execute 'create policy ecc_domain_gate on storage.objects as restrictive for all to authenticated using (spark_rls.is_allowed_ecc_account()) with check (spark_rls.is_allowed_ecc_account())';
  end if;
end;
$$;

revoke all on public.teams, public.team_members, public.applications, public.invitations, public.recruitments,
  public.messages, public.decisions, public.skills, public.user_skills, public.requirements,
  public.technology_selections, public.notifications, public.notification_settings, public.push_subscriptions,
  public.notification_outbox, public.user_idea_events, public.ai_usage_daily, public.ai_provider_circuit,
  public.team_ai_consents, public.specifications, public.specification_approvals, public.spec_exports,
  public.reports, public.blocks, public.inquiries, public.inquiry_replies, public.moderation_logs,
  public.terms_acceptances, public.user_roles from anon, authenticated;

grant select, insert, update, delete on public.teams, public.team_members, public.applications, public.invitations,
  public.recruitments, public.messages, public.decisions, public.user_skills, public.requirements,
  public.technology_selections, public.notifications, public.notification_settings, public.push_subscriptions,
  public.user_idea_events, public.team_ai_consents, public.specifications, public.specification_approvals,
  public.spec_exports, public.reports, public.blocks, public.inquiries, public.inquiry_replies,
  public.terms_acceptances to authenticated;
grant select on public.skills to anon, authenticated;
grant select (public_id, anonymous_name, avatar_path) on public.profiles to authenticated;

create policy teams_member_read on public.teams for select to authenticated using (spark_rls.is_team_member(id));
create policy team_members_peer_read on public.team_members for select to authenticated using (spark_rls.is_team_member(team_id));
create policy applications_read_applicant_or_owner on public.applications for select to authenticated using (user_id=(select auth.uid()) or exists (select 1 from public.ideas i where i.id=idea_id and i.author_id=(select auth.uid())));
create policy applications_insert_self on public.applications for insert to authenticated with check (user_id=(select auth.uid()) and spark_rls.can_access_idea(idea_id));
create policy invitations_read_participants on public.invitations for select to authenticated using (invitee_id=(select auth.uid()) or inviter_id=(select auth.uid()) or spark_rls.is_team_member(team_id));
create policy invitations_insert_leader on public.invitations for insert to authenticated with check (inviter_id=(select auth.uid()) and spark_rls.is_team_leader(team_id));
create policy recruitments_read_team_or_open on public.recruitments for select to authenticated using (status='open' or spark_rls.is_team_member(team_id));
create policy recruitments_manage_team on public.recruitments for all to authenticated using (spark_rls.is_team_leader(team_id)) with check (spark_rls.is_team_leader(team_id));
create policy messages_team_read on public.messages for select to authenticated using (spark_rls.is_team_member(team_id));
create policy messages_member_insert on public.messages for insert to authenticated with check (sender_id=(select auth.uid()) and spark_rls.is_team_member(team_id));
create policy messages_sender_update on public.messages for update to authenticated using (sender_id=(select auth.uid()) and spark_rls.is_team_member(team_id)) with check (sender_id=(select auth.uid()) and spark_rls.is_team_member(team_id));
create policy decisions_team_all on public.decisions for all to authenticated using (spark_rls.is_team_member(team_id)) with check (spark_rls.is_team_member(team_id));
create policy skills_public_read on public.skills for select to anon, authenticated using (true);
create policy user_skills_self_read on public.user_skills for select to authenticated using (user_id=(select auth.uid()));
create policy user_skills_self_write on public.user_skills for all to authenticated using (user_id=(select auth.uid())) with check (user_id=(select auth.uid()));
create policy requirements_team_all on public.requirements for all to authenticated using (spark_rls.is_team_member(team_id)) with check (spark_rls.is_team_member(team_id));
create policy technology_team_all on public.technology_selections for all to authenticated using (spark_rls.is_team_member(team_id)) with check (spark_rls.is_team_member(team_id));
create policy notifications_self on public.notifications for all to authenticated using (user_id=(select auth.uid())) with check (user_id=(select auth.uid()));
create policy notification_settings_self on public.notification_settings for all to authenticated using (user_id=(select auth.uid())) with check (user_id=(select auth.uid()));
create policy push_subscriptions_self on public.push_subscriptions for all to authenticated using (user_id=(select auth.uid())) with check (user_id=(select auth.uid()));
create policy events_self on public.user_idea_events for all to authenticated using (user_id=(select auth.uid())) with check (user_id=(select auth.uid()));
create policy ai_usage_self_read on public.ai_usage_daily for select to authenticated using (user_id=(select auth.uid()));
create policy ai_consent_team_read on public.team_ai_consents for select to authenticated using (spark_rls.is_team_member(team_id));
create policy ai_consent_self_write on public.team_ai_consents for all to authenticated using (user_id=(select auth.uid()) and spark_rls.is_team_member(team_id)) with check (user_id=(select auth.uid()) and spark_rls.is_team_member(team_id));
create policy specifications_team_read on public.specifications for select to authenticated using (spark_rls.is_team_member(team_id));
create policy specifications_team_write on public.specifications for insert to authenticated with check (created_by=(select auth.uid()) and spark_rls.is_team_member(team_id));
create policy approvals_team_read on public.specification_approvals for select to authenticated using (exists (select 1 from public.specifications s where s.id=specification_id and spark_rls.is_team_member(s.team_id)));
create policy approvals_self_write on public.specification_approvals for insert to authenticated with check (user_id=(select auth.uid()) and exists (select 1 from public.specifications s where s.id=specification_id and s.status='draft' and spark_rls.is_team_member(s.team_id)));
create policy exports_team_read on public.spec_exports for select to authenticated using (exists (select 1 from public.specifications s where s.id=specification_id and spark_rls.is_team_member(s.team_id)));
create policy reports_self_submit_read on public.reports for select to authenticated using (reporter_id=(select auth.uid()) or spark_rls.is_admin());
create policy reports_self_submit on public.reports for insert to authenticated with check (reporter_id=(select auth.uid()));
create policy blocks_self_manage on public.blocks for all to authenticated using (blocker_id=(select auth.uid())) with check (blocker_id=(select auth.uid()));
create policy inquiries_self on public.inquiries for all to authenticated using (user_id=(select auth.uid())) with check (user_id=(select auth.uid()));
create policy inquiry_replies_owner_read on public.inquiry_replies for select to authenticated using (exists (select 1 from public.inquiries i where i.id=inquiry_id and (i.user_id=(select auth.uid()) or spark_rls.is_admin())));
create policy inquiry_replies_owner_write on public.inquiry_replies for insert to authenticated with check (author_id=(select auth.uid()) and exists (select 1 from public.inquiries i where i.id=inquiry_id and i.user_id=(select auth.uid())));
create policy terms_self on public.terms_acceptances for all to authenticated using (user_id=(select auth.uid())) with check (user_id=(select auth.uid()));
create policy user_roles_self_read on public.user_roles for select to authenticated using (user_id=(select auth.uid()) or spark_rls.is_admin());

-- Public ideas may reference private storage objects; signed links are issued by the API after access checks.
grant select (id, idea_id, storage_path, position, alt_text, created_at) on public.idea_images to anon;
create policy idea_images_read_public on public.idea_images for select to anon, authenticated using (spark_rls.can_access_idea(idea_id));

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('team-specifications', 'team-specifications', false, 10485760, array['application/pdf'])
on conflict (id) do nothing;
create policy team_specifications_member_read on storage.objects for select to authenticated
  using (bucket_id='team-specifications' and exists (
    select 1 from public.spec_exports e join public.specifications s on s.id=e.specification_id
    where e.storage_path=name and spark_rls.is_team_member(s.team_id)
  ));

-- Supabase Realtime is optional in non-Supabase PostgreSQL environments.
do $$
begin
  if exists (select 1 from pg_publication where pubname='supabase_realtime' and not puballtables)
     and not exists (select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='messages') then
    execute 'alter publication supabase_realtime add table public.messages';
  end if;
  if exists (select 1 from pg_publication where pubname='supabase_realtime' and not puballtables)
     and not exists (select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='notifications') then
    execute 'alter publication supabase_realtime add table public.notifications';
  end if;
end;
$$;
alter table public.messages replica identity full;
alter table public.notifications replica identity full;
