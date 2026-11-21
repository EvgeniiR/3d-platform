import { tr } from '../i18n/messages';
/**
 * The cloud layer as session state — next to `useAuth` and for the same reasons: it is
 * orthogonal to the document history and has no business in the reducer.
 *
 * A sync starts where there is a reason for it: signing in, the network coming back, saving or
 * deleting a scene. There is no timer polling — it would spend battery and quota on an event
 * the browser already reports by itself.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { cloudConfigured } from '../cloud/config';
import type { DocumentEnvelope } from './document';
import { HttpBackend } from '../cloud/httpBackend';
import type { AuthState } from '../auth/useAuth';
import { CloudSync, OFFLINE_STATUS, type CloudStatus } from './cloud';
import type { SceneRepository } from './repository';
import type { PublishedShare, ShareFetchOutcome, ShareRecord } from './share';
import { cloudE2eEnabled, createCloudE2eBackend, fetchCloudE2eShare } from '../testing/cloudE2e';

export interface CloudSession {
  /** Whether the cloud is enabled in this build: an offline build has nothing to say about it. */
  available: boolean;
  auth: AuthState;
  status: CloudStatus;
  online: boolean;
  sync: CloudSync | null;
  /** Start a sync manually — after a save, a deletion or from a button. */
  refresh: () => void;
  /** Publish a snapshot for a link. Requires sign-in: the snapshot goes into the author's account. */
  publishShare: ((record: ShareRecord) => Promise<void>) | null;
  /** Read a snapshot by link. No sign-in needed — the recipient of a link can be anyone. */
  fetchShare: (shareId: string) => Promise<ShareFetchOutcome>;
  /**
   * What the owner has published. Read-only: a publication cannot be revoked and a snapshot lives
   * forever (D-026), so the list has no row actions other than copying the address.
   */
  listPublishedShares: (() => Promise<PublishedShare[]>) | null;
}

function isOnline(): boolean {
  return typeof navigator === 'undefined' || navigator.onLine !== false;
}

export function useCloud(
  repository: SceneRepository,
  auth: AuthState,
  onExchanged: () => void,
  /** Another device's draft that an exchange put into recovery instead of replacing the open work. */
  onRemoteDraftSetAside: (envelope: DocumentEnvelope) => void = () => {},
): CloudSession {
  const [status, setStatus] = useState<CloudStatus>(OFFLINE_STATUS);
  const [online, setOnline] = useState(isOnline);
  const exchanged = useRef(onExchanged);
  exchanged.current = onExchanged;
  const setAside = useRef(onRemoteDraftSetAside);
  setAside.current = onRemoteDraftSetAside;

  const userId = auth.status === 'signed-in' ? auth.user?.uid : undefined;
  const sync = useMemo(() => {
    if (!userId) return null;
    if (cloudE2eEnabled) {
      return new CloudSync(repository, createCloudE2eBackend(userId), setStatus, (envelope) => setAside.current(envelope));
    }
    if (!cloudConfigured) return null;
    return new CloudSync(repository, new HttpBackend(userId), setStatus, (envelope) => setAside.current(envelope));
  }, [repository, userId]);

  const reportedRun = useRef<Promise<CloudStatus> | null>(null);
  const refresh = useCallback(() => {
    if (!sync) {
      setStatus(OFFLINE_STATUS);
      return;
    }
    // SceneRepository/outbox is the only offline queue. When the network is known to be absent
    // the sync is not started at all: showing «sync failed» where there is no network would
    // present normal offline work as a malfunction.
    if (!isOnline()) {
      void repository
        .pendingOperations(Number.MAX_SAFE_INTEGER)
        .then((pending) => {
          if (!isOnline()) {
            setStatus({ ...sync.current(), state: 'pending', pending: pending.length, error: null });
          }
        })
        .catch(() => {});
      return;
    }
    const run = sync.run();
    if (reportedRun.current === run) return;
    reportedRun.current = run;
    void run.then(() => {
      if (reportedRun.current === run) exchanged.current();
    });
  }, [repository, sync]);

  useEffect(() => {
    if (!sync) {
      setStatus(OFFLINE_STATUS);
    }
    return undefined;
  }, [sync]);

  useEffect(() => {
    const up = () => {
      setOnline(true);
      refresh();
    };
    const down = () => setOnline(false);
    window.addEventListener('online', up);
    window.addEventListener('offline', down);
    return () => {
      window.removeEventListener('online', up);
      window.removeEventListener('offline', down);
    };
  }, [refresh]);

  const fetchShare = useCallback(
    async (shareId: string): Promise<ShareFetchOutcome> => {
      if (sync) return sync.fetchShare(shareId);
      if (cloudE2eEnabled) return fetchCloudE2eShare(shareId);
      // Reading a snapshot is public: it needs no sign-in, so the branch «no session — read anyway»
      // stays. The UI cuts off an unavailable client before the call; this value keeps the contract
      // typed and does not pass off a missing client as a missing snapshot.
      if (!cloudConfigured) return { kind: 'invalid' };
      return new HttpBackend('anonymous').fetchShare(shareId);
    },
    [sync],
  );

  const publishShare = useCallback(
    async (record: ShareRecord): Promise<void> => {
      if (!sync) throw new Error(tr('Онлайн-публикация недоступна'));
      await sync.publishShare(record);
    },
    [sync],
  );

  const listPublishedShares = useCallback(async (): Promise<PublishedShare[]> => {
    if (!sync) throw new Error(tr('Список публикаций недоступен'));
    return sync.listPublishedShares();
  }, [sync]);

  return {
    available: cloudConfigured || cloudE2eEnabled,
    auth,
    status,
    online,
    sync,
    refresh,
    publishShare: sync ? publishShare : null,
    fetchShare,
    listPublishedShares: sync ? listPublishedShares : null,
  };
}
