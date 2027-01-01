-- 0007_videos.sql
-- Lesson video metadata. The files themselves live in private object storage
-- (Cloudflare R2); the database only ever holds opaque storage keys.

create table public.videos (
  id uuid primary key default gen_random_uuid(),
  lesson_id uuid not null references public.lessons (id) on delete cascade,
  title text not null,
  description text not null default '',
  storage_key text not null check (storage_key ~ '^[a-z0-9/_\-.]+$' and storage_key !~ '\.\.'),
  original_filename text not null default '',
  content_type text not null default 'video/mp4' check (content_type in ('video/mp4', 'video/webm')),
  file_size bigint not null default 0 check (file_size >= 0),
  duration_seconds integer,
  sort_order integer not null default 0,
  is_premium_only boolean not null default false,
  -- NULL makes the video available to every cohort running the programme.
  cohort_id uuid references public.cohorts (id) on delete cascade,
  thumbnail_data_url text,
  captions_vtt text,
  status text not null default 'draft'
    check (status in ('draft', 'scheduled', 'published', 'unpublished', 'archived')),
  -- `ready` is only ever set by the upload-verification edge function.
  processing_status text not null default 'awaiting_upload'
    check (processing_status in ('awaiting_upload', 'verifying', 'ready', 'failed')),
  processing_error text,
  publish_at timestamptz,
  published_at timestamptz,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index videos_lesson_idx on public.videos (lesson_id, sort_order);
create index videos_status_idx on public.videos (status);

create table public.video_progress (
  video_id uuid not null references public.videos (id) on delete cascade,
  student_id uuid not null references public.profiles (id) on delete cascade,
  position_seconds numeric (12, 2) not null default 0,
  duration_seconds numeric (12, 2) not null default 0,
  completed boolean not null default false,
  bookmarked boolean not null default false,
  notes text not null default '',
  view_count integer not null default 0,
  last_viewed_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key (video_id, student_id)
);

-- A video is live once verified and either published or past its scheduled time.
create or replace function public.is_video_live(p_video_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.videos v
    join public.lessons l on l.id = v.lesson_id
    join public.modules m on m.id = l.module_id
    join public.courses c on c.id = m.course_id
    join public.programmes p on p.id = c.programme_id
    where v.id = p_video_id
      and v.processing_status = 'ready'
      and (v.status = 'published' or (v.status = 'scheduled' and v.publish_at <= now()))
      and l.is_published and m.is_published and c.is_published and p.is_published
  )
$$;

create or replace function public.can_view_video(p_video_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.is_video_live(p_video_id)
     and exists (
       select 1 from public.videos v
       where v.id = p_video_id
         and public.can_view_lesson(v.lesson_id)
         and (v.cohort_id is null or public.is_enrolled_in_cohort(v.cohort_id))
         and (not v.is_premium_only or public.has_package_feature('premium_content'))
     )
$$;

-- Nothing unpublished-but-unverified can become a lesson, and only the trusted
-- verification path can mark an upload ready.
create or replace function public.guard_video_state() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    return old;
  end if;
  -- The service key belongs to server-side functions only; browsers never hold it.
  -- `is distinct from` matters: the setting is NULL in an ordinary session, and a plain
  -- `<> 'on'` comparison with NULL would skip these checks entirely.
  if current_setting('nairastock.trusted', true) is distinct from 'on' and coalesce(auth.role(), '') <> 'service_role' then
    if new.processing_status = 'ready' and (tg_op = 'INSERT' or new.processing_status is distinct from old.processing_status) then
      raise exception 'An upload is marked ready only after server-side verification' using errcode = '42501';
    end if;
    if new.status in ('published', 'scheduled') and new.processing_status is distinct from 'ready' then
      raise exception 'Verify the uploaded file before publishing this video' using errcode = 'P0004';
    end if;
    if new.status = 'scheduled' and new.publish_at is null then
      raise exception 'A scheduled video needs a publication time' using errcode = 'P0004';
    end if;
  end if;
  if new.status = 'published' then
    new.published_at := coalesce(new.published_at, now());
    new.publish_at := null;
  elsif new.status <> 'scheduled' then
    new.publish_at := null;
  end if;
  return new;
end;
$$;

create trigger videos_guard_state before insert or update or delete on public.videos
  for each row execute function public.guard_video_state();
create trigger videos_touch before update on public.videos
  for each row execute function public.touch_updated_at();
create trigger videos_audit after insert or update or delete on public.videos
  for each row execute function public.audit_row_changed();

-- Ticking "complete" on a finished video also completes the lesson.
create or replace function public.sync_lesson_progress() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  lesson uuid;
  total integer;
  done integer;
begin
  select lesson_id into lesson from public.videos where id = new.video_id;
  if lesson is null then
    return new;
  end if;
  -- Only the videos this student is entitled to watch count towards completion, so a
  -- Standard student is never asked to finish a Premium-only video.
  select count(*), count(p.video_id) into total, done
  from public.videos v
  left join public.video_progress p on p.video_id = v.id and p.student_id = new.student_id and p.completed
  where v.lesson_id = lesson and new.student_id = auth.uid() and public.can_view_video(v.id);
  if total > 0 and done = total then
    insert into public.lesson_progress (student_id, lesson_id, is_completed, completed_at)
    values (new.student_id, lesson, true, now())
    on conflict (student_id, lesson_id) do update
      set is_completed = true, completed_at = coalesce(public.lesson_progress.completed_at, now()), updated_at = now();
  end if;
  return new;
end;
$$;

create trigger video_progress_sync after insert or update of completed on public.video_progress
  for each row execute function public.sync_lesson_progress();

alter table public.videos enable row level security;
alter table public.video_progress enable row level security;

create policy videos_select on public.videos for select
  using (public.can_view_video(id) or public.is_ops()
         or exists (select 1 from public.lessons l join public.modules m on m.id = l.module_id
                    join public.courses c on c.id = m.course_id
                    where l.id = videos.lesson_id and public.teaches_programme(c.programme_id)));
create policy videos_write on public.videos for all using (public.is_ops()) with check (public.is_ops());

create policy video_progress_select on public.video_progress for select
  using (student_id = auth.uid() or public.is_ops() or exists (
    select 1 from public.enrolments e
    join public.cohort_instructors ci on ci.cohort_id = e.cohort_id
    where e.student_id = video_progress.student_id and ci.instructor_id = auth.uid()));
create policy video_progress_write on public.video_progress for all
  using (student_id = auth.uid() and public.can_view_video(video_id))
  with check (student_id = auth.uid() and public.can_view_video(video_id));

grant select, insert, update, delete on public.videos, public.video_progress to authenticated, service_role;

revoke all on function public.is_video_live(uuid) from public, anon;
revoke all on function public.can_view_video(uuid) from public, anon;
revoke all on function public.sync_lesson_progress() from public, anon;
revoke all on function public.guard_video_state() from public, anon;
grant execute on function public.is_video_live(uuid), public.can_view_video(uuid) to authenticated, service_role;
