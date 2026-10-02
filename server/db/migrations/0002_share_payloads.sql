-- The content of publications is stored by address, not by the snapshot's row.
--
-- A publication is irrevocable: it has neither `UPDATE` nor `DELETE`, so the size of `shares`
-- grows monotonically and never shrinks. The typical growth scenario is: published, noticed a
-- typo, fixed it, published again — several snapshots with a completely identical body. The body
-- moves to a separate table keyed by the `sha256` of the canonical record, and the snapshot
-- refers to it. An identical scene published any number of times takes space once, and this is
-- the only source of growth that is removed without failing anyone.
--
-- There is deliberately no reference counter here. There would be nothing to count: the
-- `shares` rows are not changed or deleted by the application at all, so a counter could only
-- grow and would have no reason to fall. The only path that carries snapshots away is the
-- cascade from `users`; after it the body stays without references, and that is correct
-- behaviour, not a leak: deletion frees nothing in this subsystem by construction. If in phase 5
-- a cleanup of truly orphaned bodies is needed, it is done with an anti-join against `shares` at
-- the moment of the run — it is always exact, unlike a counter, which diverges silently.

create table share_payloads (
  -- The sha256 of the canonical payload record in UTF-8: the address of the content, not a surrogate key.
  payload_hash bytea primary key check (octet_length(payload_hash) = 32),
  -- The limit repeats `octet_length(payload)` of the first migration; the link is held by the test
  -- `server/shares/sharePayloads.test.ts`.
  payload      text not null check (octet_length(payload) <= 1048576),
  -- When this body was first seen. Needed for disk monitoring in phase 5: it shows how much
  -- space publications added over a period.
  created_at   timestamptz not null default now()
);

-- Moving the existing snapshots. The immutability trigger is switched off for the duration of
-- the transfer and switched back on in the same transaction: from outside the migration `shares`
-- stays immutable at every moment.
alter table shares disable trigger shares_no_update;

alter table shares add column payload_hash bytea;

insert into share_payloads (payload_hash, payload)
  select distinct sha256(convert_to(payload, 'UTF8')), payload from shares;

update shares set payload_hash = sha256(convert_to(payload, 'UTF8'));

alter table shares
  alter column payload_hash set not null,
  -- No cascade and no `set null`: a body cannot be deleted while at least one link handed to a
  -- class refers to it. This is the same promise as the absence of a deletion endpoint, only
  -- expressed in the schema.
  add constraint shares_payload foreign key (payload_hash) references share_payloads (payload_hash),
  drop column payload;

alter table shares enable trigger shares_no_update;

-- Needed by the cleanup of orphaned bodies (an anti-join) and by the question "how many snapshots share this body".
create index shares_by_payload on shares (payload_hash);
