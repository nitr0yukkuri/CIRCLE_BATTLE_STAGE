alter table public.notifications
  drop constraint notifications_kind_check,
  add constraint notifications_kind_check
    check (kind in ('application', 'approval', 'invitation', 'chat_message', 'reply'));

alter table public.notification_settings
  drop constraint notification_settings_kind_check,
  add constraint notification_settings_kind_check
    check (kind in ('application', 'approval', 'invitation', 'chat_message', 'reply'));

alter table public.notification_outbox
  drop constraint notification_outbox_kind_check,
  add constraint notification_outbox_kind_check
    check (kind in ('application', 'approval', 'invitation', 'chat_message', 'reply'));

create or replace function public.create_default_notification_settings()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.notification_settings(user_id, kind)
  values
    (new.id, 'application'),
    (new.id, 'approval'),
    (new.id, 'invitation'),
    (new.id, 'chat_message'),
    (new.id, 'reply')
  on conflict (user_id, kind) do nothing;
  return new;
end;
$$;

insert into public.notification_settings(user_id, kind)
select id, 'reply' from auth.users
on conflict (user_id, kind) do nothing;
