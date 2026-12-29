-- Access rules: who may read and change what. Runs on a throwaway rebuild only.
-- A = 1111 (sender/host), B = 2222 (other side), C = 3333 (outsider).
\set ON_ERROR_STOP on
insert into auth.users(id) values ('11111111-1111-1111-1111-111111111111'),('22222222-2222-2222-2222-222222222222'),
  ('33333333-3333-3333-3333-333333333333') on conflict do nothing;
insert into public.profiles(id,handle,display_name) values
  ('usr_11111111-1111-1111-1111-111111111111','anna','Anna'),('usr_22222222-2222-2222-2222-222222222222','bob','Bob'),
  ('usr_33333333-3333-3333-3333-333333333333','carl','Carl') on conflict (id) do nothing;
insert into public.drift_rooms(id,name,description,color) values ('chill','Chill','x','teal') on conflict do nothing;

-- Passes only when the statement is refused (no permission) or touches no row.
create or replace function pg_temp.denied(q text) returns void language plpgsql as $$
declare n bigint;
begin
  begin
    execute q; get diagnostics n = row_count;
  exception when insufficient_privilege then return;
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

set role authenticated;

-- Direct messages. Mutual ECHO fixtures are added here so the later H1 rule still lets this pair write.
select pg_temp.login('1');
select pg_temp.allowed($$insert into public.follows(follower_id,following_id) values ('usr_11111111-1111-1111-1111-111111111111','usr_22222222-2222-2222-2222-222222222222')$$);
select pg_temp.login('2');
select pg_temp.allowed($$insert into public.follows(follower_id,following_id) values ('usr_22222222-2222-2222-2222-222222222222','usr_11111111-1111-1111-1111-111111111111')$$);
select pg_temp.login('1');
select pg_temp.allowed($$insert into public.direct_messages(id,sender_id,recipient_id,content) values ('dm1','usr_11111111-1111-1111-1111-111111111111','usr_22222222-2222-2222-2222-222222222222','hi')$$);
select pg_temp.denied($$insert into public.direct_messages(id,sender_id,recipient_id,content) values ('dm2','usr_22222222-2222-2222-2222-222222222222','usr_33333333-3333-3333-3333-333333333333','forged')$$);
select pg_temp.denied($$update public.direct_messages set read=true where id='dm1'$$);
select pg_temp.login('3');
select pg_temp.denied($$select * from public.direct_messages$$);
select pg_temp.login('2');
select pg_temp.allowed($$select * from public.direct_messages where id='dm1'$$);
select pg_temp.denied($$update public.direct_messages set content='rewritten' where id='dm1'$$);
select pg_temp.allowed($$update public.direct_messages set read=true where id='dm1'$$);

-- Notifications
select pg_temp.login('1');
select pg_temp.denied($$insert into public.notifications(id,title,message) values ('n1','t','m')$$);
reset role;
insert into public.notifications(id,title,message,user_id) values ('n1','t','m','usr_11111111-1111-1111-1111-111111111111');
set role authenticated;
select pg_temp.allowed($$select * from public.notifications$$);
select pg_temp.denied($$insert into public.notifications(id,title,message,user_id) values ('n2','t','m','22222222-2222-2222-2222-222222222222')$$);
select pg_temp.login('2');
select pg_temp.denied($$select * from public.notifications$$);
select pg_temp.denied($$update public.notifications set read=true$$);

-- Handshakes
select pg_temp.login('1');
select pg_temp.denied($$insert into public.handshakes(id,user_id,guardian_id,action_type,status) values ('h0','usr_11111111-1111-1111-1111-111111111111','usr_22222222-2222-2222-2222-222222222222','handshake','active')$$);
select pg_temp.allowed($$insert into public.handshakes(id,user_id,guardian_id,action_type,status) values ('h1','usr_11111111-1111-1111-1111-111111111111','usr_22222222-2222-2222-2222-222222222222','handshake','pending')$$);
select pg_temp.denied($$update public.handshakes set status='active' where id='h1'$$);
select pg_temp.login('3');
select pg_temp.denied($$select * from public.handshakes$$);
select pg_temp.denied($$delete from public.handshakes$$);
select pg_temp.login('2');
select pg_temp.denied($$update public.handshakes set guardian_id='usr_33333333-3333-3333-3333-333333333333' where id='h1'$$);
select pg_temp.allowed($$update public.handshakes set status='active' where id='h1'$$);

