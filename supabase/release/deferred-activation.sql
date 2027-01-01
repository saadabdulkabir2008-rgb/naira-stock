-- Apply after shared-login.sql. The Auth Admin API writes app_metadata after INSERT.
-- A deferred trigger still receives the original NEW tuple, so read the final row.
begin;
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
drop trigger if exists on_auth_user_created on auth.users;
create constraint trigger on_auth_user_created after insert on auth.users
  deferrable initially deferred for each row execute function public.handle_new_user();
commit;
