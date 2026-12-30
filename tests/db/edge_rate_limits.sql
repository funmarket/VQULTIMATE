-- H5A: disposable database only. No production login or place requests.
\set ON_ERROR_STOP on
begin;
create function pg_temp.expect_denied(q text) returns void language plpgsql as $$
begin
  begin execute q;
  exception when insufficient_privilege then return;
  end;
  raise exception 'Unexpected access: %',q;
end $$;

-- The public roles cannot consume/delete buckets or read the table.
set local role anon;
select pg_temp.expect_denied($$select public.rpc_vq_edge_rate_limit('nearby',repeat('a',64),null)$$);
select pg_temp.expect_denied($$select * from private.edge_rate_buckets$$);
set local role authenticated;
select pg_temp.expect_denied($$select public.rpc_vq_edge_rate_limit('login',repeat('a',64),repeat('b',64))$$);
select pg_temp.expect_denied($$select * from private.edge_rate_buckets$$);
reset role;
set local role service_role;
select pg_temp.expect_denied($$select * from private.edge_rate_buckets$$);

do $$ declare n int; begin
  -- Nearby retains the existing 120/minute budget, independent per network.
  for i in 1..120 loop
    assert public.rpc_vq_edge_rate_limit('nearby',repeat('a',64),null)=0,'nearby denied too early';
  end loop;
  n:=public.rpc_vq_edge_rate_limit('nearby',repeat('a',64),null);
  assert n between 1 and 60,'nearby limit not enforced';
  assert public.rpc_vq_edge_rate_limit('nearby',repeat('b',64),null)=0,'different network affected';

  -- Login per-network and per-handle limits are separate from location traffic.
  for i in 1..10 loop
    assert public.rpc_vq_edge_rate_limit('login',repeat('a',64),repeat('c',64))=0,'login denied too early';
  end loop;
  assert public.rpc_vq_edge_rate_limit('login',repeat('a',64),repeat('d',64)) between 1 and 60,'network limit bypassed with another handle';
  -- A different network may still sign in; repeated attempts at one normalized handle are bounded.
  for i in 1..10 loop
    assert public.rpc_vq_edge_rate_limit('login',repeat('b',64),repeat('c',64))=0,'handle denied too early';
  end loop;
  assert public.rpc_vq_edge_rate_limit('login',repeat('e',64),repeat('c',64)) between 1 and 300,'handle limit bypassed by changing network';
  assert public.rpc_vq_edge_rate_limit('login',repeat('e',64),repeat('d',64))=0,'unrelated handle denied';
  -- Invalid input still consumes the network budget but not a handle budget.
  for i in 1..10 loop
    assert public.rpc_vq_edge_rate_limit('login',repeat('f',64),null)=0;
  end loop;
  assert public.rpc_vq_edge_rate_limit('login',repeat('f',64),null)>0;
end $$;

reset role;
-- Expired counters reset on the next request; denied requests do not grow them.
update private.edge_rate_buckets set window_until=now()-interval '1 second' where scope='nearby_ip' and bucket_key=repeat('a',64);
set local role service_role;
do $$ begin assert public.rpc_vq_edge_rate_limit('nearby',repeat('a',64),null)=0,'expired bucket did not reset'; end $$;
reset role;
do $$ begin
  assert (select hits from private.edge_rate_buckets where scope='nearby_ip' and bucket_key=repeat('a',64))=1;
  assert (select hits from private.edge_rate_buckets where scope='login_ip' and bucket_key=repeat('f',64))=10;
  assert not has_function_privilege('anon','public.rpc_vq_edge_rate_limit(text,text,text)','EXECUTE');
  assert not has_function_privilege('authenticated','public.rpc_vq_edge_rate_limit(text,text,text)','EXECUTE');
end $$;
rollback;
select 'EDGE RATE LIMITS PASSED';
