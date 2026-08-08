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
import { useAuth, type AuthState } from '../auth/useAuth';
import { CloudSync, OFFLINE_STATUS, type CloudStatus } from './cloud';
import type { SceneRepository } from './repository';
import type { ShareRecord } from './share';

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
  fetchShare: (shareId: string) => Promise<ShareRecord | null>;
}

function isOnline(): boolean {
  return typeof navigator === 'undefined' || navigator.onLine !== false;
}

/**
 * Чей аккаунт последним связывался с этим браузером.
 *
 * За одним компьютером в школе работают по очереди. Если войти другим аккаунтом,
 * очередь и отметки об отправке относятся к чужим сценам: отправлять их в новый
 * аккаунт нельзя, удалять оттуда — тоже. Поэтому при смене пользователя связь с
 * облаком просто забывается, а сами сцены остаются лежать здесь.
 */
const ACCOUNT_KEY = 'stereometry:account';

async function keepAccountConsistent(repository: SceneRepository, accountId: string): Promise<void> {
  let previous: string | null = null;
  try {
    previous = localStorage.getItem(ACCOUNT_KEY);
  } catch {
    return; // приватный режим без localStorage — обмена всё равно не будет
  }
  if (previous !== accountId) {
    if (previous !== null) await repository.forgetSyncState();
    try {
      localStorage.setItem(ACCOUNT_KEY, accountId);
    } catch {
      // Не записалось — в следующий раз просто повторим проверку.
    }
  }
}

export function useCloud(repository: SceneRepository, onExchanged: () => void): CloudSession {
  const auth = useAuth();
  const [status, setStatus] = useState<CloudStatus>(OFFLINE_STATUS);
  const [online, setOnline] = useState(isOnline);
  const exchanged = useRef(onExchanged);
  exchanged.current = onExchanged;

  const sync = useMemo(() => {
    if (!firebaseReady || !db || auth.status !== 'signed-in' || !auth.user) return null;
    return new CloudSync(repository, new FirestoreBackend(db, auth.user.uid), setStatus);
  }, [auth.status, auth.user, repository]);

  const refresh = useCallback(() => {
    if (!sync) {
      setStatus(OFFLINE_STATUS);
      return;
    }
    void keepAccountConsistent(repository, sync.accountId).then(() => sync.run()).then((result) => {
      // Список сцен мог измениться и без нашего участия — обновляем его после обмена.
      if (result.state !== 'error') exchanged.current();
    });
  }, [repository, sync]);

  useEffect(() => {
    if (!sync) {
      setStatus(OFFLINE_STATUS);
      return undefined;
    }
    refresh();
    return undefined;
  }, [refresh, sync]);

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

  const fetchShare = useCallback(async (shareId: string): Promise<ShareRecord | null> => {
    if (sync) return sync.fetchShare(shareId);
    if (!db) return null;
    return new FirestoreShareReader(db).fetchShare(shareId);
  }, [sync]);

  return {
    available: firebaseReady,
    auth,
    status,
    online,
    sync,
    refresh,
    publishShare: sync ? (record: ShareRecord) => sync.publishShare(record) : null,
    fetchShare,
  };
}
