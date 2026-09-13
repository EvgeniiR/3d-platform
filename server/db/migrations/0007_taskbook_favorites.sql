-- A teacher's private mark on a taskbook address. It reuses the address registry that
-- already serves votes and comments, so a built-in exercise and a published task are
-- marked alike, and a private scene still cannot become a taskbook address.
--
-- Unlike a vote, the mark joins no public count: it is read back only by the account that
-- wrote it, and nothing about it is exposed to another reader of the same task.
create table taskbook_favorites (
  user_id uuid not null references users on delete cascade,
  source text not null,
  target_id text not null,
  added_at timestamptz not null default date_trunc('milliseconds', now()),
  primary key (user_id, source, target_id),
  foreign key (source, target_id) references taskbook_targets
);
-- The list is read newest mark first, and published tasks are paged in that same order.
create index taskbook_favorites_page on taskbook_favorites (user_id, added_at desc, target_id desc);
