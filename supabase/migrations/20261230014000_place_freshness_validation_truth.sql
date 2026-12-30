-- Reconcile the pending Place Freshness feature with the canonical Vibe Validate results.
-- Release with 20261224190000_place_freshness.sql in one transaction on late-rollout databases.
drop function public.vq_place_freshness(text[]);
create function public.vq_place_freshness(p_place_ids text[])
returns table(place_id text, confirmed_at timestamptz, reported_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select p.id::text,
    (select max(v.created_at) from public.place_validations v
      where v.place_id = p.id::text and v.verdict = 'yes'),
    (select max(v.created_at) from public.place_validations v
      where v.place_id = p.id::text and v.verdict = 'no')
  from public.places p
  join (select distinct unnest(p_place_ids[1:200]) as id) ids on p.id::text = ids.id
  where p.hidden_at is null
$$;
revoke all on function public.vq_place_freshness(text[]) from public, anon, authenticated;
grant execute on function public.vq_place_freshness(text[]) to anon, authenticated;
create index if not exists place_validations_verdict_latest_idx
  on public.place_validations (place_id, verdict, created_at desc);

-- Hidden is an existing moderation decision, never a client-supplied publication field.
create policy "New places cannot be hidden" on public.places as restrictive for insert
  to authenticated with check (hidden_at is null);

-- Both the released and Karma-compatible validation RPCs write this same table.
-- Refuse a hidden listing at the canonical write, rolling back the whole transaction.
create function private.vq_visible_validation_place() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  perform 1 from public.places p where p.id::text = new.place_id and p.hidden_at is null for share;
  if not found then raise exception 'This place is not available.' using errcode='22023'; end if;
  return new;
end $$;
revoke all on function private.vq_visible_validation_place() from public, anon, authenticated;
create trigger vq_visible_validation_place before insert on public.place_validations
  for each row execute function private.vq_visible_validation_place();

-- Recent check-ins also project place names via SECURITY DEFINER. Respect moderation here.
create or replace function public.vq_recent_checkins()
returns table(id uuid, place_id text, place_name text, user_name text, user_avatar text, mine boolean, created_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select c.id, c.place_id, pl.name, pr.display_name, pr.photo_url, c.user_id = auth.uid(), c.created_at
  from public.place_checkins c
  join public.places pl on pl.id::text = c.place_id
  left join public.account_safety s on s.auth_user_id = c.user_id
  cross join lateral (select p.display_name, p.photo_url from public.profiles p
    where p.id = any(safety.id_forms(array[c.user_id::text])) order by (p.id = 'usr_'||c.user_id) limit 1) pr
  where pl.hidden_at is null and auth.uid() is not null and c.created_at > now() - interval '30 days'
    and (c.user_id = auth.uid() or (
      not coalesce(s.hide_checkins, false) and coalesce(s.suspended_until <= now(), true)
      -- Blocked either way, or muted by me.
      and not (c.user_id::text = any(safety.hidden_ids()))))
  order by c.created_at desc limit 20
$$;
