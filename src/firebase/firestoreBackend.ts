/**
 * Firestore как облачный бэкенд. Единственное место, знающее про `firebase/firestore`.
 *
 * Слой намеренно тонкий: вся логика обмена, очередь и разрешение расхождений живут в
 * `src/app/cloud.ts` и проверяются тестами без сети. Здесь только перевод оболочки
 * документа в запись Firestore и обратно.
 *
 * Документ хранится строкой JSON, а не вложенной картой. Firestore не поддерживает
 * массив внутри массива, а `scene.faces` — это именно список списков; кроме того,
 * строка исключает любые расхождения между тем, что проверил валидатор, и тем, что
 * доехало до базы. Поля, по которым идёт список сцен, вынесены рядом отдельно.
 */

import {
  collection,
  deleteDoc,
  doc,
  getDocFromServer,
  getDocsFromServer,
  query,
  serverTimestamp,
  setDoc,
  where,
  type Firestore,
} from 'firebase/firestore';
import type { CloudBackend, CloudDraftSnapshot, CloudSceneList } from '../app/cloud';
import type { DocumentEnvelope } from '../app/document';
import { DOCUMENT_FORMAT, DOCUMENT_VERSION, envelopeDocument } from '../app/document';
import { parseDocument } from '../app/persist';
import {
  isShareId,
  parseShareRecord,
  sortPublishedShares,
  type PublishedShare,
  type ShareFetchOutcome,
  type ShareRecord,
} from '../app/share';
import {
  checkedCloudDocumentId,
  checkedCloudPayload,
  checkedCloudRevision,
  checkedCloudShareId,
  checkedCloudTimestamp,
  checkedCloudTitle,
  isCloudRevision,
  isCloudTimestamp,
} from './firestoreSchema';

interface SceneRow {
  format: 'stereometry-envelope';
  version: 1;
  payloadFormat: typeof DOCUMENT_FORMAT;
  payloadVersion: typeof DOCUMENT_VERSION;
  documentId: string;
  revision: number;
  createdAt: string;
  updatedAt: string;
  source: string;
  title: string;
  /** Документ целиком, как JSON. */
  payload: string;
}

function toRow(envelope: DocumentEnvelope): SceneRow & { syncedAt: unknown } {
  return {
    format: 'stereometry-envelope',
    version: 1,
    payloadFormat: DOCUMENT_FORMAT,
    payloadVersion: DOCUMENT_VERSION,
    documentId: checkedCloudDocumentId(envelope.documentId),
    revision: checkedCloudRevision(envelope.revision),
    createdAt: checkedCloudTimestamp(envelope.createdAt, 'createdAt'),
    updatedAt: checkedCloudTimestamp(envelope.updatedAt, 'updatedAt'),
    source: envelope.source,
    title: checkedCloudTitle(envelope.title),
    payload: checkedCloudPayload(envelope.payload),
    // Время содержательного изменения принадлежит документу и приходит с устройства;
    // серверное время фиксирует приём и нужно для разбора инцидентов, не для сортировки.
    syncedAt: serverTimestamp(),
  };
}

function fromRow(raw: unknown, expectedDocumentId?: string): DocumentEnvelope | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const row = raw as Partial<SceneRow>;
  if (row.format !== 'stereometry-envelope' || row.version !== 1) return null;
  if (row.payloadFormat !== DOCUMENT_FORMAT || row.payloadVersion !== DOCUMENT_VERSION) return null;
  if (typeof row.documentId !== 'string' || (expectedDocumentId && row.documentId !== expectedDocumentId)) return null;
  if (!isCloudRevision(row.revision)) return null;
  if (!isCloudTimestamp(row.createdAt) || !isCloudTimestamp(row.updatedAt)) return null;
  if (typeof row.source !== 'string' || typeof row.title !== 'string') return null;
  if (typeof row.payload !== 'string') return null;
  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(row.payload);
  } catch {
    return null;
  }
  const parsed = parseDocument(parsedJson);
  if (!parsed.ok) return null;
  if (parsed.document.documentId !== row.documentId
    || parsed.document.revision !== row.revision
    || parsed.document.provenance.source !== row.source
    || parsed.document.scene.title !== row.title) return null;
  return envelopeDocument(parsed.document, { createdAt: row.createdAt }, row.updatedAt);
}

export class FirestoreBackend implements CloudBackend {
  constructor(private readonly db: Firestore, readonly accountId: string) {}

  private scenes() {
    return collection(this.db, 'users', this.accountId, 'scenes');
  }

  private draft() {
    return doc(this.db, 'users', this.accountId, 'draft', 'current');
  }

  private shares() {
    return collection(this.db, 'shares');
  }

