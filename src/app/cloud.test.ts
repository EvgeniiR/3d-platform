import { describe, expect, it } from 'vitest';
import { CloudSync, withSyncState, type CloudBackend, type CloudSceneList } from './cloud';
import { copyDocument, type DocumentEnvelope, type DocumentState } from './document';
import { MemorySceneRepository } from './repository';
import { shareRecord, sortPublishedShares, type ShareRecord } from './share';
import { createInitialState, reducer, toDocumentState } from './store';

function named(title: string): DocumentState {
  return toDocumentState(reducer(createInitialState(), { type: 'set-scene-title', title }));
}

class FakeBackend implements CloudBackend {
  readonly accountId = 'teacher';
  scenes = new Map<string, DocumentEnvelope>();
  draft: DocumentEnvelope | null = null;
  seenOnly = new Set<string>();
  complete = true;
  listFailures = 0;
  shares = new Map<string, ShareRecord>();
  /** Сколько ещё вызовов должны упасть — так проверяется работа без сети. */
  failures = 0;
  putSceneStarted: (() => void) | null = null;
  putSceneBarrier: Promise<void> | null = null;

  private check(): void {
    if (this.failures > 0) {
      this.failures -= 1;
      throw new Error('сеть недоступна');
    }
  }

  async putScene(envelope: DocumentEnvelope): Promise<void> {
    this.check();
    this.putSceneStarted?.();
    if (this.putSceneBarrier) await this.putSceneBarrier;
    this.scenes.set(envelope.documentId, envelope);
  }

  async deleteScene(documentId: string): Promise<void> {
    this.check();
    this.scenes.delete(documentId);
  }

  async listScenes(): Promise<CloudSceneList> {
    if (this.listFailures > 0) {
      this.listFailures -= 1;
      throw new Error('список недоступен');
    }
    this.check();
    return {
      documents: [...this.scenes.values()],
      seenIds: new Set([...this.scenes.keys(), ...this.seenOnly]),
      complete: this.complete,
    };
  }

  async putDraft(envelope: DocumentEnvelope): Promise<void> {
    this.check();
    this.draft = envelope;
  }

  async getDraft() {
    this.check();
    return { document: this.draft, seen: this.draft !== null, complete: true };
  }

  async publishShare(record: ShareRecord): Promise<void> {
    this.check();
    if (this.shares.has(record.shareId)) throw new Error('снимок неизменяем');
    this.shares.set(record.shareId, record);
  }

  async fetchShare(shareId: string) {
    this.check();
    const record = this.shares.get(shareId);
    return record ? { kind: 'ready' as const, record } : { kind: 'not-found' as const };
  }

  async listPublishedShares() {
    this.check();
    return sortPublishedShares([...this.shares.values()].map(({ shareId, title, createdAt }) => ({
      shareId,
      title,
      createdAt,
    })));
  }

  async deletePublishedShare(shareId: string): Promise<void> {
    this.check();
    this.shares.delete(shareId);
  }
}

function sync(repository: MemorySceneRepository, backend: FakeBackend): CloudSync {
  return new CloudSync(repository, backend, () => {});
}

function accountRepository(): MemorySceneRepository {
  return new MemorySceneRepository({}, 'account:teacher');
}

