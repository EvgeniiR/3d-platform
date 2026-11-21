import { encodeDocumentEnvelope, encodeDocumentPayload } from './documentPayload';
import { tr } from '../i18n/messages';
import type { AppLocale } from '../i18n/locale';
import { copyDocument, createDocumentId, envelopeDocument, type DocumentEnvelope, type ReadDocumentEnvelope } from './document';
import { jsonIdentity } from './jsonIdentity';
import { validateDocumentState } from './persist';
import type {
  ArchiveImport,
  ArchiveImportResult,
  CloudSyncPoint,
  DraftSnapshot,
  DraftWrite,
  DocumentDurability,
  DurableKind,
  OutboxOperation,
  RejectedOperation,
  ScenePage,
} from './repository';

/**
 * The rules of the repository that do not depend on where the bytes lie.
 *
 * `IndexedDbSceneRepository` and `MemorySceneRepository` both implement the `SceneRepository`
 * contract; every rule that decides what is kept, dropped, ordered or queued is written once
 * here as a pure function over plain records, and the two adapters only move records in and out
 * of their storage.
 */

/**
 * The check at the read boundary.
 *
 * Storage outlives the format, so every record is read through the parser rather than trusted.
 * What comes back is the parsed document, not the stored bytes: a record of an older version is
 * migrated on the way in (`parseDocument`), and handing the caller the raw payload would hand it
 * the shape the current app no longer speaks. A record the parser cannot read at all stays
 * visible and marked, to be exported as a file.
 */
export function checkFormat(envelope: DocumentEnvelope<unknown>): ReadDocumentEnvelope;
export function checkFormat(envelope: null): null;
export function checkFormat(envelope: DocumentEnvelope<unknown> | null): ReadDocumentEnvelope | null;
export function checkFormat(envelope: DocumentEnvelope<unknown> | null): ReadDocumentEnvelope | null {
  if (!envelope) return null;
  const document = validateDocumentState(envelope.payload);
  if (!document) return { ...envelope, incompatible: true };
  const { incompatible: _incompatible, ...metadata } = envelope;
  return { ...metadata, payload: document };
}

// ---------------------------------------------------------------------------------------------
// Titles

export function cleanSceneTitle(title: string): string {
  return title.normalize('NFC').trim().replace(/\s+/g, ' ');
}

/**
 * The uniqueness key of a title.
 *
 * Case folding is deliberately locale-independent: `toLocaleLowerCase('ru-RU')` would mean
 * that the same title is unique for one user and repeats for another — and the key is also
 * stored (an index here, a lock document in the cloud), so the rule can no longer be changed
 * retroactively. `toLowerCase` is the Unicode rule common to all, identical in any browser and
 * in any interface language.
 */
export function sceneTitleKey(title: string): string {
  return cleanSceneTitle(title).toLowerCase();
}

/** An untitled scene (import, recovery) takes no part in uniqueness: its key is its own id. */
export function storedTitleKey(envelope: DocumentEnvelope<unknown>): string {
  return envelope.title ? sceneTitleKey(envelope.title) : `\u0000${envelope.documentId}`;
}

/** The keys other scenes already hold; the scene being renamed does not collide with itself. */
export function usedTitleKeys(scenes: readonly DocumentEnvelope<unknown>[], excludeDocumentId?: string): Set<string> {
  return new Set(scenes.filter((item) => item.documentId !== excludeDocumentId).map(storedTitleKey));
}

export function nextUniqueTitle(baseTitle: string, usedKeys: ReadonlySet<string>, forceSuffix = false): string {
  const base = cleanSceneTitle(baseTitle) || tr('Без названия');
  if (!forceSuffix && !usedKeys.has(sceneTitleKey(base))) return base;
  let suffix = 2;
  while (usedKeys.has(sceneTitleKey(`${base} (${suffix})`))) suffix += 1;
  return `${base} (${suffix})`;
}

/** Newest first; equal moments fall back to the id so that the order never depends on storage. */
export function byRecency(a: DocumentEnvelope<unknown>, b: DocumentEnvelope<unknown>): number {
  return b.updatedAt.localeCompare(a.updatedAt) || a.documentId.localeCompare(b.documentId);
}

const SCENE_PAGE_LIMIT = 50;

export function pageOf(all: readonly ReadDocumentEnvelope[], cursor: string | null, limit: number): ScenePage {
  const start = cursor ? Math.max(0, all.findIndex((item) => item.documentId === cursor) + 1) : 0;
  const items = all.slice(start, start + Math.max(1, Math.min(limit, SCENE_PAGE_LIMIT)));
  return { items, cursor: start + items.length < all.length ? (items.at(-1)?.documentId ?? null) : null };
}