  async putScene(envelope: DocumentEnvelope): Promise<void> {
    await setDoc(doc(this.scenes(), envelope.documentId), toRow(envelope));
  }

  async deleteScene(documentId: string): Promise<void> {
    await deleteDoc(doc(this.scenes(), documentId));
  }

  async listScenes(): Promise<CloudSceneList> {
    // Обычный getDocs вправе вернуть SDK-кэш при reconnect. Такой снимок нельзя
    // считать актуальным перед отправкой локальной очереди.
    const snapshot = await getDocsFromServer(this.scenes());
    const envelopes: DocumentEnvelope[] = [];
    const seenIds = new Set<string>();
    const unreadable: { documentId: string; raw?: unknown }[] = [];
    for (const item of snapshot.docs) {
      // Id пути остаётся свидетельством записи, даже если payload этой версии непонятен.
      seenIds.add(item.id);
      const raw = item.data();
      const envelope = fromRow(raw, item.id);
      if (envelope) envelopes.push(envelope);
      else unreadable.push({ documentId: item.id, raw });
    }
    return { documents: envelopes, seenIds, complete: true, unreadable };
  }

  async putDraft(envelope: DocumentEnvelope): Promise<void> {
    await setDoc(this.draft(), toRow(envelope));
  }

  async getDraft(): Promise<CloudDraftSnapshot> {
    const snapshot = await getDocFromServer(this.draft());
    if (!snapshot.exists()) return { document: null, seen: false, complete: true };
    const raw = snapshot.data();
    const document = fromRow(raw);
    return document
      ? { document, seen: true, complete: true }
      : { document: null, seen: true, complete: true, unreadable: raw };
  }

  async publishShare(record: ShareRecord): Promise<void> {
    // Клиентский SDK не имеет отдельного createDoc: setDoc новой случайной ссылки
    // является create, а повтор того же id сервер отклонит правилом update=false.
    const shareId = checkedCloudShareId(record.shareId);
    await setDoc(doc(this.shares(), shareId), {
      format: record.format,
      version: record.version,
      payloadFormat: DOCUMENT_FORMAT,
      payloadVersion: DOCUMENT_VERSION,
      shareId,
      createdAt: checkedCloudTimestamp(record.createdAt, 'createdAt'),
      title: checkedCloudTitle(record.title),
      payload: checkedCloudPayload(record.payload),
      owner: this.accountId,
      publishedAt: serverTimestamp(),
    });
  }

  async fetchShare(shareId: string): Promise<ShareFetchOutcome> {
    // Отозванная ссылка не должна продолжать открываться из SDK-кэша.
    const snapshot = await getDocFromServer(doc(this.shares(), shareId));
    if (!snapshot.exists()) return { kind: 'not-found' };
    const raw = snapshot.data() as Record<string, unknown>;
    if (raw.payloadFormat !== DOCUMENT_FORMAT || raw.payloadVersion !== DOCUMENT_VERSION || raw.shareId !== shareId) {
      return { kind: 'invalid' };
    }
    if (typeof raw.payload !== 'string' || !isCloudTimestamp(raw.createdAt)) return { kind: 'invalid' };
    let payload: unknown;
    try {
      payload = JSON.parse(raw.payload);
    } catch {
      return { kind: 'invalid' };
    }
    const record = parseShareRecord({ ...raw, payload });
    return record ? { kind: 'ready', record } : { kind: 'invalid' };
  }

  async listPublishedShares(): Promise<PublishedShare[]> {
    // Это ограничение является частью security-контракта: rules разрешают list
    // владельцу только когда запрос доказывает owner == request.auth.uid.
    const snapshot = await getDocsFromServer(query(this.shares(), where('owner', '==', this.accountId)));
    const publications: PublishedShare[] = [];
    for (const item of snapshot.docs) {
      const raw = item.data() as Record<string, unknown>;
      if (raw.owner !== this.accountId) continue;
      if (!isShareId(raw.shareId) || raw.shareId !== item.id) continue;
      if (typeof raw.title !== 'string' || !isCloudTimestamp(raw.createdAt)) continue;
      publications.push({ shareId: raw.shareId, title: raw.title, createdAt: raw.createdAt });
    }
    return sortPublishedShares(publications);
  }

  async deletePublishedShare(shareId: string): Promise<void> {
    await deleteDoc(doc(this.shares(), checkedCloudShareId(shareId)));
  }
}

/** Чтение общей ссылки не требует входа: страница может быть открыта кем угодно. */
export class FirestoreShareReader {
  constructor(private readonly db: Firestore) {}

  async fetchShare(shareId: string): Promise<ShareFetchOutcome> {
    return new FirestoreBackend(this.db, 'anonymous').fetchShare(shareId);
  }
}
