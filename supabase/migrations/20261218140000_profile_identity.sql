-- Taskify — 0007 give the profile a person
--
-- The profiles row had timezone, theme and working hours but no name and no
-- picture, which left two things broken:
--
--   * Option 1's Today header is "Good afternoon, Hardik". With no name there
--     is nothing to greet, so the screen was built without the greeting.
--   * The Inbox avatar in the canvas is "H" — the initial of a NAME. Falling
--     back to the email's first letter gives the wrong letter for anyone whose
--     address does not start with their name.

alter table profiles
  add column display_name text check (display_name is null or length(trim(display_name)) between 1 and 80),
  add column avatar_url   text;

comment on column profiles.display_name is
  'What the app calls the user. From the OAuth profile, or derived from the email local part, and editable in Settings.';

-- Recreate the signup trigger so a new account arrives with both.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_name text;
begin
  -- Google sends full_name; some providers send name. Magic-link signups have
  -- neither, so the email's local part is tidied into something greetable:
  -- "hardik.ajmeriya@…" becomes "Hardik Ajmeriya".
  v_name := coalesce(
    nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''),
    nullif(trim(new.raw_user_meta_data ->> 'name'), ''),
    nullif(initcap(replace(replace(split_part(coalesce(new.email, ''), '@', 1), '.', ' '), '_', ' ')), '')
  );

  insert into public.profiles (id, tz, locale, display_name, avatar_url)
  values (
    new.id,
    coalesce(nullif(new.raw_user_meta_data ->> 'tz', ''), 'Asia/Kolkata'),
    coalesce(nullif(new.raw_user_meta_data ->> 'locale', ''), 'en-IN'),
    left(v_name, 80),
    nullif(new.raw_user_meta_data ->> 'avatar_url', '')
  )
  on conflict (id) do nothing;

  return new;
end;
$$;

-- Backfill anyone who signed up before this migration, by the same rule.
update profiles p
set
  display_name = coalesce(
    p.display_name,
    nullif(trim(u.raw_user_meta_data ->> 'full_name'), ''),
    nullif(trim(u.raw_user_meta_data ->> 'name'), ''),
    nullif(initcap(replace(replace(split_part(coalesce(u.email, ''), '@', 1), '.', ' '), '_', ' ')), '')
  ),
  avatar_url = coalesce(p.avatar_url, nullif(u.raw_user_meta_data ->> 'avatar_url', ''))
from auth.users u
where u.id = p.id
  and (p.display_name is null or p.avatar_url is null);
