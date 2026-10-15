import {
  isPublicationId,
  TASKBOOK_COMMENT_MAX_LENGTH,
  TASKBOOK_COMMENTS_PAGE_SIZE,
  type SocialSummary,
  type TaskbookComment,
  type TaskbookDiscussion,
  type TaskbookTarget,
  type TaskbookVote,
} from '../../src/app/catalog';
import { findLibraryTask } from '../../src/tasks/library';
import type { Database, Queryable } from '../db/database';
import { ApiError } from '../errors';
import { requirePublicName } from './store';

function discussionNotFound(): ApiError {
  return new ApiError(404, 'not-found', 'Такой задачи или комментария нет в задачнике.');
}
export function invalidDiscussion(): ApiError {
  return new ApiError(400, 'invalid-discussion', 'Проверьте текст комментария или оценку задачи.');
}

export async function checkedTarget(db: Queryable, source: string, id: string): Promise<TaskbookTarget> {
  if (source === 'builtin' && findLibraryTask(id)) return { source, id };
  if (source === 'publication' && isPublicationId(id)) {
    const found = await db.query('select publication_id from catalog_publications where publication_id = $1', [id]);
    if (found.rowCount) return { source, id };
  }
  throw discussionNotFound();
}

/** A taskbook address becomes a stored row the first time anything is written about it. */
export async function ensureTarget(tx: Queryable, target: TaskbookTarget): Promise<void> {
  await tx.query('insert into taskbook_targets (source, target_id, publication_id) values ($1, $2, $3) on conflict do nothing', [
    target.source,
    target.id,
    target.source === 'publication' ? target.id : null,
  ]);
}

async function readSocialSummary(db: Queryable, target: TaskbookTarget, viewerId: string | null): Promise<SocialSummary> {
  const result = await db.query<{ likes: number; dislikes: number; my_vote: TaskbookVote; comment_count: number }>(
    `select count(*) filter (where value = 1)::int as likes,
       count(*) filter (where value = -1)::int as dislikes,
       coalesce(max(value) filter (where user_id = $3), 0)::int as my_vote,
       (select count(*)::int from taskbook_comments where source = $1 and target_id = $2 and deleted_at is null) as comment_count
     from taskbook_votes where source = $1 and target_id = $2`,
    [target.source, target.id, viewerId],
  );
  const row = result.rows[0];
  return { likes: row.likes, dislikes: row.dislikes, myVote: row.my_vote, commentCount: row.comment_count };
}

interface CommentRow {
  comment_id: string;
  public_name: string | null;
  text: string;
  created_at: Date;
  can_delete: boolean;
}
function comment(row: CommentRow): TaskbookComment {
  return {
    commentId: row.comment_id,
    authorName: row.public_name,
    text: row.text,
    createdAt: row.created_at.toISOString(),
    canDelete: row.can_delete,
  };
}

export async function readDiscussion(
  db: Database,
  target: TaskbookTarget,
  viewerId: string | null,
  rawCursor: unknown,
): Promise<TaskbookDiscussion> {
  let cursor: [string, string] | null = null;
  if (rawCursor !== undefined) {
    const badCursor = () => new ApiError(400, 'invalid-cursor', 'Откройте комментарии заново.');
    if (typeof rawCursor !== 'string' || rawCursor.length > 500 || !/^[A-Za-z0-9_-]+$/.test(rawCursor)) throw badCursor();
    try {
      const decoded: unknown = JSON.parse(Buffer.from(rawCursor, 'base64url').toString());
      if (
        !Array.isArray(decoded) ||
        decoded.length !== 4 ||
        typeof decoded[0] !== 'string' ||
        !Number.isFinite(Date.parse(decoded[0])) ||
        new Date(decoded[0]).toISOString() !== decoded[0] ||
        !isPublicationId(decoded[1]) ||
        decoded[2] !== target.source ||
        decoded[3] !== target.id
      )
        throw badCursor();
      cursor = [decoded[0], decoded[1]];
    } catch {
      throw badCursor();
    }
  }
  const result = await db.query<CommentRow>(
    `select c.comment_id, u.public_name, c.text, c.created_at,
       coalesce(c.owner_id = $3, false) as can_delete
     from taskbook_comments c left join users u on u.id = c.owner_id
     where c.source = $1 and c.target_id = $2 and c.deleted_at is null
       and ($4::timestamptz is null or (c.created_at, c.comment_id) < ($4, $5::text))
     order by c.created_at desc, c.comment_id desc limit $6`,
    [target.source, target.id, viewerId, cursor?.[0] ?? null, cursor?.[1] ?? null, TASKBOOK_COMMENTS_PAGE_SIZE + 1],
  );
  const comments = result.rows.slice(0, TASKBOOK_COMMENTS_PAGE_SIZE).map(comment);
  const last = comments.at(-1);
  return {
    summary: await readSocialSummary(db, target, viewerId),
    comments,
    nextCursor:
      result.rows.length > TASKBOOK_COMMENTS_PAGE_SIZE && last
        ? Buffer.from(JSON.stringify([last.createdAt, last.commentId, target.source, target.id])).toString('base64url')
        : null,
  };
}

