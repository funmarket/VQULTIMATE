-- Owner-approved activation only, AFTER G02 schema deployment. Safe to rerun as the same scheduler owner.
-- No pg_net, HTTP invocation, browser timer, or extra worker is required.
do $$
begin
 if not exists(select 1 from pg_extension where extname='pg_cron') then
  raise exception 'The project must have its existing Supabase Cron capability enabled before activation';
 end if;
 if exists(select 1 from cron.job where jobname='vq-g02-reminders' and username<>current_user) then
  raise exception 'G02 schedule belongs to a different database role';
 end if;
 if not has_function_privilege(current_user,'private.g02_deliver_reminders()','EXECUTE') then
  raise exception 'Scheduler role cannot execute the protected delivery function';
 end if;
 perform cron.schedule('vq-g02-reminders','* * * * *','select private.g02_deliver_reminders();');
end $$;
