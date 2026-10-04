import { appLocale } from '../i18n/locale';
import { tr } from '../i18n/messages';
/**
 * A cloud-first library with local durability.
 *
 * There is one rule and it determines everything else: **always write to disk first**. For an
 * account namespace the account owns the data, but the network may be absent and the teacher's
 * work must not wait. So the cloud does not stand in the way of saving: the write goes into a
 * scoped local queue in the same transaction as the draft/scene, and the upload happens later
 * and may be repeated any number of times.
 *
 * **The server decides divergences.** Each write presents the `seq` of the row that the cloud
 * has confirmed (`If-Match`), or declares that there is no row at all. An unmet precondition is
 * a `409` with the current state of the row, and it is resolved by the matrix from
 * `docs/backend-api.md`. The former purely local detection (by the confirmed revision) missed
 * the race «the pull went through, someone else's write got in before ours» and silently
 * overwrote someone else's work; the resolution branch in `pull` remains, but it is now an
 * optimization, not the arbiter.
 *
 * The D-078 rule: if the work has moved away from the common ancestor on both sides, both
 * versions are kept. Silently picking one of two teachers' works is not allowed.
 */

import type { DocumentEnvelope, SceneSyncState } from './document';
import { copyDocument } from './document';
import type { SceneRepository } from './repository';
import { accountPersistenceScope, cleanSceneTitle } from './repository';
import type { PublishedShare, ShareFetchOutcome, ShareRecord } from './share';

/**
 * A write precondition. A number is the `seq` of the row we have seen (`If-Match`); `null` is
 * «there is no row, I am creating it» (`If-None-Match: *`). There is no third option: an
 * unconditional overwrite is exactly the hole in detection that `seq` was introduced to close.
 */
export type CloudPrecondition = number | null;

/** Write confirmation: the row got a new `seq`, which is also the precondition of the next one. */
export interface CloudWriteAck {
  documentId: string;
  seq: number;
}

/** A changed row together with its own `seq`: `seq` goes next to the record, not inside it. */
export interface CloudSceneChange {
  seq: number;
  envelope: DocumentEnvelope;
}

/** A deletion arrives as an explicit fact (a tombstone), not inferred from absence in the list. */
export interface CloudSceneTombstone {
  seq: number;
  documentId: string;
}

export interface CloudSceneList {
  /**
   * The new cursor is the value of the library counter at the moment of reading. It is stored
   * only after the whole response has been applied: on an interruption some of the changes
   * arrive again, and that is cheaper than losing a change.
   */
  seq: number;
  /**
   * The response is the complete library list. Only in that case is the absence of a scene
   * proof of deletion. There is no notion of «the request succeeded as a whole» here: an
   * unsuccessful request is not returned as a value, it throws.
   */
  full: boolean;
  changes: readonly CloudSceneChange[];
  deleted: readonly CloudSceneTombstone[];
  /** All documentIds that came, including records whose payload could not be parsed. */
  seenIds: ReadonlySet<string>;
  /**
   * The result of client-side parsing, not a protocol field: a record could have been written
   * before the validator was tightened, and an «unintelligible record» must not look like a deletion.
   */
  unreadable?: readonly { documentId: string; raw?: unknown }[];
}

export interface CloudDraftSnapshot {
  /** The `seq` of the draft row for a later `If-Match`; `null` — there is no draft in the cloud. */
  seq: number | null;
  document: DocumentEnvelope | null;
  seen: boolean;
  unreadable?: unknown;
}

/** The state of the row on the server at the moment the precondition failed. */
export interface CloudConflictState {
  seq: number;
  /** A tombstone on the server; then `document` is `null`. */
  deleted: boolean;
  document: DocumentEnvelope | null;
}

/**
 * The precondition is not met. This is not a refusal but a report of divergence: it is resolved
 * by the `409` matrix in a finite number of steps. `current === null` means there is no row at
 * all — the cursor is stale or the database was restored from a backup.
 */
