import { expect, it } from 'vitest';
import type { CatalogQuery, CatalogSubmission, TaskbookTarget, TaskbookVote } from '../app/catalog';
import { TASKBOOK_COMMENTS_PAGE_SIZE } from '../app/catalog';
import { createInitialState, toDocumentState } from '../app/store';
import { LIBRARY } from '../tasks/library';
import { parseCatalogSubmission } from '../../server/catalog/record';
import { parseComment } from '../../server/catalog/discussion';
import { emptyMemoryCatalog, MemoryCatalogBackend } from './memoryCatalog';

const ID = 'abcdefghijklmnop';
const COMMENT_ID = 'ABCDEFGHIJKLMNOP';
const target: TaskbookTarget = { source: 'builtin', id: LIBRARY[0].id };
const submission = (): CatalogSubmission => ({
  publicationId: ID,
  title: 'Сцена',
  description: '',
  payload: toDocumentState(createInitialState()),
});
function fixture() {
  const state = emptyMemoryCatalog();
  let time = new Date('2026-09-10T23:59:59.999Z');
  const now = () => time;
  const owner = new MemoryCatalogBackend(state, 'owner', undefined, undefined, now);
  const reader = new MemoryCatalogBackend(state, null, undefined, undefined, now);
  const other = new MemoryCatalogBackend(state, 'other', undefined, undefined, now);
  return {
    state,
    owner,
    reader,
    other,
    advance: () => {
      time = new Date(time.getTime() + 1);
    },
  };
}

it('uses server error codes for missing names and keeps canonical idempotent publication content', async () => {
  const { state, owner, reader, other } = fixture();
  const input = { ...submission(), title: ` ${'e\u0301'.repeat(160)} `, description: ' cafe\u0301 ' };
  await expect(owner.publish(input)).rejects.toMatchObject({ status: 409, code: 'profile-required' });
  await expect(reader.publish(input)).rejects.toMatchObject({ status: 401, code: 'unauthenticated' });
  expect(await owner.updateProfile('  Анна   Иванова  ')).toEqual({ publicName: 'Анна Иванова' });
  const parsedByServer = parseCatalogSubmission(input);
  const published = await owner.publish(input);
  expect(published).toMatchObject({ title: parsedByServer.title, description: parsedByServer.description });
  expect(await owner.publish({ ...input, title: parsedByServer.title, description: parsedByServer.description })).toEqual(published);
  await other.updateProfile('Другой автор');
  await expect(other.publish(input)).rejects.toMatchObject({ status: 409, code: 'publication-exists' });
  await owner.updateProfile('Новое имя');
  expect((await reader.getPublication(ID)).authorName).toBe('Новое имя');
  published.payload.scene.title = 'Mutation outside the model';
  expect(state.publications[ID].value.payload.scene.title).not.toBe('Mutation outside the model');
});

it('matches server publication refusals before mutating state', async () => {
  const { state, owner } = fixture();
  await owner.updateProfile('Учитель');
  const input = submission();
  for (const overrides of [
    { title: 'bad\nname' },
    { title: '😀'.repeat(161) },
    { description: '😀'.repeat(1201) },
    { description: 'bad\u0000text' },
    { payload: {} },
    { publicationId: 'bad' },
  ]) {
    const invalid = { ...input, ...overrides } as CatalogSubmission;
    let error: unknown;
    try {
      parseCatalogSubmission(invalid);
    } catch (caught) {
      error = caught;
    }
    expect(error).toBeDefined();
    const { status, code } = error as { status: number; code: string };
    await expect(owner.publish(invalid)).rejects.toMatchObject({ status, code });
  }
  const large = structuredClone(input);
  large.payload.scene.title = 'Ж'.repeat(600_000);
  await expect(owner.publish(large)).rejects.toMatchObject({ status: 413, code: 'payload-too-large' });
  expect(state.publications).toEqual({});
});

it('continues catalog pagination past an unlisted boundary and binds cursors to search and owner scope', async () => {
  const { owner, reader, other } = fixture();
  await owner.updateProfile('Учитель');
  const input = submission();
  for (let index = 0; index < 4; index += 1)
    await owner.publish({ ...input, publicationId: String(index).padStart(16, '0'), title: `cafe\u0301 ${index}` });
  const first = await reader.listCatalog({ q: 'café', limit: 2 });
  expect(first.publications).toHaveLength(2);
  expect(first.publications[0]).not.toHaveProperty('payload');
  await owner.setListed(first.publications[1].publicationId, false);
  const second = await reader.listCatalog({ q: 'café', limit: 2, cursor: first.nextCursor! });
  expect(second.publications).toHaveLength(2);
  expect(new Set([...first.publications, ...second.publications].map((entry) => entry.publicationId)).size).toBe(4);
  await expect(reader.listCatalog({ q: 'other', cursor: first.nextCursor! })).rejects.toMatchObject({ code: 'invalid-cursor' });
  await expect(owner.listOwnPublications({ q: 'café', cursor: first.nextCursor! })).rejects.toMatchObject({ code: 'invalid-cursor' });
  const own = await owner.listOwnPublications({ limit: 1 });
  await expect(other.listOwnPublications({ cursor: own.nextCursor! })).rejects.toMatchObject({ code: 'invalid-cursor' });
  for (const query of [
    { limit: 0 },
    { limit: 49 },
    { limit: 1.1 },
    { q: '\u0000' },
    { cursor: 'missing' },
    { taskKind: 'wrong' },
    { templateId: 'bad id' },
  ]) {
    await expect(reader.listCatalog(query as CatalogQuery)).rejects.toMatchObject({ status: 400, code: 'invalid-cursor' });
  }
});

