import { tr } from '../i18n/messages';
/**
 * An in-memory model of our own backend — shared by the `CloudSync` unit tests and the browser
 * run (`cloudE2e.ts`).
 *
 * It exists precisely so that the fake side can **refuse**. A backend that accepts any write
 * stops being an honest model exactly at the place for the sake of which the migration was
 * undertaken: the server decides on a divergence, not the client. Therefore conditional writes by
 * `seq`, tombstones, the incremental list, idempotent retries and the whole `409` matrix from
 * `docs/backend-api.md` are reproduced here.
 *
 * Refusal messages deliberately match the server's: they are shown to the teacher verbatim, and
 * a test that reads them checks the same text a person will see.
 */

import {
  CloudConflictError,
  type CloudBackend,
  type CloudDraftSnapshot,
  type CloudPrecondition,
  type CloudSceneChange,
  type CloudSceneList,
  type CloudSceneTombstone,
  type CloudWriteAck,
} from '../app/cloud';
import type { DocumentEnvelope } from '../app/document';
import {
  sortPublishedShares,
  type PublishedShare,
  type ShareFetchOutcome,
  type ShareRecord,
} from '../app/share';

interface SceneRow {
  seq: number;
  /** Tombstone: the row stays, the content is wiped. */
  deleted: boolean;
  envelope: DocumentEnvelope | null;
}

interface DraftRow {
  seq: number;
  envelope: DocumentEnvelope;
}

export interface MemoryCloudAccount {
  /** Library change counter: the row ETag and the cursor of the incremental list. */
  seq: number;
  scenes: Map<string, SceneRow>;
  draft: DraftRow | null;
  /**
   * Up to where tombstones have been collected. A device whose cursor is older than this mark can
   * no longer learn about deletions piece by piece, so it receives the full list.
   */
  collectedSeq: number;
}

export type MemoryCloudShares = Map<string, { owner: string; record: ShareRecord }>;

/** The call name is passed to the observer: a test simulates a network break or a delayed response. */
export type MemoryCloudCall =
  | 'putScene'
  | 'deleteScene'
  | 'listScenes'
  | 'putDraft'
  | 'getDraft'
  | 'publishShare'
  | 'fetchShare'
  | 'listPublishedShares';

function clone<T>(value: T): T {
  return structuredClone(value);
}

export function emptyMemoryCloudAccount(): MemoryCloudAccount {
  return { seq: 0, scenes: new Map(), draft: null, collectedSeq: 0 };
}

/**
 * Tombstone collection: the rows disappear and the horizon mark moves. From this moment a
 * device with the old cursor must receive the full list — otherwise, for it, "nothing was
 * deleted" forever.
 */
export function collectTombstones(account: MemoryCloudAccount): void {
  for (const [documentId, row] of account.scenes) {
    if (row.deleted) account.scenes.delete(documentId);
  }
  account.collectedSeq = account.seq;
}

const CONFLICT_DELETED = tr("Задача удалена на другом устройстве. Ваша работа не потеряна: она останется отдельной задачей.");
const CONFLICT_SCENE = tr("Задача изменена на другом устройстве. Обе версии сохранены: облачная ляжет рядом отдельной задачей.");
const CONFLICT_DRAFT = tr("Черновик изменён на другом устройстве. Обе версии сохранены: чужая доступна для восстановления.");
const CONFLICT_ABSENT = tr("Работы больше нет в облаке. Она сохранена локально и будет отправлена заново.");

/**
 * Retrying the same operation after a lost response is the ordinary course of events, not a
 * rarity: the queue removes an operation only after the response. Without this comparison it
 * would give `409`, that is, a second copy of the teacher's work because of one lost packet.
 */
function sameWrite(current: DocumentEnvelope, incoming: DocumentEnvelope): boolean {
  return current.documentId === incoming.documentId
    && current.revision === incoming.revision
    && current.updatedAt === incoming.updatedAt
    && JSON.stringify(current.payload) === JSON.stringify(incoming.payload);
}

