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

create function safety.vq_send_confirmed(p_actor uuid,p_target uuid,p_amount numeric,p_type text,p_note text,p_key text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_key text; v_receipt jsonb;
begin
 if auth.uid() is null or p_actor is distinct from auth.uid() then
   raise exception 'Account changed. Sign in again.' using errcode='42501';
 end if;
 if p_key is null or length(p_key) not between 1 and 200 then
   return jsonb_build_object('success',false,'code','invalid_transfer','error','Invalid transfer identifier.');
 end if;
 v_key:=p_actor::text||':'||p_key;
 perform public.execute_vq_transfer(v_key,p_target,p_amount,p_type,left(p_note,200));
 select jsonb_build_object('id',id,'amount',amount,'type',type,'recipient_id',to_user_id,
  'description',description,'created_at',created_at) into strict v_receipt
 from public.vq_transactions where idempotency_key=v_key and from_user_id=p_actor;
 return jsonb_build_object('success',true,'receipt',v_receipt);
exception
 when sqlstate 'P2001' then return jsonb_build_object('success',false,'code','intent_conflict','error',sqlerrm);
 when sqlstate 'P2002' then return jsonb_build_object('success',false,'code','insufficient_balance','error',sqlerrm);
 when sqlstate 'P2003' then return jsonb_build_object('success',false,'code','invalid_transfer','error',sqlerrm);
end $$;
revoke execute on function safety.vq_send_confirmed(uuid,uuid,numeric,text,text,text) from public,anon,authenticated;

-- Keep the old RPC signature for already-open clients. The updated client sends a canonical UUID.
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

-- Resolve only an exact profile identifier selected by the client, not a mutable handle.
create function public.rpc_vq_recipient(p_actor uuid,p_profile_id text)
returns uuid language plpgsql stable security definer set search_path='' as $$
declare v_key text;
begin
 if auth.uid() is null or p_actor is distinct from auth.uid() then
   raise exception 'Account changed. Sign in again.' using errcode='42501';
 end if;
 if not exists(select 1 from public.profiles where id=p_profile_id) or safety.blocked_pair(p_actor::text,p_profile_id) then return null; end if;
 v_key:=safety.key(p_profile_id);
 if v_key !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then return null; end if;
 if not exists(select 1 from auth.users where id=v_key::uuid) then return null; end if;
 return v_key::uuid;
end $$;
revoke execute on function public.rpc_vq_recipient(uuid,text) from public,anon;
grant execute on function public.rpc_vq_recipient(uuid,text) to authenticated;

create function public.rpc_send_vq_intent(p_actor uuid,p_recipient uuid,p_amount numeric,p_type text,p_note text,p_key uuid)
returns jsonb language sql security definer set search_path='' as $$
 select safety.vq_send_confirmed(p_actor,p_recipient,p_amount,p_type,p_note,p_key::text)
$$;
revoke execute on function public.rpc_send_vq_intent(uuid,uuid,numeric,text,text,uuid) from public,anon;
grant execute on function public.rpc_send_vq_intent(uuid,uuid,numeric,text,text,uuid) to authenticated;
commit;
