import { tr } from '../i18n/messages';
import type { AppLocale } from '../i18n/locale';
import { copyDocument, type DocumentEnvelope, type ReadDocumentEnvelope, type DocumentState } from './document';
import type { DraftHistoryRecord } from './history';
import { cleanSceneTitle } from './repositoryPolicy';

/**
 * The storage contract of the board. `indexedDbRepository.ts` and `memoryRepository.ts` implement it
 * over the browser database and over plain memory; the rules both obey live in `repositoryPolicy.ts`.
 */

export interface ScenePage {
  items: ReadDocumentEnvelope[];
  cursor: string | null;
}

export interface StorageUsage {
  usage: number;
  quota: number;
  ratio: number;
  warning: boolean;
}

export class RevisionConflictError extends Error {
  constructor() {
    super(tr('Задача была изменена в другой вкладке'));
    this.name = 'RevisionConflictError';
  }
}

export interface SceneOverwriteToken {
  documentId: string;
  revision: number;
  updatedAt?: string;
  payloadKey?: string;
}

export class SceneTitleConflictError extends Error {
  constructor(readonly scene: ReadDocumentEnvelope) {
    super(tr('Задача «{{0}}» уже существует', [scene.title]));
    this.name = 'SceneTitleConflictError';
  }
}

/**
 * The queue of outgoing changes.
 *
 * A write to the cloud cannot be part of the same action as a write to disk: the network may
 * be absent, and the teacher's work must not wait. So every save and delete of a named scene
 * goes here in the same transaction as the scene itself — and stays here until the send is
 * confirmed. Order is kept: the queue is read in ascending key order.
 */
export type OutboxOperation<Envelope = ReadDocumentEnvelope> = (
  | { id: number; operation: 'put'; documentId: string; envelope: Envelope; createdAt: string }
  /**
   * A deletion carries away the row's `seq` that the cloud had confirmed at the time of the
   * deletion: by then the scene itself is already deleted locally, and there will be nowhere to
   * ask it for the write precondition. Without it, sending the deletion would present "has not
   * seen the row" and run into a conflict out of nowhere.
   */
  | { id: number; operation: 'delete'; documentId: string; seq: number | null; createdAt: string }
  | { id: number; operation: 'put-draft'; documentId: string; envelope: Envelope; createdAt: string }
) & { lastError?: string; lastErrorCode?: string };

/**
 * What the cloud confirmed for a row: its `seq` — the precondition of the next write
 * (`If-Match`) — and which revision of which document lies in that row.
 *
 * `seq` took the place of the confirmed revision as the arbiter of divergence: from a common
 * ancestor both sides give the same revision number, while `seq` is moved only by a write. The
 * revision remained a property of the document and is stored alongside for exactly one thing:
 * to show whether the **currently open** revision has arrived (`documentDurability`), not the
 * row in general.
 */
export interface CloudSyncPoint {
  documentId: string;
  revision: number;
  seq: number;
  updatedAt?: string;
}

export type DurableKind = 'draft' | 'scene';
type DurableLocation = 'device' | 'queued' | 'synced' | 'failed';

/**
 * An operation the cloud rejected for good.
 *
 * The server refused in a way that makes a repeat of the same body give the same answer: the
 * work does not fit the limit, the quota is exhausted, the write is malformed. Keeping such an
 * operation in the queue is impossible — nothing behind it would be sent. But silently
 * discarding it is impossible too: the local copy is intact, and the teacher must see in the
 * account window exactly what did not go through and why.
 */
export interface RejectedOperation {
  id: number;
  operation: 'put' | 'delete' | 'put-draft';
  documentId: string;
  /** The revision the server rejected; a deletion has none. */
  revision: number | null;
  /** The title at the moment of rejection: work is recognised by name, not by identifier. */
  title: string;
  /** Original server text, retained for diagnosis and shown in its original language. */
  reason: string;
  /** Product errors keep their meaning when the interface language changes. */
  code?: string;
  locale?: AppLocale;
  rejectedAt: string;
}

