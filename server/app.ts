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

declare module 'fastify' {
  interface FastifyInstance {
    db: Database;
    config: ServerConfig;
    mailer: Mailer;
    locate: Locator;
  }
}

export interface AppOptions {
  readonly db: Database;
  readonly config: ServerConfig;
  /** Подменяется в тестах: письма собираются в память, а не уходят наружу. */
  readonly mailer?: Mailer;
  /** Country and region of a telemetry request; without it visitors are counted with no location. */
  readonly locate?: Locator;
  /** Переопределение журнала; тесты передают `false` либо собственный поток. */
  readonly logger?: FastifyServerOptions['logger'];
}

/**
 * Фабрика приложения. Ничего не слушает и ничего не создаёт сама: и база, и конфигурация
 * приходят снаружи. Благодаря этому интеграционный тест поднимает то же самое приложение
 * поверх PGlite и обращается к нему через `app.inject()`, без свободного порта и без
 * ожидания сокета.
 *
 * Маршруты разложены по четырём файлам-плагинам и зарегистрированы здесь с префиксами:
 * реализация любой из четырёх областей не требует правок в этом файле.
 *
 * Здесь же живёт всё сквозное, что не принадлежит ни одной области: единая форма ошибки,
 * проверка происхождения изменяющих запросов и регистрация ограничителя частоты. Правило,
 * размноженное по обработчикам, рано или поздно оказывается забытым в одном из них, поэтому
 * его место — хук приложения.
 */
export async function createApp(options: AppOptions): Promise<FastifyInstance> {
  const app = Fastify({
    logger: options.logger ?? { level: options.config.logLevel },
    // Перед сервером стоит Caddy на том же хосте, поэтому адрес клиента приходит
    // заголовком; без этого rate limit по IP считал бы весь мир одним посетителем.
    trustProxy: true,
    bodyLimit: REQUEST_BODY_MAX_BYTES,
  });

  app.decorate('db', options.db);
  app.decorate('config', options.config);
  app.decorate('mailer', options.mailer ?? createMailer(options.config.mail, app.log));
  app.decorate('locate', options.locate ?? noLocation);

  registerErrorHandling(app);

  // Проверка происхождения — раньше всего остального: запрос со стороннего сайта не должен
  // ни попасть в счётчик пределов, ни дойти до разбора собственных двух мегабайт тела.
  registerOriginCheck(app);

  await app.register(cookie);

  // Скользящий срок сессии должен доезжать и до браузера, иначе cookie истечёт у учителя,
  // который работает каждый день (`server/auth/session.ts`).
  registerSessionRefresh(app, new URL(options.config.publicOrigin).protocol === 'https:');
  // `global: false`: пределы в контракте заданы по группам маршрутов, а не одним числом
  // на весь сервер. Маршрут включает свой предел через `config.rateLimit`.
  await app.register(rateLimit, { global: false });

  // Проверка живости для внешнего пингера. Обращение к базе здесь обязательно: сервер,
  // потерявший базу, отвечает на запросы, но пользы от него нет, и пинг обязан это видеть.
  app.get('/api/health', async () => {
    await app.db.query('select 1');
    return { status: 'ok' };
  });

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
