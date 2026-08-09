/**
 * Облачный слой как сессионное состояние — рядом с `useAuth` и по тем же причинам:
 * он ортогонален истории документа и в reducer'е ему делать нечего.
 *
 * Обмен запускается там, где для него появился повод: вошли в аккаунт, вернулась сеть,
 * сохранили или удалили сцену. Опроса по таймеру нет — он тратил бы батарею и квоту
 * ради события, о котором браузер и так сообщает.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { db, firebaseReady } from '../firebase/config';
import { FirestoreBackend, FirestoreShareReader } from '../firebase/firestoreBackend';
import type { AuthState } from '../auth/useAuth';
import { CloudSync, OFFLINE_STATUS, type CloudStatus } from './cloud';
import type { SceneRepository } from './repository';
import type { PublishedShare, ShareFetchOutcome, ShareRecord } from './share';
import {
  cloudE2eEnabled,
  createCloudE2eBackend,
  fetchCloudE2eShare,
} from '../testing/cloudE2e';

export interface CloudSession {
  /** Настроен ли Firebase вообще: в офлайн-сборке облака нет и говорить о нём нечего. */
  available: boolean;
  auth: AuthState;
  status: CloudStatus;
  online: boolean;
  sync: CloudSync | null;
  /** Запустить обмен вручную — после сохранения, удаления или по кнопке. */
  refresh: () => void;
  /** Опубликовать снимок для ссылки. Требует входа: снимок ложится в аккаунт автора. */
  publishShare: ((record: ShareRecord) => Promise<void>) | null;
  /** Прочитать снимок по ссылке. Входа не требует — получатель ссылки может быть кем угодно. */
  fetchShare: (shareId: string) => Promise<ShareFetchOutcome>;
  /** Управление неизменяемыми публикациями текущего владельца. */
  listPublishedShares: (() => Promise<PublishedShare[]>) | null;
  deletePublishedShare: ((shareId: string) => Promise<void>) | null;
}

function isOnline(): boolean {
  return typeof navigator === 'undefined' || navigator.onLine !== false;
}

export function useCloud(repository: SceneRepository, auth: AuthState, onExchanged: () => void): CloudSession {
  const [status, setStatus] = useState<CloudStatus>(OFFLINE_STATUS);
  const [online, setOnline] = useState(isOnline);
  const exchanged = useRef(onExchanged);
  exchanged.current = onExchanged;

  const sync = useMemo(() => {
    if (auth.status !== 'signed-in' || !auth.user?.emailVerified) return null;
    if (cloudE2eEnabled) {
      return new CloudSync(repository, createCloudE2eBackend(auth.user.uid), setStatus);
    }
    if (!firebaseReady || !db) return null;
    return new CloudSync(repository, new FirestoreBackend(db, auth.user.uid), setStatus);
  }, [auth.status, auth.user, repository]);

  const refresh = useCallback(() => {
    if (!sync) {
      setStatus(OFFLINE_STATUS);
      return;
    }
    // SceneRepository/outbox — единственная офлайн-очередь. Не запускаем обмен при
    // заведомо отсутствующей сети, чтобы Firebase SDK не завёл параллельную скрытую
    // очередь writes до авторитетного server pull.
    if (!isOnline()) {
      void repository.pendingOperations(Number.MAX_SAFE_INTEGER).then((pending) => {
        if (!isOnline()) {
          setStatus({ ...sync.current(), state: 'pending', pending: pending.length, error: null });
        }
      });
      return;
    }
    void sync.run().then((result) => {
      // Список сцен мог измениться и без нашего участия — обновляем его после обмена.
      if (result.state !== 'error') exchanged.current();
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

  const fetchShare = useCallback(async (shareId: string): Promise<ShareFetchOutcome> => {
    if (sync) return sync.fetchShare(shareId);
    if (cloudE2eEnabled) return fetchCloudE2eShare(shareId);
    // UI отсечёт unavailable-client до вызова. Это значение оставляет контракт
    // типизированным и не выдаёт отсутствие клиента за отсутствие снимка.
    if (!db) return { kind: 'invalid' };
    return new FirestoreShareReader(db).fetchShare(shareId);
  }, [sync]);

  const publishShare = useCallback(async (record: ShareRecord): Promise<void> => {
    if (!sync) throw new Error('Онлайн-публикация недоступна');
    await sync.publishShare(record);
  }, [sync]);

  const listPublishedShares = useCallback(async (): Promise<PublishedShare[]> => {
    if (!sync) throw new Error('Список публикаций недоступен');
    return sync.listPublishedShares();
  }, [sync]);

  const deletePublishedShare = useCallback(async (shareId: string): Promise<void> => {
    if (!sync) throw new Error('Отключение ссылки недоступно');
    await sync.deletePublishedShare(shareId);
  }, [sync]);

  return {
    available: firebaseReady || cloudE2eEnabled,
    auth,
    status,
    online,
    sync,
    refresh,
    publishShare: sync ? publishShare : null,
    fetchShare,
    listPublishedShares: sync ? listPublishedShares : null,
    deletePublishedShare: sync ? deletePublishedShare : null,
  };
}
