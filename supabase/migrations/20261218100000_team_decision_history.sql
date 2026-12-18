-- Retain the source and a removal marker so a dismissed decision is never
-- recreated when a message is edited or a request is retried.
alter table public.decisions
  add column source_message_id uuid references public.messages(id) on delete set null,
  add column removed_at timestamptz,
  add column removed_by uuid references auth.users(id) on delete set null;

create unique index decisions_source_message_idx on public.decisions(source_message_id)
  where source_message_id is not null;
create index decisions_team_visible_idx on public.decisions(team_id, created_at desc)
  where removed_at is null;

-- Writes are performed through the authenticated API. Existing team RLS
-- still controls access, and browser clients cannot forge source links.
revoke insert, update, delete on public.decisions from authenticated, spark_api_authenticated;
grant insert (team_id, author_id, title, body, status, source_message_id)
  on public.decisions to spark_api_authenticated;
grant update (title, body, status, updated_at, removed_at, removed_by)
  on public.decisions to spark_api_authenticated;
