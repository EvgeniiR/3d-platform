import { describe, expect, it } from 'vitest';
import { copyDocument, DOCUMENT_VERSION, type DocumentState } from './document';
import {
  cleanSceneTitle,
  copyEnvelopeToAccount,
  MemorySceneRepository,
  RevisionConflictError,
  SceneTitleConflictError,
  sceneTitleKey,
} from './repository';
import { createInitialState, reducer, toDocumentState, toDraftHistoryRecord } from './store';

/** Именованная сцена всегда имеет введённое человеком название — пустое отвергается. */
function named(title: string): DocumentState {
  return toDocumentState(reducer(createInitialState(), { type: 'set-scene-title', title }));
}

describe('SceneRepository lifecycle', () => {
  it('хранит draft отдельно от именованной сцены', async () => {
    const repository = new MemorySceneRepository();
    const original = named('Именованная');
    await repository.saveScene(original, null);
    const edited = toDocumentState(reducer(createInitialState(), { type: 'set-scene-title', title: 'Черновик' }));
    await repository.saveDraft(edited);

    expect((await repository.getDraft())?.title).toBe('Черновик');
    expect((await repository.getScene(original.documentId))?.title).not.toBe('Черновик');
  });

  it('keeps undo history local and outside document envelopes and cloud operations', async () => {
    const repository = new MemorySceneRepository({}, 'account:first');
    const initial = createInitialState();
    const edited = reducer(initial, { type: 'rename-point', id: initial.scene.points[0].id, name: 'X' });
    await repository.saveDraft(toDocumentState(edited));
    await repository.saveDraftHistory(toDraftHistoryRecord(edited));

    expect((await repository.getDraftHistory())?.history.past).toHaveLength(1);
    const pending = await repository.pendingOperations();
    expect(pending).toHaveLength(1);
    expect(JSON.stringify(pending[0])).not.toContain('"history"');
    expect(JSON.stringify(await repository.getDraft())).not.toContain('"history"');
  });

  it('атомарная замена оставляет только пять последних recovery', async () => {
    const repository = new MemorySceneRepository();
    let document = toDocumentState(createInitialState());
    await repository.saveDraft(document);
    for (let index = 0; index < 7; index += 1) {
      document = copyDocument({ ...document, scene: { ...document.scene, title: `Работа ${index}` } });
      await repository.replaceDraft(document);
    }
    expect(await repository.listRecovery()).toHaveLength(5);
    expect((await repository.getDraft())?.title).toBe('Работа 6');
  });

  it('gives each replaced work one recovery slot holding its latest state', async () => {
    const repository = new MemorySceneRepository();
    const first = copyDocument(named('Первый урок'));
    const second = copyDocument(named('Второй урок'));
    await repository.saveDraft(first);
    // Moving back and forth between two lessons is ordinary classroom work; it must not
    // spend all five slots on two documents and push genuinely lost work off the shelf.
    for (const opened of [second, first, second, first, second]) {
      await repository.saveDraft(opened.documentId === first.documentId ? second : first);
      await repository.replaceDraft(opened);
    }
    expect((await repository.listRecovery()).map((item) => item.title)).toEqual(['Первый урок', 'Второй урок']);

    // The slot follows the work, so an edited lesson is shelved at the state it reached.
    const edited = { ...first, revision: first.revision + 1, scene: { ...first.scene, title: 'Первый урок после правки' } };
    await repository.saveDraft(edited);
    await repository.replaceDraft(second);
    const shelved = await repository.listRecovery();
    expect(shelved.map((item) => item.title)).toEqual(['Первый урок после правки', 'Второй урок']);
    expect(shelved.filter((item) => item.documentId === first.documentId)).toHaveLength(1);
  });

  it('сообщает о квоте, ошибке записи и optimistic revision conflict', async () => {
    const full = new MemorySceneRepository({ usage: 81, quota: 100 });
    expect((await full.storageUsage())?.warning).toBe(true);

    const broken = new MemorySceneRepository({ failWrites: true });
    await expect(broken.saveDraft(toDocumentState(createInitialState()))).rejects.toMatchObject({ name: 'QuotaExceededError' });

    const repository = new MemorySceneRepository();
    const document = named('Именованная');
    await repository.saveScene(document, null);
    await expect(repository.saveScene({ ...document, revision: 2 }, 99)).rejects.toBeInstanceOf(RevisionConflictError);
  });

  it('сравнивает названия без учёта регистра и крайних пробелов', async () => {
    expect(cleanSceneTitle('  Куб  ')).toBe('Куб');
    expect(sceneTitleKey('  КУБ  ')).toBe(sceneTitleKey('куб'));

    const repository = new MemorySceneRepository();
    const original = named('Именованная');
    await repository.saveScene(original, null);
    const duplicate = copyDocument({
      ...original,
      scene: { ...original.scene, title: `  ${original.scene.title.toLocaleUpperCase('ru-RU')}  ` },
    });
    await expect(repository.saveScene(duplicate, null)).rejects.toBeInstanceOf(SceneTitleConflictError);
    await expect(repository.saveScene(copyDocument({
      ...original,
      scene: { ...original.scene, title: '   ' },
    }), null)).rejects.toThrow('Введите название сцены');
  });

  it('подбирает суффикс и атомарно перезаписывает подтверждённое совпадение', async () => {
    const repository = new MemorySceneRepository();
    const first = named('Первая сцена');
    const second = copyDocument({ ...first, scene: { ...first.scene, title: 'Вторая сцена' } });
    await repository.saveScene(first, null);
    await repository.saveScene(second, null);

    expect(await repository.suggestUniqueSceneTitle(first.scene.title)).toBe(`${first.scene.title} (2)`);
    expect(await repository.suggestUniqueSceneTitle('Свободное имя', undefined, true)).toBe('Свободное имя (2)');

    const renamed = {
      ...second,
      revision: second.revision + 1,
      scene: { ...second.scene, title: first.scene.title.toLocaleLowerCase('ru-RU') },
    };
    const conflict = await repository.findSceneByTitle(first.scene.title);
    expect(conflict).not.toBeNull();
    await repository.saveScene(renamed, second.revision, {
      documentId: conflict!.documentId,
      revision: conflict!.revision,
    });

    expect(await repository.getScene(first.documentId)).toBeNull();
    expect((await repository.getScene(second.documentId))?.title).toBe(first.scene.title.toLocaleLowerCase('ru-RU'));
    expect((await repository.listScenes()).items).toHaveLength(1);
  });

  it('не принимает устаревшее подтверждение перезаписи', async () => {
    const repository = new MemorySceneRepository();
    const first = named('Исходная сцена');
    const second = copyDocument({ ...first, scene: { ...first.scene, title: 'Другая сцена' } });
    await repository.saveScene(first, null);
    await repository.saveScene(second, null);
    const renamed = { ...second, scene: { ...second.scene, title: first.scene.title }, revision: 2 };

    await expect(repository.saveScene(renamed, second.revision, {
      documentId: first.documentId,
      revision: first.revision + 1,
    })).rejects.toBeInstanceOf(SceneTitleConflictError);
  });
});

