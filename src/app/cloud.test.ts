import { readablePayload } from '../test/documentPayload';
import { describe, expect, it } from 'vitest';
import {
  CloudConflictError,
  CloudRejectedError,
  CloudSync,
  CloudUnauthenticatedError,
  type CloudBackend,
  type CloudDraftSnapshot,
  type CloudPrecondition,
  type CloudSceneList,
  type CloudWriteAck,
} from './cloud';
import { copyDocument, type DocumentEnvelope, type DocumentState } from './document';
import { MemorySceneRepository } from './memoryRepository';
import { shareRecord, type ShareRecord } from './share';
import { createInitialState, reducer, toDocumentState } from './store';
import {
  MemoryCloudBackend,
  cloudDraft,
  cloudScene,
  cloudScenes,
  deleteSceneElsewhere,
  forgetSceneElsewhere,
  emptyMemoryCloudAccount,
  writeDraftElsewhere,
  writeSceneElsewhere,
  type MemoryCloudCall,
  type MemoryCloudShares,
} from '../testing/memoryCloud';

function named(title: string): DocumentState {
  return toDocumentState(reducer(createInitialState(), { type: 'set-scene-title', title }));
}

/**
 * A real model of the contract (`MemoryCloudBackend`) plus the handles with which the test
 * imitates the network: a failing call, a delay in the middle of a send, and a record this
 * version does not understand. The mechanics of `seq`, tombstone and `409` are not replaced —
 * otherwise the test would check not the behavior the migration was undertaken for.
 */
class TestCloud implements CloudBackend {
  readonly account = emptyMemoryCloudAccount();
  readonly shares: MemoryCloudShares = new Map();
  /** How many more calls must fail — this is how work without a network is checked. */
  failures = 0;
  listFailures = 0;
  /** The session has expired: every call is refused with 401, as the HTTP backend reports it. */
  sessionExpired = false;
  /** Records whose payload this version cannot read: the id is visible, the document is not. */
  seenOnly = new Set<string>();
  putSceneStarted: (() => void) | null = null;
  putSceneBarrier: Promise<void> | null = null;
  /** A network that hangs: the draft request neither answers nor fails until this is released. */
  getDraftBarrier: Promise<void> | null = null;
  private readonly inner: MemoryCloudBackend;

  constructor(readonly accountId = 'teacher') {
    this.inner = new MemoryCloudBackend(accountId, this.account, this.shares, async (call: MemoryCloudCall) => {
      if (call === 'listScenes' && this.listFailures > 0) {
        this.listFailures -= 1;
        throw new Error('list unavailable');
      }
      if (this.failures > 0) {
        this.failures -= 1;
        throw new Error('network unavailable');
      }
      if (this.sessionExpired) throw new CloudUnauthenticatedError('session expired');
      if (call === 'getDraft' && this.getDraftBarrier) await this.getDraftBarrier;
      if (call === 'putScene') {
        this.putSceneStarted?.();
        if (this.putSceneBarrier) await this.putSceneBarrier;
      }
    });
  }

  putScene(envelope: DocumentEnvelope, precondition: CloudPrecondition): Promise<CloudWriteAck> {
    return this.inner.putScene(envelope, precondition);
  }

  deleteScene(documentId: string, seq: number): Promise<CloudWriteAck> {
    return this.inner.deleteScene(documentId, seq);
  }

  async listScenes(since: number): Promise<CloudSceneList> {
    const list = await this.inner.listScenes(since);
    return { ...list, seenIds: new Set([...list.seenIds, ...this.seenOnly]) };
  }

  putDraft(envelope: DocumentEnvelope, precondition: CloudPrecondition): Promise<CloudWriteAck> {
    return this.inner.putDraft(envelope, precondition);
  }

  getDraft(): Promise<CloudDraftSnapshot> {
    return this.inner.getDraft();
  }

  publishShare(record: ShareRecord): Promise<void> {
    return this.inner.publishShare(record);
  }

  fetchShare(shareId: string) {
    return this.inner.fetchShare(shareId);
  }

  listPublishedShares() {
    return this.inner.listPublishedShares();
  }

  /** What is in the cloud — for the test's assertions. */
  scenes(): DocumentEnvelope[] {
    return cloudScenes(this.account);
  }

  scene(documentId: string): DocumentEnvelope | null {
    return cloudScene(this.account, documentId);
  }

  draft(): DocumentEnvelope | null {
    return cloudDraft(this.account);
  }

  /** A write made by another device. */
  writeElsewhere(envelope: DocumentEnvelope): number {
    return writeSceneElsewhere(this.account, envelope);
  }

  deleteElsewhere(documentId: string): number {
    return deleteSceneElsewhere(this.account, documentId);
  }

  writeDraftElsewhere(envelope: DocumentEnvelope): number {
    return writeDraftElsewhere(this.account, envelope);
  }

  /** The scene was deleted on another device, and its tombstone has had time to be collected. */
  forgetElsewhere(documentId: string): void {
    forgetSceneElsewhere(this.account, documentId);
  }
}

/** A repository whose reads and whose draft write can be held, to place the deadline between them. */
class GatedRepository extends MemorySceneRepository {
  syncedPointGate: Promise<void> | null = null;
  getDraftGate: Promise<void> | null = null;
  acceptGate: Promise<void> | null = null;
  acceptStarted = 0;

  override async readDraft(...args: Parameters<MemorySceneRepository['readDraft']>) {
    if (this.getDraftGate) await this.getDraftGate;
    return super.readDraft(...args);
  }

  override async draftSyncedPoint(...args: Parameters<MemorySceneRepository['draftSyncedPoint']>) {
    if (this.syncedPointGate) await this.syncedPointGate;
    return super.draftSyncedPoint(...args);
  }

  override async acceptRemoteDraft(...args: Parameters<MemorySceneRepository['acceptRemoteDraft']>) {
    this.acceptStarted += 1;
    if (this.acceptGate) await this.acceptGate;
    return super.acceptRemoteDraft(...args);
  }
}

function gate(): { held: Promise<void>; release: () => void } {
  let release: () => void = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  return { held, release };
}

