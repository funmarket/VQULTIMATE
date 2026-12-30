-- Roll back only after restoring prior Edge Function versions. Counters are transient.
begin;
do $$ begin
  if exists(select 1 from pg_extension where extname='pg_cron') then
    perform cron.unschedule(jobid) from cron.job where jobname='vq-cleanup-edge-rate-buckets';
  end if;
end $$;
drop function public.rpc_vq_edge_rate_limit(text,text,text);
drop function private.vq_take_edge_bucket(text,text,integer,interval);
drop table private.edge_rate_buckets;
commit;
