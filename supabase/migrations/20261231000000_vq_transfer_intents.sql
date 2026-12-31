-- R02: reuse the canonical ledger row as the durable transfer receipt.
-- No historical data rewrite, new balance source or Karma changes.
begin;
-- Existing account erasure removes names and original keys. Retain only a one-way,
-- sender-scoped retired key when the recipient is erased, so the surviving sender
-- cannot accidentally replay that already-debited intent to a new recipient.
create function safety.vq_retire_transfer_key() returns trigger
language plpgsql set search_path='' as $$
begin
 if old.type in ('transfer','tip') and old.from_user_id is not null and
    new.from_user_id=old.from_user_id and old.to_user_id is not null and new.to_user_id is null and
    left(old.idempotency_key,37)=old.from_user_id::text||':' and new.idempotency_key='erased-'||old.id then
   new.idempotency_key:='erased-intent:'||encode(sha256(convert_to(old.idempotency_key,'UTF8')),'hex');
 end if;
 return new;
end $$;
revoke execute on function safety.vq_retire_transfer_key() from public,anon,authenticated;
create trigger vq_retire_transfer_key before update of to_user_id,idempotency_key on public.vq_transactions
 for each row execute function safety.vq_retire_transfer_key();

create or replace function public.execute_vq_transfer(
 p_idempotency_key text, p_to_user_id uuid, p_amount numeric, p_type text, p_description text default null
) returns void language plpgsql security definer set search_path='' as $$
declare
 v_sender uuid := auth.uid();
 v_existing public.vq_transactions%rowtype;
 v_balance numeric;
begin
 if v_sender is null then raise exception 'Sign in to send VQ' using errcode='42501'; end if;
 if p_idempotency_key is null or left(p_idempotency_key,37) <> v_sender::text||':' or
    p_to_user_id is null or p_type is null or p_type not in ('tip','transfer') or
    p_amount is null or p_amount::text in ('NaN','Infinity','-Infinity') or p_amount <= 0 or
    p_amount > 99999999999999.9999 or p_amount <> round(p_amount,4) then
   raise exception 'Invalid transfer.' using errcode='P2003';
 end if;

 -- Serialize the intent, not the HTTP request. Replays precede balance and recipient eligibility.
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_idempotency_key, 0));
 select * into v_existing from public.vq_transactions where idempotency_key in (p_idempotency_key, 'erased-intent:'||encode(sha256(convert_to(p_idempotency_key,'UTF8')),'hex')) for share;
 if found then
   if v_existing.from_user_id is distinct from v_sender or v_existing.to_user_id is distinct from p_to_user_id or
      v_existing.amount is distinct from p_amount or v_existing.type is distinct from p_type or
      v_existing.description is distinct from p_description or v_existing.status <> 'completed' then
     raise exception 'This transfer identifier was already used for different details.' using errcode='P2001';
   end if;
   return;
 end if;

 if p_to_user_id=v_sender or not exists(select 1 from auth.users where id=p_to_user_id) then
   raise exception 'Invalid recipient.' using errcode='P2003';
 end if;
 -- Avoid provisioning a destination for an unfunded sender; writes rollback on refusal.
 if not exists(select 1 from public.vq_accounts where user_id=v_sender) then
   raise exception 'Insufficient available VQ balance.' using errcode='P2002';
 end if;
 insert into public.vq_accounts(user_id,available_balance,updated_at)
 values(p_to_user_id,0,now()) on conflict(user_id) do nothing;
 -- All wallet-to-wallet commands lock the same ordered pair, including reverse transfers.
 perform 1 from public.vq_accounts where user_id in(v_sender,p_to_user_id) order by user_id for update;
 select available_balance into v_balance from public.vq_accounts where user_id=v_sender;
 if v_balance is null or v_balance<p_amount then
   raise exception 'Insufficient available VQ balance.' using errcode='P2002';
 end if;
 if not exists(select 1 from public.vq_accounts where user_id=p_to_user_id) or
    not exists(select 1 from public.profiles where id=any(safety.id_forms(array[p_to_user_id::text]))) or
    not exists(select 1 from public.profiles where id=any(safety.id_forms(array[v_sender::text]))) then
   raise exception 'Invalid recipient.' using errcode='P2003';
 end if;
 update public.vq_accounts set available_balance=available_balance-p_amount,updated_at=now() where user_id=v_sender;
 update public.vq_accounts set available_balance=available_balance+p_amount,updated_at=now() where user_id=p_to_user_id;
 insert into public.vq_transactions(idempotency_key,from_user_id,to_user_id,amount,type,status,description,created_at)
 values(p_idempotency_key,v_sender,p_to_user_id,p_amount,p_type,'completed',p_description,now());
