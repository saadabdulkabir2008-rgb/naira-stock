-- 0002_academy_catalogue.sql
-- Programme, cohort and curriculum structure, the two packages, promotions,
-- pricing and public catalogue views. Prices are data, never hard-coded.

create table public.programmes (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  title text not null,
  tagline text not null default '',
  description text not null default '',
  duration_weeks integer not null default 12 check (duration_weeks between 1 and 104),
  sessions_per_week integer not null default 2 check (sessions_per_week between 1 and 14),
  delivery_mode text not null default '100% online',
  admission_info text not null default '',
  requirements text not null default '',
  capstone_requirements text not null default '',
  is_published boolean not null default false,
  is_active boolean not null default true,
  order_index integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.cohorts (
  id uuid primary key default gen_random_uuid(),
  programme_id uuid not null references public.programmes (id) on delete cascade,
  name text not null,
  status text not null default 'recruiting'
    check (status in ('recruiting', 'in_progress', 'completed', 'archived')),
  start_date date,
  end_date date,
  -- The flyer prints "31 December" without a year. The CEO sets and confirms the date.
  registration_deadline timestamptz,
  deadline_confirmed boolean not null default false,
  capacity integer check (capacity is null or capacity > 0),
  timezone text not null default 'Africa/Lagos',
  is_published boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (end_date is null or start_date is null or end_date > start_date)
);

create table public.cohort_instructors (
  cohort_id uuid not null references public.cohorts (id) on delete cascade,
  instructor_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (cohort_id, instructor_id)
);

create table public.instructor_availability (
  id uuid primary key default gen_random_uuid(),
  instructor_id uuid not null references public.profiles (id) on delete cascade,
  weekday smallint not null check (weekday between 0 and 6),
  start_time time not null,
  end_time time not null,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  check (end_time > start_time)
);

create table public.courses (
  id uuid primary key default gen_random_uuid(),
  programme_id uuid not null references public.programmes (id) on delete cascade,
  title text not null,
  summary text not null default '',
  description text not null default '',
  order_index integer not null default 0,
  is_published boolean not null default false,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.modules (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.courses (id) on delete cascade,
  title text not null,
  summary text not null default '',
  description text not null default '',
  order_index integer not null default 0,
  is_published boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.lessons (
  id uuid primary key default gen_random_uuid(),
  module_id uuid not null references public.modules (id) on delete cascade,
  title text not null,
  summary text not null default '',
  body text not null default '',
  lesson_kind text not null default 'video' check (lesson_kind in ('video', 'reading', 'exercise', 'live')),
  order_index integer not null default 0,
  duration_minutes integer,
  is_premium_only boolean not null default false,
  is_published boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.lesson_materials (
  id uuid primary key default gen_random_uuid(),
  lesson_id uuid not null references public.lessons (id) on delete cascade,
  video_id uuid,
  title text not null,
  storage_key text not null,
  filename text not null,
  content_type text not null default 'application/octet-stream',
  file_size bigint not null default 0,
  sort_order integer not null default 0,
  uploaded_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);

create table public.lesson_progress (
  student_id uuid not null references public.profiles (id) on delete cascade,
  lesson_id uuid not null references public.lessons (id) on delete cascade,
  is_completed boolean not null default false,
  completed_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key (student_id, lesson_id)
);

create table public.packages (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code in ('standard', 'premium')),
  name text not null,
  tier_label text not null default '',
  original_price numeric (12, 2) not null check (original_price >= 0),
  discount_percent integer check (discount_percent is null or discount_percent between 0 and 99),
  benefits jsonb not null default '[]'::jsonb,
  access jsonb not null default '{}'::jsonb,
  includes_code text references public.packages (code),
  is_available boolean not null default true,
  is_published boolean not null default true,
  order_index integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.promotions (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  description text not null default '',
  discount_percent integer not null check (discount_percent between 1 and 99),
  partner_name text,
  -- Partner mentions stay hidden until the CEO confirms the relationship is current.
  partner_confirmed boolean not null default false,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  status text not null default 'draft' check (status in ('draft', 'published', 'archived')),
  confirmed_by uuid references public.profiles (id) on delete set null,
  confirmed_at timestamptz,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ends_at > starts_at)
);

create table public.promotion_packages (
  promotion_id uuid not null references public.promotions (id) on delete cascade,
  package_id uuid not null references public.packages (id) on delete cascade,
  primary key (promotion_id, package_id)
);

-- A student's place on a cohort under a chosen package. Created and changed only
-- through the trusted functions in 0003; it is defined here because most access
-- rules in this file depend on it.
create table public.enrolments (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles (id) on delete cascade,
  cohort_id uuid not null references public.cohorts (id) on delete cascade,
  package_id uuid not null references public.packages (id),
  status text not null default 'pending_payment'
    check (status in ('pending_payment', 'active', 'suspended', 'completed', 'withdrawn')),
  status_note text,
  enrolled_at timestamptz not null default now(),
  activated_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (student_id, cohort_id)
);

create index enrolments_student_idx on public.enrolments (student_id);
create index enrolments_cohort_idx on public.enrolments (cohort_id, status);

create table public.academy_settings (
  id boolean primary key default true check (id),
  academy_name text not null default 'NairaStock Academy',
  primary_programme_id uuid references public.programmes (id) on delete set null,
  enquiry_phone text,
  enquiry_phone_published boolean not null default false,
  enquiry_email text,
  about_text text not null default '',
  allow_auto_admit_on_payment boolean not null default true,
  default_classroom_capacity integer not null default 8 check (default_classroom_capacity between 2 and 25),
  mentorship_session_minutes integer not null default 30 check (mentorship_session_minutes between 10 and 180),
  certificate_requirements jsonb not null default
    '{"min_attendance_percent": 70, "min_assessment_score": 60, "capstone_approved": true}'::jsonb,
  internship_eligibility jsonb not null default
    '{"require_certificate": true, "min_graduation_score": 70}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Bank-transfer instructions as printed on the flyer.
-- They stay inactive, and therefore invisible, until the CEO verifies them.
create table public.payment_settings (
  id boolean primary key default true check (id),
  bank_name text,
  account_name text,
  account_number text,
  note text not null default '',
  is_active boolean not null default false,
  verified_at timestamptz,
  verified_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

insert into public.academy_settings (id) values (true) on conflict do nothing;
insert into public.payment_settings (id, bank_name, account_name, account_number)
values (true, 'GTBank', 'Ayanladun Ramota Olateju', '0637596315')
on conflict do nothing;

-- ---------------------------------------------------------------------------
-- Access helpers shared by many policies
-- ---------------------------------------------------------------------------
create or replace function public.teaches_programme(p_programme_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.is_ops()
     or exists (select 1 from public.cohort_instructors ci
                join public.cohorts c on c.id = ci.cohort_id
                where c.programme_id = p_programme_id and ci.instructor_id = auth.uid())
$$;

create or replace function public.manages_cohort(p_cohort_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.is_ops()
     or exists (select 1 from public.cohort_instructors ci
                where ci.cohort_id = p_cohort_id and ci.instructor_id = auth.uid())
$$;

create or replace function public.is_enrolled_in_cohort(p_cohort_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.enrolments e
                 where e.student_id = auth.uid() and e.cohort_id = p_cohort_id
                   and e.status = 'active')
$$;

-- True when a learning enrolment of the caller's package grants the feature.
create or replace function public.has_package_feature(p_feature text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.enrolments e
    join public.packages p on p.id = e.package_id
    join public.cohorts c on c.id = e.cohort_id
    where e.student_id = auth.uid()
      and e.status in ('active', 'completed')
      and c.status <> 'archived'
      and coalesce((p.access ->> p_feature)::boolean, false)
  )
$$;

-- A student may open a lesson when it is published all the way up the tree, they
-- hold a learning enrolment for its programme and their package covers it.
create or replace function public.can_view_lesson(p_lesson_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.lessons l
    join public.modules m on m.id = l.module_id
    join public.courses c on c.id = m.course_id
    join public.programmes p on p.id = c.programme_id
    join public.cohorts co on co.programme_id = p.id and co.status <> 'archived'
    join public.enrolments e on e.cohort_id = co.id and e.student_id = auth.uid()
                           and e.status in ('active', 'completed')
    join public.packages pk on pk.id = e.package_id
    where l.id = p_lesson_id
      and l.is_published and m.is_published and c.is_published and p.is_published
      and (not l.is_premium_only or coalesce((pk.access ->> 'premium_content')::boolean, false))
  )
$$;

-- ---------------------------------------------------------------------------
-- Pricing
-- ---------------------------------------------------------------------------
create or replace function public.active_promotion_id(p_package_id uuid, p_at timestamptz default now())
returns uuid
language sql stable security definer set search_path = '' as $$
  select pr.id
  from public.promotions pr
  join public.promotion_packages pp on pp.promotion_id = pr.id
  where pp.package_id = p_package_id
    and pr.status = 'published'
    and p_at >= pr.starts_at and p_at < pr.ends_at
  order by pr.discount_percent desc, pr.ends_at asc
  limit 1
$$;

create or replace function public.effective_discount(p_package_id uuid, p_at timestamptz default now())
returns integer
language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select pr.discount_percent from public.promotions pr where pr.id = public.active_promotion_id(p_package_id, p_at)),
    (select coalesce(pk.discount_percent, 0) from public.packages pk where pk.id = p_package_id),
    0)
$$;

create or replace function public.effective_price(p_package_id uuid, p_at timestamptz default now())
returns numeric (12, 2)
language sql stable security definer set search_path = '' as $$
  select round(pk.original_price * (100 - public.effective_discount(p_package_id, p_at)) / 100.0, 2)
  from public.packages pk
  where pk.id = p_package_id
$$;

-- ---------------------------------------------------------------------------
-- Integrity guards
-- ---------------------------------------------------------------------------
-- Two published promotions must never cover the same package at the same time.
-- The candidate window is passed in, because a BEFORE trigger reads the table
-- before the new row is written and would otherwise compare the old dates.
create or replace function public.promotion_overlaps(
  p_promotion_id uuid, p_starts_at timestamptz, p_ends_at timestamptz
) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.promotions pr
    join public.promotion_packages mine on mine.promotion_id = pr.id
    join public.promotion_packages theirs on theirs.package_id = mine.package_id
    join public.promotions other on other.id = theirs.promotion_id
    where pr.id = p_promotion_id and other.id <> pr.id and other.status = 'published'
      and tstzrange(other.starts_at, other.ends_at, '[)') && tstzrange(p_starts_at, p_ends_at, '[)')
  )
$$;

create or replace function public.guard_promotion_window() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'published' and public.promotion_overlaps(new.id, new.starts_at, new.ends_at) then
    raise exception 'Another published promotion already covers one of these packages during part of that period'
      using errcode = 'P0004';
  end if;
  return new;
end;
$$;

create trigger promotions_guard_window before insert or update on public.promotions
  for each row execute function public.guard_promotion_window();

create or replace function public.guard_promotion_package_row() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.promotions pr where pr.id = new.promotion_id and pr.status = 'published')
     and exists (
       select 1 from public.promotion_packages theirs
       join public.promotions other on other.id = theirs.promotion_id
       where theirs.package_id = new.package_id and other.id <> new.promotion_id and other.status = 'published'
         and tstzrange(other.starts_at, other.ends_at, '[)') && tstzrange(
           (select pr.starts_at from public.promotions pr where pr.id = new.promotion_id),
           (select pr.ends_at from public.promotions pr where pr.id = new.promotion_id), '[)')
     ) then
    raise exception 'Another published promotion already covers this package during part of that period'
      using errcode = 'P0004';
  end if;
  return new;
end;
$$;

create trigger promotion_packages_guard before insert on public.promotion_packages
  for each row execute function public.guard_promotion_package_row();

-- Content can only be published when everything above it is already published.
create or replace function public.guard_curriculum_publish() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  parent_published boolean;
begin
  if not new.is_published then
    return new;
  end if;
  if tg_table_name = 'courses' then
    select p.is_published into parent_published from public.programmes p where p.id = new.programme_id;
  elsif tg_table_name = 'modules' then
    select c.is_published into parent_published from public.courses c where c.id = new.course_id;
  else
    select m.is_published into parent_published from public.modules m where m.id = new.module_id;
  end if;
  if parent_published is not true then
    raise exception 'Publish the parent % first',
      case tg_table_name when 'courses' then 'programme' when 'modules' then 'course' else 'module' end
      using errcode = 'P0004';
  end if;
  return new;
end;
$$;

create trigger courses_guard_publish before insert or update of is_published on public.courses
  for each row execute function public.guard_curriculum_publish();
create trigger modules_guard_publish before insert or update of is_published on public.modules
  for each row execute function public.guard_curriculum_publish();
create trigger lessons_guard_publish before insert or update of is_published on public.lessons
  for each row execute function public.guard_curriculum_publish();

do $$
declare
  t text;
begin
  foreach t in array array['programmes', 'cohorts', 'courses', 'modules', 'lessons', 'packages',
                            'promotions', 'academy_settings', 'payment_settings']
  loop
    execute format('create trigger %I before update on public.%I for each row execute function public.touch_updated_at()', t || '_touch', t);
  end loop;
end $$;

create trigger programmes_audit after insert or update or delete on public.programmes
  for each row execute function public.audit_row_changed();
create trigger cohorts_audit after insert or update or delete on public.cohorts
  for each row execute function public.audit_row_changed();
create trigger packages_audit after insert or update or delete on public.packages
  for each row execute function public.audit_row_changed();
create trigger promotions_audit after insert or update or delete on public.promotions
  for each row execute function public.audit_row_changed();
create trigger academy_settings_audit after update on public.academy_settings
  for each row execute function public.audit_row_changed();
create trigger payment_settings_audit after update on public.payment_settings
  for each row execute function public.audit_row_changed();

-- ---------------------------------------------------------------------------
-- Public catalogue views. Views run with the owner's rights and expose only the
-- columns the public site may see, so no policy can leak restricted content.
-- ---------------------------------------------------------------------------
create view public.public_programmes as
select p.id, p.code, p.title, p.tagline, p.description, p.duration_weeks, p.sessions_per_week,
       p.delivery_mode, p.admission_info, p.requirements, p.capstone_requirements, p.order_index
from public.programmes p
where p.is_published and p.is_active;

create view public.curriculum_outline as
select p.id as programme_id, p.title as programme_title,
       c.id as course_id, c.title as course_title, c.summary as course_summary, c.order_index as course_order,
       m.id as module_id, m.title as module_title, m.summary as module_summary, m.order_index as module_order,
       l.id as lesson_id, l.title as lesson_title, l.summary as lesson_summary, l.order_index as lesson_order,
       l.duration_minutes, l.lesson_kind, l.is_premium_only
from public.programmes p
join public.courses c on c.programme_id = p.id
join public.modules m on m.course_id = c.id
join public.lessons l on l.module_id = m.id
where p.is_published and p.is_active and c.is_published and m.is_published and l.is_published;

create view public.public_package_pricing as
select pk.id, pk.code, pk.name, pk.tier_label, pk.order_index, pk.original_price,
       public.effective_price(pk.id, now()) as price,
       public.effective_discount(pk.id, now()) as discount_percent,
       pk.benefits, pk.includes_code
from public.packages pk
where pk.is_published and pk.is_available;

create view public.public_active_promotion as
select pr.id, pr.name, pr.description, pr.discount_percent,
       case when pr.partner_confirmed then pr.partner_name else null end as partner_name,
       pr.starts_at, pr.ends_at
from public.promotions pr
where pr.status = 'published' and now() >= pr.starts_at and now() < pr.ends_at;

create view public.public_academy_contact as
select s.academy_name,
       case when s.enquiry_phone_published then s.enquiry_phone else null end as enquiry_phone,
       s.enquiry_email,
       s.about_text
from public.academy_settings s;

-- Staff can read the operational settings but never the bank-transfer record.
create view public.staff_academy_settings as
select s.* from public.academy_settings s
where public.is_ops() or public.is_instructor() or public.is_finance();

-- The only place bank details leave the database: active instructions, for signed-in users.
create view public.checkout_payment_instructions as
select bank_name, account_name, account_number, note
from public.payment_settings
where is_active;

-- ---------------------------------------------------------------------------
-- CEO confirmations for facts that came from the flyer
-- ---------------------------------------------------------------------------
create or replace function public.ceo_confirm_setting(p_key text, p_value jsonb)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  activate boolean;
begin
  if not public.is_ceo() then
    raise exception 'Only the CEO can confirm published academy information' using errcode = '42501';
  end if;
  case p_key
    when 'enquiry_phone' then
      update public.academy_settings
         set enquiry_phone = p_value ->> 'phone',
             enquiry_phone_published = coalesce((p_value ->> 'published')::boolean, true),
             updated_at = now();
    when 'promotion_partner' then
      update public.promotions
         set partner_confirmed = true, confirmed_by = auth.uid(), confirmed_at = now(),
             partner_name = coalesce(p_value ->> 'partner_name', partner_name), updated_at = now()
       where id = (p_value ->> 'promotion_id')::uuid;
    when 'cohort_deadline' then
      update public.cohorts
         set registration_deadline = (p_value ->> 'registration_deadline')::timestamptz,
             deadline_confirmed = true, updated_at = now()
       where id = (p_value ->> 'cohort_id')::uuid;
    when 'payment_instructions' then
      activate := coalesce((p_value ->> 'active')::boolean, true);
      update public.payment_settings
         set is_active = activate,
             verified_at = case when activate then now() end,
             verified_by = case when activate then auth.uid() end,
             updated_at = now();
    else
      raise exception 'Unknown confirmation' using errcode = '22023';
  end case;
  insert into public.audit_logs (actor_id, action, resource_type, resource_id, details)
  values (auth.uid(), 'setting.confirmed', 'academy', p_key, p_value);
end;
$$;

-- ---------------------------------------------------------------------------
-- Access
-- ---------------------------------------------------------------------------
alter table public.programmes enable row level security;
alter table public.cohorts enable row level security;
alter table public.cohort_instructors enable row level security;
alter table public.instructor_availability enable row level security;
alter table public.courses enable row level security;
alter table public.modules enable row level security;
alter table public.lessons enable row level security;
alter table public.lesson_materials enable row level security;
alter table public.lesson_progress enable row level security;
alter table public.packages enable row level security;
alter table public.promotions enable row level security;
alter table public.promotion_packages enable row level security;
alter table public.academy_settings enable row level security;
alter table public.payment_settings enable row level security;
alter table public.enrolments enable row level security;

create policy programmes_select on public.programmes for select
  using (is_published or public.is_staff());
create policy programmes_write on public.programmes for all using (public.is_ops()) with check (public.is_ops());

create policy cohorts_select on public.cohorts for select
  using (is_published or public.manages_cohort(id) or public.is_finance()
         or exists (select 1 from public.enrolments e
                    where e.student_id = auth.uid() and e.cohort_id = cohorts.id));
create policy cohorts_write on public.cohorts for all using (public.is_ops()) with check (public.is_ops());

-- Students may see who teaches a cohort they are enrolled in.
create policy cohort_instructors_select on public.cohort_instructors for select
  using (public.is_staff()
         or exists (select 1 from public.enrolments e
                    where e.student_id = auth.uid() and e.cohort_id = cohort_instructors.cohort_id));
create policy cohort_instructors_write on public.cohort_instructors for all
  using (public.is_ops()) with check (public.is_ops());

create policy instructor_availability_select on public.instructor_availability for select
  using (instructor_id = auth.uid() or public.is_ops()
         or exists (select 1 from public.cohort_instructors ci
                    join public.enrolments e on e.cohort_id = ci.cohort_id and e.student_id = auth.uid()
                    where ci.instructor_id = instructor_availability.instructor_id));
create policy instructor_availability_write on public.instructor_availability for all
  using ((instructor_id = auth.uid() and public.current_role() = 'instructor') or public.is_ops())
  with check ((instructor_id = auth.uid() and public.current_role() = 'instructor') or public.is_ops());

create policy courses_select on public.courses for select
  using (is_published or public.teaches_programme(programme_id));
create policy courses_write on public.courses for all using (public.is_ops()) with check (public.is_ops());

create policy modules_select on public.modules for select
  using (is_published or exists (select 1 from public.courses c
                                 where c.id = modules.course_id and public.teaches_programme(c.programme_id)));
create policy modules_write on public.modules for all using (public.is_ops()) with check (public.is_ops());

create policy lessons_select on public.lessons for select
  using (public.can_view_lesson(id) or public.is_ops()
         or exists (select 1 from public.modules m
                    join public.courses c on c.id = m.course_id
                    where m.id = lessons.module_id and public.teaches_programme(c.programme_id)));
create policy lessons_write on public.lessons for all using (public.is_ops()) with check (public.is_ops());

create policy lesson_materials_select on public.lesson_materials for select
  using (public.can_view_lesson(lesson_id) or public.is_ops()
         or exists (select 1 from public.lessons l
                    join public.modules m on m.id = l.module_id
                    join public.courses c on c.id = m.course_id
                    where l.id = lesson_materials.lesson_id and public.teaches_programme(c.programme_id)));
create policy lesson_materials_write on public.lesson_materials for all
  using (public.is_ops()) with check (public.is_ops());

-- Instructors see progress only for students in cohorts they teach.
create policy lesson_progress_select on public.lesson_progress for select
  using (student_id = auth.uid() or public.is_ops()
         or exists (select 1 from public.enrolments e
                    join public.cohort_instructors ci on ci.cohort_id = e.cohort_id
                    where e.student_id = lesson_progress.student_id and ci.instructor_id = auth.uid()));
create policy lesson_progress_write on public.lesson_progress for all
  using (student_id = auth.uid() and public.can_view_lesson(lesson_id))
  with check (student_id = auth.uid() and public.can_view_lesson(lesson_id));

create policy packages_select on public.packages for select
  using (is_published or public.is_ops() or public.is_finance());
create policy packages_write on public.packages for all using (public.is_ops()) with check (public.is_ops());

create policy promotions_select on public.promotions for select
  using (status = 'published' or public.is_ops());
create policy promotions_write on public.promotions for all using (public.is_ops()) with check (public.is_ops());

create policy promotion_packages_select on public.promotion_packages for select using (public.is_ops());
create policy promotion_packages_write on public.promotion_packages for all
  using (public.is_ops()) with check (public.is_ops());

create policy academy_settings_select on public.academy_settings for select using (public.is_ops());
create policy academy_settings_write on public.academy_settings for update
  using (public.is_ops()) with check (public.is_ops());

create policy payment_settings_select on public.payment_settings for select using (public.is_ceo());
create policy payment_settings_write on public.payment_settings for update
  using (public.is_ceo()) with check (public.is_ceo());

create policy enrolments_select on public.enrolments for select
  using (student_id = auth.uid() or public.is_ops() or public.is_finance() or public.manages_cohort(cohort_id));

grant select, insert, update, delete on
  public.programmes, public.cohorts, public.cohort_instructors, public.instructor_availability,
  public.courses, public.modules, public.lessons, public.lesson_materials, public.lesson_progress,
  public.packages, public.promotions, public.promotion_packages,
  public.academy_settings, public.payment_settings
  to authenticated, service_role;
grant select on public.enrolments to authenticated, service_role;
grant all on public.enrolments to service_role;

-- Students only toggle their own lesson progress.
revoke insert, update, delete on public.lesson_progress from authenticated;
grant insert (student_id, lesson_id, is_completed, completed_at),
      update (is_completed, completed_at, updated_at) on public.lesson_progress to authenticated;

-- Confirmation flags are CEO-only and change through `ceo_confirm_setting`.
revoke insert, delete on public.academy_settings from authenticated;
revoke update on public.academy_settings from authenticated;
grant update (primary_programme_id, enquiry_phone, enquiry_email, about_text, allow_auto_admit_on_payment,
              default_classroom_capacity, mentorship_session_minutes, certificate_requirements,
              internship_eligibility, updated_at) on public.academy_settings to authenticated;
revoke insert, delete on public.payment_settings from authenticated;
revoke update on public.payment_settings from authenticated;
grant update (bank_name, account_name, account_number, note, updated_at) on public.payment_settings to authenticated;

grant select on public.public_programmes to anon, authenticated, service_role;
grant select on public.curriculum_outline to anon, authenticated, service_role;
grant select on public.public_package_pricing to anon, authenticated, service_role;
grant select on public.public_active_promotion to anon, authenticated, service_role;
grant select on public.public_academy_contact to anon, authenticated, service_role;
grant select on public.staff_academy_settings to authenticated, service_role;
grant select on public.checkout_payment_instructions to authenticated, service_role;

revoke all on function public.teaches_programme(uuid) from public, anon;
revoke all on function public.manages_cohort(uuid) from public, anon;
revoke all on function public.is_enrolled_in_cohort(uuid) from public, anon;
revoke all on function public.has_package_feature(text) from public, anon;
revoke all on function public.can_view_lesson(uuid) from public, anon;
revoke all on function public.active_promotion_id(uuid, timestamptz) from public, anon;
revoke all on function public.effective_discount(uuid, timestamptz) from public, anon;
revoke all on function public.effective_price(uuid, timestamptz) from public, anon;
revoke all on function public.promotion_overlaps(uuid, timestamptz, timestamptz) from public, anon;
revoke all on function public.ceo_confirm_setting(text, jsonb) from public, anon;

grant execute on function public.teaches_programme(uuid), public.manages_cohort(uuid),
  public.is_enrolled_in_cohort(uuid), public.has_package_feature(text), public.can_view_lesson(uuid)
  to authenticated, service_role;
grant execute on function public.active_promotion_id(uuid, timestamptz), public.effective_discount(uuid, timestamptz),
  public.effective_price(uuid, timestamptz) to anon, authenticated, service_role;
grant execute on function public.ceo_confirm_setting(text, jsonb) to authenticated, service_role;
