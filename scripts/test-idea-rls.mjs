import { PGlite } from '@electric-sql/pglite';
import { readFile } from 'node:fs/promises';

// Lightweight PostgreSQL regression test; actual Supabase integration still needs
// a local Supabase instance. Only the unrelated trigram/vector extensions and
// their indexes are omitted here.
const db = new PGlite();
try {
  await db.exec(`
    create role anon nologin;
    create role authenticated nologin;
    create schema auth;
    grant usage on schema auth to anon, authenticated;
    create table auth.users (id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
    $$;
    create schema storage;
    create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
    create table storage.objects (id uuid, bucket_id text, name text);
    alter table storage.objects enable row level security;
    create function storage.foldername(text) returns text[] language sql immutable as $$ select string_to_array($1, '/') $$;
  `);
  const read = path => readFile(new URL(`../${path}`, import.meta.url), 'utf8');
  const initial = (await read('supabase/migrations/20261211000000_initial_schema.sql'))
    .replace(/^create extension if not exists (?:pg_trgm|vector).*;\s*$/gm, '')
    .replace(/^create index ideas_(?:title|description)_trgm_idx.*;\s*$/gm, '');
  await db.exec(initial);
  await db.exec(await read('supabase/migrations/20261211010000_fix_idea_rls_permissions.sql'));
  await db.exec(await read('supabase/migrations/20261214000000_backend_features.sql'));
  await db.exec(await read('supabase/migrations/20261214120000_retry_anonymous_name_collision.sql'));
  await db.exec(await read('supabase/migrations/20261214130000_harden_backend_rls.sql'));
  await db.exec(await read('supabase/tests/idea_rls.sql'));
  await db.exec(await read('supabase/tests/backend_rls.sql'));
  await db.exec(await read('supabase/tests/profile_alias.sql'));
  console.log('Backend migration and RLS regression checks passed.');
} finally {
  await db.close();
}