/** The state of exactly one written revision, not of the whole cloud exchange. */
export interface DocumentDurability {
  kind: DurableKind;
  documentId: string;
  revision: number;
  location: DurableLocation;
  error: string | null;
  queued?: boolean;
  blocked?: boolean;
}

export type PersistenceScope = 'device' | `account:${string}`;

export function accountPersistenceScope(uid: string): PersistenceScope {
  return `account:${uid}`;
}

export function isAccountPersistenceScope(scope: PersistenceScope): boolean {
  return scope.startsWith('account:');
}

export interface DraftSnapshot {
  envelope: ReadDocumentEnvelope | null;
  history: DraftHistoryRecord | null;
  token: string | null;
  writer: string | null;
}

export interface DraftWrite {
  document: DocumentState;
  history: DraftHistoryRecord;
  expected: string | null;
  writer: string;
  replace: boolean;
}

export interface DraftCommit {
  token: string;
  conflict: boolean;
}

export interface ArchiveImport {
  /** Derived from the original file; the receipt and all imported rows commit together. */
  key: string;
  scenes: DocumentEnvelope[];
  draft?: DocumentEnvelope | null;
  unreadable: ReadDocumentEnvelope[];
}

export interface ArchiveImportResult {
  imported: number;
  renamed: number;
  alreadyImported: boolean;
}

export interface SceneSaveOptions {
  preserveGeneratedTitle: boolean;
  expectedScene?: ReadDocumentEnvelope;
}

