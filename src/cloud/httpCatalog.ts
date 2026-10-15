import { appLocale } from '../i18n/locale';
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
  TaskbookTarget,
  TaskbookVote,
  SocialSummary,
  TaskbookComment,
  TaskbookDiscussion,
} from '../app/catalog';
import { isPublicationId, normalizePublicName } from '../app/catalog';
import { parseDocument } from '../app/persist';
import { TASK_SPECS } from '../solve/types';
import { CLOUD_API_BASE } from './config';
import { reportSignedOut } from '../auth/authService';

export class CatalogError extends Error {
  constructor(
    message: string,
    readonly status = 0,
    readonly code = 'unavailable',
  ) {
    super(message);
    this.name = 'CatalogError';
  }
}

function object(raw: unknown): Record<string, unknown> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw))
    throw new CatalogError(tr('Сервер вернул непонятный ответ. Повторите попытку.'));
  return raw as Record<string, unknown>;
}

function metadata(raw: unknown): CatalogPublication {
  const value = object(raw);
  if (
    !isPublicationId(value.publicationId) ||
    typeof value.title !== 'string' ||
    typeof value.description !== 'string' ||
    (value.authorName !== null && normalizePublicName(value.authorName) === null) ||
    typeof value.publishedAt !== 'string' ||
    !Number.isFinite(Date.parse(value.publishedAt)) ||
    !TASK_SPECS.some((spec) => spec.kind === value.taskKind) ||
    (value.templateId !== null && typeof value.templateId !== 'string') ||
    !Number.isSafeInteger(value.views) ||
    Number(value.views) < 0 ||
    (value.status !== 'published' && value.status !== 'withdrawn')
  ) {
    throw new CatalogError(tr('Не удалось прочитать публикацию. Повторите попытку.'));
  }
  return {
    publicationId: value.publicationId,
    title: value.title,
    description: value.description,
    authorName: value.authorName as string | null,
    publishedAt: value.publishedAt,
    taskKind: value.taskKind as CatalogPublication['taskKind'],
    templateId: value.templateId as string | null,
    views: Number(value.views),
    status: value.status,
  };
}

function detail(raw: unknown): CatalogDetail {
  const value = object(raw);
  const parsed = parseDocument(value.payload);
  if (!parsed.ok) throw new CatalogError(tr('Эта публикация не поддерживается данной версией площадки.'), 400, 'invalid-document');
  return { ...metadata(value), payload: parsed.document };
}

function profile(raw: unknown): PublicProfile {
  const value = object(raw);
  if (value.publicName !== null && normalizePublicName(value.publicName) === null) {
    throw new CatalogError(tr('Не удалось прочитать публичное имя. Повторите попытку.'));
  }
  return { publicName: value.publicName as string | null };
}

function page(raw: unknown): CatalogPage {
  const value = object(raw);
  if (!Array.isArray(value.publications) || (value.nextCursor !== null && typeof value.nextCursor !== 'string')) {
    throw new CatalogError(tr('Не удалось прочитать задачник. Повторите попытку.'));
  }
  return { publications: value.publications.map(metadata), nextCursor: value.nextCursor as string | null };
}

function queryString(query: CatalogQuery = {}): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) if (value !== undefined && value !== '') params.set(key, String(value));
  const encoded = params.toString();
  return encoded ? `?${encoded}` : '';
}

function summary(raw: unknown): SocialSummary {
  const value = object(raw);
  if (
    ![value.likes, value.dislikes, value.commentCount].every((n) => Number.isSafeInteger(n) && Number(n) >= 0) ||
    typeof value.myVote !== 'number' ||
    ![-1, 0, 1].includes(value.myVote)
  )
    throw new CatalogError(tr('Не удалось прочитать рейтинг задачи.'));
  return {
    likes: Number(value.likes),
    dislikes: Number(value.dislikes),
    commentCount: Number(value.commentCount),
    myVote: value.myVote as TaskbookVote,
  };
}

function comment(raw: unknown): TaskbookComment {
  const value = object(raw);
  if (
    !isPublicationId(value.commentId) ||
    typeof value.text !== 'string' ||
    typeof value.createdAt !== 'string' ||
    !Number.isFinite(Date.parse(value.createdAt)) ||
    typeof value.canDelete !== 'boolean' ||
    (value.authorName !== null && normalizePublicName(value.authorName) === null)
  ) {
    throw new CatalogError(tr('Не удалось прочитать комментарий.'));
  }
  return {
    commentId: value.commentId,
    text: value.text,
    createdAt: value.createdAt,
    authorName: value.authorName as string | null,
    canDelete: value.canDelete,
  };
}

function favorite(raw: unknown): FavoriteEntry {
  const value = object(raw);
  if (
    (value.source !== 'builtin' && value.source !== 'publication') ||
    typeof value.id !== 'string' ||
    !value.id ||
    value.id.length > 128 ||
    typeof value.addedAt !== 'string' ||
    !Number.isFinite(Date.parse(value.addedAt))
  ) {
    throw new CatalogError(tr('Не удалось прочитать избранное. Повторите попытку.'));
  }
  return { source: value.source, id: value.id, addedAt: value.addedAt };
}

function favoritePath(target: TaskbookTarget): string {
  return `/favorites/${target.source}/${encodeURIComponent(target.id)}`;
}

