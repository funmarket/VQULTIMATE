-- G01: a bounded, single-snapshot read for already loaded gathering history.
-- Preserve the deployed five-argument API for older clients; no duplicate read contract.
begin;
create function public.d14_read_gathering_window(
 p_actor uuid,p_kind text,p_id uuid,p_before_time timestamptz,p_before_id uuid,
 p_floor_time timestamptz,p_floor_id uuid,p_expand boolean
)
returns jsonb language plpgsql security definer set search_path='' as $$
declare access jsonb; msgs jsonb; more boolean;
begin
 access:=private.d14_gathering_access(p_actor,p_kind,p_id,true);
 if access is null then raise exception 'Gathering discussion unavailable' using errcode='42501';end if;
 if (p_before_time is null)<>(p_before_id is null)
 or (p_floor_time is null)<>(p_floor_id is null)
 or (p_before_time is not null and (p_floor_time is not null or p_expand))
 or p_expand is null then raise exception 'Invalid cursor' using errcode='22023';end if;
 insert into public.d14_gathering_signals(actor) values(p_actor) on conflict do nothing;
 -- Read all potentially displayed rows in one authorized statement. A stale
 -- client cursor is only a boundary, never a trusted list of message IDs.
 with candidates as materialized (
  select g as msg,g.created_at,g.id
  from private.d14_gathering_messages g
  where ((p_kind='activity' and g.activity_id=p_id) or (p_kind='event' and g.event_id=p_id))
  and g.hidden_at is null and g.sender::text<>all(safety.hidden_ids())
  and (p_before_time is null or (g.created_at,g.id)<(p_before_time,p_before_id))
  order by g.created_at desc,g.id desc
  limit (case when p_floor_time is null and not p_expand then 51 else 201 end)
 ), numbered as (
  select c.*,row_number() over(order by c.created_at desc,c.id desc) as rn from candidates c
 ), bounds as (
  select least(200,greatest(50,count(*) filter(where p_floor_time is not null and (c.created_at,c.id)>=(p_floor_time,p_floor_id)))
     +case when p_expand then 50 else 0 end) as n from candidates c
 )
 select coalesce(jsonb_agg(private.d14_gathering_projection(m.msg) order by m.created_at,m.id) filter(where m.rn<=bounds.n),'[]'::jsonb),
        coalesce(count(*)>max(bounds.n),false)
 into msgs,more from numbered m cross join bounds;
 return jsonb_build_object('can_post',(access->>'can_post')::boolean,'ends_at',access->>'ends_at','messages',msgs,'has_more',more);
end $$;
revoke all on function public.d14_read_gathering_window(uuid,text,uuid,timestamptz,uuid,timestamptz,uuid,boolean) from public,anon,authenticated;
grant execute on function public.d14_read_gathering_window(uuid,text,uuid,timestamptz,uuid,timestamptz,uuid,boolean) to authenticated;

create or replace function public.d14_read_gathering(p_actor uuid,p_kind text,p_id uuid,p_before_time timestamptz default null,p_before_id uuid default null)
returns jsonb language sql security definer set search_path='' as $$
 select public.d14_read_gathering_window(p_actor,p_kind,p_id,p_before_time,p_before_id,null,null,false)-'has_more'
$$;
commit;
