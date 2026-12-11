-- Keep author IDs and deletion timestamps private while evaluating related-row policies.
-- These boolean predicates are in a non-exposed schema and never return row contents.
create schema spark_rls;
revoke all on schema spark_rls from public;
grant usage on schema spark_rls to anon, authenticated;

create function spark_rls.owns_idea(target_id uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.ideas i where i.id = target_id and i.author_id = (select auth.uid()));
$$;

create function spark_rls.idea_is_public(target_id uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.ideas i where i.id = target_id and i.visibility = 'public' and i.status in ('recruiting', 'closed') and i.deleted_at is null);
$$;

create function spark_rls.idea_accepts_proposals(target_id uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.ideas i where i.id = target_id and i.visibility = 'public' and i.status = 'recruiting' and i.deleted_at is null);
$$;

create function spark_rls.proposal_is_public(target_id uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.proposals p join public.ideas i on i.id = p.idea_id
    where p.id = target_id and i.visibility = 'public' and i.status in ('recruiting', 'closed') and i.deleted_at is null);
$$;

create function spark_rls.proposal_accepts_replies(target_id uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.proposals p join public.ideas i on i.id = p.idea_id
    where p.id = target_id and i.visibility = 'public' and i.status = 'recruiting' and i.deleted_at is null);
$$;

revoke all on function spark_rls.owns_idea(uuid), spark_rls.idea_is_public(uuid),
  spark_rls.idea_accepts_proposals(uuid), spark_rls.proposal_is_public(uuid),
  spark_rls.proposal_accepts_replies(uuid) from public;
grant execute on function spark_rls.owns_idea(uuid) to authenticated;
grant execute on function spark_rls.idea_is_public(uuid), spark_rls.proposal_is_public(uuid) to anon, authenticated;
grant execute on function spark_rls.idea_accepts_proposals(uuid), spark_rls.proposal_accepts_replies(uuid) to authenticated;

drop policy idea_versions_read_own on public.idea_versions;
create policy idea_versions_read_own on public.idea_versions for select to authenticated
  using (spark_rls.owns_idea(idea_id));
drop policy idea_versions_insert_own on public.idea_versions;
create policy idea_versions_insert_own on public.idea_versions for insert to authenticated
  with check (editor_id = (select auth.uid()) and spark_rls.owns_idea(idea_id));

drop policy idea_tags_read_public on public.idea_tags;
create policy idea_tags_read_public on public.idea_tags for select to anon, authenticated
  using (spark_rls.idea_is_public(idea_id));
drop policy idea_tags_manage_own on public.idea_tags;
create policy idea_tags_manage_own on public.idea_tags for all to authenticated
  using (spark_rls.owns_idea(idea_id)) with check (spark_rls.owns_idea(idea_id));

drop policy idea_images_manage_own on public.idea_images;
create policy idea_images_manage_own on public.idea_images for all to authenticated
  using (spark_rls.owns_idea(idea_id)) with check (spark_rls.owns_idea(idea_id));

drop policy proposals_read_public on public.proposals;
create policy proposals_read_public on public.proposals for select to anon, authenticated
  using (spark_rls.idea_is_public(idea_id));
drop policy proposals_insert_self on public.proposals;
create policy proposals_insert_self on public.proposals for insert to authenticated
  with check (author_id = (select auth.uid()) and spark_rls.idea_accepts_proposals(idea_id));

drop policy proposal_replies_read_public on public.proposal_replies;
create policy proposal_replies_read_public on public.proposal_replies for select to anon, authenticated
  using (spark_rls.proposal_is_public(proposal_id));
drop policy proposal_replies_insert_self on public.proposal_replies;
create policy proposal_replies_insert_self on public.proposal_replies for insert to authenticated
  with check (author_id = (select auth.uid()) and spark_rls.proposal_accepts_replies(proposal_id));
