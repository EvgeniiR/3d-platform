import { describe, expect, it } from 'vitest';
import type { DocumentDurability } from './repository';
import { describeSaveState } from './saveState';

function durable(location: DocumentDurability['location'], kind: DocumentDurability['kind'] = 'draft'): DocumentDurability {
  return { kind, documentId: 'doc', revision: 7, location, error: location === 'failed' ? 'сеть недоступна' : null };
}

describe('статус текущей ревизии', () => {
  it('показывает device, queued и synced без глобального CloudStatus', () => {
    expect(describeSaveState({ local: 'saved', durability: durable('device') }).label).toBe('Только на устройстве');
    expect(describeSaveState({ local: 'saved', durability: durable('queued') }).label)
      .toBe('Сохранено на устройстве — ждёт сеть');
    expect(describeSaveState({ local: 'saved', durability: durable('synced', 'scene') }).label)
      .toBe('Сохранено в облаке');
  });

  it('ошибка относится к операции этой ревизии и предлагает retry', () => {
    expect(describeSaveState({ local: 'saved', durability: durable('failed') })).toMatchObject({
      label: 'Не удалось сохранить в облаке — повторить',
      retryable: true,
      tone: 'danger',
    });
  });

  it('локальная запись и отказ хранилища перекрывают destination', () => {
    expect(describeSaveState({ local: 'saving', durability: durable('synced') }).label).toBe('Сохраняем на устройстве…');
    expect(describeSaveState({ local: 'unavailable', durability: durable('synced') })).toMatchObject({
      label: 'Автосохранение недоступно', offerExport: true,
    });
  });
});
