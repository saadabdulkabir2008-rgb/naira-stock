-- 0001_identity.sql
-- Profiles and roles, account administration, audit trail and notifications.
-- Every privileged operation here is a SECURITY DEFINER function that re-checks the
-- caller's role from their verified JWT. Roles are never accepted from the client.

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null,
  email text not null,
  phone text,
  headline text,
  bio text,
  avatar_url text,
  role text not null default 'student'
    check (role in ('student', 'instructor', 'support', 'finance', 'admin', 'ceo')),
  is_active boolean not null default true,
  timezone text not null default 'Africa/Lagos',
  must_change_password boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index profiles_role_idx on public.profiles (role);
create index profiles_email_idx on public.profiles (email);

-- ---------------------------------------------------------------------------
-- Role helpers. SECURITY DEFINER so policies on `profiles` never recurse.
-- All of them require an active account.
-- ---------------------------------------------------------------------------
create or replace function public.current_role() returns text
language sql stable security definer set search_path = '' as $$
  select p.role from public.profiles p where p.id = auth.uid() and p.is_active
$$;

create or replace function public.is_active_account() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_active)
$$;

create or replace function public.is_ceo() returns boolean
language sql stable security definer set search_path = '' as $$
  select public.current_role() = 'ceo'
$$;

-- CEO and Administrator: day-to-day operational management.
create or replace function public.is_ops() returns boolean
language sql stable security definer set search_path = '' as $$
  select public.current_role() in ('ceo', 'admin')
$$;

-- CEO and Finance Officer: payment verification and financial reporting.
create or replace function public.is_finance() returns boolean
language sql stable security definer set search_path = '' as $$
  select public.current_role() in ('ceo', 'finance')
$$;

-- CEO, Administrator and Instructor: teaching and academic review.
create or replace function public.is_instructor() returns boolean
language sql stable security definer set search_path = '' as $$
  select public.current_role() in ('ceo', 'admin', 'instructor')
$$;

-- CEO, Administrator and Support Staff: personalised support handling.
create or replace function public.is_support() returns boolean
language sql stable security definer set search_path = '' as $$
  select public.current_role() in ('ceo', 'admin', 'support')
$$;

create or replace function public.is_staff() returns boolean
language sql stable security definer set search_path = '' as $$
  select public.is_active_account() and public.current_role() <> 'student'
$$;

-- ---------------------------------------------------------------------------
-- Audit trail (append-only) and notifications
-- ---------------------------------------------------------------------------
create table public.audit_logs (
  id bigint generated always as identity primary key,
  actor_id uuid references public.profiles (id) on delete set null,
  action text not null,
  resource_type text not null,
  resource_id text,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index audit_logs_created_idx on public.audit_logs (created_at desc);
create index audit_logs_resource_idx on public.audit_logs (resource_type, resource_id);

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  title text not null,
  body text not null default '',
  kind text not null default 'general',
  link text,
  is_read boolean not null default false,
  created_at timestamptz not null default now()
);

create index notifications_user_idx on public.notifications (user_id, created_at desc);

-- Internal helper for trusted functions and triggers. Not callable through the API.
create or replace function public.notify_users(
  p_user_ids uuid[],
  p_title text,
  p_body text,
  p_kind text default 'general',
  p_link text default null
) returns void
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.notifications (user_id, title, body, kind, link)
  select distinct u, p_title, p_body, p_kind, p_link
  from unnest(coalesce(p_user_ids, '{}')) as u
  where u is not null and exists (select 1 from public.profiles p where p.id = u);
end;
$$;

create or replace function public.audit_row_changed() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    insert into public.audit_logs (actor_id, action, resource_type, resource_id, details)
    values (auth.uid(), tg_table_name || '.insert', tg_table_name, new.id::text, to_jsonb(new));
  elsif tg_op = 'UPDATE' then
    insert into public.audit_logs (actor_id, action, resource_type, resource_id, details)
    values (
      auth.uid(),
      tg_table_name || '.update',
      tg_table_name,
      new.id::text,
      jsonb_build_object(
        'changed', (select coalesce(jsonb_agg(kv.key order by kv.key), '[]'::jsonb)
                    from jsonb_each(to_jsonb(new)) as kv (key, value)
                    where kv.value is distinct from to_jsonb(old) -> kv.key),
        'before', to_jsonb(old),
        'after', to_jsonb(new)
      )
    );
  else
    insert into public.audit_logs (actor_id, action, resource_type, resource_id, details)
    values (auth.uid(), tg_table_name || '.delete', tg_table_name, old.id::text, to_jsonb(old));
  end if;
  return coalesce(new, old);
end;
$$;

