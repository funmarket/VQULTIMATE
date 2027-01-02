\set ON_ERROR_STOP on
begin;
insert into auth.users(id,raw_user_meta_data) values
('a5100000-0000-4000-8000-000000000001','{"handle":"sv01author"}'),
('a5100000-0000-4000-8000-000000000002','{"handle":"sv01other"}'),
('a5100000-0000-4000-8000-000000000003','{"handle":"sv01admin"}');
insert into public.profiles(id,handle,display_name,account_type)
select 'usr_'||id::text,raw_user_meta_data->>'handle',raw_user_meta_data->>'handle','vibe'
from auth.users where id::text like 'a5100000-%' on conflict(id) do nothing;
insert into public.account_safety(auth_user_id,adult_confirmed_at)
select id,clock_timestamp() from auth.users where id::text like 'a5100000-%' on conflict(auth_user_id) do nothing;
insert into public.vq_admin_assignments(auth_user_id,profile_id,role,grant_reason)
values('a5100000-0000-4000-8000-000000000003','usr_a5100000-0000-4000-8000-000000000003','platform_admin','isolated SV01 fixture');
do $$begin
 assert not has_table_privilege('anon','private.sv01_suggestions','SELECT');
 assert not has_table_privilege('authenticated','private.sv01_suggestions','SELECT');
 assert not has_table_privilege('authenticated','private.sv01_suggestions','INSERT');
 assert not has_table_privilege('authenticated','private.sv01_suggestions','UPDATE');
 assert not has_function_privilege('anon','public.sv01_submit(uuid,uuid,text,text,text)','EXECUTE');
 assert not has_function_privilege('anon','public.sv01_list_own(uuid,timestamptz,uuid)','EXECUTE');
 assert not has_function_privilege('anon','public.sv01_get_own(uuid,uuid)','EXECUTE');
 assert not has_function_privilege('anon','public.sv01_review_queue(uuid,timestamptz,uuid)','EXECUTE');
 assert not has_function_privilege('anon','public.sv01_review(uuid,uuid,text)','EXECUTE');
 assert not has_function_privilege('service_role','public.sv01_review(uuid,uuid,text)','EXECUTE');
end $$;
set local role authenticated;
set local request.jwt.claim.sub='a5100000-0000-4000-8000-000000000001';
do $$ declare a uuid:=auth.uid();i uuid:='a5100000-0000-4000-8000-000000000011';r jsonb;
begin
 r:=public.sv01_submit(a,i,'place',E' \tA quiet museum\n ',E'  Local culture and public access. \n');
 assert r->>'title'='A quiet museum' and r->>'details'='Local culture and public access.';
 assert r->>'category'='place' and r->>'status'='pending' and r->>'reviewed_at' is null;
 assert (r->>'id')::uuid<>i and not (r ? 'actor') and not (r ? 'reviewed_by');
 assert r=public.sv01_submit(a,i,'place','A quiet museum','Local culture and public access.');
 assert r=public.sv01_get_own(a,i) and public.sv01_list_own(a)=jsonb_build_array(r);
 begin perform public.sv01_submit(a,i,'place','Different title','Local culture and public access.');
  raise exception 'Changed retry accepted';exception when invalid_parameter_value then null;end;
 begin perform public.sv01_submit(a,gen_random_uuid(),'invalid','Invalid category','Local culture and public access.');
  raise exception 'Bad category accepted';exception when invalid_parameter_value then null;end;
 begin perform public.sv01_submit(a,gen_random_uuid(),'vibe','x','Local culture and public access.');
  raise exception 'Short title accepted';exception when invalid_parameter_value then null;end;
 begin perform public.sv01_submit(a,gen_random_uuid(),'event',repeat('x',121),'Local culture and public access.');
  raise exception 'Long title accepted';exception when invalid_parameter_value then null;end;
 begin perform public.sv01_submit(a,gen_random_uuid(),'event','Real event','short');
  raise exception 'Short details accepted';exception when invalid_parameter_value then null;end;
 begin perform public.sv01_submit(a,gen_random_uuid(),'event','Real event',repeat('y',1001));
  raise exception 'Long details accepted';exception when invalid_parameter_value then null;end;
 begin perform public.sv01_submit(a,null,'event','Real event','Local culture and public access.');
  raise exception 'Null intent accepted';exception when invalid_parameter_value then null;end;
 begin perform public.sv01_get_own(gen_random_uuid(),i);raise exception 'Wrong actor read';exception when insufficient_privilege then null;end;
 begin perform public.sv01_review_queue(a);raise exception 'Non-admin queue access';exception when insufficient_privilege then null;end;
 begin perform public.sv01_review(a,(r->>'id')::uuid,'reviewed');raise exception 'Non-admin reviewed';exception when insufficient_privilege then null;end;
 begin perform public.sv01_list_own(a,clock_timestamp(),null);raise exception 'Partial cursor accepted';exception when invalid_parameter_value then null;end;