const later = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

function sync(repository: MemorySceneRepository, backend: CloudBackend): CloudSync {
  return new CloudSync(repository, backend, () => {});
}

function accountRepository(): MemorySceneRepository {
  return new MemorySceneRepository({}, 'account:teacher');
}

describe('cloud sync', () => {
  it('preserves generated titles when remote edits or deletion require a recovery copy', async () => {
    for (const deleted of [false, true]) {
      const repository = accountRepository();
      const backend = new TestCloud();
      const engine = sync(repository, backend);
      const options = { preserveGeneratedTitle: true };
      const local = await repository.saveScene(toDocumentState(createInitialState()), null, undefined, options);
      await engine.run();
      await repository.saveScene({ ...local.payload, revision: local.revision + 1 }, local.revision, undefined, options);
      backend.putSceneStarted = () => {
        backend.putSceneStarted = null;
        if (deleted) backend.deleteElsewhere(local.documentId);
        else
          backend.writeElsewhere({
            ...backend.scene(local.documentId)!,
            revision: local.revision + 5,
            payload: { ...local.payload, revision: local.revision + 5 },
          });
      };
      expect((await engine.run()).state).toBe('synced');
      const scenes = (await repository.listScenes()).items;
      expect(scenes).toHaveLength(deleted ? 1 : 2);
      expect(scenes.every((scene) => scene.title === '' && readablePayload(scene).scene.title === '')).toBe(true);
      expect(backend.scenes().every((scene) => scene.title === '')).toBe(true);
    }
  });
  it('sends what was saved and reports that everything arrived', async () => {
    const repository = accountRepository();
    const backend = new TestCloud();
    await repository.saveScene(named('Урок о кубе'), null);

    const status = await sync(repository, backend).run();
    expect(status.state).toBe('synced');
    expect(status.pending).toBe(0);
    expect(backend.scenes()).toHaveLength(1);
    expect(await repository.pendingDocumentIds()).toEqual(new Set());
  });

  it('without a network the work stays here and goes out on the next attempt', async () => {
    const repository = accountRepository();
    const backend = new TestCloud();
    const engine = sync(repository, backend);
    await repository.saveScene(named('Без сети'), null);

    backend.failures = 1;
    const failed = await engine.run();
    expect(failed.state).toBe('error');
    expect(failed.pending).toBe(1);
    expect(backend.scenes()).toHaveLength(0);

    const retried = await engine.run();
    expect(retried.state).toBe('synced');
    expect(backend.scenes()).toHaveLength(1);
  });

  it('picks up a save whose refresh came during an active send', async () => {
    const repository = accountRepository();
    const backend = new TestCloud();
    const engine = sync(repository, backend);
    const first = await repository.saveScene(named('Первая ревизия'), null);
    let releasePut!: () => void;
    const putStarted = new Promise<void>((resolve) => {
      backend.putSceneStarted = resolve;
    });
    backend.putSceneBarrier = new Promise<void>((resolve) => {
      releasePut = resolve;
    });

    const active = engine.run();
    await putStarted;
    const secondDocument = {
      ...first.payload,
      revision: first.revision + 1,
      scene: { ...first.payload.scene, title: 'Вторая ревизия' },
    };
    const second = await repository.saveScene(secondDocument, first.revision);
    const joined = engine.run();
    expect(joined).toBe(active);
    releasePut();

    const status = await joined;
    expect(status).toMatchObject({ state: 'synced', pending: 0 });
    expect(backend.scene(first.documentId)).toMatchObject({
      documentId: first.documentId,
      revision: second.revision,
      title: 'Вторая ревизия',
    });
    expect(await repository.pendingOperations()).toEqual([]);
  });

  it('accepts a scene that appeared on another device', async () => {
    const repository = accountRepository();
    const backend = new TestCloud();
    const elsewhere = named('С другого компьютера');
    backend.writeElsewhere({
      envelope: 'stereometry-envelope',
      version: 1,
      documentId: elsewhere.documentId,
      revision: 1,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
      source: 'user',
      title: 'С другого компьютера',
      payload: elsewhere,
    });

    await sync(repository, backend).run();
    expect((await repository.getScene(elsewhere.documentId))?.title).toBe('С другого компьютера');
  });

  it('the second sync requests only the changes, not the whole library', async () => {
    const repository = accountRepository();
    const backend = new TestCloud();
    const engine = sync(repository, backend);
    await repository.saveScene(named('Первая'), null);
    await engine.run();
    // The first sync reads the list before it sends the queue, so only the next one moves the
    // cursor: it is the one that must see what was already sent.
    await engine.run();

    // The cursor moves only after the response has been fully applied, so from here on the sync
    // asks «what changed after it» instead of downloading the whole library again.
    const since = await repository.cloudCursor();
    expect(since).toBeGreaterThan(0);
    const next = await backend.listScenes(since);
    expect(next.full).toBe(false);
    expect(next.changes).toEqual([]);
  });

  it('a divergence keeps both works instead of choosing one', async () => {
    const repository = accountRepository();
    const backend = new TestCloud();
    const engine = sync(repository, backend);

    const local = await repository.saveScene(named('Общая сцена'), null);
    await engine.run();

    // Here we edit and do not manage to send…
    const here = { ...local.payload, revision: local.revision + 1 };
    await repository.saveScene(here, local.revision);
    // …while there the same scene has moved on.
    backend.writeElsewhere({
      ...backend.scene(local.documentId)!,
      revision: local.revision + 5,
      updatedAt: '2030-01-01T00:00:00.000Z',
      payload: { ...local.payload, revision: local.revision + 5 },
    });
    backend.failures = 1; // the send failed — the local edit stayed in the queue

    await engine.run();
    await engine.run();

    const titles = (await repository.listScenes()).items.map((item) => item.title);
    expect(titles).toHaveLength(2);
    expect(titles.filter((title) => title.startsWith('Общая сцена'))).toHaveLength(2);
  });

  it('uploads both different branches with identical revisions and timestamps after a pull/push race', async () => {
    const repository = accountRepository();
    const backend = new TestCloud();
    const engine = sync(repository, backend);
    const original = await repository.saveScene(named('Common title'), null);
    await engine.run();

    const localStatement = { mode: 'plain', text: 'Written locally', edited: true } as const;
    const remoteStatement = { mode: 'plain', text: 'Written remotely', edited: true } as const;
    const local = await repository.saveScene(
      {
        ...original.payload,
        revision: original.revision + 1,
        statement: localStatement,
      },
      original.revision,
    );
    backend.putSceneStarted = () => {
      backend.putSceneStarted = null;
      backend.writeElsewhere({ ...local, payload: { ...local.payload, statement: remoteStatement } });
    };

    expect(await engine.run()).toMatchObject({ state: 'synced', pending: 0 });
    await engine.run();
    await engine.run();
    expect(backend.scenes()).toHaveLength(2);
    expect(backend.scene(original.documentId)?.payload.statement).toEqual(localStatement);
    expect(backend.scenes().find((item) => item.documentId !== original.documentId)?.payload.statement).toEqual(remoteStatement);
    expect(await repository.pendingOperations()).toHaveLength(0);
    expect(await repository.documentDurability('scene', local.documentId, local.revision)).toMatchObject({ location: 'synced' });
  });

  it('retains the original and its queued edit until a failed tombstone copy can be retried', async () => {
    const options = { failWrites: false };
    const repository = new MemorySceneRepository(options, 'account:teacher');
    const backend = new TestCloud();
    const engine = sync(repository, backend);
    const original = await repository.saveScene(named('Scene deleted remotely'), null);
    await engine.run();
    const branch = await repository.saveScene(
      {
        ...original.payload,
        revision: original.revision + 1,
        statement: { mode: 'plain', text: 'Keep this local edit', edited: true },
      },
      original.revision,
    );
    backend.putSceneStarted = () => {
      backend.putSceneStarted = null;
      backend.deleteElsewhere(original.documentId);
      options.failWrites = true;
    };
    expect(await engine.run()).toMatchObject({ state: 'error', pending: 1 });
    expect((await repository.getScene(original.documentId))?.payload).toEqual(branch.payload);
    options.failWrites = false;
    expect(await engine.run()).toMatchObject({ state: 'synced', pending: 0 });
    expect(backend.scenes()).toHaveLength(1);
    expect(backend.scenes()[0].documentId).not.toBe(original.documentId);
    expect(backend.scenes()[0].payload.statement).toEqual(branch.payload.statement);
  });

  it('keeps an unreadable conflicting draft verbatim and resumes the local queue when it becomes readable', async () => {
    const repository = accountRepository();
    const backend = new TestCloud();
    const engine = sync(repository, backend);
    const raw = { documentId: 'from-future', title: 'Newer draft', payload: { version: 1000, extra: ['retain', 'me'] } };
    const local = await repository.saveDraft(named('Local draft'));
    const namedAfter = await repository.saveScene(named('Other work can sync'), null);
    const originalPut = backend.putDraft.bind(backend);
    let writes = 0;
    let unreadable = false;
    backend.putDraft = async (...args) => {
      writes++;
      if (writes === 1) {
        unreadable = true;
        throw new CloudConflictError('newer draft', { seq: 7, deleted: false, document: null, unreadable: raw });
      }
      return originalPut(...args);
    };
    const originalRead = backend.getDraft.bind(backend);
    backend.getDraft = () => (unreadable ? Promise.resolve({ seq: 7, document: null, seen: true, unreadable: raw }) : originalRead());

    expect(await engine.run()).toMatchObject({ state: 'error', pending: 1 });
    expect(backend.scene(namedAfter.documentId)?.title).toBe(namedAfter.title);
    expect((await repository.listUnreadableDrafts()).map((item) => item.payload)).toEqual([raw]);
    expect(await repository.documentDurability('draft', local.documentId, local.revision)).toMatchObject({
      location: 'failed',
      blocked: true,
    });
    await engine.run();
    expect(writes).toBe(1);
    expect(await repository.listUnreadableDrafts()).toHaveLength(1);
    unreadable = false;
    expect(await engine.run()).toMatchObject({ state: 'synced', pending: 0 });
    expect(backend.draft()?.payload).toEqual(local.payload);
  });

  it('a deletion on another device wins, but the local edit is kept as a separate scene', async () => {
    const repository = accountRepository();
    const backend = new TestCloud();
    const engine = sync(repository, backend);
    const local = await repository.saveScene(named('Спорная сцена'), null);
    await engine.run();

    await repository.saveScene({ ...local.payload, revision: local.revision + 1 }, local.revision);
    backend.putSceneStarted = () => {
      backend.putSceneStarted = null;
      backend.deleteElsewhere(local.documentId);
    };

    const status = await engine.run();

    expect(status.state).toBe('synced');
    // The former row stayed a tombstone: it cannot be resurrected.
    expect(backend.scene(local.documentId)).toBeNull();
    expect(await repository.getScene(local.documentId)).toBeNull();
    const saved = (await repository.listScenes()).items;
    expect(saved).toHaveLength(1);
    expect(saved[0].title).toBe('Спорная сцена');
    expect(saved[0].documentId).not.toBe(local.documentId);
    // The work did not stay only on disk: it has a new documentId and went to the cloud.
    expect(backend.scenes().map((item) => item.title)).toEqual(['Спорная сцена']);
  });

  it("a deletion is carried out, and someone else's edit is moved to recovery", async () => {
    const repository = accountRepository();
    const backend = new TestCloud();
    const engine = sync(repository, backend);
    const local = await repository.saveScene(named('Удаляемая'), null);
    await engine.run();

    // The teacher deleted the scene here, while on another device it was being edited meanwhile.
    await repository.deleteScene(local.documentId);
    backend.writeElsewhere({
      ...backend.scene(local.documentId)!,
      revision: local.revision + 3,
      updatedAt: '2030-01-01T00:00:00.000Z',
      title: 'Удаляемая',
      payload: { ...local.payload, revision: local.revision + 3 },
    });

    const status = await engine.run();

    expect(status).toMatchObject({ state: 'synced', pending: 0 });
    expect(backend.scene(local.documentId)).toBeNull();
    expect((await repository.listRecovery()).map((item) => item.title)).toContain('Удаляемая');
  });

  it('a deletion on another device removes the scene here too', async () => {
    const repository = accountRepository();
    const backend = new TestCloud();
    const engine = sync(repository, backend);
    const saved = await repository.saveScene(named('Временная'), null);
    await engine.run();

    backend.deleteElsewhere(saved.documentId);
    await engine.run();
    expect(await repository.getScene(saved.documentId)).toBeNull();
    expect(await repository.pendingDocumentIds()).toEqual(new Set());
  });

  it('an offline deletion is not resurrected by the old remote before the tombstone is sent', async () => {
    const repository = accountRepository();
    const backend = new TestCloud();
    const engine = sync(repository, backend);
    const saved = await repository.saveScene(named('Удалить офлайн'), null);
    await engine.run();

    await repository.deleteScene(saved.documentId);
    expect(await repository.getScene(saved.documentId)).toBeNull();
    expect(backend.scene(saved.documentId)).not.toBeNull();

    const status = await engine.run();
    expect(status).toMatchObject({ state: 'synced', pending: 0 });
    expect(await repository.getScene(saved.documentId)).toBeNull();
    expect(backend.scene(saved.documentId)).toBeNull();
    expect(await repository.pendingOperations()).toEqual([]);
    expect(await repository.listRecovery()).toEqual([]);
  });

  it('repeating the same write after a lost response does not create a second copy', async () => {
    const repository = accountRepository();
    const backend = new TestCloud();
    const engine = sync(repository, backend);
    const saved = await repository.saveScene(named('Потерянный ответ'), null);

    // The write arrived and the response did not: the row appeared in the cloud, while the
    // operation stayed in the queue and will present a stale precondition.
    backend.writeElsewhere(saved);

    const status = await engine.run();
    expect(status).toMatchObject({ state: 'synced', pending: 0 });
    expect((await repository.listScenes()).items).toHaveLength(1);
    expect(backend.scenes()).toHaveLength(1);
  });

  it('a snapshot for a link is put into the cloud and read by identifier', async () => {
    const repository = accountRepository();
    const backend = new TestCloud();
    const engine = sync(repository, backend);
    const record: ShareRecord = {
      format: 'stereometry-share',
      version: 1,
      shareId: 'abc',
      createdAt: new Date().toISOString(),
      title: 'Задача',
      payload: copyDocument(named('Задача'), 'user'),
    };
    await engine.publishShare(record);
    expect(await engine.fetchShare('abc')).toMatchObject({ kind: 'ready', record: { title: 'Задача' } });
    expect(await engine.fetchShare('нет-такой')).toEqual({ kind: 'not-found' });
  });

  it('a publication is immutable and irrevocable, the owner sees its metadata', async () => {
    const repository = accountRepository();
    const backend = new TestCloud();
    const engine = sync(repository, backend);
    const document = named('Задача');
    const older = {
      ...shareRecord(copyDocument(document, 'user'), 'Первая версия', 'old-share'),
      createdAt: '2026-01-01T10:00:00.000Z',
    };
    const newer = {
      ...shareRecord(copyDocument(document, 'user'), 'Новая версия', 'new-share'),
      createdAt: '2026-01-02T10:00:00.000Z',
    };

    await engine.publishShare(older);
    await expect(engine.publishShare({ ...older, title: 'Подмена' })).rejects.toThrow('уже занят');
    // An exact repeat is the same fact, not a conflict: the record is immutable.
    await engine.publishShare(older);
    await engine.publishShare(newer);

    expect(await engine.listPublishedShares()).toEqual([
      { shareId: 'new-share', title: 'Новая версия', createdAt: newer.createdAt },
      { shareId: 'old-share', title: 'Первая версия', createdAt: older.createdAt },
    ]);
    expect(await engine.fetchShare('old-share')).toMatchObject({
      kind: 'ready',
      record: { title: 'Первая версия' },
    });
  });
});

