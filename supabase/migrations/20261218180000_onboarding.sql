-- Taskify — 0009 remember that onboarding is done
--
-- Per-device would be wrong: signing in on a second phone would walk the user
-- through the carousel again, and the login screen promises their plan is on
-- every device. It belongs on the profile.
--
-- A timestamp rather than a boolean, because "when did this account start"
-- answers questions a flag cannot, and costs the same.

alter table profiles add column onboarded_at timestamptz;

comment on column profiles.onboarded_at is
  'Set when the user finishes the calendar and reminders steps, or skips them. Null means send them to onboarding.';

-- Anyone who signed up before onboarding existed has already seen the app.
-- Dropping them into a welcome carousel now would be nonsense.
update profiles set onboarded_at = now() where onboarded_at is null;
