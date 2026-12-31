-- R08: D02 owns the transactional profile edit; no existing records are rewritten.
begin;
create function public.rpc_save_profile(p_actor uuid,p_profile_id text,p_edits jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare p public.profiles; q public.profile_preferences; v_profile text; avatar_path text;
begin
 if auth.uid() is null or p_actor is distinct from auth.uid() then raise exception 'Account changed' using errcode='42501';end if;
 -- Match the existing D01 canonical resolution order, including verified legacy links.
 select id into v_profile from public.profiles where id=any(public.vq_my_ids())
 order by case when id='usr_'||p_actor::text then 0 when id=p_actor::text then 1 else 2 end limit 1;
 if v_profile is null or v_profile is distinct from p_profile_id then raise exception 'Profile unavailable' using errcode='42501';end if;
 if p_edits is null or jsonb_typeof(p_edits)<>'object' or exists(
   select 1 from jsonb_each(p_edits) e where
   e.key not in ('display_name','bio','city','interests','languages','photo_url','telegram_handle','x_handle','preferred_contact_method','cozy_diary_mode','avatar_path')
   or jsonb_typeof(e.value) is distinct from case when e.key in ('interests','languages') then 'array'
     when e.key='cozy_diary_mode' then 'boolean' else 'string' end
 ) then raise exception 'Invalid profile fields' using errcode='22023';end if;
 select * into p from public.profiles where id=v_profile for update;
 if not found then raise exception 'Profile unavailable' using errcode='42501';end if;
 insert into public.profile_preferences(profile_id) values(v_profile) on conflict(profile_id) do nothing;
 select * into q from public.profile_preferences where profile_id=v_profile for update;
 p:=jsonb_populate_record(p,p_edits);
 q:=jsonb_populate_record(q,p_edits);
 if p_edits?'display_name' then p.display_name:=btrim(p.display_name); if length(p.display_name) not between 1 and 80 then raise exception 'Display name must be 1–80 characters' using errcode='22023';end if;end if;
 if p_edits?'bio' then if length(p.bio)>280 then raise exception 'Bio is too long' using errcode='22023';end if;p.bio:=btrim(p.bio);end if;
 if p_edits?'city' then if length(p.city)>100 then raise exception 'City is too long' using errcode='22023';end if;p.city:=btrim(p.city);end if;
 if p_edits?'interests' then
   if cardinality(p.interests)>30 or exists(select 1 from unnest(p.interests) t where t is null or length(btrim(t)) not between 1 and 60) or exists(select 1 from jsonb_array_elements(p_edits->'interests') e where jsonb_typeof(e)<>'string') then raise exception 'Invalid interests' using errcode='22023';end if;
   select coalesce(array_agg(v order by first_pos),'{}'::text[]) into p.interests from (select lower(btrim(t)) v,min(pos) first_pos from unnest(p.interests) with ordinality x(t,pos) group by lower(btrim(t))) u;
 end if;
 if p_edits?'languages' and exists(select 1 from jsonb_array_elements(p_edits->'languages') e where jsonb_typeof(e)<>'string') then raise exception 'Invalid languages' using errcode='22023';end if;
 if p_edits?'telegram_handle' then q.telegram_handle:=btrim(q.telegram_handle);end if;
 if p_edits?'x_handle' then q.x_handle:=btrim(q.x_handle);end if;
 if length(q.telegram_handle)>64 or length(q.x_handle)>64 or q.preferred_contact_method not in ('none','telegram','x','email') then raise exception 'Invalid contact preference' using errcode='22023';end if;
 if q.cozy_diary_mode and (not length(btrim(p.bio))>0 or not length(btrim(p.city))>0 or not (length(q.telegram_handle)>0 or length(q.x_handle)>0)) then raise exception 'Cozy Diary Mode requires bio, city and a contact handle' using errcode='22023';end if;
 if p_edits?'photo_url' then p.photo_url:=btrim(p.photo_url);end if;
 if p_edits?'avatar_path' then
   avatar_path:=p_edits->>'avatar_path';
   if split_part(avatar_path,'/',1)<>p_actor::text or not (p_edits?'photo_url')
      or right(p.photo_url,length('/storage/v1/object/public/avatars/'||avatar_path))<>('/storage/v1/object/public/avatars/'||avatar_path) then
      raise exception 'Invalid avatar attachment' using errcode='42501';end if;
   perform 1 from storage.objects where bucket_id='avatars' and name=avatar_path for share;
   if not found then raise exception 'Avatar upload unavailable' using errcode='22023';end if;
 end if;
 update public.profiles set display_name=p.display_name,bio=p.bio,city=p.city,interests=p.interests,languages=p.languages,photo_url=p.photo_url where id=v_profile returning * into p;
 if not found then raise exception 'Profile save failed' using errcode='P0002';end if;
 update public.profile_preferences set telegram_handle=q.telegram_handle,x_handle=q.x_handle,preferred_contact_method=q.preferred_contact_method,cozy_diary_mode=q.cozy_diary_mode where profile_id=v_profile returning * into q;
 if not found then raise exception 'Preference save failed' using errcode='P0002';end if;
 return jsonb_build_object('profile',jsonb_build_object('id',p.id,'handle',p.handle,'display_name',p.display_name,'photo_url',p.photo_url,'bio',p.bio,'city',p.city,'interests',p.interests,'languages',p.languages,'account_type',p.account_type,'streaks',p.streaks,'created_at',p.created_at),
   'preferences',jsonb_build_object('telegram_handle',q.telegram_handle,'x_handle',q.x_handle,'preferred_contact_method',q.preferred_contact_method,'cozy_diary_mode',q.cozy_diary_mode),
   'admin',public.vq_is_platform_admin());
end $$;
revoke all on function public.rpc_save_profile(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.rpc_save_profile(uuid,text,jsonb) to authenticated;
-- Only D02 may mutate the edit-owned fields. Other existing profile/settings fields keep their grants.
-- Old tabs cannot partially write profile fields before a private preference failure.
revoke update(display_name,bio,city,interests,languages,photo_url) on public.profiles from authenticated;
revoke insert on public.profile_preferences from authenticated;
grant insert(profile_id,locale,theme,privacy,notifications,accessibility,polar_romance_opt_in) on public.profile_preferences to authenticated;
revoke update(telegram_handle,x_handle,preferred_contact_method,cozy_diary_mode) on public.profile_preferences from authenticated;
-- Storage API compensation may delete only this user's unattached avatar object.
create policy r08_delete_unattached_avatar on storage.objects for delete to authenticated
 using(bucket_id='avatars' and (storage.foldername(name))[1]=auth.uid()::text and not exists(
 select 1 from public.profiles p where right(p.photo_url,length('/storage/v1/object/public/avatars/'||name))='/storage/v1/object/public/avatars/'||name));
commit;
