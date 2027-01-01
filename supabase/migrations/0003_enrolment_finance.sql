-- 0003_enrolment_finance.sql
-- Application -> admission -> enrolment, and the manual bank-transfer payment
-- workflow. Payment state only ever changes inside a trusted function that has
-- checked the caller's role, so uploading a receipt never verifies a payment.

-- Enrolments live in 0002 because the catalogue's access rules depend on them.

create table public.applications (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles (id) on delete cascade,
  cohort_id uuid not null references public.cohorts (id) on delete cascade,
  package_id uuid not null references public.packages (id),
  motivation text not null default '',
  phone text,
  status text not null default 'submitted'
    check (status in ('submitted', 'admitted', 'waitlisted', 'rejected', 'withdrawn')),
  decision_note text,
  decided_at timestamptz,
  decided_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index applications_cohort_status_idx on public.applications (cohort_id, status);
-- One live application per student per cohort; a withdrawn or rejected one may be replaced.
create unique index applications_open_unique on public.applications (student_id, cohort_id)
  where status not in ('withdrawn', 'rejected');

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles (id) on delete cascade,
  application_id uuid not null references public.applications (id) on delete cascade,
  cohort_id uuid not null references public.cohorts (id) on delete cascade,
  package_id uuid not null references public.packages (id),
  promotion_id uuid references public.promotions (id) on delete set null,
  -- Always computed server-side from the catalogue at the moment of submission.
  amount numeric (12, 2) not null check (amount >= 0),
  currency text not null default 'NGN',
  method text not null default 'bank_transfer' check (method in ('bank_transfer')),
  reference text not null,
  payer_name text not null default '',
  evidence_key text,
  evidence_filename text,
  status text not null default 'pending_verification'
    check (status in ('pending_verification', 'verified', 'rejected', 'refunded')),
  verification_note text,
  amount_received numeric (12, 2),
  submitted_at timestamptz not null default now(),
  verified_at timestamptz,
  verified_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);

create index payments_status_idx on public.payments (status);
create index payments_student_idx on public.payments (student_id);
-- A transfer reference can only be in use by one non-rejected payment.
create unique index payments_reference_unique on public.payments (method, reference)
  where status <> 'rejected';

-- ---------------------------------------------------------------------------
-- Application guards and decisions
-- ---------------------------------------------------------------------------
create or replace function public.guard_application_target() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  cohort public.cohorts;
  seats_taken integer;
begin
  select * into cohort from public.cohorts where id = new.cohort_id;
  if not found or not cohort.is_published or cohort.status <> 'recruiting' then
    raise exception 'This cohort is not open for applications' using errcode = 'P0004';
  end if;
  if new.status <> 'submitted' then
    raise exception 'New applications always start as submitted' using errcode = 'P0004';
  end if;
  if cohort.registration_deadline is not null and cohort.registration_deadline < now() then
    raise exception 'The registration deadline for this cohort has passed' using errcode = 'P0004';
  end if;
  if not exists (select 1 from public.packages p
                  where p.id = new.package_id and p.is_published and p.is_available) then
    raise exception 'This package is not available' using errcode = 'P0004';
  end if;
  if cohort.capacity is not null then
    select count(*) into seats_taken from public.enrolments e
    where e.cohort_id = cohort.id and e.status in ('pending_payment', 'active');
    if seats_taken >= cohort.capacity then
      raise exception 'This cohort is full' using errcode = 'P0004';
    end if;
  end if;
  return new;
end;
$$;

create trigger applications_guard_target before insert on public.applications
  for each row execute function public.guard_application_target();

-- Creates or updates the enrolment for an admitted student. Internal.
create or replace function public.activate_enrolment(
  p_student_id uuid, p_cohort_id uuid, p_package_id uuid
) returns public.enrolments
language plpgsql security definer set search_path = '' as $$
declare
  result public.enrolments;
  paid boolean;
