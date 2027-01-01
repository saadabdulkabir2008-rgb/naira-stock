-- Supersede the URL-based handover. Only outstanding setup secrets are rotated.
create or replace function public.pending_login(p_email text,p_password text) returns text
language sql security definer set search_path='' as $$
  select case when requested='ceo' then 'owner' else 'member' end
  from academy_private.invites
  where email=lower(trim(p_email)) and proof=sha256(convert_to(p_password,'UTF8'))
    and claimed is null and expires>now()
    and (requested<>'ceo' or not exists(select from public.profiles where role='ceo'))
$$;
grant execute on function public.pending_login(text,text) to anon,authenticated;
revoke execute on function public.check_setup(text,text) from public,anon,authenticated;

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path='' as $$
declare
  ticket academy_private.invites;
  addr text:=lower(trim(new.email));
begin
  -- Only the server-side Auth admin API can set app metadata.
  select * into ticket from academy_private.invites
    where proof=decode(new.raw_app_meta_data->>'academy_digest','hex')
      and claimed is null and expires>now() for update;
  if not found or addr is null or coalesce(new.encrypted_password,'')=''
    or (ticket.requested='ceo' and (addr=ticket.email or exists(select from public.profiles where role='ceo')))
    or (ticket.requested<>'ceo' and (addr<>ticket.email or not exists(
      select from public.profiles where id=ticket.issuer and is_active and
      (role='ceo' or (role='admin' and ticket.requested='student')))))
  then raise exception 'Account activation denied' using errcode='42501'; end if;
  update academy_private.invites set claimed=new.id where proof=ticket.proof;
  insert into public.profiles(id,full_name,email,role,is_active)
    values(new.id,case when ticket.requested='ceo' then coalesce(nullif(trim(new.raw_user_meta_data->>'full_name'),''),'Main admin')
      else ticket.full_name end,addr,ticket.requested,true);
  return new;
end $$;
