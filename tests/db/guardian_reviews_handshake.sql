-- Guardian reviews require an accepted Handshake. Throwaway database only.
-- Reuses Anna (1), Bob (2) and Carl (3) from access_rules.sql.
\set ON_ERROR_STOP on

create or replace function pg_temp.denied(q text) returns void language plpgsql as $$
declare n bigint;
begin
  begin
    execute q; get diagnostics n = row_count;
  exception
    when insufficient_privilege then return;
    when unique_violation then return;
    when raise_exception then return;
  end;
  if n <> 0 then raise exception 'ALLOWED (% rows): %', n, q; end if;
end $$;
create or replace function pg_temp.allowed(q text) returns void language plpgsql as $$
declare n bigint;
begin
  execute q; get diagnostics n = row_count;
  if n = 0 then raise exception 'NO ROW: %', q; end if;
end $$;
create or replace function pg_temp.login(u text) returns void language sql as
  $$ select set_config('request.jwt.claim.sub', repeat(u,8)||'-'||repeat(u,4)||'-'||repeat(u,4)||'-'||repeat(u,4)||'-'||repeat(u,12), false) $$;

-- Age confirmation is required for this write after trust_and_safety.
reset role;
insert into public.account_safety(auth_user_id, adult_confirmed_at) values
  ('11111111-1111-1111-1111-111111111111', now()),
  ('22222222-2222-2222-2222-222222222222', now()),
  ('33333333-3333-3333-3333-333333333333', now())
on conflict (auth_user_id) do update set adult_confirmed_at = excluded.adult_confirmed_at;

-- Grandfather: two older reviews from the same person, with no Handshake, stay readable.
-- Inserted as the table owner, the same way older rows already sit in the live table.
insert into public.guardian_reviews(id, guardian_id, user_id, user_name, rating, comment) values
  ('old_rev_1', 'usr_22222222-2222-2222-2222-222222222222', 'usr_11111111-1111-1111-1111-111111111111', 'Old Anna', 5, 'first grandfathered review'),
  ('old_rev_2', 'usr_22222222-2222-2222-2222-222222222222', 'usr_11111111-1111-1111-1111-111111111111', 'Old Anna', 4, 'second grandfathered review');

set role authenticated;

-- No Handshake: rejected.
select pg_temp.login('3');
select pg_temp.denied($$insert into public.guardian_reviews(id,guardian_id,user_id,user_name,rating,comment)
  values ('rev_none','usr_22222222-2222-2222-2222-222222222222','usr_33333333-3333-3333-3333-333333333333','Spoofed Carl',5,'no handshake')$$);

-- Pending Handshake: rejected.
select pg_temp.login('3');
select pg_temp.allowed($$insert into public.handshakes(id,user_id,guardian_id,action_type,status)
  values ('hs_pending','usr_33333333-3333-3333-3333-333333333333','usr_22222222-2222-2222-2222-222222222222','handshake','pending')$$);
select pg_temp.denied($$insert into public.guardian_reviews(id,guardian_id,user_id,user_name,rating,comment)
  values ('rev_pending','usr_22222222-2222-2222-2222-222222222222','usr_33333333-3333-3333-3333-333333333333','Spoofed Carl',5,'pending handshake')$$);

-- Declined Handshake: rejected.
reset role;
update public.handshakes set status = 'declined' where id = 'hs_pending';
set role authenticated;
select pg_temp.login('3');
select pg_temp.denied($$insert into public.guardian_reviews(id,guardian_id,user_id,user_name,rating,comment)
  values ('rev_declined','usr_22222222-2222-2222-2222-222222222222','usr_33333333-3333-3333-3333-333333333333','Spoofed Carl',5,'declined handshake')$$);

-- Accepted Handshake: one review is accepted. Spoofed name is ignored.
reset role;
insert into public.handshakes(id,user_id,guardian_id,action_type,status)
  values ('hs_carl_bob','usr_33333333-3333-3333-3333-333333333333','usr_22222222-2222-2222-2222-222222222222','handshake','active');
set role authenticated;
select pg_temp.login('3');
select pg_temp.allowed($$insert into public.guardian_reviews(id,guardian_id,user_id,user_name,user_avatar_url,rating,comment)
  values ('rev_carl','usr_22222222-2222-2222-2222-222222222222','usr_33333333-3333-3333-3333-333333333333','Spoofed Carl','https://evil.example/x.png',5,'walked the medina')$$);
do $$ begin
  assert (select user_name from public.guardian_reviews where id='rev_carl') = 'Carl', 'spoofed name kept';
  assert (select handshake_id from public.guardian_reviews where id='rev_carl') = 'hs_carl_bob', 'handshake not stamped';
  -- Carl is linked to the earlier profile old_carl, which vq_my_profile_id prefers.
  assert (select user_id from public.guardian_reviews where id='rev_carl') = 'old_carl', 'reviewer id not stamped';
end $$;

-- Second review by the same person on the same Handshake: rejected.
select pg_temp.denied($$insert into public.guardian_reviews(id,guardian_id,user_id,user_name,rating,comment)
  values ('rev_carl_2','usr_22222222-2222-2222-2222-222222222222','usr_33333333-3333-3333-3333-333333333333','Carl',4,'again')$$);