begin
  select exists (
    select 1 from public.payments p
    where p.student_id = p_student_id and p.cohort_id = p_cohort_id and p.status = 'verified'
  ) into paid;
  insert into public.enrolments (student_id, cohort_id, package_id, status, activated_at)
  values (p_student_id, p_cohort_id, p_package_id,
          case when paid then 'active' else 'pending_payment' end,
          case when paid then now() end)
  on conflict (student_id, cohort_id) do update
    set package_id = excluded.package_id,
        status = case
                  when public.enrolments.status in ('suspended', 'withdrawn') then public.enrolments.status
                  when paid then 'active'
                  else public.enrolments.status end,
        activated_at = case
                         when public.enrolments.status in ('suspended', 'withdrawn') then public.enrolments.activated_at
                         when paid or public.enrolments.status = 'active' then coalesce(public.enrolments.activated_at, now())
                         else public.enrolments.activated_at end,
        updated_at = now()
  returning * into result;
  return result;
end;
$$;

create or replace function public.decide_application(
  p_application_id uuid, p_decision text, p_note text default null
) returns public.applications
language plpgsql security definer set search_path = '' as $$
declare
  app public.applications;
  cohort public.cohorts;
  seats_taken integer;
begin
  if not public.is_ops() then
    raise exception 'Only the CEO or an Administrator can decide applications' using errcode = '42501';
  end if;
  if p_decision is null or p_decision not in ('admitted', 'waitlisted', 'rejected') then
    raise exception 'Decision must be admitted, waitlisted or rejected' using errcode = '22023';
  end if;
  select * into app from public.applications where id = p_application_id;
  if not found then
    raise exception 'Application not found' using errcode = 'P0002';
  end if;
  if app.status not in ('submitted', 'waitlisted') then
    raise exception 'This application has already been decided' using errcode = 'P0004';
  end if;
  if p_decision = 'admitted' then
    select * into cohort from public.cohorts where id = app.cohort_id;
    if cohort.capacity is not null then
      select count(*) into seats_taken from public.enrolments e
      where e.cohort_id = cohort.id and e.status in ('pending_payment', 'active');
      if seats_taken >= cohort.capacity then
        raise exception 'This cohort is full' using errcode = 'P0004';
      end if;
    end if;
  end if;
  update public.applications
     set status = p_decision, decision_note = p_note, decided_at = now(), decided_by = auth.uid(), updated_at = now()
   where id = app.id
   returning * into app;
  if p_decision = 'admitted' then
    perform public.activate_enrolment(app.student_id, app.cohort_id, app.package_id);
  end if;
  insert into public.audit_logs (actor_id, action, resource_type, resource_id, details)
  values (auth.uid(), 'application.decided', 'application', app.id::text,
          jsonb_build_object('decision', p_decision));
  perform public.notify_users(
    array[app.student_id],
    case p_decision when 'admitted' then 'Your application was admitted'
                    when 'waitlisted' then 'Your application was waitlisted'
                    else 'Your application was not successful' end,
    case p_decision
      when 'admitted' then 'You can now complete your payment to activate your enrolment.'
      when 'waitlisted' then 'You are on the waitlist. We will contact you if a place becomes available.'
      else coalesce(p_note, 'Thank you for applying.') end,
    'application', '/app/bootcamp');
  return app;
end;
$$;

create or replace function public.withdraw_application(p_application_id uuid)
returns public.applications
language plpgsql security definer set search_path = '' as $$
declare
  app public.applications;
begin
  select * into app from public.applications where id = p_application_id and student_id = auth.uid();
  if not found then
    raise exception 'Application not found' using errcode = 'P0002';
  end if;
  if app.status not in ('submitted', 'waitlisted') then
    raise exception 'An admitted or rejected application cannot be withdrawn here' using errcode = 'P0004';
  end if;
  update public.applications set status = 'withdrawn', updated_at = now()
  where id = app.id returning * into app;
  return app;
end;
$$;

create or replace function public.set_enrolment_status(
  p_enrolment_id uuid, p_status text, p_note text default null
) returns public.enrolments
language plpgsql security definer set search_path = '' as $$
declare
  enrol public.enrolments;