-- Posts, comments, reactions
select pg_temp.login('1');
select pg_temp.denied($$insert into public.vibe_posts(id,user_id,username,caption) values ('p0','usr_22222222-2222-2222-2222-222222222222','bob','forged')$$);
select pg_temp.denied($$insert into public.vibe_posts(id,user_id,username,caption,reactions_count) values ('p0','usr_11111111-1111-1111-1111-111111111111','anna','x',999)$$);
select pg_temp.allowed($$insert into public.vibe_posts(id,user_id,username,caption) values ('p1','usr_11111111-1111-1111-1111-111111111111','somebody_else','hello')$$);
do $$ begin assert (select username from public.vibe_posts where id='p1')='anna', 'post name not set by server'; end $$;
select pg_temp.login('2');
select pg_temp.denied($$update public.vibe_posts set caption='defaced' where id='p1'$$);
select pg_temp.denied($$delete from public.vibe_posts where id='p1'$$);
select pg_temp.allowed($$insert into public.vibe_comments(id,post_id,username,content) values ('c1','p1','anna','nice')$$);
select pg_temp.allowed($$insert into public.vibe_reactions(post_id) values ('p1')$$);
do $$ begin
  assert (select username from public.vibe_comments where id='c1')='bob', 'comment name not set by server';
  assert (select comments_count=1 and reactions_count=1 from public.vibe_posts where id='p1'), 'counts not kept by server';
end $$;
select pg_temp.login('3');
select pg_temp.denied($$delete from public.vibe_comments where id='c1'$$);
select pg_temp.login('1');
select pg_temp.denied($$update public.vibe_posts set comments_count=50 where id='p1'$$);
select pg_temp.allowed($$update public.vibe_posts set caption='edited' where id='p1'$$);

-- Activity, community members, place reviews, vibe flashes
select pg_temp.allowed($$insert into public.activity(id,type,user_id) values ('a1','x','usr_11111111-1111-1111-1111-111111111111')$$);
select pg_temp.allowed($$insert into public.community_members(id,user_id,community_id) values ('m1','usr_11111111-1111-1111-1111-111111111111','k')$$);
select pg_temp.denied($$insert into public.community_members(id,user_id,community_id,role) values ('m2','usr_11111111-1111-1111-1111-111111111111','k2','admin')$$);
select pg_temp.denied($$update public.community_members set role='admin' where id='m1'$$);
select pg_temp.allowed($$insert into public.place_reviews(id,place_id,comment,author_id) values ('r1','pl','ok','usr_11111111-1111-1111-1111-111111111111')$$);
select pg_temp.allowed($$insert into public.vibe_flashes(id,user_id,window_start,expires_at,created_at) values ('f1','usr_11111111-1111-1111-1111-111111111111',1,2,3)$$);
select pg_temp.login('2');
select pg_temp.denied($$update public.activity set message='x' where id='a1'$$);
select pg_temp.denied($$delete from public.activity where id='a1'$$);
select pg_temp.denied($$delete from public.community_members where id='m1'$$);
select pg_temp.denied($$update public.place_reviews set comment='x' where id='r1'$$);
select pg_temp.denied($$delete from public.place_reviews where id='r1'$$);
select pg_temp.denied($$update public.vibe_flashes set status='x' where id='f1'$$);
select pg_temp.denied($$delete from public.vibe_flashes where id='f1'$$);
select pg_temp.denied($$insert into public.activity(id,type,user_id) values ('a2','x','usr_11111111-1111-1111-1111-111111111111')$$);
select pg_temp.login('1');
select pg_temp.allowed($$update public.place_reviews set comment='better' where id='r1'$$);
select pg_temp.allowed($$delete from public.vibe_flashes where id='f1'$$);

