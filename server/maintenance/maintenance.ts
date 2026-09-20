/**
 * Фоновое обслуживание базы: сборка tombstone, уборка просроченных сессий и брошенных
 * заготовок аккаунтов.
 *
 * **Почему таймер в процессе, а не cron.** Развёртывание — один контейнер на одной машине,
 * то же допущение, на котором здесь стоят миграции при старте (`server/index.ts`).
 * Внешний cron добавил бы вторую копию окружения (`DATABASE_URL`, права, образ) и второй
 * способ узнать о сбое: запись в `stderr` чужого процесса вместо журнала сервера. Таймер
 * не добавляет ни зависимости, ни единицы развёртывания, а логи остаются в одном месте.
 * Цена решения известна: при переходе на несколько экземпляров обслуживание начнёт
 * выполняться в каждом. Оно от этого не сломается — сборка идемпотентна, а горизонт
 * двигается через `greatest`, — но станет лишней работой, и тогда его нужно будет вынести
 * отдельной командой ровно так же, как и миграции.
 *
 * **Почему запуск и работа разделены.** `runMaintenance` — обычная функция, которую тест
 * вызывает и проверяет результат. Таймер живёт только в `startMaintenance`, и его заводит
 * одна точка входа; тестовое приложение (`createTestApp`) её не проходит, поэтому в тестах
 * само по себе ничего не запускается и ни один тест не ждёт часов.
 *
 * **Почему обслуживание не бросает.** Сбой уборки — это отложенная проблема места, а не
 * повод уронить сервер, за которым идёт урок. Каждая часть выполняется независимо: упавшая
 * сборка tombstone не отменяет уборку сессий. Всё, что случилось, попадает в журнал, а
 * необработанного отказа в таймере не остаётся — иначе он стал бы `unhandledRejection`.
 */

import { collectViewReceipts } from '../catalog/store';
import { deleteAbandonedAccounts } from '../auth/accounts';
import { deleteExpiredSessions } from '../auth/session';
import { deleteExpiredActiveBrowsers } from '../telemetry';
import type { Database } from '../db/database';
import { collectTombstones, type TombstoneCollection, type TombstoneOptions } from './tombstones';

/**
 * Период обслуживания. Горизонт измеряется сутками, поэтому точность здесь не нужна вовсе:
 * четыре прогона в сутки означают, что tombstone живёт лишними шесть часов в худшем случае.
 * Реже — накапливается работа на один прогон, чаще — впустую разбудили базу.
 */
export const MAINTENANCE_INTERVAL_MS = 6 * 60 * 60 * 1000;

/**
 * Задержка первого прогона. Не ноль, чтобы старт сервера отвечал на запросы раньше, чем
 * начнёт удалять строки; и не «только по интервалу», иначе сервер, который перезапускают
 * чаще периода, не собрал бы ни одного tombstone.
 */
export const MAINTENANCE_START_DELAY_MS = 60 * 1000;

/**
 * Сколько живёт заготовка аккаунта, по которой так и не перешли. Ссылка действует час, так
 * что сутки — это с большим запасом: письмо, найденное в спаме на следующий день, ещё
 * застанет свою строку, а не заведёт вторую.
 */
export const ABANDONED_ACCOUNT_TTL_MS = 24 * 60 * 60 * 1000;

/** Ровно то, что нужно обслуживанию от журнала: pino подходит как есть. */
export interface MaintenanceLogger {
  info(details: Record<string, unknown>, message: string): void;
  error(details: Record<string, unknown>, message: string): void;
}

export interface MaintenanceOptions {
  readonly db: Database;
  readonly log: MaintenanceLogger;
  readonly tombstones?: TombstoneOptions;
  /** Переопределяется тестом: ждать сутки в прогоне неоткуда. */
  readonly abandonedAfterMs?: number;
}

