import type { FastifyPluginAsync } from 'fastify';

import { isShareId } from '../../src/app/share';
import { requireSession } from '../auth/session';
import { ApiError, shareNotFound } from '../errors';
import { ownerRateKey } from '../rateLimit';
import { parseShareSubmission } from '../shares/shareRecord';
import { listOwnShares, publishShare, readShareSnapshot } from '../shares/store';

/**
 * Publications: a snapshot of a scene by link. Immutable and irrevocable — there is creation
 * and reading, no `UPDATE` and no deletion. A link handed to a class cannot stop working in
 * the middle of a lesson: there is nothing to revoke, and a link that does not exist is always a `404`.
 *
 * It also follows that there is no quota on this endpoint at all: a quota without the ability
 * to revoke would be a wall that the teacher can never take down. Growth is restrained only by
 * the rate limit — it is bounded in time and releases by itself, without going to the platform's owner.
 *
 * The contract: the "Publications" section of `docs/backend-api.md`.
 */

/**
 * The limits from the contract. The numbers there are named as a proposal and are tuned by
 * watching the load; what is fixed is the structure of the groups and that exceeding gives `429` with `Retry-After`.
 */
const PUBLISH_PER_HOUR = 10;
const PUBLISH_PER_DAY = 20;
const LIST_PER_HOUR = 60;
/** Public reading is counted by IP and must survive a whole class behind one school NAT. */
const READ_PER_5_MINUTES = 300;

export const shareRoutes: FastifyPluginAsync = async (app) => {
  // The key of the publication and list limits is the user as a whole, not a separate session
  // of theirs: the daily limit replaces the cancelled publication quota, and a second open
  // window must not double it. The shared implementation is in `server/rateLimit.ts`.
  const byOwner = ownerRateKey(app);

  // Requires a session. `INSERT … ON CONFLICT DO NOTHING`; zero rows — 409 `share-exists`,
  // except for an exact repeat by the same owner: it gives 201.
  app.post(
    '/',
    {
      config: { rateLimit: { max: PUBLISH_PER_HOUR, timeWindow: '1 hour', keyGenerator: byOwner } },
      // The daily limit is the very replacement for the cancelled publication quota: it holds
      // back disk growth but releases by morning on its own and locks nobody out for good.
      preHandler: app.rateLimit({ max: PUBLISH_PER_DAY, timeWindow: '1 day', keyGenerator: byOwner }),
    },
    async (request, reply) => {
      const ownerId = await requireSession(app.db, request);
      const share = parseShareSubmission(request.body);

      if ((await publishShare(app.db, ownerId, share)) === 'taken') {
        // This `409` has no `current` body: someone else's snapshot is not given out. A retry
        // is possible only with a new `shareId` — a collision of a 96-bit random identifier
        // means not a race but a fault of the generator.
        throw new ApiError(
          409,
          'share-exists',
          'Ссылку не удалось создать: такой адрес уже занят. Опубликуйте работу ещё раз, '
          + 'ссылка получит новый адрес.',
        );
      }

      reply.status(201);
      return { shareId: share.shareId };
    },
  );

  // Owner only: others' snapshots are never listed, an anonymous request is a 401.
  app.get(
    '/',
    { config: { rateLimit: { max: LIST_PER_HOUR, timeWindow: '1 hour', keyGenerator: byOwner } } },
    async (request) => {
      const ownerId = await requireSession(app.db, request);
      return { shares: await listOwnShares(app.db, ownerId) };
    },
  );

  // Public: the cookie is neither required nor checked — the recipient of a link may be
  // anyone. A nonexistent snapshot is a 404, and that is the only reason for its absence.
  app.get<{ Params: { shareId: string } }>(
    '/:shareId',
    { config: { rateLimit: { max: READ_PER_5_MINUTES, timeWindow: '5 minutes' } } },
    async (request) => {
      const { shareId } = request.params;
      if (!isShareId(shareId)) {
        throw new ApiError(400, 'invalid-share-id', 'Адрес ссылки повреждён: такой ссылки не бывает.');
      }

      const found = await readShareSnapshot(app.db, shareId);
      if (found === null) throw shareNotFound();

      // The body is returned exactly as it was written, without re-checking by the validator:
      // a record made before the parsing was tightened is an "unreadable record" on the client
      // side (`invalid`), not the absence of a snapshot (`not-found`).
      return {
        format: 'stereometry-share',
        version: 1,
        shareId: found.shareId,
        createdAt: found.createdAt,
        title: found.title,
        payload: JSON.parse(found.payload) as unknown,
      };
    },
  );
};
