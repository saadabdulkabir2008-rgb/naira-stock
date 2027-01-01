-- 0006_market_portfolio_career.sql
-- Market learning datasets, the analysis workspaces, portfolios, brokerage
-- onboarding, the capstone project, verifiable certificates and internships.

create table public.market_datasets (
  id uuid primary key default gen_random_uuid(),
  market text not null check (market in ('NGX', 'US')),
  symbol text not null,
  company_name text not null default '',
  currency text not null default 'NGN',
  title text not null,
  description text not null default '',
  -- How the data must be labelled to students. Never presented as anything else.
  data_type text not null default 'simulated'
    check (data_type in ('historical', 'delayed', 'live', 'simulated', 'instructor_provided')),
  source_name text not null default '',
  source_url text,
  as_of date,
  interval text not null default 'daily' check (interval in ('daily', 'weekly', 'monthly')),
  -- [{ "date": "YYYY-MM-DD", "open": n, "high": n, "low": n, "close": n, "volume": n }]
  prices jsonb not null default '[]'::jsonb,
  fundamentals jsonb not null default '{}'::jsonb,
  is_published boolean not null default true,
  uploaded_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (jsonb_typeof(prices) = 'array')
);

create index market_datasets_market_idx on public.market_datasets (market, is_published);

create table public.research_reports (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles (id) on delete cascade,
  dataset_id uuid references public.market_datasets (id) on delete set null,
  market text not null check (market in ('NGX', 'US')),
  symbol text not null,
  title text not null,
  sections jsonb not null default '{}'::jsonb,
  status text not null default 'draft' check (status in ('draft', 'submitted', 'reviewed')),
  feedback text,
  submitted_at timestamptz,
  reviewed_at timestamptz,
  reviewed_by uuid references public.profiles (id) on delete set null,
  assignment_id uuid references public.assignments (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.chart_exercises (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles (id) on delete cascade,
  dataset_id uuid not null references public.market_datasets (id) on delete cascade,
  title text not null,
  chart_config jsonb not null default '{}'::jsonb,
  analysis_notes text not null default '',
  status text not null default 'draft' check (status in ('draft', 'submitted', 'reviewed')),
  feedback text,
  submitted_at timestamptz,
  reviewed_at timestamptz,
  reviewed_by uuid references public.profiles (id) on delete set null,
  assignment_id uuid references public.assignments (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.risk_plans (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles (id) on delete cascade,
  cohort_id uuid references public.cohorts (id) on delete set null,
  title text not null,
  plan jsonb not null default '{}'::jsonb,
  status text not null default 'draft' check (status in ('draft', 'submitted', 'reviewed')),
  feedback text,
  submitted_at timestamptz,
  reviewed_at timestamptz,
  reviewed_by uuid references public.profiles (id) on delete set null,
  assignment_id uuid references public.assignments (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Portfolios
-- ---------------------------------------------------------------------------
create table public.portfolios (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles (id) on delete cascade,
  cohort_id uuid references public.cohorts (id) on delete set null,
  name text not null,
  description text not null default '',
  -- `record`: the student's own notes about activity in their brokerage account.
  -- `simulated`: a clearly separate virtual account; never real money.
  kind text not null default 'record' check (kind in ('record', 'simulated')),
  base_currency text not null default 'NGN' check (base_currency in ('NGN', 'USD')),
  starting_cash numeric (18, 2) not null default 0 check (starting_cash >= 0),
  cash_balance numeric (18, 2) not null default 0,
  is_capstone boolean not null default false,
  review_status text not null default 'not_submitted'
    check (review_status in ('not_submitted', 'submitted', 'reviewed')),
  reviewer_feedback text,
  submitted_at timestamptz,
  reviewed_at timestamptz,
  reviewed_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (student_id, kind, base_currency)
);

create table public.portfolio_holdings (
  id uuid primary key default gen_random_uuid(),
  portfolio_id uuid not null references public.portfolios (id) on delete cascade,
  market text not null check (market in ('NGX', 'US')),
  symbol text not null,
  company_name text not null default '',
  asset_class text not null default 'equity',
  quantity numeric (18, 4) not null default 0 check (quantity >= 0),
  average_price numeric (18, 4) not null default 0,
  currency text not null default 'NGN',
  target_allocation_percent numeric (5, 2) not null default 0 check (target_allocation_percent between 0 and 100),
  rationale text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (portfolio_id, market, symbol)
);

create table public.portfolio_transactions (
  id uuid primary key default gen_random_uuid(),
  portfolio_id uuid not null references public.portfolios (id) on delete cascade,
  holding_id uuid references public.portfolio_holdings (id) on delete set null,
  market text not null check (market in ('NGX', 'US')),
  symbol text not null,
  side text not null check (side in ('buy', 'sell')),
  quantity numeric (18, 4) not null check (quantity > 0),
  price numeric (18, 4) not null check (price >= 0),
  fees numeric (18, 2) not null default 0 check (fees >= 0),
  currency text not null,
  traded_at timestamptz not null default now(),
  rationale text not null default '',
  risk_note text not null default '',
  source text not null default 'brokerage_record' check (source in ('brokerage_record', 'simulated')),
  -- The student's own broker reference. Never a password, PIN or OTP.
  broker_reference text,
  created_at timestamptz not null default now()
);

create index portfolio_transactions_portfolio_idx on public.portfolio_transactions (portfolio_id, traded_at desc);

-- ---------------------------------------------------------------------------
-- Brokerage onboarding (education and checklists only; no credentials, ever)
-- ---------------------------------------------------------------------------
create table public.brokerage_guides (
  id uuid primary key default gen_random_uuid(),
  market text not null check (market in ('NGX', 'US')),
  broker_name text not null,
  summary text not null default '',
  body text not null default '',
  website_url text,
  status text not null default 'draft' check (status in ('draft', 'approved', 'archived')),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.brokerage_steps (
  id uuid primary key default gen_random_uuid(),
  guide_id uuid not null references public.brokerage_guides (id) on delete cascade,
  step_order integer not null default 0,
  title text not null,
  description text not null default ''
);

create table public.student_brokerage_checklist (
  student_id uuid not null references public.profiles (id) on delete cascade,
  step_id uuid not null references public.brokerage_steps (id) on delete cascade,
  completed_at timestamptz not null default now(),
  primary key (student_id, step_id)
);

create table public.student_brokerage_accounts (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles (id) on delete cascade,
  market text not null check (market in ('NGX', 'US')),
  broker_name text not null,
  account_opened boolean not null default false,
  opened_on date,
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Capstone, certificates, internships
-- ---------------------------------------------------------------------------
create table public.capstone_projects (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles (id) on delete cascade,
  cohort_id uuid not null references public.cohorts (id) on delete cascade,
  title text not null default 'Capstone Portfolio Project',
  sections jsonb not null default '{}'::jsonb,
  portfolio_id uuid references public.portfolios (id) on delete set null,
  status text not null default 'draft'
    check (status in ('draft', 'submitted', 'under_review', 'revision_required', 'approved', 'rejected')),
  submitted_at timestamptz,
  reviewed_at timestamptz,
  reviewed_by uuid references public.profiles (id) on delete set null,
  reviewer_feedback text,
  score numeric (6, 2),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (student_id, cohort_id)
);

create table public.certificates (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles (id) on delete cascade,
  programme_id uuid not null references public.programmes (id) on delete cascade,
  cohort_id uuid not null references public.cohorts (id) on delete cascade,
  certificate_number text not null unique,
  recipient_name text not null,
  status text not null default 'issued' check (status in ('issued', 'revoked')),
  issue_date date not null default current_date,
  issued_at timestamptz not null default now(),
  issued_by uuid references public.profiles (id) on delete set null,
  final_score numeric (6, 2),
  revoked_at timestamptz,
  revocation_reason text,
  created_at timestamptz not null default now()
);

create index certificates_student_idx on public.certificates (student_id);

create table public.internship_opportunities (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  organisation text not null default 'NairaStock Academy',
  description text not null default '',
  eligibility jsonb not null default '{}'::jsonb,
  positions integer check (positions is null or positions > 0),
  opens_at timestamptz,
  closes_at timestamptz,
  status text not null default 'draft' check (status in ('draft', 'open', 'closed')),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.internship_applications (
  id uuid primary key default gen_random_uuid(),
  opportunity_id uuid not null references public.internship_opportunities (id) on delete cascade,
  student_id uuid not null references public.profiles (id) on delete cascade,
  statement text not null default '',
  status text not null default 'submitted'
    check (status in ('submitted', 'under_review', 'shortlisted', 'interview_scheduled', 'offered', 'accepted', 'rejected', 'withdrawn')),
  review_note text,
  reviewed_at timestamptz,
  reviewed_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (opportunity_id, student_id)
);

create table public.internship_interviews (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null unique references public.internship_applications (id) on delete cascade,
  starts_at timestamptz not null,
  duration_minutes integer not null default 30 check (duration_minutes between 10 and 240),
  mode text not null default 'online' check (mode in ('online', 'physical')),
  location_or_link text not null default '',
  notes text not null default '',
  status text not null default 'scheduled' check (status in ('scheduled', 'completed', 'cancelled')),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);

create table public.internships (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null unique references public.internship_applications (id) on delete cascade,
  student_id uuid not null references public.profiles (id) on delete cascade,
  mentor_id uuid references public.profiles (id) on delete set null,
  supervisor_id uuid references public.profiles (id) on delete set null,
  start_date date not null,
  end_date date not null,
  status text not null default 'active' check (status in ('active', 'completed', 'terminated', 'withdrawn')),
  final_evaluation text,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (end_date >= start_date)
);

create table public.internship_reviews (
  id uuid primary key default gen_random_uuid(),
  internship_id uuid not null references public.internships (id) on delete cascade,
  reviewer_id uuid not null references public.profiles (id) on delete cascade,
  kind text not null default 'progress' check (kind in ('progress', 'final')),
  feedback text not null default '',
  rating integer check (rating is null or rating between 1 and 5),
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Access helpers
-- ---------------------------------------------------------------------------
create or replace function public.can_review_student(p_student_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.is_ops() or exists (
    select 1
    from public.enrolments e
    join public.cohort_instructors ci on ci.cohort_id = e.cohort_id
    where e.student_id = p_student_id and ci.instructor_id = auth.uid()
  )
$$;

create or replace function public.owns_or_reviews(p_student_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_student_id = auth.uid() or public.can_review_student(p_student_id)
$$;

-- ---------------------------------------------------------------------------
-- Simulated trading: prices always come from a labelled dataset, never the client.
-- ---------------------------------------------------------------------------
create or replace function public.ensure_simulated_portfolio(p_currency text default 'NGN')
returns public.portfolios
language plpgsql security definer set search_path = '' as $$
declare
  result public.portfolios;
  cohort uuid;
begin
  if p_currency not in ('NGN', 'USD') then
    raise exception 'Currency must be NGN or USD' using errcode = '22023';
  end if;
  select * into result from public.portfolios
  where student_id = auth.uid() and kind = 'simulated' and base_currency = p_currency;
  if found then
    return result;
  end if;
  select e.cohort_id into cohort from public.enrolments e
  where e.student_id = auth.uid() and e.status = 'active'
  order by e.activated_at desc nulls last limit 1;
  -- A practice account is part of the programme, not a free-standing product.
  if cohort is null then
    raise exception 'Your practice portfolio opens once you are enrolled on a cohort' using errcode = 'P0004';
  end if;
  insert into public.portfolios (student_id, cohort_id, name, description, kind, base_currency, starting_cash, cash_balance)
  values (auth.uid(), cohort, 'Simulated practice portfolio',
          'A virtual practice account. No real money is involved.', 'simulated', p_currency, 1000000, 1000000)
  returning * into result;
  return result;
end;
$$;

create or replace function public.simulated_trade(
  p_portfolio_id uuid,
  p_dataset_id uuid,
  p_side text,
  p_quantity numeric,
  p_rationale text default '',
  p_risk_note text default ''
) returns public.portfolios
language plpgsql security definer set search_path = '' as $$
declare
  portfolio public.portfolios;
  dataset public.market_datasets;
  last_close numeric (18, 4);
  as_of text;
  holding public.portfolio_holdings;
  cost numeric (18, 2);
begin
  select * into portfolio from public.portfolios
  where id = p_portfolio_id and student_id = auth.uid() and kind = 'simulated';
  if not found then
    raise exception 'Simulated portfolio not found' using errcode = 'P0002';
  end if;
  select * into dataset from public.market_datasets where id = p_dataset_id and is_published;
  if not found or jsonb_array_length(dataset.prices) = 0 then
    raise exception 'There is no price data for that instrument' using errcode = 'P0004';
  end if;
  if dataset.currency <> portfolio.base_currency then
    raise exception 'This dataset is in % but the simulated portfolio holds %', dataset.currency, portfolio.base_currency
      using errcode = 'P0004';
  end if;
  if p_side not in ('buy', 'sell') then
    raise exception 'Side must be buy or sell' using errcode = '22023';
  end if;
  if p_quantity is null or p_quantity <= 0 or p_quantity > 10000000 then
    raise exception 'Quantity must be a positive number' using errcode = '22023';
  end if;
  last_close := (((dataset.prices ->> (jsonb_array_length(dataset.prices) - 1))::jsonb) ->> 'close')::numeric;
  as_of := (dataset.prices ->> (jsonb_array_length(dataset.prices) - 1))::jsonb ->> 'date';
  if last_close is null then
    raise exception 'The dataset has no closing price' using errcode = 'P0004';
  end if;
  select * into holding from public.portfolio_holdings
  where portfolio_id = portfolio.id and market = dataset.market and symbol = dataset.symbol;
  cost := round(p_quantity * last_close, 2);
  -- Every check is done: from here on this function is the trusted path that may
  -- write the simulated account. The flag lasts only for this transaction.
  perform set_config('nairastock.trusted', 'on', true);

  if p_side = 'buy' then
    if cost > portfolio.cash_balance then
      raise exception 'Insufficient simulated cash: the order costs % %', cost, portfolio.base_currency using errcode = 'P0004';
    end if;
    insert into public.portfolio_holdings (
      portfolio_id, market, symbol, company_name, quantity, average_price, currency
    ) values (
      portfolio.id, dataset.market, dataset.symbol, dataset.company_name, p_quantity, last_close, dataset.currency
    )
    on conflict (portfolio_id, market, symbol) do update
      set average_price = round(((portfolio_holdings.quantity * portfolio_holdings.average_price) + cost)
                                / (portfolio_holdings.quantity + p_quantity), 4),
          quantity = portfolio_holdings.quantity + p_quantity,
          currency = dataset.currency,
          updated_at = now()
      returning * into holding;
    portfolio.cash_balance := portfolio.cash_balance - cost;
  else
    if holding.id is null or holding.quantity < p_quantity then
      raise exception 'Insufficient simulated holdings of %', dataset.symbol using errcode = 'P0004';
    end if;
    update public.portfolio_holdings
       set quantity = quantity - p_quantity,
           average_price = case when quantity - p_quantity = 0 then 0 else average_price end,
           updated_at = now()
     where id = holding.id
     returning * into holding;
    portfolio.cash_balance := portfolio.cash_balance + cost;
  end if;

  insert into public.portfolio_transactions (
    portfolio_id, holding_id, market, symbol, side, quantity, price, fees, currency, traded_at,
    rationale, risk_note, source, broker_reference
  ) values (
    portfolio.id, holding.id, dataset.market, dataset.symbol, p_side, p_quantity, last_close, 0, dataset.currency, now(),
    left(coalesce(p_rationale, ''), 2000), left(coalesce(p_risk_note, ''), 2000), 'simulated',
    'Simulated at the close on ' || coalesce(as_of, 'n/a') || ' — not a live price'
  );
  update public.portfolios set cash_balance = portfolio.cash_balance, updated_at = now()
  where id = portfolio.id
  returning * into portfolio;
  insert into public.audit_logs (actor_id, action, resource_type, resource_id, details)
  values (auth.uid(), 'portfolio.simulated_trade', 'portfolio', portfolio.id::text,
          jsonb_build_object('symbol', dataset.symbol, 'side', p_side, 'quantity', p_quantity, 'price', last_close, 'simulated', true));
  return portfolio;
end;
$$;

-- Simulated balances and positions are maintained only by the trade function.
create or replace function public.guard_simulated_portfolio() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if current_setting('nairastock.trusted', true) = 'on' or auth.role() = 'service_role' then
    return coalesce(new, old);
  end if;
  if exists (select 1 from public.portfolios p where p.id = (coalesce(new, old)).portfolio_id and p.kind = 'simulated') then
    raise exception 'Positions in the simulated portfolio are changed by placing a simulated trade' using errcode = '42501';
  end if;
  return coalesce(new, old);
end;
$$;

create trigger portfolio_holdings_guard before insert or update or delete on public.portfolio_holdings
  for each row execute function public.guard_simulated_portfolio();

-- A portfolio belongs to one student. SECURITY DEFINER functions bypass row
-- security, so the ownership check lives here.
create or replace function public.portfolio_value(p_portfolio_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.portfolios p where p.id = p_portfolio_id) then
    raise exception 'Portfolio not found' using errcode = 'P0002';
  end if;
  if not public.owns_or_reviews((select student_id from public.portfolios p where p.id = p_portfolio_id)) then
    raise exception 'This portfolio is private' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'cash_balance', p.cash_balance,
    'base_currency', p.base_currency,
    'starting_cash', p.starting_cash,
    'holdings', coalesce((
      select jsonb_agg(jsonb_build_object(
               'market', h.market, 'symbol', h.symbol, 'company_name', h.company_name,
               'quantity', h.quantity, 'average_price', h.average_price,
               'target_allocation_percent', h.target_allocation_percent, 'rationale', h.rationale,
               'last_close', d.last_close, 'as_of', d.as_of, 'data_type', d.data_type,
               'source_name', d.source_name, 'currency', d.currency,
               'market_value', case when d.last_close is null then null else round(h.quantity * d.last_close, 2) end,
               'unrealised', case when d.last_close is null then null else round(h.quantity * (d.last_close - h.average_price), 2) end)
             order by h.market, h.symbol)
      from public.portfolio_holdings h
      left join lateral (
        select case when ((x.prices ->> (jsonb_array_length(x.prices) - 1))::jsonb) ->> 'close' ~ '^[0-9.]+$'
                    then (((x.prices ->> (jsonb_array_length(x.prices) - 1))::jsonb) ->> 'close')::numeric end as last_close,
               ((x.prices ->> (jsonb_array_length(x.prices) - 1))::jsonb) ->> 'date' as as_of,
               x.data_type, x.source_name, x.currency
        from public.market_datasets x
        where x.market = h.market and x.symbol = h.symbol and x.is_published
          and jsonb_typeof(x.prices) = 'array' and jsonb_array_length(x.prices) > 0
        -- Prefer real, dated data over simulated; the row says which one was used.
        order by (x.data_type <> 'simulated') desc, x.as_of desc nulls last limit 1) d on true
      where h.portfolio_id = p.id and h.quantity > 0), '[]'))
  from public.portfolios p
  where p.id = p_portfolio_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Reviewing workspace submissions
-- ---------------------------------------------------------------------------
create or replace function public.review_learning_work(
  p_kind text,
  p_work_id uuid,
  p_feedback text,
  p_approved boolean default true
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  owner uuid;
begin
  if p_kind not in ('research', 'chart', 'risk', 'portfolio') then
    raise exception 'Unknown work type' using errcode = '22023';
  end if;
  if btrim(coalesce(p_feedback, '')) = '' then
    raise exception 'Write feedback for the student' using errcode = '22023';
  end if;
  case p_kind
    when 'research' then
      select student_id into owner from public.research_reports where id = p_work_id;
      if not found then raise exception 'Work not found' using errcode = 'P0002'; end if;
      if not public.can_review_student(owner) then raise exception 'You are not assigned to review this student''s work' using errcode = '42501'; end if;
      update public.research_reports
         set status = case when p_approved then 'reviewed' else 'draft' end, feedback = p_feedback, reviewed_at = now(), reviewed_by = auth.uid(), updated_at = now()
       where id = p_work_id;
    when 'chart' then
      select student_id into owner from public.chart_exercises where id = p_work_id;
      if not found then raise exception 'Work not found' using errcode = 'P0002'; end if;
      if not public.can_review_student(owner) then raise exception 'You are not assigned to review this student''s work' using errcode = '42501'; end if;
      update public.chart_exercises
         set status = case when p_approved then 'reviewed' else 'draft' end, feedback = p_feedback, reviewed_at = now(), reviewed_by = auth.uid(), updated_at = now()
       where id = p_work_id;
    when 'risk' then
      select student_id into owner from public.risk_plans where id = p_work_id;
      if not found then raise exception 'Work not found' using errcode = 'P0002'; end if;
      if not public.can_review_student(owner) then raise exception 'You are not assigned to review this student''s work' using errcode = '42501'; end if;
      update public.risk_plans
         set status = case when p_approved then 'reviewed' else 'draft' end, feedback = p_feedback, reviewed_at = now(), reviewed_by = auth.uid(), updated_at = now()
       where id = p_work_id;
    when 'portfolio' then
      select student_id into owner from public.portfolios where id = p_work_id;
      if not found then raise exception 'Work not found' using errcode = 'P0002'; end if;
      if not public.can_review_student(owner) then raise exception 'You are not assigned to review this student''s work' using errcode = '42501'; end if;
      update public.portfolios
         set review_status = case when p_approved then 'reviewed' else 'not_submitted' end, reviewer_feedback = p_feedback, reviewed_at = now(), reviewed_by = auth.uid(), updated_at = now()
       where id = p_work_id;
  end case;
  insert into public.audit_logs (actor_id, action, resource_type, resource_id, details)
  values (auth.uid(), 'learning_work.reviewed', p_kind, p_work_id::text, jsonb_build_object('approved', p_approved));
  perform public.notify_users(array[owner],
    case when p_approved then 'Your work was reviewed' else 'Your work was returned' end,
    left(p_feedback, 200), 'feedback', '/app/portfolio');
  return jsonb_build_object('id', p_work_id, 'kind', p_kind, 'approved', p_approved);
end;
$$;

create or replace function public.submit_learning_work(p_kind text, p_work_id uuid)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  owner uuid;
  current_status text;
begin
  if p_kind not in ('research', 'chart', 'risk', 'portfolio') then
    raise exception 'Unknown work type' using errcode = '22023';
  end if;
  case p_kind
    when 'research' then select student_id, status into owner, current_status from public.research_reports where id = p_work_id;
    when 'chart' then select student_id, status into owner, current_status from public.chart_exercises where id = p_work_id;
    when 'risk' then select student_id, status into owner, current_status from public.risk_plans where id = p_work_id;
    when 'portfolio' then select student_id, review_status into owner, current_status from public.portfolios where id = p_work_id;
  end case;
  if owner is null or owner <> auth.uid() then
    raise exception 'Work not found' using errcode = 'P0002';
  end if;
  case p_kind
    when 'research' then update public.research_reports set status = 'submitted', submitted_at = now(), updated_at = now() where id = p_work_id;
    when 'chart' then update public.chart_exercises set status = 'submitted', submitted_at = now(), updated_at = now() where id = p_work_id;
    when 'risk' then update public.risk_plans set status = 'submitted', submitted_at = now(), updated_at = now() where id = p_work_id;
    when 'portfolio' then update public.portfolios set review_status = 'submitted', submitted_at = now(), updated_at = now() where id = p_work_id;
  end case;
end;
$$;

-- ---------------------------------------------------------------------------
-- Capstone
-- ---------------------------------------------------------------------------
create or replace function public.submit_capstone(p_capstone_id uuid)
returns public.capstone_projects
language plpgsql security definer set search_path = '' as $$
declare
  project public.capstone_projects;
  section_key text;
  missing text[] := '{}';
begin
  select * into project from public.capstone_projects where id = p_capstone_id and student_id = auth.uid();
  if not found then
    raise exception 'Capstone project not found' using errcode = 'P0002';
  end if;
  if project.status in ('submitted', 'under_review', 'approved') then
    raise exception 'This capstone has already been submitted' using errcode = 'P0004';
  end if;
  foreach section_key in array array['investment_research', 'fundamental_analysis', 'technical_analysis',
                                     'portfolio_construction', 'risk_management', 'investment_rationale']
  loop
    if length(btrim(coalesce(project.sections ->> section_key, ''))) < 40 then
      missing := missing || section_key;
    end if;
  end loop;
  if cardinality(missing) > 0 then
    raise exception 'Complete every capstone section (at least 40 characters each). Missing: %', array_to_string(missing, ', ')
      using errcode = 'P0004';
  end if;
  update public.capstone_projects
     set status = 'submitted', submitted_at = now(), updated_at = now()
   where id = p_capstone_id
   returning * into project;
  return project;
end;
$$;

create or replace function public.review_capstone(
  p_capstone_id uuid, p_decision text, p_feedback text, p_score numeric default null
) returns public.capstone_projects
language plpgsql security definer set search_path = '' as $$
declare
  project public.capstone_projects;
begin
  select * into project from public.capstone_projects where id = p_capstone_id;
  if not found then
    raise exception 'Capstone project not found' using errcode = 'P0002';
  end if;
  if not public.can_review_student(project.student_id) then
    raise exception 'You are not assigned to review this student''s capstone' using errcode = '42501';
  end if;
  if p_decision not in ('approve', 'request_revision', 'reject') then
    raise exception 'Decision must be approve, request_revision or reject' using errcode = '22023';
  end if;
  if project.status not in ('submitted', 'under_review', 'revision_required') then
    raise exception 'Only a submitted capstone can be reviewed' using errcode = 'P0004';
  end if;
  if p_decision = 'approve' and (p_score is null or p_score < 0 or p_score > 100) then
    raise exception 'An approved capstone needs a score between 0 and 100' using errcode = '22023';
  end if;
  if btrim(coalesce(p_feedback, '')) = '' then
    raise exception 'Write feedback for the student' using errcode = '22023';
  end if;
  update public.capstone_projects
     set status = case p_decision when 'approve' then 'approved' when 'request_revision' then 'revision_required' else 'rejected' end,
         reviewer_feedback = p_feedback,
         score = case when p_decision = 'approve' then round(p_score, 2) else score end,
         reviewed_at = now(), reviewed_by = auth.uid(), updated_at = now()
   where id = p_capstone_id
   returning * into project;
  insert into public.audit_logs (actor_id, action, resource_type, resource_id, details)
  values (auth.uid(), 'capstone.reviewed', 'capstone_project', p_capstone_id::text,
          jsonb_build_object('decision', p_decision, 'score', p_score));
  perform public.notify_users(array[project.student_id],
    case p_decision when 'approve' then 'Your capstone project was approved'
                    when 'request_revision' then 'Your capstone needs revision'
                    else 'Your capstone project was not approved' end,
    left(p_feedback, 200), 'capstone', '/app/capstone');
  return project;
end;
$$;

-- ---------------------------------------------------------------------------
-- Certificates: linked to real academic completion
-- ---------------------------------------------------------------------------
-- A student's attendance is their own record, or their instructor's.
create or replace function public.attendance_percent(p_student_id uuid, p_cohort_id uuid) returns numeric
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.owns_or_reviews(p_student_id) then
    raise exception 'You cannot view this student''s attendance' using errcode = '42501';
  end if;
  return coalesce(round(100.0 * count(*) filter (where a.status in ('present', 'late'))
                       / nullif(count(*), 0), 2), 100)
  from public.class_attendance a
  join public.class_sessions s on s.id = a.session_id
  where a.student_id = p_student_id and s.cohort_id = p_cohort_id
    and s.room_kind = 'class' and s.status = 'ended';
end;
$$;

-- A student's grades are their own record, or their instructor's.
create or replace function public.graduation_score(p_student_id uuid, p_cohort_id uuid) returns numeric
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.owns_or_reviews(p_student_id) then
    raise exception 'You cannot view this student''s grades' using errcode = '42501';
  end if;
  return round(avg(pct), 2)
  from (
    select s.score / a.max_score * 100 as pct
    from public.submissions s
    join public.assignments a on a.id = s.assignment_id
    where s.student_id = p_student_id and a.cohort_id = p_cohort_id
      and s.status = 'graded' and s.score is not null
    union all
    select t.score
    from public.assessment_attempts t
    join public.assessments m on m.id = t.assessment_id
    where t.student_id = p_student_id and m.cohort_id = p_cohort_id
      and t.submitted_at is not null and t.score is not null
  ) graded;
end;
$$;

create or replace function public.certificate_eligibility(p_student_id uuid, p_cohort_id uuid)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  requirements jsonb;
  attendance numeric;
  score numeric;
  capstone text;
  reasons text[] := '{}';
  completed boolean;
begin
  if not (p_student_id = auth.uid() or public.can_review_student(p_student_id) or public.is_ops()) then
    raise exception 'You cannot view this student''s eligibility' using errcode = '42501';
  end if;
  select s.certificate_requirements into requirements from public.academy_settings s where s.id;
  attendance := coalesce(public.attendance_percent(p_student_id, p_cohort_id), 100);
  score := public.graduation_score(p_student_id, p_cohort_id);
  select status into capstone from public.capstone_projects where student_id = p_student_id and cohort_id = p_cohort_id;
  select exists (
    select 1 from public.enrolments e where e.student_id = p_student_id and e.cohort_id = p_cohort_id
      and e.status in ('active', 'completed')) into completed;
  if not completed then
    reasons := array_append(reasons, 'No learning enrolment on this cohort');
  end if;
  if score is null then
    reasons := array_append(reasons, 'No graded work yet');
  elsif score < coalesce((requirements ->> 'min_assessment_score')::numeric, 60) then
    reasons := array_append(reasons, format('Average score %s is below the required %s', score, requirements ->> 'min_assessment_score'));
  end if;
  if attendance < coalesce((requirements ->> 'min_attendance_percent')::numeric, 70) then
    reasons := array_append(reasons, format('Attendance %s%% is below the required %s%%', attendance, requirements ->> 'min_attendance_percent'));
  end if;
  if coalesce((requirements ->> 'capstone_approved')::boolean, true) and coalesce(capstone, 'draft') <> 'approved' then
    reasons := array_append(reasons, 'Capstone portfolio project is not approved');
  end if;
  return jsonb_build_object(
    'eligible', cardinality(reasons) = 0,
    'reasons', reasons,
    'attendance_percent', attendance,
    'graduation_score', score,
    'capstone_status', coalesce(capstone, 'draft'),
    'requirements', requirements);
end;
$$;

create or replace function public.issue_certificate(p_student_id uuid, p_cohort_id uuid)
returns public.certificates
language plpgsql security definer set search_path = '' as $$
declare
  cohort public.cohorts;
  student public.profiles;
  eligibility jsonb;
  number text;
  result public.certificates;
  score numeric;
begin
  if not public.is_ops() then
    raise exception 'Only the CEO or an Administrator can issue certificates' using errcode = '42501';
  end if;
  select * into cohort from public.cohorts where id = p_cohort_id;
  select * into student from public.profiles where id = p_student_id;
  if not found or cohort.id is null then
    raise exception 'Student or cohort not found' using errcode = 'P0002';
  end if;
  eligibility := public.certificate_eligibility(p_student_id, p_cohort_id);
  if not (eligibility ->> 'eligible')::boolean then
    raise exception 'This student does not meet the certificate requirements: %',
      array_to_string(ARRAY(select jsonb_array_elements_text(eligibility -> 'reasons')), '; ')
      using errcode = 'P0004';
  end if;
  if exists (select 1 from public.certificates c
             where c.student_id = p_student_id and c.programme_id = cohort.programme_id and c.status = 'issued') then
    raise exception 'This student already holds an issued certificate for this programme' using errcode = 'P0004';
  end if;
  score := public.graduation_score(p_student_id, p_cohort_id);
  loop
    number := 'NSA-' || to_char(now(), 'YYYY') || '-' || lpad(floor(random() * 1000000)::integer::text, 6, '0');
    exit when not exists (select 1 from public.certificates c where c.certificate_number = number);
  end loop;
  insert into public.certificates (
    student_id, programme_id, cohort_id, certificate_number, recipient_name, issued_by, final_score
  ) values (
    p_student_id, cohort.programme_id, p_cohort_id, number, student.full_name, auth.uid(), score
  ) returning * into result;
  insert into public.audit_logs (actor_id, action, resource_type, resource_id, details)
  values (auth.uid(), 'certificate.issued', 'certificate', result.id::text, jsonb_build_object('number', number));
  perform public.notify_users(array[p_student_id], 'Your certificate has been issued',
    'Certificate ' || number || ' is ready to download.', 'certificate', '/app/certificates');
  return result;
end;
$$;

create or replace function public.revoke_certificate(p_certificate_id uuid, p_reason text)
returns public.certificates
language plpgsql security definer set search_path = '' as $$
declare
  certificate public.certificates;
begin
  if not public.is_ops() then
    raise exception 'Only the CEO or an Administrator can revoke certificates' using errcode = '42501';
  end if;
  select * into certificate from public.certificates where id = p_certificate_id;
  if not found then
    raise exception 'Certificate not found' using errcode = 'P0002';
  end if;
  if btrim(coalesce(p_reason, '')) = '' then
    raise exception 'Record the reason for revoking the certificate' using errcode = '22023';
  end if;
  update public.certificates
     set status = 'revoked', revoked_at = now(), revocation_reason = p_reason
   where id = p_certificate_id
   returning * into certificate;
  insert into public.audit_logs (actor_id, action, resource_type, resource_id, details)
  values (auth.uid(), 'certificate.revoked', 'certificate', p_certificate_id::text, jsonb_build_object('reason', p_reason));
  perform public.notify_users(array[certificate.student_id], 'Your certificate was revoked', p_reason, 'certificate', '/app/certificates');
  return certificate;
end;
$$;

-- Public verification reveals only what a verifier needs to see.
create or replace function public.verify_certificate(p_certificate_number text)
returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce((
    select jsonb_build_object(
      'found', true,
      'certificate_number', c.certificate_number,
      'recipient_name', c.recipient_name,
      'programme_title', p.title,
      'cohort_name', co.name,
      'issue_date', c.issue_date,
      'status', c.status,
      'valid', c.status = 'issued')
    from public.certificates c
    join public.programmes p on p.id = c.programme_id
    join public.cohorts co on co.id = c.cohort_id
    where c.certificate_number = upper(btrim(coalesce(p_certificate_number, '')))
    limit 1), jsonb_build_object('found', false))
$$;

-- ---------------------------------------------------------------------------
-- Internships
-- ---------------------------------------------------------------------------
create or replace function public.internship_eligibility(p_opportunity_id uuid)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  opportunity public.internship_opportunities;
  rules jsonb;
  reasons text[] := '{}';
  best_score numeric := 0;
  certified boolean;
begin
  select * into opportunity from public.internship_opportunities where id = p_opportunity_id;
  if not found then
    raise exception 'Opportunity not found' using errcode = 'P0002';
  end if;
  rules := opportunity.eligibility || (select s.internship_eligibility from public.academy_settings s where s.id);
  if opportunity.status <> 'open' then
    reasons := array_append(reasons, 'This opportunity is not open for applications');
  end if;
  if opportunity.opens_at is not null and opportunity.opens_at > now() then
    reasons := array_append(reasons, 'Applications have not opened yet');
  end if;
  if opportunity.closes_at is not null and opportunity.closes_at < now() then
    reasons := array_append(reasons, 'The application window has closed');
  end if;
  select exists (select 1 from public.certificates c where c.student_id = auth.uid() and c.status = 'issued')
    into certified;
  select coalesce(max(public.graduation_score(auth.uid(), e.cohort_id)), 0) into best_score
  from public.enrolments e where e.student_id = auth.uid();
  if coalesce((rules ->> 'require_certificate')::boolean, true) and not certified then
    reasons := array_append(reasons, 'A verifiable programme certificate is required');
  end if;
  if best_score < coalesce((rules ->> 'min_graduation_score')::numeric, 70) then
    reasons := array_append(reasons, format('A graduation score of at least %s is required', rules ->> 'min_graduation_score'));
  end if;
  return jsonb_build_object('eligible', cardinality(reasons) = 0, 'reasons', reasons,
                            'graduation_score', best_score, 'certified', certified, 'rules', rules);
end;
$$;

create or replace function public.apply_for_internship(p_opportunity_id uuid, p_statement text)
returns public.internship_applications
language plpgsql security definer set search_path = '' as $$
declare
  eligibility jsonb;
  result public.internship_applications;
begin
  eligibility := public.internship_eligibility(p_opportunity_id);
  if not (eligibility ->> 'eligible')::boolean then
    raise exception 'You do not meet the eligibility criteria: %',
      array_to_string(ARRAY(select jsonb_array_elements_text(eligibility -> 'reasons')), '; ')
      using errcode = 'P0004';
  end if;
  if length(btrim(coalesce(p_statement, ''))) < 30 then
    raise exception 'Write a short statement (at least 30 characters)' using errcode = '22023';
  end if;
  insert into public.internship_applications (opportunity_id, student_id, statement)
  values (p_opportunity_id, auth.uid(), btrim(p_statement))
  on conflict (opportunity_id, student_id) do update
    set statement = excluded.statement, status = 'submitted', review_note = null, reviewed_at = null, updated_at = now()
  where public.internship_applications.status in ('withdrawn', 'rejected')
  returning * into result;
  if result.id is null then
    raise exception 'You have already applied for this opportunity' using errcode = 'P0004';
  end if;
  insert into public.audit_logs (actor_id, action, resource_type, resource_id, details)
  values (auth.uid(), 'internship.applied', 'internship_application', result.id::text, jsonb_build_object('opportunity_id', p_opportunity_id));
  return result;
end;
$$;

create or replace function public.withdraw_internship_application(p_application_id uuid)
returns public.internship_applications
language plpgsql security definer set search_path = '' as $$
declare
  application public.internship_applications;
begin
  select * into application from public.internship_applications
  where id = p_application_id and student_id = auth.uid();
  if not found then
    raise exception 'Application not found' using errcode = 'P0002';
  end if;
  if application.status in ('accepted', 'withdrawn') then
    raise exception 'This application can no longer be withdrawn' using errcode = 'P0004';
  end if;
  update public.internship_applications set status = 'withdrawn', updated_at = now()
  where id = p_application_id returning * into application;
  return application;
end;
$$;

create or replace function public.review_internship_application(
  p_application_id uuid, p_status text, p_note text default null
) returns public.internship_applications
language plpgsql security definer set search_path = '' as $$
declare
  application public.internship_applications;
begin
  if not public.is_ops() then
    raise exception 'Only the CEO or an Administrator can review internship applications' using errcode = '42501';
  end if;
  if p_status not in ('under_review', 'shortlisted', 'offered', 'rejected') then
    raise exception 'Status must be under_review, shortlisted, offered or rejected' using errcode = '22023';
  end if;
  select * into application from public.internship_applications where id = p_application_id;
  if not found then
    raise exception 'Application not found' using errcode = 'P0002';
  end if;
  if application.status in ('accepted', 'withdrawn') then
    raise exception 'This application is closed' using errcode = 'P0004';
  end if;
  update public.internship_applications
     set status = p_status, review_note = p_note, reviewed_at = now(), reviewed_by = auth.uid(), updated_at = now()
   where id = p_application_id
   returning * into application;
  insert into public.audit_logs (actor_id, action, resource_type, resource_id, details)
  values (auth.uid(), 'internship_application.reviewed', 'internship_application', p_application_id::text, jsonb_build_object('status', p_status));
  perform public.notify_users(array[application.student_id], 'Update on your internship application',
    case p_status when 'shortlisted' then 'You have been shortlisted.'
                  when 'offered' then 'Congratulations — you have been offered a place.'
                  when 'rejected' then 'You were not selected this time.'
                  else 'Your application is under review.' end, 'internship', '/app/career');
  return application;
end;
$$;

create or replace function public.schedule_interview(
  p_application_id uuid, p_starts_at timestamptz, p_duration_minutes integer,
  p_mode text, p_location_or_link text, p_notes text default ''
) returns public.internship_interviews
language plpgsql security definer set search_path = '' as $$
declare
  result public.internship_interviews;
begin
  if not public.is_ops() then
    raise exception 'Only the CEO or an Administrator can schedule interviews' using errcode = '42501';
  end if;
  if not exists (select 1 from public.internship_applications where id = p_application_id) then
    raise exception 'Application not found' using errcode = 'P0002';
  end if;
  if p_starts_at is null or p_starts_at < now() then
    raise exception 'Choose a future date and time' using errcode = '22023';
  end if;
  if p_duration_minutes is null or p_duration_minutes not between 10 and 240 then
    raise exception 'Interview length must be between 10 and 240 minutes' using errcode = '22023';
  end if;
  if coalesce(p_mode, 'online') not in ('online', 'physical') then
    raise exception 'Mode must be online or physical' using errcode = '22023';
  end if;
  insert into public.internship_interviews (
    application_id, starts_at, duration_minutes, mode, location_or_link, notes, created_by
  ) values (
    p_application_id, p_starts_at, p_duration_minutes, coalesce(p_mode, 'online'), p_location_or_link, p_notes, auth.uid()
  )
  on conflict (application_id) do update
    set starts_at = excluded.starts_at, duration_minutes = excluded.duration_minutes, mode = excluded.mode,
        location_or_link = excluded.location_or_link, notes = excluded.notes, status = 'scheduled', created_by = excluded.created_by
  returning * into result;
  update public.internship_applications
     set status = 'interview_scheduled', reviewed_at = now(), reviewed_by = auth.uid(), updated_at = now()
   where id = p_application_id;
  perform public.notify_users(
    array(select student_id from public.internship_applications where id = p_application_id),
    'Interview scheduled', 'Your internship interview is scheduled for ' || to_char(p_starts_at, 'DY, DD Mon HH12:MI AM "UTC"') || '.',
    'internship', '/app/career');
  return result;
end;
$$;

create or replace function public.start_internship(
  p_application_id uuid, p_mentor_id uuid, p_supervisor_id uuid, p_start_date date, p_end_date date
) returns public.internships
language plpgsql security definer set search_path = '' as $$
declare
  application public.internship_applications;
  result public.internships;
begin
  if not public.is_ops() then
    raise exception 'Only the CEO or an Administrator can start internships' using errcode = '42501';
  end if;
  select * into application from public.internship_applications where id = p_application_id;
  if not found then
    raise exception 'Application not found' using errcode = 'P0002';
  end if;
  if application.status in ('withdrawn', 'rejected', 'accepted') then
    raise exception 'This application is not available for placement' using errcode = 'P0004';
  end if;
  if p_start_date is null or p_end_date is null or p_end_date < p_start_date then
    raise exception 'The internship must end on or after its start date' using errcode = '22023';
  end if;
  if p_mentor_id is not null and not exists (select 1 from public.profiles p where p.id = p_mentor_id and p.role in ('instructor', 'admin', 'ceo') and p.is_active) then
    raise exception 'Choose a valid mentor' using errcode = '22023';
  end if;
  if p_supervisor_id is not null and not exists (select 1 from public.profiles p where p.id = p_supervisor_id and p.role in ('instructor', 'admin', 'ceo') and p.is_active) then
    raise exception 'Choose a valid supervisor' using errcode = '22023';
  end if;
  insert into public.internships (application_id, student_id, mentor_id, supervisor_id, start_date, end_date, created_by)
  values (p_application_id, application.student_id, p_mentor_id, p_supervisor_id, p_start_date, p_end_date, auth.uid())
  on conflict (application_id) do update
    set mentor_id = excluded.mentor_id, supervisor_id = excluded.supervisor_id,
        start_date = excluded.start_date, end_date = excluded.end_date, status = 'active', updated_at = now()
  returning * into result;
  update public.internship_applications
     set status = 'accepted', reviewed_at = now(), reviewed_by = auth.uid(), updated_at = now()
   where id = p_application_id;
  insert into public.audit_logs (actor_id, action, resource_type, resource_id, details)
  values (auth.uid(), 'internship.started', 'internship', result.id::text, jsonb_build_object('application_id', p_application_id));
  perform public.notify_users(array[application.student_id], 'Internship placement',
    'Your Research Analyst Internship runs from ' || to_char(p_start_date, 'DD Mon YYYY') || ' to ' || to_char(p_end_date, 'DD Mon YYYY') || '.',
    'internship', '/app/career');
  return result;
end;
$$;

create or replace function public.review_internship(
  p_internship_id uuid, p_kind text, p_feedback text, p_rating integer default null
) returns public.internship_reviews
language plpgsql security definer set search_path = '' as $$
declare
  internship public.internships;
  result public.internship_reviews;
begin
  select * into internship from public.internships where id = p_internship_id;
  if not found then
    raise exception 'Internship not found' using errcode = 'P0002';
  end if;
  if not (public.is_ops() or internship.mentor_id = auth.uid() or internship.supervisor_id = auth.uid()) then
    raise exception 'Only the assigned mentor or supervisor can review this internship' using errcode = '42501';
  end if;
  if p_kind not in ('progress', 'final') then
    raise exception 'Review kind must be progress or final' using errcode = '22023';
  end if;
  if p_rating is not null and p_rating not between 1 and 5 then
    raise exception 'Rating must be between 1 and 5' using errcode = '22023';
  end if;
  if btrim(coalesce(p_feedback, '')) = '' then
    raise exception 'Write feedback' using errcode = '22023';
  end if;
  insert into public.internship_reviews (internship_id, reviewer_id, kind, feedback, rating)
  values (p_internship_id, auth.uid(), p_kind, p_feedback, p_rating)
  returning * into result;
  if p_kind = 'final' then
    update public.internships
       set status = 'completed', final_evaluation = p_feedback, updated_at = now()
     where id = p_internship_id;
  end if;
  perform public.notify_users(array[internship.student_id],
    case when p_kind = 'final' then 'Your internship review is complete' else 'New internship progress review' end,
    left(p_feedback, 200), 'internship', '/app/career');
  return result;
end;
$$;

create or replace function public.close_internship(p_internship_id uuid, p_status text, p_evaluation text)
returns public.internships
language plpgsql security definer set search_path = '' as $$
declare
  internship public.internships;
begin
  if not public.is_ops() then
    raise exception 'Only the CEO or an Administrator can close internships' using errcode = '42501';
  end if;
  if p_status not in ('terminated', 'withdrawn') then
    raise exception 'Status must be terminated or withdrawn' using errcode = '22023';
  end if;
  update public.internships
     set status = p_status, final_evaluation = p_evaluation, updated_at = now()
   where id = p_internship_id
   returning * into internship;
  if not found then
    raise exception 'Internship not found' using errcode = 'P0002';
  end if;
  insert into public.audit_logs (actor_id, action, resource_type, resource_id, details)
  values (auth.uid(), 'internship.closed', 'internship', p_internship_id::text, jsonb_build_object('status', p_status));
  return internship;
end;
$$;

do $$
declare
  t text;
begin
  foreach t in array array['market_datasets', 'research_reports', 'chart_exercises', 'risk_plans', 'portfolios',
                           'portfolio_holdings', 'brokerage_guides', 'student_brokerage_accounts',
                           'capstone_projects', 'internship_opportunities', 'internship_applications', 'internships']
  loop
    execute format('create trigger %I before update on public.%I for each row execute function public.touch_updated_at()', t || '_touch', t);
  end loop;
end $$;

create trigger portfolios_audit after update on public.portfolios
  for each row execute function public.audit_row_changed();
create trigger capstone_projects_audit after update of status on public.capstone_projects
  for each row execute function public.audit_row_changed();
create trigger internship_opportunities_audit after insert or update or delete on public.internship_opportunities
  for each row execute function public.audit_row_changed();
create trigger internship_applications_audit after update on public.internship_applications
  for each row execute function public.audit_row_changed();
create trigger internships_audit after update on public.internships
  for each row execute function public.audit_row_changed();


-- ---------------------------------------------------------------------------
-- Market data honesty
-- ---------------------------------------------------------------------------
-- Every dataset states what it is, where it came from and when it was current.
-- Simulated data is allowed and needs no source, because it claims nothing;
-- anything presented as real must be traceable.
create or replace function public.guard_market_dataset() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.data_type <> 'simulated' and btrim(coalesce(new.source_name, '')) = '' then
    raise exception 'Record where this market data came from' using errcode = '22023';
  end if;
  if new.data_type in ('historical', 'delayed', 'live') and new.as_of is null then
    raise exception 'Record the date this market data was current' using errcode = '22023';
  end if;
  if new.as_of is not null and new.as_of > current_date then
    raise exception 'The as-of date of market data cannot be in the future' using errcode = '22023';
  end if;
  if new.data_type in ('delayed', 'live')
     and (new.source_url is null or btrim(new.source_url) !~ '^https?://') then
    raise exception 'Delayed or live market data must link to the page it was taken from' using errcode = '22023';
  end if;
  if exists (
    select 1 from jsonb_array_elements(new.prices) point
    where jsonb_typeof(point) <> 'object' or not (point ? 'date') or not (point ? 'close')
  ) then
    raise exception 'Every price point needs a date and a closing price' using errcode = '22023';
  end if;
  return new;
end;
$$;

create trigger market_datasets_guard before insert or update on public.market_datasets
  for each row execute function public.guard_market_dataset();

-- ---------------------------------------------------------------------------
-- Access
-- ---------------------------------------------------------------------------
alter table public.market_datasets enable row level security;
alter table public.research_reports enable row level security;
alter table public.chart_exercises enable row level security;
alter table public.risk_plans enable row level security;
alter table public.portfolios enable row level security;
alter table public.portfolio_holdings enable row level security;
alter table public.portfolio_transactions enable row level security;
alter table public.brokerage_guides enable row level security;
alter table public.brokerage_steps enable row level security;
alter table public.student_brokerage_checklist enable row level security;
alter table public.student_brokerage_accounts enable row level security;
alter table public.capstone_projects enable row level security;
alter table public.certificates enable row level security;
alter table public.internship_opportunities enable row level security;
alter table public.internship_applications enable row level security;
alter table public.internship_interviews enable row level security;
alter table public.internships enable row level security;
alter table public.internship_reviews enable row level security;

create policy market_datasets_select on public.market_datasets for select
  using (is_published or public.is_staff());
create policy market_datasets_write on public.market_datasets for all
  using (public.is_ops() or public.current_role() = 'instructor')
  with check (public.is_ops() or public.current_role() = 'instructor');

-- Students write their own work while it is a draft. Review outcomes are written
-- by the review function alone, never by the person being reviewed.
create policy research_reports_select on public.research_reports for select
  using (public.owns_or_reviews(student_id));
create policy research_reports_insert on public.research_reports for insert
  with check (student_id = auth.uid() and status = 'draft');
create policy research_reports_update on public.research_reports for update
  using (student_id = auth.uid() and status = 'draft') with check (student_id = auth.uid() and status = 'draft');
create policy chart_exercises_select on public.chart_exercises for select
  using (public.owns_or_reviews(student_id));
create policy chart_exercises_insert on public.chart_exercises for insert
  with check (student_id = auth.uid() and status = 'draft');
create policy chart_exercises_update on public.chart_exercises for update
  using (student_id = auth.uid() and status = 'draft') with check (student_id = auth.uid() and status = 'draft');
create policy risk_plans_select on public.risk_plans for select
  using (public.owns_or_reviews(student_id));
create policy risk_plans_insert on public.risk_plans for insert
  with check (student_id = auth.uid() and status = 'draft');
create policy risk_plans_update on public.risk_plans for update
  using (student_id = auth.uid() and status = 'draft') with check (student_id = auth.uid() and status = 'draft');

create policy portfolios_select on public.portfolios for select
  using (public.owns_or_reviews(student_id));
create policy portfolios_insert on public.portfolios for insert
  with check (student_id = auth.uid() and kind = 'record' and review_status = 'not_submitted');
-- A portfolio is editable until it is submitted, and again if a reviewer returns it.
create policy portfolios_update on public.portfolios for update
  using (student_id = auth.uid() and review_status = 'not_submitted')
  with check (student_id = auth.uid() and review_status = 'not_submitted');

create policy portfolio_holdings_select on public.portfolio_holdings for select
  using (public.owns_or_reviews((select student_id from public.portfolios p where p.id = portfolio_id)));
create policy portfolio_holdings_write on public.portfolio_holdings for all
  using (exists (select 1 from public.portfolios p
                 where p.id = portfolio_id and p.student_id = auth.uid() and p.kind = 'record'))
  with check (exists (select 1 from public.portfolios p
                      where p.id = portfolio_id and p.student_id = auth.uid() and p.kind = 'record'));

create policy portfolio_transactions_select on public.portfolio_transactions for select
  using (public.owns_or_reviews((select student_id from public.portfolios p where p.id = portfolio_id)));
create policy portfolio_transactions_insert on public.portfolio_transactions for insert
  with check (source = 'brokerage_record'
              and (select student_id from public.portfolios p where p.id = portfolio_id) = auth.uid());
create policy portfolio_transactions_delete on public.portfolio_transactions for delete
  using (source = 'brokerage_record'
         and (select student_id from public.portfolios p where p.id = portfolio_id) = auth.uid());

create policy brokerage_guides_select on public.brokerage_guides for select
  using (status = 'approved' or public.is_ops());
create policy brokerage_guides_write on public.brokerage_guides for all
  using (public.is_ops()) with check (public.is_ops());

create policy brokerage_steps_select on public.brokerage_steps for select
  using (exists (select 1 from public.brokerage_guides g
                 where g.id = brokerage_steps.guide_id and (g.status = 'approved' or public.is_ops())));
create policy brokerage_steps_write on public.brokerage_steps for all
  using (public.is_ops()) with check (public.is_ops());

create policy student_brokerage_checklist_all on public.student_brokerage_checklist for all
  using (student_id = auth.uid())
  with check (student_id = auth.uid());

create policy student_brokerage_accounts_select on public.student_brokerage_accounts for select
  using (public.owns_or_reviews(student_id));
create policy student_brokerage_accounts_write on public.student_brokerage_accounts for all
  using (student_id = auth.uid()) with check (student_id = auth.uid());

create policy capstone_projects_select on public.capstone_projects for select
  using (public.owns_or_reviews(student_id));
create policy capstone_projects_insert on public.capstone_projects for insert
  with check (student_id = auth.uid() and status = 'draft' and public.is_enrolled_in_cohort(cohort_id));
create policy capstone_projects_update on public.capstone_projects for update
  using (student_id = auth.uid() and status in ('draft', 'revision_required', 'rejected'))
  with check (student_id = auth.uid() and status in ('draft', 'revision_required', 'rejected'));

create policy certificates_select on public.certificates for select
  using (student_id = auth.uid() or public.is_ops());

create policy internship_opportunities_select on public.internship_opportunities for select
  using (status = 'open' or public.is_ops());
create policy internship_opportunities_write on public.internship_opportunities for all
  using (public.is_ops()) with check (public.is_ops());

create policy internship_applications_select on public.internship_applications for select
  using (student_id = auth.uid() or public.is_ops());

create policy internship_interviews_select on public.internship_interviews for select
  using (exists (select 1 from public.internship_applications a
                 where a.id = internship_interviews.application_id
                   and (a.student_id = auth.uid() or public.is_ops())));

create policy internships_select on public.internships for select
  using (student_id = auth.uid() or mentor_id = auth.uid() or supervisor_id = auth.uid() or public.is_ops());

create policy internship_reviews_select on public.internship_reviews for select
  using (exists (select 1 from public.internships i
                 where i.id = internship_reviews.internship_id
                   and (i.student_id = auth.uid() or i.mentor_id = auth.uid() or i.supervisor_id = auth.uid() or public.is_ops())));


grant select on
  public.market_datasets, public.research_reports, public.chart_exercises, public.risk_plans, public.portfolios,
  public.portfolio_holdings, public.portfolio_transactions, public.brokerage_guides, public.brokerage_steps,
  public.student_brokerage_checklist, public.student_brokerage_accounts, public.capstone_projects, public.certificates,
  public.internship_opportunities, public.internship_applications, public.internship_interviews,
  public.internships, public.internship_reviews
  to authenticated, service_role;
grant insert, update, delete on
  public.market_datasets, public.research_reports, public.chart_exercises, public.risk_plans, public.portfolios,
  public.portfolio_holdings, public.portfolio_transactions, public.brokerage_guides, public.brokerage_steps,
  public.student_brokerage_checklist, public.student_brokerage_accounts, public.capstone_projects,
  public.internship_opportunities
  to authenticated, service_role;
grant all on
  public.market_datasets, public.research_reports, public.chart_exercises, public.risk_plans, public.portfolios,
  public.portfolio_holdings, public.portfolio_transactions, public.brokerage_guides, public.brokerage_steps,
  public.student_brokerage_checklist, public.student_brokerage_accounts, public.capstone_projects, public.certificates,
  public.internship_opportunities, public.internship_applications, public.internship_interviews,
  public.internships, public.internship_reviews
  to service_role;

revoke all on
  public.market_datasets, public.research_reports, public.chart_exercises, public.risk_plans, public.portfolios,
  public.portfolio_holdings, public.portfolio_transactions, public.brokerage_guides, public.brokerage_steps,
  public.student_brokerage_checklist, public.student_brokerage_accounts, public.capstone_projects, public.certificates,
  public.internship_opportunities, public.internship_applications, public.internship_interviews,
  public.internships, public.internship_reviews
  from anon;

-- Balances, grades and review fields are written only by trusted functions.
revoke insert, update, delete on public.certificates from authenticated;
revoke insert, update, delete on public.internship_applications,
  public.internship_interviews, public.internships, public.internship_reviews from authenticated;
revoke update on public.portfolios from authenticated;
grant update (name, description, is_capstone, cohort_id, updated_at) on public.portfolios to authenticated;
-- Grades, feedback and reviewer identity are written by the review functions only.
revoke update on public.research_reports from authenticated;
grant update (dataset_id, market, symbol, title, sections, assignment_id, updated_at) on public.research_reports to authenticated;
revoke update on public.chart_exercises from authenticated;
grant update (dataset_id, title, chart_config, analysis_notes, assignment_id, updated_at) on public.chart_exercises to authenticated;
revoke update on public.risk_plans from authenticated;
grant update (cohort_id, title, plan, assignment_id, updated_at) on public.risk_plans to authenticated;
revoke update, delete on public.capstone_projects from authenticated;
grant update (title, sections, portfolio_id, updated_at) on public.capstone_projects to authenticated;

revoke all on function public.can_review_student(uuid) from public, anon;
revoke all on function public.owns_or_reviews(uuid) from public, anon;
revoke all on function public.ensure_simulated_portfolio(text) from public, anon;
revoke all on function public.simulated_trade(uuid, uuid, text, numeric, text, text) from public, anon;
revoke all on function public.guard_simulated_portfolio() from public, anon;
revoke all on function public.portfolio_value(uuid) from public, anon;
revoke all on function public.review_learning_work(text, uuid, text, boolean) from public, anon;
revoke all on function public.submit_learning_work(text, uuid) from public, anon;
revoke all on function public.submit_capstone(uuid) from public, anon;
revoke all on function public.review_capstone(uuid, text, text, numeric) from public, anon;
revoke all on function public.attendance_percent(uuid, uuid) from public, anon;
revoke all on function public.graduation_score(uuid, uuid) from public, anon;
revoke all on function public.certificate_eligibility(uuid, uuid) from public, anon;
revoke all on function public.issue_certificate(uuid, uuid) from public, anon;
revoke all on function public.revoke_certificate(uuid, text) from public, anon;
revoke all on function public.verify_certificate(text) from public, anon;
revoke all on function public.internship_eligibility(uuid) from public, anon;
revoke all on function public.apply_for_internship(uuid, text) from public, anon;
revoke all on function public.withdraw_internship_application(uuid) from public, anon;
revoke all on function public.review_internship_application(uuid, text, text) from public, anon;
revoke all on function public.schedule_interview(uuid, timestamptz, integer, text, text, text) from public, anon;
revoke all on function public.start_internship(uuid, uuid, uuid, date, date) from public, anon;
revoke all on function public.review_internship(uuid, text, text, integer) from public, anon;
revoke all on function public.close_internship(uuid, text, text) from public, anon;

grant execute on function public.can_review_student(uuid), public.owns_or_reviews(uuid),
  public.ensure_simulated_portfolio(text), public.simulated_trade(uuid, uuid, text, numeric, text, text),
  public.portfolio_value(uuid), public.review_learning_work(text, uuid, text, boolean), public.submit_learning_work(text, uuid),
  public.submit_capstone(uuid), public.review_capstone(uuid, text, text, numeric), public.attendance_percent(uuid, uuid),
  public.graduation_score(uuid, uuid), public.certificate_eligibility(uuid, uuid), public.issue_certificate(uuid, uuid),
  public.revoke_certificate(uuid, text), public.internship_eligibility(uuid), public.apply_for_internship(uuid, text),
  public.withdraw_internship_application(uuid), public.review_internship_application(uuid, text, text),
  public.schedule_interview(uuid, timestamptz, integer, text, text, text), public.start_internship(uuid, uuid, uuid, date, date),
  public.review_internship(uuid, text, text, integer), public.close_internship(uuid, text, text)
  to authenticated, service_role;
grant execute on function public.verify_certificate(text) to anon, authenticated, service_role;