/** Результат прогона; `null` — эта часть упала и записана в журнал. */
export interface MaintenanceReport {
  readonly tombstones: TombstoneCollection | null;
  readonly sessions: number | null;
  readonly abandoned: number | null;
  readonly viewReceipts: number | null;
  readonly activeBrowsers: number | null;
}

/** Один прогон обслуживания. Не бросает никогда: обо всём рассказывают журнал и отчёт. */
export async function runMaintenance(options: MaintenanceOptions): Promise<MaintenanceReport> {
  const { db, log } = options;

  let tombstones: TombstoneCollection | null = null;
  try {
    tombstones = await collectTombstones(db, options.tombstones ?? {});
    // Молчим, когда собирать было нечего: обычный прогон не должен засорять журнал.
    if (tombstones.collected > 0) {
      log.info({ ...tombstones }, 'собраны tombstone старше горизонта');
    }
  } catch (error) {
    log.error({ err: error }, 'сборка tombstone не удалась');
  }

  let sessions: number | null = null;
  try {
    sessions = await deleteExpiredSessions(db);
    if (sessions > 0) log.info({ sessions }, 'удалены просроченные сессии');
  } catch (error) {
    log.error({ err: error }, 'уборка просроченных сессий не удалась');
  }

  let abandoned: number | null = null;
  try {
    abandoned = await deleteAbandonedAccounts(db, options.abandonedAfterMs ?? ABANDONED_ACCOUNT_TTL_MS);
    if (abandoned > 0) log.info({ abandoned }, 'удалены заготовки аккаунтов, которыми не воспользовались');
  } catch (error) {
    log.error({ err: error }, 'уборка брошенных заготовок не удалась');
  }

  let viewReceipts: number | null = null;
  try {
    viewReceipts = await collectViewReceipts(db);
    if (viewReceipts > 0) log.info({ viewReceipts }, 'Collected expired publication view receipts');
  } catch (error) {
    log.error({ err: error }, 'Publication view receipt collection failed');
  }

  let activeBrowsers: number | null = null;
  try {
    activeBrowsers = await deleteExpiredActiveBrowsers(db);
    if (activeBrowsers > 0) log.info({ activeBrowsers }, 'Collected expired active-browser hashes');
  } catch (error) {
    log.error({ err: error }, 'Active-browser hash collection failed');
  }

  return { tombstones, sessions, abandoned, viewReceipts, activeBrowsers };
}

export interface MaintenanceSchedule {
  readonly db: Database;
  readonly log: MaintenanceLogger;
  readonly intervalMs?: number;
  readonly startDelayMs?: number;
}

export interface MaintenanceHandle {
  /** Останавливает расписание. Идемпотентно; уже идущий прогон досматривается до конца. */
  stop(): void;
}

/**
 * Заводит расписание. Следующий прогон назначается **после** завершения предыдущего, а не
 * по фиксированной сетке: затянувшаяся уборка иначе накладывалась бы сама на себя и
 * удваивала нагрузку ровно тогда, когда база и так не справляется.
 */
export function startMaintenance(schedule: MaintenanceSchedule): MaintenanceHandle {
  const { db, log } = schedule;
  const intervalMs = schedule.intervalMs ?? MAINTENANCE_INTERVAL_MS;
  const startDelayMs = schedule.startDelayMs ?? MAINTENANCE_START_DELAY_MS;

  let timer: NodeJS.Timeout | null = null;
  let stopped = false;

  const arm = (delayMs: number): void => {
    if (stopped) return;
    timer = setTimeout(() => {
      // `runMaintenance` не бросает, поэтому `void` здесь не прячет отказ.
      void runMaintenance({ db, log }).then(() => arm(intervalMs));
    }, delayMs);
    // Таймер не держит процесс: остановка сервера не должна ждать следующего прогона.
    timer.unref();
  };

  arm(startDelayMs);

  return {
    stop(): void {
      stopped = true;
      if (timer) clearTimeout(timer);
      timer = null;
    },
  };
}