export class CloudConflictError extends Error {
  constructor(message: string, readonly current: CloudConflictState | null) {
    super(message);
    this.name = 'CloudConflictError';
  }
}

/**
 * A permanent refusal (`400`, `403`, `413`): the same body will get the same answer. The
 * operation is removed from the queue for good, the work stays on disk, and the reason is shown
 * to the teacher in the «not sent» list. Otherwise one such operation would jam the whole queue.
 */
export class CloudRejectedError extends Error {
  constructor(message: string, readonly code: string) {
    super(message);
    this.name = 'CloudRejectedError';
  }
}

/**
 * No session, or it has expired. A temporary refusal, but it does not go away by itself: the
 * queue is kept whole, and a retry becomes possible after signing in.
 */
export class CloudUnauthenticatedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CloudUnauthenticatedError';
  }
}

export interface CloudBackend {
  /** Whose account this is — so that data is not mixed up when the user changes. */
  readonly accountId: string;
  putScene(envelope: DocumentEnvelope, precondition: CloudPrecondition): Promise<CloudWriteAck>;
  /** Deletion is idempotent: repeating it on an already deleted row is a success, not a conflict. */
  deleteScene(documentId: string, seq: number): Promise<CloudWriteAck>;
  /** `since` — the last fully applied cursor; `0` requests the full list. */
  listScenes(since: number): Promise<CloudSceneList>;
  putDraft(envelope: DocumentEnvelope, precondition: CloudPrecondition): Promise<CloudWriteAck>;
  getDraft(): Promise<CloudDraftSnapshot>;
  publishShare(record: ShareRecord): Promise<void>;
  fetchShare(shareId: string): Promise<ShareFetchOutcome>;
  /** The request must be restricted to the current account's owner at the backend boundary. */
  listPublishedShares(): Promise<PublishedShare[]>;
}

export type CloudState =
  /** No account connected: scenes live only in this browser. */
  | 'off'
  /** A sync is in progress. */
  | 'syncing'
  /** Everything has been sent and received. */
  | 'synced'
  /** Something is unsent: there is no network or the sync has not started yet. */
  | 'pending'
  /** The last attempt failed. */
  | 'error';

export interface CloudStatus {
  state: CloudState;
  /** How many operations (including the account draft) are waiting to be sent. */
  pending: number;
  lastSyncedAt: string | null;
  error: string | null;
}

export const OFFLINE_STATUS: CloudStatus = { state: 'off', pending: 0, lastSyncedAt: null, error: null };

/** The sync badge of a particular scene. */
export function sceneSyncState(
  documentId: string,
  { connected, pending, failed }: { connected: boolean; pending: ReadonlySet<string>; failed: boolean },
): SceneSyncState {
  if (!connected) return 'local';
  if (!pending.has(documentId)) return 'synced';
  return failed ? 'failed' : 'pending';
}

export function withSyncState(
  envelopes: readonly DocumentEnvelope[],
  context: { connected: boolean; pending: ReadonlySet<string>; failed: boolean },
): DocumentEnvelope[] {
  return envelopes.map((envelope) => ({ ...envelope, sync: sceneSyncState(envelope.documentId, context) }));
}

function message(error: unknown): string {
  if (error instanceof Error) return error.message;
  return tr("Не удалось связаться с облаком");
}

/** The same «this is the same fact» test by which the server tells a retry from a divergence. */
function sameDocument(local: DocumentEnvelope, incoming: DocumentEnvelope): boolean {
  return local.revision === incoming.revision
    && local.updatedAt === incoming.updatedAt
    && JSON.stringify(local.payload) === JSON.stringify(incoming.payload);
}

/**
 * How many `409` resolutions with a retry are allowed for the whole sync. The count is not per
 * operation: two devices open at the same time would otherwise resolve each other's conflicts
 * in a circle and never settle. An exhausted budget means «wait for the next trigger».
 */
