create function public.academy_learning_access() returns boolean language sql stable security invoker set search_path='' as $$
select public.is_ops() or (public.is_active_account() and exists(select from public.enrolments e where e.student_id=auth.uid() and e.status in ('active','completed')))
$$;
revoke execute on function public.academy_learning_access() from public;
grant execute on function public.academy_learning_access() to authenticated;
create policy active_learner on public.market_datasets as restrictive for all to authenticated using (public.academy_learning_access()) with check(public.academy_learning_access());
create policy no_public_labs on public.market_datasets as restrictive for all to anon using(false) with check(false);
create policy active_learner on public.research_reports as restrictive for all to authenticated using (public.academy_learning_access()) with check(public.academy_learning_access());
create policy no_public_labs on public.research_reports as restrictive for all to anon using(false) with check(false);
create policy active_learner on public.chart_exercises as restrictive for all to authenticated using (public.academy_learning_access()) with check(public.academy_learning_access());
create policy no_public_labs on public.chart_exercises as restrictive for all to anon using(false) with check(false);
create policy active_learner on public.risk_plans as restrictive for all to authenticated using (public.academy_learning_access()) with check(public.academy_learning_access());
create policy no_public_labs on public.risk_plans as restrictive for all to anon using(false) with check(false);
create function public.guard_lab_feedback() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if current_user='authenticated' and (new.feedback is distinct from old.feedback or new.reviewed_by is distinct from old.reviewed_by or new.reviewed_at is distinct from old.reviewed_at or new.submitted_at is distinct from old.submitted_at) then raise exception 'Use the review workflow'; end if;
 return new;
end $$;
revoke execute on function public.guard_lab_feedback() from public,anon,authenticated;
create trigger lab_feedback before insert or update on public.research_reports for each row execute function public.guard_lab_feedback();
create trigger lab_feedback before insert or update on public.chart_exercises for each row execute function public.guard_lab_feedback();
create trigger lab_feedback before insert or update on public.risk_plans for each row execute function public.guard_lab_feedback();
do $$
declare def text;
begin
 def:=pg_get_functiondef('public.submit_learning_work(text,uuid)'::regprocedure);
 if position('if owner is null' in def)=0 then raise exception 'Unexpected submission function';end if;
 execute replace(def,'if owner is null', 'if auth.uid() is null or not exists(select from public.enrolments where student_id=auth.uid() and status in (''active'',''completed'')) or current_status not in (''draft'',''not_submitted'') then raise exception ''An active enrolment and a draft are required'';end if;
 if owner is null');
 def:=pg_get_functiondef('public.review_learning_work(text,uuid,text,boolean)'::regprocedure);
 execute replace(def,'''/app/portfolio''','''/app/workspaces''');
end $$;
insert into public.market_datasets (market,symbol,company_name,currency,title,description,data_type,source_name,as_of,prices,is_published)
select market,symbol,company,currency,'Simulated chart practice · '||market,'Fictional teaching series. No real ticker, quote or recommendation.','simulated','NairaStock Academy practice series','2025-06-30',
(select jsonb_agg(jsonb_build_object('date',dte::date,'open',round(p,2),'high',round(p+3,2),'low',round(p-3,2),'close',round(p+2*sin(i*.83)::numeric,2)) order by i)
 from (select i, date '2025-01-01'+i as dte, startprice+i*.09+round(6*sin(i*.19)::numeric+3*cos(i*.07)::numeric,2) p from generate_series(0,180)i where extract(isodow from date '2025-01-01'+i)<6) pts),true
from (values('NGX','LABNG','Practice company NG','NGN',105),('US','LABUS','Practice company US','USD',48)) examples(market,symbol,company,currency,startprice);
