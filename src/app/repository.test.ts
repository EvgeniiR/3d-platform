import { describe, expect, it } from 'vitest';
import { copyDocument, type DocumentState } from './document';
import {
  cleanSceneTitle,
  MemorySceneRepository,
  RevisionConflictError,
  SceneTitleConflictError,
  sceneTitleKey,
} from './repository';
import { createInitialState, reducer, toDocumentState } from './store';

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