create or replace function public.touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and new.updated_at is not distinct from old.updated_at then
    new.updated_at := now();
  end if;
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- New sign-ups. Public registration always creates a STUDENT. The role is never
-- read from user metadata, so CEO self-registration is impossible.
-- ---------------------------------------------------------------------------
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, full_name, email, phone)
  values (
    new.id,
    coalesce(nullif(new.raw_user_meta_data ->> 'full_name', ''), split_part(coalesce(new.email, ''), '@', 1), 'Student'),
    coalesce(new.email, ''),
    nullif(new.raw_user_meta_data ->> 'phone', '')
  )
  on conflict (id) do update set email = excluded.email;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

create or replace function public.handle_user_email_update() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.email is distinct from old.email then
    update public.profiles set email = coalesce(new.email, '') where id = new.id;
  end if;
  return new;
end;
$$;

create trigger on_auth_user_email_updated
  after update of email on auth.users
  for each row execute function public.handle_user_email_update();

-- The academy must always keep at least one active CEO, whichever code path
-- attempts the change.
create or replace function public.protect_ceo_continuity() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    if old.role = 'ceo' and old.is_active
       and not exists (select 1 from public.profiles p where p.role = 'ceo' and p.is_active and p.id <> old.id) then
      raise exception 'The last active CEO account cannot be removed' using errcode = 'P0004';
    end if;
    return old;
  end if;
  if new.id <> old.id then
    raise exception 'Profile identifiers cannot be changed' using errcode = 'P0004';
  end if;
  if old.role = 'ceo' and old.is_active and (new.role <> 'ceo' or not new.is_active)
     and not exists (select 1 from public.profiles p where p.role = 'ceo' and p.is_active and p.id <> old.id) then
    raise exception 'At least one active CEO account must remain' using errcode = 'P0004';
  end if;
  return new;
end;
$$;

create trigger profiles_protect_ceo
  before update or delete on public.profiles
  for each row execute function public.protect_ceo_continuity();

create trigger profiles_touch_updated
  before update on public.profiles
  for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------------------
-- Trusted account administration
-- ---------------------------------------------------------------------------
create or replace function public.admin_set_role(p_user_id uuid, p_role text)
returns public.profiles
language plpgsql security definer set search_path = '' as $$
declare
  target public.profiles;
  previous_role text;
begin
  if not public.is_ceo() then
    raise exception 'Only the CEO can change user roles' using errcode = '42501';
  end if;
  if p_role is null or p_role not in ('student', 'instructor', 'support', 'finance', 'admin', 'ceo') then
    raise exception 'Unknown role' using errcode = '22023';
  end if;
  select * into target from public.profiles where id = p_user_id;
  if not found then
    raise exception 'User not found' using errcode = 'P0002';
  end if;
  if target.id = auth.uid() then
    raise exception 'You cannot change your own role. Ask another CEO account to do this.' using errcode = 'P0004';
  end if;
  previous_role := target.role;
  update public.profiles set role = p_role, updated_at = now() where id = p_user_id returning * into target;
  insert into public.audit_logs (actor_id, action, resource_type, resource_id, details)
  values (auth.uid(), 'profile.role_changed', 'profile', p_user_id::text,
          jsonb_build_object('from', previous_role, 'to', p_role));
  return target;
end;
$$;

create or replace function public.admin_set_active(p_user_id uuid, p_active boolean)
returns public.profiles
language plpgsql security definer set search_path = '' as $$
declare
  target public.profiles;
begin
  if not public.is_ops() then
    raise exception 'Only the CEO or an Administrator can activate or deactivate accounts' using errcode = '42501';
  end if;
  select * into target from public.profiles where id = p_user_id;
  if not found then
    raise exception 'User not found' using errcode = 'P0002';
  end if;
  if target.id = auth.uid() then
    raise exception 'You cannot deactivate your own account' using errcode = 'P0004';
  end if;
  if target.role = 'ceo' and not public.is_ceo() then
    raise exception 'Only the CEO can change another CEO account' using errcode = '42501';
  end if;
  update public.profiles set is_active = p_active, updated_at = now() where id = p_user_id returning * into target;
  insert into public.audit_logs (actor_id, action, resource_type, resource_id, details)
  values (auth.uid(), 'profile.active_changed', 'profile', p_user_id::text, jsonb_build_object('is_active', p_active));
  return target;
end;
$$;

