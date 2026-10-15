import {
  CATALOG_DESCRIPTION_MAX_LENGTH,
  CATALOG_PAGE_MAX_SIZE,
  CATALOG_PAGE_SIZE,
  CATALOG_TITLE_MAX_LENGTH,
  isPublicationId,
  type CatalogQuery,
} from '../../src/app/catalog';
import { CLOUD_PAYLOAD_MAX_BYTES, utf8ByteSize } from '../../src/app/cloudLimits';
import { publicationPayload } from '../../src/app/document';
import { parseDocument } from '../../src/app/persist';
import { TASK_SPECS } from '../../src/solve/types';
import { ApiError } from '../errors';
import { sha256 } from '../shares/shareRecord';

export function invalidPublication(): ApiError {
  return new ApiError(400, 'invalid-publication', 'Проверьте название и описание публикации.');
}

export function checkedPublicationId(id: unknown): string {
  if (!isPublicationId(id)) throw new ApiError(400, 'invalid-publication', 'Адрес публикации повреждён.');
  return id;
}

export function parseCatalogSubmission(body: unknown) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw invalidPublication();
  const raw = body as Record<string, unknown>;
  const publicationId = checkedPublicationId(raw.publicationId);
  if (typeof raw.title !== 'string' || typeof raw.description !== 'string') throw invalidPublication();
  const title = raw.title.normalize('NFC').trim();
  const description = raw.description.normalize('NFC').trim();
  if (
    !title ||
    [...title].length > CATALOG_TITLE_MAX_LENGTH ||
    [...description].length > CATALOG_DESCRIPTION_MAX_LENGTH ||
    /[\p{Cc}\p{Cf}]/u.test(title) ||
    /[\p{Cf}\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(description)
  )
    throw invalidPublication();
  const parsed = parseDocument(raw.payload);
  if (!parsed.ok)
    throw new ApiError(400, 'invalid-document', 'Содержимое задачи не читается этой версией площадки.', { details: parsed.errors });
  // A teacher's printing of their own class is not part of a task that others will open; the client leaves it out too.
  const published = publicationPayload(parsed.document);
  const payload = JSON.stringify(published);
  if (utf8ByteSize(payload) > CLOUD_PAYLOAD_MAX_BYTES) {
    throw new ApiError(413, 'payload-too-large', 'Задача слишком большая для публикации. Сохраните её в файл.');
  }
  return {
    publicationId,
    title,
    description,
    payload,
    payloadHash: sha256(payload),
    taskKind: published.taskKind,
    templateId: published.scene.template?.id ?? null,
  };
}

export type ParsedCatalogSubmission = ReturnType<typeof parseCatalogSubmission>;
export interface ParsedCatalogQuery {
  q: string;
  taskKind: string | null;
  templateId: string | null;
  limit: number;
  /**
   * Where the previous page stopped. `at` is the moment the list is ordered by — the
   * publication date in the shared taskbook and in the author's own list, the moment of
   * the mark in a list of favourites — so one cursor shape serves every ordering.
   */
  cursor: { at: string; publicationId: string } | null;
  fingerprint: string;
}

/**
 * `scope` joins the fingerprint so a cursor cannot be carried from one list into another:
 * the same query ordered by publication date and by mark date would otherwise hand out
 * positions that mean different things.
 */
export function parseCatalogQuery(raw: unknown, ownerId: string | null, scope: 'catalog' | 'favorites' = 'catalog'): ParsedCatalogQuery {
  const query = (raw ?? {}) as Record<keyof CatalogQuery, unknown>;
  const bad = () => new ApiError(400, 'invalid-cursor', 'Параметры списка изменились. Откройте его заново.');
  if (typeof query !== 'object' || Array.isArray(query)) throw bad();
  if (query.q !== undefined && (typeof query.q !== 'string' || [...query.q].length > 200 || /[\p{Cc}]/u.test(query.q))) throw bad();
  const q = (query.q as string | undefined)?.trim().normalize('NFC') ?? '';
  if (query.taskKind !== undefined && !TASK_SPECS.some((spec) => spec.kind === query.taskKind)) throw bad();
  if (query.templateId !== undefined && (typeof query.templateId !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(query.templateId)))
    throw bad();
  if (query.limit !== undefined && (typeof query.limit !== 'string' || !/^\d{1,2}$/.test(query.limit))) throw bad();
  const limit = query.limit === undefined ? CATALOG_PAGE_SIZE : Number(query.limit);
  if (limit < 1 || limit > CATALOG_PAGE_MAX_SIZE) throw bad();
  const taskKind = (query.taskKind as string | undefined) ?? null;
  const templateId = (query.templateId as string | undefined) ?? null;
  const fingerprint = sha256(JSON.stringify([scope, q, taskKind, templateId, ownerId])).toString('hex');
  let cursor: ParsedCatalogQuery['cursor'] = null;
  if (query.cursor !== undefined) {
    if (typeof query.cursor !== 'string' || query.cursor.length > 500 || !/^[A-Za-z0-9_-]+$/.test(query.cursor)) throw bad();
    try {
      const decoded: unknown = JSON.parse(Buffer.from(query.cursor, 'base64url').toString());
      if (
        !Array.isArray(decoded) ||
        decoded.length !== 3 ||
        typeof decoded[0] !== 'string' ||
        !Number.isFinite(Date.parse(decoded[0])) ||
        new Date(decoded[0]).toISOString() !== decoded[0] ||
        !isPublicationId(decoded[1]) ||
        decoded[2] !== fingerprint
      )
        throw bad();
      cursor = { at: decoded[0], publicationId: decoded[1] };
    } catch {
      throw bad();
    }
  }
  return { q, taskKind, templateId, limit, cursor, fingerprint };
}
