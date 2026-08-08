/**
 * Что именно показать учителю о сохранности его работы.
 *
 * Состояний два, и они независимы: **что сохранено** (черновик или именованная сцена)
 * и **докуда доехало** (этот браузер или аккаунт). Прежняя одна строка их смешивала,
 * и «Сохранено» одинаково означало и «лежит только здесь», и «есть в аккаунте».
 * Поэтому здесь две подписи, а решение — чистая функция: её можно проверить целиком,
 * не поднимая ни хранилища, ни сети.
 */

import type { CloudStatus } from './cloud';

/** Как отработало локальное хранилище. */
export type LocalStage = 'saving' | 'saved' | 'unavailable';

export type Tone = 'normal' | 'warn' | 'danger';

export interface SaveView {
  /** Первая строка: что с работой. */
  label: string;
  /**
   * То же короче — для ноутбука, где ширину верхней панели делят с кнопками.
   * Обе строки лежат в разметке, а видимую выбирает вёрстка: так подпись не
   * превращается в многоточие и остаётся читаемой с учебной дистанции.
   */
  shortLabel: string;
  tone: Tone;
  /** Подробность — в подсказке при наведении. */
  detail: string;
  /** Вторая строка про облако; `null` — облака нет и говорить не о чем. */
  cloudLabel: string | null;
  cloudShortLabel: string;
  cloudTone: Tone;
  cloudDetail: string;
  /** Хранилище отказало — рядом нужно действие «Экспортировать». */
  offerExport: boolean;
}

export interface SaveInput {
  local: LocalStage;
  /** Ревизия, записанная в именованную сцену; `null` — работа ещё безымянная. */
  namedRevision: number | null;
  revision: number;
  cloud: CloudStatus;
  /** Настроен ли облачный слой вообще (иначе про облако не говорим). */
  cloudAvailable: boolean;
  online: boolean;
}

export function describeSaveState(input: SaveInput): SaveView {
  const dirty = input.namedRevision !== null && input.namedRevision !== input.revision;
  const named = input.namedRevision !== null;

  let label: string;
  let shortLabel: string;
  let tone: Tone = 'normal';
  let detail: string;

  if (input.local === 'unavailable') {
    label = 'Автосохранение недоступно';
    shortLabel = 'Не сохраняется';
    tone = 'danger';
    detail = 'Браузер не даёт записать работу. Экспортируйте её файлом, чтобы не потерять.';
  } else if (input.local === 'saving') {
    label = 'Сохраняем…';
    shortLabel = 'Сохраняем…';
    detail = 'Записываем черновик в этот браузер.';
  } else if (dirty) {
    label = 'Есть несохранённые изменения';
    shortLabel = 'Не в сцене';
    tone = 'warn';
    detail = 'Черновик сохранён, но изменения ещё не записаны в именованную сцену. Нажмите «Сохранить».';
  } else if (named) {
    label = 'Сцена сохранена';
    shortLabel = 'Сохранено';
    detail = 'Работа записана в именованную сцену.';
  } else {
    label = 'Черновик сохранён';
    shortLabel = 'Черновик';
    detail = 'Работа восстановится в этом браузере. Чтобы она попала в «Мои сцены», нажмите «Сохранить».';
  }

  const cloud = describeCloud(input);
  return { label, shortLabel, tone, detail, offerExport: input.local === 'unavailable', ...cloud };
}

type CloudView = Pick<SaveView, 'cloudLabel' | 'cloudShortLabel' | 'cloudTone' | 'cloudDetail'>;

function describeCloud(input: SaveInput): CloudView {
  if (!input.cloudAvailable) {
    return { cloudLabel: null, cloudShortLabel: '', cloudTone: 'normal', cloudDetail: '' };
  }
  if (input.cloud.state === 'off') {
    return {
      cloudLabel: 'Только в этом браузере',
      cloudShortLabel: 'Только здесь',
      cloudTone: 'normal',
      cloudDetail: 'Войдите в аккаунт, чтобы сцены открывались и на другом компьютере.',
    };
  }
  if (input.cloud.state === 'syncing') {
    return {
      cloudLabel: 'Синхронизируем…',
      cloudShortLabel: 'Обмен…',
      cloudTone: 'normal',
      cloudDetail: 'Обмениваемся изменениями с аккаунтом.',
    };
  }
  if (input.cloud.state === 'error') {
    return {
      cloudLabel: 'Синхронизация не удалась',
      cloudShortLabel: 'Обмен не удался',
      cloudTone: 'warn',
      cloudDetail: `${input.cloud.error ?? 'Облако недоступно'}. Работа сохранена здесь и будет отправлена при следующей попытке.`,
    };
  }
  if (input.cloud.state === 'pending') {
    return input.online
      ? {
          cloudLabel: `Ждут отправки: ${input.cloud.pending}`,
          cloudShortLabel: `Ждут: ${input.cloud.pending}`,
          cloudTone: 'normal',
          cloudDetail: 'Изменения сохранены здесь и сейчас уйдут в аккаунт.',
        }
      : {
          cloudLabel: 'Нет сети — отправим позже',
          cloudShortLabel: 'Нет сети',
          cloudTone: 'warn',
          cloudDetail: 'Работа сохранена в этом браузере. Как только появится сеть, она уедет в аккаунт.',
        };
  }
  return {
    cloudLabel: 'В аккаунте',
    cloudShortLabel: 'В аккаунте',
    cloudTone: 'normal',
    cloudDetail: input.cloud.lastSyncedAt
      ? `Последний обмен: ${new Date(input.cloud.lastSyncedAt).toLocaleTimeString()}.`
      : 'Сцены доступны и на другом компьютере.',
  };
}
