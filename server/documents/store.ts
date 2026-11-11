/**
 * The document store: scenes and the account draft in one table with the discriminator `kind`.
 *
 * What lives here is the mechanism for the sake of which the migration was undertaken — the
 * **conditional write by `seq`**.
 *
 * `seq` is the change counter of a user's library (`users.doc_seq`). Every write advances it
 * in the same transaction and remembers the new value in the row. One number solves two
 * tasks: the row's ETag (`If-Match`) and the cursor of the incremental pull (`?since=`). A
 * write to another scene advances the user's counter but does not touch this row's `seq`, so
 * no false `409` arises.
 *
 * The write transaction opens with a lock on the user's row (`select … for update`). That
 * makes the counter increment, the precondition check, the quota check and the write itself
 * one indivisible step: without the lock two simultaneous writes of one person would read the
 * same state and both decide that the quota is not exhausted. The price is the serialization
 * of writes of **one** user, which costs nothing for a platform where one teacher writes from
 * their devices. The condition `where seq = $n` nevertheless stays in place: it is the
 * arbiter of the precondition, not an optimization, and must work even if the lock disappears.
 *
 * Deletion does not remove the row: `payload` is cleared, `deleted_at` is set, `seq` is
 * advanced. Without a tombstone the incremental pull could not tell "deleted on another
 * device" from "unchanged", and deletion would remain a conclusion from the incompleteness of
 * the response.
 */

import { utf8ByteSize } from '../../src/app/cloudLimits';
import type { Database, Queryable, QueryResult } from '../db/database';
import { ApiError } from '../errors';
import type { Precondition } from './preconditions';
import { QUOTA_BYTES, QUOTA_SCENES, quotaBytesMessage, quotaScenesMessage } from './quota';
import type { DocumentRecord } from './record';

type DocumentKind = 'scene' | 'draft';

/** A `documents` row as the server reads it. */
interface StoredDocument {
  readonly documentId: string;
  readonly seq: number;
  readonly deleted: boolean;
  readonly revision: number;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly source: string;
  readonly title: string;
  /** A tombstone has no content: the space is freed at once. */
  readonly payload: string | null;
}

/** A document record in a response — the same fields as in the request; `seq` goes alongside, not inside. */
export interface DocumentBody {
  readonly documentId: string;
  readonly revision: number;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly source: string;
  readonly title: string;
  readonly payload: unknown;
}

interface ConflictCurrent {
  readonly seq: number;
  readonly deleted: boolean;
  readonly document: DocumentBody | null;
}

export interface WriteOutcome {
  readonly documentId: string;
  readonly seq: number;
}

export interface SceneChanges {
  readonly seq: number;
  readonly full: boolean;
  readonly changes: readonly (DocumentBody & { seq: number })[];
  readonly deleted: readonly { seq: number; documentId: string }[];
}

const ROW_COLUMNS = 'document_id, seq, (deleted_at is not null) as deleted, revision, created_at, updated_at, source, title, payload';

interface RawRow {
  document_id: string;
  seq: number;
  deleted: boolean;
  revision: number;
  created_at: string;
  updated_at: string;
  source: string;
  title: string;
  payload: string | null;
}

function toStored(row: RawRow): StoredDocument {
  return {
    documentId: row.document_id,
    seq: row.seq,
    deleted: row.deleted,
    revision: row.revision,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    source: row.source,
    title: row.title,
    payload: row.payload,
  };
}

function documentBody(row: StoredDocument): DocumentBody | null {
  if (row.payload === null) return null;
  return {
    documentId: row.documentId,
    revision: row.revision,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    source: row.source,
    title: row.title,
    // The row in the database is the canonical record made by the server itself after `parseDocument`.
    payload: JSON.parse(row.payload),
  };
}

/**
 * A repeat of the same operation after a lost response.
 *
 * `CloudSync.push` takes an operation off the queue only after the server's response and
 * outside `try` (`cloud.ts:199`), so a break **after** a successful write guarantees a
 * resend of the same operation with the old `If-Match`. Without this comparison such a repeat
 * would give `409`, and by the matrix `409` is `acceptAsCopy`, that is a second copy of the
 * teacher's work because of one lost packet.
 *
 * Exactly four contract fields are compared: `documentId`, `revision`, `updatedAt` and
 * `payload`. The first three cut off almost everything for pennies, while `payload` is a
 * comparison of two canonical records that goes to the end only when they really match.
 */
