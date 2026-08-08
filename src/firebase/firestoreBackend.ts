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
  getDoc,
  getDocs,
  serverTimestamp,
  setDoc,
  type Firestore,
} from 'firebase/firestore';
import type { CloudBackend } from '../app/cloud';
import type { DocumentEnvelope } from '../app/document';
import { envelopeDocument } from '../app/document';
import { parseDocument } from '../app/persist';
import { parseShareRecord, type ShareRecord } from '../app/share';

interface SceneRow {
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
    documentId: envelope.documentId,
    revision: envelope.revision,
    createdAt: envelope.createdAt,
    updatedAt: envelope.updatedAt,
    source: envelope.source,
    title: envelope.title,
    payload: JSON.stringify(envelope.payload),
    // Время содержательного изменения принадлежит документу и приходит с устройства;
    // серверное время фиксирует приём и нужно для разбора инцидентов, не для сортировки.
    syncedAt: serverTimestamp(),
  };
}

function fromRow(raw: unknown): DocumentEnvelope | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const row = raw as Partial<SceneRow>;
  if (typeof row.payload !== 'string') return null;
  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(row.payload);
  } catch {
    return null;
  }
  const parsed = parseDocument(parsedJson);
  if (!parsed.ok) return null;
  const createdAt = typeof row.createdAt === 'string' ? row.createdAt : new Date().toISOString();
  const updatedAt = typeof row.updatedAt === 'string' ? row.updatedAt : createdAt;
  return envelopeDocument(parsed.document, { createdAt }, updatedAt);
}

export class FirestoreBackend implements CloudBackend {
  constructor(private readonly db: Firestore, readonly accountId: string) {}

  private scenes() {
    return collection(this.db, 'users', this.accountId, 'scenes');
  }

  async putScene(envelope: DocumentEnvelope): Promise<void> {
    await setDoc(doc(this.scenes(), envelope.documentId), toRow(envelope));
  }

  async deleteScene(documentId: string): Promise<void> {
    await deleteDoc(doc(this.scenes(), documentId));
  }

  async listScenes(): Promise<DocumentEnvelope[]> {
    const snapshot = await getDocs(this.scenes());
    const envelopes: DocumentEnvelope[] = [];
    for (const item of snapshot.docs) {
      const envelope = fromRow(item.data());
      // Запись, которую эта версия прочитать не может, пропускаем молча: удалять
      // чужую работу нельзя, а показать её здесь всё равно нечем.
      if (envelope) envelopes.push(envelope);
    }
    return envelopes;
  }

  async publishShare(record: ShareRecord): Promise<void> {
    await setDoc(doc(collection(this.db, 'shares'), record.shareId), {
      format: record.format,
      version: record.version,
      shareId: record.shareId,
      createdAt: record.createdAt,
      title: record.title,
      payload: JSON.stringify(record.payload),
      owner: this.accountId,
      publishedAt: serverTimestamp(),
    });
  }

  async fetchShare(shareId: string): Promise<ShareRecord | null> {
    const snapshot = await getDoc(doc(collection(this.db, 'shares'), shareId));
    if (!snapshot.exists()) return null;
    const raw = snapshot.data() as Record<string, unknown>;
    if (typeof raw.payload !== 'string') return null;
    let payload: unknown;
    try {
      payload = JSON.parse(raw.payload);
    } catch {
      return null;
    }
    return parseShareRecord({ ...raw, payload });
  }
}

/** Чтение общей ссылки не требует входа: страница может быть открыта кем угодно. */
export class FirestoreShareReader {
  constructor(private readonly db: Firestore) {}

  async fetchShare(shareId: string): Promise<ShareRecord | null> {
    return new FirestoreBackend(this.db, 'anonymous').fetchShare(shareId);
  }
}
