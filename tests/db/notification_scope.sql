\set ON_ERROR_STOP on
begin;
insert into public.notifications(id,title,message,type,user_id,read,created_at)
select 'r07-a-'||i,'A notice','private A','system','usr_11111111-1111-1111-1111-111111111111',false,'2026-01-01'::timestamptz from generate_series(1,55)i;
insert into public.notifications(id,title,message,type,user_id,read) values
 ('r07-b','B notice','private B','system','22222222-2222-2222-2222-222222222222',false),
 ('r07-pending','DM request','request','dm_request','11111111-1111-1111-1111-111111111111',false),
 ('r07-ownerless','Old','ownerless','system',null,false);
set local role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',true);
do $$ declare s jsonb; n jsonb; begin
 s:=public.rpc_notification_inbox(auth.uid());
 if jsonb_array_length(s->'items') <> 50 or (s->>'unread_count')::int <> (select count(*) from public.notifications where read is not true and type is distinct from 'dm_request') then
  raise exception 'Inbox count/page mismatch: %',s->>'unread_count'; end if;
 if exists(select 1 from jsonb_array_elements(s->'items') el where el->>'id' in ('r07-b','r07-ownerless') or el?'user_id') then raise exception 'Leaked row or owner'; end if;
 n:=public.rpc_notification_mark_read(auth.uid(),'r07-a-1');
 if n->>'read' is distinct from 'true' then raise exception 'Owner read failed'; end if;
 if public.rpc_notification_mark_read(auth.uid(),'r07-a-1') is distinct from n then raise exception 'Replay failed'; end if;
 if public.rpc_notification_mark_read(auth.uid(),'r07-b') is not null or public.rpc_notification_mark_read(auth.uid(),'r07-missing') is not null then raise exception 'False mark-read success'; end if;
 begin perform public.rpc_notification_mark_read('22222222-2222-2222-2222-222222222222','r07-a-2'); raise exception 'Wrong actor accepted'; exception when insufficient_privilege then null; end;
 begin perform public.rpc_notification_inbox('22222222-2222-2222-2222-222222222222'); raise exception 'Wrong actor read accepted'; exception when insufficient_privilege then null; end;
 if has_table_privilege('authenticated','public.notifications','insert') or has_column_privilege('authenticated','public.notifications','user_id','update') then raise exception 'Client notification writer'; end if;
end $$;
select set_config('request.jwt.claim.sub','22222222-2222-2222-2222-222222222222',true);
do $$ begin
 if public.rpc_notification_mark_read(auth.uid(),'r07-a-2') is not null then raise exception 'Cross-account read'; end if;
 if public.rpc_notification_mark_read(auth.uid(),'r07-b')->>'read' is distinct from 'true' then raise exception 'B read failed'; end if;
end $$;
reset role;
do $$ begin
 if has_function_privilege('anon','public.rpc_notification_inbox(uuid)','execute') or has_function_privilege('anon','public.rpc_notification_mark_read(uuid,text)','execute') then raise exception 'Guest RPC permissions'; end if;
end $$;
rollback;
