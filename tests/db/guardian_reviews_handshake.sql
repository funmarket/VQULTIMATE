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

-- Second review on the same Handshake: rejected.
select pg_temp.denied($$insert into public.guardian_reviews(id,guardian_id,user_id,user_name,rating,comment)
  values ('rev_carl_2','usr_22222222-2222-2222-2222-222222222222','usr_33333333-3333-3333-3333-333333333333','Carl',4,'again')$$);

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

-- Anon: rejected.
reset role;
set role anon;
select set_config('request.jwt.claim.sub','',false);
select pg_temp.denied($$insert into public.guardian_reviews(id,guardian_id,user_id,user_name,rating,comment)
  values ('rev_anon','usr_22222222-2222-2222-2222-222222222222','usr_33333333-3333-3333-3333-333333333333','Anon',5,'anon review')$$);
select pg_temp.allowed($$select * from public.guardian_reviews where id='rev_carl'$$);
reset role;
select 'GUARDIAN REVIEWS HANDSHAKE PASSED';
