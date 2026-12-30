begin;
insert into auth.users(id,raw_user_meta_data) values
 ('a0200000-0000-4000-8000-000000000001','{"handle":"r01pa","display_name":"R01 A"}'),
 ('a0200000-0000-4000-8000-000000000002','{"handle":"r01pb","display_name":"R01 B"}'),
 ('a0200000-0000-4000-8000-000000000003','{"handle":"r01pc","display_name":"R01 C"}');
insert into public.drift_rooms(id,name,description,color) values ('r01-privacy','Privacy','test','teal');
set local role authenticated;
select set_config('request.jwt.claim.sub','a0200000-0000-4000-8000-000000000001',true);
select public.rpc_confirm_adult('1990-01-01');
insert into public.drift_aliases(room_id,user_id,handle) values ('r01-privacy','usr_a0200000-0000-4000-8000-000000000001','@r01pa');
select public.rpc_drift_write('message','{"room_id":"r01-privacy","content":"hello"}');
select set_config('request.jwt.claim.sub','a0200000-0000-4000-8000-000000000002',true);
select public.rpc_confirm_adult('1990-01-01');
insert into public.drift_aliases(room_id,user_id,handle) values ('r01-privacy','usr_a0200000-0000-4000-8000-000000000002','@r01pb');
do $$ declare rows jsonb; ref text; begin
  begin perform sender_user_id from public.drift_messages; raise exception 'raw message allowed'; exception when insufficient_privilege then null; end;
  rows:=public.rpc_drift_read('messages','r01-privacy');
  assert jsonb_array_length(rows)=1 and rows::text not like '%a0200000-0000-4000-8000-000000000001%';
  ref:=rows->0->>'sender_user_id';
  assert ref like 'drift:%';
  perform set_config('r01.ref',ref,true);
  assert public.rpc_open_drift_thread('r01-privacy',ref,'@r01pb','@r01pa')->>'id' is not null;
  perform public.rpc_set_block(ref,'mute','@r01pa');
  assert (select blocked_key from public.rpc_hidden_people())=ref;
  assert jsonb_array_length(public.rpc_drift_read('messages','r01-privacy'))=0;
  perform public.rpc_set_block(ref,null,'');
end $$;
select set_config('request.jwt.claim.sub','a0200000-0000-4000-8000-000000000003',true);
do $$ begin
  begin perform public.rpc_set_block(current_setting('r01.ref'),'block','x'); raise exception 'foreign token allowed'; exception when invalid_parameter_value then null; end;
  assert jsonb_array_length(public.rpc_drift_read('threads'))=0;
end $$;
reset role;
do $$ begin
 assert not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and tablename in ('drift_messages','drift_private_messages','drift_bottles','drift_room_presence','drift_reveal_requests','drift_message_reactions'));
 assert exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and tablename='drift_rooms');
end $$;
rollback;