// ---------------------------------------------------------------------------------------------
// The recovery shelf

const RECOVERY_LIMIT = 5;

/** The shelf is read newest first; equal moments fall back to the id, as for the library. */
const recoveryOrder = byRecency;

/** The part of the shelf a reader gets: newest first, never more than the shelf holds. */
export function recoveryView<T extends DocumentEnvelope<unknown>>(shelved: readonly T[], limit: number = RECOVERY_LIMIT): T[] {
  return [...shelved].sort(recoveryOrder).slice(0, Math.max(0, Math.min(RECOVERY_LIMIT, limit)));
}

/**
 * What putting `envelope` on the shelf does to the entries already there.
 *
 * Five recovery slots hold five different works, not five snapshots of one. Every replacement
 * stamps a fresh `updatedAt`, so moving between two scenes would shelve the same two documents
 * again and again: the list would offer one scene several times in an identical state and evict
 * the works that really have nowhere else to live. A document therefore occupies a single slot
 * holding its latest shelved state — the same rule for a draft put aside on open and for a
 * remote branch preserved by cloud exchange. A snapshot older than the one already shelved for
 * its work is ignored (`null`). Otherwise `remove` lists the entries to delete (the earlier
 * snapshots of this work and whatever the limit pushes off, oldest first) and `saved` is the
 * entry to store, or null when it is itself the oldest of a full shelf.
 */
export function planRecoveryShelving<T extends DocumentEnvelope<unknown>>(
  shelved: readonly T[],
  envelope: DocumentEnvelope<unknown>,
): { saved: DocumentEnvelope<unknown> | null; remove: T[] } | null {
  if (shelved.some((item) => item.documentId === envelope.documentId && item.updatedAt.localeCompare(envelope.updatedAt) > 0)) {
    return null;
  }
  const saved: DocumentEnvelope<unknown> = { ...envelope, source: 'recovery' };
  const earlier = shelved.filter((item) => item.documentId === envelope.documentId);
  const others = shelved.filter((item) => item.documentId !== envelope.documentId);
  const ranked = [...others, saved].sort(recoveryOrder);
  const overflow = ranked.slice(RECOVERY_LIMIT);
  return {
    saved: overflow.includes(saved) ? null : saved,
    remove: [...earlier, ...others.filter((item) => overflow.includes(item))],
  };
}

// ---------------------------------------------------------------------------------------------
// Drafts this version could not read

const UNREADABLE_LIMIT = 5;

/** A draft put aside, with the moment it was put aside. */
export interface ShelvedUnreadable {
  pinned?: boolean;
  envelope: DocumentEnvelope<unknown>;
  shelvedAt: string;
}

/** Most recently put aside first; equal moments fall back to the id. */
export function unreadableOrder(a: ShelvedUnreadable, b: ShelvedUnreadable): number {
  return b.shelvedAt.localeCompare(a.shelvedAt) || a.envelope.documentId.localeCompare(b.envelope.documentId);
}

/**
 * What putting a draft the parser refused aside does to the ones already there.
 *
 * What is put aside follows the rule of the saved scenes, not the five-slot recovery shelf: it
 * appears through an event the teacher did not cause and leaves through their own «Delete». The
 * limit only keeps the space finite; it is reached where a teacher loses work week after week,
 * a situation a shelf is the wrong cure for anyway. Reading the same unreadable record again
 * neither refreshes it nor adds a second copy (`null`); otherwise the entries beyond the limit
 * are returned for deletion.
 */
export function planUnreadableShelving<T extends ShelvedUnreadable>(
  shelved: readonly T[],
  incoming: ShelvedUnreadable,
): { remove: T[] } | null {
  if (shelved.some((item) => item.envelope.documentId === incoming.envelope.documentId)) return null;
  if (incoming.pinned) return { remove: [] };
  const ranked = [...shelved.filter((item) => !item.pinned), incoming].sort(unreadableOrder);
  return { remove: ranked.slice(UNREADABLE_LIMIT).filter((item): item is T => item !== incoming) };
}

// ---------------------------------------------------------------------------------------------
// The outbox

/** An operation before the storage gives it its id. */
export type NewOutboxOperation = OutboxOperation extends infer O
  ? O extends unknown
    ? Omit<O, 'id' | 'lastError' | 'lastErrorCode'>
    : never
  : never;

export function putOperation(envelope: ReadDocumentEnvelope, createdAt: string = envelope.updatedAt): NewOutboxOperation {
  return { operation: 'put', documentId: envelope.documentId, envelope, createdAt };
}

/** A deletion carries away the `seq` the cloud had confirmed for the row, or null when it had none. */
export function deleteOperation(documentId: string, seq: number | null): NewOutboxOperation {
  return { operation: 'delete', documentId, seq, createdAt: new Date().toISOString() };
}

