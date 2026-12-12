import type { FastifyInstance, FastifyPluginAsync, FastifyRequest } from 'fastify';

import { findById } from './auth/accounts';
import { requireSession } from './auth/session';
import { notFound, ApiError } from './errors';
import { ownerRateKey } from './rateLimit';
import { ANALYTICS_PERIODS, type AnalyticsDays } from '../src/analytics/contract';
import { readAnalyticsReport, readLegacyReport } from './telemetryReport';

function reportDays(query: unknown): AnalyticsDays {
  const raw = (query as { days?: unknown } | null)?.days;
  if (raw === undefined) return 30;
  const days = ANALYTICS_PERIODS.find((period) => String(period) === raw);
  if (days === undefined) {
    throw new ApiError(400, 'invalid-telemetry', 'Выберите период в 1, 7, 30 или 90 дней.');
  }
  return days;
}

async function requireAnalyticsAdministrator(app: FastifyInstance, request: FastifyRequest): Promise<void> {
  const configuredEmail = app.config.adminEmail;
  if (configuredEmail === null) throw notFound();
  const account = await findById(app.db, await requireSession(app.db, request));
  if (!account || account.email !== configuredEmail) throw notFound();
}

/** Private aggregate report. It intentionally has no user, session, or IP dimension. */
export const adminRoutes: FastifyPluginAsync = async (app) => {
  for (const [path, read] of [
    ['/telemetry', readLegacyReport],
    ['/telemetry/projects', readAnalyticsReport],
  ] as const) {
    app.get(
      path,
      { config: { rateLimit: { max: 60, timeWindow: '1 minute', keyGenerator: ownerRateKey(app) } } },
      async (request, reply) => {
        await requireAnalyticsAdministrator(app, request);
        reply.header('cache-control', 'private, no-store');
        const { date } = request.query as { date?: unknown };
        return read(app.db, reportDays(request.query), date);
      },
    );
  }
};
