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
}

export function describeSaveState({ local, durability }: SaveInput): SaveView {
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