begin
  if not public.is_ops() then
    raise exception 'Only the CEO or an Administrator can change enrolment status' using errcode = '42501';
  end if;
  if p_status is null or p_status not in ('active', 'suspended', 'completed', 'withdrawn') then
    raise exception 'Enrolment status must be active, suspended, completed or withdrawn' using errcode = '22023';
  end if;
  select * into enrol from public.enrolments where id = p_enrolment_id;
  if not found then
    raise exception 'Enrolment not found' using errcode = 'P0002';
  end if;
  if enrol.status = 'pending_payment' and p_status = 'active' then
    raise exception 'A pending enrolment is activated by verifying a payment' using errcode = 'P0004';
  end if;
  update public.enrolments
     set status = p_status,
         status_note = p_note,
         activated_at = case when p_status = 'active' then coalesce(activated_at, now()) else activated_at end,
         completed_at = case when p_status = 'completed' then now() else completed_at end,
         updated_at = now()
   where id = enrol.id
   returning * into enrol;
  insert into public.audit_logs (actor_id, action, resource_type, resource_id, details)
  values (auth.uid(), 'enrolment.status_changed', 'enrolment', enrol.id::text,
          jsonb_build_object('status', p_status));
  perform public.notify_users(
    array[enrol.student_id],
    case p_status when 'suspended' then 'Your enrolment has been suspended'
                  when 'completed' then 'Congratulations — programme completed'
                  when 'withdrawn' then 'Your enrolment has been withdrawn'
                  else 'Your enrolment is active' end,
    coalesce(p_note, ''), 'enrolment', '/app/bootcamp');
  return enrol;
end;
$$;

-- ---------------------------------------------------------------------------
-- Payments
-- ---------------------------------------------------------------------------
create or replace function public.submit_payment(
  p_application_id uuid,
  p_reference text,
  p_payer_name text,
  p_evidence_key text default null,
  p_evidence_filename text default null
) returns public.payments
language plpgsql security definer set search_path = '' as $$
declare
  app public.applications;
  payment public.payments;
  promotion uuid;
begin
  select * into app from public.applications
  where id = p_application_id and student_id = auth.uid();
  if not found then
    raise exception 'Application not found' using errcode = 'P0002';
  end if;
  if app.status not in ('submitted', 'admitted', 'waitlisted') then
    raise exception 'This application is not open for payment' using errcode = 'P0004';
  end if;
  if exists (select 1 from public.payments p
             where p.application_id = app.id and p.status in ('pending_verification', 'verified')) then
    raise exception 'This application already has a payment awaiting verification or verified'
      using errcode = 'P0004';
  end if;
  p_reference := btrim(coalesce(p_reference, ''));
  p_payer_name := btrim(coalesce(p_payer_name, ''));
  if length(p_reference) not between 4 and 100 then
    raise exception 'Enter the bank transfer reference shown on your receipt (4 to 100 characters)' using errcode = '22023';
  end if;
  if length(p_payer_name) not between 2 and 255 then
    raise exception 'Enter the account name used for the transfer' using errcode = '22023';
  end if;
  promotion := public.active_promotion_id(app.package_id, now());
  insert into public.payments (
    student_id, application_id, cohort_id, package_id, promotion_id, amount, reference,
    payer_name, evidence_key, evidence_filename
  ) values (
    auth.uid(), app.id, app.cohort_id, app.package_id, promotion,
    public.effective_price(app.package_id, now()), p_reference, p_payer_name,
    p_evidence_key, p_evidence_filename
  ) returning * into payment;
  insert into public.audit_logs (actor_id, action, resource_type, resource_id, details)
  values (auth.uid(), 'payment.submitted', 'payment', payment.id::text,
          jsonb_build_object('amount', payment.amount, 'reference', payment.reference));
  perform public.notify_users(
    (select coalesce(array_agg(p.id), '{}') from public.profiles p where p.role in ('finance', 'ceo') and p.is_active),
    'New payment for verification',
    format('%s submitted a ₦%s transfer for verification.', p_payer_name, to_char(payment.amount, 'FM999,999,990.00')),
    'payment', '/app/payments');
  return payment;
end;
$$;

create or replace function public.verify_payment(
  p_payment_id uuid,
  p_action text,
  p_note text default null,
  p_amount_received numeric default null
) returns public.payments
language plpgsql security definer set search_path = '' as $$
declare
  payment public.payments;
  app public.applications;
  enrol public.enrolments;
  received numeric (12, 2);
  auto_admit boolean;