class RetryBudget {
  constructor(private left: number) {}

  spend(): boolean {
    if (this.left <= 0) return false;
    this.left -= 1;
    return true;
  }
}

/**
 * How long the opening of an account library waits for the cloud before it shows what the
 * device already holds. The cache is the library's durable offline copy (D-022, D-098): a
 * network that neither answers nor fails must not hold the teacher at the loading surface.
 */
export const START_SYNC_PATIENCE_MS = 3000;

export class CloudSync {
  private running: Promise<CloudStatus> | null = null;
  private rerunRequested = false;
  /**
   * The window in which a starting sync may still put the cloud's draft into the cache; see
   * `runAtStart`. Absent, or closed, means the cache is never replaced: an incoming draft goes
   * to recovery. Only `runAtStart` ever opens it.
   */
  private startWindow: { open: boolean; replacement: Promise<void> | null } | null = null;
  private status: CloudStatus = { state: 'pending', pending: 0, lastSyncedAt: null, error: null };
  /**
   * The cloud draft (its `seq`) that was last reported through `onRemoteDraftSetAside`. A draft
   * that stays in the cloud while the local one is not allowed to give way is met again by every
   * exchange; without this mark the teacher would be told about the same version each time, and
   * «Скрыть» would not last until the next autosave.
   */
  private reportedDraftSeq: number | null = null;

  /**
   * `onRemoteDraftSetAside` hears about every other device's draft that an exchange put into
   * recovery instead of letting it replace the open one (D-078), so that the interface can say so
   * and offer it. The engine itself stays free of interface.
   */
  constructor(
    private readonly repository: SceneRepository,
    private readonly backend: CloudBackend,
    private readonly onStatus: (status: CloudStatus) => void,
    private readonly onRemoteDraftSetAside: (envelope: DocumentEnvelope) => void = () => {},
  ) {
    const expectedScope = accountPersistenceScope(backend.accountId);
    if (repository.scope !== expectedScope) {
      throw new Error(`CloudSync requires ${expectedScope}, got ${repository.scope}`);
    }
  }

  get accountId(): string {
    return this.backend.accountId;
  }

  current(): CloudStatus {
    return this.status;
  }

  private emit(patch: Partial<CloudStatus>): CloudStatus {
    this.status = { ...this.status, ...patch };
    this.onStatus(this.status);
    return this.status;
  }

  /**
   * The whole sync. Parallel calls share a promise but do not lose a new trigger: a successful
   * active pass is repeated after them. An error ends the drain so that the offline queue does
   * not turn into an endless loop with no external retry event.
   */
  run(): Promise<CloudStatus> {
    if (this.running) {
      this.rerunRequested = true;
      return this.running;
    }
    this.running = this.drain().finally(() => {
      this.running = null;
    });
    return this.running;
  }

  /**
   * The sync that opens an account library, before any document is chosen. It may replace a clean
   * cached draft with the cloud's, and it is waited for — but only for `patienceMs`. On a network
   * that hangs, the library opens from the cache and the sync keeps going behind it, no longer
   * allowed to replace the draft: an answer that arrives after the teacher has been shown the
   * cached document goes to recovery like any other branch, so nothing under their hands changes
   * and nothing of the other device's is lost. `done` settles when the sync does.
   *
   * The permission is an explicit window, not a clock. `pullDraft` reads the cache, the queue and
   * the confirmed point between receiving the answer and writing it, so a deadline checked at
   * the answer could expire before the write. Instead the window is closed synchronously when
   * the patience runs out, `pullDraft` consults it in the very tick in which it starts the write
   * (and records that write), and this method waits for a write that had already started before
   * it reports "not in time". After `inTime: false` has resolved, nothing replaces the draft.
   */
  async runAtStart(patienceMs: number = START_SYNC_PATIENCE_MS): Promise<{ inTime: boolean; done: Promise<CloudStatus> }> {
    const window = { open: true, replacement: null as Promise<void> | null };
    this.startWindow = window;
    const done = this.run();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const patience = new Promise<false>((resolve) => {
      timer = setTimeout(() => {
        window.open = false;
        resolve(false);
      }, patienceMs);
    });
    const inTime = await Promise.race([done.then(() => true as const), patience]);
    clearTimeout(timer);
    window.open = false;
    // A write that began inside the window finishes before the document is read.
    if (window.replacement) await window.replacement.catch(() => {});
    return { inTime, done };
  }

