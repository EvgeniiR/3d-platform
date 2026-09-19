import type { FastifyPluginAsync } from 'fastify';

import type { Database } from './db/database';
import { ApiError } from './errors';

/** This fixed set deliberately cannot encode a person, task, scene, or free-form value. */
export const TELEMETRY_EVENTS = [
  'application-opened',
  'scene-edited',
  'solution-prepared',
  'share-created',
] as const;

export type TelemetryEvent = (typeof TELEMETRY_EVENTS)[number];

export interface TelemetryReportRow {
  readonly day: string;
  readonly event: TelemetryEvent;
  readonly count: string;
}

export interface TelemetryReport {
  readonly days: number;
  readonly rows: readonly TelemetryReportRow[];
}

function isTelemetryEvent(value: unknown): value is TelemetryEvent {
  return typeof value === 'string' && (TELEMETRY_EVENTS as readonly string[]).includes(value);
}

function parseTelemetryEvent(body: unknown): TelemetryEvent {
  if (body === null || typeof body !== 'object' || Array.isArray(body)) throw invalidTelemetry();
  const record = body as Record<string, unknown>;
  if (Object.keys(record).length !== 1 || !isTelemetryEvent(record.event)) throw invalidTelemetry();
  return record.event;
}

function invalidTelemetry(): ApiError {
  return new ApiError(400, 'invalid-telemetry', 'Событие телеметрии не распознано.');
}

export async function recordTelemetry(db: Database, event: TelemetryEvent): Promise<void> {
  await db.query(
    `insert into telemetry_daily (day, event, count)
     values (current_date, $1, 1)
     on conflict (day, event) do update set count = telemetry_daily.count + 1`,
    [event],
  );
}

export async function readTelemetryReport(db: Database, days: number): Promise<TelemetryReport> {
  const result = await db.query<TelemetryReportRow>(
    `select day::text as day, event, count::text as count
       from telemetry_daily
      where day >= current_date - ($1::integer - 1)
      order by day, event`,
    [days],
  );
  return { days, rows: result.rows };
}

/** Public, origin-checked, credential-free endpoint for one daily aggregate increment. */
export const telemetryRoutes: FastifyPluginAsync = async (app) => {
  app.post<{ Body: unknown }>('/', {
    config: { rateLimit: { max: 60, timeWindow: '1 minute' } },
  }, async (request, reply) => {
    await recordTelemetry(app.db, parseTelemetryEvent(request.body));
    reply.header('cache-control', 'no-store');
    return reply.code(204).send();
  });
};
