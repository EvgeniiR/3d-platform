-- A public name is supplied explicitly; provider names and email are never copied here.
alter table users add column public_name text
  check (public_name is null or char_length(public_name) between 2 and 80);

-- Discovery is independent from irrevocable share links. Removing a listing never
-- changes its snapshot or its known address, and does not touch the shares table.
create table catalog_publications (
  publication_id text primary key check (publication_id ~ '^[A-Za-z0-9_-]{16}$'),
  owner_id uuid references users on delete set null,
  title text not null check (char_length(title) between 1 and 160),
  description text not null check (char_length(description) <= 1200),
  payload_hash bytea not null references share_payloads (payload_hash),
  task_kind text not null,
  template_id text,
  published_at timestamptz not null default date_trunc('milliseconds', now()),
  listed boolean not null default true,
  views bigint not null default 0 check (views between 0 and 9007199254740991)
);
create index catalog_public_page on catalog_publications (published_at desc, publication_id desc)
  where listed;
create index catalog_owner_page on catalog_publications (owner_id, published_at desc, publication_id desc);
create index catalog_by_payload on catalog_publications (payload_hash);

create function catalog_preserve_snapshot() returns trigger language plpgsql as $$
begin
  if new.publication_id is distinct from old.publication_id
     or new.title is distinct from old.title
     or new.description is distinct from old.description
     or new.payload_hash is distinct from old.payload_hash
     or new.task_kind is distinct from old.task_kind
     or new.template_id is distinct from old.template_id
     or new.published_at is distinct from old.published_at
     or (new.owner_id is distinct from old.owner_id and new.owner_id is not null)
     or new.views < old.views then
    raise exception 'catalog snapshot is immutable';
  end if;
  if old.owner_id is not null and new.owner_id is null then
    new.listed := false;
  end if;
  if new.owner_id is null and new.listed then
    raise exception 'ownerless publication cannot be listed';
  end if;
  return new;
end;
$$;
create trigger catalog_snapshot_immutable before update on catalog_publications
  for each row execute function catalog_preserve_snapshot();

-- Tokens are random per browser/publication/day, hashed, and not account identities.
-- The primary key is the authoritative concurrency-safe deduplication boundary.
create table catalog_view_receipts (
  publication_id text not null references catalog_publications on delete cascade,
  view_day date not null,
  token_hash bytea not null check (octet_length(token_hash) = 32),
  primary key (publication_id, view_day, token_hash)
);
create index catalog_receipts_by_day on catalog_view_receipts (view_day);