function discussionPath(target: TaskbookTarget): string {
  return `/discussion/${target.source}/${encodeURIComponent(target.id)}`;
}

/** A separate online boundary: catalog actions never join the document sync outbox. */
export class HttpCatalogBackend implements CatalogBackend {
  /**
   * The default sender wraps the global `fetch` rather than storing it. Called back as
   * `this.request(...)`, the bare native function arrives with the backend as its
   * receiver, and a browser refuses that: `TypeError: Illegal invocation` — thrown before
   * a request leaves the page, so the teacher is told the taskbook is unreachable while
   * the server is healthy. Node's `fetch` does not check the receiver, which is why only
   * a real browser ever showed it.
   */
  constructor(private readonly request: typeof fetch = (input, init) => fetch(input, init)) {}

  private async call(path: string, method = 'GET', body?: unknown): Promise<unknown> {
    let response: Response;
    try {
      response = await this.request(`${CLOUD_API_BASE}${path}`, {
        method,
        credentials: 'same-origin',
        cache: 'no-store',
        headers: {
          accept: 'application/json',
          'accept-language': appLocale(),
          ...(body === undefined ? {} : { 'content-type': 'application/json' }),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
    } catch {
      throw new CatalogError(tr('Не удалось связаться с задачником. Проверьте сеть и повторите попытку.'));
    }
    if (response.status === 204) return null;
    const raw: unknown = await response.json().catch(() => null);
    if (!response.ok) {
      const authenticated =
        path.startsWith('/profile') ||
        path.startsWith('/catalog/mine') ||
        path.startsWith('/favorites') ||
        path.startsWith('/catalog/favorites') ||
        (method !== 'GET' && !path.endsWith('/views'));
      if (response.status === 401 && authenticated) reportSignedOut();
      const error = raw && typeof raw === 'object' && 'error' in raw ? object(raw.error) : {};
      throw new CatalogError(
        typeof error.message === 'string' ? error.message : tr('Не удалось выполнить действие. Повторите попытку.'),
        response.status,
        typeof error.code === 'string' ? error.code : 'unavailable',
      );
    }
    return raw;
  }

  async getProfile(): Promise<PublicProfile> {
    return profile(await this.call('/profile'));
  }
  async updateProfile(publicName: string): Promise<PublicProfile> {
    return profile(await this.call('/profile', 'PUT', { publicName }));
  }
  async listCatalog(query?: CatalogQuery): Promise<CatalogPage> {
    return page(await this.call(`/catalog${queryString(query)}`));
  }
  async listOwnPublications(query?: CatalogQuery): Promise<CatalogPage> {
    return page(await this.call(`/catalog/mine${queryString(query)}`));
  }
  async publish(submission: CatalogSubmission): Promise<CatalogDetail> {
    return detail(await this.call('/catalog', 'POST', submission));
  }
  async getPublication(id: string): Promise<CatalogDetail> {
    return detail(await this.call(`/catalog/${encodeURIComponent(id)}`));
  }
  async setListed(id: string, listed: boolean): Promise<CatalogDetail> {
    return detail(await this.call(`/catalog/${encodeURIComponent(id)}/listing`, 'PUT', { listed }));
  }
  async recordView(id: string, token: string): Promise<CatalogViewResult> {
    const raw = object(await this.call(`/catalog/${encodeURIComponent(id)}/views`, 'POST', { token }));
    if (typeof raw.counted !== 'boolean' || !Number.isSafeInteger(raw.views) || Number(raw.views) < 0) {
      throw new CatalogError(tr('Не удалось обновить число просмотров.'));
    }
    return { counted: raw.counted, views: Number(raw.views) };
  }
  async listFavorites(): Promise<FavoriteEntry[]> {
    const raw = object(await this.call('/favorites'));
    if (!Array.isArray(raw.favorites)) throw new CatalogError(tr('Не удалось прочитать избранное. Повторите попытку.'));
    return raw.favorites.map(favorite);
  }
  async setFavorite(target: TaskbookTarget, marked: boolean): Promise<void> {
    await this.call(favoritePath(target), marked ? 'PUT' : 'DELETE');
  }
  async listFavoritePublications(query?: CatalogQuery): Promise<CatalogPage> {
    return page(await this.call(`/catalog/favorites${queryString(query)}`));
  }
  async getDiscussion(target: TaskbookTarget, cursor?: string): Promise<TaskbookDiscussion> {
    const raw = object(await this.call(`${discussionPath(target)}${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ''}`));
    if (!Array.isArray(raw.comments) || (raw.nextCursor !== null && typeof raw.nextCursor !== 'string')) {
      throw new CatalogError(tr('Не удалось прочитать обсуждение.'));
    }
    return { summary: summary(raw.summary), comments: raw.comments.map(comment), nextCursor: raw.nextCursor as string | null };
  }
  async vote(target: TaskbookTarget, value: TaskbookVote): Promise<SocialSummary> {
    return summary(await this.call(`${discussionPath(target)}/vote`, 'PUT', { value }));
  }
  async addComment(target: TaskbookTarget, input: { commentId: string; text: string }): Promise<TaskbookComment> {
    return comment(await this.call(`${discussionPath(target)}/comments`, 'POST', input));
  }
  async deleteComment(target: TaskbookTarget, commentId: string): Promise<void> {
    await this.call(`${discussionPath(target)}/comments/${encodeURIComponent(commentId)}`, 'DELETE');
  }
}
