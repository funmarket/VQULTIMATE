-- R06: D05 venue truth and the two existing gathering owners. No data rewrite.
begin;
create function public.vq_gathering_venues(p_place_ids text[])
returns table(place_id text, name text, address text, category text, lat double precision, lng double precision)
language sql stable security definer set search_path='' as $$
 select p.id::text,p.name,p.address,p.category,p.lat,p.lng
 from public.places p join (select distinct unnest(p_place_ids[1:200]) id) ids on p.id::text=ids.id
 where p.hidden_at is null and p.lat between -90 and 90 and p.lng between -180 and 180
$$;
revoke all on function public.vq_gathering_venues(text[]) from public,anon,authenticated;
grant execute on function public.vq_gathering_venues(text[]) to anon,authenticated;

-- A selected place is authoritative, even for older creation clients. An explicit unlinked
-- Flash public point is permitted; a Meetup must reference a real visible place.
create function private.r06_gathering_venue() returns trigger
language plpgsql security definer set search_path='' as $$
declare p public.places;
begin
 if auth.uid() is null then return new;end if;
 if new.place_id is not null then
   select * into p from public.places where id::text=new.place_id and hidden_at is null for share;
   if not found then raise exception 'Venue unavailable' using errcode='22023';end if;
   new.lat:=p.lat;new.lng:=p.lng;
   if tg_table_name='place_meetups' then
     new.place_title:=p.name;new.place_address:=p.address;new.place_category:=p.category;
   else new.venue_name:=p.name;new.address:=p.address;end if;
 elsif tg_table_name='place_meetups' then
   raise exception 'Select a venue' using errcode='22023';
 end if;
 if new.lat is null or new.lng is null or not (new.lat between -90 and 90) or not (new.lng between -180 and 180) then
   raise exception 'Select a valid public venue point' using errcode='22023';
 end if;
 return new;
end $$;
revoke all on function private.r06_gathering_venue() from public,anon,authenticated;
create trigger r06_venue before insert on public.place_meetups for each row execute function private.r06_gathering_venue();
create trigger r06_venue before insert on public.vibe_flash_events for each row execute function private.r06_gathering_venue();

-- Hide a moderated venue from gathering discovery as well; don't leak saved coordinates via old readers.
-- Unknown old place IDs remain readable as gatherings with no usable venue projection.
create function private.r06_gathering_place_visible(p_id text) returns boolean
language sql stable security definer set search_path='' as $$
 select not exists(select 1 from public.places p where p.id::text=p_id and p.hidden_at is not null)
$$;
revoke all on function private.r06_gathering_place_visible(text) from public,anon,authenticated;
grant execute on function private.r06_gathering_place_visible(text) to anon,authenticated;
create policy r06_meetup_visible_venue on public.place_meetups as restrictive for select to anon,authenticated
 using(private.r06_gathering_place_visible(place_id));
create policy r06_flash_visible_venue on public.vibe_flash_events as restrictive for select to anon,authenticated
 using(private.r06_gathering_place_visible(place_id));

-- Host edits of capacity cannot invalidate already allocated seats.
create function private.r06_gathering_terms() returns trigger
language plpgsql security definer set search_path='' as $$
declare seats integer;
begin
 if auth.uid() is null then return new;end if;
 if tg_table_name='place_meetups' then seats:=cardinality(new.attendee_ids);
 else seats:=cardinality(new.going_ids);end if;
 if tg_op='INSERT' then
   if tg_table_name='place_meetups' then
     if seats>1 or array_position(new.attendee_ids,null) is not null then
       raise exception 'Invalid initial Meetup attendance' using errcode='22023';end if;
   elsif seats+cardinality(new.interested_ids)>1 or array_position(new.going_ids,null) is not null or array_position(new.interested_ids,null) is not null then
     raise exception 'Invalid initial Flash RSVP' using errcode='22023';
   end if;
 end if;
 if new.max_capacity<greatest(1,seats) or new.expires_at<=new.starts_at
    or (tg_op='INSERT' and new.expires_at<=clock_timestamp()) then
   raise exception 'Invalid gathering capacity or schedule' using errcode='22023';
 end if;
 return new;
