-- Columns that record who acted default to the signed-in user. Row security still
-- requires the value to equal the caller, so this cannot grant anything: it only
-- means a client that leaves its own id out is filled in by the server instead of
-- failing on a missing value.
do $$
declare
  pair text;
begin
  foreach pair in array array[
    'applications:student_id', 'enrolments:student_id', 'payments:student_id',
    'lesson_progress:student_id', 'video_progress:student_id',
    'class_sessions:created_by', 'session_messages:sender_id', 'session_questions:student_id',
    'classroom_signals:sender_id', 'mentor_profiles:mentor_id', 'mentor_availability:mentor_id',
    'support_requests:student_id', 'support_replies:author_id',
    'submissions:student_id',
    'discussion_threads:author_id', 'discussion_posts:author_id', 'content_reports:reporter_id',
    'research_reports:student_id', 'chart_exercises:student_id', 'risk_plans:student_id',
    'portfolios:student_id', 'capstone_projects:student_id',
    'student_brokerage_accounts:student_id', 'student_brokerage_checklist:student_id',
    'internship_applications:student_id', 'market_datasets:uploaded_by',
    'videos:created_by', 'assignments:created_by', 'assessments:created_by',
    'brokerage_guides:created_by', 'internship_opportunities:created_by',
    'internship_interviews:created_by', 'internships:created_by',
    'internship_reviews:reviewer_id', 'certificates:issued_by', 'audit_logs:actor_id'
  ]
  loop
    execute format('alter table public.%I alter column %I set default auth.uid()',
                   split_part(pair, ':', 1), split_part(pair, ':', 2));
  end loop;
end $$;
