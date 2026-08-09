/**
 * Хук текущего пользователя. Композируется в App.tsx рядом с repository — это
 * сессионное состояние, ортогональное undo/redo истории документа, поэтому оно
 * намеренно НЕ часть reducer'а store.ts.
 *
 * status:
 *   'unavailable' — Firebase не сконфигурирован (офлайн-сборка); UI входа скрыт;
 *   'loading'     — ждём первый ответ onAuthStateChanged;
 *   'signed-in'   — user заполнен;
 *   'signed-out'  — Firebase есть, но пользователь не вошёл.
 */
import { useEffect, useState } from 'react';
import { auth } from '../firebase/config';
import { onIdTokenChanged, toAuthUser, type AuthUser } from './authService';
import { cloudE2eEnabled, subscribeCloudE2eAuth } from '../testing/cloudE2e';

export type AuthStatus = 'unavailable' | 'loading' | 'signed-in' | 'signed-out';

export interface AuthState {
  user: AuthUser | null;
  status: AuthStatus;
}

export function useAuth(): AuthState {
  const [state, setState] = useState<AuthState>(() => ({
    user: null,
    status: auth || cloudE2eEnabled ? 'loading' : 'unavailable',
  }));

  useEffect(() => {
    if (cloudE2eEnabled) {
      return subscribeCloudE2eAuth((user) => {
        setState(user ? { user, status: 'signed-in' } : { user: null, status: 'signed-out' });
      });
    }
    if (!auth) return; // офлайн-режим: подписываться не на что
    const unsubscribe = onIdTokenChanged(auth, (user) => {
      setState(
        user
          ? { user: toAuthUser(user), status: 'signed-in' }
          : { user: null, status: 'signed-out' },
      );
    });
    return unsubscribe;
  }, []);

  return state;
}
