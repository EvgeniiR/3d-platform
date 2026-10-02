-- The tombstone collection horizon.
--
-- A deleted scene stays as a row so that the incremental pull reports the deletion as an
-- explicit fact. Such rows do not live forever: the collector removes tombstones older than 90
-- days (`server/maintenance/tombstones.ts`). The collection has a consequence that matters more
-- than the freed space: a device whose cursor is older than the horizon can no longer learn of
-- a deletion — there is no record of it any more. The server has to answer such a device with
-- `full: true`, otherwise a scene deleted on another device stays on it forever.
--
-- To notice this, a mark is needed that cannot be derived from the remaining rows: an empty
-- tombstone table looks the same both when there were no deletions at all and when all of them
-- were collected. So the collector records a watermark — the largest `seq` of a collected
-- tombstone. The mark lives in `users`, because `seq` is the user's counter and each user has
-- their own horizon; besides, `listScenes` reads it in the same query as the cursor, not in an
-- extra one.

alter table users
  -- All of this user's tombstones with `seq <= tombstones_collected_seq` have been collected.
  -- So a cursor `since < tombstones_collected_seq` may have missed a deletion: the answer to it is
  -- the full list. The value only grows (`greatest`), 0 means "nothing was collected".
  add column tombstones_collected_seq bigint not null default 0;

-- The collector looks for the oldest tombstones across the whole table. Without a partial index
-- this would be a full scan of `documents` — the table the teacher writes to — for the sake of a
-- few rows. The index is partial: live scenes are not in it, so ordinary writes barely touch it,
-- and the collector gets the `deleted_at` order ready-made.
create index documents_tombstones on documents (deleted_at)
  where kind = 'scene' and deleted_at is not null;