-- Vibe checks (photos: only the two people)
select pg_temp.allowed($$insert into public.vibe_checks(id,sender_id,target_id) values ('v1','usr_11111111-1111-1111-1111-111111111111','usr_22222222-2222-2222-2222-222222222222')$$);
select pg_temp.denied($$update public.vibe_checks set receiver_photo_url='fake' where id='v1'$$);
select pg_temp.login('3');
select pg_temp.denied($$select * from public.vibe_checks$$);
select pg_temp.login('2');
select pg_temp.allowed($$update public.vibe_checks set status='answered', receiver_photo_url='u' where id='v1'$$);
select pg_temp.denied($$delete from public.vibe_checks where id='v1'$$);

-- Meetups and flash events: only the host edits
select pg_temp.login('1');
select pg_temp.allowed($$insert into public.place_meetups(id,place_id,place_title,host_user_id,host_name,title,description,starts_at,expires_at) values ('44444444-4444-4444-4444-444444444444','p','p','11111111-1111-1111-1111-111111111111','Anna','t','d',now(),now()+interval '1 hour')$$);
select pg_temp.denied($$insert into public.place_meetups(place_id,place_title,host_user_id,host_name,title,description,starts_at,expires_at) values ('p','p','22222222-2222-2222-2222-222222222222','Bob','t','d',now(),now())$$);
select pg_temp.login('2');
select pg_temp.denied($$update public.place_meetups set title='x'$$);
select pg_temp.denied($$delete from public.place_meetups$$);
do $$ begin assert (public.rpc_toggle_meetup_rsvp('44444444-4444-4444-4444-444444444444')->>'success')::bool, 'RSVP broken'; end $$;

-- Search signals are private
select pg_temp.login('1');
select pg_temp.allowed($$insert into public.user_search_signals(user_id) values ('11111111-1111-1111-1111-111111111111')$$);
select pg_temp.login('2');
select pg_temp.denied($$select * from public.user_search_signals$$);

-- Drift: moderators cannot appoint themselves, the emoji view and catalogue are read-only
select pg_temp.denied($$insert into public.drift_room_moderators(room_id,user_id) values ('chill','usr_22222222-2222-2222-2222-222222222222')$$);
select pg_temp.denied($$insert into public.drift_emoji(id,name,category,"character") values ('e','e','vibes','x')$$);
select pg_temp.denied($$insert into public.drift_emojis(id,name,category,"character") values ('e','e','vibes','x')$$);
select pg_temp.denied($$update public.drift_rooms set pinned_announcement='spam'$$);

-- Drift messages, reactions, presence
select pg_temp.login('1');
select pg_temp.allowed($$insert into public.drift_aliases(id,room_id,user_id,handle) values ('55555555-5555-5555-5555-555555555555','chill','usr_11111111-1111-1111-1111-111111111111','@a')$$);
select pg_temp.allowed($$insert into public.drift_messages(id,room_id,alias_id,alias_handle,sender_user_id,content) values ('66666666-6666-6666-6666-666666666666','chill','55555555-5555-5555-5555-555555555555','@a','usr_11111111-1111-1111-1111-111111111111','yo')$$);
select pg_temp.allowed($$insert into public.drift_room_presence(room_id,user_id,alias_handle) values ('chill','usr_11111111-1111-1111-1111-111111111111','@a') on conflict (room_id,user_id) do update set alias_handle=excluded.alias_handle$$);
select pg_temp.allowed($$insert into public.drift_message_reactions(message_id,alias_handle,emoji) values ('66666666-6666-6666-6666-666666666666','@a','x')$$);
select pg_temp.login('2');
select pg_temp.denied($$select * from public.drift_aliases$$);
select pg_temp.denied($$insert into public.drift_messages(room_id,alias_handle,sender_user_id,content) values ('chill','@a','usr_11111111-1111-1111-1111-111111111111','forged')$$);
select pg_temp.denied($$insert into public.drift_messages(room_id,alias_id,alias_handle,sender_user_id,content) values ('chill','55555555-5555-5555-5555-555555555555','@a','usr_22222222-2222-2222-2222-222222222222','stolen mask')$$);
select pg_temp.denied($$delete from public.drift_messages$$);
select pg_temp.denied($$delete from public.drift_message_reactions$$);
select pg_temp.denied($$delete from public.drift_room_presence$$);
select pg_temp.denied($$insert into public.drift_moderation_actions(room_id,action_type,target_id,moderator_user_id) values ('chill','ban','x','usr_22222222-2222-2222-2222-222222222222')$$);
select pg_temp.allowed($$insert into public.drift_moderation_actions(room_id,action_type,target_id,moderator_user_id) values ('chill','report','x','usr_22222222-2222-2222-2222-222222222222')$$);

