/** Auth departures preserve committed work without turning arbitrary unmounts into saves. */
import { tr } from '../i18n/messages';
import { createDocumentId, envelopeDocument, type DocumentState } from './document';
import { jsonIdentity } from './jsonIdentity';
import type { DraftHistoryRecord } from './history';
import type { PersistenceScope, SceneRepository } from './repository';
import { sessionStore } from './crashRecovery';
import { parseDocument } from './persist';
import { createInitialState, reducer, restoreDraftHistory, restoredPristineRevision, toDraftHistoryRecord } from './store';

export interface DraftWork {
  document: DocumentState;
  history: DraftHistoryRecord;
}
const sessions = new Map<PersistenceScope, DraftSession>();
const backups = new Map<PersistenceScope, DraftWork>();
interface BackupBase {
  expected: string | null;
  writer: string;
}
const backupBases = new Map<PersistenceScope, BackupBase>();
let departure: Promise<void> = Promise.resolve();
const backupKey = (scope: PersistenceScope) => `stereometry:auth-departure:${scope}`;

function retain(scope: PersistenceScope, work: DraftWork, base: BackupBase): boolean {
  backups.set(scope, work);
  backupBases.set(scope, base);
  try {
    const storage = sessionStore();
    if (!storage) return false;
    storage.setItem(backupKey(scope), JSON.stringify({ ...work, ...base }));
    return true;
  } catch {
    return false;
  }
}

function clear(scope: PersistenceScope, work: DraftWork): void {
  if (backups.get(scope) !== work) return;
  backups.delete(scope);
  backupBases.delete(scope);
  try {
    sessionStore()?.removeItem(backupKey(scope));
  } catch {
    try {
      sessionStore()?.setItem(backupKey(scope), 'null');
    } catch {
      /* Recovery checks for newer durable work. */
    }
  }
}

/** The namespace comes from the caller, never from untrusted storage. */
export function departureBackup(scope: PersistenceScope): DraftWork | null {
  const held = backups.get(scope);
  if (held) return held;
  try {
    const raw = sessionStore()?.getItem(backupKey(scope));
    if (!raw) return null;
    const value = JSON.parse(raw);
    const parsed = parseDocument(value?.document);
    if (!parsed.ok) return null;
    const document = parsed.document;
    const state = reducer(createInitialState(), {
      type: 'apply-document',
      document,
      history: restoreDraftHistory(document, value.history),
      pristineRevision: restoredPristineRevision(document, value.history),
    });
    const work = { document, history: toDraftHistoryRecord(state) };
    backups.set(scope, work);
    if (typeof value.writer === 'string' && (value.expected === null || typeof value.expected === 'string')) {
      backupBases.set(scope, { writer: value.writer, expected: value.expected });
    }
    return work;
  } catch {
    return null;
  }
}

export class DraftSession {
  private tail: Promise<unknown> = Promise.resolve();
  private committed: (() => DraftWork) | null = null;
  private epoch = 0;
  private attached = false;
  private publication = 0;
  private writtenPublication = 0;
  private workKey: string | undefined;
  private expected: string | null | undefined;
  private readonly writer = createDocumentId();

  constructor(
    readonly scope: PersistenceScope,
    readonly repository: SceneRepository,
  ) {}

  /** Publication is cheap and never writes. Keep it through cleanup for the parent's departure. */
  publish(build: () => DraftWork, key?: string): void {
    if (key === undefined || key !== this.workKey) this.publication++;
    this.workKey = key;
    this.committed = build;
  }

  observe(token: string | null): void {
    this.expected = token;
  }

  get dirty(): boolean {
    return Boolean(this.committed) && this.publication !== this.writtenPublication;
  }

  /** A synchronous per-tab fallback survives a reload even if IndexedDB has not committed yet. */
  checkpoint(): boolean {
    if (!this.dirty || !this.committed) return true;
    return retain(this.scope, this.committed(), this.backupBase());
  }

  private backupBase(): BackupBase {
    return { expected: this.expected ?? null, writer: this.writer };
  }

  attach(): () => void {
    this.attached = true;
    sessions.set(this.scope, this);
    return () => {
      this.attached = false;
    };
  }

  private enqueue<T>(action: () => Promise<T>): Promise<T> {
    const result = this.tail.then(action);
    this.tail = result.catch(() => {});
    return result;
  }

  private async write(work: DraftWork, replace = false): Promise<boolean> {
    if (this.expected === undefined) {
      // A failed read does not grant permission to write. A later successful read
      // establishes that a displaced draft can be preserved.
      const snapshot = await this.repository.readDraft();
      this.expected = snapshot.envelope ? createDocumentId() : null;
    }
    const result = await this.repository.commitDraft({ ...work, ...this.backupBase(), replace });
    this.expected = result.token;
    return result.conflict;
  }

