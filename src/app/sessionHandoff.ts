/** Auth departures preserve committed work without turning arbitrary unmounts into saves. */
import { tr } from '../i18n/messages';
import { envelopeDocument, type DocumentState } from './document';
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
const retainedAt = new Map<PersistenceScope, number>();
let departure: Promise<void> = Promise.resolve();
const backupKey = (scope: PersistenceScope) => `stereometry:auth-departure:${scope}`;

function retain(scope: PersistenceScope, work: DraftWork): void {
  backups.set(scope, work);
  const time = Date.now();
  retainedAt.set(scope, time);
  try {
    sessionStore()?.setItem(backupKey(scope), JSON.stringify({ ...work, retainedAt: time }));
  } catch {
    /* The memory copy remains exportable. */
  }
}

function clear(scope: PersistenceScope, work: DraftWork): void {
  if (backups.get(scope) !== work) return;
  backups.delete(scope);
  retainedAt.delete(scope);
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
    retainedAt.set(scope, typeof value.retainedAt === 'number' && Number.isFinite(value.retainedAt) ? value.retainedAt : 0);
    return work;
  } catch {
    return null;
  }
}

/** Await both members even after rejection: otherwise a late history write overtakes its successor. */
export async function writeDraftWork(repository: SceneRepository, work: DraftWork): Promise<void> {
  const results = await Promise.allSettled([repository.saveDraft(work.document), repository.saveDraftHistory(work.history)]);
  const failure = results.find((result) => result.status === 'rejected');
  if (failure?.status === 'rejected') throw failure.reason;
}

export class DraftSession {
  private tail: Promise<unknown> = Promise.resolve();
  private committed: (() => DraftWork) | null = null;
  private epoch = 0;
  private attached = false;
  private publication = 0;
  private workKey: string | undefined;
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

  /** A replacement invalidates timers and queued autosaves created for the displaced board. */
  autosave(build: () => DraftWork): () => Promise<boolean> {
    const epoch = this.epoch;
    return () =>
      this.enqueue(async () => {
        if (!this.attached || epoch !== this.epoch) return false;
        const work = build();
        // Once a backup exists, later edits supersede it even if this retry also fails.
        const backup = backups.get(this.scope);
        if (backup) retain(this.scope, work);
        await writeDraftWork(this.repository, work);
        if (backup) clear(this.scope, work);
        return true;
      });
  }

  replace(work: DraftWork, previous?: DraftWork): Promise<void> {
    this.epoch++;
    return this.enqueue(async () => {
      if (previous) {
        await writeDraftWork(this.repository, previous);
        await this.repository.replaceDraft(work.document);
        await this.repository.saveDraftHistory(work.history);
      } else await writeDraftWork(this.repository, work);
      const backup = backups.get(this.scope);
      if (backup) clear(this.scope, backup);
      this.publish(() => work);
    });
  }

  flush(untilCurrent = false): Promise<void> {
    return this.enqueue(async () => {
      if (!this.committed) return;
      let writtenPublication: number;
      do {
        writtenPublication = this.publication;
        const work = this.committed();
        retain(this.scope, work);
        await writeDraftWork(this.repository, work);
        clear(this.scope, work);
      } while (untilCurrent && this.attached && writtenPublication !== this.publication);
    });
  }

  async prepareNavigation(): Promise<void> {
    let epoch: number;
    do {
      epoch = this.epoch;
      await this.flush(true);
      // A replacement requested while flush was running is queued behind it. Re-enter
      // the queue so navigation waits for that replacement and its resulting snapshot.
    } while (this.attached && epoch !== this.epoch);
  }

  recover(work: DraftWork): Promise<boolean> {
    return this.enqueue(async () => {
      const current = await this.repository.getDraft();
      if (current && !current.incompatible) {
        if (current.documentId === work.document.documentId && current.revision > work.document.revision) {
          // A backup whose removal was blocked must not roll back a newer durable revision.
          const history = await this.repository.getDraftHistory().catch(() => null);
          const complete = history?.version === 1 && history.documentId === current.documentId && history.revision === current.revision;
          if (complete) clear(this.scope, work);
          // A newer document alone cannot prove its undo companion is durable as well.
          return complete;
        }
        const differentDocument = current.documentId !== work.document.documentId;
        const conflictingRevision =
          !differentDocument &&
          current.revision === work.document.revision &&
          JSON.stringify(current.payload) !== JSON.stringify(work.document);
        if (conflictingRevision || (differentDocument && Date.parse(current.updatedAt) >= (retainedAt.get(this.scope) ?? 0))) {
          // Ambiguous ordering: keep the durable board and expose the backup
          // on Recovery. Retain its undo companion until a later complete write succeeds.
          await this.repository.preserveDraftRecovery(envelopeDocument(work.document));
          return false;
        }
      }
      await writeDraftWork(this.repository, work);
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
    const serialized = JSON.stringify({ ...work, retainedAt: retainedAt.get(scope) ?? 0 });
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