it('rejects invalid social targets and vote values and keeps per-user votes replaceable', async () => {
  const { owner, reader } = fixture();
  await owner.updateProfile('Учитель');
  for (const invalid of [
    { source: 'scene', id: target.id },
    { source: 'publication', id: 'bad' },
    { source: 'publication', id: ID },
    { source: 'builtin', id: 'unknown' },
  ]) {
    await expect(reader.getDiscussion(invalid as TaskbookTarget)).rejects.toMatchObject({ status: 404, code: 'not-found' });
  }
  for (const value of [2, -2, 0.5, '1', null, true])
    await expect(owner.vote(target, value as TaskbookVote)).rejects.toMatchObject({ status: 400, code: 'invalid-discussion' });
  await Promise.all([owner.vote(target, 1), owner.vote(target, 1)]);
  expect((await reader.getDiscussion(target)).summary).toEqual({ likes: 1, dislikes: 0, commentCount: 0, myVote: 0 });
  expect(await owner.vote(target, -1)).toEqual({ likes: 0, dislikes: 1, commentCount: 0, myVote: -1 });
  expect(await owner.vote(target, 0)).toEqual({ likes: 0, dislikes: 0, commentCount: 0, myVote: 0 });
});

it('normalizes comments like the server, erases deleted text and refuses resurrected retries', async () => {
  const { state, owner, reader, other } = fixture();
  await owner.updateProfile('Учитель');
  const input = { commentId: COMMENT_ID, text: ' cafe\u0301\nзадача ' };
  expect((await owner.addComment(target, input)).text).toBe(parseComment(input).text);
  expect((await owner.addComment(target, { ...input, text: parseComment(input).text })).commentId).toBe(COMMENT_ID);
  for (const text of ['\u0000', '😀'.repeat(2001), 'bad\u200btext']) {
    await expect(owner.addComment(target, { commentId: '1234567890123456', text })).rejects.toMatchObject({
      status: 400,
      code: 'invalid-discussion',
    });
  }
  await expect(other.deleteComment(target, COMMENT_ID)).rejects.toMatchObject({ status: 404 });
  await owner.deleteComment(target, COMMENT_ID);
  await owner.deleteComment(target, COMMENT_ID);
  expect(state.comments[COMMENT_ID].value.text).toBe('');
  expect((await reader.getDiscussion(target)).summary.commentCount).toBe(0);
  await expect(owner.addComment(target, input)).rejects.toMatchObject({ status: 404, code: 'not-found' });
});

it('continues comment pagination after deleting the cursor row and rejects a cursor from another task', async () => {
  const { owner, reader } = fixture();
  await owner.updateProfile('Учитель');
  for (let index = 0; index < TASKBOOK_COMMENTS_PAGE_SIZE + 2; index += 1)
    await owner.addComment(target, { commentId: String(index).padStart(16, '0'), text: `Комментарий ${index}` });
  const first = await reader.getDiscussion(target);
  await owner.deleteComment(target, first.comments.at(-1)!.commentId);
  const second = await reader.getDiscussion(target, first.nextCursor!);
  expect(second.comments).toHaveLength(2);
  expect(second.nextCursor).toBeNull();
  expect(new Set([...first.comments, ...second.comments].map((entry) => entry.commentId)).size).toBe(TASKBOOK_COMMENTS_PAGE_SIZE + 2);
  await expect(reader.getDiscussion({ source: 'builtin', id: LIBRARY[1].id }, first.nextCursor!)).rejects.toMatchObject({
    code: 'invalid-cursor',
  });
});

it('deduplicates views by UTC day and publication, excludes the owner and saturates safely', async () => {
  const { state, owner, reader, advance } = fixture();
  await owner.updateProfile('Учитель');
  await owner.publish(submission());
  expect(await owner.recordView(ID, COMMENT_ID)).toEqual({ counted: false, views: 0 });
  expect(await reader.recordView(ID, COMMENT_ID)).toEqual({ counted: true, views: 1 });
  expect(await reader.recordView(ID, COMMENT_ID)).toEqual({ counted: false, views: 1 });
  advance();
  expect(await reader.recordView(ID, COMMENT_ID)).toEqual({ counted: true, views: 2 });
  await owner.setListed(ID, false);
  expect((await reader.getPublication(ID)).views).toBe(2);
  state.publications[ID].value.views = Number.MAX_SAFE_INTEGER;
  expect(await reader.recordView(ID, '1234567890123456')).toEqual({ counted: false, views: Number.MAX_SAFE_INTEGER });
});