  private async drain(): Promise<CloudStatus> {
    for (;;) {
      this.rerunRequested = false;
      const status = await this.exchange();
      if (status.state === 'error' || !this.rerunRequested) return status;
    }
  }

  private async exchange(): Promise<CloudStatus> {
    this.emit({ state: 'syncing', error: null });
    // «One retry per sync» is counted for the whole sync, not per operation, and the counter
    // lives here: without this limit two open devices get into a livelock on draft
    // autosaves — each resolves the other's 409 and immediately receives the next one.
    const retries = new RetryBudget(1);
    try {
      // Receive first, then send. In the opposite order a local edit could overwrite someone
      // else's before we learn about it, and the divergence would go unnoticed.
      await this.pull();
      await this.push(retries);
      const pending = await this.repository.pendingOperations(Number.MAX_SAFE_INTEGER);
      return this.emit({
        state: pending.length > 0 ? 'pending' : 'synced',
        pending: pending.length,
        lastSyncedAt: new Date().toISOString(),
        error: null,
      });
    } catch (error) {
      const pending = await this.repository.pendingOperations(Number.MAX_SAFE_INTEGER).catch(() => []);
      return this.emit({ state: 'error', pending: pending.length, error: message(error) });
    }
  }

  /**
   * Sending what has accumulated. The order of operations is preserved: it is the history of
   * changes.
   *
   * Each rejected operation is either repeated or removed from the queue for good — there is no
   * third behavior. A permanent refusal (`400`, `403`, `413`) goes to the «not sent» list and
   * does not block the queue; a temporary one leaves it untouched and stops the sync until the
   * next trigger.
   */
  private async push(retries: RetryBudget): Promise<void> {
    let head: number | null = null;
    for (;;) {
      const batch = await this.repository.pendingOperations(25);
      if (batch.length === 0) return;
      // The queue has not moved after a whole pass — there is nowhere to go: better to end the
      // sync than to spin on the same operation.
      if (batch[0].id === head) return;
      head = batch[0].id;
      for (const operation of batch) {
        try {
          if (operation.operation === 'delete') await this.pushDelete(operation, retries);
          else if (operation.operation === 'put-draft') await this.pushDraft(operation.envelope, retries);
          else await this.pushScene(operation.envelope);
        } catch (error) {
          if (error instanceof CloudRejectedError) {
            // The work is intact and lies on disk; it will not go to the cloud until the teacher
            // sends it again from the «not sent» list.
            await this.repository.rejectOperation(operation.id, error.message, error.code, appLocale());
            continue;
          }
          await this.repository.markOperationFailed(operation.id, message(error));
          throw error;
        }
        await this.repository.completeOperation(operation.id);
      }
      // The queue is re-read whole: resolving a divergence could itself have put work into it (a
      // copy of the cloud branch or a local edit under a new documentId), and stopping now would
      // leave it waiting for the next trigger.
    }
  }

