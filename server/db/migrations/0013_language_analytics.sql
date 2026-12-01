alter table telemetry_action_browsers
  add column locale text check (
    locale is null or (project = 'stereometry' and event = 'application-opened' and locale in ('ru', 'en'))
  );

create table telemetry_language_change_browsers (
  day date not null,
  browser_hash bytea not null check (octet_length(browser_hash) = 32),
  primary key (day, browser_hash)
);