  private async saveLatest(untilCurrent: boolean): Promise<{ conflict: boolean; key: string | undefined } | null> {
    if (!this.committed || !this.dirty) return null;
    let conflict = false;
    let key: string | undefined;
    do {
      const publication = this.publication;
      key = this.workKey;
      const work = this.committed();
      try {
        conflict = (await this.write(work)) || conflict;
      } catch (error) {
        retain(this.scope, work, this.backupBase());
        throw error;
      }
      this.writtenPublication = publication;
      const backup = backups.get(this.scope);
      const base = backupBases.get(this.scope);
      if (backup && (publication === this.publication || jsonIdentity(backup.document) === jsonIdentity(work.document))) {
        clear(this.scope, backup);
      } else if (backup && base?.writer === this.writer) {
        // A page-hide backup for a later edit was captured while this write was in flight.
        // It now descends from the token just committed to disk.
        retain(this.scope, backup, this.backupBase());
      }
    } while (untilCurrent && this.attached && this.dirty);
    return { conflict, key };
  }

  /** The epoch invalidates timers for the board being replaced. */
  autosave(): Promise<{ conflict: boolean; key: string | undefined } | null> {
    const epoch = this.epoch;
    return this.enqueue(() => (this.attached && epoch === this.epoch ? this.saveLatest(false) : Promise.resolve(null)));
  }

  replace(work: DraftWork, previous?: DraftWork): Promise<void> {
    this.epoch++;
    return this.enqueue(async () => {
      if (previous && this.dirty) await this.write(previous);
      await this.write(work, Boolean(previous));
      const backup = backups.get(this.scope);
      if (backup) clear(this.scope, backup);
      this.publish(() => work);
      this.writtenPublication = this.publication;
    });
  }

  markObserved(key: string): void {
    this.workKey = key;
    this.writtenPublication = this.publication;
  }

  flush(untilCurrent = false): Promise<void> {
    this.checkpoint();
    return this.enqueue(async () => {
      await this.saveLatest(untilCurrent);
    });
  }

  async prepareNavigation(): Promise<void> {
    let epoch: number;
    do {
      epoch = this.epoch;
      await this.flush(true);
    } while (this.attached && epoch !== this.epoch);
  }

  recover(work: DraftWork): Promise<boolean> {
    return this.enqueue(async () => {
      const current = await this.repository.readDraft();
      const base = backupBases.get(this.scope);
      const readable = current.envelope && !current.envelope.incompatible ? current.envelope : null;
      const same = readable && jsonIdentity(readable.payload) === jsonIdentity(work.document);
      const complete =
        current.history?.version === 1 &&
        current.history.documentId === readable?.documentId &&
        current.history.revision === readable.revision;
      if (same && complete) {
        clear(this.scope, work);
        return true;
      }
      if (
        base &&
        current.writer === base.writer &&
        readable?.documentId === work.document.documentId &&
        readable.revision > work.document.revision &&
        complete
      ) {
        clear(this.scope, work);
        return true;
      }
      if (!base && readable && !same) {
        // Older departure records have no transactional ancestry. Keep both when it is ambiguous.
        if (readable.documentId === work.document.documentId && readable.revision > work.document.revision && complete) {
          clear(this.scope, work);
          return true;
        }
        await this.repository.preserveDraftRecovery(envelopeDocument({ ...work.document, documentId: createDocumentId() }));
        clear(this.scope, work);
        return false;
      }
      this.expected = base ? base.expected : current.token;
      await this.write(work);
      clear(this.scope, work);
      return true;
    });
  }

  isAttached(): boolean {
    return this.attached;
  }
}

/** Called only for a committed auth-scope change, never for a render failure or unmount. */
export function departScope(scope: PersistenceScope): Promise<boolean> {
  const session = sessions.get(scope);
  const result = session
    ? session.flush().then(
        () => true,
        () => false,
      )
    : Promise.resolve(true);
  // A rapid second account switch must not release the first departure's device/library reads.
  departure = Promise.all([departure, result]).then(() => {});
  return result;
}

export function awaitScopeDeparture(): Promise<void> {
  return departure;
}

/** External navigation is the only sign-in operation that must wait before leaving the page. */
export async function prepareProviderNavigation(): Promise<void> {
  await awaitScopeDeparture();
  for (const session of sessions.values()) {
    if (!session.isAttached()) continue;
    try {
      await session.prepareNavigation();
    } catch {
      throw new Error(tr('Не удалось сохранить текущую работу. Скачайте её как файл перед входом.'));
    }
  }
  await preserveRetainedDepartures();
}

/** A provider round trip must not discard another namespace's memory-only failed departure. */
async function preserveRetainedDepartures(): Promise<void> {
  for (const [scope, work] of backups) {
    const serialized = JSON.stringify({ ...work, ...backupBases.get(scope) });
    const storage = sessionStore();
    try {
      if (storage) {
        storage.setItem(backupKey(scope), serialized);
        continue;
      }
    } catch {
      // An already written identical backup is still portable when subsequent writes are blocked.
      try {
        if (storage?.getItem(backupKey(scope)) === serialized) continue;
      } catch {
        /* Try the local repository below. */
      }
    }
    const session = sessions.get(scope);
    if (session) {
      try {
        if (await session.recover(work)) continue;
      } catch {
        /* Neither persistence route succeeded. */
      }
    }
    throw new Error(
      tr(
        'Работа из предыдущего сеанса пока хранится только в этой вкладке. Не закрывайте её. Освободите место или разрешите хранение данных для сайта и повторите вход.',
      ),
    );
  }
}
