-- A random browser token is hashed before storage. Rows exist only for meaningful activity
-- and expire after ninety days; no account, IP, raw token, task, scene, or event is stored.
create table telemetry_active_browsers (
  day date not null,
  browser_hash bytea not null check (octet_length(browser_hash) = 32),
  primary key (day, browser_hash)
);
create index telemetry_active_browsers_by_day on telemetry_active_browsers (day);
