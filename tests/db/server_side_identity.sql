-- Run against a throwaway rebuild (baseline + migration). Any failed assert stops with an error.
\set ON_ERROR_STOP on
insert into auth.users(id) values ('11111111-1111-1111-1111-111111111111'),('22222222-2222-2222-2222-222222222222') on conflict do nothing;
insert into public.vq_accounts(user_id,available_balance) values ('11111111-1111-1111-1111-111111111111',1000),('22222222-2222-2222-2222-222222222222',0)
  on conflict (user_id) do update set available_balance=excluded.available_balance;
insert into public.places(id,name,lat,lng) values ('33333333-3333-3333-3333-333333333333','Test cafe',36.8,10.18);
create or replace function pg_temp.total() returns numeric language sql as $$
  select (select sum(available_balance) from public.vq_accounts) + (select coalesce(sum(remaining_vq_pool),0) from public.place_promotions) $$;

set role anon;
do $$ begin perform public.rpc_fund_place_promotion('33333333-3333-3333-3333-333333333333',100,50); raise 'anon could fund';
exception when insufficient_privilege then null; end $$;
reset role;

set role authenticated; set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
do $$ begin assert (public.rpc_fund_place_promotion('33333333-3333-3333-3333-333333333333',100,100)->>'success')::bool; end $$;
do $$ begin assert not (public.rpc_fund_place_promotion('33333333-3333-3333-3333-333333333333',5000,10)->>'success')::bool, 'overspent'; end $$;
-- the sponsor checking in at their own place is not paid
do $$ begin assert (public.rpc_submit_checkin_and_validation('33333333-3333-3333-3333-333333333333',36.8,10.18,'yes','{}','','r')->>'vq_earned')::int = 0; end $$;

set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
do $$ begin assert not (public.rpc_submit_checkin_and_validation('33333333-3333-3333-3333-333333333333',36.9,10.18,'yes','{}','','r')->>'success')::bool, 'far away accepted'; end $$;
do $$ begin assert not (public.rpc_submit_checkin_and_validation('nope',36.8,10.18,'yes')->>'success')::bool, 'unknown place accepted'; end $$;
do $$ begin assert (public.rpc_submit_checkin_and_validation('33333333-3333-3333-3333-333333333333',36.8,10.18,'yes','{}','','r')->>'vq_earned')::int = 100; end $$;
do $$ begin assert not (public.rpc_submit_checkin_and_validation('33333333-3333-3333-3333-333333333333',36.8,10.18,'yes','{}','','r')->>'success')::bool, 'paid twice'; end $$;
do $$ begin insert into public.place_promotions(place_id,place_title,sponsor_user_id,total_vq_funded,remaining_vq_pool)
  values ('x','x','22222222-2222-2222-2222-222222222222',9,9); raise 'client wrote a pot';
exception when insufficient_privilege then null; end $$;
reset role;
do $$ begin
  assert pg_temp.total() = 1000, 'VQ was created or lost: '||pg_temp.total();
  assert (select available_balance from public.vq_accounts where user_id='22222222-2222-2222-2222-222222222222') = 100;
end $$;
select 'ALL PASSED';