begin
  if not public.is_finance() then
    raise exception 'Only the CEO or a Finance Officer can verify payments' using errcode = '42501';
  end if;
  select * into payment from public.payments where id = p_payment_id;
  if not found then
    raise exception 'Payment not found' using errcode = 'P0002';
  end if;
  if p_action = 'verify' then
    if payment.status <> 'pending_verification' then
      raise exception 'Only a payment awaiting verification can be verified' using errcode = 'P0004';
    end if;
    select * into app from public.applications where id = payment.application_id;
    if app.status in ('rejected', 'withdrawn') then
      raise exception 'This application was not admitted. Reject the payment and ask the student to reapply.'
        using errcode = 'P0004';
    end if;
    received := coalesce(p_amount_received, payment.amount);
    if received <> payment.amount then
      raise exception 'The amount received (₦%) must equal the amount billed (₦%). Reject the payment if it does not.',
        to_char(received, 'FM999,999,990.00'), to_char(payment.amount, 'FM999,999,990.00')
        using errcode = 'P0004';
    end if;
    select allow_auto_admit_on_payment into auto_admit from public.academy_settings where id;
    if app.status = 'submitted' and auto_admit then
      update public.applications
         set status = 'admitted', decided_at = now(), decided_by = auth.uid(),
             decision_note = 'Admitted automatically on verified payment', updated_at = now()
       where id = app.id
       returning * into app;
    elsif app.status = 'submitted' then
      raise exception 'This application has not been admitted yet. Admit it before verifying payment.'
        using errcode = 'P0004';
    end if;
    update public.payments
       set status = 'verified', verified_at = now(), verified_by = auth.uid(),
           verification_note = p_note, amount_received = received
     where id = payment.id
     returning * into payment;
    if app.status = 'admitted' then
      enrol := public.activate_enrolment(payment.student_id, payment.cohort_id, payment.package_id);
    end if;
    perform public.notify_users(
      array[payment.student_id], 'Payment verified — you are enrolled',
      case when enrol.id is not null and enrol.status = 'active'
           then 'Your place is confirmed. Your learning portal is now active.'
           else 'Your payment was confirmed. Your enrolment will be activated once you are admitted.' end,
      'payment', '/app/bootcamp');
  elsif p_action = 'reject' then
    if payment.status <> 'pending_verification' then
      raise exception 'Only a payment awaiting verification can be rejected' using errcode = 'P0004';
    end if;
    if btrim(coalesce(p_note, '')) = '' then
      raise exception 'Tell the student why the payment was rejected' using errcode = '22023';
    end if;
    update public.payments
       set status = 'rejected', verified_at = now(), verified_by = auth.uid(), verification_note = p_note
     where id = payment.id
     returning * into payment;
    perform public.notify_users(
      array[payment.student_id], 'Payment could not be verified', p_note, 'payment', '/app/bootcamp');
  elsif p_action = 'refund' then
    if payment.status <> 'verified' then
      raise exception 'Only a verified payment can be marked as refunded' using errcode = 'P0004';
    end if;
    if btrim(coalesce(p_note, '')) = '' then
      raise exception 'Record the reason for the refund' using errcode = '22023';
    end if;
    update public.payments
       set status = 'refunded', verification_note = p_note
     where id = payment.id
     returning * into payment;
    update public.enrolments
       set status = 'suspended', status_note = 'Payment refunded: ' || p_note, updated_at = now()
     where student_id = payment.student_id and cohort_id = payment.cohort_id and status = 'active';
    perform public.notify_users(
      array[payment.student_id], 'Payment refunded', p_note, 'payment', '/app/bootcamp');
  else
    raise exception 'Action must be verify, reject or refund' using errcode = '22023';
  end if;
  insert into public.audit_logs (actor_id, action, resource_type, resource_id, details)
  values (auth.uid(), 'payment.' || p_action, 'payment', payment.id::text,
          jsonb_build_object('amount', payment.amount, 'note', p_note));
  return payment;
end;
$$;