  /**
   * Writing a named scene. The three outcomes of `409` from the contract matrix are resolved
   * here, and none of them leaves the work without an owner.
   */
  private async pushScene(envelope: DocumentEnvelope): Promise<void> {
    const synced = await this.repository.syncedPoint(envelope.documentId);
    let precondition: CloudPrecondition = synced?.seq ?? null;
    for (let attempt = 0; ; attempt += 1) {
      try {
        const ack = await this.backend.putScene(envelope, precondition);
        await this.repository.markSynced({
          documentId: envelope.documentId,
          revision: envelope.revision,
          seq: ack.seq,
        });
        return;
      } catch (error) {
        if (!(error instanceof CloudConflictError)) throw error;
        const current = error.current;
        // There is no row at all: our cursor is stale or the database was restored from a backup.
        if (current === null) {
          if (attempt > 0) throw error;
          precondition = null;
          continue;
        }
        if (current.deleted) {
          // Deletion wins: the row cannot be resurrected, so the local edit is kept as a
          // separate scene with a new documentId and a free title.
          await this.keepLocalAfterRemoteDelete(envelope.documentId);
          return;
        }
        // The scene was changed on another device after our pull. The cloud one lands alongside
        // as a separate scene, the local one stays in place and is not sent over someone else's.
        // The confirmed point for the row becomes the cloud one: without that the next send
        // would hit the same 409 again and create a second copy.
        if (current.document) await this.acceptAsCopy(current.document);
        await this.repository.markSynced({
          documentId: envelope.documentId,
          revision: current.document?.revision ?? envelope.revision,
          seq: current.seq,
        });
        return;
      }
    }
  }

  /**
   * Deletion is carried out in any case: an explicit confirmed deletion is the teacher's
   * decision, whereas an edit is not. But someone else's edit that the deletion caught goes to
   * recovery instead of disappearing.
   */
  private async pushDelete(
    operation: { documentId: string; seq: number | null },
    retries: RetryBudget,
  ): Promise<void> {
    // A scene that the cloud has never confirmed may be absent there altogether: deletion
    // never answers `404`, so the presented `seq` is immaterial in that case.
    try {
      await this.backend.deleteScene(operation.documentId, operation.seq ?? 0);
    } catch (error) {
      if (!(error instanceof CloudConflictError) || !error.current || !retries.spend()) throw error;
      if (error.current.document) await this.repository.preserveSceneRecovery(error.current.document);
      await this.backend.deleteScene(operation.documentId, error.current.seq);
    }
  }

  /**
   * The account draft. One retry per sync: someone else's branch goes to recovery, the local
   * draft and its queue stay in place, and the same 409 is not resolved again in this sync.
   */
  private async pushDraft(envelope: DocumentEnvelope, retries: RetryBudget): Promise<void> {
    const synced = await this.repository.draftSyncedPoint();
    let precondition: CloudPrecondition = synced?.seq ?? null;
    for (;;) {
      try {
        const ack = await this.backend.putDraft(envelope, precondition);
        await this.repository.markDraftSynced({
          documentId: envelope.documentId,
          revision: envelope.revision,
          seq: ack.seq,
        });
        return;
      } catch (error) {
        if (!(error instanceof CloudConflictError)) throw error;
        const current = error.current;
        if (current?.document) await this.setAsideRemoteDraft(current.document, current.seq);
        if (!retries.spend()) throw error;
        precondition = current === null || current.deleted ? null : current.seq;
      }
    }
  }