function isSameWrite(current: StoredDocument, record: DocumentRecord): boolean {
  return (
    current.documentId === record.documentId &&
    current.revision === record.revision &&
    current.updatedAt === record.updatedAt &&
    current.payload === record.payload
  );
}

function conflict(message: string, current: ConflictCurrent | null): ApiError {
  return new ApiError(409, 'conflict', message, { current });
}

function conflictWith(current: StoredDocument, kind: DocumentKind): ApiError {
  const body = documentBody(current);
  const message = current.deleted
    ? 'Задача удалена на другом устройстве. Ваша работа не потеряна: она останется отдельной задачей.'
    : kind === 'draft'
      ? 'Черновик изменён на другом устройстве. Обе версии сохранены: другая доступна для восстановления.'
      : 'Задача изменена на другом устройстве. Обе версии сохранены: облачная ляжет рядом отдельной задачей.';
  return conflict(message, { seq: current.seq, deleted: current.deleted, document: body });
}

/** There is no row at all, yet the client sent `If-Match`: its cursor is stale or the database was restored. */
function conflictAbsent(): ApiError {
  return conflict('Работы больше нет в облаке. Она сохранена локально и будет отправлена заново.', null);
}

/**
 * Opens the write transaction and returns the current value of the counter. The lock is held
 * until the end of the transaction: from this moment nobody else writes this user's documents.
 */
async function lockUser(tx: Queryable, userId: string): Promise<number> {
  const found = await tx.query<{ doc_seq: number }>('select doc_seq from users where id = $1 for update', [userId]);
  const row = found.rows[0];
  // The session refers to an existing user through a foreign key, so this is an unreachable
  // state, not a refusal the teacher should learn about.
  if (!row) throw new Error(`session refers to a nonexistent user ${userId}`);
  return row.doc_seq;
}

/** The counter increment — in the same transaction as the row write. */
async function nextSeq(tx: Queryable, userId: string): Promise<number> {
  const updated = await tx.query<{ doc_seq: number }>('update users set doc_seq = doc_seq + 1 where id = $1 returning doc_seq', [userId]);
  const row = updated.rows[0];
  if (!row) throw new Error(`could not advance the user's change counter ${userId}`);
  return row.doc_seq;
}

/**
 * The current row. A scene is addressed by its identifier, the draft by the very fact of
 * `kind = 'draft'`: there is exactly one draft per user, and its `documentId` changes.
 */
async function readRow(tx: Queryable, userId: string, kind: DocumentKind, documentId?: string): Promise<StoredDocument | null> {
  const found =
    documentId === undefined
      ? await tx.query<RawRow>(`select ${ROW_COLUMNS} from documents where user_id = $1 and kind = $2 and deleted_at is null limit 1`, [
          userId,
          kind,
        ])
      : await tx.query<RawRow>(`select ${ROW_COLUMNS} from documents where user_id = $1 and kind = $2 and document_id = $3`, [
          userId,
          kind,
          documentId,
        ]);
  const row = found.rows[0];
  return row ? toStored(row) : null;
}