describe('permanently rejected operations', () => {
  /** A permanent refusal by the server: repeating the same body gives the same answer. */
  function rejecting(backend: TestCloud, message: string): void {
    backend.putSceneStarted = () => {
      throw new CloudRejectedError(message, 'quota-bytes');
    };
  }

  it('removes the operation from the queue, keeps the work on disk and names the reason', async () => {
    const repository = accountRepository();
    const backend = new TestCloud();
    const engine = sync(repository, backend);
    const saved = await repository.saveScene(named('Слишком большая'), null);
    rejecting(backend, 'Место в облаке закончилось. Удалите ненужные задачи и отправьте работу заново.');

    const status = await engine.run();

    expect(status).toMatchObject({ state: 'synced', pending: 0 });
    expect(await repository.pendingOperations()).toEqual([]);
    expect((await repository.getScene(saved.documentId))?.title).toBe('Слишком большая');
    expect(await repository.listRejectedOperations()).toMatchObject([
      {
        operation: 'put',
        documentId: saved.documentId,
        revision: saved.revision,
        title: 'Слишком большая',
        reason: 'Место в облаке закончилось. Удалите ненужные задачи и отправьте работу заново.',
      },
    ]);
    expect(await repository.documentDurability('scene', saved.documentId, saved.revision)).toMatchObject({
      location: 'failed',
      error: 'Место в облаке закончилось. Удалите ненужные задачи и отправьте работу заново.',
    });
  });

  it('does not block the queue: the following scenes go out', async () => {
    const repository = accountRepository();
    const backend = new TestCloud();
    const engine = sync(repository, backend);
    const rejected = await repository.saveScene(named('Отклонённая'), null);
    const next = await repository.saveScene(named('Следующая'), null);
    let first = true;
    backend.putSceneStarted = () => {
      if (!first) return;
      first = false;
      throw new CloudRejectedError('Работа слишком большая для облака.', 'payload-too-large');
    };

    await engine.run();

    expect(backend.scene(rejected.documentId)).toBeNull();
    expect(backend.scene(next.documentId)).not.toBeNull();
    expect(await repository.pendingOperations()).toEqual([]);
  });

  it('resends the current local copy after the obstacle is gone', async () => {
    const repository = accountRepository();
    const backend = new TestCloud();
    const engine = sync(repository, backend);
    const saved = await repository.saveScene(named('Ждёт места'), null);
    rejecting(backend, 'Место в облаке закончилось.');
    await engine.run();

    // The teacher sorted out the library; the scene has not changed since, there is no new
    // operation — the only way out is an explicit resend.
    backend.putSceneStarted = null;
    const [entry] = await repository.listRejectedOperations();
    await repository.retryRejectedOperation(entry.id);
    const status = await engine.run();

    expect(status).toMatchObject({ state: 'synced', pending: 0 });
    expect(backend.scene(saved.documentId)?.title).toBe('Ждёт места');
    expect(await repository.listRejectedOperations()).toEqual([]);
  });
});

