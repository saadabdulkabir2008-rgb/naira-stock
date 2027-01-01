-- 0005_assessments_community.sql
-- Assignments and grading, auto-graded assessments (answer keys stay server-side),
-- and the learning community: channels, threads, posts, reporting and moderation.

create table public.assignments (
  id uuid primary key default gen_random_uuid(),
  cohort_id uuid not null references public.cohorts (id) on delete cascade,
  lesson_id uuid references public.lessons (id) on delete set null,
  title text not null,
  instructions text not null default '',
  kind text not null default 'assignment' check (kind in ('assignment', 'practical')),
  due_at timestamptz,
  max_score numeric (6, 2) not null default 100 check (max_score > 0),
  is_premium_only boolean not null default false,
  is_published boolean not null default true,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.submissions (
  id uuid primary key default gen_random_uuid(),
  assignment_id uuid not null references public.assignments (id) on delete cascade,
  student_id uuid not null references public.profiles (id) on delete cascade,
  body text not null default '',
  attachment_key text,
  attachment_filename text,
  status text not null default 'submitted'
    check (status in ('submitted', 'under_review', 'graded', 'returned')),
  score numeric (6, 2),
  feedback text,
  attempt integer not null default 1 check (attempt > 0),
  submitted_at timestamptz not null default now(),
  graded_at timestamptz,
  graded_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (assignment_id, student_id),
  check (score is null or score >= 0)
);

create table public.assessments (
  id uuid primary key default gen_random_uuid(),
  cohort_id uuid not null references public.cohorts (id) on delete cascade,
  title text not null,
  instructions text not null default '',
  pass_mark integer not null default 60 check (pass_mark between 1 and 100),
  duration_minutes integer,
  is_premium_only boolean not null default false,
  is_published boolean not null default true,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.assessment_questions (
  id uuid primary key default gen_random_uuid(),
  assessment_id uuid not null references public.assessments (id) on delete cascade,
  prompt text not null,
  options jsonb not null,
  points integer not null default 1 check (points > 0),
  order_index integer not null default 0,
  check (jsonb_typeof(options) = 'array' and jsonb_array_length(options) between 2 and 6)
);

-- Only teaching staff and the grading function can read the key.
create table public.assessment_answer_keys (
  question_id uuid primary key references public.assessment_questions (id) on delete cascade,
  answer_index integer not null check (answer_index >= 0)
);

create table public.assessment_attempts (
  id uuid primary key default gen_random_uuid(),
  assessment_id uuid not null references public.assessments (id) on delete cascade,
  student_id uuid not null references public.profiles (id) on delete cascade,
  answers jsonb not null default '{}'::jsonb,
  score numeric (6, 2),
  passed boolean,
  started_at timestamptz not null default now(),
  submitted_at timestamptz,
  unique (assessment_id, student_id)
);

create table public.discussion_channels (
  id uuid primary key default gen_random_uuid(),
  programme_id uuid references public.programmes (id) on delete cascade,
  cohort_id uuid references public.cohorts (id) on delete cascade,
  course_id uuid references public.courses (id) on delete cascade,
  lesson_id uuid references public.lessons (id) on delete cascade,
  name text not null,
  description text not null default '',
  kind text not null default 'cohort' check (kind in ('programme', 'cohort', 'course', 'lesson')),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.discussion_threads (
  id uuid primary key default gen_random_uuid(),
  channel_id uuid not null references public.discussion_channels (id) on delete cascade,
  author_id uuid not null references public.profiles (id) on delete cascade,
  title text not null check (char_length(title) between 3 and 200),
  body text not null default '',
  is_pinned boolean not null default false,
  is_locked boolean not null default false,
  is_announcement boolean not null default false,
  is_archived boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index discussion_threads_channel_idx on public.discussion_threads (channel_id, created_at desc);

create table public.discussion_posts (
  id uuid primary key default gen_random_uuid(),
  thread_id uuid not null references public.discussion_threads (id) on delete cascade,
  author_id uuid not null references public.profiles (id) on delete cascade,
  body text not null check (char_length(body) between 1 and 10000),
  is_answer boolean not null default false,
  is_removed boolean not null default false,
  created_at timestamptz not null default now()
);

create index discussion_posts_thread_idx on public.discussion_posts (thread_id, created_at);

create table public.content_reports (
  id uuid primary key default gen_random_uuid(),
  thread_id uuid references public.discussion_threads (id) on delete cascade,
  post_id uuid references public.discussion_posts (id) on delete cascade,
  reporter_id uuid not null references public.profiles (id) on delete cascade,
  reason text not null,
  details text not null default '',
  status text not null default 'open' check (status in ('open', 'resolved', 'dismissed')),
  resolution_note text,
  resolved_by uuid references public.profiles (id) on delete set null,
  resolved_at timestamptz,
  created_at timestamptz not null default now(),
  check (thread_id is not null or post_id is not null)
);

-- ---------------------------------------------------------------------------
-- Access helpers
-- ---------------------------------------------------------------------------
create or replace function public.can_take_cohort_work(p_cohort_id uuid, p_premium_only boolean) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.is_enrolled_in_cohort(p_cohort_id)
     and (not coalesce(p_premium_only, false) or public.has_package_feature('premium_content'))
$$;

create or replace function public.can_grade_cohort(p_cohort_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.is_ops() or (public.current_role() = 'instructor' and public.manages_cohort(p_cohort_id))
$$;

-- The programme a channel belongs to, whichever way it was attached.
create or replace function public.channel_programme(p_channel_id uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select coalesce(
    c.programme_id,
    (select co.programme_id from public.cohorts co where co.id = c.cohort_id),
    (select k.programme_id from public.courses k where k.id = c.course_id),
    (select g.programme_id from public.lessons l
       join public.modules mo on mo.id = l.module_id
       join public.courses g on g.id = mo.course_id
      where l.id = c.lesson_id)
  )
  from public.discussion_channels c
  where c.id = p_channel_id
$$;

create or replace function public.can_access_channel(p_channel_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.discussion_channels c
    where c.id = p_channel_id and c.is_active
      and (
        (c.cohort_id is not null and public.is_enrolled_in_cohort(c.cohort_id))
        or (c.cohort_id is null and c.programme_id is not null and exists (
              select 1 from public.enrolments e join public.cohorts co on co.id = e.cohort_id
              where e.student_id = auth.uid() and e.status = 'active' and co.programme_id = c.programme_id))
      )
      and public.has_package_feature('community')
  )
$$;

create or replace function public.post_is_flagged(p_post_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.content_reports r where r.post_id = p_post_id)
$$;

-- Instructors moderate channels belonging to programmes or cohorts they teach.
create or replace function public.can_moderate_channel(p_channel_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.teaches_programme(public.channel_programme(p_channel_id))
$$;

-- ---------------------------------------------------------------------------
-- Grading and assessments
-- ---------------------------------------------------------------------------
create or replace function public.grade_submission(
  p_submission_id uuid,
  p_score numeric,
  p_feedback text,
  p_status text default 'graded'
) returns public.submissions
language plpgsql security definer set search_path = '' as $$
declare
  submission public.submissions;
  assignment public.assignments;
begin
  select * into submission from public.submissions where id = p_submission_id;
  if not found then
    raise exception 'Submission not found' using errcode = 'P0002';
  end if;
  select * into assignment from public.assignments where id = submission.assignment_id;
  if not public.can_grade_cohort(assignment.cohort_id) then
    raise exception 'You are not assigned to grade work for this cohort' using errcode = '42501';
  end if;
  if p_status not in ('graded', 'returned', 'under_review') then
    raise exception 'Status must be graded, returned or under review' using errcode = '22023';
  end if;
  if p_status = 'graded' and (p_score is null or p_score < 0 or p_score > assignment.max_score) then
    raise exception 'A graded submission needs a score between 0 and %', assignment.max_score using errcode = '22023';
  end if;
  update public.submissions
     set status = p_status,
         score = case when p_status = 'graded' then round(p_score, 2) else score end,
         feedback = coalesce(p_feedback, feedback),
         graded_at = case when p_status = 'graded' then now() else graded_at end,
         graded_by = case when p_status = 'graded' then auth.uid() else graded_by end,
         updated_at = now()
   where id = p_submission_id
   returning * into submission;
  insert into public.audit_logs (actor_id, action, resource_type, resource_id, details)
  values (auth.uid(), 'submission.graded', 'submission', p_submission_id::text,
          jsonb_build_object('status', p_status, 'score', p_score));
  perform public.notify_users(
    array[submission.student_id],
    case p_status when 'graded' then 'Your work has been graded' when 'returned' then 'Your submission was returned for revision'
                  else 'Your submission is being reviewed' end,
    assignment.title, 'assignment', '/app/assignments');
  return submission;
end;
$$;

create or replace function public.start_assessment(p_assessment_id uuid)
returns public.assessment_attempts
language plpgsql security definer set search_path = '' as $$
declare
  assessment public.assessments;
  attempt public.assessment_attempts;
begin
  select * into assessment from public.assessments
  where id = p_assessment_id and is_published
    and public.can_take_cohort_work(cohort_id, is_premium_only);
  if not found then
    raise exception 'Assessment not found' using errcode = 'P0002';
  end if;
  select * into attempt from public.assessment_attempts
  where assessment_id = p_assessment_id and student_id = auth.uid();
  if found then
    if attempt.submitted_at is not null then
      raise exception 'You have already submitted this assessment' using errcode = 'P0004';
    end if;
    return attempt;
  end if;
  insert into public.assessment_attempts (assessment_id, student_id)
  values (p_assessment_id, auth.uid())
  returning * into attempt;
  return attempt;
end;
$$;

-- Grading happens here, against keys the browser never receives.
create or replace function public.complete_assessment_attempt(p_attempt_id uuid, p_answers jsonb)
returns public.assessment_attempts
language plpgsql security definer set search_path = '' as $$
declare
  attempt public.assessment_attempts;
  assessment public.assessments;
  total numeric (8, 2);
  earned numeric (8, 2);
  percent numeric (6, 2);
begin
  select * into attempt from public.assessment_attempts
  where id = p_attempt_id and student_id = auth.uid();
  if not found then
    raise exception 'Attempt not found' using errcode = 'P0002';
  end if;
  select * into assessment from public.assessments where id = attempt.assessment_id;
  if attempt.submitted_at is not null then
    raise exception 'This assessment has already been submitted' using errcode = 'P0004';
  end if;
  if p_answers is null or jsonb_typeof(p_answers) <> 'object' then
    raise exception 'Answers must be an object keyed by question id' using errcode = '22023';
  end if;
  select coalesce(sum(q.points), 0), coalesce(sum(q.points) filter (
           where case when coalesce(p_answers ->> q.id::text, '') ~ '^\d+$'
                      then (p_answers ->> q.id::text)::integer end = k.answer_index), 0)
    into total, earned
  from public.assessment_questions q
  join public.assessment_answer_keys k on k.question_id = q.id
  where q.assessment_id = attempt.assessment_id;
  percent := case when total > 0 then round(earned / total * 100, 2) else 0 end;
  update public.assessment_attempts
     set answers = p_answers, score = percent, passed = percent >= assessment.pass_mark, submitted_at = now()
   where id = p_attempt_id
   returning * into attempt;
  return attempt;
end;
$$;

-- ---------------------------------------------------------------------------
-- Community moderation
-- ---------------------------------------------------------------------------
create or replace function public.report_content(
  p_reason text,
  p_details text default '',
  p_thread_id uuid default null,
  p_post_id uuid default null
) returns public.content_reports
language plpgsql security definer set search_path = '' as $$
declare
  channel uuid;
  report public.content_reports;
begin
  select channel_id into channel from public.discussion_threads
  where id = coalesce(p_thread_id, (select p.thread_id from public.discussion_posts p where p.id = p_post_id));
  if channel is null or not public.can_access_channel(channel) then
    raise exception 'You can only report content in a community you belong to' using errcode = '42501';
  end if;
  if p_reason is null or length(btrim(p_reason)) not between 3 and 100 then
    raise exception 'Choose a reason for the report' using errcode = '22023';
  end if;
  insert into public.content_reports (thread_id, post_id, reporter_id, reason, details)
  values (p_thread_id, p_post_id, auth.uid(), btrim(p_reason), left(coalesce(p_details, ''), 2000))
  returning * into report;
  return report;
end;
$$;

create or replace function public.moderate_thread(p_thread_id uuid, p_action text)
returns public.discussion_threads
language plpgsql security definer set search_path = '' as $$
declare
  thread public.discussion_threads;
begin
  select * into thread from public.discussion_threads where id = p_thread_id;
  if not found then
    raise exception 'Thread not found' using errcode = 'P0002';
  end if;
  if not public.can_moderate_channel(thread.channel_id) then
    raise exception 'You do not moderate this community' using errcode = '42501';
  end if;
  perform set_config('nairastock.trusted', 'on', true);
  update public.discussion_threads
     set is_pinned = case p_action when 'pin' then true when 'unpin' then false else is_pinned end,
         is_locked = case p_action when 'lock' then true when 'unlock' then false else is_locked end,
         is_archived = case p_action when 'archive' then true when 'restore' then false else is_archived end,
         updated_at = now()
   where id = p_thread_id
   returning * into thread;
  insert into public.audit_logs (actor_id, action, resource_type, resource_id, details)
  values (auth.uid(), 'thread.moderated', 'discussion_thread', p_thread_id::text, jsonb_build_object('action', p_action));
  return thread;
end;
$$;

create or replace function public.moderate_post(p_post_id uuid, p_action text)
returns public.discussion_posts
language plpgsql security definer set search_path = '' as $$
declare
  post public.discussion_posts;
begin
  select * into post from public.discussion_posts where id = p_post_id;
  if not found then
    raise exception 'Post not found' using errcode = 'P0002';
  end if;
  if not public.can_moderate_channel((select t.channel_id from public.discussion_threads t where t.id = post.thread_id)) then
    raise exception 'You do not moderate this community' using errcode = '42501';
  end if;
  if p_action not in ('remove', 'restore', 'mark_answer', 'unmark_answer') then
    raise exception 'Unknown moderation action' using errcode = '22023';
  end if;
  update public.discussion_posts
     set is_removed = case p_action when 'remove' then true when 'restore' then false else is_removed end,
         is_answer = case p_action when 'mark_answer' then true when 'unmark_answer' then false else is_answer end
   where id = p_post_id
   returning * into post;
  insert into public.audit_logs (actor_id, action, resource_type, resource_id, details)
  values (auth.uid(), 'post.moderated', 'discussion_post', p_post_id::text, jsonb_build_object('action', p_action));
  return post;
end;
$$;

create or replace function public.resolve_report(p_report_id uuid, p_status text, p_note text default null)
returns public.content_reports
language plpgsql security definer set search_path = '' as $$
declare
  report public.content_reports;
  channel uuid;
begin
  select * into report from public.content_reports where id = p_report_id;
  if not found then
    raise exception 'Report not found' using errcode = 'P0002';
  end if;
  select channel_id into channel from public.discussion_threads
  where id = coalesce(report.thread_id, (select p.thread_id from public.discussion_posts p where p.id = report.post_id));
  if not public.can_moderate_channel(channel) then
    raise exception 'You do not moderate this community' using errcode = '42501';
  end if;
  if p_status not in ('resolved', 'dismissed') then
    raise exception 'A report is resolved or dismissed' using errcode = '22023';
  end if;
  update public.content_reports
     set status = p_status, resolution_note = p_note, resolved_by = auth.uid(), resolved_at = now()
   where id = p_report_id
   returning * into report;
  return report;
end;
$$;

-- Only trusted moderation functions may change the thread's moderation flags.
create or replace function public.guard_thread_edit() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if current_setting('nairastock.trusted', true) = 'on' or auth.role() = 'service_role' then
    return new;
  end if;
  if new.is_pinned is distinct from old.is_pinned or new.is_locked is distinct from old.is_locked
     or new.is_archived is distinct from old.is_archived or new.is_announcement is distinct from old.is_announcement then
    raise exception 'Use the moderation controls to change thread status' using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger discussion_threads_guard before update on public.discussion_threads
  for each row execute function public.guard_thread_edit();

do $$
declare
  t text;
begin
  foreach t in array array['assignments', 'submissions', 'assessments', 'discussion_channels', 'discussion_threads']
  loop
    execute format('create trigger %I before update on public.%I for each row execute function public.touch_updated_at()', t || '_touch', t);
  end loop;
end $$;

create trigger submissions_audit after update on public.submissions
  for each row execute function public.audit_row_changed();

-- ---------------------------------------------------------------------------
-- Access
-- ---------------------------------------------------------------------------
alter table public.assignments enable row level security;
alter table public.submissions enable row level security;
alter table public.assessments enable row level security;
alter table public.assessment_questions enable row level security;
alter table public.assessment_answer_keys enable row level security;
alter table public.assessment_attempts enable row level security;
alter table public.discussion_channels enable row level security;
alter table public.discussion_threads enable row level security;
alter table public.discussion_posts enable row level security;
alter table public.content_reports enable row level security;

create policy assignments_select on public.assignments for select
  using (is_published and public.can_take_cohort_work(cohort_id, is_premium_only) or public.can_grade_cohort(cohort_id));
create policy assignments_write on public.assignments for all
  using (public.can_grade_cohort(cohort_id)) with check (public.can_grade_cohort(cohort_id));

create policy submissions_select on public.submissions for select
  using (student_id = auth.uid() or exists (
    select 1 from public.assignments a where a.id = submissions.assignment_id and public.can_grade_cohort(a.cohort_id)));
create policy submissions_insert on public.submissions for insert
  with check (student_id = auth.uid() and status = 'submitted' and exists (
    select 1 from public.assignments a
    where a.id = submissions.assignment_id and a.is_published and public.can_take_cohort_work(a.cohort_id, a.is_premium_only)));
create policy submissions_update on public.submissions for update
  using (student_id = auth.uid() and status in ('submitted', 'returned'))
  with check (student_id = auth.uid() and status in ('submitted', 'returned'));

create policy assessments_select on public.assessments for select
  using (is_published and public.can_take_cohort_work(cohort_id, is_premium_only) or public.can_grade_cohort(cohort_id));
create policy assessments_write on public.assessments for all
  using (public.can_grade_cohort(cohort_id)) with check (public.can_grade_cohort(cohort_id));

create policy assessment_questions_select on public.assessment_questions for select
  using (exists (select 1 from public.assessments a
                 where a.id = assessment_questions.assessment_id
                   and (a.is_published and public.can_take_cohort_work(a.cohort_id, a.is_premium_only)
                        or public.can_grade_cohort(a.cohort_id))));
create policy assessment_questions_write on public.assessment_questions for all
  using (public.is_ops() or exists (select 1 from public.assessments a
         where a.id = assessment_questions.assessment_id and public.can_grade_cohort(a.cohort_id)))
  with check (public.is_ops() or exists (select 1 from public.assessments a
         where a.id = assessment_questions.assessment_id and public.can_grade_cohort(a.cohort_id)));

create policy answer_keys_select on public.assessment_answer_keys for select
  using (exists (select 1 from public.assessment_questions q
                 join public.assessments a on a.id = q.assessment_id
                 where q.id = assessment_answer_keys.question_id and public.can_grade_cohort(a.cohort_id)));
create policy answer_keys_write on public.assessment_answer_keys for all
  using (exists (select 1 from public.assessment_questions q
                 join public.assessments a on a.id = q.assessment_id
                 where q.id = assessment_answer_keys.question_id and public.can_grade_cohort(a.cohort_id)))
  with check (exists (select 1 from public.assessment_questions q
                 join public.assessments a on a.id = q.assessment_id
                 where q.id = assessment_answer_keys.question_id and public.can_grade_cohort(a.cohort_id)));

create policy assessment_attempts_select on public.assessment_attempts for select
  using (student_id = auth.uid() or exists (select 1 from public.assessments a
         where a.id = assessment_attempts.assessment_id and public.can_grade_cohort(a.cohort_id)));

create policy discussion_channels_select on public.discussion_channels for select
  using (is_active and (public.can_access_channel(id) or public.teaches_programme(public.channel_programme(id))));
create policy discussion_channels_write on public.discussion_channels for all
  using (public.is_ops()) with check (public.is_ops());

create policy discussion_threads_select on public.discussion_threads for select
  using (exists (select 1 from public.discussion_channels c
                 where c.id = discussion_threads.channel_id and (public.can_access_channel(c.id) or public.can_moderate_channel(c.id))));
create policy discussion_threads_insert on public.discussion_threads for insert
  with check (author_id = auth.uid() and not is_pinned and not is_locked and not is_archived and not is_announcement
              and public.can_access_channel(channel_id));
create policy discussion_threads_update on public.discussion_threads for update
  using (author_id = auth.uid() and not is_locked and created_at > now() - interval '30 minutes')
  with check (author_id = auth.uid() and not is_locked);

create policy discussion_posts_select on public.discussion_posts for select
  using (
    exists (select 1 from public.discussion_threads t
            join public.discussion_channels c on c.id = t.channel_id
            where t.id = discussion_posts.thread_id
              and (public.can_access_channel(c.id) or public.can_moderate_channel(c.id)))
    and (not is_removed or author_id = auth.uid()
         or exists (select 1 from public.discussion_threads t
                    where t.id = discussion_posts.thread_id and public.can_moderate_channel(t.channel_id)))
  );
create policy discussion_posts_insert on public.discussion_posts for insert
  with check (author_id = auth.uid() and not is_answer and not is_removed
              and exists (select 1 from public.discussion_threads t
                          where t.id = discussion_posts.thread_id and not t.is_locked and not t.is_archived
                            and public.can_access_channel(t.channel_id)));
-- Authors may delete their own post, but never one a moderator has removed or that
-- carries a report: deleting it would cascade the report away and erase the evidence.
-- The report lookup goes through a privileged helper so the two tables' policies do
-- not consult each other in a circle.
create policy discussion_posts_delete on public.discussion_posts for delete
  using (author_id = auth.uid() and not is_removed and not public.post_is_flagged(id)
         and exists (select 1 from public.discussion_threads t
         where t.id = discussion_posts.thread_id and not t.is_locked and public.can_access_channel(t.channel_id)));

create policy content_reports_select on public.content_reports for select
  using (reporter_id = auth.uid() or exists (
    select 1 from public.discussion_threads t
    where t.id = coalesce(content_reports.thread_id,
                          (select p.thread_id from public.discussion_posts p where p.id = content_reports.post_id))
      and public.can_moderate_channel(t.channel_id)));
create policy content_reports_insert on public.content_reports for insert
  with check (reporter_id = auth.uid() and status = 'open');

grant select on
  public.assignments, public.submissions, public.assessments, public.assessment_questions,
  public.assessment_answer_keys, public.assessment_attempts, public.discussion_channels,
  public.discussion_threads, public.discussion_posts, public.content_reports
  to authenticated, service_role;
grant insert, update, delete on
  public.assignments, public.submissions, public.assessments, public.assessment_questions,
  public.assessment_answer_keys, public.discussion_channels, public.discussion_threads,
  public.discussion_posts, public.content_reports
  to authenticated, service_role;
grant all on public.assessment_attempts to service_role;

revoke all on
  public.assignments, public.submissions, public.assessments, public.assessment_questions,
  public.assessment_answer_keys, public.assessment_attempts, public.discussion_channels,
  public.discussion_threads, public.discussion_posts, public.content_reports
  from anon;
-- Attempts, scores, grading fields and moderation flags are only written by trusted functions.
revoke insert, update, delete on public.assessment_attempts from authenticated;
revoke insert, update, delete on public.content_reports from authenticated;
revoke delete on public.discussion_threads from authenticated;
revoke update on public.discussion_threads from authenticated;
grant update (title, body, updated_at) on public.discussion_threads to authenticated;
revoke update on public.submissions from authenticated;
grant update (body, attachment_key, attachment_filename, status, attempt, submitted_at, updated_at) on public.submissions to authenticated;
revoke update on public.discussion_posts from authenticated;

revoke all on function public.can_take_cohort_work(uuid, boolean) from public, anon;
revoke all on function public.can_grade_cohort(uuid) from public, anon;
revoke all on function public.can_access_channel(uuid) from public, anon;
revoke all on function public.can_moderate_channel(uuid) from public, anon;
revoke all on function public.post_is_flagged(uuid) from public, anon;
revoke all on function public.channel_programme(uuid) from public, anon;
revoke all on function public.guard_thread_edit() from public, anon;
revoke all on function public.grade_submission(uuid, numeric, text, text) from public, anon;
revoke all on function public.start_assessment(uuid) from public, anon;
revoke all on function public.complete_assessment_attempt(uuid, jsonb) from public, anon;
revoke all on function public.report_content(text, text, uuid, uuid) from public, anon;
revoke all on function public.moderate_thread(uuid, text) from public, anon;
revoke all on function public.moderate_post(uuid, text) from public, anon;
revoke all on function public.resolve_report(uuid, text, text) from public, anon;

grant execute on function public.can_take_cohort_work(uuid, boolean), public.can_grade_cohort(uuid),
  public.can_access_channel(uuid), public.can_moderate_channel(uuid), public.channel_programme(uuid),
  public.post_is_flagged(uuid) to authenticated, service_role;
grant execute on function public.grade_submission(uuid, numeric, text, text), public.start_assessment(uuid),
  public.complete_assessment_attempt(uuid, jsonb), public.report_content(text, text, uuid, uuid),
  public.moderate_thread(uuid, text), public.moderate_post(uuid, text), public.resolve_report(uuid, text, text)
  to authenticated, service_role;