end $$;
revoke execute on function public.execute_vq_transfer(text,uuid,numeric,text,text) from public,anon,authenticated;

-- Private D20 command metadata only. Balances and successful receipts remain exclusively in vq_transactions.
create table safety.vq_intent_secret (
 singleton boolean primary key check(singleton),
 material bytea not null
);
insert into safety.vq_intent_secret values
 (true,decode(replace(gen_random_uuid()::text||gen_random_uuid()::text,'-',''),'hex'));
alter table safety.vq_intent_secret enable row level security;
revoke all on safety.vq_intent_secret from public,anon,authenticated;

-- Bind pgcrypto using its installed schema (local replay and Supabase use different schemas).
do $migration$
declare v_schema text;
begin
 select n.nspname into strict v_schema from pg_extension e join pg_namespace n on n.oid=e.extnamespace where e.extname='pgcrypto';
 execute format($definition$
   create function safety.vq_intent_digest(p_data text) returns text
   language sql stable security definer set search_path='' as $body$
    select encode(%I.hmac(convert_to(p_data,'UTF8'),material,'sha256'),'hex') from safety.vq_intent_secret where singleton
   $body$
 $definition$,v_schema);
end $migration$;
revoke execute on function safety.vq_intent_digest(text) from public,anon,authenticated;

create function safety.vq_recipient_reference(p_actor uuid,p_profile_id text,p_target uuid)
returns text language sql stable security definer set search_path='' as $$
 select case when p_actor is not null and p_profile_id is not null and p_target is not null
 then safety.vq_intent_digest(jsonb_build_array('recipient',p_actor,p_profile_id,p_target)::text) end
$$;
revoke execute on function safety.vq_recipient_reference(uuid,text,uuid) from public,anon,authenticated;

-- Record only definitive refusals, keyed by irreversible private digests. No second ledger, no note/identity storage.
create table safety.vq_transfer_refusals (
 intent_digest text primary key,
 payload_digest text not null,
 code text not null check(code in ('insufficient_balance','invalid_transfer','blocked','adult','suspended'))
);
alter table safety.vq_transfer_refusals enable row level security;
revoke all on safety.vq_transfer_refusals from public,anon,authenticated;

create function safety.vq_transfer_refusal(p_code text)
returns jsonb language sql immutable set search_path='' as $$
 select jsonb_build_object('success',false,'code',p_code,'error',case p_code
  when 'insufficient_balance' then 'Insufficient available VQ balance.'
  when 'invalid_transfer' then 'Invalid transfer or recipient.'
  when 'blocked' then 'You cannot contact this person.'
  when 'adult' then 'Confirm that you are 18 or older first.'
  when 'suspended' then 'Your account is suspended.'
  when 'retired_intent' then 'This transfer was already completed. Recipient details were removed; no additional VQ was sent.'
  else 'This transfer identifier was already used for different details.' end)
$$;
revoke execute on function safety.vq_transfer_refusal(text) from public,anon,authenticated;

