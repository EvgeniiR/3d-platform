import { tr } from '../i18n/messages';
import type {
  CatalogBackend,
  CatalogDetail,
  CatalogPage,
  CatalogPublication,
  CatalogQuery,
  CatalogSubmission,
  CatalogViewResult,
  FavoriteEntry,
  PublicProfile,
  SocialSummary,
  TaskbookComment,
  TaskbookDiscussion,
  TaskbookTarget,
  TaskbookVote,
} from '../app/catalog';
import { FAVORITES_LIMIT } from '../app/favorites';
import {
  CATALOG_PAGE_MAX_SIZE,
  CATALOG_PAGE_SIZE,
  CATALOG_TITLE_MAX_LENGTH,
  CATALOG_DESCRIPTION_MAX_LENGTH,
  TASKBOOK_COMMENT_MAX_LENGTH,
  TASKBOOK_COMMENTS_PAGE_SIZE,
  isPublicationId,
  normalizePublicName,
} from '../app/catalog';
import { CLOUD_PAYLOAD_MAX_BYTES, utf8ByteSize } from '../app/cloudLimits';
import { publicationPayload } from '../app/document';
import { parseDocument } from '../app/persist';
import { TASK_SPECS } from '../solve/types';
import { LIBRARY } from '../tasks/library';
import { CatalogError } from '../cloud/httpCatalog';

type StoredPublication = { owner: string; value: CatalogDetail };
type StoredComment = { owner: string; target: string; value: TaskbookComment; deleted: boolean };
export interface MemoryCatalogState {
  profiles: Record<string, string>;
  publications: Record<string, StoredPublication>;
  votes: Record<string, Record<string, TaskbookVote>>;
  comments: Record<string, StoredComment>;
  views: Record<string, true>;
  /** Owner, then taskbook address, then the moment of the mark. Private to that owner. */
  favorites: Record<string, Record<string, string>>;
}
export function emptyMemoryCatalog(): MemoryCatalogState {
  return { profiles: {}, publications: {}, votes: {}, comments: {}, views: {}, favorites: {} };
}

