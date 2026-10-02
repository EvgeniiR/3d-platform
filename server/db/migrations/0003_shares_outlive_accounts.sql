-- A publication outlives the deletion of the account.
--
-- The first migration declared `shares.owner_id` as `on delete cascade` — and that directly
-- contradicts the promise for which publications were deprived of revocation: a link handed to
-- a class cannot stop working **for any reason**. The cascade did exactly that: a teacher leaves
-- the platform — and last year's link gives a student a `404`. Ownership becomes nullable:
-- `on delete set null`. The price is named honestly both in the transition plan and in the
-- account deletion interface — what was published stays published.
--
-- A snapshot without an owner is read publicly like any other (`GET /api/shares/:shareId` does
-- not ask for the owner at all) and does not appear in anyone's list: `owner_id = $1` is not
-- true for `null` with any argument.

alter table shares
  alter column owner_id drop not null,
  drop constraint shares_owner_id_fkey,
  add constraint shares_owner_id_fkey foreign key (owner_id) references users on delete set null;

-- Nulling the owner is an `UPDATE` of a `shares` row performed by the database itself, so the
-- immutability trigger has to let it through. Exactly one transition is allowed: the owner was
-- set and became `null`, everything else in the row matches byte for byte. There is no way back —
-- `null` does not turn into an owner — and the content of the link still cannot be changed by anything.
create or replace function shares_reject_update() returns trigger language plpgsql as $$
begin
  if old.owner_id is not null and new.owner_id is null
     and new.share_id is not distinct from old.share_id
     and new.title is not distinct from old.title
     and new.payload_hash is not distinct from old.payload_hash
     and new.created_at is not distinct from old.created_at then
    return new;
  end if;
  raise exception 'shares is immutable: published snapshot cannot be updated';
end;
$$;
