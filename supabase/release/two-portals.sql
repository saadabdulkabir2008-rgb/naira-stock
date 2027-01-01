-- Apply after the base schema, on an invitation-only hosted installation.
create schema if not exists academy_private;
revoke all on schema academy_private from public, anon, authenticated;
create table academy_private.invites(
  proof bytea primary key, email text not null unique, full_name text not null,
  requested text not null check(requested in ('student','admin','ceo')),
  issuer uuid references public.profiles(id), expires timestamptz not null,
  claimed uuid unique, check ((requested='ceo')=(issuer is null))
);
alter table academy_private.invites enable row level security;
create unique index one_initial_claim on academy_private.invites(requested) where requested='ceo';
create function public.issue_account(p_email text,p_name text,p_role text) returns text
language plpgsql security definer set search_path='' as $$
declare
  addr text:=lower(trim(p_email));
  secret text:=gen_random_uuid()::text||gen_random_uuid()::text;
begin
  if public.is_ops() is not true or p_role not in ('student','admin')
     or (p_role='admin' and public.is_ceo() is not true) then
    raise exception 'Only the main admin may add admins' using errcode='42501';
  end if;
  if length(trim(p_name)) not between 2 and 120 or addr !~ '^[^ @]+@[^ @]+[.][^ @]+$'
     or exists(select from auth.users where lower(email)=addr)
     or exists(select from academy_private.invites where email=addr and requested='ceo')
  then raise exception 'Invalid or unavailable email or name'; end if;
  delete from academy_private.invites where email=addr and requested=p_role and claimed is null;
  insert into academy_private.invites(proof,email,full_name,requested,issuer,expires)
    values(sha256(convert_to(secret,'UTF8')),addr,trim(p_name),p_role,auth.uid(),now()+interval '48 hours');
  insert into public.audit_logs(actor_id,action,resource_type,details)
    values(auth.uid(),'account.invited','profile',jsonb_build_object('role',p_role));
  return secret;
end $$;
revoke all on function public.issue_account(text,text,text) from public,anon;
grant execute on function public.issue_account(text,text,text) to authenticated;

create function public.check_setup(p_proof text,p_email text) returns boolean
language sql security definer set search_path='' as $$
select exists(select from academy_private.invites
  where requested='ceo' and proof=sha256(convert_to(p_proof,'UTF8'))
  and email=lower(trim(p_email)) and claimed is null and expires>now()
  and not exists(select from public.profiles where role='ceo'))
$$;
grant execute on function public.check_setup(text,text) to anon,authenticated;

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path='' as $$
declare
  ticket academy_private.invites;
  addr text:=lower(trim(new.email));
begin
  select * into ticket from academy_private.invites
    where proof=sha256(convert_to(new.raw_user_meta_data->>'academy_invite','UTF8'))
      and claimed is null and expires>now() for update;
  if not found or addr is null or coalesce(new.encrypted_password,'')=''
    or (ticket.requested='ceo' and (addr=ticket.email or exists(select from public.profiles where role='ceo')))
    or (ticket.requested<>'ceo' and (addr<>ticket.email or not exists(
      select from public.profiles where id=ticket.issuer and is_active and
      (role='ceo' or (role='admin' and ticket.requested='student')))))
  then raise exception 'A valid academy invitation is required' using errcode='42501'; end if;
  update academy_private.invites set claimed=new.id where proof=ticket.proof;
  insert into public.profiles(id,full_name,email,role,is_active)
    values(new.id,case when ticket.requested='ceo' then coalesce(nullif(trim(new.raw_user_meta_data->>'full_name'),''),'Main admin')
      else ticket.full_name end,addr,ticket.requested,new.email_confirmed_at is not null);
  return new;
end $$;
create function academy_private.confirm_account() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if old.email_confirmed_at is null and new.email_confirmed_at is not null and
     exists(select from academy_private.invites where claimed=new.id)
  then
    update public.profiles set is_active=true where id=new.id and lower(email)=lower(new.email);
    delete from academy_private.invites where claimed=new.id;
  end if;
  return new;
end $$;
create trigger academy_confirm after update of email_confirmed_at on auth.users
for each row execute function academy_private.confirm_account();
revoke execute on function public.claim_invited_staff(uuid,text),public.admin_set_role(uuid,text)
  from authenticated,anon,public;
create or replace function public.current_role() returns text
language sql stable security definer set search_path='' as $$
  select p.role from public.profiles p where p.id=auth.uid() and p.is_active and p.role in ('student','ceo','admin')
$$;

