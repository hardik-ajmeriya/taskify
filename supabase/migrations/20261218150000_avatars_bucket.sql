-- Taskify — 0008 avatar storage
--
-- A public-read bucket, because an avatar is shown next to the user's own
-- content and a signed URL would expire in the middle of a session for no
-- benefit. Writes are scoped to the user's own folder.
--
-- The path is `<user_id>/avatar.webp`, fixed. Two reasons:
--   * RLS can check ownership from the first path segment, with no lookup.
--   * Re-uploading OVERWRITES. A timestamped name would leave every old
--     avatar in the bucket forever, with nothing to clean them up.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'avatars',
  'avatars',
  true,
  2 * 1024 * 1024,                        -- the client resizes to ~30 KB; this is the backstop
  array['image/webp', 'image/jpeg', 'image/png']
)
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- Policies are per-operation. Dropping first makes the migration re-runnable.
drop policy if exists "avatars are publicly readable" on storage.objects;
drop policy if exists "users upload their own avatar" on storage.objects;
drop policy if exists "users replace their own avatar" on storage.objects;
drop policy if exists "users remove their own avatar" on storage.objects;

create policy "avatars are publicly readable"
  on storage.objects for select
  to public
  using (bucket_id = 'avatars');

-- `(storage.foldername(name))[1]` is the first path segment. Comparing it to
-- auth.uid() is what stops one user writing into another's folder — the same
-- "the session decides whose it is" rule as every table in this schema.
create policy "users upload their own avatar"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

create policy "users replace their own avatar"
  on storage.objects for update
  to authenticated
  using (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  )
  with check (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

create policy "users remove their own avatar"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  );
