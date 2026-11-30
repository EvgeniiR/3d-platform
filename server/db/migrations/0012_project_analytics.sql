-- Existing aggregates and visitor hashes belong to Stereometry. Preserve the
-- earlier revision, solution and link counts under their original sampling rules.
alter table telemetry_daily
  add column project text not null default 'stereometry' check (project in ('stereometry', 'motion')),
  drop constraint telemetry_daily_pkey,
  drop constraint telemetry_daily_event_check;

update telemetry_daily set event = 'legacy-' || event where event in ('scene-edited', 'solution-prepared', 'share-created');

alter table telemetry_daily
  add primary key (project, day, event),
  add constraint telemetry_daily_event_check check (
    event in ('application-opened', 'scene-edited', 'solution-prepared', 'share-created')
    or (project = 'stereometry' and event in (
      'guide-started', 'guide-completed', 'legacy-scene-edited', 'legacy-solution-prepared', 'legacy-share-created'
    ))
    or (project = 'motion' and event = 'playback-started')
  );

alter table telemetry_visitors
  add column project text not null default 'stereometry' check (project in ('stereometry', 'motion')),
  drop constraint telemetry_visitors_pkey,
  add primary key (project, day, browser_hash);

-- Action hashes are independent of visitor hashes and of other actions.
create table telemetry_action_browsers (
  project text not null,
  day date not null,
  event text not null,
  browser_hash bytea not null check (octet_length(browser_hash) = 32),
  primary key (project, day, event, browser_hash),
  foreign key (project, day, event) references telemetry_daily (project, day, event) on delete cascade
);

create index telemetry_action_browsers_by_day on telemetry_action_browsers (day);

-- A client can roll out after the database migration, especially for Motion.
create table telemetry_project_started (
  project text primary key check (project in ('stereometry', 'motion')),
  day date not null
);