export class MemoryCloudBackend implements CloudBackend {
  constructor(
    readonly accountId: string,
    private readonly account: MemoryCloudAccount,
    private readonly shares: MemoryCloudShares,
    /** Call observer: by throwing from here, a test simulates an unreachable network. */
    private readonly before: (call: MemoryCloudCall) => void | Promise<void> = () => {},
  ) {}

  async putScene(envelope: DocumentEnvelope, precondition: CloudPrecondition): Promise<CloudWriteAck> {
    await this.before('putScene');
    const current = this.account.scenes.get(envelope.documentId) ?? null;
    if (current && !current.deleted && current.envelope && sameWrite(current.envelope, envelope)) {
      return { documentId: envelope.documentId, seq: current.seq };
    }
    this.assertPrecondition(current, precondition, 'scene');
    const seq = (this.account.seq += 1);
    this.account.scenes.set(envelope.documentId, { seq, deleted: false, envelope: clone(envelope) });
    return { documentId: envelope.documentId, seq };
  }

  async deleteScene(documentId: string, seq: number): Promise<CloudWriteAck> {
    await this.before('deleteScene');
    const current = this.account.scenes.get(documentId);
    // Deletion is idempotent and never answers "no such row": a lost response must not turn into
    // a conflict.
    if (!current) return { documentId, seq: this.account.seq };
    if (current.deleted) return { documentId, seq: current.seq };
    if (current.seq !== seq) throw this.conflict(current, 'scene');
    const next = (this.account.seq += 1);
    this.account.scenes.set(documentId, { seq: next, deleted: true, envelope: null });
    return { documentId, seq: next };
  }

  async listScenes(since: number): Promise<CloudSceneList> {
    await this.before('listScenes');
    const cursor = this.account.seq;
    const full = since <= 0 || since > cursor || since < this.account.collectedSeq;
    const changes: CloudSceneChange[] = [];
    const deleted: CloudSceneTombstone[] = [];
    const seenIds = new Set<string>();
    const rows = [...this.account.scenes.entries()].sort((a, b) => a[1].seq - b[1].seq);
    for (const [documentId, row] of rows) {
      if (full) {
        if (row.deleted || !row.envelope) continue;
        seenIds.add(documentId);
        changes.push({ seq: row.seq, envelope: clone(row.envelope) });
        continue;
      }
      if (row.seq <= since) continue;
      seenIds.add(documentId);
      if (row.deleted || !row.envelope) deleted.push({ seq: row.seq, documentId });
      else changes.push({ seq: row.seq, envelope: clone(row.envelope) });
    }
    return { seq: cursor, full, changes, deleted, seenIds };
  }

  async putDraft(envelope: DocumentEnvelope, precondition: CloudPrecondition): Promise<CloudWriteAck> {
    await this.before('putDraft');
    const current = this.account.draft;
    if (current && sameWrite(current.envelope, envelope)) {
      return { documentId: current.envelope.documentId, seq: current.seq };
    }
    this.assertPrecondition(current ? { seq: current.seq, deleted: false, envelope: current.envelope } : null, precondition, 'draft');
    // Replacing the draft as a whole is one operation and one counter shift: there is no
    // intermediate state in which there is no live draft or there are two of them.
    const seq = (this.account.seq += 1);
    this.account.draft = { seq, envelope: clone(envelope) };
    return { documentId: envelope.documentId, seq };
  }

  async getDraft(): Promise<CloudDraftSnapshot> {
    await this.before('getDraft');
    const draft = this.account.draft;
    return draft
      ? { seq: draft.seq, document: clone(draft.envelope), seen: true }
      : { seq: null, document: null, seen: false };
  }

