/**
 * Облачный слой как сессионное состояние — рядом с `useAuth` и по тем же причинам:
 * он ортогонален истории документа и в reducer'е ему делать нечего.
 *
 * Обмен запускается там, где для него появился повод: вошли в аккаунт, вернулась сеть,
 * сохранили или удалили сцену. Опроса по таймеру нет — он тратил бы батарею и квоту
 * ради события, о котором браузер и так сообщает.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { cloudConfigured } from '../cloud/config';
import { HttpBackend } from '../cloud/httpBackend';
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
  /** Включено ли облако в этой сборке: в офлайн-варианте о нём говорить нечего. */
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
  /**
   * Что владелец опубликовал. Только чтение: публикация неотзываема, снимок живёт вечно
   * (D-026), поэтому действий над строкой, кроме копирования адреса, у списка нет.
   */
  listPublishedShares: (() => Promise<PublishedShare[]>) | null;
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
    if (auth.status !== 'signed-in' || !auth.user) return null;
    if (cloudE2eEnabled) {
      return new CloudSync(repository, createCloudE2eBackend(auth.user.uid), setStatus);
    }
    if (!cloudConfigured) return null;
    return new CloudSync(repository, new HttpBackend(auth.user.uid), setStatus);
  }, [auth.status, auth.user, repository]);

  const refresh = useCallback(() => {
    if (!sync) {
      setStatus(OFFLINE_STATUS);
      return;
    }
    // SceneRepository/outbox — единственная офлайн-очередь. При заведомо отсутствующей
    // сети обмен не запускается вовсе: показывать «обмен не удался» там, где сети нет,
    // значит выдавать нормальную офлайн-работу за неисправность.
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
    // Чтение снимка публично: входа оно не требует, поэтому ветка «нет сессии — всё
    // равно читаем» остаётся. UI отсечёт unavailable-client до вызова; это значение
    // оставляет контракт типизированным и не выдаёт отсутствие клиента за отсутствие снимка.
    if (!cloudConfigured) return { kind: 'invalid' };
    return new HttpBackend('anonymous').fetchShare(shareId);
  }, [sync]);

  const publishShare = useCallback(async (record: ShareRecord): Promise<void> => {
    if (!sync) throw new Error('Онлайн-публикация недоступна');
    await sync.publishShare(record);
  }, [sync]);

  const listPublishedShares = useCallback(async (): Promise<PublishedShare[]> => {
    if (!sync) throw new Error('Список публикаций недоступен');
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