describe('обмен с облаком', () => {
  it('отправляет сохранённое и сообщает, что всё доехало', async () => {
    const repository = accountRepository();
    const backend = new FakeBackend();
    await repository.saveScene(named('Урок о кубе'), null);

    const status = await sync(repository, backend).run();
    expect(status.state).toBe('synced');
    expect(status.pending).toBe(0);
    expect(backend.scenes.size).toBe(1);
    expect(await repository.pendingDocumentIds()).toEqual(new Set());
  });

  it('без сети работа остаётся здесь и уходит при следующей попытке', async () => {
    const repository = accountRepository();
    const backend = new FakeBackend();
    const engine = sync(repository, backend);
    await repository.saveScene(named('Без сети'), null);

    backend.failures = 1;
    const failed = await engine.run();
    expect(failed.state).toBe('error');
    expect(failed.pending).toBe(1);
    expect(backend.scenes.size).toBe(0);

    const retried = await engine.run();
    expect(retried.state).toBe('synced');
    expect(backend.scenes.size).toBe(1);
  });

  it('подхватывает сохранение, чей refresh пришёл во время активной отправки', async () => {
    const repository = accountRepository();
    const backend = new FakeBackend();
    const engine = sync(repository, backend);
    const first = await repository.saveScene(named('Первая ревизия'), null);
    let releasePut!: () => void;
    const putStarted = new Promise<void>((resolve) => { backend.putSceneStarted = resolve; });
    backend.putSceneBarrier = new Promise<void>((resolve) => { releasePut = resolve; });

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
    expect(backend.scenes.get(first.documentId)).toMatchObject({
      documentId: first.documentId,
      revision: second.revision,
      title: 'Вторая ревизия',
    });
    expect(await repository.pendingOperations()).toEqual([]);
  });

  it('принимает сцену, появившуюся на другом устройстве', async () => {
    const repository = accountRepository();
    const backend = new FakeBackend();
    const elsewhere = named('С другого компьютера');
    backend.scenes.set(elsewhere.documentId, {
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

  it('расхождение сохраняет обе работы, а не выбирает одну', async () => {
    const repository = accountRepository();
    const backend = new FakeBackend();
    const engine = sync(repository, backend);

    const local = await repository.saveScene(named('Общая сцена'), null);
    await engine.run();

    // Здесь правим и не успеваем отправить…
    const here = { ...local.payload, revision: local.revision + 1 };
    await repository.saveScene(here, local.revision);
    // …а там та же сцена ушла дальше.
    backend.scenes.set(local.documentId, {
      ...backend.scenes.get(local.documentId)!,
      revision: local.revision + 5,
      updatedAt: '2030-01-01T00:00:00.000Z',
      payload: { ...local.payload, revision: local.revision + 5 },
    });
    backend.failures = 1; // отправка не удалась — местная правка осталась в очереди

    await engine.run();
    await engine.run();

    const titles = (await repository.listScenes()).items.map((item) => item.title);
    expect(titles).toHaveLength(2);
    expect(titles.filter((title) => title.startsWith('Общая сцена'))).toHaveLength(2);
  });

  it('удаление на другом устройстве убирает сцену и здесь', async () => {
    const repository = accountRepository();
    const backend = new FakeBackend();
    const engine = sync(repository, backend);
    const saved = await repository.saveScene(named('Временная'), null);
    await engine.run();

    backend.scenes.delete(saved.documentId);
    await engine.run();
    expect(await repository.getScene(saved.documentId)).toBeNull();
    expect(await repository.pendingDocumentIds()).toEqual(new Set());
  });

  it('офлайн-удаление не воскрешается старым remote перед отправкой tombstone', async () => {
    const repository = accountRepository();
    const backend = new FakeBackend();
    const engine = sync(repository, backend);
    const saved = await repository.saveScene(named('Удалить офлайн'), null);
    await engine.run();

    await repository.deleteScene(saved.documentId);
    expect(await repository.getScene(saved.documentId)).toBeNull();
    expect(backend.scenes.has(saved.documentId)).toBe(true);

    const status = await engine.run();
    expect(status).toMatchObject({ state: 'synced', pending: 0 });
    expect(await repository.getScene(saved.documentId)).toBeNull();
    expect(backend.scenes.has(saved.documentId)).toBe(false);
    expect(await repository.pendingOperations()).toEqual([]);
  });

  it('снимок для ссылки кладётся в облако и читается по идентификатору', async () => {
    const repository = accountRepository();
    const backend = new FakeBackend();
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

  it('публикация неизменяема, владелец видит метаданные и отзывает ссылку', async () => {
    const repository = accountRepository();
    const backend = new FakeBackend();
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
    await expect(engine.publishShare({ ...older, title: 'Подмена' })).rejects.toThrow('неизменяем');
    await engine.publishShare(newer);

    expect(await engine.listPublishedShares()).toEqual([
      { shareId: 'new-share', title: 'Новая версия', createdAt: newer.createdAt },
      { shareId: 'old-share', title: 'Первая версия', createdAt: older.createdAt },
    ]);
    expect((await engine.fetchShare('old-share'))).toMatchObject({
      kind: 'ready',
      record: { title: 'Первая версия' },
    });

    await engine.deletePublishedShare('old-share');
    expect(await engine.listPublishedShares()).toEqual([
      { shareId: 'new-share', title: 'Новая версия', createdAt: newer.createdAt },
    ]);
    expect(await engine.fetchShare('old-share')).toEqual({ kind: 'not-found' });
  });
});

describe('account draft', () => {
  it('отправляет account draft отдельно от именованных сцен', async () => {
    const repository = accountRepository();
    const backend = new FakeBackend();
    const document = named('Текущая работа');
    await repository.saveDraft(document);

    await sync(repository, backend).run();

    expect(backend.draft?.documentId).toBe(document.documentId);
    expect(backend.scenes.size).toBe(0);
    expect(await repository.draftSyncedRevision()).toBe(document.revision);
  });

  it('принимает cloud draft до открытия account scope', async () => {
    const repository = accountRepository();
    const backend = new FakeBackend();
    const document = named('С другого устройства');
    backend.draft = {
      envelope: 'stereometry-envelope', version: 1,
      documentId: document.documentId, revision: document.revision,
      createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
      source: 'user', title: document.scene.title, payload: document,
    };

    await sync(repository, backend).run();

    expect((await repository.getDraft())?.title).toBe('С другого устройства');
  });

  it('конкурентный cloud draft сохраняет в recovery и не затирает локальную ветку', async () => {
    const repository = accountRepository();
    const backend = new FakeBackend();
    const engine = sync(repository, backend);
    const base = named('Общий черновик');
    await repository.saveDraft(base);
    await engine.run();

    const local = { ...base, revision: base.revision + 1, scene: { ...base.scene, title: 'Здесь' } };
    await repository.saveDraft(local);
    backend.draft = {
      ...backend.draft!,
      revision: base.revision + 5,
      updatedAt: '2030-01-01T00:00:00.000Z',
      title: 'Там',
      payload: { ...base, revision: base.revision + 5, scene: { ...base.scene, title: 'Там' } },
    };

    await engine.run();

    expect((await repository.getDraft())?.title).toBe('Здесь');
    expect((await repository.listRecovery()).map((item) => item.title)).toContain('Там');
    expect(backend.draft?.title).toBe('Здесь');
  });

  it('различает две ветки с одинаковой следующей ревизией', async () => {
    const repository = accountRepository();
    const backend = new FakeBackend();
    const engine = sync(repository, backend);
    const base = named('Общий черновик');
    await repository.saveDraft(base);
    await engine.run();

    await repository.saveDraft({
      ...base,
      revision: base.revision + 1,
      scene: { ...base.scene, title: 'Здесь' },
    });
    backend.draft = {
      ...backend.draft!,
      revision: base.revision + 1,
      updatedAt: '2030-01-01T00:00:00.000Z',
      title: 'Там',
      payload: {
        ...base,
        revision: base.revision + 1,
        scene: { ...base.scene, title: 'Там' },
      },
    };

    await engine.run();

    expect((await repository.getDraft())?.title).toBe('Здесь');
    expect((await repository.listRecovery()).map((item) => item.title)).toContain('Там');
  });

  it('не отправляет локальный draft, пока авторитетный pull недоступен', async () => {
    const repository = accountRepository();
    const backend = new FakeBackend();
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
    expect(backend.draft?.title).toBe('Общий черновик');

    backend.draft = {
      ...backend.draft!,
      revision: base.revision + 1,
      updatedAt: '2030-01-01T00:00:00.000Z',
      title: 'Там',
      payload: {
        ...base,
        revision: base.revision + 1,
        scene: { ...base.scene, title: 'Там' },
      },
    };
    await engine.run();

    expect((await repository.listRecovery()).map((item) => item.title)).toContain('Там');
    expect(backend.draft?.title).toBe('Здесь');
    expect(await repository.pendingOperations()).toEqual([]);
  });

  it('начальная гидрация принимает изменившийся cloud draft до открытия документа', async () => {
    const repository = accountRepository();
    const backend = new FakeBackend();
    const engine = sync(repository, backend);
    const base = named('Исходный');
    await repository.saveDraft(base);
    await engine.run();
    backend.draft = {
      ...backend.draft!,
      revision: base.revision + 1,
      title: 'Продолжен на другом устройстве',
      payload: { ...base, revision: base.revision + 1, scene: { ...base.scene, title: 'Продолжен на другом устройстве' } },
    };

    await engine.run({ replaceRemoteDraft: true });

    expect((await repository.getDraft())?.title).toBe('Продолжен на другом устройстве');
  });

  it('фоновый pull не меняет открытый draft за спиной UI и сохраняет remote в recovery', async () => {
    const repository = accountRepository();
    const backend = new FakeBackend();
    const engine = sync(repository, backend);
    const base = named('Открыт здесь');
    await repository.saveDraft(base);
    await engine.run();
    backend.draft = {
      ...backend.draft!,
      revision: base.revision + 1,
      title: 'Изменён там',
      payload: { ...base, revision: base.revision + 1, scene: { ...base.scene, title: 'Изменён там' } },
    };

    await engine.run();

    expect((await repository.getDraft())?.title).toBe('Открыт здесь');
    expect((await repository.listRecovery()).map((item) => item.title)).toContain('Изменён там');
    expect(backend.draft?.title).toBe('Изменён там');
  });
});

describe('полнота удалённого списка', () => {
  async function syncedLocal() {
    const repository = accountRepository();
    const backend = new FakeBackend();
    const engine = sync(repository, backend);
    const saved = await repository.saveScene(named('Исправная локальная сцена'), null);
    await engine.run();
    backend.scenes.delete(saved.documentId);
    return { repository, backend, engine, saved };
  }

  it('corrupt remote остаётся seen и сохраняет исправную локальную копию', async () => {
    const { repository, backend, engine, saved } = await syncedLocal();
    backend.seenOnly.add(saved.documentId);
    await engine.run();
    expect(await repository.getScene(saved.documentId)).not.toBeNull();
  });

  it('отсутствие в полном списке удаляет подтверждённую локальную копию', async () => {
    const { repository, engine, saved } = await syncedLocal();
    await engine.run();
    expect(await repository.getScene(saved.documentId)).toBeNull();
  });

  it('неполный список не удаляет локальную копию', async () => {
    const { repository, backend, engine, saved } = await syncedLocal();
    backend.complete = false;
    await engine.run();
    expect(await repository.getScene(saved.documentId)).not.toBeNull();
  });

  it('ошибка списка не удаляет локальную копию', async () => {
    const { repository, backend, engine, saved } = await syncedLocal();
    backend.listFailures = 1;
    await engine.run();
    expect(await repository.getScene(saved.documentId)).not.toBeNull();
  });
});

describe('значок синхронизации', () => {
  const envelope = { documentId: 'one' } as DocumentEnvelope;

  it('различает «только здесь», «ждёт отправки» и «в аккаунте»', () => {
    const pending = new Set(['one']);
    expect(withSyncState([envelope], { connected: false, pending, failed: false })[0].sync).toBe('local');
    expect(withSyncState([envelope], { connected: true, pending, failed: false })[0].sync).toBe('pending');
    expect(withSyncState([envelope], { connected: true, pending, failed: true })[0].sync).toBe('failed');
    expect(withSyncState([envelope], { connected: true, pending: new Set(), failed: false })[0].sync).toBe('synced');
  });
});

describe('смена пользователя на общем компьютере', () => {
  it('CloudSync отказывается работать с device или чужим account scope', () => {
    const backend = new FakeBackend();
    expect(() => sync(new MemorySceneRepository(), backend)).toThrow('account:teacher');
    expect(() => sync(new MemorySceneRepository({}, 'account:other'), backend)).toThrow('account:teacher');
  });
});