end $$;
revoke all on function private.r06_gathering_terms() from public,anon,authenticated;
create trigger r06_terms before insert or update of max_capacity,starts_at,expires_at on public.place_meetups for each row execute function private.r06_gathering_terms();
create trigger r06_terms before insert or update of max_capacity,starts_at,expires_at on public.vibe_flash_events for each row execute function private.r06_gathering_terms();

create function private.r06_new_rsvp_allowed(p_host uuid,p_place text,p_expiry timestamptz) returns boolean
language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or p_expiry<=clock_timestamp() or safety.blocked_pair(auth.uid()::text,p_host::text)
   or exists(select 1 from public.account_safety where auth_user_id in(auth.uid(),p_host) and suspended_until>clock_timestamp()) then return false;end if;
 if p_place is not null then
   perform 1 from public.places where id::text=p_place and hidden_at is null for share;
   if not found then return false;end if;
 end if;
 -- The venue lock can also wait. Evaluate the actual server time again.
 return p_expiry>clock_timestamp();
end $$;
revoke all on function private.r06_new_rsvp_allowed(uuid,text,timestamptz) from public,anon,authenticated;

-- One canonical writer per table. Meetup requires explicit intent; legacy Flash still identifies its mode.
create function private.r06_meetup_rsvp(p_id uuid,p_actor uuid,p_desired boolean) returns jsonb
language plpgsql security definer set search_path='' as $$
declare v public.place_meetups; host uuid; attending boolean; desired boolean; ids uuid[];
begin
 if auth.uid() is null or p_actor is distinct from auth.uid() then raise exception 'Account changed' using errcode='42501';end if;
 select host_user_id into host from public.place_meetups where id=p_id;
 if not found then return jsonb_build_object('success',false,'error','Meetup unavailable');end if;
 if host<>p_actor then perform safety.drift_pair_lock(host::text,p_actor::text);end if;
 select * into v from public.place_meetups where id=p_id for update;
 if not found then return jsonb_build_object('success',false,'error','Meetup unavailable');end if;
 attending:=p_actor=any(v.attendee_ids); desired:=p_desired;
 if desired is null then raise exception 'Explicit attendance required' using errcode='22023';end if;
 if desired and (safety.blocked_pair(p_actor::text,v.host_user_id::text) or not private.r06_gathering_place_visible(v.place_id)) then
   return jsonb_build_object('success',false,'error','Meetup unavailable');
 end if;
 if desired and not attending then
   if not private.r06_new_rsvp_allowed(v.host_user_id,v.place_id,v.expires_at) then
     return jsonb_build_object('success',false,'error','Meetup is unavailable or expired');end if;
   if cardinality(v.attendee_ids)>=v.max_capacity then return jsonb_build_object('success',false,'error','Meetup is at full capacity');end if;
 elsif not attending and not desired and (safety.blocked_pair(p_actor::text,v.host_user_id::text) or not private.r06_gathering_place_visible(v.place_id)) then
   return jsonb_build_object('success',false,'error','Meetup unavailable');
 end if;
 if attending is distinct from desired then
   ids:=case when desired then array_append(v.attendee_ids,p_actor) else array_remove(v.attendee_ids,p_actor) end;
   update public.place_meetups set attendee_ids=ids where id=p_id returning * into v;
 end if;
 return jsonb_build_object('success',true,'is_attending',p_actor=any(v.attendee_ids),'attendee_count',cardinality(v.attendee_ids));
