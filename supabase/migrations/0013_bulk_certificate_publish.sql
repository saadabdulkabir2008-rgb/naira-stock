create or replace function public.issue_cohort_certificates(p_cohort_id uuid, p_design text default 'heritage')
returns jsonb language plpgsql security definer set search_path = '' as $$
declare item record; issued_count integer := 0; skipped_count integer := 0; cert_id uuid;
begin
  if not public.is_ops() then raise exception 'Only the CEO or an Administrator can publish certificates' using errcode='42501'; end if;
  if p_design not in ('heritage','executive','modern') then raise exception 'Unknown certificate design' using errcode='22023'; end if;
  for item in select e.student_id from public.enrolments e where e.cohort_id=p_cohort_id and e.status in ('active','completed') loop
    begin
      select id into cert_id from public.certificates where student_id=item.student_id and cohort_id=p_cohort_id and status='issued' limit 1;
      if cert_id is null then
        cert_id := (public.issue_certificate(item.student_id,p_cohort_id)).id;
      end if;
      update public.certificates set certificate_design=p_design where id=cert_id;
      issued_count := issued_count + 1;
    exception when others then skipped_count := skipped_count + 1;
    end;
  end loop;
  return jsonb_build_object('issued',issued_count,'skipped',skipped_count);
end; $$;
revoke all on function public.issue_cohort_certificates(uuid,text) from public, anon;
grant execute on function public.issue_cohort_certificates(uuid,text) to authenticated;
