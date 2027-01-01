create or replace function public.set_certificate_design(p_certificate_id uuid, p_design text)
returns public.certificates
language plpgsql security definer set search_path = '' as $$
declare result public.certificates;
begin
  if not public.is_ops() then raise exception 'Only the CEO or an Administrator can choose certificate designs' using errcode='42501'; end if;
  if p_design not in ('heritage','executive','modern') then raise exception 'Unknown certificate design' using errcode='22023'; end if;
  update public.certificates set certificate_design=p_design where id=p_certificate_id returning * into result;
  if not found then raise exception 'Certificate not found' using errcode='P0002'; end if;
  return result;
end; $$;
revoke all on function public.set_certificate_design(uuid,text) from public, anon;
grant execute on function public.set_certificate_design(uuid,text) to authenticated;
