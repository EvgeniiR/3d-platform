-- Base schema of the platform's own backend: accounts, sessions, documents, publications.
--
-- The rule by which constraints are placed (and not placed): `CHECK` protects the storage —
-- byte limits, ranges, identifiers that are safe in an address. The meaning of the content is
-- checked by `parseDocument` on the server before writing. So there is not a single check here
-- that would try to understand a document.
--
-- The numbers in `CHECK` duplicate `src/app/cloudLimits.ts`. The link is held by the test
-- `server/db/migrationLimits.test.ts`: it reads this file and compares the literals with the
-- constants. SQL code generation is deliberately not introduced — the test is cheaper.

-- What is stored about a teacher is exactly what they sign in with: an email address and, if
-- they set a password, its hash. No name and no avatar — they are not requested from the
-- providers and there is nowhere to show them (D-064).
--
-- The email here is not a profile decoration but the identity: it is the common point for the
-- three ways of signing in, and the account is recognized by it whichever of them the teacher
-- uses. Hence the case-insensitive uniqueness: `Ivanova@` and `ivanova@` at any mail provider
-- are one mailbox, and two accounts for it would mean that signing in through Google takes the
-- person not to the library they entered with a password.
create table users (
  id           uuid primary key default gen_random_uuid(),
  email        text not null check (octet_length(email) between 3 and 254),
  -- Confirmation is proof of owning the address, and without it the account merges with no
  -- external identity and does not let anyone in. Otherwise registering with someone else's
  -- address would be a way to occupy it and to intercept the real owner's sign-in.
  email_verified boolean not null default false,
  -- `null` — there is no password: the account was created by signing in through a provider.
  -- The format and parameters are in `server/auth/password.ts`; the password itself never gets here.
  password_hash text,
  -- A counter of changes to the user's library. It moves in the same transaction as the
  -- document write and solves two tasks at once: the row's ETag (`If-Match`) and the cursor of the
  -- incremental pull (`?since=`).
  doc_seq      bigint not null default 0,
  created_at   timestamptz not null default now()
);
create unique index users_email on users (lower(email));

create table identities (
  provider         text not null check (provider in ('google', 'yandex')),
  provider_user_id text not null,
  user_id          uuid not null references users on delete cascade,
  created_at       timestamptz not null default now(),
  -- The pair "provider + identifier at the provider" is the identity. The primary key over it
  -- forbids a second account for the same external profile.
  primary key (provider, provider_user_id)
);

-- A one-time link from an email: "set a password".
--
-- It is of one and the same kind both when an account is created and when it is recovered,
-- because it is one and the same action: the password is set by whoever has the mailbox. A
-- separate "address confirmation" that would legitimize a password already set by someone is
-- absent deliberately — the server cannot tell the mailbox owner from someone who created an
-- account for someone else's address.
--
-- Only the `sha256` of the token is stored — for the same reason as with sessions: an email
-- with a valid link lives in the mailbox, and a database dump must not hand out a second one.
-- The expiry is checked on use, not by a collector: an expired row is harmless.
create table email_tokens (
  token_hash bytea primary key,
  user_id    uuid not null references users on delete cascade,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);
-- Issuing a new token invalidates the previous ones: there must be one valid link per account,
-- otherwise a repeated "send again" would leave the old email working too.
create index email_tokens_by_user on email_tokens (user_id);

create table sessions (
  -- The database holds only the sha256 of a 256-bit random token: a leaked dump does not let
  -- anyone present the cookie.
  token_hash bytea primary key,
  user_id    uuid not null references users on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null
);
create index sessions_by_user on sessions (user_id);
create index sessions_by_expiry on sessions (expires_at);

-- Scenes and the account draft are one table with the discriminator `kind`: in Firestore they
-- were two collections only because the draft has a different path, not because they are
-- different entities.
create table documents (
  user_id     uuid not null references users on delete cascade,
  kind        text not null check (kind in ('scene', 'draft')),
  document_id text not null check (document_id ~ '^[A-Za-z0-9_-]{1,128}$'),
  -- The value of `users.doc_seq` at the moment this row was last written.
  seq         bigint not null,
  -- Tombstone: a deleted scene stays as a row, otherwise the incremental pull could not tell
  -- "deleted there" from "not changed". A draft never gets a tombstone.
  deleted_at  timestamptz,
  title       text not null check (octet_length(title) <= 2048),
  revision    int  not null check (revision between 1 and 2147483647),
  -- The document's `created_at`/`updated_at` are strings from the device: sorting and conflict
  -- resolution go by them. The server time is recorded separately, in `synced_at`.
  created_at  text not null check (octet_length(created_at) <= 64),
  updated_at  text not null check (octet_length(updated_at) <= 64),
  -- There is deliberately no enumeration here: the column is denormalized for the list, the
  -- authority is `payload`, and a `CHECK` with a list of values would turn extending
  -- `DocumentSource` into a write failure during a deploy.
  source      text not null,
  payload     text check (octet_length(payload) <= 1048576),
  synced_at   timestamptz not null default now(),
  primary key (user_id, kind, document_id),
  -- A live row must carry a payload, a tombstone must be empty: the space is freed at once, and
  -- "deleted but the content still lies there" is not a reachable state.
  constraint payload_present_unless_deleted check ((payload is null) = (deleted_at is not null))
);
-- There is exactly one draft per user. The invariant is held by a partial index, not by code:
-- replacing a draft is deleting the old row and inserting a new one in one transaction, because
-- a draft's `documentId` changes.
create unique index documents_one_draft on documents (user_id) where kind = 'draft' and deleted_at is null;
create index documents_by_seq on documents (user_id, seq);

-- A publication is immutable and irrevocable: there is no revocation mark and never will be,
-- and no deletion endpoint exists. A link handed to a class cannot stop working in the middle
-- of a lesson.
create table shares (
  -- The format from `isShareId()` (`src/app/share.ts`): 16 base64url characters.
  share_id   text primary key check (share_id ~ '^[A-Za-z0-9_-]{16}$'),
  owner_id   uuid not null references users on delete cascade,
  title      text not null check (octet_length(title) <= 2048),
  payload    text not null check (octet_length(payload) <= 1048576),
  created_at text not null check (octet_length(created_at) <= 64)
);
create index shares_by_owner on shares (owner_id, created_at desc);

-- Immutability is guaranteed by the database, not by an agreement "we do not write UPDATE".
create function shares_reject_update() returns trigger language plpgsql as $$
begin
  raise exception 'shares is immutable: published snapshot cannot be updated';
end;
$$;

create trigger shares_no_update before update on shares
  for each row execute function shares_reject_update();
