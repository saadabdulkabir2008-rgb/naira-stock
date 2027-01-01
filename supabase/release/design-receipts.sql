create function public.design_saved(ref uuid) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select from storage.objects where bucket_id='academy-studio' and name='designs/'||ref||'.png')
$$;
revoke all on function public.design_saved(uuid) from public;
grant execute on function public.design_saved(uuid) to authenticated;
create or replace function public.brand_check(ref uuid) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('title',d.title,'holder',d.holder,'programme',d.programme,'cohort',d.cohort,'date',d.created_at) from public.brand_designs d join public.brand_campaigns c on c.id=d.campaign where d.id=ref and public.design_saved(ref) and c.published and (c.eligibility<>'graduate' or exists(select from public.certificates z where z.student_id=d.student and z.cohort_id=c.cohort_id and z.status='issued')) and (c.eligibility<>'approved' or exists(select from public.brand_members where campaign=c.id and student=d.student and approved_name=d.holder))
$$;
create function public.completed_designs() returns setof public.brand_designs language sql stable security invoker set search_path='' as $$
select d.* from public.brand_designs d where public.design_saved(d.id) order by d.created_at desc
$$;
revoke all on function public.completed_designs() from public;
grant execute on function public.completed_designs() to authenticated;