describe('account draft', () => {
  it('sends the account draft separately from the named scenes', async () => {
    const repository = accountRepository();
    const backend = new TestCloud();
    const document = named('Текущая работа');
    await repository.saveDraft(document);

    await sync(repository, backend).run();

    expect(backend.draft()?.documentId).toBe(document.documentId);
    expect(backend.scenes()).toHaveLength(0);
    expect((await repository.draftSyncedPoint())?.revision).toBe(document.revision);
  });

  it('accepts the cloud draft before the account scope is opened', async () => {
    const repository = accountRepository();
    const backend = new TestCloud();
    const document = named('С другого устройства');
    backend.writeDraftElsewhere({
      envelope: 'stereometry-envelope',
      version: 1,
      documentId: document.documentId,
      revision: document.revision,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
      source: 'user',
      title: document.scene.title,
      payload: document,
    });

    await sync(repository, backend).runAtStart();

    expect((await repository.getDraft())?.title).toBe('С другого устройства');
  });

  it('a concurrent cloud draft is saved to recovery and does not overwrite the local branch', async () => {
    const repository = accountRepository();
    const backend = new TestCloud();
    const engine = sync(repository, backend);
    const base = named('Общий черновик');
    await repository.saveDraft(base);
    await engine.run();

    const local = { ...base, revision: base.revision + 1, scene: { ...base.scene, title: 'Здесь' } };
    await repository.saveDraft(local);
    backend.writeDraftElsewhere({
      ...backend.draft()!,
      revision: base.revision + 5,
      updatedAt: '2030-01-01T00:00:00.000Z',
      title: 'Там',
      payload: { ...base, revision: base.revision + 5, scene: { ...base.scene, title: 'Там' } },
    });

    await engine.run();

    expect((await repository.getDraft())?.title).toBe('Здесь');
    expect((await repository.listRecovery()).map((item) => item.title)).toContain('Там');
    expect(backend.draft()?.title).toBe('Здесь');
  });

  it('distinguishes two branches with the same next revision', async () => {
    const repository = accountRepository();
    const backend = new TestCloud();
    const engine = sync(repository, backend);
    const base = named('Общий черновик');
    await repository.saveDraft(base);
    await engine.run();

    await repository.saveDraft({
      ...base,
      revision: base.revision + 1,
      scene: { ...base.scene, title: 'Здесь' },
    });
    backend.writeDraftElsewhere({
      ...backend.draft()!,
      revision: base.revision + 1,
      updatedAt: '2030-01-01T00:00:00.000Z',
      title: 'Там',
      payload: {
        ...base,
        revision: base.revision + 1,
        scene: { ...base.scene, title: 'Там' },
      },
    });

    await engine.run();

    expect((await repository.getDraft())?.title).toBe('Здесь');
    expect((await repository.listRecovery()).map((item) => item.title)).toContain('Там');
  });

  it('a draft divergence is resolved once per sync and does not get into a livelock', async () => {
    const repository = accountRepository();
    const backend = new TestCloud();
    const engine = sync(repository, backend);
    const base = named('Черновик');
    await repository.saveDraft(base);
    await engine.run();

    await repository.saveDraft({ ...base, revision: base.revision + 1, scene: { ...base.scene, title: 'Здесь' } });
    // The second device writes its draft right at the moment of our send, and does so again
    // after the first resolution: without the retry limit the sync would never finish.
    let interruptions = 0;
    const meddle = (): void => {
      if (interruptions >= 2) return;
      interruptions += 1;
      backend.writeDraftElsewhere({
        ...backend.draft()!,
        revision: base.revision + 10 + interruptions,
        updatedAt: `203${interruptions}-01-01T00:00:00.000Z`,
        title: `Там ${interruptions}`,
        payload: { ...base, revision: base.revision + 10 + interruptions, scene: { ...base.scene, title: `Там ${interruptions}` } },
      });
    };
    meddle();
    backend.putSceneStarted = null;
    const original = backend.putDraft.bind(backend);
    backend.putDraft = async (envelope, precondition) => {
      const answer = original(envelope, precondition).catch((error: unknown) => {
        meddle();
        throw error;
      });
      return answer;
    };

    const first = await engine.run();

    // One retry is spent, the second 409 stays unresolved: the queue waits for the next
    // trigger instead of spinning in a loop.
    expect(first.state).toBe('error');
    // One work keeps one recovery slot: the second branch of the same draft row supersedes
    // the first instead of spending another of the five on the same document.
    expect((await repository.listRecovery()).map((item) => item.title)).toEqual(['Там 2']);
    expect((await repository.getDraft())?.title).toBe('Здесь');

    const second = await engine.run();
    expect(second).toMatchObject({ state: 'synced', pending: 0 });
    expect(backend.draft()?.title).toBe('Здесь');
  });

  it('does not send the local draft while the authoritative pull is unavailable', async () => {
    const repository = accountRepository();
    const backend = new TestCloud();
    const engine = sync(repository, backend);
    const base = named('Общий черновик');
    await repository.saveDraft(base);
    await engine.run();

    await repository.saveDraft({
      ...base,
      revision: base.revision + 1,
      scene: { ...base.scene, title: 'Здесь' },
    });
    backend.failures = 1;
    await expect(engine.run()).resolves.toMatchObject({ state: 'error', pending: 1 });
    expect(backend.draft()?.title).toBe('Общий черновик');

    backend.writeDraftElsewhere({
      ...backend.draft()!,
      revision: base.revision + 1,
      updatedAt: '2030-01-01T00:00:00.000Z',
      title: 'Там',
      payload: {
        ...base,
        revision: base.revision + 1,
        scene: { ...base.scene, title: 'Там' },
      },
    });
    await engine.run();

    expect((await repository.listRecovery()).map((item) => item.title)).toContain('Там');
    expect(backend.draft()?.title).toBe('Здесь');
    expect(await repository.pendingOperations()).toEqual([]);
  });

  it('the initial hydration accepts a changed cloud draft before the document is opened', async () => {
    const repository = accountRepository();
    const backend = new TestCloud();
    const engine = sync(repository, backend);
    const base = named('Исходный');
    await repository.saveDraft(base);
    await engine.run();
    backend.writeDraftElsewhere({
      ...backend.draft()!,
      revision: base.revision + 1,
      title: 'Продолжен на другом устройстве',
      payload: { ...base, revision: base.revision + 1, scene: { ...base.scene, title: 'Продолжен на другом устройстве' } },
    });

    await engine.runAtStart();

    expect((await repository.getDraft())?.title).toBe('Продолжен на другом устройстве');
  });

  describe('the opening of an account library on a network that does not answer', () => {
    /** One cloud draft written elsewhere on top of a synced local one, behind a request that hangs. */
    async function hangingStart() {
      const repository = accountRepository();
      const backend = new TestCloud();
      const engine = sync(repository, backend);
      const base = named('Открыт здесь');
      await repository.saveDraft(base);
      await engine.run();
      backend.writeDraftElsewhere({
        ...backend.draft()!,
        revision: base.revision + 1,
        title: 'Изменён там',
        payload: { ...base, revision: base.revision + 1, scene: { ...base.scene, title: 'Изменён там' } },
      });
      let release: () => void = () => {};
      backend.getDraftBarrier = new Promise<void>((resolve) => {
        release = resolve;
      });
      return { repository, backend, engine, release };
    }

    it('does not hold the opening: the cached draft is shown once the patience is over', async () => {
      const { repository, engine, release } = await hangingStart();

      const start = await engine.runAtStart(20);

      expect(start.inTime).toBe(false);
      expect((await repository.getDraft())?.title).toBe('Открыт здесь');
      release();
      await start.done;
    });

    it('an answer that arrives late no longer replaces the draft on screen: it goes to recovery', async () => {
      const { repository, backend, engine, release } = await hangingStart();

      const start = await engine.runAtStart(20);
      // The teacher is already looking at the cached document when the network wakes up.
      release();
      await start.done;

      expect((await repository.getDraft())?.title).toBe('Открыт здесь');
      expect((await repository.listRecovery()).map((item) => item.title)).toContain('Изменён там');
      // The other device's draft is untouched in the cloud; nothing was overwritten.
      expect(backend.draft()?.title).toBe('Изменён там');
    });

    it('an answer within the patience still replaces the cached draft before the document opens', async () => {
      const { repository, engine, release } = await hangingStart();

      const starting = engine.runAtStart(5_000);
      release();
      const start = await starting;

      expect(start.inTime).toBe(true);
      expect((await repository.getDraft())?.title).toBe('Изменён там');
    });

    describe('the deadline falls between the answer and the write', () => {
      /** A synced local draft, and a newer one written by another device. */
      async function movedElsewhere() {
        const repository = new GatedRepository({}, 'account:teacher');
        const backend = new TestCloud();
        const engine = sync(repository, backend);
        const base = named('Открыт здесь');
        await repository.saveDraft(base);
        await engine.run();
        backend.writeDraftElsewhere({
          ...backend.draft()!,
          revision: base.revision + 1,
          title: 'Изменён там',
          payload: { ...base, revision: base.revision + 1, scene: { ...base.scene, title: 'Изменён там' } },
        });
        return { repository, backend, engine };
      }

      it('the answer arrives in time and the local reads straddle the deadline: recovery, never a replacement after "not in time"', async () => {
        const { repository, backend, engine } = await movedElsewhere();
        const reads = gate();
        repository.syncedPointGate = reads.held;

        const starting = engine.runAtStart(30);
        // The answer is in hand long before the deadline; the reads that follow are still held.
        await later(60);
        const settled = starting.then((start) => start);
        reads.release();
        const start = await settled;
        const shown = (await repository.getDraft())?.title;
        await start.done;

        expect(start.inTime).toBe(false);
        expect(repository.acceptStarted).toBe(0);
        // What the teacher was shown is what stays, and the other device's branch is kept.
        expect(shown).toBe('Открыт здесь');
        expect((await repository.getDraft())?.title).toBe('Открыт здесь');
        expect((await repository.listRecovery()).map((item) => item.title)).toContain('Изменён там');
        expect(backend.draft()?.title).toBe('Изменён там');
      });

      it('the write has begun when the patience runs out: it is waited for, then the document is read', async () => {
        const { repository, engine } = await movedElsewhere();
        const write = gate();
        repository.acceptGate = write.held;

        const starting = engine.runAtStart(30);
        await later(60);
        // Past the deadline, but the write began inside the window and holds the opening.
        expect(repository.acceptStarted).toBe(1);
        let resolved = false;
        void starting.then(() => {
          resolved = true;
        });
        await later(20);
        expect(resolved).toBe(false);
        write.release();
        const start = await starting;

        expect(start.inTime).toBe(false);
        // Whatever App reads after `inTime: false` is final: the replacement had finished.
        expect((await repository.getDraft())?.title).toBe('Изменён там');
        await start.done;
        expect((await repository.getDraft())?.title).toBe('Изменён там');
      });

      it('no local draft: an answer after the deadline waits in recovery instead of appearing under a new document', async () => {
        const repository = new GatedRepository({}, 'account:teacher');
        const backend = new TestCloud();
        const engine = sync(repository, backend);
        const document = named('С другого устройства');
        backend.writeDraftElsewhere({
          envelope: 'stereometry-envelope',
          version: 1,
          documentId: document.documentId,
          revision: document.revision,
          createdAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-01-01T00:00:00.000Z',
          source: 'user',
          title: document.scene.title,
          payload: document,
        });
        const reads = gate();
        repository.getDraftGate = reads.held;

        const starting = engine.runAtStart(30);
        await later(60);
        const start = await (async () => {
          reads.release();
          return starting;
        })();
        await start.done;

        expect(start.inTime).toBe(false);
        expect(repository.acceptStarted).toBe(0);
        expect(await repository.getDraft()).toBeNull();
        expect((await repository.listRecovery()).map((item) => item.title)).toContain('С другого устройства');
      });

      it('a sync that is not the starting one never replaces the cached draft', async () => {
        const { repository, engine } = await movedElsewhere();

        await engine.run();

        expect(repository.acceptStarted).toBe(0);
        expect((await repository.getDraft())?.title).toBe('Открыт здесь');
      });
    });

    it('an expired session ends the exchange with the queue and the cache untouched', async () => {
      const repository = accountRepository();
      const backend = new TestCloud();
      const engine = sync(repository, backend);
      await repository.saveDraft(named('Черновик'));
      await repository.saveScene(named('Сцена'), null);
      const queued = (await repository.pendingOperations()).map((operation) => operation.id);
      backend.sessionExpired = true;

      const start = await engine.runAtStart(5_000);
      const status = await start.done;

      expect(status.state).toBe('error');
      expect((await repository.pendingOperations()).map((operation) => operation.id)).toEqual(queued);
      expect((await repository.getDraft())?.title).toBe('Черновик');
      expect((await repository.listScenes()).items.map((scene) => scene.title)).toContain('Сцена');
      expect(backend.scenes()).toEqual([]);
      // Signing in again sends everything, from the same queue.
      backend.sessionExpired = false;
      await engine.run();
      expect(await repository.pendingOperations()).toEqual([]);
      expect(backend.scenes().map((scene) => scene.title)).toEqual(['Сцена']);
    });

    it('with no network at all the queue stays whole and the opening is not held', async () => {
      const repository = accountRepository();
      const backend = new TestCloud();
      const engine = sync(repository, backend);
      await repository.saveDraft(named('Не отправлено'));
      await repository.saveScene(named('Сцена без сети'), null);
      const queued = await repository.pendingOperations();
      expect(queued.length).toBeGreaterThan(0);
      backend.failures = 10;

      const start = await engine.runAtStart(5_000);
      const status = await start.done;

      expect(start.inTime).toBe(true);
      expect(status.state).toBe('error');
      expect(await repository.pendingOperations()).toEqual(queued);
      expect((await repository.getDraft())?.title).toBe('Не отправлено');
      expect(backend.scenes()).toEqual([]);
    });
  });

  it("a background pull does not change the open draft behind the UI's back and saves the remote to recovery", async () => {
    const repository = accountRepository();
    const backend = new TestCloud();
    const engine = sync(repository, backend);
    const base = named('Открыт здесь');
    await repository.saveDraft(base);
    await engine.run();
    backend.writeDraftElsewhere({
      ...backend.draft()!,
      revision: base.revision + 1,
      title: 'Изменён там',
      payload: { ...base, revision: base.revision + 1, scene: { ...base.scene, title: 'Изменён там' } },
    });

    await engine.run();

    expect((await repository.getDraft())?.title).toBe('Открыт здесь');
    expect((await repository.listRecovery()).map((item) => item.title)).toContain('Изменён там');
    expect(backend.draft()?.title).toBe('Изменён там');
  });
});

