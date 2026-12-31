-- "Create profile" on the login page. Run once: Supabase > SQL Editor > New query > paste all > Run.
-- Safe to run twice. Your KS Tech LLC data, logins and email accounts are not changed.
-- Each new person gets a login, one company of their own, and sees only their own leads, emails and mailbox.

-- 1. New columns
alter table public.clients add column if not exists owner_id uuid references auth.users(id) on delete set null;
alter table public.clients add column if not exists owner_name text;
alter table public.clients add column if not exists owner_phone text;
alter table public.clients add column if not exists owner_location text;
create unique index if not exists clients_owner_idx on public.clients (owner_id) where owner_id is not null;
-- client_id empty = KS Tech's own mailbox
alter table public.mail_accounts add column if not exists client_id uuid references public.clients(id) on delete cascade;
alter table public.mail_accounts add column if not exists consent_at timestamptz;

-- 2. Is this company the signed-in person's own profile? (unlinking the user on /admin switches it off)
create or replace function public.owns_client(p_client uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.clients c join public.profiles p on p.client_id = c.id
    where c.id = p_client and c.owner_id = auth.uid() and p.user_id = auth.uid())
$$;

-- 3. Owners can work in their own company only
do $$
declare t text;
begin
  foreach t in array array['leads','outreach','followups','agent_runs','agent_events','seen_businesses'] loop
    execute format('drop policy if exists "owner manages own" on public.%I', t);
    execute format('create policy "owner manages own" on public.%I for all to authenticated using (public.owns_client(client_id)) with check (public.owns_client(client_id))', t);
    execute format('grant select, insert, update, delete on table public.%I to authenticated', t);
  end loop;
end $$;

-- mailboxes: each owner sees only their own; the admin sees only KS Tech's
drop policy if exists "admins manage mail accounts" on public.mail_accounts;
create policy "admins manage mail accounts" on public.mail_accounts for all to authenticated
  using (public.is_admin() and client_id is null) with check (public.is_admin() and client_id is null);
drop policy if exists "owner manages own mailbox" on public.mail_accounts;
create policy "owner manages own mailbox" on public.mail_accounts for all to authenticated
  using (client_id is not null and public.owns_client(client_id))
  with check (client_id is not null and public.owns_client(client_id) and consent_at is not null);

-- 4. Uploaded files: nobody can list or add to another person's folder (links inside emails keep working)
drop policy if exists "portfolios upload" on storage.objects;
create policy "portfolios upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'portfolios' and (public.is_admin() or (storage.foldername(name))[1] = public.my_client_id()::text));
drop policy if exists "portfolios read" on storage.objects;
create policy "portfolios read" on storage.objects for select to authenticated
  using (bucket_id = 'portfolios' and (public.is_admin() or (storage.foldername(name))[1] = public.my_client_id()::text));

-- 5. Create profile: login + own company in one step
create or replace function public.create_profile(
  p_email text, p_password text, p_name text, p_phone text, p_location text,
  p_company text default null, p_niche text default null)
returns text language plpgsql security definer set search_path = public, extensions as $$
declare
  em text := lower(trim(coalesce(p_email, '')));
  nm text := left(trim(coalesce(p_name, '')), 80);
  co text := left(trim(coalesce(p_company, '')), 120);
  loc text := left(trim(coalesce(p_location, '')), 80);
  uid uuid := gen_random_uuid();
  cid uuid;
begin
  if em !~ '^[^@\s]+@[^@\s]+\.[a-z]{2,}$' or length(em) > 120 or em like '%kstech.om' then return 'bad_email'; end if;
  if length(coalesce(p_password, '')) < 8 or octet_length(p_password) > 72 then return 'bad_password'; end if;
  if nm = '' then return 'no_name'; end if;
  if co = '' then co := nm; end if;
  if loc = '' then loc := 'Muscat, Oman'; end if;
  -- one at a time, so the caps below cannot be passed by many requests together
  perform pg_advisory_xact_lock(hashtext('create_profile'));
  if (select count(*) from public.clients where owner_id is not null and created_at > now() - interval '1 hour') >= 10
     or (select count(*) from public.clients where owner_id is not null and created_at > now() - interval '1 day') >= 30 then
    return 'busy';
  end if;
  if exists (select 1 from auth.users where lower(email) = em) then return 'exists'; end if;

  insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, recovery_token, email_change_token_new, email_change)
  values ('00000000-0000-0000-0000-000000000000', uid, 'authenticated', 'authenticated', em,
    crypt(p_password, gen_salt('bf', 10)), now(), '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', '');
  insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
  values (gen_random_uuid(), uid, uid::text, json_build_object('sub', uid::text, 'email', em)::jsonb, 'email', now(), now(), now());

  insert into public.clients (name, slug, is_demo, niche, base_area, owner_id, owner_name, owner_phone, owner_location)
  values (co, 'u-' || replace(uid::text, '-', ''), false, nullif(left(trim(coalesce(p_niche, '')), 60), ''), loc,
    uid, nm, nullif(left(trim(coalesce(p_phone, '')), 30), ''), loc)
  returning id into cid;

  insert into public.profiles (user_id, email, full_name, role, client_id) values (uid, em, nm, 'client', cid)
  on conflict (user_id) do update set role = 'client', client_id = cid, full_name = nm, email = em;
  return 'ok';
