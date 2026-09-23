/**
 * Ссылка на сцену.
 *
 * Две формы, и обе дают получателю **независимую копию**: открывший ссылку получает
 * свой документ, который дальше живёт отдельно. Правки автора в чужую копию не
 * приезжают, а получатель ничего не портит у автора — иначе ссылка, отданную классу,
 * была бы каналом в рабочие файлы учителя.
 *
 * `#i=<shareId>` — ссылка на снимок, сохранённый в облаке. Короткая; годится для
 * мессенджера и для написанного на доске адреса. Идентификатор случайный и не равен
 * `documentId`: он публично читаем, а адрес рабочего документа выдавать наружу нельзя.
 *
 * `#s=<base64>` — сцена целиком внутри адреса. Облачный снимок для неё не нужен,
 * но сам адрес не содержит приложение: получателю всё равно нужен доступ к площадке
 * или уже открытая локальная сборка.
 */

import { parseDocument, type DocumentIssue } from './persist';
import type { DocumentState } from './document';

export interface ShareRecord {
  format: 'stereometry-share';
  version: 1;
  shareId: string;
  createdAt: string;
  /** Название на момент публикации — чтобы показать его до загрузки документа. */
  title: string;
  payload: DocumentState;
}

/** Достаточные данные для списка публикаций автора; payload туда не загружается. */
export interface PublishedShare {
  shareId: string;
  title: string;
  createdAt: string;
}

/** Firestore-запрос фильтрует владельца, а порядок задаём здесь без composite index. */
export function sortPublishedShares(shares: readonly PublishedShare[]): PublishedShare[] {
  return [...shares].sort((left, right) => right.createdAt.localeCompare(left.createdAt));
}

/** Длина адреса, после которой ссылку стоит считать неудобной для передачи. */
export const LONG_LINK_LIMIT = 8000;
export const SHARE_ID_LENGTH = 16;
const SHARE_ID_PATTERN = new RegExp(`^[A-Za-z0-9_-]{${SHARE_ID_LENGTH}}$`);

/** Тот же внешний контракт, который применяют генератор и Firestore Rules. */
export function isShareId(value: unknown): value is string {
  return typeof value === 'string' && SHARE_ID_PATTERN.test(value);
}

export type ShareKind = 'id' | 'embedded';

/** Онлайн можно выбирать только когда публикация действительно выполнима сейчас. */
export function canPublishOnline(publisherAvailable: boolean, online: boolean): boolean {
  return publisherAvailable && online;
}

/** Недоступный онлайн-вариант не может стать скрытым выбором по умолчанию. */
export function chooseShareKind(requested: ShareKind, onlineAvailable: boolean): ShareKind {
  return requested === 'id' && !onlineAvailable ? 'embedded' : requested;
}

export function defaultShareKind(onlineAvailable: boolean): ShareKind {
  return chooseShareKind('id', onlineAvailable);
}

export type EmbeddedLinkAssessment =
  | { kind: 'ready'; length: number; limit: number }
  | { kind: 'too-long'; length: number; limit: number };

/** Проверка выполняется до того, как адрес становится готовым результатом в UI. */
export function assessEmbeddedLink(url: string, limit: number): EmbeddedLinkAssessment {
  const length = url.length;
  return { kind: length > limit ? 'too-long' : 'ready', length, limit };
}