const invalidCursor = () => new CatalogError(tr('Параметры списка изменились. Откройте его заново.'), 400, 'invalid-cursor');
const invalidPublication = () => new CatalogError(tr('Проверьте название и описание публикации.'), 400, 'invalid-publication');
const invalidDiscussion = () => new CatalogError(tr('Проверьте текст комментария или оценку задачи.'), 400, 'invalid-discussion');
const discussionNotFound = () => new CatalogError(tr('Такой задачи или комментария нет в задачнике.'), 404, 'not-found');
const invalidMultiline = /[\p{Cf}\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u;
const compare = (left: string, right: string) => (left < right ? -1 : left > right ? 1 : 0);

/** Opaque fixture cursors bind the ordering position to its query and namespace. */
function encodeCursor(date: string, id: string, binding: string): string {
  const bytes = new TextEncoder().encode(JSON.stringify([date, id, binding]));
  return btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}
function decodeCursor(raw: string | undefined, binding: string): [string, string] | null {
  if (raw === undefined) return null;
  if (typeof raw !== 'string' || raw.length > 4096 || !/^[A-Za-z0-9_-]+$/.test(raw)) throw invalidCursor();
  try {
    const encoded = raw.replace(/-/g, '+').replace(/_/g, '/');
    const binary = atob(encoded + '='.repeat((4 - (encoded.length % 4)) % 4));
    const decoded: unknown = JSON.parse(new TextDecoder().decode(Uint8Array.from(binary, (character) => character.charCodeAt(0))));
    if (
      !Array.isArray(decoded) ||
      decoded.length !== 3 ||
      typeof decoded[0] !== 'string' ||
      !Number.isFinite(Date.parse(decoded[0])) ||
      new Date(decoded[0]).toISOString() !== decoded[0] ||
      !isPublicationId(decoded[1]) ||
      decoded[2] !== binding
    )
      throw invalidCursor();
    return [decoded[0], decoded[1]];
  } catch {
    throw invalidCursor();
  }
}
function afterCursor(date: string, id: string, cursor: [string, string] | null): boolean {
  return !cursor || compare(date, cursor[0]) < 0 || (date === cursor[0] && compare(id, cursor[1]) < 0);
}

/** Test-only online model. Rate limiting and scheduled maintenance remain server tests. */
export class MemoryCatalogBackend implements CatalogBackend {
  constructor(
    private readonly state: MemoryCatalogState,
    private readonly uid: string | null,
    private readonly changed: () => void = () => {},
    private readonly before: () => void = () => {},
    private readonly now: () => Date = () => new Date(),
  ) {}
  private owner(): string {
    this.before();
    if (!this.uid) throw new CatalogError(tr('Войдите в аккаунт, чтобы выполнить действие.'), 401, 'unauthenticated');
    return this.uid;
  }
  private requireName(owner: string): void {
    if (!this.state.profiles[owner])
      throw new CatalogError(
        tr('Укажите публичное имя в профиле. Оно будет подписью ко всем вашим публикациям и комментариям.'),
        409,
        'profile-required',
      );
  }
  private stored(id: string): StoredPublication {
    this.before();
    if (!isPublicationId(id)) throw new CatalogError(tr('Адрес публикации повреждён.'), 400, 'invalid-publication');
    const stored = this.state.publications[id];
    if (!stored) throw new CatalogError(tr('Такой публикации нет в задачнике.'), 404, 'not-found');
    return stored;
  }
  private detail(stored: StoredPublication): CatalogDetail {
    return structuredClone({ ...stored.value, authorName: this.state.profiles[stored.owner] ?? null });
  }
  async getProfile(): Promise<PublicProfile> {
    return { publicName: this.state.profiles[this.owner()] ?? null };
  }
  async updateProfile(raw: string): Promise<PublicProfile> {
    const owner = this.owner();
    const publicName = normalizePublicName(raw);
    if (!publicName)
      throw new CatalogError(tr('Введите имя или псевдоним: от 2 до 80 символов без управляющих знаков.'), 400, 'invalid-public-name');
    this.state.profiles[owner] = publicName;
    this.changed();
    return { publicName };
  }
  /** One contract for every list: the shared taskbook, an author's own, and the marked. */
  private checkedQuery(query: CatalogQuery): string {
    if (
      !query ||
      typeof query !== 'object' ||
      Array.isArray(query) ||
      (query.q !== undefined && (typeof query.q !== 'string' || [...query.q].length > 200 || /[\p{Cc}]/u.test(query.q))) ||
      (query.taskKind !== undefined && !TASK_SPECS.some((spec) => spec.kind === query.taskKind)) ||
      (query.templateId !== undefined && (typeof query.templateId !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(query.templateId))) ||
      (query.limit !== undefined && (!Number.isInteger(query.limit) || query.limit < 1 || query.limit > CATALOG_PAGE_MAX_SIZE))
    )
      throw invalidCursor();
    return query.q?.trim().normalize('NFC') ?? '';
  }
  private matches(item: CatalogPublication, query: CatalogQuery, search: string): boolean {
    return (
      (!query.taskKind || item.taskKind === query.taskKind) &&
      (!query.templateId || item.templateId === query.templateId) &&
      (!search || `${item.title} ${item.description} ${item.authorName ?? ''}`.toLowerCase().includes(search))
    );
  }
  private list(query: CatalogQuery, own: boolean): CatalogPage {
    this.before();
    const owner = own ? this.owner() : null;
    const q = this.checkedQuery(query);
    const binding = JSON.stringify(['catalog', q, query.taskKind ?? null, query.templateId ?? null, owner]);
    const cursor = decodeCursor(query.cursor, binding);
    const search = q.toLowerCase();
    const values = Object.values(this.state.publications)
      .filter((stored) => (own ? stored.owner === owner : stored.value.status === 'published'))
      .map((stored) => this.detail(stored))
      .filter((item) => this.matches(item, query, search) && afterCursor(item.publishedAt, item.publicationId, cursor))
      .sort((a, b) => compare(b.publishedAt, a.publishedAt) || compare(b.publicationId, a.publicationId));
    const limit = query.limit ?? CATALOG_PAGE_SIZE;
    const items = values.slice(0, limit);
    const last = items.at(-1);
    return {
      publications: items.map(({ payload: _payload, ...item }) => item),
      nextCursor: values.length > limit && last ? encodeCursor(last.publishedAt, last.publicationId, binding) : null,
    };
  }
  async listCatalog(query: CatalogQuery = {}): Promise<CatalogPage> {
    return this.list(query, false);
  }
  async listOwnPublications(query: CatalogQuery = {}): Promise<CatalogPage> {
    return this.list(query, true);
  }
  async publish(input: CatalogSubmission): Promise<CatalogDetail> {
    const owner = this.owner();
    if (
      !input ||
      typeof input !== 'object' ||
      !isPublicationId(input.publicationId) ||
      typeof input.title !== 'string' ||
      typeof input.description !== 'string'
    )
      throw invalidPublication();
    const title = input.title.normalize('NFC').trim();
    const description = input.description.normalize('NFC').trim();
    if (
      !title ||
      [...title].length > CATALOG_TITLE_MAX_LENGTH ||
      [...description].length > CATALOG_DESCRIPTION_MAX_LENGTH ||
      /[\p{Cc}\p{Cf}]/u.test(title) ||
      invalidMultiline.test(description)
    )
      throw invalidPublication();
    const parsed = parseDocument(input.payload);
    if (!parsed.ok) throw new CatalogError(tr('Содержимое задачи не читается этой версией площадки.'), 400, 'invalid-document');
    const published = publicationPayload(parsed.document);
    if (utf8ByteSize(JSON.stringify(published)) > CLOUD_PAYLOAD_MAX_BYTES) {
      throw new CatalogError(tr('Задача слишком большая для публикации. Сохраните её в файл.'), 413, 'payload-too-large');
    }
    this.requireName(owner);
    const existing = this.state.publications[input.publicationId];
    if (existing) {
      if (
        existing.owner !== owner ||
        existing.value.title !== title ||
        existing.value.description !== description ||
        JSON.stringify(existing.value.payload) !== JSON.stringify(parsed.document)
      ) {
        throw new CatalogError(tr('Адрес уже занят другой публикацией. Повторите публикацию с новым адресом.'), 409, 'publication-exists');
      }
      return this.detail(existing);
    }
    const stored: StoredPublication = {
      owner,
      value: {
        publicationId: input.publicationId,
        title,
        description,
        authorName: this.state.profiles[owner],
        publishedAt: this.now().toISOString(),
        views: 0,
        status: 'published',
        payload: published,
        taskKind: published.taskKind,
        templateId: published.scene.template?.id ?? null,
      },
    };
    this.state.publications[input.publicationId] = stored;
    this.changed();
    return this.detail(stored);
  }
  async getPublication(id: string): Promise<CatalogDetail> {
    return this.detail(this.stored(id));
  }
  async setListed(id: string, listed: boolean): Promise<CatalogDetail> {
    const owner = this.owner();
    if (typeof listed !== 'boolean') throw invalidPublication();
    const stored = this.stored(id);
    if (stored.owner !== owner) throw new CatalogError(tr('Такой публикации нет в задачнике.'), 404, 'not-found');
    stored.value.status = listed ? 'published' : 'withdrawn';
    this.changed();
    return this.detail(stored);
  }
  async recordView(id: string, token: string): Promise<CatalogViewResult> {
    if (!isPublicationId(id) || !isPublicationId(token))
      throw new CatalogError(tr('Не удалось подтвердить просмотр задачи.'), 400, 'invalid-publication');
    const stored = this.stored(id);
    const key = `${id}:${this.now().toISOString().slice(0, 10)}:${token}`;
    const accepted = this.uid !== stored.owner && !this.state.views[key];
    const counted = accepted && stored.value.views < Number.MAX_SAFE_INTEGER;
    if (accepted) {
      this.state.views[key] = true;
      stored.value.views = Math.min(Number.MAX_SAFE_INTEGER, stored.value.views + 1);
      this.changed();
    }
    return { counted, views: stored.value.views };
  }
  private marks(owner: string): Record<string, string> {
    return (this.state.favorites[owner] ??= {});
  }
  async listFavorites(): Promise<FavoriteEntry[]> {
    const owner = this.owner();
    return Object.entries(this.marks(owner))
      .map(([key, addedAt]) => ({
        source: key.slice(0, key.indexOf(':')) as FavoriteEntry['source'],
        id: key.slice(key.indexOf(':') + 1),
        addedAt,
      }))
      .sort((a, b) => compare(b.addedAt, a.addedAt) || compare(b.id, a.id))
      .slice(0, FAVORITES_LIMIT);
  }
  async setFavorite(target: TaskbookTarget, marked: boolean): Promise<void> {
    const owner = this.owner();
    const marks = this.marks(owner);
    if (!marked) {
      // Removal accepts an address this build no longer knows, as the server does.
      this.before();
      if (
        !target ||
        (target.source !== 'builtin' && target.source !== 'publication') ||
        typeof target.id !== 'string' ||
        !target.id ||
        target.id.length > 128
      )
        throw invalidDiscussion();
      delete marks[`${target.source}:${target.id}`];
      this.changed();
      return;
    }
    const key = this.target(target);
    if (marks[key]) return;
    if (Object.keys(marks).length >= FAVORITES_LIMIT) {
      throw new CatalogError(
        tr('В избранном уже {{0}} задач. Снимите отметку с ненужных, чтобы добавить новые.', [FAVORITES_LIMIT]),
        409,
        'favorites-limit',
      );
    }
    marks[key] = this.now().toISOString();
    this.changed();
  }
  async listFavoritePublications(query: CatalogQuery = {}): Promise<CatalogPage> {
    const owner = this.owner();
    const q = this.checkedQuery(query);
    const binding = JSON.stringify(['favorites', q, query.taskKind ?? null, query.templateId ?? null, owner]);
    const cursor = decodeCursor(query.cursor, binding);
    const search = q.toLowerCase();
    const marks = this.marks(owner);
    const values = Object.values(this.state.publications)
      .map((stored) => ({ item: this.detail(stored), addedAt: marks[`publication:${stored.value.publicationId}`] }))
      .filter(
        ({ item, addedAt }) =>
          addedAt !== undefined && this.matches(item, query, search) && afterCursor(addedAt, item.publicationId, cursor),
      )
      .sort((a, b) => compare(b.addedAt, a.addedAt) || compare(b.item.publicationId, a.item.publicationId));
    const limit = query.limit ?? CATALOG_PAGE_SIZE;
    const rows = values.slice(0, limit);
    const last = rows.at(-1);
    return {
      publications: rows.map(({ item: { payload: _payload, ...item } }) => item),
      nextCursor: values.length > limit && last ? encodeCursor(last.addedAt, last.item.publicationId, binding) : null,
    };
  }
  private target(target: TaskbookTarget): string {
    this.before();
    if (!target || typeof target !== 'object') throw discussionNotFound();
    if (target.source === 'publication') {
      if (!isPublicationId(target.id) || !this.state.publications[target.id]) throw discussionNotFound();
    } else if (target.source !== 'builtin' || !LIBRARY.some((task) => task.id === target.id)) throw discussionNotFound();
    return `${target.source}:${target.id}`;
  }
  private summary(key: string): SocialSummary {
    const votes = Object.values(this.state.votes[key] ?? {});
    return {
      likes: votes.filter((value) => value === 1).length,
      dislikes: votes.filter((value) => value === -1).length,
      myVote: this.uid ? (this.state.votes[key]?.[this.uid] ?? 0) : 0,
      commentCount: Object.values(this.state.comments).filter((item) => item.target === key && !item.deleted).length,
    };
  }
  private comment(item: StoredComment): TaskbookComment {
    return { ...item.value, authorName: this.state.profiles[item.owner] ?? null, canDelete: this.uid === item.owner };
  }
  async getDiscussion(target: TaskbookTarget, rawCursor?: string): Promise<TaskbookDiscussion> {
    const key = this.target(target);
    const binding = `discussion:${key}`;
    const cursor = decodeCursor(rawCursor, binding);
    const comments = Object.values(this.state.comments)
      .filter((item) => item.target === key && !item.deleted)
      .map((item) => this.comment(item))
      .filter((item) => afterCursor(item.createdAt, item.commentId, cursor))
      .sort((a, b) => compare(b.createdAt, a.createdAt) || compare(b.commentId, a.commentId));
    const items = comments.slice(0, TASKBOOK_COMMENTS_PAGE_SIZE);
    const last = items.at(-1);
    return {
      summary: this.summary(key),
      comments: items,
      nextCursor: comments.length > items.length && last ? encodeCursor(last.createdAt, last.commentId, binding) : null,
    };
  }
  async vote(target: TaskbookTarget, value: TaskbookVote): Promise<SocialSummary> {
    const owner = this.owner();
    const key = this.target(target);
    if (value !== -1 && value !== 0 && value !== 1) throw invalidDiscussion();
    this.requireName(owner);
    const votes = (this.state.votes[key] ??= {});
    if (value === 0) delete votes[owner];
    else votes[owner] = value;
    this.changed();
    return this.summary(key);
  }
  async addComment(target: TaskbookTarget, input: { commentId: string; text: string }): Promise<TaskbookComment> {
    const owner = this.owner();
    const key = this.target(target);
    if (!input || !isPublicationId(input.commentId) || typeof input.text !== 'string') throw invalidDiscussion();
    const text = input.text.normalize('NFC').trim();
    if (!text || [...text].length > TASKBOOK_COMMENT_MAX_LENGTH || invalidMultiline.test(text)) throw invalidDiscussion();
    this.requireName(owner);
    const existing = this.state.comments[input.commentId];
    if (existing) {
      if (existing.deleted) throw discussionNotFound();
      if (existing.owner !== owner || existing.target !== key || existing.value.text !== text) {
        throw new CatalogError(
          tr('Этот комментарий уже отправлен с другим содержимым. Отправьте новый комментарий.'),
          409,
          'comment-exists',
        );
      }
      return this.comment(existing);
    }
    const item: StoredComment = {
      owner,
      target: key,
      deleted: false,
      value: {
        commentId: input.commentId,
        text,
        authorName: this.state.profiles[owner],
        createdAt: this.now().toISOString(),
        canDelete: true,
      },
    };
    this.state.comments[input.commentId] = item;
    this.changed();
    return this.comment(item);
  }
  async deleteComment(target: TaskbookTarget, commentId: string): Promise<void> {
    const owner = this.owner();
    const key = this.target(target);
    if (!isPublicationId(commentId)) throw invalidDiscussion();
    const item = this.state.comments[commentId];
    if (!item || item.target !== key || item.owner !== owner) throw discussionNotFound();
    item.deleted = true;
    item.value.text = '';
    this.changed();
  }
}
