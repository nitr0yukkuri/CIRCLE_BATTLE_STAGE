create index applications_user_created_idx
on public.applications (user_id, created_at desc, id desc);