describe('device/account namespaces', () => {
  it('возвращает durable state конкретной draft/scene revision и ошибку её операции', async () => {
    const repository = new MemorySceneRepository({}, 'account:first');
    const document = named('Текущая');
    const scene = await repository.saveScene(document, null);
    await repository.saveDraft(document);

    expect(await repository.documentDurability('scene', scene.documentId, scene.revision)).toMatchObject({ location: 'queued', kind: 'scene' });
    expect(await repository.documentDurability('draft', document.documentId, document.revision)).toMatchObject({ location: 'queued', kind: 'draft' });
    expect(await repository.documentDurability('draft', document.documentId, document.revision + 1)).toBeNull();

    const put = (await repository.pendingOperations()).find((operation) => operation.operation === 'put')!;
    await repository.markOperationFailed(put.id, 'сеть недоступна');
    expect(await repository.documentDurability('scene', scene.documentId, scene.revision)).toMatchObject({
      location: 'failed', error: 'сеть недоступна',
    });
    await repository.completeOperation(put.id);
    await repository.markSynced({ documentId: scene.documentId, revision: scene.revision, seq: 7 });
    expect(await repository.documentDurability('scene', scene.documentId, scene.revision)).toMatchObject({ location: 'synced' });
  });

  it('явно копирует device-записи в account с новыми id и именами, не удаляя оригиналы', async () => {
    const device = new MemorySceneRepository();
    const account = device.inScope('account:first');
    const original = await device.saveScene(named('Урок'), null);
    await account.saveScene(named('Урок'), null);

    const first = await copyEnvelopeToAccount(original, account, 'Без названия');
    const second = await copyEnvelopeToAccount(original, account, 'Без названия');

    expect(first.documentId).not.toBe(original.documentId);
    expect(second.documentId).not.toBe(first.documentId);
    expect([first.title, second.title]).toEqual(['Урок (2)', 'Урок (3)']);
    expect(await device.getScene(original.documentId)).toEqual(original);
    expect((await account.listScenes()).items).toHaveLength(3);
  });

  it('изолирует draft, recovery, scenes, outbox и sync metadata для device и двух uid', async () => {
    const device = new MemorySceneRepository();
    const first = device.inScope('account:first');
    const second = device.inScope('account:second');

    const deviceDocument = named('На устройстве');
    const firstDocument = copyDocument({ ...deviceDocument, scene: { ...deviceDocument.scene, title: 'Первый' } });
    // Один documentId допустим в двух uid: scope — часть локальной идентичности.
    const secondDocument = { ...firstDocument, scene: { ...firstDocument.scene, title: 'Второй' } };

    await device.saveDraft(deviceDocument);
    await device.replaceDraft(copyDocument({ ...deviceDocument, scene: { ...deviceDocument.scene, title: 'Новый device draft' } }));
    await device.saveScene(deviceDocument, null);
    await first.saveDraft(firstDocument);
    await first.replaceDraft(copyDocument({ ...firstDocument, scene: { ...firstDocument.scene, title: 'Новый первый draft' } }));
    await first.saveScene(firstDocument, null);
    await second.saveDraft(secondDocument);
    await second.saveScene(secondDocument, null);
    await first.markSynced({ documentId: firstDocument.documentId, revision: firstDocument.revision, seq: 11 });
    await second.markSynced({ documentId: secondDocument.documentId, revision: secondDocument.revision, seq: 22 });
    await first.markDraftSynced({ documentId: firstDocument.documentId, revision: firstDocument.revision, seq: 33 });
    await second.markDraftSynced({ documentId: secondDocument.documentId, revision: secondDocument.revision, seq: 44 });

    expect((await device.getDraft())?.title).toBe('Новый device draft');
    expect((await first.getDraft())?.title).toBe('Новый первый draft');
    expect((await second.getDraft())?.title).toBe('Второй');
    expect((await device.listRecovery()).map((item) => item.title)).toEqual(['На устройстве']);
    expect((await first.listRecovery()).map((item) => item.title)).toEqual(['Первый']);
    expect(await second.listRecovery()).toEqual([]);
    expect((await device.listScenes()).items.map((item) => item.title)).toEqual(['На устройстве']);
    expect((await first.listScenes()).items.map((item) => item.title)).toEqual(['Первый']);
    expect((await second.listScenes()).items.map((item) => item.title)).toEqual(['Второй']);
    expect(await device.pendingOperations()).toEqual([]);
    expect((await first.pendingOperations()).map((item) => item.operation)).toEqual(['put-draft', 'put']);
    expect((await second.pendingOperations()).map((item) => item.operation)).toEqual(['put-draft', 'put']);
    expect((await first.pendingOperations()).filter((item) => item.operation !== 'delete').map((item) => item.envelope.title))
      .not.toContain('Второй');
    expect((await second.pendingOperations()).filter((item) => item.operation !== 'delete').map((item) => item.envelope.title))
      .not.toContain('Первый');
    expect((await first.syncedPoint(firstDocument.documentId))?.seq).toBe(11);
    expect((await second.syncedPoint(secondDocument.documentId))?.seq).toBe(22);
    expect((await first.draftSyncedPoint())?.seq).toBe(33);
    expect((await second.draftSyncedPoint())?.seq).toBe(44);
  });

  it('переключение scope не очищает прежний account cache и не переносит device outbox', async () => {
    const device = new MemorySceneRepository();
    const first = device.inScope('account:first');
    const second = device.inScope('account:second');
    await device.saveDraft(named('Анонимный черновик'));
    await first.saveScene(named('Работа первого'), null);
    const firstPending = await first.pendingOperations();

    expect((await second.listScenes()).items).toEqual([]);
    expect(await second.getDraft()).toBeNull();
    expect(await second.pendingOperations()).toEqual([]);
    expect((await first.listScenes()).items.map((item) => item.title)).toEqual(['Работа первого']);
    expect(await first.pendingOperations()).toEqual(firstPending);
    expect((await device.getDraft())?.title).toBe('Анонимный черновик');
    expect(await device.pendingOperations()).toEqual([]);
  });

  it('несколько автосохранений оставляют одну последнюю put-draft', async () => {
    const repository = new MemorySceneRepository({}, 'account:first');
    const first = named('Первый снимок');
    const second = { ...first, revision: first.revision + 1, scene: { ...first.scene, title: 'Второй снимок' } };
    const third = { ...second, revision: second.revision + 1, scene: { ...second.scene, title: 'Последний снимок' } };

    await repository.saveDraft(first);
    const alreadyReadBySync = await repository.pendingOperations();
    await repository.saveDraft(second);
    await repository.saveDraft(third);

    const pending = await repository.pendingOperations();
    expect(alreadyReadBySync).toHaveLength(1);
    expect(alreadyReadBySync[0].operation).toBe('put-draft');
    expect(pending).toHaveLength(1);
    expect(pending[0]).toMatchObject({ operation: 'put-draft', envelope: { title: 'Последний снимок' } });
  });

  it('coalescing draft не удаляет put/delete именованных сцен', async () => {
    const repository = new MemorySceneRepository({}, 'account:first');
    const scene = named('Именованная');
    await repository.saveScene(scene, null);
    await repository.deleteScene(scene.documentId);
    await repository.saveDraft(named('Draft 1'));
    await repository.saveDraft(named('Draft 2'));

    expect((await repository.pendingOperations()).map((item) => item.operation)).toEqual(['put', 'delete', 'put-draft']);
  });

  it('coalescing одного uid не затрагивает put-draft другого uid', async () => {
    const first = new MemorySceneRepository({}, 'account:first');
    const second = first.inScope('account:second');
    await first.saveDraft(named('Первый uid, старая'));
    await second.saveDraft(named('Второй uid'));
    const secondPending = await second.pendingOperations();

    await first.saveDraft(named('Первый uid, новая'));

    expect((await first.pendingOperations()).map((item) => item.operation)).toEqual(['put-draft']);
    expect((await first.pendingOperations())[0]).toMatchObject({ envelope: { title: 'Первый uid, новая' } });
    expect(await second.pendingOperations()).toEqual(secondPending);
  });
});

