/** Честная подпись сохранности ровно открытого documentId+revision. */

import type { DocumentDurability } from './repository';

export type LocalStage = 'saving' | 'saved' | 'unavailable';
export type Tone = 'normal' | 'warn' | 'danger';

export interface SaveView {
  label: string;
  tone: Tone;
  /** Пояснение остаётся видимым рядом со статусом и доступно без hover. */
  detail: string;
  offerExport: boolean;
  retryable: boolean;
}

export interface SaveInput {
  local: LocalStage;
  durability: DocumentDurability | null;
  /**
   * Стоит ли ровно эта запись в очереди отправки.
   *
   * `documentDurability` называет `queued` две разные вещи: запись, которая ждёт своей
   * очереди, и запись, которую облако не подтверждало и уже не подтвердит само. Вторая
   * появляется после расхождения: местная правка остаётся на устройстве, подтверждённой
   * для строки становится облачная ветка, а очередь пуста. Обещать там «ждёт сеть»
   * значило бы отправить учителя домой с работой, которая никуда не уедет.
   */
  queued: boolean;
}

export function describeSaveState({ local, durability, queued }: SaveInput): SaveView {
  if (local === 'unavailable') {
    return {
      label: 'Автосохранение недоступно',
      tone: 'danger',
      detail: 'Экспортируйте задачу файлом, чтобы не потерять работу.',
      offerExport: true,
      retryable: false,
    };
  }
  if (local === 'saving' || durability === null) {
    return {
      label: 'Сохраняем на устройстве…',
      tone: 'normal',
      detail: 'Записываем текущую версию задачи.',
      offerExport: false,
      retryable: false,
    };
  }

  const kind = durability.kind === 'draft' ? 'Текущая версия — черновик.' : 'Текущая версия добавлена в мои задачи.';
  if (durability.location === 'device') {
    return {
      label: 'Только на устройстве',
      tone: 'normal',
      detail: kind,
      offerExport: false,
      retryable: false,
    };
  }
  if (durability.location === 'queued') {
    if (!queued) {
      return {
        label: 'В облако не отправлено',
        tone: 'warn',
        detail: `${kind} Эта версия не стоит в очереди и сама в облако не уедет: сохраните задачу заново.`,
        offerExport: false,
        retryable: false,
      };
    }
    return {
      label: 'Сохранено на устройстве — ждёт сеть',
      tone: 'warn',
      detail: kind,
      offerExport: false,
      retryable: false,
    };
  }
  if (durability.location === 'failed') {
    return {
      label: 'Не удалось сохранить в облаке — повторить',
      tone: 'danger',
      detail: `${kind} ${durability.error ?? 'Облако не ответило.'}`,
      offerExport: false,
      retryable: true,
    };
  }
  return {
    label: 'Сохранено в облаке',
    tone: 'normal',
    detail: kind,
    offerExport: false,
    retryable: false,
  };
}
