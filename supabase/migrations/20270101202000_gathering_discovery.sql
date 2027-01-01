-- D11 keyset discovery; no new store, permission model, or writer.
begin;
create function public.e01_list_events_page(p_place_id text default null,p_phase text default 'live',
 p_after_start timestamptz default null,p_after_id uuid default null)
returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare v_now timestamptz:=clock_timestamp(); result jsonb;
begin
 if p_phase is null or p_phase not in ('live','upcoming','featured') or (p_after_start is null)<>(p_after_id is null)
 then raise exception 'Invalid event page' using errcode='22023';end if;
 select coalesce(jsonb_agg(private.e01_event_projection(x.id) order by x.starts_at,x.id),'[]'::jsonb) into result
 from (select e.id,e.starts_at from public.flash_events e
 where e.kind='official' and e.hidden_at is null and e.cancelled_at is null and e.ends_at>v_now
 and private.e01_visible(e.place_id,e.created_by)
 and (p_place_id is null or e.place_id=p_place_id)
 and (case p_phase when 'live' then e.starts_at<=v_now when 'upcoming' then e.starts_at>v_now else e.featured_alert end)
 and (p_after_start is null or (e.starts_at,e.id)>(p_after_start,p_after_id))
 order by e.starts_at,e.id limit 31) x;
 return result;
end $$;
revoke all on function public.e01_list_events_page(text,text,timestamptz,uuid) from public,anon,authenticated;
grant execute on function public.e01_list_events_page(text,text,timestamptz,uuid) to anon,authenticated;
commit;