-- Completes a staff invitation. Called by the invite edge function with the
-- inviting staff member's own token, so the role check is about the real caller.
create or replace function public.claim_invited_staff(p_user_id uuid, p_role text)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not (public.is_ceo() or public.is_ops()) then
    raise exception 'Only the CEO or an Administrator can invite staff' using errcode = '42501';
  end if;
  if p_role not in ('instructor', 'support', 'finance', 'admin') then
    raise exception 'Invalid staff role' using errcode = '22023';
  end if;
  if p_role in ('finance', 'admin') and not public.is_ceo() then
    raise exception 'Only the CEO can invite finance officers or administrators' using errcode = '42501';
  end if;
  if not exists (select 1 from public.profiles where id = p_user_id) then
    raise exception 'User not found' using errcode = 'P0002';
  end if;
  update public.profiles
     set role = p_role, must_change_password = true, is_active = true, updated_at = now()
   where id = p_user_id;
  insert into public.audit_logs (actor_id, action, resource_type, resource_id, details)
  values (auth.uid(), 'profile.staff_invited', 'profile', p_user_id::text, jsonb_build_object('role', p_role));
end;
$$;

-- Used only by `npm run create:ceo`, which holds the service role key.
create or replace function public.bootstrap_first_ceo(p_user_id uuid, p_allow_additional boolean default false)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'This operation is reserved for the local setup command' using errcode = '42501';
  end if;
  if not exists (select 1 from public.profiles where id = p_user_id) then
    raise exception 'User not found' using errcode = 'P0002';
  end if;
  if not p_allow_additional
     and exists (select 1 from public.profiles p where p.role = 'ceo' and p.id <> p_user_id) then
    raise exception 'A CEO account already exists' using errcode = 'P0004';
  end if;
  update public.profiles
     set role = 'ceo', is_active = true, must_change_password = false, updated_at = now()
   where id = p_user_id;
  insert into public.audit_logs (actor_id, action, resource_type, resource_id, details)
  values (p_user_id, 'profile.ceo_bootstrapped', 'profile', p_user_id::text, '{}'::jsonb);
end;
$$;

-- ---------------------------------------------------------------------------
-- Access
-- ---------------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.audit_logs enable row level security;
alter table public.notifications enable row level security;

-- Widened in 0008 once every referencing table exists.
create policy profiles_select on public.profiles for select
  using (public.is_active_account() and (id = auth.uid() or public.is_ops()));

create policy profiles_update_self on public.profiles for update
  using (id = auth.uid() and public.is_active_account())
  with check (id = auth.uid() and public.is_active_account());

create policy audit_logs_select on public.audit_logs for select using (public.is_ceo());

create policy notifications_select on public.notifications for select
  using (user_id = auth.uid() and public.is_active_account());

create policy notifications_update_own on public.notifications for update
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

revoke all on public.profiles from anon, authenticated;
grant select on public.profiles to authenticated;
grant update (full_name, phone, headline, bio, avatar_url, timezone, must_change_password)
  on public.profiles to authenticated;
grant all on public.profiles to service_role;

revoke all on public.audit_logs from anon, authenticated;
grant select on public.audit_logs to authenticated;
grant all on public.audit_logs to service_role;

revoke all on public.notifications from anon, authenticated;
grant select, update (is_read) on public.notifications to authenticated;
grant all on public.notifications to service_role;

revoke all on function public.current_role() from public, anon;
revoke all on function public.is_active_account() from public, anon;
revoke all on function public.is_ceo() from public, anon;
revoke all on function public.is_ops() from public, anon;
revoke all on function public.is_finance() from public, anon;
revoke all on function public.is_instructor() from public, anon;
revoke all on function public.is_support() from public, anon;
revoke all on function public.is_staff() from public, anon;
revoke all on function public.admin_set_role(uuid, text) from public, anon;
revoke all on function public.admin_set_active(uuid, boolean) from public, anon;
revoke all on function public.claim_invited_staff(uuid, text) from public, anon;
revoke all on function public.bootstrap_first_ceo(uuid, boolean) from public, anon, authenticated;

-- The helpers only read the caller's own role, so anonymous callers may use them
-- too: public policies such as "published OR staff" need them.
grant execute on function public.current_role()
  to anon, authenticated, service_role;
grant execute on function public.is_active_account()
  to anon, authenticated, service_role;
grant execute on function public.is_ceo()
  to anon, authenticated, service_role;
grant execute on function public.is_ops()
  to anon, authenticated, service_role;
grant execute on function public.is_finance()
  to anon, authenticated, service_role;
grant execute on function public.is_instructor()
  to anon, authenticated, service_role;
grant execute on function public.is_support()
  to anon, authenticated, service_role;
grant execute on function public.is_staff()
  to anon, authenticated, service_role;
grant execute on function public.notify_users(uuid[], text, text, text, text)
  to service_role;
grant execute on function public.admin_set_role(uuid, text)
  to authenticated, service_role;
grant execute on function public.admin_set_active(uuid, boolean)
  to authenticated, service_role;
grant execute on function public.claim_invited_staff(uuid, text)
  to authenticated, service_role;
grant execute on function public.bootstrap_first_ceo(uuid, boolean)
  to service_role;