end $$;
create function private.r06_flash_rsvp(p_id uuid,p_actor uuid,p_desired text,p_legacy_mode text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare v public.vibe_flash_events; host uuid; current_status text; desired text; gi uuid[]; ii uuid[];
begin
 if auth.uid() is null or p_actor is distinct from auth.uid() then raise exception 'Account changed' using errcode='42501';end if;
 select creator_id into host from public.vibe_flash_events where id=p_id;
 if not found then return jsonb_build_object('success',false,'error','Flash unavailable');end if;
 if host<>p_actor then perform safety.drift_pair_lock(host::text,p_actor::text);end if;
 select * into v from public.vibe_flash_events where id=p_id for update;
 if not found then return jsonb_build_object('success',false,'error','Flash unavailable');end if;
 current_status:=case when p_actor=any(v.going_ids) then 'going' when p_actor=any(v.interested_ids) then 'interested' else 'none' end;
 desired:=coalesce(p_desired,case when p_legacy_mode=current_status then 'none' else p_legacy_mode end);
 if desired is null or desired not in('going','interested','none') then return jsonb_build_object('success',false,'error','Invalid RSVP');end if;
 if desired<>'none' and (safety.blocked_pair(p_actor::text,v.creator_id::text) or not private.r06_gathering_place_visible(v.place_id)) then
   return jsonb_build_object('success',false,'error','Flash unavailable');
 end if;
 if desired<>'none' and desired<>current_status then
   if not private.r06_new_rsvp_allowed(v.creator_id,v.place_id,v.expires_at) then return jsonb_build_object('success',false,'error','Flash is unavailable or expired');end if;
   if desired='going' and cardinality(v.going_ids)>=v.max_capacity then return jsonb_build_object('success',false,'error','Flash is at full capacity');end if;
 elsif current_status='none' and desired='none' and (safety.blocked_pair(p_actor::text,v.creator_id::text) or not private.r06_gathering_place_visible(v.place_id)) then
   return jsonb_build_object('success',false,'error','Flash unavailable');
 end if;
 if desired<>current_status then
   gi:=array_remove(v.going_ids,p_actor);ii:=array_remove(v.interested_ids,p_actor);
   if desired='going' then gi:=array_append(gi,p_actor);elsif desired='interested' then ii:=array_append(ii,p_actor);end if;
   update public.vibe_flash_events set going_ids=gi,interested_ids=ii where id=p_id returning * into v;
 end if;
 return jsonb_build_object('success',true,'status',desired,'going_count',cardinality(v.going_ids),'interested_count',cardinality(v.interested_ids));
end $$;
revoke all on function private.r06_meetup_rsvp(uuid,uuid,boolean),private.r06_flash_rsvp(uuid,uuid,text,text) from public,anon,authenticated;
create function public.rpc_set_meetup_rsvp(p_meetup_id uuid,p_actor uuid,p_attending boolean) returns jsonb
language plpgsql security definer set search_path='' as $$
begin
 if p_attending is null then raise exception 'Explicit attendance required' using errcode='22023';end if;
 return private.r06_meetup_rsvp(p_meetup_id,p_actor,p_attending);
end $$;
create function public.rpc_set_vibe_flash_rsvp(p_flash_id uuid,p_actor uuid,p_status text) returns jsonb
language plpgsql security definer set search_path='' as $$
begin
 if p_status is null or p_status not in('going','interested','none') then raise exception 'Explicit RSVP required' using errcode='22023';end if;
 return private.r06_flash_rsvp(p_flash_id,p_actor,p_status,null);
end $$;
create or replace function public.rpc_toggle_meetup_rsvp(p_meetup_id uuid) returns jsonb
language sql security definer set search_path='' as $$
 -- R05 clients send exactly the same UUID-only call for Interested and Join/Leave.
 -- Never infer intent or change attendance until the client sends an explicit command.
 select jsonb_build_object('success',false,'error','Please refresh the app to join or leave a Meetup.')
$$;
create or replace function public.rpc_toggle_vibe_flash_rsvp(p_flash_id uuid,p_mode text) returns jsonb
language plpgsql security definer set search_path='' as $$
begin
 if p_mode is null or p_mode not in('going','interested') then return jsonb_build_object('success',false,'error','Unknown choice');end if;
 return private.r06_flash_rsvp(p_flash_id,auth.uid(),null,p_mode);
end $$;
revoke all on function public.rpc_set_meetup_rsvp(uuid,uuid,boolean),public.rpc_set_vibe_flash_rsvp(uuid,uuid,text),public.rpc_toggle_meetup_rsvp(uuid),public.rpc_toggle_vibe_flash_rsvp(uuid,text) from public,anon,authenticated;
grant execute on function public.rpc_set_meetup_rsvp(uuid,uuid,boolean),public.rpc_set_vibe_flash_rsvp(uuid,uuid,text),public.rpc_toggle_meetup_rsvp(uuid),public.rpc_toggle_vibe_flash_rsvp(uuid,text) to authenticated;
commit;
