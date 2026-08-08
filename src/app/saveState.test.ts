import { describe, expect, it } from 'vitest';
import { OFFLINE_STATUS, type CloudStatus } from './cloud';
import { describeSaveState, type SaveInput } from './saveState';

function view(patch: Partial<SaveInput> = {}) {
  return describeSaveState({
    local: 'saved',
    namedRevision: null,
    revision: 1,
    cloud: OFFLINE_STATUS,
    cloudAvailable: false,
    online: true,
    ...patch,
  });
}

function cloud(patch: Partial<CloudStatus>): CloudStatus {
  return { ...OFFLINE_STATUS, ...patch };
}

describe('что показать о сохранности работы', () => {
  it('различает черновик, именованную сцену и несохранённые изменения', () => {
    expect(view().label).toBe('Черновик сохранён');
    expect(view({ namedRevision: 4, revision: 4 }).label).toBe('Сцена сохранена');
    expect(view({ namedRevision: 4, revision: 5 })).toMatchObject({
      label: 'Есть несохранённые изменения',
      tone: 'warn',
    });
  });

  it('отказ хранилища перекрывает всё и предлагает экспорт', () => {
    const failed = view({ local: 'unavailable', namedRevision: 4, revision: 9 });
    expect(failed.tone).toBe('danger');
    expect(failed.offerExport).toBe(true);
  });

  it('молчит про облако там, где облака нет', () => {
    expect(view().cloudLabel).toBeNull();
    expect(view({ cloudAvailable: true }).cloudLabel).toBe('Только в этом браузере');
  });

  it('различает «нет сети» и «сейчас отправим»', () => {
    const offline = view({ cloudAvailable: true, online: false, cloud: cloud({ state: 'pending', pending: 2 }) });
    expect(offline).toMatchObject({ cloudLabel: 'Нет сети — отправим позже', cloudTone: 'warn' });

    const queued = view({ cloudAvailable: true, cloud: cloud({ state: 'pending', pending: 2 }) });
    expect(queued.cloudLabel).toBe('Ждут отправки: 2');
    expect(queued.cloudTone).toBe('normal');
  });

  it('ошибка обмена не выдаётся за потерю работы', () => {
    const broken = view({ cloudAvailable: true, cloud: cloud({ state: 'error', error: 'сеть недоступна' }) });
    expect(broken.label).toBe('Черновик сохранён');
    expect(broken.cloudTone).toBe('warn');
    expect(broken.cloudDetail).toContain('сохранена здесь');
  });

  it('успешный обмен виден отдельной строкой', () => {
    expect(view({ cloudAvailable: true, cloud: cloud({ state: 'synced' }) }).cloudLabel).toBe('В аккаунте');
  });
});