-- Financial reporting straight from persisted payment records.
-- SECURITY DEFINER so it can aggregate every payment, which is exactly why it
-- must check the caller itself: row security does not apply inside it.
create or replace function public.finance_summary(p_from timestamptz, p_to timestamptz)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_finance() then
    raise exception 'Only the CEO or a Finance Officer can view financial reports' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'pending_count', (select count(*) from public.payments where status = 'pending_verification'),
    'pending_total', (select coalesce(sum(amount), 0) from public.payments where status = 'pending_verification'),
    'verified_count', (select count(*) from public.payments where status = 'verified' and verified_at >= p_from and verified_at < p_to),
    'verified_total', (select coalesce(sum(amount), 0) from public.payments where status = 'verified' and verified_at >= p_from and verified_at < p_to),
    'rejected_count', (select count(*) from public.payments where status = 'rejected' and verified_at >= p_from and verified_at < p_to),
    'refunded_count', (select count(*) from public.payments where status = 'refunded'),
    'refunded_total', (select coalesce(sum(amount), 0) from public.payments where status = 'refunded'),
    'by_package', (
      select coalesce(jsonb_agg(jsonb_build_object('package', pk.name, 'count', s.c, 'total', s.t)
                                order by s.t desc), '[]')
      from (select package_id, count(*) as c, sum(amount) as t
            from public.payments
            where status = 'verified' and verified_at >= p_from and verified_at < p_to
            group by package_id) s
      join public.packages pk on pk.id = s.package_id),
    'by_month', (
      select coalesce(jsonb_agg(jsonb_build_object('month', s.m, 'count', s.c, 'total', s.t) order by s.m), '[]')
      from (select to_char(date_trunc('month', verified_at), 'YYYY-MM') as m, count(*) as c, sum(amount) as t
            from public.payments
            where status = 'verified' and verified_at >= p_from and verified_at < p_to
            group by 1) s));
end;
$$;

-- Public cohort listing with the seat count computed from real enrolments.
create view public.public_cohorts as
select c.id, c.programme_id, c.name, c.status, c.start_date, c.end_date, c.timezone,
       case when c.deadline_confirmed then c.registration_deadline else null end as registration_deadline,
       c.capacity,
       case when c.capacity is null then null
            else c.capacity - (select count(*) from public.enrolments e
                               where e.cohort_id = c.id and e.status in ('pending_payment', 'active')) end as seats_remaining
from public.cohorts c
where c.is_published;

-- ---------------------------------------------------------------------------
-- Access
-- ---------------------------------------------------------------------------
alter table public.applications enable row level security;
alter table public.payments enable row level security;

create policy applications_select on public.applications for select
  using (student_id = auth.uid() or public.is_ops());

create policy applications_insert_own on public.applications for insert
  with check (student_id = auth.uid() and public.current_role() = 'student');

create policy applications_update_own on public.applications for update
  using (student_id = auth.uid() and status = 'submitted')
  with check (student_id = auth.uid() and status = 'submitted');

create policy payments_select on public.payments for select
  using (student_id = auth.uid() or public.is_finance());

revoke all on public.applications, public.payments from anon;
grant select on public.applications, public.payments to authenticated, service_role;
grant insert (student_id, cohort_id, package_id, motivation, phone) on public.applications to authenticated;
grant update (motivation, phone, updated_at) on public.applications to authenticated;
-- Applications, enrolments and payments change state only through the trusted functions above.
revoke insert, update, delete on public.enrolments from authenticated;
revoke insert, update, delete on public.payments from authenticated;
grant all on public.applications, public.payments to service_role;

create trigger enrolments_touch before update on public.enrolments
  for each row execute function public.touch_updated_at();
create trigger applications_touch before update on public.applications
  for each row execute function public.touch_updated_at();
create trigger enrolments_audit after insert or update or delete on public.enrolments
  for each row execute function public.audit_row_changed();
create trigger applications_audit after insert or update or delete on public.applications
  for each row execute function public.audit_row_changed();
create trigger payments_audit after insert or update or delete on public.payments
  for each row execute function public.audit_row_changed();

grant select on public.public_cohorts to anon, authenticated, service_role;

revoke all on function public.guard_application_target() from public, anon;
revoke all on function public.activate_enrolment(uuid, uuid, uuid) from public, anon, authenticated;
revoke all on function public.decide_application(uuid, text, text) from public, anon;
revoke all on function public.withdraw_application(uuid) from public, anon;
revoke all on function public.set_enrolment_status(uuid, text, text) from public, anon;
revoke all on function public.submit_payment(uuid, text, text, text, text) from public, anon;
revoke all on function public.verify_payment(uuid, text, text, numeric) from public, anon;
revoke all on function public.finance_summary(timestamptz, timestamptz) from public, anon;

grant execute on function public.activate_enrolment(uuid, uuid, uuid) to service_role;
grant execute on function public.decide_application(uuid, text, text), public.withdraw_application(uuid),
  public.set_enrolment_status(uuid, text, text), public.submit_payment(uuid, text, text, text, text),
  public.verify_payment(uuid, text, text, numeric), public.finance_summary(timestamptz, timestamptz)
  to authenticated, service_role;
