-- Real file attachments on resume / portfolio emails. Run once in Supabase SQL Editor.
alter table public.outreach add column if not exists attachment_url text;
alter table public.outreach add column if not exists attachment_name text;
alter table public.outreach add column if not exists sender_name text;
alter table public.outreach add column if not exists file_kind text;
