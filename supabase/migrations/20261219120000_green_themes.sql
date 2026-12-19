-- Taskify — 0010 add the two green themes
--
-- Migration 0004 removed 'paper' on the grounds that direction A had only one
-- frame and was not shipping. That frame turned out to carry a complete swatch
-- panel — background, surface, ink, muted, accent, accent tint, fonts and
-- corner radius — so the theme was fully specified after all. It comes back
-- here as 'meadow', with 'forest' as its dark counterpart.
--
-- ALTER TYPE ... ADD VALUE is allowed inside a transaction on PG 12+, as long
-- as the new value is not USED in the same transaction. Nothing below uses it,
-- so this is safe in a single migration.
--
-- IF NOT EXISTS so a re-run on a database that already has them is a no-op
-- rather than an error.

alter type theme_name add value if not exists 'meadow';
alter type theme_name add value if not exists 'forest';

comment on type theme_name is
  'daylight and graphite are the two fully-framed directions. meadow is design direction A (Paper Planner), read off its swatch panel. forest is meadow on a dark ground and is the only theme with no frame behind it.';
