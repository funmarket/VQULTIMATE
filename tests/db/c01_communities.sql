\set ON_ERROR_STOP on
begin;
insert into auth.users(id,raw_user_meta_data) values
('c0100000-0000-4000-8000-000000000001','{"handle":"c01owner"}'),
('c0100000-0000-4000-8000-000000000002','{"handle":"c01member"}'),
('c0100000-0000-4000-8000-000000000003','{"handle":"c01other"}');
insert into public.profiles(id,handle,display_name,account_type)
select 'usr_'||id::text,raw_user_meta_data->>'handle',raw_user_meta_data->>'handle','vibe'
from auth.users where id::text like 'c0100000-%' on conflict(id) do nothing;
insert into public.account_safety(auth_user_id,adult_confirmed_at)
select id,clock_timestamp() from auth.users where id::text like 'c0100000-%' on conflict(auth_user_id) do nothing;
do $$begin
 assert exists(select 1 from public.community_members where id='c01_legacy_orphan_fixture' and membership_status is null);
 assert not has_table_privilege('authenticated','public.community_members','INSERT');
 assert not has_table_privilege('authenticated','public.community_members','SELECT');
 assert not has_table_privilege('anon','private.c01_communities','SELECT');
 assert not has_function_privilege('anon','public.c01_create(uuid,uuid,jsonb)','EXECUTE');
end $$;
set local role authenticated;
set local request.jwt.claim.sub='c0100000-0000-4000-8000-000000000001';
do $$declare a uuid:=auth.uid(); i uuid:='c0100000-0000-4000-8000-000000000011'; j jsonb;
 p jsonb:='{"name":"Local hikers","handle":"local_hikers","icon":"mountain","category":"Outdoors","theme":"Shared Moments","city":"Tunis","mission":"Walk together and discover new trails.","privacy":"private"}'; begin
 j:=public.c01_create(a,i,p);
 assert j->>'role'='owner' and j->>'membership'='active' and (j->>'member_count')::integer=1;
 assert public.c01_create(a,i,p)->>'id'=j->>'id';
 assert public.c01_detail(a,j->>'id')->>'id'=j->>'id';
 begin perform public.c01_create(a,i,p||'{"name":"Changed"}');raise exception 'changed replay accepted';exception when invalid_parameter_value then null;end;
 begin perform public.c01_create(a,gen_random_uuid(),p);raise exception 'duplicate handle accepted';exception when unique_violation then null;end;
 begin perform public.c01_member(a,j->>'id','leave');raise exception 'owner left';exception when invalid_parameter_value then null;end;
 perform set_config('c01.private_id',j->>'id',true);
 j:=public.c01_create(a,gen_random_uuid(),p||'{"name":"Public explorers","handle":"public_explorers","privacy":"public"}');
 perform set_config('c01.public_id',j->>'id',true);
end $$;
set local request.jwt.claim.sub='c0100000-0000-4000-8000-000000000002';
do $$declare a uuid:=auth.uid(); g text:=current_setting('c01.private_id'); p text:=current_setting('c01.public_id'); j jsonb;begin
 assert public.c01_detail(a,'old_demo_group') is null;
 assert public.c01_detail(a,g)->>'membership'='none';
 begin perform public.c01_detail('c0100000-0000-4000-8000-000000000001',g);raise exception 'wrong actor accepted';exception when insufficient_privilege then null;end;
 begin perform public.c01_roster(a,g,'',null);raise exception 'private roster exposed';exception when insufficient_privilege then null;end;
 j:=public.c01_member(a,g,'request');assert j->>'membership'='pending' and (j->>'member_count')::int=1;
 assert public.c01_member(a,g,'request')->>'membership'='pending';
 begin perform public.c01_member(a,g,'accept');raise exception 'self-approved';exception when invalid_parameter_value then null;end;
 j:=public.c01_member(a,p,'join');assert j->>'membership'='active' and (j->>'member_count')::int=2;
 assert (public.c01_member(a,p,'join')->>'member_count')::int=2;
 assert public.c01_member(a,p,'leave')->>'membership'='left';
 assert public.c01_member(a,p,'leave')->>'membership'='left';
