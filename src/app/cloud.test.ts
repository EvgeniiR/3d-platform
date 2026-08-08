import { describe, expect, it } from 'vitest';
import { CloudSync, withSyncState, type CloudBackend } from './cloud';
import { copyDocument, type DocumentEnvelope, type DocumentState } from './document';
import { MemorySceneRepository } from './repository';
import type { ShareRecord } from './share';
import { createInitialState, reducer, toDocumentState } from './store';

function named(title: string): DocumentState {
  return toDocumentState(reducer(createInitialState(), { type: 'set-scene-title', title }));
}

class FakeBackend implements CloudBackend {
  readonly accountId = 'teacher';
  scenes = new Map<string, DocumentEnvelope>();
  shares = new Map<string, ShareRecord>();
  /** Сколько ещё вызовов должны упасть — так проверяется работа без сети. */
  failures = 0;

  private check(): void {
    if (this.failures > 0) {
      this.failures -= 1;
      throw new Error('сеть недоступна');
    }
  }

  async putScene(envelope: DocumentEnvelope): Promise<void> {
    this.check();
    this.scenes.set(envelope.documentId, envelope);
  }

  async deleteScene(documentId: string): Promise<void> {
    this.check();
    this.scenes.delete(documentId);
  }

  async listScenes(): Promise<DocumentEnvelope[]> {
    this.check();
    return [...this.scenes.values()];
  }

  async publishShare(record: ShareRecord): Promise<void> {
    this.check();
    this.shares.set(record.shareId, record);
  }

  async fetchShare(shareId: string): Promise<ShareRecord | null> {
    this.check();
    return this.shares.get(shareId) ?? null;
  }
}

function sync(repository: MemorySceneRepository, backend: FakeBackend): CloudSync {
  return new CloudSync(repository, backend, () => {});
}

describe('обмен с облаком', () => {
  it('отправляет сохранённое и сообщает, что всё доехало', async () => {
    const repository = new MemorySceneRepository();
    const backend = new FakeBackend();
    await repository.saveScene(named('Урок о кубе'), null);

    const status = await sync(repository, backend).run();
    expect(status.state).toBe('synced');
    expect(status.pending).toBe(0);
    expect(backend.scenes.size).toBe(1);
    expect(await repository.pendingDocumentIds()).toEqual(new Set());
  });

  it('без сети работа остаётся здесь и уходит при следующей попытке', async () => {
    const repository = new MemorySceneRepository();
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

  it('принимает сцену, появившуюся на другом устройстве', async () => {
    const repository = new MemorySceneRepository();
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
    const repository = new MemorySceneRepository();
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
    const repository = new MemorySceneRepository();
    const backend = new FakeBackend();
    const engine = sync(repository, backend);
    const saved = await repository.saveScene(named('Временная'), null);
    await engine.run();

    backend.scenes.delete(saved.documentId);
    await engine.run();
    expect(await repository.getScene(saved.documentId)).toBeNull();
    expect(await repository.pendingDocumentIds()).toEqual(new Set());
  });

  it('снимок для ссылки кладётся в облако и читается по идентификатору', async () => {
    const repository = new MemorySceneRepository();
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
    expect((await engine.fetchShare('abc'))?.title).toBe('Задача');
    expect(await engine.fetchShare('нет-такой')).toBeNull();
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
  it('сцены прежнего учителя не уезжают в чужой аккаунт', async () => {
    const repository = new MemorySceneRepository();
    const first = new FakeBackend();
    await repository.saveScene(named('Работа первого'), null);
    await sync(repository, first).run();
    expect(first.scenes.size).toBe(1);

    // Вошёл другой человек: связь с облаком забыта, сцена осталась лежать здесь.
    await repository.forgetSyncState();
    const second = new FakeBackend();
    await sync(repository, second).run();

    expect(second.scenes.size).toBe(0);
    expect((await repository.listScenes()).items).toHaveLength(1);
    expect(first.scenes.size).toBe(1);
  });
});
