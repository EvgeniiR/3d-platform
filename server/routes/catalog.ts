import type { FastifyPluginAsync } from 'fastify';
import { isPublicationId, normalizePublicName } from '../../src/app/catalog';
import { readSession, requireSession } from '../auth/session';
import { checkedPublicationId, invalidPublication, parseCatalogQuery, parseCatalogSubmission } from '../catalog/record';
import {
  listFavoritePublications,
  listPublications,
  publishCatalog,
  readProfile,
  readPublication,
  recordPublicationView,
  setPublicationListed,
} from '../catalog/store';
import { ApiError } from '../errors';
import { ownerRateKey } from '../rateLimit';

export const profileRoutes: FastifyPluginAsync = async (app) => {
  const limit = { config: { rateLimit: { max: 60, timeWindow: '1 minute', keyGenerator: ownerRateKey(app) } } };
  app.get('/', limit, async (request, reply) => {
    reply.header('cache-control', 'private, no-store');
    return readProfile(app.db, await requireSession(app.db, request));
  });
  app.put('/', limit, async (request, reply) => {
    const ownerId = await requireSession(app.db, request);
    const publicName = normalizePublicName((request.body as { publicName?: unknown } | null)?.publicName);
    if (!publicName)
      throw new ApiError(400, 'invalid-public-name', 'Введите имя или псевдоним: от 2 до 80 символов без управляющих знаков.');
    await app.db.query('update users set public_name = $2 where id = $1', [ownerId, publicName]);
    reply.header('cache-control', 'private, no-store');
    return { publicName };
  });
};

export const catalogRoutes: FastifyPluginAsync = async (app) => {
  const byOwner = ownerRateKey(app);
  const publicRead = { config: { rateLimit: { max: 300, timeWindow: '5 minutes' } } };
  app.get('/', publicRead, async (request, reply) => {
    reply.header('cache-control', 'no-store');
    return listPublications(app.db, parseCatalogQuery(request.query, null), null);
  });
  app.get('/mine', { config: { rateLimit: { max: 120, timeWindow: '1 minute', keyGenerator: byOwner } } }, async (request, reply) => {
    const ownerId = await requireSession(app.db, request);
    reply.header('cache-control', 'private, no-store');
    return listPublications(app.db, parseCatalogQuery(request.query, ownerId), ownerId);
  });
  // A static segment outranks `/:id`, so a publication can never be addressed as this list.
  app.get('/favorites', { config: { rateLimit: { max: 120, timeWindow: '1 minute', keyGenerator: byOwner } } }, async (request, reply) => {
    const ownerId = await requireSession(app.db, request);
    reply.header('cache-control', 'private, no-store');
    return listFavoritePublications(app.db, parseCatalogQuery(request.query, ownerId, 'favorites'), ownerId);
  });
  app.post(
    '/',
    {
      config: { rateLimit: { max: 10, timeWindow: '1 hour', keyGenerator: byOwner } },
      preHandler: app.rateLimit({ max: 20, timeWindow: '1 day', keyGenerator: byOwner }),
    },
    async (request, reply) => {
      const ownerId = await requireSession(app.db, request);
      const result = await publishCatalog(app.db, ownerId, parseCatalogSubmission(request.body));
      reply.status(201);
      return result;
    },
  );
  app.get<{ Params: { id: string } }>('/:id', publicRead, async (request, reply) => {
    reply.header('cache-control', 'no-store');
    return readPublication(app.db, checkedPublicationId(request.params.id));
  });
  app.put<{ Params: { id: string } }>(
    '/:id/listing',
    {
      config: { rateLimit: { max: 60, timeWindow: '1 minute', keyGenerator: byOwner } },
    },
    async (request) => {
      const ownerId = await requireSession(app.db, request);
      const listed = (request.body as { listed?: unknown } | null)?.listed;
      if (typeof listed !== 'boolean') throw invalidPublication();
      return setPublicationListed(app.db, ownerId, checkedPublicationId(request.params.id), listed);
    },
  );
  app.post<{ Params: { id: string } }>(
    '/:id/views',
    {
      config: { rateLimit: { max: 300, timeWindow: '5 minutes' } },
    },
    async (request) => {
      const id = checkedPublicationId(request.params.id);
      const token = (request.body as { token?: unknown } | null)?.token;
      if (!isPublicationId(token)) throw new ApiError(400, 'invalid-publication', 'Не удалось подтвердить просмотр задачи.');
      return recordPublicationView(app.db, id, await readSession(app.db, request), token);
    },
  );
};
