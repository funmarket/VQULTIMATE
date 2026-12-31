-- R07: actor-bound notification read model and idempotent mark-read.
-- These invoker RPCs keep the existing table RLS and column grants authoritative.
begin;
create function public.rpc_notification_inbox(p_actor uuid)
returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare v_ids text[];
begin
 if auth.uid() is null or p_actor is distinct from auth.uid() then
   raise exception 'Account changed' using errcode='42501';
 end if;
 v_ids := public.vq_my_ids();
 return jsonb_build_object(
   'owner_ids',to_jsonb(v_ids),
   'items',coalesce((select jsonb_agg(to_jsonb(n) - 'user_id' order by n.created_at desc,n.id desc)
     from (select id,title,message,type,read,action_label,action_url,created_at,user_id
           from public.notifications where user_id=any(v_ids)
           order by created_at desc,id desc limit 50) n),'[]'::jsonb),
   'unread_count',(select count(*) from public.notifications where user_id=any(v_ids)
     and read is not true and type is distinct from 'dm_request'));
end $$;
revoke execute on function public.rpc_notification_inbox(uuid) from public,anon;
grant execute on function public.rpc_notification_inbox(uuid) to authenticated;

create function public.rpc_notification_mark_read(p_actor uuid,p_id text)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare n public.notifications%rowtype;
begin
 if auth.uid() is null or p_actor is distinct from auth.uid() then
   raise exception 'Account changed' using errcode='42501';
 end if;
 update public.notifications set read=true where id=p_id and user_id=any(public.vq_my_ids())
 returning * into n;
 if not found then return null; end if;
 return to_jsonb(n)-'user_id';
end $$;
revoke execute on function public.rpc_notification_mark_read(uuid,text) from public,anon;
grant execute on function public.rpc_notification_mark_read(uuid,text) to authenticated;
commit;
