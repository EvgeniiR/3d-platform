/**
 * Background database maintenance: collecting tombstones, cleaning expired sessions and
 * abandoned account stubs.
 *
 * **Why an in-process timer and not cron.** The deployment is one container on one machine,
 * the same assumption on which migrations at startup rest here (`server/index.ts`). An
 * external cron would add a second copy of the environment (`DATABASE_URL`, permissions, the
 * image) and a second way to learn of a failure: a write to the `stderr` of someone else's
 * process instead of the server's log. A timer adds neither a dependency nor a deployment
 * unit, and the logs stay in one place. The price of the decision is known: when moving to
 * several instances the maintenance will start running in each. It will not break because of
 * that — the collection is idempotent and the horizon moves through `greatest` — but it will
 * become redundant work, and then it will have to be moved out into a separate command, just
 * like the migrations.
 *
 * **Why starting and doing the work are separated.** `runMaintenance` is an ordinary function
 * that a test calls and checks the result of. The timer lives only in `startMaintenance`, and
 * it is started by one entry point; the test application (`createTestApp`) does not pass
 * through it, so in tests nothing starts on its own and no test waits for hours.
 *
 * **Why the maintenance does not throw.** A cleanup failure is a deferred problem of space,
 * not a reason to bring down the server a lesson is running on. Each part runs independently:
 * a failed tombstone collection does not cancel the session cleanup. Everything that happened
 * goes into the log, and no unhandled failure is left in the timer — otherwise it would become
 * an `unhandledRejection`.
 */

import { collectViewReceipts } from '../catalog/store';
import { deleteAbandonedAccounts } from '../auth/accounts';
import { deleteExpiredSessions } from '../auth/session';
import { deleteExpiredVisitors } from '../telemetry';
import type { Database } from '../db/database';
import { collectTombstones, type TombstoneCollection, type TombstoneOptions } from './tombstones';

/**
 * The maintenance period. The horizon is measured in days, so precision is not needed at all:
 * four runs a day mean a tombstone lives six extra hours in the worst case. Less often — work
 * accumulates for one run, more often — the database is woken up for nothing.
 */
export const MAINTENANCE_INTERVAL_MS = 6 * 60 * 60 * 1000;

/**
 * The delay of the first run. Not zero, so that the server starts answering requests before
 * it begins deleting rows; and not "only by the interval", otherwise a server that is
 * restarted more often than the period would never collect a single tombstone.
 */
export const MAINTENANCE_START_DELAY_MS = 60 * 1000;

/**
 * How long an account stub lives that was never followed through. The link is valid for an
 * hour, so a day is a large margin: a letter found in spam the next day will still find its
 * row, rather than create a second.
 */
export const ABANDONED_ACCOUNT_TTL_MS = 24 * 60 * 60 * 1000;

/** Exactly what the maintenance needs from a logger: pino fits as is. */
export interface MaintenanceLogger {
  info(details: Record<string, unknown>, message: string): void;
  error(details: Record<string, unknown>, message: string): void;
}

export interface MaintenanceOptions {
  readonly db: Database;
  readonly log: MaintenanceLogger;
  readonly tombstones?: TombstoneOptions;
  /** Overridden by a test: there is nowhere to wait a day in a run. */
  readonly abandonedAfterMs?: number;
}

/** The result of a run; `null` — this part failed and was written to the log. */
export interface MaintenanceReport {
  readonly tombstones: TombstoneCollection | null;
  readonly sessions: number | null;
  readonly abandoned: number | null;
  readonly viewReceipts: number | null;
  readonly visitors: number | null;
}

/** One maintenance run. Never throws: the log and the report tell about everything. */
export async function runMaintenance(options: MaintenanceOptions): Promise<MaintenanceReport> {
  const { db, log } = options;

  let tombstones: TombstoneCollection | null = null;
  try {
    tombstones = await collectTombstones(db, options.tombstones ?? {});
    // Silent when there was nothing to collect: an ordinary run must not clutter the log.
    if (tombstones.collected > 0) {
      log.info({ ...tombstones }, 'tombstones older than the horizon collected');
    }
  } catch (error) {
    log.error({ err: error }, 'tombstone collection failed');
  }

  let sessions: number | null = null;
  try {
    sessions = await deleteExpiredSessions(db);
    if (sessions > 0) log.info({ sessions }, 'expired sessions deleted');
  } catch (error) {
    log.error({ err: error }, 'cleanup of expired sessions failed');
  }

  let abandoned: number | null = null;
  try {
    abandoned = await deleteAbandonedAccounts(db, options.abandonedAfterMs ?? ABANDONED_ACCOUNT_TTL_MS);
    if (abandoned > 0) log.info({ abandoned }, 'unused account stubs deleted');
  } catch (error) {
    log.error({ err: error }, 'cleanup of abandoned account stubs failed');
  }

  let viewReceipts: number | null = null;
  try {
    viewReceipts = await collectViewReceipts(db);
    if (viewReceipts > 0) log.info({ viewReceipts }, 'Collected expired publication view receipts');
  } catch (error) {
    log.error({ err: error }, 'Publication view receipt collection failed');
  }

  let visitors: number | null = null;
  try {
    visitors = await deleteExpiredVisitors(db);
    if (visitors > 0) log.info({ visitors }, 'Collected expired visitor hashes');
  } catch (error) {
    log.error({ err: error }, 'Visitor hash collection failed');
  }

  return { tombstones, sessions, abandoned, viewReceipts, visitors };
}

export interface MaintenanceSchedule {
  readonly db: Database;
  readonly log: MaintenanceLogger;
  readonly intervalMs?: number;
  readonly startDelayMs?: number;
}

export interface MaintenanceHandle {
  /** Stops the schedule. Idempotent; a run already in progress is allowed to finish. */
  stop(): void;
}

/**
 * Starts the schedule. The next run is scheduled **after** the previous one finishes, not on a
 * fixed grid: a long cleanup would otherwise overlap itself and double the load exactly when
 * the database is already struggling.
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
      // `runMaintenance` does not throw, so `void` here does not hide a failure.
      void runMaintenance({ db, log }).then(() => arm(intervalMs));
    }, delayMs);
    // The timer does not hold the process: stopping the server must not wait for the next run.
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
