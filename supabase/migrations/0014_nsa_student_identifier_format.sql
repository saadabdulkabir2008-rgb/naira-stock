-- Final student ID format: NSA-FIRSTNAME-001, NSA-FIRSTNAME-002, ...
create or replace function public.ensure_student_identifier(p_student_id uuid)
returns text language plpgsql security definer set search_path = '' as $$
declare existing text; full_name text; prefix text; next_number bigint; result text;
begin
  select student_identifier, profiles.full_name into existing, full_name from public.profiles where id=p_student_id and role='student' for update;
  if not found then raise exception 'Student profile not found' using errcode='P0002'; end if;
  if existing like 'NSA-%' then return existing; end if;
  prefix := upper(regexp_replace(split_part(btrim(full_name),' ',1),'[^A-Za-z0-9]','','g'));
  if prefix='' then prefix:='STUDENT'; end if;
  next_number := nextval('public.student_identifier_seq');
  result := 'NSA-' || prefix || '-' || lpad(next_number::text,3,'0');
  update public.profiles set student_identifier=result, updated_at=now() where id=p_student_id;
  return result;
end; $$;

do $$ declare item record; n bigint := 0; result text; first_name text; begin
  update public.profiles set student_identifier=null where role='student' and id in (select distinct student_id from public.enrolments where status in ('active','completed'));
  alter sequence public.student_identifier_seq restart with 1;
  for item in select p.id,p.full_name from public.profiles p where p.role='student' and exists (select 1 from public.enrolments e where e.student_id=p.id and e.status in ('active','completed')) order by p.created_at,p.id loop
    n := nextval('public.student_identifier_seq');
    first_name := upper(regexp_replace(split_part(btrim(item.full_name),' ',1),'[^A-Za-z0-9]','','g'));
    if first_name='' then first_name:='STUDENT'; end if;
    result := 'NSA-' || first_name || '-' || lpad(n::text,3,'0');
    update public.profiles set student_identifier=result,updated_at=now() where id=item.id;
  end loop;
end $$;

create or replace function public.certificate_document(p_certificate_id uuid) returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('id',c.id,'student_id',c.student_id,'recipient_name',c.recipient_name,'certificate_number',c.certificate_number,'status',c.status,'issue_date',c.issue_date,'final_score',c.final_score,'certificate_design',c.certificate_design,'programme_title',p.title,'cohort_name',co.name)
  from public.certificates c join public.programmes p on p.id=c.programme_id join public.cohorts co on co.id=c.cohort_id where c.id=p_certificate_id
$$;