create function safety.vq_send_confirmed(
 p_actor uuid,p_target uuid,p_amount numeric,p_type text,p_note text,p_key text,
 p_opaque boolean default false,p_profile_id text default null,p_recipient_ref text default null
) returns jsonb language plpgsql security definer set search_path='' as $$
declare
 v_key text; v_key_digest text; v_payload_digest text; v_receipt jsonb;
 v_note text:=left(p_note,200); v_target uuid:=p_target; v_resolved text;
 v_existing public.vq_transactions%rowtype;
 v_refusal safety.vq_transfer_refusals%rowtype;
 v_code text; v_hint text;
begin
 if auth.uid() is null or p_actor is distinct from auth.uid() then
   raise exception 'Account changed. Sign in again.' using errcode='42501';
 end if;
 if p_key is null or length(p_key) not between 1 and 200 then
   return safety.vq_transfer_refusal('invalid_transfer');
 end if;
 v_key:=p_actor::text||':'||p_key;
 -- Hold this lock outside the exception subtransaction: refuse, record and return atomically.
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_key,0));
 v_key_digest:=safety.vq_intent_digest(jsonb_build_array('intent',v_key)::text);
 v_payload_digest:=safety.vq_intent_digest(jsonb_build_array('payload',p_opaque,
   case when p_opaque then p_profile_id else p_target::text end,p_recipient_ref,trim_scale(p_amount),p_type,
   case when p_opaque then p_note else v_note end)::text);

 -- The existing canonical journal is the authoritative successful result. Retired records are terminal too.
 select * into v_existing from public.vq_transactions where idempotency_key in
  (v_key,'erased-intent:'||encode(sha256(convert_to(v_key,'UTF8')),'hex')) for share;
 if found then
   if v_existing.from_user_id is distinct from p_actor or v_existing.status <> 'completed' then
     return safety.vq_transfer_refusal('intent_conflict');
   end if;
   if v_existing.idempotency_key<>v_key then return safety.vq_transfer_refusal('retired_intent'); end if;
   if v_existing.amount is distinct from p_amount or v_existing.type is distinct from p_type or
      v_existing.description is distinct from (case when p_opaque then p_note else v_note end) or
      (p_opaque and (p_recipient_ref is null or p_recipient_ref is distinct from safety.vq_recipient_reference(p_actor,p_profile_id,v_existing.to_user_id))) or
      (not p_opaque and v_existing.to_user_id is distinct from p_target) then
     return safety.vq_transfer_refusal('intent_conflict');
   end if;
 else
   select * into v_refusal from safety.vq_transfer_refusals where intent_digest=v_key_digest;
   if found then
     if v_refusal.payload_digest<>v_payload_digest then return safety.vq_transfer_refusal('intent_conflict'); end if;
     return safety.vq_transfer_refusal(v_refusal.code);
   end if;
   begin
     if p_opaque then
       -- Resolve the original profile on the server and compare its actor-bound reference.
       if p_profile_id is null or p_recipient_ref is null or p_note is null or length(p_note)>200 or
          not exists(select 1 from public.profiles where id=p_profile_id) then
         raise exception 'Invalid transfer or recipient.' using errcode='P2003';
       end if;
       v_resolved:=safety.key(p_profile_id);
       if v_resolved is null or v_resolved !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
         raise exception 'Invalid recipient.' using errcode='P2003';
       end if;
       v_target:=v_resolved::uuid;
       if p_recipient_ref is distinct from safety.vq_recipient_reference(p_actor,p_profile_id,v_target) then
         raise exception 'Invalid recipient reference.' using errcode='P2003';
       end if;
     end if;
     perform public.execute_vq_transfer(v_key,v_target,p_amount,p_type,v_note);
   exception
     when sqlstate 'P2001' then return safety.vq_transfer_refusal('intent_conflict');
     when sqlstate 'P2002' then v_code:='insufficient_balance';
     when sqlstate 'P2003' then v_code:='invalid_transfer';
     when insufficient_privilege then
       get stacked diagnostics v_hint=pg_exception_hint;
       -- Preserve the legacy RPC's existing authorization errors; new intents record terminal refusals.
       if not p_opaque or v_hint is null or v_hint not in ('blocked','adult','suspended') then raise; end if;
       v_code:=v_hint;
   end;
   if v_code is not null then
     insert into safety.vq_transfer_refusals(intent_digest,payload_digest,code) values(v_key_digest,v_payload_digest,v_code);
     return safety.vq_transfer_refusal(v_code);
   end if;
   select * into strict v_existing from public.vq_transactions where idempotency_key=v_key and from_user_id=p_actor;
 end if;
 v_receipt:=jsonb_build_object('id',v_existing.id,'amount',v_existing.amount,'type',v_existing.type,
  'recipient_ref',case when p_opaque then p_recipient_ref end,
  'description',v_existing.description,'created_at',v_existing.created_at);
 return jsonb_build_object('success',true,'receipt',v_receipt);