export function putDraftOperation(envelope: ReadDocumentEnvelope): NewOutboxOperation {
  return { operation: 'put-draft', documentId: envelope.documentId, envelope, createdAt: envelope.updatedAt };
}

/**
 * The outbox needs only the last draft snapshot: intermediate autosaves are not user history.
 * A new draft operation replaces every queued one.
 */
export function isSupersededByDraft(operation: OutboxOperation<DocumentEnvelope<unknown>>): boolean {
  return operation.operation === 'put-draft';
}

/** The queue is read in the order the changes appeared. */
export function firstOperations<T extends { id: number }>(operations: readonly T[], limit: number): T[] {
  return [...operations].sort((a, b) => a.id - b.id).slice(0, Math.max(1, limit));
}

/** A rejected operation remembers the work's title: a person reads the list, not a machine. */
export function rejectedEntry(
  operation: OutboxOperation<DocumentEnvelope<unknown>>,
  reason: string,
  code?: string,
  locale?: AppLocale,
): Omit<RejectedOperation, 'id'> {
  return {
    operation: operation.operation,
    documentId: operation.documentId,
    revision: operation.operation === 'delete' ? null : operation.envelope.revision,
    title: operation.operation === 'delete' ? '' : operation.envelope.title,
    reason,
    ...(code ? { code } : {}),
    ...(locale ? { locale } : {}),
    rejectedAt: new Date().toISOString(),
  };
}

/**
 * What «Send again» queues for a rejected operation.
 *
 * It is the current local copy, not the rejected one: the queue must remain the history of what
 * lies on disk. When the work no longer exists (it was deleted after the refusal) there is
 * nothing to send, and the record leaves the list anyway — it no longer says anything.
 */
export function retryOperation(
  entry: RejectedOperation,
  local: { draft: ReadDocumentEnvelope | null; scene: ReadDocumentEnvelope | null },
): NewOutboxOperation | null {
  if (entry.code === 'unreadable-remote-draft' || entry.code === 'unreadable-remote' || entry.code === 'unreadable-local') return null;
  if (entry.operation === 'delete') return deleteOperation(entry.documentId, null);
  if (entry.operation === 'put-draft') return local.draft ? putDraftOperation(local.draft) : null;
  return local.scene ? putOperation(local.scene, new Date().toISOString()) : null;
}

// ---------------------------------------------------------------------------------------------
// Durability

/** What the cloud exchange knows about one account namespace, as the durability question needs it. */
export interface DurabilityFacts {
  pending: readonly OutboxOperation<DocumentEnvelope<unknown>>[];
  rejected: readonly RejectedOperation[];
  synced: CloudSyncPoint | null;
  confirmed?: boolean;
}

/**
 * Where a written revision lies: on the device alone, queued for the cloud, refused by it or
 * confirmed by it. `null` when the revision is no longer the one stored. `account` is null for
 * the device namespace, which has no cloud to wait for.
 */
export function resolveDurability(
  kind: DurableKind,
  documentId: string,
  revision: number,
  current: DocumentEnvelope<unknown> | null,
  facts: DurabilityFacts | null,
): DocumentDurability | null {
  if (!current || current.documentId !== documentId || current.revision !== revision) return null;
  const at = (location: DocumentDurability['location'], error: string | null = null): DocumentDurability => ({
    kind,
    documentId,
    revision,
    location,
    error,
  });
  if (!facts) return at('device');
  const wanted = kind === 'draft' ? 'put-draft' : 'put';
  const pending = facts.pending.find(
    (operation) =>
      operation.documentId === documentId &&
      operation.operation === wanted &&
      operation.envelope.revision === revision &&
      operation.envelope.updatedAt === current.updatedAt &&
      jsonIdentity(operation.envelope.payload) === jsonIdentity(current.payload),
  );
  if (pending)
    return {
      ...(pending.lastError ? at('failed', pending.lastError) : at('queued')),
      queued: true,
      ...(pending.lastErrorCode === 'unreadable-remote-draft' ? { blocked: true } : {}),
    };
  const rejected = facts.rejected.find((item) => item.operation === wanted && item.documentId === documentId && item.revision === revision);
  if (rejected) return at('failed', rejected.reason);
  // A revision has arrived only if the cloud confirmed it for exactly this document.
  const arrived =
    facts.confirmed === true &&
    facts.synced?.documentId === documentId &&
    facts.synced.revision === revision &&
    (facts.synced.updatedAt === undefined || facts.synced.updatedAt === current.updatedAt);
  return at(arrived ? 'synced' : 'queued');
}

