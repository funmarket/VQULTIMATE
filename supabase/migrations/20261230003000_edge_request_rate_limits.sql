-- H5A: shared, short-lived Edge Function budgets. No user content or raw identifiers.
-- Apply only with Product Owner approval before releasing the matching Edge Functions.
begin;

create table private.edge_rate_buckets (
  scope text not null check (scope in ('nearby_ip','login_ip','login_handle')),
  bucket_key text not null check (bucket_key ~ '^[0-9a-f]{64}$'),
  hits integer not null check (hits > 0),
  window_until timestamptz not null,
  primary key (scope,bucket_key)
);
create index edge_rate_buckets_expiry on private.edge_rate_buckets(window_until);
alter table private.edge_rate_buckets enable row level security;
revoke all on private.edge_rate_buckets from public, anon, authenticated, service_role;

-- One locked row per scope/key. An active bucket never counts above its limit.
-- The first subsequent request after expiry starts a new window.
create function private.vq_take_edge_bucket(p_scope text,p_key text,p_limit integer,p_window interval)
returns integer language plpgsql set search_path='' as $$
declare
  v_until timestamptz;
  v_now timestamptz := clock_timestamp();
begin
  insert into private.edge_rate_buckets as b(scope,bucket_key,hits,window_until)
    values (p_scope,p_key,1,v_now+p_window)
  on conflict (scope,bucket_key) do update
    set hits=case when b.window_until <= v_now then 1 else b.hits+1 end,
        window_until=case when b.window_until <= v_now then v_now+p_window else b.window_until end
    where b.window_until <= v_now or b.hits < p_limit
  returning window_until into v_until;
  if found then return 0; end if;
  select window_until into v_until from private.edge_rate_buckets
    where scope=p_scope and bucket_key=p_key;
  return greatest(1,least(300,coalesce(ceil(extract(epoch from v_until-clock_timestamp()))::integer,1)));
end $$;
revoke all on function private.vq_take_edge_bucket(text,text,integer,interval) from public,anon,authenticated,service_role;

-- Only trusted Edge Functions may consume a budget. Limits are server-owned,
-- not caller-configurable. Login always consumes the IP bucket first; valid
-- usernames also share a short cross-network bucket before any identity lookup.
create function public.rpc_vq_edge_rate_limit(p_endpoint text,p_client_key text,p_handle_key text default null)
returns integer language plpgsql security definer set search_path='' as $$
declare v_retry integer;
begin
  if p_client_key is null or p_client_key !~ '^[0-9a-f]{64}$'
    or (p_handle_key is not null and p_handle_key !~ '^[0-9a-f]{64}$') then
    raise exception 'Invalid rate key' using errcode='22023';
  end if;
  if p_endpoint='nearby' and p_handle_key is null then
    return private.vq_take_edge_bucket('nearby_ip',p_client_key,120,interval '1 minute');
  elsif p_endpoint='login' then
    v_retry:=private.vq_take_edge_bucket('login_ip',p_client_key,10,interval '1 minute');
    if v_retry<>0 or p_handle_key is null then return v_retry; end if;
    return private.vq_take_edge_bucket('login_handle',p_handle_key,20,interval '5 minutes');
  end if;
  raise exception 'Invalid rate endpoint' using errcode='22023';
end $$;
revoke all on function public.rpc_vq_edge_rate_limit(text,text,text) from public,anon,authenticated;
grant execute on function public.rpc_vq_edge_rate_limit(text,text,text) to service_role;

-- Use the existing hosted pg_cron extension, not a new service. Expired
-- fingerprints are removed every ten minutes (at most 15 minutes normally).
do $$ begin
  if exists(select 1 from pg_extension where extname='pg_cron') then
    perform cron.schedule('vq-cleanup-edge-rate-buckets','*/10 * * * *',
      'delete from private.edge_rate_buckets where window_until <= now()');
  end if;
end $$;

commit;
