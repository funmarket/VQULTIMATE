-- Pre-migration threads used by dm_requests.sql. Throwaway database only.
-- Anna and Bob already have a confirmed Vibe, so they are not a request-gated pair.
insert into auth.users(id) values
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'),
  ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'),
  ('eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee'),
  ('ffffffff-ffff-ffff-ffff-ffffffffffff')
on conflict do nothing;
insert into public.profiles(id,handle,display_name) values
  ('usr_aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','legacya','Legacy A'),
  ('usr_bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb','legacyb','Legacy B'),
  ('usr_eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee','legacyc','Legacy C'),
  ('usr_ffffffff-ffff-ffff-ffff-ffffffffffff','legacyd','Legacy D')
on conflict (id) do nothing;
insert into public.direct_messages(id,sender_id,recipient_id,content) values
  ('legacy-ab-1','usr_aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','usr_bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb','hello b'),
  ('legacy-ab-2','usr_bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb','usr_aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','hello a'),
  ('legacy-cd-1','usr_eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee','usr_ffffffff-ffff-ffff-ffff-ffffffffffff','hello d'),
  ('legacy-self','usr_aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','usr_aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','note to self');