describe("telling the teacher about another device's draft", () => {
  /** A synced draft; the other device then writes `title` as its own branch of it. */
  async function movedElsewhere(title = 'Изменён там', stamp = '2030-01-01T00:00:00.000Z') {
    const repository = accountRepository();
    const backend = new TestCloud();
    const heard: DocumentEnvelope[] = [];
    const engine = new CloudSync(
      repository,
      backend,
      () => {},
      (envelope) => heard.push(envelope),
    );
    const base = named('Открыт здесь');
    await repository.saveDraft(base);
    await engine.run();
    const writeThere = (next: string, at: string, revision: number) =>
      backend.writeDraftElsewhere({
        ...backend.draft()!,
        revision,
        updatedAt: at,
        title: next,
        payload: { ...base, revision, scene: { ...base.scene, title: next } },
      });
    writeThere(title, stamp, base.revision + 1);
    return { repository, backend, engine, heard, base, writeThere };
  }

  it('a background pull that keeps the open draft reports the cloud version it set aside', async () => {
    const { engine, heard } = await movedElsewhere();

    await engine.run();

    expect(heard.map((item) => item.title)).toEqual(['Изменён там']);
  });

  it('reports the same cloud draft once however many exchanges meet it', async () => {
    const { engine, heard } = await movedElsewhere();

    await engine.run();
    await engine.run();
    await engine.run();

    expect(heard).toHaveLength(1);
  });

  it('a newer cloud draft is reported again, so the notice can point to the newest', async () => {
    const { engine, heard, writeThere, base } = await movedElsewhere('Первая версия', '2030-01-01T00:00:00.000Z');
    await engine.run();

    writeThere('Вторая версия', '2031-01-01T00:00:00.000Z', base.revision + 2);
    await engine.run();

    expect(heard.map((item) => item.title)).toEqual(['Первая версия', 'Вторая версия']);
  });

  it('pending local edits do not hide the cloud draft: it is reported before the local one is sent', async () => {
    const { repository, engine, heard, base } = await movedElsewhere();
    await repository.saveDraft({ ...base, revision: base.revision + 1, scene: { ...base.scene, title: 'Здесь' } });

    await engine.run();

    expect(heard.map((item) => item.title)).toEqual(['Изменён там']);
    expect((await repository.getDraft())?.title).toBe('Здесь');
  });

  it('no local draft and no starting window: the cloud draft goes to recovery and is reported', async () => {
    const repository = accountRepository();
    const backend = new TestCloud();
    const heard: DocumentEnvelope[] = [];
    const document = named('С другого устройства');
    backend.writeDraftElsewhere({
      envelope: 'stereometry-envelope',
      version: 1,
      documentId: document.documentId,
      revision: document.revision,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
      source: 'user',
      title: document.scene.title,
      payload: document,
    });

    await new CloudSync(
      repository,
      backend,
      () => {},
      (envelope) => heard.push(envelope),
    ).run();

    expect(heard.map((item) => item.title)).toEqual(['С другого устройства']);
    expect((await repository.listRecovery()).map((item) => item.title)).toContain('С другого устройства');
  });

  it('an answer that arrives after the starting patience is reported', async () => {
    const { repository, backend, heard, base } = await movedElsewhere();
    const engine = new CloudSync(
      repository,
      backend,
      () => {},
      (envelope) => heard.push(envelope),
    );
    let release: () => void = () => {};
    backend.getDraftBarrier = new Promise<void>((resolve) => {
      release = resolve;
    });

    const start = await engine.runAtStart(20);
    expect(heard).toEqual([]);
    release();
    await start.done;

    expect(heard.map((item) => item.title)).toEqual(['Изменён там']);
    expect(readablePayload(await repository.getDraft()).scene.title).toBe(base.scene.title);
  });

  it('a draft that replaced the clean cache inside the starting window is not reported', async () => {
    const { repository, backend, heard } = await movedElsewhere();
    const engine = new CloudSync(
      repository,
      backend,
      () => {},
      (envelope) => heard.push(envelope),
    );

    const start = await engine.runAtStart(5_000);
    await start.done;

    expect(start.inTime).toBe(true);
    expect((await repository.getDraft())?.title).toBe('Изменён там');
    expect(heard).toEqual([]);
  });

  it('our own draft that arrived before its response is not reported', async () => {
    const repository = accountRepository();
    const backend = new TestCloud();
    const heard: DocumentEnvelope[] = [];
    const engine = new CloudSync(
      repository,
      backend,
      () => {},
      (envelope) => heard.push(envelope),
    );
    await repository.saveDraft(named('Моя работа'));
    // The write reached the server, the response did not reach us: the queue still holds it.
    const lost = (await repository.getDraft())!;
    if (lost.incompatible) throw Error('Expected a readable draft');
    backend.writeDraftElsewhere(lost);

    await engine.run();

    expect(heard).toEqual([]);
    expect(await repository.listRecovery()).toEqual([]);
  });

  it('a 409 on our own send shelves the cloud draft and reports it: the retry overwrites it in the cloud', async () => {
    const repository = accountRepository();
    const backend = new TestCloud();
    const heard: DocumentEnvelope[] = [];
    const engine = new CloudSync(
      repository,
      backend,
      () => {},
      (envelope) => heard.push(envelope),
    );
    const base = named('Открыт здесь');
    await repository.saveDraft(base);
    await engine.run();
    await repository.saveDraft({ ...base, revision: base.revision + 1, scene: { ...base.scene, title: 'Здесь' } });
    // The pull finds the cloud where we left it; the other device wins the race before our send, so only the 409 meets its draft.
    const original = backend.putDraft.bind(backend);
    backend.putDraft = async (envelope, precondition) => {
      backend.putDraft = original;
      backend.writeDraftElsewhere({
        ...backend.draft()!,
        revision: base.revision + 5,
        updatedAt: '2030-01-01T00:00:00.000Z',
        title: 'Гонка',
        payload: { ...base, revision: base.revision + 5, scene: { ...base.scene, title: 'Гонка' } },
      });
      return original(envelope, precondition);
    };

    await engine.run();

    expect(heard.map((item) => item.title)).toEqual(['Гонка']);
    expect((await repository.listRecovery()).map((item) => item.title)).toContain('Гонка');
    expect(backend.draft()?.title).toBe('Здесь');
  });
});

