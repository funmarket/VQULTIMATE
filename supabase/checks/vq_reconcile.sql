-- Read only. Every row is a wallet whose balance does not match its records. No rows means all is well.
select a.user_id, a.available_balance + a.locked_balance as balance, coalesce(m.net, 0) as recorded
from public.vq_accounts a
left join (
  select user_id, sum(amount) as net from (
    select to_user_id as user_id, amount from public.vq_transactions where status = 'completed'
    union all select from_user_id, -amount from public.vq_transactions where status = 'completed') moves
  group by user_id) m using (user_id)
where a.available_balance + a.locked_balance <> coalesce(m.net, 0);