export async function setVote(db: Database, target: TaskbookTarget, ownerId: string, value: TaskbookVote): Promise<SocialSummary> {
  return db.transaction(async (tx) => {
    await tx.query('select id from users where id = $1 for update', [ownerId]);
    await requirePublicName(tx, ownerId);
    await ensureTarget(tx, target);
    if (value === 0) {
      await tx.query('delete from taskbook_votes where source = $1 and target_id = $2 and user_id = $3', [
        target.source,
        target.id,
        ownerId,
      ]);
    } else {
      await tx.query(
        `insert into taskbook_votes (source, target_id, user_id, value) values ($1, $2, $3, $4)
        on conflict (source, target_id, user_id) do update set value = excluded.value`,
        [target.source, target.id, ownerId, value],
      );
    }
    return readSocialSummary(tx, target, ownerId);
  });
}

export function parseComment(raw: unknown): { commentId: string; text: string } {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw invalidDiscussion();
  const body = raw as Record<string, unknown>;
  if (!isPublicationId(body.commentId) || typeof body.text !== 'string') throw invalidDiscussion();
  const text = body.text.normalize('NFC').trim();
  if (!text || [...text].length > TASKBOOK_COMMENT_MAX_LENGTH || /[\p{Cf}\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(text))
    throw invalidDiscussion();
  return { commentId: body.commentId, text };
}

export async function addComment(
  db: Database,
  target: TaskbookTarget,
  ownerId: string,
  input: { commentId: string; text: string },
): Promise<TaskbookComment> {
  return db.transaction(async (tx) => {
    await tx.query('select id from users where id = $1 for update', [ownerId]);
    await requirePublicName(tx, ownerId);
    await ensureTarget(tx, target);
    await tx.query(
      `insert into taskbook_comments (comment_id, source, target_id, owner_id, text)
      values ($1, $2, $3, $4, $5) on conflict do nothing`,
      [input.commentId, target.source, target.id, ownerId, input.text],
    );
    const result = await tx.query<CommentRow & { same: boolean; deleted_at: Date | null }>(
      `select c.comment_id, u.public_name, c.text, c.created_at, true as can_delete, c.deleted_at,
         (c.owner_id is not distinct from $2 and c.source = $3 and c.target_id = $4 and c.text = $5) as same
       from taskbook_comments c left join users u on u.id = c.owner_id where c.comment_id = $1`,
      [input.commentId, ownerId, target.source, target.id, input.text],
    );
    const row = result.rows[0];
    if (row.deleted_at) throw discussionNotFound();
    if (!row.same)
      throw new ApiError(409, 'comment-exists', 'Этот комментарий уже отправлен с другим содержимым. Отправьте новый комментарий.');
    return comment(row);
  });
}

export async function deleteComment(db: Database, target: TaskbookTarget, ownerId: string, commentId: string): Promise<void> {
  await db.transaction(async (tx) => {
    const found = await tx.query<{ owner_id: string | null }>(
      'select owner_id from taskbook_comments where comment_id = $1 and source = $2 and target_id = $3 for update',
      [commentId, target.source, target.id],
    );
    if (!found.rows[0] || found.rows[0].owner_id !== ownerId) throw discussionNotFound();
    await tx.query('update taskbook_comments set text = null, deleted_at = coalesce(deleted_at, now()) where comment_id = $1', [commentId]);
  });
}
