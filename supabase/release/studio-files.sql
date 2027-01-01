insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types) values ('academy-studio','academy-studio',false,20971520,array['image/png','image/jpeg','application/pdf']);
alter table public.academy_originals add column preview text;
create function public.studio_access(k text) returns boolean language sql stable security definer set search_path='' as $$
select case when auth.uid() is not null and public.is_ops() then true
when k like 'originals/%' or k like 'previews/%' then exists(select from public.academy_originals x where x.state='issued' and x.student is not null and k in(x.original,x.preview) and ((x.student=auth.uid() and public.is_active_account()) or (x.gallery and x.consent and lower(trim(x.cohort))='cohort 1' and (x.downloads or k=x.preview))))
when auth.uid() is null then false
when k like 'designs/%' then exists(select from public.brand_designs d where d.student=auth.uid() and public.is_active_account() and k='designs/'||d.id||'.png')
when k like 'art/%' then exists(select from public.brand_campaigns c, jsonb_array_elements(c.templates) t where t->>'art'=k and public.brand_allowed(c.id))
else false end
$$;
revoke all on function public.studio_access(text) from public;
grant execute on function public.studio_access(text) to anon,authenticated;
create policy studio_read on storage.objects for select to anon,authenticated using(bucket_id='academy-studio' and public.studio_access(name));
create policy studio_insert on storage.objects for insert to authenticated with check(bucket_id='academy-studio' and ((public.is_ops() and name ~ '^(art|originals|previews)/[a-f0-9-]+\.(jpg|pdf|png)$') or (name ~ '^designs/[a-f0-9-]+\.png$' and exists(select from public.brand_designs d where d.student=auth.uid() and public.is_active_account() and name='designs/'||d.id||'.png' and public.brand_allowed(d.campaign)))));
create policy studio_remove on storage.objects for delete to authenticated using(bucket_id='academy-studio' and public.is_ops());
create function public.gallery_file(ref uuid,full_size boolean) returns text language sql stable security definer set search_path='' as $$
select case when full_size and downloads then original when not full_size then preview end from public.academy_originals where id=ref and student is not null and gallery and consent and state='issued' and lower(trim(cohort))='cohort 1'
$$;
revoke all on function public.gallery_file(uuid,boolean) from public;
grant execute on function public.gallery_file(uuid,boolean) to anon,authenticated;
