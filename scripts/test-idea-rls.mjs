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
    create function storage.allow_only_operation(text) returns boolean language sql stable as $$
      select current_setting('storage.operation', true) = $1
    $$;
    grant usage on schema storage to anon, authenticated;
    grant select on storage.objects to anon, authenticated;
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
  await db.exec(await read('supabase/migrations/20261214140000_api_rls_roles.sql'));
  await db.exec(await read('supabase/migrations/20261214150000_grant_api_roles_to_postgres.sql'));
  await db.exec(await read('supabase/migrations/20261214160000_grant_anon_rls_helpers.sql'));
  await db.exec(await read('supabase/migrations/20261214170000_add_reply_notifications.sql'));
  await db.exec(await read('supabase/migrations/20261214180000_restore_ecc_domain_gate.sql'));
  await db.exec(await read('supabase/migrations/20261215100000_fix_api_workflow_rls.sql'));
  await db.exec(await read('supabase/migrations/20261217100000_seed_profile_skills.sql'));
  await db.exec(await read('supabase/migrations/20261218100000_team_decision_history.sql'));
  await db.exec(await read('supabase/migrations/20261218110000_leader_idea_deletion.sql'));
  await db.exec(await read('supabase/migrations/20261218120000_final_summary_and_voluntary_leave.sql'));
  await db.exec(await read('supabase/migrations/20261218130000_author_decision_removal.sql'));
  await db.exec(await read('supabase/migrations/20261219100000_author_final_summary.sql'));
  await db.exec(await read('supabase/migrations/20261219110000_delete_team_instead_of_owner_leave.sql'));
  await db.exec(await read('supabase/migrations/20261219120000_idea_image_storage_access.sql'));
  const unprotected = await db.query(`
    select c.relname
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity
    order by c.relname
  `);
  if (unprotected.rows.length) {
    throw new Error(`RLS is disabled for public tables: ${unprotected.rows.map(row => row.relname).join(', ')}`);
  }
  const apiRoles = await db.query(`
    select rolname from pg_roles
    where rolname in ('spark_api_anon', 'spark_api_authenticated')
      and (rolcanlogin or rolbypassrls)
  `);
  if (apiRoles.rows.length) {
    throw new Error(`API roles must be NOLOGIN and NOBYPASSRLS: ${apiRoles.rows.map(row => row.rolname).join(', ')}`);
  }
  await db.exec(await read('supabase/tests/idea_rls.sql'));
  await db.exec(await read('supabase/tests/backend_rls.sql'));
  await db.exec(await read('supabase/tests/profile_alias.sql'));
  await db.exec(await read('supabase/tests/backend_api_rls.sql'));
  await db.exec(await read('supabase/tests/idea_image_storage_rls.sql'));
  console.log('Backend migration and RLS regression checks passed.');
} catch (error) {
  console.error('Backend RLS regression check failed:', error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  await db.close();
}
