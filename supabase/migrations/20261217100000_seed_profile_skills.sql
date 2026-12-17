insert into public.skills(name, slug)
values
  ('フロントエンド', 'フロントエンド'),
  ('バックエンド', 'バックエンド'),
  ('インフラ', 'インフラ')
on conflict do nothing;
