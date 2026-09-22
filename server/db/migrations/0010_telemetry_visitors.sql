-- Every browser that opens the hosted application is a visitor, not only one that edits.
-- The random token stays hashed; country and region are resolved from the request address
-- when the row is written, and the address itself is never stored. Rows kept from the
-- active-browser estimate remain valid visitors with an unknown location.
alter table telemetry_active_browsers rename to telemetry_visitors;
alter table telemetry_visitors rename constraint telemetry_active_browsers_pkey to telemetry_visitors_pkey;
alter table telemetry_visitors rename constraint telemetry_active_browsers_browser_hash_check to telemetry_visitors_browser_hash_check;
alter index telemetry_active_browsers_by_day rename to telemetry_visitors_by_day;

alter table telemetry_visitors
  add column country text check (country ~ '^[A-Z]{2}$'),
  add column region text check (char_length(region) between 1 and 100),
  add constraint telemetry_visitors_region_needs_country check (region is null or country is not null);
