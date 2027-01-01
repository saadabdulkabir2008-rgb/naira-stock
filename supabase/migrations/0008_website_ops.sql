-- 0008_website_ops.sql
-- Public website content, announcements, the market-data provider registry,
-- the complete profile visibility rules and scheduled-video publishing.

create table public.website_content (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in (
    'curriculum_theme', 'article', 'faq', 'instructor', 'programme_detail', 'admission',
    'requirement', 'capstone_info', 'about_note')),
  title text not null,
  category text not null default '',
  summary text not null default '',
  body text not null default '',
  sort_order integer not null default 0,
  status text not null default 'draft' check (status in ('draft', 'published', 'archived')),
  published_at timestamptz,
  updated_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.announcements (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  body text not null default '',
  audience text not null default 'all' check (audience in ('all', 'cohort')),
  cohort_id uuid references public.cohorts (id) on delete cascade,
  published_at timestamptz not null default now(),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);

-- Replaceable market-data integration layer. `config` never holds secrets;
-- provider credentials live only in edge-function secrets.
create table public.market_data_providers (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null,
  kind text not null default 'manual' check (kind in ('manual', 'http')),
  is_enabled boolean not null default false,
  config jsonb not null default '{}'::jsonb,
  last_synced_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

insert into public.market_data_providers (code, name, kind, is_enabled)
values ('manual', 'Manual import — labelled historical or simulated datasets', 'manual', true)
on conflict (code) do nothing;

create or replace function public.announce() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform public.notify_users(
    case when new.audience = 'cohort' then
      (select coalesce(array_agg(e.student_id), '{}') from public.enrolments e
       where e.cohort_id = new.cohort_id and e.status = 'active')
    else
      (select coalesce(array_agg(p.id), '{}') from public.profiles p where p.role = 'student' and p.is_active)
    end,
    new.title, left(new.body, 200), 'announcement', '/app/notifications');
  return new;
end;
$$;

create trigger announcements_notify after insert on public.announcements
  for each row execute function public.announce();

create trigger website_content_touch before update on public.website_content
  for each row execute function public.touch_updated_at();
create trigger market_data_providers_touch before update on public.market_data_providers
  for each row execute function public.touch_updated_at();
create trigger website_content_audit after insert or update or delete on public.website_content
  for each row execute function public.audit_row_changed();

-- Complete profile visibility now that every referencing table exists.
drop policy profiles_select on public.profiles;
create policy profiles_select on public.profiles for select
  using (public.is_active_account() and (
    id = auth.uid()
    or public.is_ops()
    or (public.current_role() = 'finance' and exists (
          select 1 from public.payments p where p.student_id = profiles.id))
    or (public.current_role() = 'support' and exists (
          select 1 from public.support_requests r where r.student_id = profiles.id))
    or (public.current_role() = 'instructor' and (
          exists (select 1 from public.cohort_instructors ci
                  join public.cohorts c on c.id = ci.cohort_id
                  where ci.instructor_id = auth.uid()
                    and (exists (select 1 from public.enrolments e
                                 where e.student_id = profiles.id and e.cohort_id = c.id)
                         or exists (select 1 from public.class_sessions s
                                    where s.cohort_id = c.id and s.host_instructor_id = profiles.id)))
          or exists (select 1 from public.mentorship_sessions ms
                     where ms.mentor_id = profiles.id and ms.student_id = auth.uid())
          or exists (select 1 from public.mentorship_sessions ms
                     where ms.student_id = profiles.id and ms.mentor_id = auth.uid())))
    or (public.current_role() = 'student' and (
          exists (select 1 from public.cohort_instructors ci
                  join public.enrolments e on e.cohort_id = ci.cohort_id
                  where e.student_id = auth.uid() and e.status = 'active' and ci.instructor_id = profiles.id)
          or exists (select 1 from public.mentorship_sessions ms
                     where ms.student_id = auth.uid() and ms.mentor_id = profiles.id)
          or exists (select 1 from public.mentor_profiles mp
                     where mp.mentor_id = profiles.id and mp.is_accepting)))
  ));

alter table public.website_content enable row level security;
alter table public.announcements enable row level security;
alter table public.market_data_providers enable row level security;

create policy website_content_select on public.website_content for select
  using (status = 'published' or public.is_ops());
create policy website_content_write on public.website_content for all
  using (public.is_ops()) with check (public.is_ops());

create policy announcements_select on public.announcements for select
  using (public.is_ops() or audience = 'all'
         or exists (select 1 from public.enrolments e
                    where e.student_id = auth.uid() and e.cohort_id = announcements.cohort_id and e.status = 'active'));
create policy announcements_write on public.announcements for all
  using (public.is_ops()) with check (public.is_ops());

create policy market_data_providers_select on public.market_data_providers for select using (public.is_ops());
create policy market_data_providers_write on public.market_data_providers for all
  using (public.is_ops()) with check (public.is_ops());

grant select on public.website_content to anon, authenticated, service_role;
grant insert, update, delete on public.website_content to authenticated, service_role;
grant select, insert, update, delete on public.announcements, public.market_data_providers to authenticated, service_role;

-- Published timestamps are kept truthful by a trigger rather than trusted from the client.
create or replace function public.stamp_website_content() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'published' and (tg_op = 'INSERT' or old.status <> 'published') then
    new.published_at := now();
  end if;
  new.updated_by := auth.uid();
  return new;
end;
$$;
create trigger website_content_stamp before insert or update on public.website_content
  for each row execute function public.stamp_website_content();

-- Scheduled videos go live on their own. On hosted projects this uses pg_cron
-- (a Supabase built-in); where it is unavailable, students still see due videos
-- because `is_video_live` treats a due scheduled video as live.
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron with schema cron;
    if not exists (select 1 from cron.job where jobname = 'publish-scheduled-videos') then
      perform cron.schedule(
        'publish-scheduled-videos', '* * * * *',
$job$update public.videos set status = 'published', published_at = now(), publish_at = null
           where status = 'scheduled' and processing_status = 'ready' and publish_at <= now()$job$
      );
    end if;
  end if;
end $$;
