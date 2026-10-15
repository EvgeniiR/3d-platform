import type { FastifyPluginAsync } from 'fastify';
import { isPublicationId } from '../../src/app/catalog';
import { readSession, requireSession } from '../auth/session';
import { addComment, checkedTarget, deleteComment, invalidDiscussion, parseComment, readDiscussion, setVote } from '../catalog/discussion';
import { ownerRateKey } from '../rateLimit';

type Params = { source: string; id: string };
export const discussionRoutes: FastifyPluginAsync = async (app) => {
  const byOwner = ownerRateKey(app);
  app.get<{ Params: Params; Querystring: { cursor?: string } }>(
    '/:source/:id',
    {
      config: { rateLimit: { max: 300, timeWindow: '5 minutes' } },
    },
    async (request, reply) => {
      const target = await checkedTarget(app.db, request.params.source, request.params.id);
      reply.header('cache-control', 'private, no-store');
      return readDiscussion(app.db, target, await readSession(app.db, request), request.query.cursor);
    },
  );
  app.put<{ Params: Params }>(
    '/:source/:id/vote',
    {
      config: { rateLimit: { max: 60, timeWindow: '1 minute', keyGenerator: byOwner } },
    },
    async (request) => {
      const ownerId = await requireSession(app.db, request);
      const target = await checkedTarget(app.db, request.params.source, request.params.id);
      const value = (request.body as { value?: unknown } | null)?.value;
      if (value !== -1 && value !== 0 && value !== 1) throw invalidDiscussion();
      return setVote(app.db, target, ownerId, value);
    },
  );
  app.post<{ Params: Params }>(
    '/:source/:id/comments',
    {
      config: { rateLimit: { max: 10, timeWindow: '1 minute', keyGenerator: byOwner } },
      preHandler: app.rateLimit({ max: 100, timeWindow: '1 day', keyGenerator: byOwner }),
    },
    async (request, reply) => {
      const ownerId = await requireSession(app.db, request);
      const target = await checkedTarget(app.db, request.params.source, request.params.id);
      const result = await addComment(app.db, target, ownerId, parseComment(request.body));
      reply.status(201);
      return result;
    },
  );
  app.delete<{ Params: Params & { commentId: string } }>(
    '/:source/:id/comments/:commentId',
    {
      config: { rateLimit: { max: 60, timeWindow: '1 minute', keyGenerator: byOwner } },
    },
    async (request) => {
      const ownerId = await requireSession(app.db, request);
      const target = await checkedTarget(app.db, request.params.source, request.params.id);
      if (!isPublicationId(request.params.commentId)) throw invalidDiscussion();
      await deleteComment(app.db, target, ownerId, request.params.commentId);
      return { deleted: true };
    },
  );
};
