-- Messages sent through the public "Contact us" page.
-- They are written only by the contact server function (with the service key), never
-- directly by a browser, so the page cannot be used to insert arbitrary rows. They are
-- read by support staff and management.
create table public.contact_messages (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 2 and 120),
  email text not null check (email ~ '^[^\s@]+@[^\s@]+\.[^\s@]{2,}$'),
  phone text not null default '',
  subject text not null check (char_length(subject) between 3 and 160),
  message text not null check (char_length(message) between 10 and 4000),
  page text not null default '',
  status text not null default 'new' check (status in ('new', 'read', 'answered', 'closed')),
  created_at timestamptz not null default now()
);

create index contact_messages_status_idx on public.contact_messages (status, created_at desc);

alter table public.contact_messages enable row level security;

create policy contact_messages_read on public.contact_messages for select
  to authenticated
  using (public.is_support() or public.is_ops());
create policy contact_messages_update on public.contact_messages for update
  to authenticated
  using (public.is_support() or public.is_ops())
  with check (public.is_support() or public.is_ops());

grant select on public.contact_messages to authenticated, service_role;
grant update (status) on public.contact_messages to authenticated;
grant all on public.contact_messages to service_role;
revoke all on public.contact_messages from public, anon;
