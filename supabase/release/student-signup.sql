-- Apply after shared-login.sql. The Auth Admin API writes app_metadata after INSERT.
-- A deferred trigger still receives the original NEW tuple, so read the final row.

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path='' as $$
declare
  account auth.users%rowtype;
  ticket academy_private.invites%rowtype;
  addr text;
  digest_hex text;
begin
  select * into strict account from auth.users where id=new.id;
  addr:=lower(trim(account.email));
  if account.raw_app_meta_data->>'academy_registration'='public_student' then
    if exists(select from academy_private.invites where email=addr and claimed is null and expires>now())
      or coalesce(account.encrypted_password,'')='' then
      raise exception 'Reserved account' using errcode='42501';
    end if;
    insert into public.profiles(id,full_name,email,role,is_active)
      values(account.id,trim(account.raw_user_meta_data->>'full_name'),addr,'student',true);
    return new;
  end if;
  digest_hex:=account.raw_app_meta_data->>'academy_digest';
  if digest_hex is null or digest_hex !~ '^[a-f0-9]{64}$'
    or coalesce(addr,'')='' or coalesce(account.encrypted_password,'')='' then
    raise exception 'Account activation denied' using errcode='42501';
  end if;
  select * into ticket from academy_private.invites
    where proof=decode(digest_hex,'hex') and claimed is null and expires>now()
    for update;
  if not found
    or (ticket.requested='ceo' and (addr=ticket.email or exists(select from public.profiles where role='ceo')))
    or (ticket.requested<>'ceo' and (addr<>ticket.email or not exists(
      select from public.profiles where id=ticket.issuer and is_active and
      (role='ceo' or (role='admin' and ticket.requested='student')))))
  then raise exception 'Account activation denied' using errcode='42501'; end if;
  update academy_private.invites set claimed=account.id where proof=ticket.proof;
  insert into public.profiles(id,full_name,email,role,is_active)
    values(account.id,case when ticket.requested='ceo'
      then coalesce(nullif(trim(account.raw_user_meta_data->>'full_name'),''),'Main admin')
      else ticket.full_name end,addr,ticket.requested,true);
  return new;
end $$;

create table if not exists academy_private.signup_limits(bucket text primary key, attempts int, until_at timestamptz);
create or replace function public.student_signup_allowed(bucket_key text) returns boolean
language plpgsql security definer set search_path='' as $$
declare n int;
begin
 delete from academy_private.signup_limits where until_at<now();
 insert into academy_private.signup_limits values(md5(bucket_key),1,now()+interval '15 minutes')
 on conflict(bucket) do update set attempts=academy_private.signup_limits.attempts+1 returning attempts into n;
 return n<=10;
end $$;
revoke all on function public.student_signup_allowed(text) from public, anon, authenticated;
grant execute on function public.student_signup_allowed(text) to service_role;
