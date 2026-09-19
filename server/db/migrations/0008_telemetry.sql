-- Anonymous, daily totals only. This table has no account, session, device, IP,
-- task, scene, timestamp, or extensible payload field by design.
create table telemetry_daily (
  day date not null,
  event text not null check (event in (
    'application-opened',
    'scene-edited',
    'solution-prepared',
    'share-created'
  )),
  count bigint not null default 0 check (count >= 0),
  primary key (day, event)
);
