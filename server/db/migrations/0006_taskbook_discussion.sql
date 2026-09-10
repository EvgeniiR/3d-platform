-- Only built-in tasks and catalog publications have discussion threads. Private
-- document identifiers never become discussion addresses.
create table taskbook_targets (
  source text not null check (source in ('builtin', 'publication')),
  target_id text not null check (char_length(target_id) between 1 and 128),
  publication_id text references catalog_publications,
  primary key (source, target_id),
  check ((source = 'builtin' and publication_id is null)
    or (source = 'publication' and publication_id is not null and publication_id = target_id))
);
create table taskbook_votes (
  source text not null,
  target_id text not null,
  user_id uuid not null references users on delete cascade,
  value smallint not null check (value in (-1, 1)),
  primary key (source, target_id, user_id),
  foreign key (source, target_id) references taskbook_targets
);
create table taskbook_comments (
  comment_id text primary key check (comment_id ~ '^[A-Za-z0-9_-]{16}$'),
  source text not null,
  target_id text not null,
  owner_id uuid references users on delete set null,
  text text check (char_length(text) between 1 and 2000),
  created_at timestamptz not null default date_trunc('milliseconds', now()),
  deleted_at timestamptz,
  foreign key (source, target_id) references taskbook_targets,
  check ((text is null) = (deleted_at is not null))
);
create index taskbook_comments_page on taskbook_comments (source, target_id, created_at desc, comment_id desc)
  where deleted_at is null;
-- A deletion leaves only a receipt. A retried POST cannot resurrect removed text.