describe('запись прежнего формата', () => {
  /** Документ, записанный версией, которую эта сборка открыть не может. */
  function outdated(): DocumentState {
    return { ...named('Старая сцена'), version: 4 } as unknown as DocumentState;
  }

  it('черновик помечается и не выдаётся как рабочий', async () => {
    const repository = new MemorySceneRepository();
    await repository.saveDraft(outdated());
    const draft = await repository.getDraft();

    expect(draft?.incompatible).toBe(true);
  });

  it('сцена остаётся в списке с пометкой, а не пропадает', async () => {
    const repository = new MemorySceneRepository();
    const stale = outdated();
    await repository.saveScene(stale, null);
    const current = copyDocument({
      ...toDocumentState(createInitialState()),
      scene: { ...toDocumentState(createInitialState()).scene, title: 'Свежая сцена' },
    });
    await repository.saveScene(current, null);

    const { items } = await repository.listScenes();
    expect(items).toHaveLength(2);
    expect(items.find((item) => item.documentId === stale.documentId)?.incompatible).toBe(true);
    expect(items.find((item) => item.documentId === current.documentId)?.incompatible).toBeUndefined();
    expect((await repository.getScene(stale.documentId))?.incompatible).toBe(true);
  });
});

describe('черновик, который эта версия не прочитала', () => {
  /**
   * По D-076 формат мигрирует только вперёд, поэтому запись более новой версии —
   * не ошибка, а обещанное положение дел: откат площадки, школа со старой сборкой.
   */
  function fromFuture(title: string): DocumentState {
    return { ...named(title), version: DOCUMENT_VERSION + 1 } as unknown as DocumentState;
  }

  it('откладывается при чтении и переживает автосохранение поверх черновика', async () => {
    const repository = new MemorySceneRepository();
    const lesson = fromFuture('Урок про пирамиду');
    await repository.saveDraft(lesson);

    expect((await repository.getDraft())?.incompatible).toBe(true);
    // Строка черновика одна: следующий кадр автосохранения ложится ровно на неё.
    await repository.saveDraft(toDocumentState(createInitialState()));

    expect((await repository.getDraft())?.incompatible).toBeUndefined();
    const put = await repository.listUnreadableDrafts();
    expect(put).toHaveLength(1);
    expect(put[0].payload).toEqual(lesson);
  });

  it('не плодит копий при повторных чтениях одной записи', async () => {
    const repository = new MemorySceneRepository();
    await repository.saveDraft(fromFuture('Один и тот же'));
    await repository.getDraft();
    await repository.getDraft();
    await repository.getDraft();

    expect(await repository.listUnreadableDrafts()).toHaveLength(1);
  });

  it('держит пять разных работ и вытесняет самую старую шестой', async () => {
    const repository = new MemorySceneRepository();
    const titles = ['Первая', 'Вторая', 'Третья', 'Четвёртая', 'Пятая', 'Шестая'];
    for (const title of titles) {
      await repository.saveDraft(fromFuture(title));
      await repository.getDraft();
    }

    const kept = (await repository.listUnreadableDrafts()).map((item) => item.title);
    expect(kept).toHaveLength(5);
    expect(kept).not.toContain('Первая');
    expect(kept).toContain('Шестая');
  });

  it('уходит только по решению учителя', async () => {
    const repository = new MemorySceneRepository();
    const lesson = fromFuture('Ненужный');
    await repository.saveDraft(lesson);
    await repository.getDraft();

    await repository.discardUnreadableDraft(lesson.documentId);
    expect(await repository.listUnreadableDrafts()).toHaveLength(0);
  });

  it('не переходит между устройством и аккаунтом', async () => {
    const device = new MemorySceneRepository();
    await device.saveDraft(fromFuture('Только на устройстве'));
    await device.getDraft();

    expect(await device.inScope('account:teacher').listUnreadableDrafts()).toHaveLength(0);
    expect(await device.listUnreadableDrafts()).toHaveLength(1);
  });

  /**
   * Отказ живёт не в одном подобранном примере, а в диапазоне форм: версия из будущего,
   * чужой формат, неизвестный тип задачи, разрушенная сцена. Откладывать нужно любую —
   * и отдавать её байт в байт, потому что разобрать их сможет только другая площадка.
   */
  it('откладывает запись любой формы и отдаёт её неизменной', async () => {
    const base = named('Пострадавшая работа');
    const shapes: Record<string, unknown> = {
      'версия из будущего': { ...base, version: DOCUMENT_VERSION + 1 },
      'чужой формат': { ...base, format: 'other-editor-document' },
      'неизвестный тип задачи': { ...base, taskKind: 'не-существует' },
      'разрушенная сцена': { ...base, scene: { ...base.scene, points: 'не массив' } },
      'сцены нет вовсе': { ...base, scene: { title: '' } },
    };

    for (const [shape, payload] of Object.entries(shapes)) {
      const repository = new MemorySceneRepository();
      await repository.saveDraft(payload as DocumentState);
      expect((await repository.getDraft())?.incompatible, shape).toBe(true);

      const put = await repository.listUnreadableDrafts();
      expect(put, shape).toHaveLength(1);
      expect(put[0].payload, shape).toEqual(payload);
    }
  });
});
