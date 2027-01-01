-- Verified student IDs and selectable premium certificate designs.
-- IDs are assigned only when an enrolment becomes active or completed.

create sequence if not exists public.student_identifier_seq minvalue 1;

alter table public.profiles
  add column if not exists student_identifier text unique;

alter table public.certificates
  add column if not exists certificate_design text not null default 'heritage'
  check (certificate_design in ('heritage', 'executive', 'modern'));

create or replace function public.ensure_student_identifier(p_student_id uuid)
returns text
language plpgsql security definer set search_path = '' as $$
declare
  existing text;
  full_name text;
  prefix text;
  next_number bigint;
  result text;
begin
  select student_identifier, profiles.full_name into existing, full_name
    from public.profiles where id = p_student_id and role = 'student' for update;
  if not found then raise exception 'Student profile not found' using errcode = 'P0002'; end if;
  if existing is not null then return existing; end if;
  prefix := upper(regexp_replace(split_part(btrim(full_name), ' ', 1), '[^A-Za-z0-9]', '', 'g'));
  if prefix = '' then prefix := 'STUDENT'; end if;
  next_number := nextval('public.student_identifier_seq');
  result := prefix || '-' || lpad(next_number::text, 3, '0');
  update public.profiles set student_identifier = result, updated_at = now() where id = p_student_id;
  return result;
end;
$$;

create or replace function public.assign_student_identifier_on_enrolment()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.status in ('active', 'completed') then
    perform public.ensure_student_identifier(new.student_id);
  end if;
  return new;
end;
$$;

drop trigger if exists enrolments_assign_student_identifier on public.enrolments;
create trigger enrolments_assign_student_identifier
  after insert or update of status on public.enrolments
  for each row execute function public.assign_student_identifier_on_enrolment();

-- Backfill all existing active/completed students immediately.
do $$ declare student_id uuid; begin
  for student_id in select distinct e.student_id from public.enrolments e where e.status in ('active','completed') loop
    perform public.ensure_student_identifier(student_id);
  end loop;
end $$;

revoke all on function public.ensure_student_identifier(uuid) from public, anon, authenticated;
grant execute on function public.ensure_student_identifier(uuid) to service_role;