  /** Receiving what appeared or changed on another device. */
  private async pull(): Promise<void> {
    await this.pullDraft();
    const remote = await this.backend.listScenes(await this.repository.cloudCursor());
    const pendingOperations = await this.repository.pendingOperations(Number.MAX_SAFE_INTEGER);
    const pending = new Set(
      pendingOperations
        .filter((operation) => operation.operation !== 'put-draft')
        .map((operation) => operation.documentId),
    );
    const pendingDeletes = new Set(
      pendingOperations
        .filter((operation) => operation.operation === 'delete')
        .map((operation) => operation.documentId),
    );

    for (const { seq, envelope: incoming } of remote.changes) {
      const local = await this.repository.getScene(incoming.documentId);
      if (!local) {
        // Offline delete is represented by absence locally plus an outbox tombstone.
        // The still-present remote snapshot is stale until push applies that tombstone.
        if (pendingDeletes.has(incoming.documentId)) continue;
        await this.accept(incoming, seq);
        continue;
      }
      const synced = await this.repository.syncedPoint(incoming.documentId);
      // Our own write that arrived before its response: a break between the write on the server
      // and the confirmation is the ordinary course of events, not a divergence. The server makes
      // the same comparison before issuing a `409`; without it one lost packet would create a
      // second copy of the teacher's work.
      if (sameDocument(local, incoming)) {
        await this.repository.markSynced({ documentId: incoming.documentId, revision: incoming.revision, seq });
        continue;
      }
      const movedThere = synced === null || synced.seq !== seq;
      const movedHere = pending.has(incoming.documentId);

      // Both sides have moved away from the common ancestor. The local work stays in place, the
      // cloud one arrives alongside: it is not allowed to choose for the teacher which of the two
      // to lose.
      //
      // This branch is an optimization: it saves uploading hundreds of kilobytes that the server
      // would reject anyway. The authority belongs to the `409` response in `pushScene`, and both
      // branches resolve the divergence in the same way — otherwise the outcome would depend on
      // who got there first. The confirmed point becomes the cloud one, so a local edit waiting
      // in the queue is sent at the next step legitimately.
      if (movedHere && movedThere) {
        await this.acceptAsCopy(incoming);
        await this.repository.markSynced({ documentId: incoming.documentId, revision: incoming.revision, seq });
      } else if (movedThere) {
        await this.accept(incoming, seq);
      }
    }

    for (const tombstone of remote.deleted) {
      // A local edit of the same scene is resolved authoritatively at send time (`409` with
      // `current.deleted`), where it is kept as a separate scene. Taking it here would mean
      // deciding before the server has confirmed the deletion.
      if (pending.has(tombstone.documentId)) continue;
      await this.repository.removeRemoteScene(tombstone.documentId);
    }

    // A full list is the only case in which the absence of a scene proves a deletion.
    // In an incremental response a deletion arrives as a tombstone and has already been applied above.
    if (remote.full) {
      let cursor: string | null = null;
      do {
        const page: { items: DocumentEnvelope[]; cursor: string | null } = await this.repository.listScenes(cursor, 50);
        for (const local of page.items) {
          if (remote.seenIds.has(local.documentId) || pending.has(local.documentId)) continue;
          if ((await this.repository.syncedPoint(local.documentId)) === null) continue;
          await this.repository.removeRemoteScene(local.documentId);
        }
        cursor = page.cursor;
      } while (cursor);
    }

    // The cursor moves only after the whole response has been applied: on an interruption some
    // of the changes arrive once more, and that is cheaper than never learning of them.
    await this.repository.setCloudCursor(remote.seq);
  }

  /**
   * Putting the cloud's draft into the cache. The permission is asked at the last synchronous
   * moment before the write and the write is recorded in the same tick (`runAtStart`): no
   * `await` may separate the check from the call.
   */
  private replaceCachedDraft(incoming: DocumentEnvelope, seq: number): Promise<void> | null {
    const window = this.startWindow;
    if (!window || !window.open) return null;
    const write = this.repository.acceptRemoteDraft(incoming, seq);
    window.replacement = write;
    return write;
  }

