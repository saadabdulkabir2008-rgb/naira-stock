create function public.set_career_rules(score integer,certificate boolean) returns void language plpgsql security definer set search_path='' as $$
begin
 if public.is_ceo() is not true or public.is_active_account() is not true then raise exception 'Main admin required';end if;
 if score is null or score not between 0 and 100 or certificate is null then raise exception 'Invalid requirements';end if;
 update public.academy_settings set internship_eligibility=internship_eligibility||jsonb_build_object('min_graduation_score',score,'require_certificate',certificate) where id;
 insert into public.audit_logs(actor_id,action,resource_type,details) values(auth.uid(),'career.rules','academy_settings',jsonb_build_object('minimum',score,'certificate',certificate));
end $$;
revoke all on function public.set_career_rules(integer,boolean) from public,anon;
grant execute on function public.set_career_rules(integer,boolean) to authenticated;
do $$declare def text;begin
 def:=pg_get_functiondef('public.review_internship(uuid,text,text,integer)'::regprocedure);
 if position('if not (public.is_ops() or internship.mentor_id' in def)=0 then raise exception 'Review policy changed';end if;
 execute replace(def,'if not (public.is_ops() or internship.mentor_id = auth.uid() or internship.supervisor_id = auth.uid()) then','if internship.status<>''active'' or (public.is_ops() or internship.mentor_id = auth.uid() or internship.supervisor_id = auth.uid()) is not true then');
end $$;