end $$;
set local request.jwt.claim.sub='a5100000-0000-4000-8000-000000000002';
do $$ declare a uuid:=auth.uid();i uuid:='a5100000-0000-4000-8000-000000000011';r jsonb;begin
 assert public.sv01_get_own(a,i) is null and public.sv01_list_own(a)='[]'::jsonb;
 begin perform public.sv01_list_own('a5100000-0000-4000-8000-000000000001');raise exception 'Cross-account list';exception when insufficient_privilege then null;end;
 r:=public.sv01_submit(a,i,'vibe','Other author','Private details from another account.');
 assert r->>'title'='Other author' and jsonb_array_length(public.sv01_list_own(a))=1;
end $$;
reset role;
set local request.jwt.claim.sub='';
-- Old receipts count in history but not the rolling submission budget.
insert into private.sv01_suggestions(actor,intent_id,category,title,details,created_at)
select 'a5100000-0000-4000-8000-000000000001',gen_random_uuid(),'place',
 'Older private idea '||i,'Private fixture details',clock_timestamp()-interval '2 days'
from generate_series(1,25) i;
update public.account_safety set suspended_until=clock_timestamp()+interval '1 hour' where auth_user_id='a5100000-0000-4000-8000-000000000001';
set local role authenticated;
set local request.jwt.claim.sub='a5100000-0000-4000-8000-000000000001';
do $$ declare a uuid:=auth.uid();i uuid:='a5100000-0000-4000-8000-000000000011';begin
 begin perform public.sv01_submit(a,gen_random_uuid(),'vibe','Suspended write','Private details from suspended author.');
   raise exception 'Suspension bypass';exception when insufficient_privilege then null;end;
 assert public.sv01_submit(a,i,'place','A quiet museum','Local culture and public access.')=public.sv01_get_own(a,i);
end $$;
reset role;
set local request.jwt.claim.sub='';
update public.account_safety set suspended_until=null where auth_user_id='a5100000-0000-4000-8000-000000000001';
set local role authenticated;
set local request.jwt.claim.sub='a5100000-0000-4000-8000-000000000001';
do $$ declare a uuid:=auth.uid();i uuid:='a5100000-0000-4000-8000-000000000011';first jsonb;second jsonb;last jsonb;begin
 perform public.sv01_submit(a,gen_random_uuid(),'event','Daily idea '||j,'Valid private details') from generate_series(1,29) j;
 begin perform public.sv01_submit(a,gen_random_uuid(),'event','Outside budget','Private details exceed budget');
  raise exception using message='Budget bypass',errcode='XX000';exception when raise_exception then assert sqlerrm like 'You have sent many suggestions%';end;
 assert public.sv01_submit(a,i,'place','A quiet museum','Local culture and public access.')=public.sv01_get_own(a,i);
 first:=public.sv01_list_own(a);assert jsonb_array_length(first)=50;
 last:=first->49;second:=public.sv01_list_own(a,(last->>'created_at')::timestamptz,(last->>'id')::uuid);
 assert jsonb_array_length(second)=5;
 assert not exists(select 1 from jsonb_array_elements(first) x join jsonb_array_elements(second) y on x->>'id'=y->>'id');
 assert (first->0->>'created_at')::timestamptz>=(last->>'created_at')::timestamptz;