describe('completeness of the remote list', () => {
  async function syncedLocal() {
    const repository = accountRepository();
    const backend = new TestCloud();
    const engine = sync(repository, backend);
    const saved = await repository.saveScene(named('Исправная локальная сцена'), null);
    await engine.run();
    // The second sync brings the cursor up to what was sent: from then on the list is incremental.
    await engine.run();
    return { repository, backend, engine, saved };
  }

  it('a corrupt remote stays seen and keeps the healthy local copy', async () => {
    const { repository, backend, engine, saved } = await syncedLocal();
    backend.forgetElsewhere(saved.documentId);
    backend.seenOnly.add(saved.documentId);
    await engine.run();
    expect(await repository.getScene(saved.documentId)).not.toBeNull();
  });

  it('absence from a full list removes the confirmed local copy', async () => {
    const { repository, backend, engine, saved } = await syncedLocal();
    backend.forgetElsewhere(saved.documentId);
    await engine.run();
    expect(await repository.getScene(saved.documentId)).toBeNull();
  });

  it('an incomplete list does not remove the local copy', async () => {
    const { repository, backend, engine, saved } = await syncedLocal();
    // The row disappeared without a tombstone, but the response is incremental: absence in it
    // means nothing, and the confirmed copy must not be touched.
    backend.account.scenes.delete(saved.documentId);
    await engine.run();
    expect(await repository.getScene(saved.documentId)).not.toBeNull();
  });

  it('a list error does not remove the local copy', async () => {
    const { repository, backend, engine, saved } = await syncedLocal();
    backend.forgetElsewhere(saved.documentId);
    backend.listFailures = 1;
    await engine.run();
    expect(await repository.getScene(saved.documentId)).not.toBeNull();
  });
});

describe('user change on a shared computer', () => {
  it("CloudSync refuses to work with a device or someone else's account scope", () => {
    const backend = new TestCloud();
    expect(() => sync(new MemorySceneRepository(), backend)).toThrow('account:teacher');
    expect(() => sync(new MemorySceneRepository({}, 'account:other'), backend)).toThrow('account:teacher');
  });
});
