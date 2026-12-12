import cookie from '@fastify/cookie';
import rateLimit from '@fastify/rate-limit';
import Fastify, { type FastifyInstance, type FastifyServerOptions } from 'fastify';

import { REQUEST_BODY_MAX_BYTES, type ServerConfig } from './config';
import type { Database } from './db/database';
import { registerSessionRefresh } from './auth/session';
import { registerErrorHandling } from './errors';
import { createMailer, type Mailer } from './mail/mailer';
import { noLocation, type Locator } from './geo';
import { registerOriginCheck } from './requestOrigin';
import { authRoutes } from './routes/auth';
import { draftRoutes } from './routes/draft';
import { sceneRoutes } from './routes/scenes';
import { shareRoutes } from './routes/shares';
import { catalogRoutes, profileRoutes } from './routes/catalog';
import { discussionRoutes } from './routes/discussion';
import { favoriteRoutes } from './routes/favorites';
import { telemetryRoutes } from './telemetry';
import { adminRoutes } from './admin';
import { communityPages } from './community';

declare module 'fastify' {
  interface FastifyInstance {
    db: Database;
    config: ServerConfig;
    mailer: Mailer | null;
    locate: Locator;
  }
}

export interface AppOptions {
  readonly db: Database;
  readonly config: ServerConfig;
  /** Replaced in tests: letters are collected in memory instead of going out. */
  readonly mailer?: Mailer;
  /** Country and region of a telemetry request; without it visitors are counted with no location. */
  readonly locate?: Locator;
  /** Logger override; tests pass `false` or their own stream. */
  readonly logger?: FastifyServerOptions['logger'];
}

/**
 * Fastify's default `req` serializer writes `remoteAddress` and `remotePort` on every request
 * line. The journal is kept for weeks (`docs/backend.md`), and D-095 says the address is not
 * retained, so an ordinary request line carries only the method and the path. The rare
 * security events that need the address log it as an explicit `ip` field (`routes/auth.ts`).
 * Omitting the query also keeps OAuth codes and state out of request logs.
 * Merged into an object option so that a test's own stream or level keeps this rule; `false`
 * stays `false`, and a ready-made pino instance is the caller's own decision.
 */
function withoutClientAddress(logger: AppOptions['logger']): AppOptions['logger'] {
  if (typeof logger !== 'object' || logger === null || 'info' in logger) return logger;
  return {
    ...logger,
    serializers: {
      ...logger.serializers,
      req: (request: { method?: string; url?: string }) => ({ method: request.method, url: request.url?.split('?', 1)[0] }),
    },
  };
}

/**
 * The application factory. It listens on nothing and creates nothing itself: both the database
 * and the configuration come from outside. Thanks to this, an integration test brings up the
 * very same application on top of PGlite and talks to it through `app.inject()`, with no free
 * port and no waiting for a socket.
 *
 * The routes are split across four plugin files and registered here with prefixes:
 * implementing any of the four areas requires no edits to this file.
 *
 * Everything cross-cutting that belongs to no single area also lives here: the single error
 * shape, the origin check of mutating requests and the registration of the rate limiter. A
 * rule duplicated across handlers is sooner or later forgotten in one of them, so its place
 * is an application hook.
 */
export async function createApp(options: AppOptions): Promise<FastifyInstance> {
  const app = Fastify({
    logger: withoutClientAddress(options.logger ?? { level: options.config.logLevel }),
    // Caddy stands in front of the server on the same host, so the client address arrives in a
    // header; without this the per-IP rate limit would count the whole world as one visitor.
    trustProxy: true,
    bodyLimit: REQUEST_BODY_MAX_BYTES,
  });

  app.decorate('db', options.db);
  app.decorate('config', options.config);
  app.decorate('mailer', options.mailer ?? (options.config.mail === null ? null : createMailer(options.config.mail)));
  app.decorate('locate', options.locate ?? noLocation);

  registerErrorHandling(app);

  // The origin check comes before everything else: a request from a foreign site must neither
  // reach the limit counters nor get as far as parsing its own two megabytes of body.
  registerOriginCheck(app);

  await app.register(cookie);

  // The sliding session lifetime must reach the browser too, otherwise the cookie would expire
  // for a teacher who works every day (`server/auth/session.ts`).
  registerSessionRefresh(app, new URL(options.config.publicOrigin).protocol === 'https:');
  // `global: false`: the limits in the contract are set per group of routes, not by one number
  // for the whole server. A route enables its own limit through `config.rateLimit`.
  await app.register(rateLimit, { global: false });

  // Liveness check for an external pinger. Touching the database here is mandatory: a server
  // that has lost its database still answers requests but is of no use, and the ping must see it.
  // `logLevel: 'silent'`: the pinger and the container health check call this every few
  // seconds, which would be nearly all of a journal that is now kept for weeks.
  app.get('/api/health', { logLevel: 'silent' }, async () => {
    await app.db.query('select 1');
    return { status: 'ok' };
  });

  // The same local MMDB as telemetry, with no account, visitor token, or retained address.
  app.get('/api/locale', async (request, reply) => {
    reply.header('Cache-Control', 'private, no-store');
    return { country: app.locate(request.ip)?.country ?? null };
  });

  await app.register(communityPages, { prefix: '/stereometry/community', db: app.db });
  await app.register(authRoutes, { prefix: '/api/auth' });
  await app.register(sceneRoutes, { prefix: '/api/scenes' });
  await app.register(draftRoutes, { prefix: '/api/draft' });
  await app.register(shareRoutes, { prefix: '/api/shares' });
  await app.register(profileRoutes, { prefix: '/api/profile' });
  await app.register(catalogRoutes, { prefix: '/api/catalog' });
  await app.register(discussionRoutes, { prefix: '/api/discussion' });
  await app.register(favoriteRoutes, { prefix: '/api/favorites' });
  await app.register(telemetryRoutes, { prefix: '/api/telemetry' });
  await app.register(adminRoutes, { prefix: '/api/admin' });

  return app;
}
