create table public.original_requests (
 id uuid primary key default gen_random_uuid(),
 student uuid not null default auth.uid() references public.profiles(id) on delete cascade,
 printed_name text not null check(length(trim(printed_name)) between 2 and 120),
 status text not null default 'pending' check(status in ('pending','approved','declined')),
 created_at timestamptz not null default now(),
 decided_at timestamptz,
 reviewer uuid references public.profiles(id) on delete set null,
 award uuid references public.academy_originals(id)
);
create unique index one_open_original on public.original_requests(student) where status='pending';
alter table public.original_requests enable row level security;
revoke all on public.original_requests from public,anon,authenticated;
grant select,insert(printed_name) on public.original_requests to authenticated;
create policy read_request on public.original_requests for select to authenticated using(public.is_ops() or (student=auth.uid() and public.is_active_account()));
create policy submit_request on public.original_requests for insert to authenticated with check(student=auth.uid() and exists(select from public.profiles where id=auth.uid() and is_active and role='student'));
create function public.decide_original(request_id uuid, document_id uuid) returns void language plpgsql security definer set search_path='' as $$
declare req public.original_requests;
begin
 if public.is_ops() is not true then raise exception 'Admin required';end if;
 select * into req from public.original_requests where id=request_id and status='pending' for update;
 if not found then raise exception 'This request has already been handled.';end if;
 if document_id is not null then
  if not exists(select from public.profiles where id=req.student and is_active and role='student') then raise exception 'Student unavailable';end if;
  update public.academy_originals set student=req.student,state='issued',gallery=false,consent=false,downloads=false
   where id=document_id and student is null and state='draft' and lower(trim(cohort))='cohort 1'
   and lower(trim(holder))=lower(trim(req.printed_name));
  if not found then raise exception 'Select an unassigned draft with the same printed name.';end if;
 end if;
 update public.original_requests set status=case when document_id is null then 'declined' else 'approved' end,award=document_id,reviewer=auth.uid(),decided_at=now() where id=request_id;
end $$;
revoke all on function public.decide_original(uuid,uuid) from public,anon;
grant execute on function public.decide_original(uuid,uuid) to authenticated;
