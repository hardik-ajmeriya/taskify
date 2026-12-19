-- Taskify — 0004 narrow the theme enum to the two themes that were designed
--
-- The canvas has 22 frames for Daylight and 22 for Graphite, and exactly one
-- for Paper Planner. Paper was never built out, so it is not shipping.
--
-- Postgres cannot drop a value from an enum, so the type is recreated. Any
-- existing 'paper' row falls back to 'daylight', the light theme.

alter table profiles alter column theme drop default;

alter type theme_name rename to theme_name_old;

create type theme_name as enum ('daylight', 'graphite');

alter table profiles
  alter column theme type theme_name
  using (case when theme::text = 'paper' then 'daylight' else theme::text end)::theme_name;

-- The canvas opens on graphite (canvas.json launch.page), so dark is default.
alter table profiles alter column theme set default 'graphite';

drop type theme_name_old;
