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
 * `#s=<base64>` — сцена целиком внутри адреса. Длинная, зато не требует ни сети, ни
 * аккаунта: единственная форма, доступная офлайн-сборке `dist/app.html`.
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

/** Длина адреса, после которой ссылку стоит считать неудобной для передачи. */
export const LONG_LINK_LIMIT = 8000;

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

/** Что за ссылка открыта. `null` — в адресе ссылки на сцену нет вовсе. */
export function readShare(hash: string): IncomingShare | null {
  const byId = /[#&]i=([A-Za-z0-9_-]+)/.exec(hash);
  if (byId) return { kind: 'id', shareId: byId[1] };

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
