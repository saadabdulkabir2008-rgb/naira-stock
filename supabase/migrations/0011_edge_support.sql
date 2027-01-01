-- Support for the server functions.
-- Reads a certificate together with the names that belong on it. It runs as the
-- caller (not as a privileged function), so the existing rule applies unchanged:
-- a student can read only their own certificate, and management can read any.
create or replace function public.certificate_document(p_certificate_id uuid) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'id', c.id,
    'student_id', c.student_id,
    'recipient_name', c.recipient_name,
    'certificate_number', c.certificate_number,
    'status', c.status,
    'issue_date', c.issue_date,
    'final_score', c.final_score,
    'programme_title', p.title,
    'cohort_name', co.name
  )
  from public.certificates c
  join public.programmes p on p.id = c.programme_id
  join public.cohorts co on co.id = c.cohort_id
  where c.id = p_certificate_id
$$;

revoke all on function public.certificate_document(uuid) from public, anon;
grant execute on function public.certificate_document(uuid) to authenticated, service_role;
