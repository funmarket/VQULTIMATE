-- H3: final decisions cannot be rewritten by a recipient, and an unordered pair
-- may have only one pending request. Leave historical rows, reviews and deadlines intact.
-- Apply only with Product Owner approval. Rollback: supabase/rollback/handshake_decisions_and_pending_pair.sql
begin;

-- USING checks the old row. WITH CHECK still allows only active or declined.
alter policy hs_answer on public.handshakes
  using (status = 'pending' and guardian_id = any((select public.vq_my_ids())::text[]));

-- Derive a private-identity-safe pair fingerprint using the existing canonical
-- identity helper (auth id, usr_ id, linked legacy profile). Do not expose raw
-- canonical account ids or trust a client-provided key.
alter table public.handshakes add column pending_pair_key text;

create function safety.stamp_handshake_pending_pair() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  a text;
  b text;
begin
  if new.status is distinct from 'pending' then
    new.pending_pair_key := null;
    return new;
  end if;
  a := safety.key(new.user_id);
  b := safety.key(new.guardian_id);
  -- UUID capitalization is not a different account. Leave non-UUID legacy ids alone.
  if a ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then a := a::uuid::text; end if;
  if b ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then b := b::uuid::text; end if;
  if a is null or b is null or a = '' or b = '' or a = b then
    raise exception 'A Handshake requires two different people.' using errcode = '23514';
  end if;
  new.pending_pair_key := encode(sha256(convert_to(
    jsonb_build_array(least(a,b), greatest(a,b))::text, 'UTF8'
  )), 'hex');
  return new;
end $$;

revoke all on function safety.stamp_handshake_pending_pair() from public, anon, authenticated;

create trigger stamp_handshake_pending_pair
  before insert or update of user_id, guardian_id, status, pending_pair_key on public.handshakes
  for each row execute function safety.stamp_handshake_pending_pair();

-- The ALTER TABLE lock prevents concurrent writes during backfill. If historical
-- pending duplicates exist, index creation aborts the transaction; do not choose
-- a winner or silently change/delete anyone's request.
update public.handshakes set pending_pair_key = null where status = 'pending';

alter table public.handshakes add constraint handshakes_pending_pair_required
  check (status is distinct from 'pending' or pending_pair_key is not null);
create unique index handshakes_one_pending_pair
  on public.handshakes (pending_pair_key) where status = 'pending';
drop index public.handshakes_one_pending;

commit;