async function insertRow(tx: Queryable, userId: string, kind: DocumentKind, seq: number, record: DocumentRecord): Promise<void> {
  await tx.query(
    `insert into documents (user_id, kind, document_id, seq, title, revision, created_at, updated_at, source, payload)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
    [
      userId,
      kind,
      record.documentId,
      seq,
      record.title,
      record.revision,
      record.createdAt,
      record.updatedAt,
      record.source,
      record.payload,
    ],
  );
}

/** A conditional write: `rowCount === 0` is exactly "precondition not met". */
async function updateRow(
  tx: Queryable,
  userId: string,
  kind: DocumentKind,
  seq: number,
  record: DocumentRecord,
  expectedSeq: number,
): Promise<number> {
  const updated = await tx.query(
    `update documents
        set seq = $4, title = $5, revision = $6, created_at = $7, updated_at = $8, source = $9,
            payload = $10, synced_at = now()
      where user_id = $1 and kind = $2 and document_id = $3 and seq = $11 and deleted_at is null`,
    [
      userId,
      kind,
      record.documentId,
      seq,
      record.title,
      record.revision,
      record.createdAt,
      record.updatedAt,
      record.source,
      record.payload,
      expectedSeq,
    ],
  );
  return updated.rowCount;
}

/**
 * Quotas are counted over the live `documents` rows — over what the teacher can delete. The
 * bytes of publications are not included: a publication cannot be withdrawn, and they would
 * one day shut a person's saving of scenes for good.
 */
async function assertQuota(
  tx: Queryable,
  userId: string,
  kind: DocumentKind,
  current: StoredDocument | null,
  record: DocumentRecord,
): Promise<void> {
  const usage = await tx.query<{ scenes: number; bytes: number }>(
    `select count(*) filter (where kind = 'scene') as scenes,
            coalesce(sum(octet_length(payload)), 0) as bytes
       from documents where user_id = $1 and deleted_at is null`,
    [userId],
  );
  const row = usage.rows[0];
  if (!row) throw new Error('could not count the space used by the user');

  const replaced = current !== null && !current.deleted;
  const scenes = row.scenes + (kind === 'scene' && !replaced ? 1 : 0);
  if (scenes > QUOTA_SCENES) throw new ApiError(403, 'quota-scenes', quotaScenesMessage());

  const freed = replaced && current.payload !== null ? utf8ByteSize(current.payload) : 0;
  const bytes = row.bytes - freed + utf8ByteSize(record.payload);
  if (bytes > QUOTA_BYTES) throw new ApiError(403, 'quota-bytes', quotaBytesMessage());
}

export interface WriteOptions {
  readonly userId: string;
  readonly kind: DocumentKind;
  readonly record: DocumentRecord;
  readonly precondition: Precondition;
}

/** Writing a scene or the draft. Success is the row's new `seq`, a mismatch is a `409` with the current state. */
export function writeDocument(db: Database, options: WriteOptions): Promise<WriteOutcome> {
  const { userId, kind, record, precondition } = options;
  return db.transaction(async (tx) => {
    await lockUser(tx, userId);
    const current = await readRow(tx, userId, kind, kind === 'scene' ? record.documentId : undefined);

    // The content comparison goes **before** issuing a `409`: a repeat of the same operation is
    // the same fact, not a mismatch. The transaction writes nothing and does not advance the counter.
    if (current && !current.deleted && isSameWrite(current, record)) {
      return { documentId: current.documentId, seq: current.seq };
    }

    if (precondition.kind === 'create') {
      // A tombstone is not the absence of a row but a recorded deletion: a scene cannot be
      // resurrected with it, otherwise the decision "deletion wins" would be bypassed by one header.
      if (current) throw conflictWith(current, kind);
    } else if (!current) {
      throw conflictAbsent();
    } else if (current.deleted || current.seq !== precondition.seq) {
      throw conflictWith(current, kind);
    }

    await assertQuota(tx, userId, kind, current, record);
    const seq = await nextSeq(tx, userId);

    if (!current) {
      await insertRow(tx, userId, kind, seq, record);
    } else if (current.documentId !== record.documentId) {
      // Replacing the draft: `documentId` is part of the primary key, so this is the deletion
      // of the old row and the insertion of a new one — in one transaction and with one `seq`
      // increment. An intermediate state in which there is no live draft or there are two does
      // not exist; uniqueness is held by the partial index `documents_one_draft`. No tombstone
      // is created here: the draft does not take part in the incremental list.
      await tx.query('delete from documents where user_id = $1 and kind = $2 and document_id = $3', [userId, kind, current.documentId]);
      await insertRow(tx, userId, kind, seq, record);
    } else if ((await updateRow(tx, userId, kind, seq, record, current.seq)) === 0) {
      // Unreachable under the user lock: the row was just read in this same transaction. The
      // branch is kept because the arbiter of the precondition is the `where` condition.
      throw conflictWith(current, kind);
    }

    return { documentId: record.documentId, seq };
  });
}

export interface DeleteOptions {
  readonly userId: string;
  readonly documentId: string;
  readonly seq: number;
}

/**
 * Deleting a scene. Idempotent: a repeated deletion gives `200` with the current `seq`, and
 * `404` does not occur here at all — a lost response must not turn into a conflict.
 */
export function deleteScene(db: Database, options: DeleteOptions): Promise<WriteOutcome> {
  const { userId, documentId, seq: expected } = options;
  return db.transaction(async (tx) => {
    const userSeq = await lockUser(tx, userId);
    const current = await readRow(tx, userId, 'scene', documentId);

    // The row never existed: there is nothing to delete, and that is no reason for a refusal.
    if (!current) return { documentId, seq: userSeq };
    // A repeated deletion is the same fact, regardless of the `If-Match` presented.
    if (current.deleted) return { documentId, seq: current.seq };
    // The only `409` of this endpoint: the row is alive and was changed on another device.
    if (current.seq !== expected) throw conflictWith(current, 'scene');

    const seq = await nextSeq(tx, userId);
    const updated = await tx.query(
      `update documents set seq = $4, deleted_at = now(), payload = null, synced_at = now()
        where user_id = $1 and kind = 'scene' and document_id = $2 and seq = $3 and deleted_at is null`,
      [userId, documentId, current.seq, seq],
    );
    if (updated.rowCount === 0) throw conflictWith(current, 'scene');
    return { documentId, seq };
  });
}

/**
 * The incremental scene list.
 *
 * `since` is the last `seq` fully accepted by the device. A `full` response means "this is
 * the complete list of the library": only in that case may the client treat the absence of a
 * scene as proof of deletion.
 */
export async function listScenes(db: Database, userId: string, since: number): Promise<SceneChanges> {
  // The cursor is read **before** the rows, not after. In the reverse order a write that
  // happened between the two queries would get into the cursor but not into the response, and
  // the device would never learn of it. An extra repeat is harmless: acceptance is idempotent, loss is not.
  const found = await db.query<{ doc_seq: number; tombstones_collected_seq: number }>(
    'select doc_seq, tombstones_collected_seq from users where id = $1',
    [userId],
  );
  const row = found.rows[0];
  if (!row) throw new Error(`session refers to a nonexistent user ${userId}`);
  const cursor = row.doc_seq;

  // Three reasons to answer with the full list. The cursor is `0` or absent — the device has
  // accepted nothing. The cursor is greater than the current `seq` — it is from another
  // account or the database was restored from a copy. The cursor is older than the tombstone
  // collection horizon — the records of deletions that this device still has to learn about no
  // longer exist (`maintenance/tombstones.ts`), and `full: false` would mean "nothing was
  // deleted" for it forever.
  let full = since <= 0 || since > cursor || since < row.tombstones_collected_seq;
  let rows = await readChanges(db, userId, since, full);

  if (!full) {
    // The horizon is re-read **after** the rows. The collector works in parallel with requests,
    // and between reading the mark and reading the rows it could have collected exactly the
    // tombstone that this device should have learned about: the first read would have said "the
    // horizon is no obstacle", and the selection would no longer have found the record. The
    // repeated read catches this — the collector deletes rows and advances the mark in one
    // transaction, so a vanished row guarantees an already visible mark. The price is one
    // primary-key query.
    const after = await db.query<{ tombstones_collected_seq: number }>('select tombstones_collected_seq from users where id = $1', [
      userId,
    ]);
    if (since < (after.rows[0]?.tombstones_collected_seq ?? 0)) {
      full = true;
      rows = await readChanges(db, userId, since, true);
    }
  }

  const changes: (DocumentBody & { seq: number })[] = [];
  const deleted: { seq: number; documentId: string }[] = [];
  for (const raw of rows.rows) {
    const stored = toStored(raw);
    const body = documentBody(stored);
    // Deletion is an explicit fact, not a conclusion from absence in the list.
    if (!body) deleted.push({ seq: stored.seq, documentId: stored.documentId });
    else changes.push({ seq: stored.seq, ...body });
  }
  return { seq: cursor, full, changes, deleted };
}

/** The response selection: the full list of live scenes or everything that changed after the cursor. */
function readChanges(db: Database, userId: string, since: number, full: boolean): Promise<QueryResult<RawRow>> {
  return full
    ? db.query<RawRow>(
        `select ${ROW_COLUMNS} from documents
        where user_id = $1 and kind = 'scene' and deleted_at is null order by seq`,
        [userId],
      )
    : db.query<RawRow>(
        `select ${ROW_COLUMNS} from documents
        where user_id = $1 and kind = 'scene' and seq > $2 order by seq`,
        [userId, since],
      );
}

/** The account draft — one document per user; `seq` here belongs to the row. */
export async function readDraft(db: Database, userId: string): Promise<{ seq: number | null; document: DocumentBody | null }> {
  const current = await readRow(db, userId, 'draft');
  if (!current) return { seq: null, document: null };
  return { seq: current.seq, document: documentBody(current) };
}
