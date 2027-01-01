create table public.brand_campaigns(
 id uuid primary key default gen_random_uuid(), title text not null check(length(trim(title)) between 2 and 110),
 category text not null, programme text not null, cohort_id uuid not null references public.cohorts,
 cohort_name text not null, eligibility text not null check(eligibility in ('approved','enrolled','graduate')),
 templates jsonb not null check(jsonb_typeof(templates)='array' and jsonb_array_length(templates) between 1 and 12),
 opens date not null, closes date not null check(closes>=opens), published boolean not null default false,
 created_at timestamptz default now(), check(eligibility='approved' or (eligibility='graduate' and category in ('Graduation','Programme completion')) or (eligibility='enrolled' and category in ('Student acceptance','Bootcamp participation','Investment education','Professional profile','Cohort campaign'))));
create table public.brand_members(
 campaign uuid references public.brand_campaigns on delete cascade, student uuid references public.profiles on delete cascade,
 approved_name text not null check(length(trim(approved_name)) between 2 and 120), primary key(campaign,student));
create table public.brand_designs(
 id uuid primary key default gen_random_uuid(), campaign uuid not null references public.brand_campaigns on delete cascade,
 student uuid not null references public.profiles on delete cascade, holder text not null, design text not null,
 title text not null, cohort text not null, programme text not null, created_at timestamptz not null default now());
create table public.academy_originals(
 id uuid primary key default gen_random_uuid(), student uuid references public.profiles on delete set null, holder text not null default '',
 title text not null default 'Certificate of completion', programme text not null default '', cohort text not null default 'Cohort 1',
 number text unique check(number=upper(trim(number)) and number ~ '^[A-Z0-9][A-Z0-9 ./_-]{3,79}$'), issued date,
 original text unique not null, filename text not null, state text not null default 'draft' check(state in ('draft','issued','revoked')),
 gallery boolean not null default false, downloads boolean not null default false, consent boolean not null default false,
 created_at timestamptz default now(), check(state='draft' or (number is not null and length(trim(holder))>1 and length(trim(programme))>1 and length(trim(title))>1 and length(trim(cohort))>0)));
create function public.brand_allowed(cid uuid) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select from public.brand_campaigns c join public.profiles p on p.id=auth.uid() and p.role='student' and p.is_active
 where c.id=cid and c.published and (now() at time zone 'Africa/Lagos')::date between c.opens and c.closes and
 case when c.eligibility='approved' then exists(select from public.brand_members m where m.campaign=c.id and m.student=p.id)
 when c.eligibility='graduate' then exists(select from public.certificates x where x.student_id=p.id and x.cohort_id=c.cohort_id and x.status='issued')
 else exists(select from public.enrolments e where e.student_id=p.id and e.cohort_id=c.cohort_id and e.status in ('active','completed')) end)
$$;
create function public.brand_issue(cid uuid,style_name text) returns public.brand_designs language plpgsql security definer set search_path='' as $$
declare c public.brand_campaigns; d public.brand_designs; n text;
begin
 select * into c from public.brand_campaigns where id=cid for share;
 if not public.brand_allowed(cid) or not exists(select from jsonb_array_elements(c.templates) t where t->>'name'=style_name) then raise exception 'Campaign unavailable';end if;
 if c.eligibility='approved' then select approved_name into strict n from public.brand_members where campaign=cid and student=auth.uid();
 else select full_name into strict n from public.profiles where id=auth.uid();end if;
 insert into public.brand_designs(campaign,student,holder,design,title,cohort,programme) values(cid,auth.uid(),n,style_name,c.title,c.cohort_name,c.programme) returning * into d;
 return d;
end $$;
create function public.original_consent(ref uuid,allowed boolean) returns void language plpgsql security definer set search_path='' as $$
begin update public.academy_originals set consent=allowed where id=ref and student=auth.uid() and state='issued' and public.is_active_account();if not found then raise exception 'Unavailable';end if;end $$;
create function public.original_guard() returns trigger language plpgsql set search_path='' as $$
begin
 if new.number is not null and exists(select from public.certificates where certificate_number=new.number) then raise exception 'Number already issued';end if;
 if tg_op='INSERT' then new.consent=false;
 elsif old.state='revoked' and new is distinct from old then raise exception 'Revoked records are final';
 elsif old.state='issued' and (new.state='draft' or new.number is distinct from old.number) then raise exception 'Revoke an issued number instead of removing it';
 elsif (to_jsonb(new)-'consent'-'gallery'-'downloads') is distinct from (to_jsonb(old)-'consent'-'gallery'-'downloads') then new.consent=false;
 elsif new.consent and not old.consent and new.student is distinct from auth.uid() then raise exception 'Only the holder can consent';end if;
 return new;
