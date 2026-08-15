import { describe, expect, it } from 'vitest';
import type { DocumentDurability } from './repository';
import { describeSaveState } from './saveState';

function durable(location: DocumentDurability['location'], kind: DocumentDurability['kind'] = 'draft'): DocumentDurability {
  return { kind, documentId: 'doc', revision: 7, location, error: location === 'failed' ? 'сеть недоступна' : null };
}

describe('статус текущей ревизии', () => {
  it('показывает device, queued и synced без глобального CloudStatus', () => {
    expect(describeSaveState({ local: 'saved', durability: durable('device'), queued: false }).label)
      .toBe('Только на устройстве');
    expect(describeSaveState({ local: 'saved', durability: durable('queued'), queued: true }).label)
      .toBe('Сохранено на устройстве — ждёт сеть');
    expect(describeSaveState({ local: 'saved', durability: durable('synced', 'scene'), queued: false }).label)
      .toBe('Сохранено в облаке');
  });

  it('ревизия вне очереди не выдаётся за ожидание сети', () => {
    // После расхождения местная ревизия остаётся на устройстве, а очередь пуста: сама
    // она никуда не уедет, и подпись обязана назвать действие, а не обещать сеть.
    expect(describeSaveState({ local: 'saved', durability: durable('queued', 'scene'), queued: false }))
      .toMatchObject({ label: 'В облако не отправлено', tone: 'warn', retryable: false });
    expect(describeSaveState({ local: 'saved', durability: durable('queued', 'scene'), queued: false }).detail)
      .toContain('сохраните задачу заново');
  });

  it('ошибка относится к операции этой ревизии и предлагает retry', () => {
    expect(describeSaveState({ local: 'saved', durability: durable('failed'), queued: true })).toMatchObject({
      label: 'Не удалось сохранить в облаке — повторить',
      retryable: true,
      tone: 'danger',
    });
  });

  it('локальная запись и отказ хранилища перекрывают destination', () => {
    expect(describeSaveState({ local: 'saving', durability: durable('synced'), queued: false }).label)
      .toBe('Сохраняем на устройстве…');
    expect(describeSaveState({ local: 'unavailable', durability: durable('synced'), queued: false })).toMatchObject({
      label: 'Автосохранение недоступно', offerExport: true,
    });
  });
});
