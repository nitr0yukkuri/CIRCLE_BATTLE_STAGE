-- Permit signing only for images of ideas the caller can read. Listing and
-- downloading objects still use the existing, narrower Storage policies.
create function spark_rls.can_sign_idea_image(target_path text)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.idea_images image join public.ideas idea on idea.id=image.idea_id
    where image.storage_path=target_path and idea.deleted_at is null
      and image.storage_path like idea.author_id::text || '/' || idea.id::text || '/%'
      and (spark_rls.can_access_idea(idea.id) or spark_rls.is_idea_team_member(idea.id))
  )
$$;

create policy idea_images_sign_access on storage.objects for select to anon, authenticated
  using (bucket_id='idea-images' and storage.allow_only_operation('storage.object.sign')
    and spark_rls.can_sign_idea_image(name));

-- Direct Data API writes must not attach another user's Storage object.
create policy idea_images_own_path_insert on public.idea_images as restrictive for insert to authenticated
  with check (storage_path like (select auth.uid())::text || '/' || idea_id::text || '/%');
create policy idea_images_own_path_update on public.idea_images as restrictive for update to authenticated
  using (true)
  with check (storage_path like (select auth.uid())::text || '/' || idea_id::text || '/%');

-- Only attach files that were uploaded to the current author's idea folder.
create function spark_rls.is_uploaded_idea_image(target_idea uuid, target_path text)
returns boolean language sql stable security definer set search_path = ''
as $$
  select (select auth.uid()) is not null
    and target_path like (select auth.uid())::text || '/' || target_idea::text || '/%'
    and exists (select 1 from public.ideas i where i.id=target_idea
      and i.author_id=(select auth.uid()) and i.deleted_at is null)
    and exists (select 1 from storage.objects o where o.bucket_id='idea-images' and o.name=target_path)
$$;

revoke all on function spark_rls.can_sign_idea_image(text), spark_rls.is_uploaded_idea_image(uuid,text) from public;
grant execute on function spark_rls.can_sign_idea_image(text) to anon, authenticated;
grant execute on function spark_rls.is_uploaded_idea_image(uuid,text) to spark_api_authenticated;