end $$;
revoke execute on function safety.vq_send_confirmed(uuid,uuid,numeric,text,text,text,boolean,text,text) from public,anon,authenticated;

-- Keep the production client's RPC signature; canonical resolution and writer remain server-side.
create or replace function public.rpc_send_vq(p_recipient text,p_amount numeric,p_type text,p_note text,p_key text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_uid uuid:=auth.uid(); v_name text:=regexp_replace(trim(coalesce(p_recipient,'')),'^@','');
 v_profile text; v_key text; v_to uuid;
begin
 if v_uid is null then raise exception 'Sign in to send VQ' using errcode='42501'; end if;
 select id into v_profile from public.profiles where id=v_name or lower(handle)=lower(v_name)
 order by (id=v_name) desc limit 1;
 v_key:=safety.key(coalesce(v_profile,v_name));
 if v_key ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then v_to:=v_key::uuid; end if;
 return safety.vq_send_confirmed(v_uid,v_to,p_amount,p_type,p_note,p_key);
end $$;
revoke execute on function public.rpc_send_vq(text,numeric,text,text,text) from public,anon;
grant execute on function public.rpc_send_vq(text,numeric,text,text,text) to authenticated;

-- The browser receives an actor/profile-bound opaque reference, never a legacy auth ID.
create function public.rpc_vq_recipient(p_actor uuid,p_profile_id text)
returns text language plpgsql stable security definer set search_path='' as $$
declare v_key text;
begin
 if auth.uid() is null or p_actor is distinct from auth.uid() then
   raise exception 'Account changed. Sign in again.' using errcode='42501';
 end if;
 if not exists(select 1 from public.profiles where id=p_profile_id) or safety.blocked_pair(p_actor::text,p_profile_id) then return null; end if;
 v_key:=safety.key(p_profile_id);
 if v_key is null or v_key !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then return null; end if;
 if v_key::uuid=p_actor or not exists(select 1 from auth.users where id=v_key::uuid) then return null; end if;
 return safety.vq_recipient_reference(p_actor,p_profile_id,v_key::uuid);
end $$;
revoke execute on function public.rpc_vq_recipient(uuid,text) from public,anon;
grant execute on function public.rpc_vq_recipient(uuid,text) to authenticated;

create function public.rpc_send_vq_intent(p_actor uuid,p_profile_id text,p_recipient_ref text,p_amount numeric,p_type text,p_note text,p_key uuid)
returns jsonb language sql security definer set search_path='' as $$
 select safety.vq_send_confirmed(p_actor,null,p_amount,p_type,p_note,p_key::text,true,p_profile_id,p_recipient_ref)
$$;
revoke execute on function public.rpc_send_vq_intent(uuid,text,text,numeric,text,text,uuid) from public,anon;
grant execute on function public.rpc_send_vq_intent(uuid,text,text,numeric,text,text,uuid) to authenticated;
commit;
