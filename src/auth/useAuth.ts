/**
 * Hook of the current user. Composed in App.tsx next to the repository — this is session state,
 * orthogonal to the undo/redo history of the document, so it is deliberately NOT part of the
 * store.ts reducer.
 *
 * status:
 * 'unavailable' — there is no cloud in this build (offline variant); the sign-in UI is hidden;
 * 'loading'     — waiting for the initial `GET /api/auth/me` response;
 * 'signed-in'   — user is filled in;
 * 'signed-out'  — the cloud exists, but there is no session.
 *
 * There is no provider subscription here and there cannot be: sign-in happens by redirect, so
 * its result arrives with a fresh page load. Only what happens without a reload remains to be
 * listened to: sign-out and a lost session.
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
    if (!authAvailable) return; // offline mode: nobody to ask
    let active = true;
    const unsubscribe = subscribeAuthUser((user) => {
      if (active) setState(stateOf(user));
    });
    void fetchAuthUser()
      .then((user) => {
        if (active) setState(stateOf(user));
      })
      // A missing response and a missing session are the same thing for the interface: working with
      // the cloud is impossible right now, while work continues locally. Sign-in stays available.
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