end $$;
revoke all on function public.create_profile(text, text, text, text, text, text, text) from public;
grant execute on function public.create_profile(text, text, text, text, text, text, text) to anon, authenticated;

-- 6. Settings > My profile
create or replace function public.save_my_profile(p_name text, p_phone text, p_location text, p_company text, p_niche text)
returns text language plpgsql security definer set search_path = public as $$
declare cid uuid := public.my_client_id(); nm text := left(trim(coalesce(p_name, '')), 80);
begin
  if cid is null or not public.owns_client(cid) then return 'forbidden'; end if;
  if nm = '' then return 'no_name'; end if;
  update public.clients set
    name = coalesce(nullif(left(trim(coalesce(p_company, '')), 120), ''), nm),
    niche = nullif(left(trim(coalesce(p_niche, '')), 60), ''),
    owner_name = nm,
    owner_phone = nullif(left(trim(coalesce(p_phone, '')), 30), ''),
    owner_location = coalesce(nullif(left(trim(coalesce(p_location, '')), 80), ''), owner_location)
  where id = cid;
  update public.profiles set full_name = nm where user_id = auth.uid();
  return 'ok';
end $$;
revoke all on function public.save_my_profile(text, text, text, text, text) from public, anon;
grant execute on function public.save_my_profile(text, text, text, text, text) to authenticated;

-- Settings > My profile > Delete my profile: removes everything this person has, and nothing else
create or replace function public.delete_my_profile() returns text
language plpgsql security definer set search_path = public as $$
declare cid uuid := public.my_client_id(); uid uuid := auth.uid();
begin
  if cid is null or not public.owns_client(cid) then return 'forbidden'; end if;
  delete from public.followups where client_id = cid;
  delete from public.outreach where client_id = cid;
  delete from public.agent_events where client_id = cid;
  delete from public.agent_runs where client_id = cid;
  delete from public.seen_businesses where client_id = cid;
  delete from public.mailbox_setup where client_id = cid;
  delete from public.mail_accounts where client_id = cid;
  delete from public.leads where client_id = cid;
  delete from public.clients where id = cid and owner_id = uid;
  delete from auth.users where id = uid;
  return 'ok';
end $$;
revoke all on function public.delete_my_profile() from public, anon;
grant execute on function public.delete_my_profile() to authenticated;

-- 7. Daily search count per new profile, so one person cannot finish the shared search credits
create table if not exists public.daily_usage (
  user_id uuid not null references auth.users(id) on delete cascade,
  day date not null default current_date,
  kind text not null,
  n int not null default 0,
  primary key (user_id, day, kind)
);
alter table public.daily_usage enable row level security;
revoke all on table public.daily_usage from anon, authenticated;
-- returns today's count, or 0 for KS Tech and demo logins (not limited)
create or replace function public.count_usage(p_kind text) returns int
language plpgsql security definer set search_path = public as $$
declare c int;
begin
  if not exists (select 1 from public.clients where owner_id = auth.uid()) then return 0; end if;
  insert into public.daily_usage as d (user_id, kind, n) values (auth.uid(), left(p_kind, 20), 1)
  on conflict (user_id, day, kind) do update set n = d.n + 1 returning n into c;
  return c;
end $$;
revoke all on function public.count_usage(text) from public, anon;
grant execute on function public.count_usage(text) to authenticated;

notify pgrst, 'reload schema';
select 'Create profile is ready' as result;
