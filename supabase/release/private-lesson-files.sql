insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('academy-lessons','academy-lessons',false,52428800,array['video/mp4','video/webm','application/pdf','text/plain','text/csv','image/png','image/jpeg','application/vnd.openxmlformats-officedocument.wordprocessingml.document','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','application/vnd.openxmlformats-officedocument.presentationml.presentation']);
create policy lesson_file_read on storage.objects for select to authenticated using (
bucket_id='academy-lessons' and (public.is_ops() or exists(select 1 from public.lessons l where l.id::text=split_part(name,'/',1) and public.can_view_lesson(l.id))));
create policy lesson_file_add on storage.objects for insert to authenticated with check (
bucket_id='academy-lessons' and public.is_ops() and exists(select 1 from public.lessons l where l.id::text=split_part(name,'/',1)));
create policy lesson_file_remove on storage.objects for delete to authenticated using (bucket_id='academy-lessons' and public.is_ops());