  private async pullDraft(): Promise<void> {
    const remote = await this.backend.getDraft();
    // A missing or unparseable draft does not prove that a healthy local draft must be
    // deleted. Deleting a draft is not part of the current product contract.
    if (!remote.seen || !remote.document || remote.seq === null) return;
    const incoming = remote.document;
    const local = await this.repository.getDraft();
    if (!local) {
      // After the teacher has been shown a new document, an incoming draft must not appear
      // under it either: it waits in recovery.
      const write = this.replaceCachedDraft(incoming, remote.seq);
      if (write) await write;
      else await this.setAsideRemoteDraft(incoming, remote.seq);
      return;
    }
    // Our own draft that arrived before its response: it is not someone else's branch and has
    // no business in recovery.
    if (sameDocument(local, incoming)) {
      await this.repository.markDraftSynced({
        documentId: incoming.documentId,
        revision: incoming.revision,
        seq: remote.seq,
      });
      return;
    }
    const pending = (await this.repository.pendingOperations(Number.MAX_SAFE_INTEGER))
      .some((item) => item.operation === 'put-draft');
    const synced = await this.repository.draftSyncedPoint();
    // There is one draft row, but its documentId changes, so the row's `seq` is compared, not
    // the revision number: from a common ancestor both sides give the same number.
    const movedThere = synced === null || synced.seq !== remote.seq;
    if (!movedThere) return;
    // The active local draft and its queue stay in place, and the remote branch is kept
    // available in recovery. Only the starting hydration, before a React document is chosen,
    // may replace a clean cache in place.
    const write = pending ? null : this.replaceCachedDraft(incoming, remote.seq);
    if (write) await write;
    else await this.setAsideRemoteDraft(incoming, remote.seq);
  }

  /**
   * Another device's draft goes to recovery and the teacher is told. Both `pullDraft` and a
   * `409` on our own send come here: after the latter the cloud no longer holds that version
   * (this device's retry overwrites it), so recovery is the only place it lives. The pull that
   * precedes every push has normally reported the same `seq` already; the mark keeps it to one
   * notice.
   */
  private async setAsideRemoteDraft(incoming: DocumentEnvelope, seq: number): Promise<void> {
    await this.repository.preserveDraftRecovery(incoming);
    if (this.reportedDraftSeq === seq) return;
    this.reportedDraftSeq = seq;
    this.onRemoteDraftSetAside(incoming);
  }

  /**
   * A deletion arrived against a local edit. The former row stays a tombstone, and the work
   * the deletion caught lands as a separate scene: the deletion wins but takes nothing with it.
   */
  private async keepLocalAfterRemoteDelete(documentId: string): Promise<void> {
    const local = await this.repository.getScene(documentId);
    if (!local) return;
    // The former row goes first — with it the title is freed, so the work usually keeps its
    // name instead of getting a suffix out of the blue.
    await this.repository.removeRemoteScene(documentId);
    const desired = cleanSceneTitle(local.payload.scene.title);
    const title = desired ? await this.repository.suggestUniqueSceneTitle(desired) : '';
    const copy = copyDocument(local.payload, 'user');
    await this.repository.saveScene({ ...copy, scene: { ...copy.scene, title } }, null, undefined, { preserveGeneratedTitle: true });
  }

  /** A title is unique and local: an incoming scene must not take someone else's name. */
  private async accept(incoming: DocumentEnvelope, seq: number): Promise<void> {
    const title = cleanSceneTitle(incoming.payload.scene.title);
    const clash = title ? await this.repository.findSceneByTitle(title) : null;
    if (clash && clash.documentId !== incoming.documentId) {
      await this.acceptAsCopy(incoming);
      return;
    }
    await this.repository.acceptRemoteScene(incoming, seq);
  }

  private async acceptAsCopy(incoming: DocumentEnvelope): Promise<void> {
    const desired = cleanSceneTitle(incoming.payload.scene.title);
    const unique = desired ? await this.repository.suggestUniqueSceneTitle(desired, undefined, true) : '';
    const copy = copyDocument(incoming.payload, 'user');
    await this.repository.saveScene({ ...copy, scene: { ...copy.scene, title: unique } }, null, undefined, { preserveGeneratedTitle: true });
  }

  async publishShare(record: ShareRecord): Promise<void> {
    await this.backend.publishShare(record);
  }

  async fetchShare(shareId: string): Promise<ShareFetchOutcome> {
    return this.backend.fetchShare(shareId);
  }

  async listPublishedShares(): Promise<PublishedShare[]> {
    return this.backend.listPublishedShares();
  }
}
