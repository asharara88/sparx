-- Plain-Postgres stand-in for the parts of Supabase the migrations rely on.
-- NOT for a Supabase project (which already has all of this).
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon')          then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role')  then create role service_role nologin bypassrls; end if;
end $$;

create schema if not exists auth;
create table if not exists auth.users (
  id uuid primary key default gen_random_uuid(),
  email text unique,
  created_at timestamptz default now(),
  last_sign_in_at timestamptz
);
-- An older local database made the table before the column existed (migration 5300 reads it).
alter table auth.users add column if not exists last_sign_in_at timestamptz;
-- Supabase sets this when the e-mail is confirmed (at once while "Confirm email" is off).
-- Here it defaults to now(), so a test account is confirmed unless a test says otherwise.
alter table auth.users add column if not exists email_confirmed_at timestamptz default now();
-- The password's hash; null when the account has none (Google, e-mail link). Migration 7101 reads
-- whether there is one. Null here, so a test account has no password unless a test gives it one.
alter table auth.users add column if not exists encrypted_password text;
-- The auth server's sessions: a row per signed-in session; saving a password deletes the others.
-- Migration 7101 checks that a token's session_id is still here.
create table if not exists auth.sessions (id uuid primary key, user_id uuid, created_at timestamptz default now());
-- Same semantics as Supabase: the sub claim of the request JWT.
create or replace function auth.uid() returns uuid
language sql stable as $$
  select (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')::uuid
$$;
grant usage on schema auth to authenticated, anon, service_role;
grant execute on function auth.uid() to authenticated, anon, service_role;

-- Supabase's auth.jwt(): the whole claims object of the request.
create or replace function auth.jwt() returns jsonb
language sql stable as $$
  select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb
$$;
grant execute on function auth.jwt() to authenticated, anon, service_role;

-- Storage stand-in (bucket + objects tables the photo policies attach to).
create schema if not exists storage;
create table if not exists storage.buckets (id text primary key, name text not null, public boolean not null default false);
create table if not exists storage.objects (
  id uuid primary key default gen_random_uuid(),
  bucket_id text references storage.buckets (id),
  name text,
  owner uuid,
  created_at timestamptz default now()
);
alter table storage.objects enable row level security;
grant usage on schema storage to authenticated, anon, service_role;
grant select, insert on storage.objects to authenticated;

-- Supabase's default for functions in public: each one postgres makes there is handed to anon,
-- the signed-in role and the server, unless a migration takes it back. Without it a function
-- taken back "from public" alone looked closed here and was anon's on the real project.
-- (Supabase does the same for tables and sequences; the suite does not copy that yet.)
alter default privileges for role postgres in schema public grant execute on functions to anon, authenticated, service_role;
