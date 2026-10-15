import type { TaskbookTarget } from '../../src/app/catalog';
import { FAVORITES_LIMIT, type FavoriteEntry } from '../../src/app/favorites';
import type { Database, Queryable } from '../db/database';
import { ApiError } from '../errors';
import { ensureTarget } from './discussion';

interface FavoriteRow {
  source: FavoriteEntry['source'];
  target_id: string;
  added_at: Date;
}
function entry(row: FavoriteRow): FavoriteEntry {
  return { source: row.source, id: row.target_id, addedAt: row.added_at.toISOString() };
}

/**
 * The whole list in one answer, newest mark first.
 *
 * It is deliberately not paged: the browser needs every address at once to tell a marked
 * card from an unmarked one anywhere in the taskbook, and a bounded list of a few hundred
 * short identifiers is smaller than one page of the metadata it decorates.
 */
export async function listFavorites(db: Queryable, ownerId: string): Promise<FavoriteEntry[]> {
  const result = await db.query<FavoriteRow>(
    `select source, target_id, added_at from taskbook_favorites where user_id = $1
     order by added_at desc, target_id desc limit $2`,
    [ownerId, FAVORITES_LIMIT],
  );
  return result.rows.map(entry);
}

function favoritesLimitReached(): ApiError {
  return new ApiError(
    409,
    'favorites-limit',
    `В избранном уже ${FAVORITES_LIMIT} задач. Снимите отметку с ненужных, чтобы добавить новые.`,
  );
}

/**
 * Mark one address. Repeating the same mark is not an error and does not move it: a
 * retried request after a dropped answer must leave the list exactly as the first one did.
 */
export async function addFavorite(db: Database, target: TaskbookTarget, ownerId: string): Promise<FavoriteEntry> {
  return db.transaction(async (tx) => {
    // The count and the insert decide one limit together; without the lock two windows of
    // the same teacher could each see room for the last mark.
    await tx.query('select id from users where id = $1 for update', [ownerId]);
    const existing = await tx.query<FavoriteRow>(
      'select source, target_id, added_at from taskbook_favorites where user_id = $1 and source = $2 and target_id = $3',
      [ownerId, target.source, target.id],
    );
    if (existing.rows[0]) return entry(existing.rows[0]);
    const counted = await tx.query<{ count: number }>('select count(*)::int as count from taskbook_favorites where user_id = $1', [
      ownerId,
    ]);
    if (counted.rows[0].count >= FAVORITES_LIMIT) throw favoritesLimitReached();
    await ensureTarget(tx, target);
    const inserted = await tx.query<FavoriteRow>(
      `insert into taskbook_favorites (user_id, source, target_id) values ($1, $2, $3)
       returning source, target_id, added_at`,
      [ownerId, target.source, target.id],
    );
    return entry(inserted.rows[0]);
  });
}

/**
 * Unmark one address, whether or not it is still a task this release knows.
 *
 * Removal asks no questions about the target: a teacher must be able to clear a mark left
 * by an exercise that a later release renamed, and refusing that would leave a row nobody
 * can reach through the interface.
 */
export async function removeFavorite(db: Queryable, target: TaskbookTarget, ownerId: string): Promise<void> {
  await db.query('delete from taskbook_favorites where user_id = $1 and source = $2 and target_id = $3', [
    ownerId,
    target.source,
    target.id,
  ]);
}
