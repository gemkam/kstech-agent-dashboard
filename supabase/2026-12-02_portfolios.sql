-- Portfolio uploads (resume / company portfolio) for the Find customers page.
-- Run once in Supabase: SQL Editor > New query > paste > Run.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('portfolios', 'portfolios', true, 10485760, array[
  'application/pdf', 'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

-- Signed-in users can upload; anyone with the link can download (companies open it from the email)
drop policy if exists "portfolios upload" on storage.objects;
create policy "portfolios upload" on storage.objects for insert to authenticated with check (bucket_id = 'portfolios');
drop policy if exists "portfolios read" on storage.objects;
create policy "portfolios read" on storage.objects for select using (bucket_id = 'portfolios');
drop policy if exists "portfolios delete own" on storage.objects;
create policy "portfolios delete own" on storage.objects for delete to authenticated using (bucket_id = 'portfolios' and owner = auth.uid());