end $$;
set local request.jwt.claim.sub='c0100000-0000-4000-8000-000000000001';
do $$declare a uuid:=auth.uid();g text:=current_setting('c01.private_id');m text;begin
 select x->>'ref' into m from jsonb_array_elements(public.c01_roster(a,g,'pending',null)) x where x->>'handle'='c01member';
 assert m is not null;
 perform public.c01_manage(a,g,'approve',m);
 assert (public.c01_detail(a,g)->>'member_count')::int=2;
 perform public.c01_manage(a,g,'invite','c01other');
end $$;
set local request.jwt.claim.sub='c0100000-0000-4000-8000-000000000003';
do $$declare a uuid:=auth.uid();g text:=current_setting('c01.private_id');begin
 assert public.c01_detail(a,g)->>'membership'='invited';
 assert public.c01_member(a,g,'accept')->>'membership'='active';
 assert jsonb_array_length(public.c01_roster(a,g,'active',null))=3;
 begin perform public.c01_manage(a,g,'close',null);raise exception 'nonowner closed';exception when insufficient_privilege then null;end;
end $$;
set local request.jwt.claim.sub='c0100000-0000-4000-8000-000000000001';
do $$declare a uuid:=auth.uid();g text:=current_setting('c01.private_id');m text;begin
 select x->>'ref' into m from jsonb_array_elements(public.c01_roster(a,g,'active',null)) x where x->>'handle'='c01other';
 perform public.c01_manage(a,g,'ban',m);
 assert (public.c01_detail(a,g)->>'member_count')::int=2;
end $$;
set local request.jwt.claim.sub='c0100000-0000-4000-8000-000000000003';
do $$declare a uuid:=auth.uid();g text:=current_setting('c01.private_id');begin
 assert public.c01_detail(a,g)->>'membership'='banned';
 begin perform public.c01_member(a,g,'request');raise exception 'banned request allowed';exception when insufficient_privilege then null;end;
 begin perform public.c01_roster(a,g,'active',null);raise exception 'banned roster';exception when insufficient_privilege then null;end;
end $$;
reset role;set local request.jwt.claim.sub='';
insert into public.user_blocks(blocker_id,blocked_key,kind) values('c0100000-0000-4000-8000-000000000001','c0100000-0000-4000-8000-000000000003','block');
set local role authenticated;set local request.jwt.claim.sub='c0100000-0000-4000-8000-000000000003';
do $$begin
 assert public.c01_detail(auth.uid(),current_setting('c01.public_id')) is null;
 begin perform public.c01_member(auth.uid(),current_setting('c01.public_id'),'join');raise exception 'block bypass';exception when insufficient_privilege then null;end;
end $$;
reset role;set local request.jwt.claim.sub='';
set local role anon;
do $$begin
 assert public.c01_detail(null,current_setting('c01.private_id'))->>'membership'='none';
 assert not (public.c01_detail(null,current_setting('c01.private_id')) ? 'owner_id');
 assert jsonb_array_length(public.c01_list(null,false,'','','','',null))>=2;
end $$;
reset role;
insert into public.vq_admin_assignments(auth_user_id,profile_id,role,grant_reason)
values('c0100000-0000-4000-8000-000000000003','usr_c0100000-0000-4000-8000-000000000003','platform_admin','isolated C01 fixture');
set local role authenticated;set local request.jwt.claim.sub='c0100000-0000-4000-8000-000000000002';
select public.rpc_report('community',current_setting('c01.public_id'),'spam','Isolated report test');
set local request.jwt.claim.sub='c0100000-0000-4000-8000-000000000003';
select public.rpc_moderate('community',current_setting('c01.public_id'),true,null,'Isolated moderation test');
reset role;set local request.jwt.claim.sub='';
do $$begin
 assert (select closed_at is not null from private.c01_communities where id=current_setting('c01.public_id'));
 assert exists(select 1 from public.reports where subject_type='community' and subject_id=current_setting('c01.public_id') and status='actioned');
end $$;
select public.vq_erase_account('c0100000-0000-4000-8000-000000000001');
do $$begin
 assert not exists(select 1 from private.c01_communities where owner_id='c0100000-0000-4000-8000-000000000001');
 assert (select closed_at is not null from private.c01_communities where id=current_setting('c01.private_id'));
end $$;
rollback;
