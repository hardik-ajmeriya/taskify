-- The Lunch block.
--
-- The design frames show a dashed block mid-afternoon with no source label.
-- Nothing in the model could produce it: there is no break entity and no
-- `tentative` flag on an event. Decided against making it a calendar event,
-- because that cannot draw anything until the Google integration ships, and
-- against dropping it, because without a break `suggest` will cheerfully
-- offer the user their lunch hour every single day.
--
-- Length 0 means NO BREAK. That keeps it opt-in: nobody gets an hour carved
-- out of their day by a default they never chose.

alter table profiles
  add column break_start_min  int not null default 780
    check (break_start_min between 0 and 1440),
  add column break_length_min int not null default 0
    check (break_length_min between 0 and 480);

alter table profiles
  add constraint profiles_break_within_day
    check (break_start_min + break_length_min <= 1440);

comment on column profiles.break_start_min is
  'Minutes from local midnight. Default 780 = 13:00, used only once a length is set.';
comment on column profiles.break_length_min is
  'Minutes. 0 means no break — freeGaps then sees nothing and the strip draws nothing.';
