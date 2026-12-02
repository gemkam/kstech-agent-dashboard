-- Sending accounts for "Send now". Run once in Supabase SQL Editor.
create table if not exists public.mail_accounts (
  id uuid primary key default gen_random_uuid(),
  email text not null unique,
  display_name text,
  provider text,
  smtp_host text not null,
  smtp_port int not null default 465,
  secret text not null, -- app password, encrypted by the dashboard
  created_at timestamptz not null default now()
);
alter table public.mail_accounts enable row level security;
drop policy if exists "admins manage mail accounts" on public.mail_accounts;
create policy "admins manage mail accounts" on public.mail_accounts for all to authenticated
  using (exists (select 1 from public.profiles p where p.user_id = auth.uid() and p.role = 'admin'))
  with check (exists (select 1 from public.profiles p where p.user_id = auth.uid() and p.role = 'admin'));

-- the logged-in dashboard user needs table access (the policy above still limits it to admins)
grant select, insert, update, delete on table public.mail_accounts to authenticated;