  async publishShare(record: ShareRecord): Promise<void> {
    await this.before('publishShare');
    const existing = this.shares.get(record.shareId);
    if (existing) {
      // An exact retry by the same owner is the same fact: the record is immutable.
      const same = existing.owner === this.accountId
        && existing.record.title === record.title
        && existing.record.createdAt === record.createdAt
        && JSON.stringify(existing.record.payload) === JSON.stringify(record.payload);
      if (same) return;
      throw new Error(tr("Ссылку не удалось создать: такой адрес уже занят. Опубликуйте работу ещё раз, ссылка получит новый адрес."));
    }
    this.shares.set(record.shareId, { owner: this.accountId, record: clone(record) });
  }

  async fetchShare(shareId: string): Promise<ShareFetchOutcome> {
    await this.before('fetchShare');
    return readMemoryCloudShare(this.shares, shareId);
  }

  async listPublishedShares(): Promise<PublishedShare[]> {
    await this.before('listPublishedShares');
    return sortPublishedShares(
      [...this.shares.values()]
        .filter((item) => item.owner === this.accountId)
        .map(({ record }) => ({ shareId: record.shareId, title: record.title, createdAt: record.createdAt })),
    );
  }

  private assertPrecondition(current: SceneRow | null, precondition: CloudPrecondition, kind: 'scene' | 'draft'): void {
    if (precondition === null) {
      // A tombstone is not a missing row but a recorded deletion: a scene cannot be resurrected by
      // a "no row" header, otherwise "deletion wins" would cost nothing.
      if (current) throw this.conflict(current, kind);
      return;
    }
    if (!current) throw new CloudConflictError(CONFLICT_ABSENT, null);
    if (current.deleted || current.seq !== precondition) throw this.conflict(current, kind);
  }

  private conflict(current: SceneRow, kind: 'scene' | 'draft'): CloudConflictError {
    const message = current.deleted ? CONFLICT_DELETED : kind === 'draft' ? CONFLICT_DRAFT : CONFLICT_SCENE;
    return new CloudConflictError(message, {
      seq: current.seq,
      deleted: current.deleted,
      document: current.envelope ? clone(current.envelope) : null,
    });
  }
}

/** Reading a snapshot by link does not require sign-in: the recipient of a link can be anyone. */
export function readMemoryCloudShare(shares: MemoryCloudShares, shareId: string): ShareFetchOutcome {
  const item = shares.get(shareId);
  return item ? { kind: 'ready', record: clone(item.record) } : { kind: 'not-found' };
}

/** A write made by another device: the same counter shift as an ordinary one. */
export function writeSceneElsewhere(account: MemoryCloudAccount, envelope: DocumentEnvelope): number {
  const seq = (account.seq += 1);
  account.scenes.set(envelope.documentId, { seq, deleted: false, envelope: clone(envelope) });
  return seq;
}

export function deleteSceneElsewhere(account: MemoryCloudAccount, documentId: string): number {
  const seq = (account.seq += 1);
  account.scenes.set(documentId, { seq, deleted: true, envelope: null });
  return seq;
}

/** The row vanished without a trace: it was deleted and the tombstone was already collected. */
export function forgetSceneElsewhere(account: MemoryCloudAccount, documentId: string): void {
  deleteSceneElsewhere(account, documentId);
  collectTombstones(account);
}

export function writeDraftElsewhere(account: MemoryCloudAccount, envelope: DocumentEnvelope): number {
  const seq = (account.seq += 1);
  account.draft = { seq, envelope: clone(envelope) };
  return seq;
}

/** Live scenes of the cloud — for test assertions and for diagnostics of the browser run. */
export function cloudScenes(account: MemoryCloudAccount): DocumentEnvelope[] {
  return [...account.scenes.values()]
    .filter((row): row is SceneRow & { envelope: DocumentEnvelope } => !row.deleted && row.envelope !== null)
    .map((row) => clone(row.envelope));
}

export function cloudScene(account: MemoryCloudAccount, documentId: string): DocumentEnvelope | null {
  const row = account.scenes.get(documentId);
  return row && !row.deleted && row.envelope ? clone(row.envelope) : null;
}

export function cloudDraft(account: MemoryCloudAccount): DocumentEnvelope | null {
  return account.draft ? clone(account.draft.envelope) : null;
}