end $$;
create trigger original_guard before insert or update on public.academy_originals for each row execute function public.original_guard();
create function public.original_check(code text) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('found',true,'valid',state='issued','status',state,'certificate_number',number,'recipient_name',case when consent and student is not null then holder else 'Private holder' end,'title',title,'programme_title',programme,'cohort_name',cohort,'issue_date',issued)
 from public.academy_originals where state<>'draft' and length(code) between 4 and 80 and number=upper(trim(code))
$$;
create function public.original_gallery() returns table(id uuid,holder text,title text,programme text,cohort text,number text,issued date,downloads boolean) language sql stable security definer set search_path='' as $$
 select id,holder,title,programme,cohort,number,issued,downloads from public.academy_originals where state='issued' and student is not null and consent and gallery and lower(trim(cohort))='cohort 1'
$$;
create function public.brand_public(ref uuid) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('title',title,'category',category,'programme',programme,'cohort',cohort_name,'closes',closes) from public.brand_campaigns where id=ref and published and (now() at time zone 'Africa/Lagos')::date between opens and closes
$$;
create function public.brand_check(ref uuid) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('title',d.title,'holder',d.holder,'programme',d.programme,'cohort',d.cohort,'date',d.created_at) from public.brand_designs d join public.brand_campaigns c on c.id=d.campaign where d.id=ref and c.published and (c.eligibility<>'approved' or exists(select from public.brand_members where campaign=c.id and student=d.student and approved_name=d.holder))
$$;
alter table public.brand_campaigns enable row level security;
revoke all on public.brand_campaigns from public,anon,authenticated;
grant select,insert,update,delete on public.brand_campaigns to authenticated;
create policy staff on public.brand_campaigns for all to authenticated using(public.is_ops()) with check(public.is_ops());
create policy own on public.brand_campaigns for select to authenticated using(public.is_active_account() and public.brand_allowed(id));
alter table public.brand_members enable row level security;
revoke all on public.brand_members from public,anon,authenticated;
grant select,insert,update,delete on public.brand_members to authenticated;
create policy staff on public.brand_members for all to authenticated using(public.is_ops()) with check(public.is_ops());
create policy own on public.brand_members for select to authenticated using(public.is_active_account() and student=auth.uid());
alter table public.brand_designs enable row level security;
revoke all on public.brand_designs from public,anon,authenticated;
grant select on public.brand_designs to authenticated;
create policy staff on public.brand_designs for all to authenticated using(public.is_ops()) with check(public.is_ops());
create policy own on public.brand_designs for select to authenticated using(public.is_active_account() and student=auth.uid());
alter table public.academy_originals enable row level security;
revoke all on public.academy_originals from public,anon,authenticated;
grant select,insert,update on public.academy_originals to authenticated;
create policy staff on public.academy_originals for all to authenticated using(public.is_ops()) with check(public.is_ops());
create policy own on public.academy_originals for select to authenticated using(public.is_active_account() and student=auth.uid() and state<>'draft');
revoke execute on function public.brand_allowed(uuid) from public,anon,authenticated;
grant execute on function public.brand_allowed(uuid) to authenticated;
revoke execute on function public.brand_issue(uuid,text) from public,anon,authenticated;
grant execute on function public.brand_issue(uuid,text) to authenticated;
revoke execute on function public.original_consent(uuid,boolean) from public,anon,authenticated;
grant execute on function public.original_consent(uuid,boolean) to authenticated;
revoke execute on function public.original_check(text) from public,anon,authenticated;
grant execute on function public.original_check(text) to authenticated,anon;
revoke execute on function public.original_gallery() from public,anon,authenticated;
grant execute on function public.original_gallery() to authenticated,anon;
revoke execute on function public.brand_public(uuid) from public,anon,authenticated;
grant execute on function public.brand_public(uuid) to authenticated,anon;
revoke execute on function public.brand_check(uuid) from public,anon,authenticated;
grant execute on function public.brand_check(uuid) to authenticated,anon;
revoke execute on function public.original_guard() from public,anon,authenticated;