-- The other side of the same Handshake may review once.
select pg_temp.login('2');
select pg_temp.allowed($$insert into public.guardian_reviews(id,guardian_id,user_id,user_name,rating,comment)
  values ('rev_bob_carl','usr_33333333-3333-3333-3333-333333333333','usr_22222222-2222-2222-2222-222222222222','Spoofed Bob',5,'carl showed the souk')$$);
do $$ begin
  assert (select user_name from public.guardian_reviews where id='rev_bob_carl') = 'Bob', 'other side name not stamped';
  assert (select handshake_id from public.guardian_reviews where id='rev_bob_carl') = 'hs_carl_bob', 'other side handshake not stamped';
end $$;
select pg_temp.denied($$insert into public.guardian_reviews(id,guardian_id,user_id,user_name,rating,comment)
  values ('rev_bob_carl_2','usr_33333333-3333-3333-3333-333333333333','usr_22222222-2222-2222-2222-222222222222','Bob',4,'again')$$);

-- Stamp runs before the older block trigger, and still checks the signed-in person itself.
reset role;
do $$ begin
  assert (select tgname from pg_trigger where tgrelid = 'public.guardian_reviews'::regclass and not tgisinternal and tgname like '%stamp%')
    < 'safety_guard', 'stamp trigger does not run before safety_guard';
end $$;

-- Grandfathered rows are still there.
reset role;
do $$ begin
  assert (select count(*) from public.guardian_reviews where id in ('old_rev_1','old_rev_2')) = 2, 'grandfathered reviews removed';
  assert (select user_name from public.guardian_reviews where id='old_rev_1') = 'Old Anna', 'grandfathered name rewritten';
end $$;

-- Anna already has grandfathered reviews of Bob, so a new accepted Handshake still cannot add another.
reset role;
insert into public.handshakes(id,user_id,guardian_id,action_type,status)
  values ('hs_anna_bob','usr_11111111-1111-1111-1111-111111111111','usr_22222222-2222-2222-2222-222222222222','handshake','active');
set role authenticated;
select pg_temp.login('1');
select pg_temp.denied($$insert into public.guardian_reviews(id,guardian_id,user_id,user_name,rating,comment)
  values ('rev_anna','usr_22222222-2222-2222-2222-222222222222','usr_11111111-1111-1111-1111-111111111111','Anna',5,'should stay blocked')$$);

-- Blocks: an accepted Handshake does not let a blocked pair review each other.
-- A made-up user_id must not slip past the check.
reset role;
insert into public.handshakes(id,user_id,guardian_id,action_type,status)
  values ('hs_anna_carl','usr_11111111-1111-1111-1111-111111111111','usr_33333333-3333-3333-3333-333333333333','handshake','active');
set role authenticated;
select pg_temp.login('1');
select public.rpc_set_block('usr_33333333-3333-3333-3333-333333333333','block','@carl');
select pg_temp.login('3');
select pg_temp.denied($$insert into public.guardian_reviews(id,guardian_id,user_id,user_name,rating,comment)
  values ('rev_block_carl','usr_11111111-1111-1111-1111-111111111111','old_carl','Carl',5,'blocked reviewer')$$);
select pg_temp.denied($$insert into public.guardian_reviews(id,guardian_id,user_id,user_name,rating,comment)
  values ('rev_block_spoof','usr_11111111-1111-1111-1111-111111111111','usr_11111111-1111-1111-1111-111111111111','Anna',5,'spoofed user_id')$$);
select pg_temp.login('1');
select pg_temp.denied($$insert into public.guardian_reviews(id,guardian_id,user_id,user_name,rating,comment)
  values ('rev_block_anna','usr_33333333-3333-3333-3333-333333333333','usr_11111111-1111-1111-1111-111111111111','Anna',5,'blocker review')$$);
select public.rpc_set_block('usr_33333333-3333-3333-3333-333333333333',null);

-- Other direction: Carl blocks Anna. Anna cannot review, including with a spoofed user_id.
select pg_temp.login('3');
select public.rpc_set_block('usr_11111111-1111-1111-1111-111111111111','block','@anna');
select pg_temp.login('1');
select pg_temp.denied($$insert into public.guardian_reviews(id,guardian_id,user_id,user_name,rating,comment)
  values ('rev_block_anna_2','usr_33333333-3333-3333-3333-333333333333','usr_11111111-1111-1111-1111-111111111111','Anna',5,'blocked the other way')$$);
select pg_temp.denied($$insert into public.guardian_reviews(id,guardian_id,user_id,user_name,rating,comment)
  values ('rev_block_spoof_2','usr_33333333-3333-3333-3333-333333333333','usr_22222222-2222-2222-2222-222222222222','Bob',5,'spoofed the other way')$$);
select pg_temp.login('3');
select public.rpc_set_block('usr_11111111-1111-1111-1111-111111111111',null);

-- Anon: rejected.
reset role;
set role anon;
select set_config('request.jwt.claim.sub','',false);
select pg_temp.denied($$insert into public.guardian_reviews(id,guardian_id,user_id,user_name,rating,comment)
  values ('rev_anon','usr_22222222-2222-2222-2222-222222222222','usr_33333333-3333-3333-3333-333333333333','Anon',5,'anon review')$$);
select pg_temp.allowed($$select * from public.guardian_reviews where id='rev_carl'$$);
reset role;
select 'GUARDIAN REVIEWS HANDSHAKE PASSED';
