do $migration$
declare def text;
begin
select pg_get_functiondef('public.verify_payment(uuid,text,text,numeric)'::regprocedure) into def;
if position('if not public.is_finance() then' in def)=0 then raise exception 'Unexpected verification guard'; end if;
execute replace(replace(def,'if not public.is_finance() then','if not (coalesce(public.is_finance(),false) or (coalesce(public.current_role(),'''')=''admin'' and coalesce(p_action,'''') in (''verify'',''reject''))) then'),'Only the CEO or a Finance Officer can verify payments','You do not have permission to make this payment decision');
end $migration$;
alter policy payments_select on public.payments using(student_id=auth.uid() or public.is_finance() or public.current_role()='admin');