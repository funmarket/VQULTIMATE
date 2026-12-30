-- Undo H4 schema controls only. Do not delete announcements, aliases or audits.
begin;
drop trigger validate_drift_alias_handle on public.drift_aliases;
drop function safety.validate_drift_alias_handle();
alter publication supabase_realtime drop table public.drift_rooms;
alter policy moderation_add on public.drift_moderation_actions
  with check (moderator_user_id = any((select public.vq_my_ids())::text[])
    and (action_type='report' or public.vq_can_moderate(room_id)));
grant update(pinned_announcement) on public.drift_rooms to authenticated;
drop function public.rpc_drift_set_announcement(text,text,text);
commit;
