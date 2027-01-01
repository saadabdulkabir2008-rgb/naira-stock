create table public.lesson_media (
 id uuid primary key default gen_random_uuid(),lesson_id uuid not null references public.lessons on delete cascade,
 path text unique not null, thumbnail text, captions text, title text not null check(length(trim(title))>0),
 description text not null default '',position integer not null default 1,
 state text not null default 'draft' check(state in ('draft','published','archived')),
 publish_at timestamptz, premium boolean not null default false, cohort_id uuid references public.cohorts,
 check (path like lesson_id::text||'/video-%'),check (thumbnail is null or thumbnail like lesson_id::text||'/thumb-%'),
 check(captions is null or captions like lesson_id::text||'/captions-%')
);
create table public.lesson_media_views (
 media_id uuid references public.lesson_media on delete cascade,student uuid default auth.uid() references public.profiles on delete cascade,
 opened timestamptz default now(),primary key(media_id,student));
alter table public.lesson_media enable row level security;
alter table public.lesson_media_views enable row level security;
revoke all on public.lesson_media,public.lesson_media_views from anon,authenticated,public;
grant select,insert,update,delete on public.lesson_media to authenticated;
grant select,insert(media_id) on public.lesson_media_views to authenticated;
create policy media_staff on public.lesson_media for all to authenticated using(public.is_ops()) with check(public.is_ops());
create policy media_student on public.lesson_media for select to authenticated using (
 state='published' and (publish_at is null or publish_at<=now()) and public.can_view_lesson(lesson_id)
 and (not premium or public.student_has_feature(auth.uid(),'premium_content'))
 and exists(select from public.enrolments e where e.student_id=auth.uid() and (lesson_media.cohort_id is null or e.cohort_id=lesson_media.cohort_id) and e.status in ('active','completed')));
create policy viewer_staff on public.lesson_media_views for select to authenticated using(public.is_ops() or student=auth.uid());
create policy viewer_start on public.lesson_media_views for insert to authenticated with check(student=auth.uid() and exists(select from public.lesson_media where id=media_id));
create policy media_files on storage.objects as restrictive for select to authenticated using (
 bucket_id<>'academy-lessons' or public.is_ops() or split_part(name,'/',2) !~ '^(video|thumb|captions)-' or
 exists(select from public.lesson_media m where storage.objects.name in(m.path,m.thumbnail,m.captions)));
update storage.buckets set allowed_mime_types=array_append(allowed_mime_types,'text/vtt') where id='academy-lessons' and not 'text/vtt'=any(allowed_mime_types);