-- Bottles, private threads and reveal: the server decides who is who
select pg_temp.login('1');
select pg_temp.allowed($$insert into public.drift_bottles(id,room_id,sender_alias_handle,sender_user_id,content) values ('77777777-7777-7777-7777-777777777777','chill','@a','usr_11111111-1111-1111-1111-111111111111','sea')$$);
do $$ begin assert not (public.rpc_pickup_drift_bottle('77777777-7777-7777-7777-777777777777','@a')->>'success')::bool, 'picked own bottle'; end $$;
select pg_temp.login('2');
select pg_temp.denied($$update public.drift_bottles set picked_up=true$$);
select pg_temp.denied($$delete from public.drift_bottles$$);
do $$ begin assert (public.rpc_pickup_drift_bottle('77777777-7777-7777-7777-777777777777','@b')->>'success')::bool, 'pickup failed'; end $$;
do $$ begin assert not (public.rpc_pickup_drift_bottle('77777777-7777-7777-7777-777777777777','@b')->>'success')::bool, 'picked twice'; end $$;
do $$ declare t uuid; begin
  select id into t from public.drift_private_threads;
  assert t is not null, 'no thread';
  assert (select count(*) from public.drift_private_messages where thread_id=t)=1, 'bottle text missing';
  assert (public.rpc_request_drift_reveal(t)->>'success')::bool;
  assert not (public.rpc_request_drift_reveal(t)->>'mutual')::bool, 'one side revealed both';
end $$;
select pg_temp.denied($$update public.drift_reveal_requests set status='accepted'$$);
select pg_temp.login('3');
select pg_temp.denied($$select * from public.drift_private_threads$$);
select pg_temp.denied($$select * from public.drift_private_messages$$);
select pg_temp.denied($$select * from public.drift_reveal_requests$$);
select pg_temp.denied($$insert into public.drift_private_threads(alias_1_handle,user_1_id,alias_2_handle,user_2_id) values ('@a','usr_11111111-1111-1111-1111-111111111111','@b','usr_22222222-2222-2222-2222-222222222222')$$);
do $$ begin assert not (public.rpc_request_drift_reveal('00000000-0000-0000-0000-000000000000')->>'success')::bool; end $$;
select pg_temp.login('1');
do $$ declare t uuid; begin
  select id into t from public.drift_private_threads;
  assert (public.rpc_request_drift_reveal(t)->>'mutual')::bool, 'mutual reveal missed';
  assert (select count(*) from public.confirmed_vibes)=1, 'no confirmed vibe';
end $$;

-- Uploads: your own files only, no anonymous uploads or listing
select pg_temp.allowed($$insert into storage.objects(bucket_id,name,owner_id) values ('vibe-media','meetups/x/a.jpg','11111111-1111-1111-1111-111111111111')$$);
select pg_temp.login('2');
select pg_temp.denied($$select * from storage.objects where bucket_id='vibe-media'$$);
select pg_temp.denied($$delete from storage.objects where bucket_id='vibe-media'$$);
select pg_temp.denied($$insert into storage.objects(bucket_id,name,owner_id) values ('media','11111111-1111-1111-1111-111111111111/x.jpg','22222222-2222-2222-2222-222222222222')$$);

-- An account linked to an earlier profile still owns that profile's rows, under that profile's name
reset role;
insert into public.profiles(id,handle,display_name) values ('old_carl','oldcarl','Carl') on conflict (id) do nothing;
insert into public.s00_test_identity_links(auth_user_id,legacy_profile_id,handle,cohort_id,source_refs)
  values ('33333333-3333-3333-3333-333333333333','old_carl','oldcarl','test','[]');