function toBase64Url(value: string): string {
  const bytes = new TextEncoder().encode(value);
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(value: string): string {
  const normalized = value.replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

/** Случайный непредсказуемый идентификатор: запись читается всеми, у кого есть ссылка. */
export function createShareId(): string {
  const bytes = new Uint8Array(12);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i += 1) bytes[i] = Math.floor(Math.random() * 256);
  }
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function shareRecord(document: DocumentState, title: string, shareId = createShareId()): ShareRecord {
  return {
    format: 'stereometry-share',
    version: 1,
    shareId,
    createdAt: new Date().toISOString(),
    title,
    payload: document,
  };
}

function base(): string {
  return `${location.origin}${location.pathname}`;
}

export function shareUrlById(shareId: string): string {
  return `${base()}#i=${shareId}`;
}

export function shareUrlEmbedded(document: DocumentState): string {
  return `${base()}#s=${toBase64Url(JSON.stringify(document))}`;
}

export type IncomingShare =
  | { kind: 'id'; shareId: string }
  | { kind: 'embedded'; document: DocumentState }
  | { kind: 'broken'; errors: DocumentIssue[] };

/** Результат чтения облачного снимка не смешивает отсутствие записи с её порчей. */
export type ShareFetchOutcome =
  | { kind: 'ready'; record: ShareRecord }
  | { kind: 'not-found' }
  | { kind: 'invalid' };

/** Явные состояния входящей ссылки. Сеть и наличие клиента решаются до fetch. */
export type IncomingShareState =
  | { kind: 'idle' }
  | { kind: 'loading'; shareId: string }
  | { kind: 'unavailable-client'; shareId: string }
  | { kind: 'offline'; shareId: string }
  | { kind: 'temporary-error'; shareId: string }
  | { kind: 'not-found'; shareId: string }
  | { kind: 'invalid'; shareId?: string; errors?: DocumentIssue[] }
  | { kind: 'apply-error'; document: DocumentState; title: string }
  | { kind: 'ready'; document: DocumentState; title: string };

export function initialIncomingShareState(incoming: IncomingShare | null): IncomingShareState {
  if (!incoming) return { kind: 'idle' };
  if (incoming.kind === 'broken') return { kind: 'invalid', errors: incoming.errors };
  if (incoming.kind === 'embedded') {
    return { kind: 'ready', document: incoming.document, title: incoming.document.scene.title };
  }
  return { kind: 'loading', shareId: incoming.shareId };
}

export function stateFromShareFetch(shareId: string, outcome: ShareFetchOutcome): IncomingShareState {
  if (outcome.kind === 'not-found') return { kind: 'not-found', shareId };
  if (outcome.kind === 'invalid') return { kind: 'invalid', shareId };
  return { kind: 'ready', document: outcome.record.payload, title: outcome.record.title };
}

/** Загруженный снимок сохраняется в состоянии, если локальная запись не удалась. */
export function stateFromShareApplyFailure(document: DocumentState, title: string): IncomingShareState {
  return { kind: 'apply-error', document, title };
}

/**
 * Whether the board holds work that must not be replaced behind the teacher's back.
 *
 * Anything that did not start as a fresh board is work: a task, a file, a link, a saved or
 * recovered lesson. A fresh board becomes work once its content — the figure, the task and
 * its data, the statement, the scale — changes. Looking at it does not: presentation
 * preparation bumps the revision too, so the revision alone cannot tell the two apart, and
 * `pristineRevision` (`AppState.pristineRevision`) is the revision up to which only that
 * preparation has changed. `null` means changed or unknown, and the answer is then «work»:
 * this question guards replacements that would otherwise skip «Восстановление».
 */
export function isMeaningfulDocument(document: DocumentState, pristineRevision: number | null): boolean {
  if (document.provenance.source !== 'new') return true;
  return document.revision > 1 && document.revision !== pristineRevision;
}

/** После принятого решения share hash больше не должен повторно импортировать задачу. */
export function consumeShareHash(
  target: Pick<Location, 'pathname' | 'search'> = location,
  navigation: Pick<History, 'replaceState'> = history,
): void {
  navigation.replaceState(null, '', `${target.pathname}${target.search}`);
}

/** Что за ссылка открыта. `null` — в адресе ссылки на сцену нет вовсе. */
export function readShare(hash: string): IncomingShare | null {
  const byId = /[#&]i=([^&]*)/.exec(hash);
  if (byId) {
    return isShareId(byId[1])
      ? { kind: 'id', shareId: byId[1] }
      : { kind: 'broken', errors: [{ path: 'shareId', message: 'идентификатор онлайн-ссылки повреждён' }] };
  }

  const embedded = /[#&]s=([A-Za-z0-9_-]+)/.exec(hash);
  if (!embedded) return null;
  let raw: unknown;
  try {
    raw = JSON.parse(fromBase64Url(embedded[1]));
  } catch {
    return { kind: 'broken', errors: [{ path: '', message: 'ссылка повреждена' }] };
  }
  const parsed = parseDocument(raw);
  return parsed.ok ? { kind: 'embedded', document: parsed.document } : { kind: 'broken', errors: parsed.errors };
}

export function hasShareLink(hash: string): boolean {
  return /[#&][si]=/.test(hash);
}

export function parseShareRecord(raw: unknown): ShareRecord | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const record = raw as Record<string, unknown>;
  if (record.format !== 'stereometry-share' || record.version !== 1) return null;
  if (typeof record.shareId !== 'string' || record.shareId === '') return null;
  const parsed = parseDocument(record.payload);
  if (!parsed.ok) return null;
  return {
    format: 'stereometry-share',
    version: 1,
    shareId: record.shareId,
    createdAt: typeof record.createdAt === 'string' ? record.createdAt : new Date().toISOString(),
    title: typeof record.title === 'string' ? record.title : '',
    payload: parsed.document,
  };
}
