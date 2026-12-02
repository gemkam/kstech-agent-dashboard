-- Candidates: people whose CVs KS Tech sends from their own Gmail. Run once in Supabase SQL Editor.
create table if not exists public.candidates (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  job_title text,
  cv_url text,
  cv_name text,
  cv_path text,
  analysis jsonb,
  mail_account_id uuid references public.mail_accounts(id) on delete set null,
  email text,
  followups boolean not null default false,
  created_at timestamptz not null default now()
);
alter table public.candidates enable row level security;
drop policy if exists "admins manage candidates" on public.candidates;
create policy "admins manage candidates" on public.candidates for all to authenticated
  using (exists (select 1 from public.profiles p where p.user_id = auth.uid() and p.role = 'admin'))
  with check (exists (select 1 from public.profiles p where p.user_id = auth.uid() and p.role = 'admin'));
grant select, insert, update, delete on table public.candidates to authenticated;

-- which candidate an email was written for (empty = Kamran's own resume or a company email)
alter table public.outreach add column if not exists candidate_id uuid references public.candidates(id) on delete set null;
create index if not exists outreach_candidate_idx on public.outreach (candidate_id, created_at);
