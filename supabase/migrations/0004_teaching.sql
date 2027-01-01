-- 0004_teaching.sql
-- Live class sessions and attendance, the classroom's persisted messages and
-- questions, WebRTC signalling rows, one-on-one mentorship, extra practical
-- guidance and Premium personalised support.

create table public.class_sessions (
  id uuid primary key default gen_random_uuid(),
  cohort_id uuid not null references public.cohorts (id) on delete cascade,
  lesson_id uuid references public.lessons (id) on delete set null,
  host_instructor_id uuid references public.profiles (id) on delete set null,
  title text not null,
  description text not null default '',
  -- `class` (all packages), `trading` (Premium live trading room), `mentorship` (private, two people)
  room_kind text not null default 'class' check (room_kind in ('class', 'trading', 'mentorship')),
  starts_at timestamptz not null,
  duration_minutes integer not null default 60 check (duration_minutes between 15 and 480),
  capacity integer check (capacity is null or capacity between 2 and 25),
  status text not null default 'scheduled' check (status in ('scheduled', 'live', 'ended', 'cancelled')),
  chart_symbol text,
  chart_state jsonb not null default '{}'::jsonb,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index class_sessions_cohort_start_idx on public.class_sessions (cohort_id, starts_at);
create index class_sessions_host_idx on public.class_sessions (host_instructor_id, starts_at);
create index class_sessions_status_idx on public.class_sessions (status);

create table public.class_attendance (
  session_id uuid not null references public.class_sessions (id) on delete cascade,
  student_id uuid not null references public.profiles (id) on delete cascade,
  -- NULL when the student never joined; such rows are recorded as absent.
  joined_at timestamptz,
  left_at timestamptz,
  last_heartbeat_at timestamptz,
  attended_seconds integer not null default 0,
  hand_raised boolean not null default false,
  status text not null default 'present' check (status in ('present', 'late', 'absent')),
  primary key (session_id, student_id)
);

create table public.session_messages (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.class_sessions (id) on delete cascade,
  sender_id uuid not null references public.profiles (id) on delete cascade,
  kind text not null default 'chat' check (kind in ('chat', 'question', 'system')),
  body text not null check (char_length(body) between 1 and 2000),
  reply_to uuid references public.session_messages (id) on delete set null,
  removed_at timestamptz,
  removed_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);

create index session_messages_session_idx on public.session_messages (session_id, created_at);

create table public.session_questions (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.class_sessions (id) on delete cascade,
  student_id uuid not null references public.profiles (id) on delete cascade,
  body text not null check (char_length(body) between 3 and 1000),
  status text not null default 'open' check (status in ('open', 'answered', 'dismissed')),
  answered_at timestamptz,
  answered_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);

-- Ephemeral WebRTC signalling and live classroom events. Cleared when a session ends.
create table public.classroom_signals (
  id bigint generated always as identity primary key,
  session_id uuid not null references public.class_sessions (id) on delete cascade,
  sender_id uuid not null references public.profiles (id) on delete cascade,
  event text not null,
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index classroom_signals_session_idx on public.classroom_signals (session_id, id);

create table public.mentor_profiles (
  mentor_id uuid primary key references public.profiles (id) on delete cascade,
  headline text not null default '',
  bio text not null default '',
  specialties text[] not null default '{}',
  is_accepting boolean not null default true,
  session_minutes integer not null default 30 check (session_minutes between 10 and 180),
  max_sessions_per_student integer not null default 4 check (max_sessions_per_student between 1 and 50),
  booking_window_days integer not null default 28 check (booking_window_days between 1 and 180),
  timezone text not null default 'Africa/Lagos',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.mentor_availability (
  id uuid primary key default gen_random_uuid(),
  mentor_id uuid not null references public.profiles (id) on delete cascade,
  weekday smallint not null check (weekday between 0 and 6),
  start_time time not null,
  end_time time not null,
  is_active boolean not null default true,
  unique (mentor_id, weekday, start_time, end_time),
  check (end_time > start_time)
);

create table public.mentorship_sessions (
  id uuid primary key default gen_random_uuid(),
  mentor_id uuid not null references public.profiles (id) on delete cascade,
  student_id uuid not null references public.profiles (id) on delete cascade,
  room_session_id uuid unique references public.class_sessions (id) on delete set null,
  starts_at timestamptz not null,
  duration_minutes integer not null default 30 check (duration_minutes between 10 and 180),
  topic text not null,
  student_notes text not null default '',
  mentor_notes text not null default '',
  status text not null default 'confirmed'
    check (status in ('confirmed', 'completed', 'cancelled', 'no_show')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  decided_at timestamptz,
  completed_at timestamptz,
  unique (mentor_id, starts_at)
);

create index mentorship_sessions_student_idx on public.mentorship_sessions (student_id, starts_at);

-- "More practical guidance": instructors add structured guidance for Premium students.
create table public.guidance_items (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles (id) on delete cascade,
  instructor_id uuid not null references public.profiles (id) on delete cascade,
  kind text not null default 'recommendation'
    check (kind in ('recommendation', 'review_session', 'portfolio_feedback', 'extra_assignment')),
  title text not null,
  body text not null default '',
  status text not null default 'open' check (status in ('open', 'acknowledged', 'completed')),
  due_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index guidance_items_student_idx on public.guidance_items (student_id, status);

-- "Personalised support": private Premium support requests.
create table public.support_requests (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles (id) on delete cascade,
  category text not null default 'general',
  subject text not null,
  body text not null,
  status text not null default 'open'
    check (status in ('open', 'in_progress', 'escalated', 'resolved', 'closed')),
  priority text not null default 'normal' check (priority in ('normal', 'high')),
  assigned_to uuid references public.profiles (id) on delete set null,
  attachment_key text,
  attachment_filename text,
  resolution_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.support_replies (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.support_requests (id) on delete cascade,
  author_id uuid not null references public.profiles (id) on delete cascade,
  body text not null check (char_length(body) between 1 and 5000),
  is_internal_note boolean not null default false,
  created_at timestamptz not null default now()
);

create index support_replies_request_idx on public.support_replies (request_id, created_at);

create or replace function public.student_has_feature(p_student_id uuid, p_feature text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.enrolments e
    join public.packages p on p.id = e.package_id
    join public.cohorts c on c.id = e.cohort_id
    where e.student_id = p_student_id
      and e.status in ('active', 'completed')
      and c.status <> 'archived'
      and coalesce((p.access ->> p_feature)::boolean, false)
  )
$$;

-- Instructors may guide a student when they teach one of that student's cohorts
-- and the student's package includes extra practical guidance.
create or replace function public.can_guide(p_student_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.is_ops()
     or (public.current_role() = 'instructor'
         and public.student_has_feature(p_student_id, 'guidance')
         and exists (select 1 from public.enrolments e
                     join public.cohort_instructors ci on ci.cohort_id = e.cohort_id
                     where e.student_id = p_student_id and e.status = 'active' and ci.instructor_id = auth.uid()))
$$;

-- ---------------------------------------------------------------------------
-- Classroom access
-- ---------------------------------------------------------------------------
create or replace function public.is_session_host(p_session_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.class_sessions s
                 where s.id = p_session_id and (s.host_instructor_id = auth.uid() or public.is_ops()))
$$;

-- The room can be entered shortly before the scheduled start and while it is live.
create or replace function public.can_join_session(p_session_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.class_sessions s
    where s.id = p_session_id
      and s.status in ('scheduled', 'live')
      and (s.status = 'live' or s.starts_at - interval '15 minutes' <= now())
      and (
        s.host_instructor_id = auth.uid()
        or public.is_ops()
        or (public.current_role() = 'instructor' and public.manages_cohort(s.cohort_id))
        or (s.room_kind = 'mentorship' and exists (
              select 1 from public.mentorship_sessions ms
              where ms.room_session_id = s.id and ms.student_id = auth.uid() and ms.status = 'confirmed'))
        or (s.room_kind <> 'mentorship' and public.is_enrolled_in_cohort(s.cohort_id)
            and (s.room_kind = 'class' or public.has_package_feature('trading_sessions')))
      )
  )
$$;

-- Reading the history of a cohort's sessions is allowed to everyone in that cohort.
create or replace function public.can_read_session(p_session_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.class_sessions s
    where s.id = p_session_id
      and (s.host_instructor_id = auth.uid()
           or public.is_ops()
           or (s.room_kind = 'mentorship' and exists (
                 select 1 from public.mentorship_sessions ms
                 where ms.room_session_id = s.id and (ms.student_id = auth.uid() or ms.mentor_id = auth.uid())))
           or (s.room_kind <> 'mentorship' and public.is_enrolled_in_cohort(s.cohort_id)
               and (s.room_kind = 'class' or public.has_package_feature('trading_sessions'))))
  )
$$;

-- ---------------------------------------------------------------------------
-- Scheduling
-- ---------------------------------------------------------------------------
create or replace function public.generate_cohort_sessions(
  p_cohort_id uuid,
  p_weekdays smallint[],
  p_start_time time,
  p_duration_minutes integer,
  p_replace_future boolean default false
) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  cohort public.cohorts;
  day date;
  starts_at timestamptz;
  host uuid;
  created integer := 0;
begin
  select * into cohort from public.cohorts where id = p_cohort_id;
  if not found then
    raise exception 'Cohort not found' using errcode = 'P0002';
  end if;
  if not public.manages_cohort(p_cohort_id) then
    raise exception 'You are not assigned to this cohort' using errcode = '42501';
  end if;
  if cohort.start_date is null or cohort.end_date is null then
    raise exception 'Set the cohort start and end dates first' using errcode = 'P0004';
  end if;
  if p_weekdays is null or array_length(p_weekdays, 1) is null
     or exists (select 1 from unnest(p_weekdays) d where d is null or d < 0 or d > 6) then
    raise exception 'Choose at least one valid weekday (0 = Sunday … 6 = Saturday)' using errcode = '22023';
  end if;
  if p_duration_minutes is null or p_duration_minutes not between 15 and 480 then
    raise exception 'Session length must be between 15 and 480 minutes' using errcode = '22023';
  end if;
  if p_replace_future then
    delete from public.class_sessions s
    where s.cohort_id = p_cohort_id and s.room_kind = 'class' and s.status = 'scheduled' and s.starts_at > now();
  end if;
  select instructor_id into host from public.cohort_instructors where cohort_id = p_cohort_id order by created_at limit 1;
  if public.current_role() = 'instructor' then
    host := auth.uid();
  end if;
  day := cohort.start_date;
  while day <= cohort.end_date loop
    if extract(dow from day)::smallint = any (p_weekdays) then
      starts_at := timezone(cohort.timezone, day::timestamp + p_start_time);
      if starts_at > now() then
        insert into public.class_sessions (
          cohort_id, host_instructor_id, title, room_kind, starts_at, duration_minutes, created_by
        ) values (
          p_cohort_id, host, cohort.name || ' — live class', 'class', starts_at, p_duration_minutes, auth.uid()
        );
        created := created + 1;
      end if;
    end if;
    day := day + 1;
  end loop;
  insert into public.audit_logs (actor_id, action, resource_type, resource_id, details)
  values (auth.uid(), 'class_sessions.generated', 'cohort', p_cohort_id::text, jsonb_build_object('created', created));
  perform public.notify_users(
    (select coalesce(array_agg(e.student_id), '{}') from public.enrolments e
     where e.cohort_id = p_cohort_id and e.status = 'active'),
    'Live class schedule updated', format('%s new live class session(s) were added to %s.', created, cohort.name),
    'class', '/app/classes');
  return created;
end;
$$;

-- Marks trusted code paths for row-level guards. Clients cannot set this themselves.
create or replace function public.guard_session_edit() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if current_setting('nairastock.trusted', true) = 'on' or auth.role() = 'service_role' then
    return case when tg_op = 'DELETE' then old else new end;
  end if;
  if tg_op = 'DELETE' then
    raise exception 'Sessions cannot be deleted directly' using errcode = '42501';
  end if;
  if tg_op = 'INSERT' then
    if new.status <> 'scheduled' then
      raise exception 'New sessions always start as scheduled' using errcode = '42501';
    end if;
    if public.current_role() = 'instructor' and (new.host_instructor_id is null or new.capacity is not null) then
      raise exception 'Instructors must host their own sessions and cannot set capacity' using errcode = '42501';
    end if;
    return new;
  end if;
  if new.status is distinct from old.status then
    raise exception 'Start, end or cancel a session from the classroom controls' using errcode = '42501';
  end if;
  if new.room_kind is distinct from old.room_kind or new.cohort_id is distinct from old.cohort_id then
    raise exception 'The kind and cohort of a session cannot be changed' using errcode = '42501';
  end if;
  if public.current_role() = 'instructor'
     and (new.host_instructor_id is distinct from old.host_instructor_id
          or new.capacity is distinct from old.capacity) then
    raise exception 'Instructors cannot reassign a session or change its capacity' using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger class_sessions_guard before insert or update or delete on public.class_sessions
  for each row execute function public.guard_session_edit();

create or replace function public.finalise_attendance(p_session_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  session public.class_sessions;
  required integer;
begin
  select * into session from public.class_sessions where id = p_session_id;
  if not found then
    return;
  end if;
  if session.room_kind = 'class' then
    insert into public.class_attendance (session_id, student_id, status)
    select p_session_id, e.student_id, 'absent'
    from public.enrolments e
    where e.cohort_id = session.cohort_id and e.status = 'active'
    on conflict (session_id, student_id) do nothing;
  end if;
  required := greatest(60, floor(session.duration_minutes * 60 * 0.6)::integer);
  -- Only students who actually joined accumulate time; never-joined rows stay absent.
  update public.class_attendance a
     set attended_seconds = a.attended_seconds + coalesce(least(120, greatest(0,
           floor(extract(epoch from (now() - coalesce(a.last_heartbeat_at, a.joined_at))))::integer)), 0),
         last_heartbeat_at = now(),
         left_at = coalesce(a.left_at, now()),
         hand_raised = false,
         status = case
                    when a.attended_seconds + coalesce(least(120, greatest(0,
                           floor(extract(epoch from (now() - coalesce(a.last_heartbeat_at, a.joined_at))))::integer)), 0) >= required
                         and a.joined_at is not null then
                      case when a.joined_at > session.starts_at + interval '10 minutes' then 'late' else 'present' end
                    else 'absent' end
   where a.session_id = p_session_id;
end;
$$;

create or replace function public.set_session_status(p_session_id uuid, p_status text)
returns public.class_sessions
language plpgsql security definer set search_path = '' as $$
declare
  session public.class_sessions;
  mentorship public.mentorship_sessions;
begin
  select * into session from public.class_sessions where id = p_session_id;
  if not found then
    raise exception 'Session not found' using errcode = 'P0002';
  end if;
  if not (public.is_ops() or session.host_instructor_id = auth.uid()
          or (public.current_role() = 'instructor' and public.manages_cohort(session.cohort_id))) then
    raise exception 'Only the host or an administrator can manage this session' using errcode = '42501';
  end if;
  if p_status = 'live' then
    if session.status not in ('scheduled', 'ended') then
      raise exception 'Only a scheduled session can be started' using errcode = 'P0004';
    end if;
    if not public.is_ops() and session.starts_at - interval '30 minutes' > now() then
      raise exception 'A session can be started at most 30 minutes before its start time' using errcode = 'P0004';
    end if;
  elsif p_status = 'ended' then
    if session.status <> 'live' then
      raise exception 'Only a live session can be ended' using errcode = 'P0004';
    end if;
  elsif p_status = 'cancelled' then
    if session.status <> 'scheduled' then
      raise exception 'Only a scheduled session can be cancelled' using errcode = 'P0004';
    end if;
  else
    raise exception 'Session status must be live, ended or cancelled' using errcode = '22023';
  end if;

  perform set_config('nairastock.trusted', 'on', true);
  update public.class_sessions set status = p_status, updated_at = now()
  where id = p_session_id returning * into session;

  if p_status = 'ended' then
    perform public.finalise_attendance(p_session_id);
    delete from public.classroom_signals where session_id = p_session_id;
    update public.mentorship_sessions
       set status = 'completed', completed_at = now(), decided_at = now()
     where room_session_id = p_session_id and status = 'confirmed';
  elsif p_status = 'cancelled' then
    update public.mentorship_sessions
       set status = 'cancelled', decided_at = now()
     where room_session_id = p_session_id and status = 'confirmed';
    perform public.notify_users(
      (select coalesce(array_agg(e.student_id), '{}') from public.enrolments e
       where e.cohort_id = session.cohort_id and e.status = 'active'),
      'Class cancelled', format('"%s" on %s was cancelled.', session.title,
        to_char(session.starts_at at time zone (select c.timezone from public.cohorts c where c.id = session.cohort_id), 'DY, DD Mon HH12:MI AM')),
      'class', '/app/classes');
  end if;
  insert into public.audit_logs (actor_id, action, resource_type, resource_id, details)
  values (auth.uid(), 'class_session.status', 'class_session', p_session_id::text, jsonb_build_object('status', p_status));
  return session;
end;
$$;

-- Students report join / heartbeat / leave; the server accumulates attended time.
create or replace function public.record_attendance(p_session_id uuid, p_action text)
returns public.class_attendance
language plpgsql security definer set search_path = '' as $$
declare
  row public.class_attendance;
  capacity integer;
begin
  if not public.can_join_session(p_session_id) then
    raise exception 'You cannot join this session' using errcode = '42501';
  end if;
  if p_action not in ('join', 'heartbeat', 'leave') then
    raise exception 'Attendance action must be join, heartbeat or leave' using errcode = '22023';
  end if;
  if p_action = 'join' then
    -- The host takes one of the seats; everyone else who has joined takes one each.
    select s.capacity into capacity from public.class_sessions s where s.id = p_session_id;
    if capacity is not null and (
      select count(*) from public.class_attendance a
      where a.session_id = p_session_id and a.student_id <> auth.uid() and a.joined_at is not null
    ) >= capacity - 1 then
      raise exception 'This session is full' using errcode = 'P0004';
    end if;
  end if;
  insert into public.class_attendance (session_id, student_id, joined_at, last_heartbeat_at)
  values (p_session_id, auth.uid(), now(), now())
  on conflict (session_id, student_id) do update
    set joined_at = coalesce(public.class_attendance.joined_at, now()),
        last_heartbeat_at = case
                              when public.class_attendance.left_at is null and public.class_attendance.joined_at is not null
                              then public.class_attendance.last_heartbeat_at
                              else now() end,
        left_at = null,
        status = case when public.class_attendance.status = 'absent' then 'present' else public.class_attendance.status end
  returning * into row;
  if p_action in ('heartbeat', 'leave') then
    update public.class_attendance a
       set attended_seconds = a.attended_seconds + coalesce(least(120, greatest(0,
             floor(extract(epoch from (now() - coalesce(a.last_heartbeat_at, a.joined_at))))::integer)), 0),
           last_heartbeat_at = now(),
           left_at = case when p_action = 'leave' then now() else a.left_at end
     where a.session_id = p_session_id and a.student_id = auth.uid()
     returning * into row;
  end if;
  return row;
end;
$$;

create or replace function public.set_hand_raised(p_session_id uuid, p_raised boolean)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.can_join_session(p_session_id) then
    raise exception 'You cannot join this session' using errcode = '42501';
  end if;
  insert into public.class_attendance (session_id, student_id, joined_at, last_heartbeat_at, hand_raised)
  values (p_session_id, auth.uid(), now(), now(), p_raised)
  on conflict (session_id, student_id) do update set hand_raised = p_raised;
end;
$$;

create or replace function public.set_question_status(p_question_id uuid, p_status text)
returns public.session_questions
language plpgsql security definer set search_path = '' as $$
declare
  question public.session_questions;
begin
  if p_status not in ('open', 'answered', 'dismissed') then
    raise exception 'Question status must be open, answered or dismissed' using errcode = '22023';
  end if;
  select * into question from public.session_questions where id = p_question_id;
  if not found then
    raise exception 'Question not found' using errcode = 'P0002';
  end if;
  if not public.is_session_host(question.session_id) then
    raise exception 'Only the host can update the question queue' using errcode = '42501';
  end if;
  update public.session_questions
     set status = p_status,
         answered_at = case when p_status = 'answered' then now() end,
         answered_by = case when p_status = 'answered' then auth.uid() end
   where id = p_question_id
   returning * into question;
  return question;
end;
$$;

create or replace function public.remove_session_message(p_message_id uuid)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.session_messages m where m.id = p_message_id) then
    raise exception 'Message not found' using errcode = 'P0002';
  end if;
  if not exists (select 1 from public.session_messages m where m.id = p_message_id and public.is_session_host(m.session_id)) then
    raise exception 'Only the host can remove messages' using errcode = '42501';
  end if;
  update public.session_messages
     set removed_at = now(), removed_by = auth.uid(), body = '[removed by the host]'
   where id = p_message_id;
end;
$$;

-- Shared chart state for the interactive live trading room.
create or replace function public.save_chart_state(p_session_id uuid, p_chart_state jsonb)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_session_host(p_session_id) then
    raise exception 'Only the host can change the shared chart' using errcode = '42501';
  end if;
  if pg_column_size(p_chart_state) > 65536 then
    raise exception 'Chart state is too large' using errcode = '22023';
  end if;
  perform set_config('nairastock.trusted', 'on', true);
  update public.class_sessions
     set chart_state = p_chart_state, chart_symbol = coalesce(p_chart_state ->> 'symbol', chart_symbol), updated_at = now()
   where id = p_session_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- One-on-one mentorship
-- ---------------------------------------------------------------------------
create or replace function public.request_mentorship(
  p_mentor_id uuid,
  p_starts_at timestamptz,
  p_topic text,
  p_student_notes text default ''
) returns public.mentorship_sessions
language plpgsql security definer set search_path = '' as $$
declare
  mentor public.mentor_profiles;
  cohort uuid;
  room public.class_sessions;
  result public.mentorship_sessions;
  ends_at timestamptz;
  local_time time;
begin
  if not public.has_package_feature('mentorship') then
    raise exception 'One-on-one mentorship is a Premium benefit' using errcode = '42501';
  end if;
  select * into mentor from public.mentor_profiles where mentor_id = p_mentor_id and is_accepting;
  if not found then
    raise exception 'This mentor is not accepting bookings' using errcode = 'P0002';
  end if;
  if p_topic is null or length(btrim(p_topic)) not between 5 and 200 then
    raise exception 'Enter a topic between 5 and 200 characters' using errcode = '22023';
  end if;
  if p_starts_at < now() + interval '2 hours' then
    raise exception 'Choose a slot at least two hours from now' using errcode = 'P0004';
  end if;
  if p_starts_at > now() + make_interval(days => mentor.booking_window_days) then
    raise exception 'This mentor takes bookings up to % days ahead', mentor.booking_window_days using errcode = 'P0004';
  end if;
  ends_at := p_starts_at + make_interval(mins => mentor.session_minutes);
  local_time := (p_starts_at at time zone mentor.timezone)::time;
  if not exists (
    select 1 from public.mentor_availability a
    where a.mentor_id = p_mentor_id and a.is_active
      and a.weekday = extract(dow from p_starts_at at time zone mentor.timezone)::smallint
      and a.start_time <= local_time and a.end_time >= local_time + make_interval(mins => mentor.session_minutes)
  ) then
    raise exception 'That time is outside the mentor''s published availability' using errcode = 'P0004';
  end if;
  if (select count(*) from public.mentorship_sessions m
      where m.mentor_id = p_mentor_id and m.student_id = auth.uid() and m.status in ('confirmed', 'completed'))
     >= mentor.max_sessions_per_student then
    raise exception 'You have used all % mentorship sessions with this mentor', mentor.max_sessions_per_student
      using errcode = 'P0004';
  end if;
  if exists (
    select 1 from public.mentorship_sessions m
    where m.mentor_id = p_mentor_id and m.status = 'confirmed'
      and tstzrange(m.starts_at, m.starts_at + make_interval(mins => m.duration_minutes), '[)')
          && tstzrange(p_starts_at, ends_at, '[)')
  ) or exists (
    select 1 from public.class_sessions s
    where s.host_instructor_id = p_mentor_id and s.status in ('scheduled', 'live')
      and tstzrange(s.starts_at, s.starts_at + make_interval(mins => s.duration_minutes), '[)')
          && tstzrange(p_starts_at, ends_at, '[)')
  ) then
    raise exception 'The mentor already has a session at that time' using errcode = 'P0004';
  end if;
  select e.cohort_id into cohort from public.enrolments e
  where e.student_id = auth.uid() and e.status = 'active'
  order by e.activated_at desc nulls last limit 1;
  if cohort is null then
    raise exception 'You need an active enrolment to book mentorship' using errcode = 'P0004';
  end if;
  perform set_config('nairastock.trusted', 'on', true);
  insert into public.class_sessions (
    cohort_id, host_instructor_id, title, room_kind, starts_at, duration_minutes, capacity, created_by
  ) values (
    cohort, p_mentor_id, 'Mentorship: ' || btrim(p_topic), 'mentorship', p_starts_at, mentor.session_minutes, 2, auth.uid()
  ) returning * into room;
  insert into public.mentorship_sessions (
    mentor_id, student_id, room_session_id, starts_at, duration_minutes, topic, student_notes, status
  ) values (
    p_mentor_id, auth.uid(), room.id, p_starts_at, mentor.session_minutes, btrim(p_topic), p_student_notes, 'confirmed'
  ) returning * into result;
  insert into public.audit_logs (actor_id, action, resource_type, resource_id, details)
  values (auth.uid(), 'mentorship.booked', 'mentorship_session', result.id::text, jsonb_build_object('mentor_id', p_mentor_id, 'starts_at', p_starts_at));
  perform public.notify_users(array[p_mentor_id], 'New mentorship booking',
    format('A mentorship session on "%s" was booked for %s.', btrim(p_topic), to_char(p_starts_at, 'DY, DD Mon HH12:MI AM "UTC"')),
    'mentorship', '/app/mentorship');
  return result;
end;
$$;

create or replace function public.set_mentorship_status(
  p_session_id uuid, p_status text, p_note text default null
) returns public.mentorship_sessions
language plpgsql security definer set search_path = '' as $$
declare
  session public.mentorship_sessions;
  is_mentor boolean;
  is_student boolean;
begin
  select * into session from public.mentorship_sessions where id = p_session_id;
  if not found then
    raise exception 'Mentorship session not found' using errcode = 'P0002';
  end if;
  is_mentor := session.mentor_id = auth.uid();
  is_student := session.student_id = auth.uid();
  if not (is_mentor or is_student or public.is_ops()) then
    raise exception 'This mentorship session is private' using errcode = '42501';
  end if;
  if session.status <> 'confirmed' then
    raise exception 'This mentorship session has already been closed' using errcode = 'P0004';
  end if;
  if p_status not in ('completed', 'cancelled', 'no_show') then
    raise exception 'Mentorship status must be completed, cancelled or no-show' using errcode = '22023';
  end if;
  if is_student and p_status <> 'cancelled' then
    raise exception 'Students can only cancel a booking' using errcode = '42501';
  end if;
  if is_student and session.starts_at < now() + interval '2 hours' then
    raise exception 'A booking can be cancelled up to two hours before it starts' using errcode = 'P0004';
  end if;
  update public.mentorship_sessions
     set status = p_status, decided_at = now(), completed_at = case when p_status = 'completed' then now() end
   where id = p_session_id
   returning * into session;
  if p_status = 'cancelled' then
    perform set_config('nairastock.trusted', 'on', true);
    update public.class_sessions set status = 'cancelled', updated_at = now()
    where id = session.room_session_id and status = 'scheduled';
  end if;
  insert into public.audit_logs (actor_id, action, resource_type, resource_id, details)
  values (auth.uid(), 'mentorship.status', 'mentorship_session', p_session_id::text, jsonb_build_object('status', p_status));
  perform public.notify_users(
    case when is_mentor then array[session.student_id] else array[session.mentor_id] end,
    case p_status when 'cancelled' then 'Mentorship session cancelled' when 'no_show' then 'Mentorship session marked as missed'
                  else 'Mentorship session completed' end,
    coalesce(p_note, ''), 'mentorship', '/app/mentorship');
  return session;
end;
$$;

create or replace function public.save_mentorship_notes(p_session_id uuid, p_notes text)
returns public.mentorship_sessions
language plpgsql security definer set search_path = '' as $$
declare
  result public.mentorship_sessions;
begin
  if not exists (select 1 from public.mentorship_sessions m
                 where m.id = p_session_id and (m.mentor_id = auth.uid() or public.is_ops())) then
    raise exception 'Only the mentor can write session notes' using errcode = '42501';
  end if;
  if p_notes is null or length(p_notes) > 5000 then
    raise exception 'Notes are limited to 5000 characters' using errcode = '22023';
  end if;
  update public.mentorship_sessions set mentor_notes = p_notes where id = p_session_id
  returning * into result;
  return result;
end;
$$;

-- ---------------------------------------------------------------------------
-- Personalised support
-- ---------------------------------------------------------------------------
create or replace function public.assign_support_request(p_request_id uuid, p_assignee_id uuid)
returns public.support_requests
language plpgsql security definer set search_path = '' as $$
declare
  request public.support_requests;
begin
  if not public.is_support() then
    raise exception 'Only support staff can assign requests' using errcode = '42501';
  end if;
  select * into request from public.support_requests where id = p_request_id;
  if not found then
    raise exception 'Request not found' using errcode = 'P0002';
  end if;
  if not exists (select 1 from public.profiles p
                 where p.id = p_assignee_id and p.is_active and p.role in ('support', 'instructor', 'admin', 'ceo')) then
    raise exception 'Requests can only be assigned to support staff or instructors' using errcode = '22023';
  end if;
  update public.support_requests
     set assigned_to = p_assignee_id, status = case when status = 'open' then 'in_progress' else status end, updated_at = now()
   where id = p_request_id
   returning * into request;
  perform public.notify_users(array[p_assignee_id], 'Support request assigned to you',
    request.subject, 'support', '/app/support');
  return request;
end;
$$;

create or replace function public.set_support_request_status(
  p_request_id uuid, p_status text, p_resolution_note text default null
) returns public.support_requests
language plpgsql security definer set search_path = '' as $$
declare
  request public.support_requests;
  is_owner boolean;
  is_handler boolean;
begin
  select * into request from public.support_requests where id = p_request_id;
  if not found then
    raise exception 'Request not found' using errcode = 'P0002';
  end if;
  is_owner := request.student_id = auth.uid();
  is_handler := public.is_support() or public.manages_cohort(
    (select e.cohort_id from public.enrolments e where e.student_id = request.student_id and e.status = 'active' limit 1));
  if not (is_owner or is_handler) then
    raise exception 'This support request is private' using errcode = '42501';
  end if;
  if is_owner and p_status not in ('closed', 'resolved') then
    raise exception 'You can only close your own request' using errcode = '42501';
  end if;
  if p_status not in ('open', 'in_progress', 'escalated', 'resolved', 'closed') then
    raise exception 'Unknown support status' using errcode = '22023';
  end if;
  update public.support_requests
     set status = p_status,
         resolution_note = coalesce(p_resolution_note, resolution_note),
         updated_at = now()
   where id = p_request_id
   returning * into request;
  if not is_owner then
    perform public.notify_users(array[request.student_id],
      case p_status when 'resolved' then 'Your support request was resolved' when 'escalated' then 'Your support request was escalated'
                    when 'closed' then 'Your support request was closed' else 'Update on your support request' end,
      coalesce(p_resolution_note, request.subject), 'support', '/app/support');
  end if;
  return request;
end;
$$;

-- ---------------------------------------------------------------------------
-- Access
-- ---------------------------------------------------------------------------
alter table public.class_sessions enable row level security;
alter table public.class_attendance enable row level security;
alter table public.session_messages enable row level security;
alter table public.session_questions enable row level security;
alter table public.classroom_signals enable row level security;
alter table public.mentor_profiles enable row level security;
alter table public.mentor_availability enable row level security;
alter table public.mentorship_sessions enable row level security;
alter table public.guidance_items enable row level security;
alter table public.support_requests enable row level security;
alter table public.support_replies enable row level security;

create policy class_sessions_select on public.class_sessions for select using (
  public.manages_cohort(cohort_id)
  or (room_kind = 'class' and public.is_enrolled_in_cohort(cohort_id))
  or (room_kind = 'trading' and public.is_enrolled_in_cohort(cohort_id) and public.has_package_feature('trading_sessions'))
  or (room_kind = 'mentorship' and (host_instructor_id = auth.uid() or exists (
        select 1 from public.mentorship_sessions ms
        where ms.room_session_id = class_sessions.id and ms.student_id = auth.uid())))
);
create policy class_sessions_write on public.class_sessions for insert
  with check (room_kind <> 'mentorship' and public.manages_cohort(cohort_id));
create policy class_sessions_update on public.class_sessions for update
  using (room_kind <> 'mentorship' and public.manages_cohort(cohort_id))
  with check (room_kind <> 'mentorship' and public.manages_cohort(cohort_id));
create policy class_sessions_delete on public.class_sessions for delete using (false);

create policy class_attendance_select on public.class_attendance for select
  using (student_id = auth.uid() or public.manages_cohort(
    (select s.cohort_id from public.class_sessions s where s.id = class_attendance.session_id)));

create policy session_messages_select on public.session_messages for select
  using (public.can_read_session(session_id) and (removed_at is null or public.is_session_host(session_id)));
create policy session_messages_insert on public.session_messages for insert
  with check (public.can_join_session(session_id) and sender_id = auth.uid() and kind in ('chat', 'question'));

create policy session_questions_select on public.session_questions for select
  using (public.can_read_session(session_id));
create policy session_questions_insert on public.session_questions for insert
  with check (public.can_join_session(session_id) and student_id = auth.uid());

create policy classroom_signals_select on public.classroom_signals for select
  using (public.can_join_session(session_id));
create policy classroom_signals_insert on public.classroom_signals for insert
  with check (public.can_join_session(session_id) and sender_id = auth.uid());

create policy mentor_profiles_select on public.mentor_profiles for select using (public.is_active_account());
create policy mentor_profiles_write on public.mentor_profiles for all
  using ((public.current_role() = 'instructor' and mentor_id = auth.uid()) or public.is_ops())
  with check ((public.current_role() = 'instructor' and mentor_id = auth.uid()) or public.is_ops());

create policy mentor_availability_select on public.mentor_availability for select using (public.is_active_account());
create policy mentor_availability_write on public.mentor_availability for all
  using ((public.current_role() = 'instructor' and mentor_id = auth.uid()) or public.is_ops())
  with check ((public.current_role() = 'instructor' and mentor_id = auth.uid()) or public.is_ops());

create policy mentorship_sessions_select on public.mentorship_sessions for select
  using (student_id = auth.uid() or mentor_id = auth.uid() or public.is_ops());

create policy guidance_items_select on public.guidance_items for select
  using (student_id = auth.uid() or instructor_id = auth.uid() or public.is_ops());
create policy guidance_items_insert on public.guidance_items for insert
  with check (instructor_id = auth.uid() and public.can_guide(student_id));
create policy guidance_items_update on public.guidance_items for update
  using (student_id = auth.uid() or public.is_ops()) with check (student_id = auth.uid() or public.is_ops());

create policy support_requests_select on public.support_requests for select
  using (student_id = auth.uid() or public.is_support() or public.manages_cohort(
    (select e.cohort_id from public.enrolments e where e.student_id = support_requests.student_id and e.status = 'active' limit 1)));
create policy support_requests_insert on public.support_requests for insert
  with check (student_id = auth.uid() and status = 'open' and public.has_package_feature('premium_support'));

create policy support_replies_select on public.support_replies for select
  using (exists (select 1 from public.support_requests r
                 where r.id = support_replies.request_id
                   and (r.student_id = auth.uid() or public.is_support() or public.manages_cohort(
                     (select e.cohort_id from public.enrolments e where e.student_id = r.student_id and e.status = 'active' limit 1))))
         and (not is_internal_note or public.is_support() or author_id = auth.uid()));
create policy support_replies_insert on public.support_replies for insert
  with check (exists (select 1 from public.support_requests r
                      where r.id = support_replies.request_id
                        and (r.student_id = auth.uid() or public.is_support() or public.manages_cohort(
                          (select e.cohort_id from public.enrolments e where e.student_id = r.student_id and e.status = 'active' limit 1))))
              and author_id = auth.uid());

do $$
declare
  t text;
begin
  foreach t in array array['class_sessions', 'mentorship_sessions', 'guidance_items', 'support_requests']
  loop
    execute format('create trigger %I before update on public.%I for each row execute function public.touch_updated_at()', t || '_touch', t);
  end loop;
end $$;

create trigger class_sessions_audit after update of status on public.class_sessions
  for each row execute function public.audit_row_changed();
create trigger mentorship_sessions_audit after insert or update or delete on public.mentorship_sessions
  for each row execute function public.audit_row_changed();

grant select on
  public.class_sessions, public.class_attendance, public.session_messages, public.session_questions,
  public.classroom_signals, public.mentor_profiles, public.mentor_availability, public.mentorship_sessions,
  public.guidance_items, public.support_requests, public.support_replies
  to authenticated, service_role;
grant insert, update, delete on
  public.class_sessions, public.session_messages, public.session_questions, public.classroom_signals,
  public.mentor_profiles, public.mentor_availability, public.guidance_items, public.support_requests,
  public.support_replies
  to authenticated, service_role;
grant all on public.class_attendance, public.mentorship_sessions to service_role;

revoke all on public.class_attendance, public.mentorship_sessions from anon;
-- Attendance and mentorship records are only written through the trusted functions.
revoke insert, update, delete on public.class_attendance from authenticated;
revoke insert, update, delete on public.mentorship_sessions from authenticated;
-- Chat is immutable; removal happens through the host's moderation function.
revoke update, delete on public.session_messages, public.session_questions from authenticated;
revoke update, delete on public.classroom_signals from authenticated;
-- Students only acknowledge guidance; instructors and administrators manage it.
revoke update on public.guidance_items from authenticated;
grant update (status, updated_at) on public.guidance_items to authenticated;
revoke update, delete on public.support_requests from authenticated;
revoke update, delete on public.support_replies from authenticated;
revoke insert, update, delete on public.mentor_profiles, public.mentor_availability from anon;

revoke all on function public.student_has_feature(uuid, text) from public, anon;
revoke all on function public.can_guide(uuid) from public, anon;
revoke all on function public.is_session_host(uuid) from public, anon;
revoke all on function public.can_join_session(uuid) from public, anon;
revoke all on function public.can_read_session(uuid) from public, anon;
revoke all on function public.generate_cohort_sessions(uuid, smallint[], time, integer, boolean) from public, anon;
revoke all on function public.guard_session_edit() from public, anon;
revoke all on function public.finalise_attendance(uuid) from public, anon, authenticated;
revoke all on function public.set_session_status(uuid, text) from public, anon;
revoke all on function public.record_attendance(uuid, text) from public, anon;
revoke all on function public.set_hand_raised(uuid, boolean) from public, anon;
revoke all on function public.set_question_status(uuid, text) from public, anon;
revoke all on function public.remove_session_message(uuid) from public, anon;
revoke all on function public.save_chart_state(uuid, jsonb) from public, anon;
revoke all on function public.request_mentorship(uuid, timestamptz, text, text) from public, anon;
revoke all on function public.set_mentorship_status(uuid, text, text) from public, anon;
revoke all on function public.save_mentorship_notes(uuid, text) from public, anon;
revoke all on function public.assign_support_request(uuid, uuid) from public, anon;
revoke all on function public.set_support_request_status(uuid, text, text) from public, anon;

grant execute on function public.student_has_feature(uuid, text), public.can_guide(uuid) to authenticated, service_role;
grant execute on function public.is_session_host(uuid), public.can_join_session(uuid), public.can_read_session(uuid)
  to authenticated, service_role;
grant execute on function public.finalise_attendance(uuid) to service_role;
grant execute on function public.generate_cohort_sessions(uuid, smallint[], time, integer, boolean),
  public.set_session_status(uuid, text), public.record_attendance(uuid, text), public.set_hand_raised(uuid, boolean),
  public.set_question_status(uuid, text), public.remove_session_message(uuid), public.save_chart_state(uuid, jsonb),
  public.request_mentorship(uuid, timestamptz, text, text), public.set_mentorship_status(uuid, text, text),
  public.save_mentorship_notes(uuid, text), public.assign_support_request(uuid, uuid),
  public.set_support_request_status(uuid, text, text)
  to authenticated, service_role;