export interface SceneRepository {
  /** Device data and each account's cache lie in non-overlapping namespaces. */
  readonly scope: PersistenceScope;
  readDraft(): Promise<DraftSnapshot>;
  commitDraft(write: DraftWrite): Promise<DraftCommit>;
  getDraft(): Promise<ReadDocumentEnvelope | null>;
  /** Local undo companion; it never enters envelopes, exports, recovery, or cloud. */
  getDraftHistory(): Promise<DraftHistoryRecord | null>;
  saveDraftHistory(history: DraftHistoryRecord): Promise<void>;
  saveDraft(document: DocumentState): Promise<DocumentEnvelope>;
  /** One transaction: the current draft → recovery, the new document → draft, recovery ≤ 5. */
  replaceDraft(document: DocumentState): Promise<DocumentEnvelope>;
  /**
   * Drafts put aside on read: this version did not open them, but did not lose them either.
   * They cannot be opened — only exported as a file or removed at the teacher's decision.
   */
  listUnreadableDrafts(): Promise<ReadDocumentEnvelope[]>;
  discardUnreadableDraft(documentId: string): Promise<void>;
  getScene(documentId: string): Promise<ReadDocumentEnvelope | null>;
  findSceneByTitle(title: string): Promise<ReadDocumentEnvelope | null>;
  suggestUniqueSceneTitle(title: string, excludeDocumentId?: string, forceSuffix?: boolean): Promise<string>;
  saveScene(
    document: DocumentState,
    expectedRevision: number | null,
    overwrite?: SceneOverwriteToken,
    /** Automatic import and recovery retain empty titles; ordinary Save requires a name. */
    options?: SceneSaveOptions,
  ): Promise<DocumentEnvelope>;
  importArchive(archive: ArchiveImport): Promise<ArchiveImportResult>;
  listSceneStatuses(): Promise<ReadDocumentEnvelope[]>;
  deleteScene(documentId: string): Promise<void>;
  listScenes(cursor?: string | null, limit?: number): Promise<ScenePage>;
  /** A complete scoped snapshot for local search; no repeated payload reads per page. */
  listAllScenes(): Promise<ReadDocumentEnvelope[]>;
  listRecovery(limit?: number): Promise<ReadDocumentEnvelope[]>;
  storageUsage(): Promise<StorageUsage | null>;
  /** Changes not yet sent to the cloud, in the order they appeared. */
  pendingOperations(limit?: number): Promise<OutboxOperation[]>;
  /** The send is confirmed — the record is removed from the queue. */
  completeOperation(id: number): Promise<void>;
  /** The last attempt to send exactly this operation failed. */
  markOperationFailed(id: number, error: string, code?: string): Promise<void>;
  /** A permanent refusal: the operation leaves the queue for the visible «not sent» list. */
  rejectOperation(id: number, reason: string, code?: string, locale?: AppLocale): Promise<void>;
  /** What the cloud rejected for good — the work's title and the reason, for the account window. */
  listRejectedOperations(): Promise<RejectedOperation[]>;
  /**
   * «Отправить заново» (Send again). Without this action some reasons cannot be remedied: the
   * teacher freed up space, but the scene has not changed since, so no new operation will arise
   * — and the work would stay outside the cloud forever. What is queued is the current local
   * copy, not the rejected one: the queue must remain the history of what lies on disk.
   */
  retryRejectedOperation(id: number): Promise<void>;
  /** Which scenes are waiting to be sent — for the badge next to the title. */
  pendingDocumentIds(): Promise<Set<string>>;
  /** Accepting a scene from the cloud: a write without queueing, so as not to send it back. */
  acceptRemoteScene(envelope: DocumentEnvelope, seq: number, expected?: ReadDocumentEnvelope | null): Promise<boolean>;
  /** A deletion accepted from the cloud does not create a reverse operation in the outbox. */
  forkRemoteScene(envelope: DocumentEnvelope, seq: number, advancePrecondition: boolean): Promise<void>;
  keepSceneAfterRemoteDelete(documentId: string): Promise<void>;
  removeRemoteScene(documentId: string): Promise<void>;
  /** The cloud draft is a separate account document, not a named scene. */
  acceptRemoteDraft(envelope: DocumentEnvelope, seq: number, expected?: string | null): Promise<boolean>;
  preserveUnreadable(envelope: ReadDocumentEnvelope): Promise<void>;
  preserveDraftRecovery(envelope: ReadDocumentEnvelope): Promise<void>;
  /**
   * The cloud branch of a **named** scene that a local deletion caught up with. The deletion
   * is carried out — it is the teacher's decision — but someone else's edit does not vanish
   * without a trace.
   */
  preserveSceneRecovery(envelope: ReadDocumentEnvelope): Promise<void>;
  draftSyncedPoint(): Promise<CloudSyncPoint | null>;
  markDraftSynced(point: CloudSyncPoint, confirmed?: DocumentEnvelope): Promise<void>;
  /**
   * The row whose state the cloud confirmed. The precondition of the next write is assembled
   * from its `seq`, and divergence is determined by the server: the local check of "did it
   * move there" remained an optimisation that saves a download.
   */
  syncedPoint(documentId: string): Promise<CloudSyncPoint | null>;
  markSynced(point: CloudSyncPoint, confirmed?: DocumentEnvelope): Promise<void>;
  /** The cursor of the incremental list: the last `seq` fully applied by the device. */
  cloudCursor(): Promise<number>;
  setCloudCursor(seq: number): Promise<void>;
  /** The durable state of a specific documentId+revision in the draft or a named scene. */
  documentDurability(kind: DurableKind, documentId: string, revision: number): Promise<DocumentDurability | null>;
}

/**
 * Explicitly adds a device document to the account library as an independent work.
 * The source is neither changed nor deleted; a new id and a free name rule out merging the
 * two namespaces even on a repeated transfer.
 */
export async function copyEnvelopeToAccount(source: ReadDocumentEnvelope, target: SceneRepository): Promise<DocumentEnvelope> {
  if (!isAccountPersistenceScope(target.scope)) throw new Error(tr('Копию можно добавить только в аккаунт'));
  if (source.incompatible) throw new Error(tr('Задача записана в прежнем формате — сначала выгрузите её файлом'));
  const desired = cleanSceneTitle(source.title || source.payload.scene.title);
  const title = desired ? await target.suggestUniqueSceneTitle(desired) : '';
  const document = copyDocument(
    {
      ...source.payload,
      scene: { ...source.payload.scene, title },
    },
    'user',
  );
  return target.saveScene(document, null, undefined, { preserveGeneratedTitle: true });
}
