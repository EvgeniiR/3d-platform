/**
 * Хук текущего пользователя. Композируется в App.tsx рядом с repository — это
 * сессионное состояние, ортогональное undo/redo истории документа, поэтому оно
 * намеренно НЕ часть reducer'а store.ts.
 *
 * status:
 *   'unavailable' — облака нет в этой сборке (офлайн-вариант); UI входа скрыт;
 *   'loading'     — ждём стартовый ответ `GET /api/auth/me`;
 *   'signed-in'   — user заполнен;
 *   'signed-out'  — облако есть, но сессии нет.
 *
 * Подписки на провайдера здесь нет и быть не может: вход происходит редиректом, поэтому
 * его результат приезжает вместе со свежей загрузкой страницы. Слушать остаётся только
 * то, что происходит без перезагрузки: выход и потерянную сессию.
 */
import { useEffect, useState } from 'react';
import { authAvailable, fetchAuthUser, subscribeAuthUser, type AuthUser } from './authService';
import { cloudE2eEnabled, subscribeCloudE2eAuth } from '../testing/cloudE2e';

export type AuthStatus = 'unavailable' | 'loading' | 'signed-in' | 'signed-out';

export interface AuthState {
  user: AuthUser | null;
  status: AuthStatus;
}

function stateOf(user: AuthUser | null): AuthState {
  return user ? { user, status: 'signed-in' } : { user: null, status: 'signed-out' };
}

export function useAuth(): AuthState {
  const [state, setState] = useState<AuthState>(() => ({
    user: null,
    status: authAvailable ? 'loading' : 'unavailable',
  }));

  useEffect(() => {
    if (cloudE2eEnabled) {
      return subscribeCloudE2eAuth((user) => setState(stateOf(user)));
    }
    if (!authAvailable) return; // офлайн-режим: спрашивать некого
    let active = true;
    const unsubscribe = subscribeAuthUser((user) => {
      if (active) setState(stateOf(user));
    });
    void fetchAuthUser()
      .then((user) => {
        if (active) setState(stateOf(user));
      })
      // Отсутствие ответа и отсутствие сессии для интерфейса одно и то же: работать с
      // облаком сейчас нельзя, а работа продолжается локально. Вход остаётся доступным.
      .catch(() => {
        if (active) setState({ user: null, status: 'signed-out' });
      });
    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  return state;
}
