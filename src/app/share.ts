import { tr } from '../i18n/messages';
/**
 * A link to a scene.
 *
 * Two forms, and both give the recipient an **independent copy**: whoever opens the link gets
 * their own document, which lives separately from then on. The author's edits do not travel into
 * someone else's copy, and the recipient spoils nothing on the author's side — otherwise a link
 * handed to a class would be a channel into the teacher's working files.
 *
 * `#i=<shareId>` — a link to a snapshot stored in the cloud. Short; suitable for a messenger and
 * for an address written on the board. The identifier is random and not equal to `documentId`:
 * it is publicly readable, while the address of a working document must not be given out.
 *
 * `#s=<base64>` — the whole scene inside the address. No cloud snapshot is needed for it, but
 * the address does not contain the application itself: the recipient still needs access to the
 * platform or an already open local build.
 */

import { parseDocument, type DocumentIssue } from './persist';
import type { DocumentState } from './document';

export interface ShareRecord {
  format: 'stereometry-share';
  version: 1;
  shareId: string;
  createdAt: string;
  /** The title at the time of publication — to show it before the document is loaded. */
  title: string;
  payload: DocumentState;
}

/** Enough data for the author's list of publications; the payload is not loaded into it. */
export interface PublishedShare {
  shareId: string;
  title: string;
  createdAt: string;
}

/** The Firestore query filters by owner, and the order is set here without a composite index. */
export function sortPublishedShares(shares: readonly PublishedShare[]): PublishedShare[] {
  return [...shares].sort((left, right) => right.createdAt.localeCompare(left.createdAt));
}

/** The address length beyond which a link should be considered inconvenient to pass on. */
export const LONG_LINK_LIMIT = 8000;
export const SHARE_ID_LENGTH = 16;
const SHARE_ID_PATTERN = new RegExp(`^[A-Za-z0-9_-]{${SHARE_ID_LENGTH}}$`);

/** The same external contract that the generator and the Firestore Rules apply. */
export function isShareId(value: unknown): value is string {
  return typeof value === 'string' && SHARE_ID_PATTERN.test(value);
}

export type ShareKind = 'id' | 'embedded';

/** Online can be chosen only when publishing is actually feasible right now. */
export function canPublishOnline(publisherAvailable: boolean, online: boolean): boolean {
  return publisherAvailable && online;
}

/** An unavailable online option cannot become a hidden default choice. */
export function chooseShareKind(requested: ShareKind, onlineAvailable: boolean): ShareKind {
  return requested === 'id' && !onlineAvailable ? 'embedded' : requested;
}

export function defaultShareKind(onlineAvailable: boolean): ShareKind {
  return chooseShareKind('id', onlineAvailable);
}

export type EmbeddedLinkAssessment =
  | { kind: 'ready'; length: number; limit: number }
  | { kind: 'too-long'; length: number; limit: number };

/** The check runs before the address becomes a ready result in the UI. */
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

/** A random unpredictable identifier: the record is readable by everyone who has the link. */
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

/** The result of reading a cloud snapshot does not confuse a missing record with a corrupted one. */
export type ShareFetchOutcome =
  | { kind: 'ready'; record: ShareRecord }
  | { kind: 'not-found' }
  | { kind: 'invalid' };

/** Explicit states of an incoming link. The network and the presence of a client are settled
 * before fetch. */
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

/** A loaded snapshot stays in the state if the local write failed. */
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

/** After the decision is made, the share hash must no longer re-import the task. */
export function consumeShareHash(
  target: Pick<Location, 'pathname' | 'search'> = location,
  navigation: Pick<History, 'replaceState'> = history,
): void {
  navigation.replaceState(null, '', `${target.pathname}${target.search}`);
}

/** Which link is open. `null` — the address has no scene link at all. */
export function readShare(hash: string): IncomingShare | null {
  const byId = /[#&]i=([^&]*)/.exec(hash);
  if (byId) {
    return isShareId(byId[1])
      ? { kind: 'id', shareId: byId[1] }
      : { kind: 'broken', errors: [{ path: 'shareId', message: tr("идентификатор онлайн-ссылки повреждён") }] };
  }

  const embedded = /[#&]s=([A-Za-z0-9_-]+)/.exec(hash);
  if (!embedded) return null;
  let raw: unknown;
  try {
    raw = JSON.parse(fromBase64Url(embedded[1]));
  } catch {
    return { kind: 'broken', errors: [{ path: '', message: tr("ссылка повреждена") }] };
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
