-- Stand-ins for Supabase-managed roles and schemas, for a throwaway test database only.
do $$ begin if not exists(select 1 from pg_roles where rolname='anon') then create role anon nologin; end if;
 if not exists(select 1 from pg_roles where rolname='authenticated') then create role authenticated nologin; end if;
 if not exists(select 1 from pg_roles where rolname='service_role') then create role service_role nologin; end if; end $$;
create schema auth; create table auth.users(id uuid primary key, email text, raw_user_meta_data jsonb, raw_app_meta_data jsonb);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
create function auth.role() returns text language sql stable as $$ select current_user::text $$;
create function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claims',true),'')::jsonb,'{}'::jsonb) $$;
create schema storage; create table storage.buckets(id text primary key,name text,public bool,file_size_limit bigint,allowed_mime_types text[]);
create table storage.objects(id uuid default gen_random_uuid(), bucket_id text, name text, owner uuid, owner_id text, metadata jsonb); alter table storage.objects enable row level security;
create function storage.foldername(name text) returns text[] language sql as $$ select string_to_array(name,'/') $$;
create schema extensions; create publication supabase_realtime;
grant usage on schema public, auth, storage to anon, authenticated;
grant usage on schema extensions to anon, authenticated;
grant select, insert, update, delete on storage.objects to anon, authenticated;

-- SQL-only fixture metadata has no stored bytes. This helper exists only in the
-- disposable stub DB, never in migrations or the real browser Supabase stack.
-- Actual SHA-256 verification is exercised through real Storage in r10-acceptance.mjs.
create function public.test_d13_fixture_attest(p_id uuid) returns void
language plpgsql security definer set search_path='' as $$
declare candidate jsonb;
begin
 if to_regprocedure('public.d13_verification_candidate(uuid,uuid)') is null then return;end if;
 candidate:=public.d13_verification_candidate(auth.uid(),p_id);
 if candidate->>'status'='verified' then return;end if;
 if candidate->>'status' is distinct from 'staged' or
    not coalesce(public.d13_attest_media(auth.uid(),p_id,(candidate->>'object_id')::uuid,candidate->>'digest'),false) then
  raise exception 'Invalid SQL-only media fixture attestation';
 end if;
end $$;
revoke all on function public.test_d13_fixture_attest(uuid) from public,anon;
grant execute on function public.test_d13_fixture_attest(uuid) to authenticated;