end $$;
set local request.jwt.claim.sub='a5100000-0000-4000-8000-000000000003';
do $$ declare a uuid:=auth.uid();r jsonb;first jsonb;second jsonb;last jsonb;current jsonb;v_id uuid;other_id uuid;begin
 first:=public.sv01_review_queue(a);assert jsonb_array_length(first)=50;
 last:=first->49;second:=public.sv01_review_queue(a,(last->>'created_at')::timestamptz,(last->>'id')::uuid);
 assert jsonb_array_length(second)=6;
 assert (first->0->>'created_at')::timestamptz<=(last->>'created_at')::timestamptz;
 assert not exists(select 1 from jsonb_array_elements(first) x join jsonb_array_elements(second) y on x->>'id'=y->>'id');
 select (x->>'id')::uuid into v_id from jsonb_array_elements(first||second) x where x->>'title'='A quiet museum';
 select (x->>'id')::uuid into other_id from jsonb_array_elements(first||second) x where x->>'title'='Other author';
 assert v_id is not null and other_id is not null;
 r:=public.sv01_review(a,v_id,'reviewed');
 assert r->>'status'='reviewed' and r->>'reviewed_at' is not null and not (r ? 'actor') and not (r ? 'reviewed_by');
 assert r=public.sv01_review(a,v_id,'reviewed');
 begin perform public.sv01_review(a,v_id,'dismissed');raise exception 'Terminal choice changed';exception when invalid_parameter_value then null;end;
 current:=public.sv01_review(a,other_id,'dismissed');
 assert current->>'status'='dismissed' and current->>'reviewed_at' is not null;
 assert not exists(select 1 from jsonb_array_elements(public.sv01_review_queue(a)) x where x->>'id' in(v_id::text,other_id::text));
end $$;
set local request.jwt.claim.sub='a5100000-0000-4000-8000-000000000001';
do $$ declare a uuid:=auth.uid();r jsonb;begin
 r:=public.sv01_get_own(a,'a5100000-0000-4000-8000-000000000011');
 assert r->>'status'='reviewed' and r->>'reviewed_at' is not null;
end $$;
reset role;
set local request.jwt.claim.sub='';
do $$begin
 assert not exists(select 1 from public.places where name='A quiet museum');
 assert not exists(select 1 from public.flash_events where title='A quiet museum');
 assert not exists(select 1 from public.place_meetups where title='A quiet museum');
 assert (select count(*) from private.sv01_suggestions where actor='a5100000-0000-4000-8000-000000000001')=55;
end $$;
-- Revoked platform moderator cannot continue reviewing. Their eventual auth
-- deletion anonymizes reviewer linkage without deleting another author's receipt.
update public.vq_admin_assignments set active=false where auth_user_id='a5100000-0000-4000-8000-000000000003';
set local role authenticated;
set local request.jwt.claim.sub='a5100000-0000-4000-8000-000000000003';
do $$begin
 begin perform public.sv01_review_queue(auth.uid());raise exception 'Revoked moderator accessed queue';exception when insufficient_privilege then null;end;
end $$;
reset role;
set local request.jwt.claim.sub='';
-- Canonical service transaction purges private content before external auth deletion.
select public.vq_erase_account('a5100000-0000-4000-8000-000000000002');
do $$begin
 assert exists(select 1 from auth.users where id='a5100000-0000-4000-8000-000000000002');
 assert not exists(select 1 from private.sv01_suggestions where actor='a5100000-0000-4000-8000-000000000002');
end $$;
set local role authenticated;
set local request.jwt.claim.sub='a5100000-0000-4000-8000-000000000002';
do $$begin
 assert public.sv01_get_own(auth.uid(),'a5100000-0000-4000-8000-000000000011') is null;
 begin perform public.sv01_submit(auth.uid(),gen_random_uuid(),'vibe','Erased profile write','Private details after canonical erasure');
  raise exception 'Erased profile recreated suggestion';exception when insufficient_privilege then null;end;
end $$;
reset role;
set local request.jwt.claim.sub='';
delete from public.vq_admin_assignments where auth_user_id='a5100000-0000-4000-8000-000000000003';
delete from auth.users where id='a5100000-0000-4000-8000-000000000003';
delete from auth.users where id='a5100000-0000-4000-8000-000000000002';
do $$begin
 assert exists(select 1 from private.sv01_suggestions where actor='a5100000-0000-4000-8000-000000000001' and title='A quiet museum' and status='reviewed' and reviewed_by is null);
 assert not exists(select 1 from private.sv01_suggestions where actor='a5100000-0000-4000-8000-000000000002');
end $$;
-- The independent auth FK path also purges an author's saved receipt history.
delete from auth.users where id='a5100000-0000-4000-8000-000000000001';
do $$begin
 assert not exists(select 1 from private.sv01_suggestions where actor='a5100000-0000-4000-8000-000000000001');
end $$;
rollback;
select 'SV01 private suggestions, author receipts, keyset pages, review and rate budget passed';
