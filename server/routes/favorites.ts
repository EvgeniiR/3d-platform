import type { FastifyPluginAsync } from 'fastify';
import { requireSession } from '../auth/session';
import { checkedTarget, invalidDiscussion } from '../catalog/discussion';
import { addFavorite, listFavorites, removeFavorite } from '../catalog/favorites';
import { ownerRateKey } from '../rateLimit';

type Params = { source: string; id: string };

/**
 * A private list, unlike the votes and comments on the same addresses. It needs a session
 * but no public name: nothing here is ever signed in front of another teacher, so the
 * profile requirement that guards public contributions would only be a toll on a shortcut.
 */
export const favoriteRoutes: FastifyPluginAsync = async (app) => {
  const byOwner = ownerRateKey(app);
  const limit = { config: { rateLimit: { max: 120, timeWindow: '1 minute', keyGenerator: byOwner } } };
  app.get('/', limit, async (request, reply) => {
    const ownerId = await requireSession(app.db, request);
    reply.header('cache-control', 'private, no-store');
    return { favorites: await listFavorites(app.db, ownerId) };
  });
  app.put<{ Params: Params }>('/:source/:id', limit, async (request, reply) => {
    const ownerId = await requireSession(app.db, request);
    const target = await checkedTarget(app.db, request.params.source, request.params.id);
    reply.header('cache-control', 'private, no-store');
    return addFavorite(app.db, target, ownerId);
  });
  app.delete<{ Params: Params }>('/:source/:id', limit, async (request, reply) => {
    const ownerId = await requireSession(app.db, request);
    // Only the shape is checked: a mark left by an exercise a later release renamed must
    // still be removable, and refusing it would strand a row the interface cannot reach.
    const { source, id } = request.params;
    if ((source !== 'builtin' && source !== 'publication') || !id || id.length > 128) throw invalidDiscussion();
    await removeFavorite(app.db, { source, id }, ownerId);
    reply.header('cache-control', 'private, no-store');
    return { deleted: true };
  });
};