set role authenticated; select pg_temp.login('3');
select pg_temp.allowed($$insert into public.vibe_posts(id,user_id,username,caption) values ('p3','old_carl','x','old')$$);
select pg_temp.allowed($$update public.vibe_posts set caption='mine' where id='p3'$$);
select pg_temp.allowed($$insert into public.vibe_comments(id,post_id,username,content) values ('c3','p3','x','y')$$);
do $$ begin assert (select user_id='old_carl' and username='oldcarl' from public.vibe_comments where id='c3'), 'linked profile ignored'; end $$;

-- One effect per double tap; one owner per handle
select pg_temp.login('2');
do $$ begin insert into public.vibe_reactions(post_id) values ('p1'); raise 'double like';
exception when unique_violation then null; end $$;
reset role;
do $$ begin insert into public.profiles(id,handle) values ('usr_x','ANNA'); raise 'handle reused';
exception when unique_violation then null; end $$;

-- Sending VQ
insert into public.vq_accounts(user_id,available_balance) values ('11111111-1111-1111-1111-111111111111',100)
  on conflict (user_id) do update set available_balance=100;
set role authenticated; select pg_temp.login('1');
select pg_temp.denied($$select public.execute_vq_transfer('k','22222222-2222-2222-2222-222222222222',5,'reward')$$);
do $$ begin
  assert not (public.rpc_send_vq('nobody_here',5,'tip',null,'k1')->>'success')::bool, 'sent to nobody';
  assert not (public.rpc_send_vq('anna',5,'tip',null,'k2')->>'success')::bool, 'sent to self';
  assert not (public.rpc_send_vq('bob',5,'reward',null,'k3')->>'success')::bool, 'client chose reward';
  assert (public.rpc_send_vq('@BOB',5,'tip',null,'k4')->>'success')::bool;
  assert (public.rpc_send_vq('@BOB',5,'tip',null,'k4')->>'success')::bool;
  assert (select available_balance from public.vq_accounts where user_id='11111111-1111-1111-1111-111111111111')=95, 'retry paid twice';
end $$;

-- The columns the app sends for a new meetup and Vibe Flash are accepted
set role authenticated; select pg_temp.login('1');
select pg_temp.allowed($$insert into public.place_meetups(place_id,place_title,place_address,place_category,host_user_id,host_name,host_avatar,title,description,starts_at,expires_at,max_capacity,attendee_ids,photo_url)
  values ('p','Cafe',null,null,'11111111-1111-1111-1111-111111111111','anna',null,'t','',now(),now()+interval '2 hours',8,array['11111111-1111-1111-1111-111111111111']::uuid[],null)$$);
select pg_temp.allowed($$insert into public.vibe_flash_events(place_id,venue_name,address,title,description,vibe_type,creator_id,creator_name,creator_avatar,lat,lng,starts_at,expires_at,entry_type,entry_price_tnd,entry_rules,parking_transport_notes,max_capacity,vq_hunt_pool,vq_reward_per_hunter,going_ids,photo_url)
  values (null,'Loft',null,'t','d','Secret Pop-up','11111111-1111-1111-1111-111111111111','anna',null,36.8,10.1,now(),now()+interval '1 hour','Free',null,null,null,20,0,0,array['11111111-1111-1111-1111-111111111111']::uuid[],null)$$);
reset role;

reset role; set role anon; select set_config('request.jwt.claim.sub','',false);
select pg_temp.denied($$insert into storage.objects(bucket_id,name) values ('vibe-media','anon.jpg')$$);
do $$ begin perform public.join_flash_event('00000000-0000-0000-0000-000000000000'); raise 'anon could call join';
exception when insufficient_privilege then null; end $$;
select pg_temp.denied($$select * from storage.objects$$);
select pg_temp.denied($$select * from public.direct_messages$$);
select pg_temp.denied($$select * from public.drift_messages$$);
select pg_temp.denied($$insert into public.vibe_posts(id,user_id,username,caption) values ('p9','x','x','x')$$);
select pg_temp.denied($$insert into public.vibe_reactions(post_id) values ('p1')$$);
select pg_temp.allowed($$select * from public.vibe_posts$$);
reset role;
do $$ begin
  assert not exists(select 1 from storage.buckets where id in ('media','users') and public), 'private buckets are public';
  assert not has_table_privilege('authenticated','public.direct_messages','TRUNCATE'), 'truncate still granted';
end $$;
select 'ACCESS RULES PASSED';