/** A queued raw document crosses the same normalized read boundary as the library. */
export function readOutboxOperation(operation: OutboxOperation<DocumentEnvelope<unknown>>): OutboxOperation {
  return operation.operation === 'delete' ? operation : { ...operation, envelope: checkFormat(operation.envelope) };
}

/** Raw recovery work is preserved exactly when current validation cannot read it. */
export function storedEnvelope(envelope: DocumentEnvelope<unknown>): DocumentEnvelope<unknown> {
  try {
    const parsed = checkFormat({ ...envelope, payload: encodeDocumentPayload(envelope.payload) });
    return parsed.incompatible ? envelope : encodeDocumentEnvelope(parsed);
  } catch {
    return envelope;
  }
}

/** Legacy rows get their token from the original bytes until the first committed write. */
export function draftToken(envelope: DocumentEnvelope<unknown> | null, token?: string): string | null {
  return envelope ? (token ?? jsonIdentity(envelope)) : null;
}

export function planDraftCommit(current: DraftSnapshot, write: DraftWrite) {
  const conflict = current.token !== write.expected;
  const same =
    current.envelope && !current.envelope.incompatible && jsonIdentity(current.envelope.payload) === jsonIdentity(write.document);
  const changed = !same || write.replace;
  const displaced = changed && current.envelope && (write.replace || conflict) ? current.envelope : null;
  // A divergent edition of the same task gets a stable shelf identity for its writing tab.
  const branch =
    displaced && !displaced.incompatible
      ? envelopeDocument(
          {
            ...displaced.payload,
            documentId: conflict
              ? current.writer
                ? `${current.writer}:${displaced.documentId}`
                : createDocumentId()
              : displaced.documentId,
          },
          displaced,
        )
      : displaced;
  return {
    conflict: conflict && !same,
    updateHistory:
      !conflict ||
      changed ||
      current.history?.documentId !== write.document.documentId ||
      current.history.revision !== write.document.revision,
    token: changed || !current.token ? createDocumentId() : current.token,
    envelope: changed ? envelopeDocument(write.document, write.replace || conflict ? undefined : (current.envelope ?? undefined)) : null,
    displaced: branch,
  };
}

export function planArchiveImport(
  archive: ArchiveImport,
  current: readonly DocumentEnvelope<unknown>[],
): {
  scenes: DocumentEnvelope[];
  result: ArchiveImportResult;
} {
  const ids = new Set(current.map((item) => item.documentId));
  const titles = usedTitleKeys(current);
  let renamed = 0;
  const scenes = archive.scenes.map((item) => {
    const payload = ids.has(item.documentId)
      ? copyDocument(item.payload, 'import')
      : {
          ...item.payload,
          provenance: { ...item.payload.provenance, source: 'import' as const },
        };
    ids.add(payload.documentId);
    const desired = cleanSceneTitle(payload.scene.title);
    const title = desired ? nextUniqueTitle(desired, titles) : '';
    if (title) titles.add(sceneTitleKey(title));
    if (title !== payload.scene.title) renamed++;
    return envelopeDocument({ ...payload, scene: { ...payload.scene, title } }, item);
  });
  return { scenes, result: { imported: scenes.length, renamed, alreadyImported: false } };
}

export function localSceneCopy(envelope: DocumentEnvelope, scenes: readonly DocumentEnvelope<unknown>[], forceSuffix: boolean) {
  const copy = copyDocument(envelope.payload);
  const desired = cleanSceneTitle(copy.scene.title);
  const title = desired ? nextUniqueTitle(desired, usedTitleKeys(scenes), forceSuffix) : '';
  return envelopeDocument({ ...copy, scene: { ...copy.scene, title } });
}

export function sceneWithStatus(scene: DocumentEnvelope<unknown>, facts: DurabilityFacts | null): ReadDocumentEnvelope {
  const value = resolveDurability('scene', scene.documentId, scene.revision, scene, facts);
  const sync =
    value?.location === 'device' ? 'local' : value?.location === 'synced' ? 'synced' : value?.location === 'failed' ? 'failed' : 'pending';
  return { ...checkFormat(scene), sync };
}

/** Acknowledgement belongs to the actual envelope, even when branch clocks and revisions coincide. */
export function confirmsEnvelope(current: DocumentEnvelope<unknown>, sent: ReadDocumentEnvelope): boolean {
  const parsed = checkFormat(current);
  return (
    Boolean(parsed.incompatible) === Boolean(sent.incompatible) &&
    parsed.documentId === sent.documentId &&
    parsed.revision === sent.revision &&
    parsed.updatedAt === sent.updatedAt &&
    jsonIdentity(parsed.payload) === jsonIdentity(sent.payload)
  );
}
