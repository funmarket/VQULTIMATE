-- Simulate populated old shared bucket before the new media guard is installed.
insert into auth.users(id,raw_user_meta_data) values
 ('a0500000-0000-4000-8000-000000000001','{"handle":"r01lega","display_name":"Legacy A"}'),
 ('a0500000-0000-4000-8000-000000000002','{"handle":"r01legb","display_name":"Legacy B"}'),
 ('a0500000-0000-4000-8000-000000000003','{"handle":"r01legc","display_name":"Legacy C"}');
insert into public.drift_rooms(id,name,description,color) values ('r01-legacy-a','Legacy A','test','teal'),('r01-legacy-b','Legacy B','test','teal');
insert into public.drift_aliases(room_id,user_id,handle) values
 ('r01-legacy-a','usr_a0500000-0000-4000-8000-000000000001','@lega'),
 ('r01-legacy-b','usr_a0500000-0000-4000-8000-000000000001','@legb'),
 ('r01-legacy-a','usr_a0500000-0000-4000-8000-000000000002','@picker'),
 ('r01-legacy-b','usr_a0500000-0000-4000-8000-000000000002','@pickerb');
insert into storage.objects(bucket_id,name,owner_id,metadata) values
 ('drift_media','drift_uploads/photo_123_share.jpg','a0500000-0000-4000-8000-000000000001','{"mimetype":"image/jpeg","size":42}'),
 ('drift_media','drift_uploads/photo_123_drift.jpg','a0500000-0000-4000-8000-000000000001','{"mimetype":"image/jpeg","size":42}');
insert into public.vibe_posts(id,user_id,username,caption,image_url) values ('r01-legacy-share','usr_a0500000-0000-4000-8000-000000000001','r01lega','Share','https://example.test/storage/v1/object/public/drift_media/drift_uploads/photo_123_share.jpg');
insert into public.drift_messages(room_id,alias_handle,sender_user_id,media_url,media_type) values
 ('r01-legacy-a','@lega','usr_a0500000-0000-4000-8000-000000000001','https://example.test/storage/v1/object/public/drift_media/drift_uploads/photo_123_drift.jpg','photo'),
 ('r01-legacy-b','@legb','usr_a0500000-0000-4000-8000-000000000001',null,null);
insert into public.drift_bottles(room_id,sender_alias_handle,sender_user_id,content) values
 ('r01-legacy-a','@lega','usr_a0500000-0000-4000-8000-000000000001','legacy bottle');
