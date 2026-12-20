-- ============================================================
-- Novel Library private cloud storage bucket & owner-scoped RLS
-- Enables reliable cross-browser / cross-device EPUB & TXT sync
-- with full SELECT + INSERT + UPDATE + DELETE (upsert) support.
-- ============================================================

insert into storage.buckets (id, name, public, file_size_limit)
values ('novel-library', 'novel-library', false, 52428800)
on conflict (id) do update
  set public = false,
      file_size_limit = greatest(coalesce(storage.buckets.file_size_limit, 0), 52428800);

drop policy if exists "Novel library read own folder" on storage.objects;
create policy "Novel library read own folder"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'novel-library'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists "Novel library upload own folder" on storage.objects;
create policy "Novel library upload own folder"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'novel-library'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists "Novel library update own folder" on storage.objects;
create policy "Novel library update own folder"
  on storage.objects for update to authenticated
  using (
    bucket_id = 'novel-library'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  )
  with check (
    bucket_id = 'novel-library'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists "Novel library delete own folder" on storage.objects;
create policy "Novel library delete own folder"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'novel-library'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );
