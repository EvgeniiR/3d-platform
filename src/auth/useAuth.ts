/**
 * Hook of the current user. Composed in App.tsx next to the repository — this is session state,
 * orthogonal to the undo/redo history of the document, so it is deliberately NOT part of the
 * board reducer (`app/store.ts`).
 *
 * status:
 * 'unavailable' — there is no cloud in this build (offline variant); the sign-in UI is hidden;
 * 'loading'     — nothing is remembered on this device and the first `GET /api/auth/me` answer
 *                 has not arrived yet (the very first visit, or the return from a sign-in);
 * 'signed-in'   — user is filled in;
 * 'signed-out'  — the cloud exists, but there is no session.
 *
 * Where the initial state comes from (D-098): the outcome the device remembered after the last
 * authoritative answer, so that a start with a slow or absent network opens the library the
 * teacher left (`rememberedAuth.ts`); the request itself was started at module start
 * (`authRequest.ts`) and reconciles that state when it answers.
 *
 * There is no provider subscription here and there cannot be: sign-in happens by redirect, so
 * its result arrives with a fresh page load. Only what happens without a reload remains to be
 * listened to: sign-out and a lost session.
 */
import { useEffect, useState } from 'react';
import { authAvailable, subscribeAuthUser } from './authService';
import { requestAuthUser, takeAuthCheck } from './authRequest';
import {
  answerOfUser,
  clearSignInAttempt,
  readRemembered,
  rememberedAfter,
  returningFromSignIn,
  settleAuth,
  startingAuthState,
  writeRemembered,
  type AuthAnswer,
  type AuthState,
  type RememberedAuth,
} from './rememberedAuth';
import { cloudE2eEnabled, subscribeCloudE2eAuth } from '../testing/cloudE2e';

export type { AuthState } from './rememberedAuth';

export function useAuth(): AuthState {
  const [state, setState] = useState<AuthState>(() =>
    cloudE2eEnabled
      ? // The test seam answers by itself and is not remembered between page loads.
        { user: null, status: 'loading' }
      : startingAuthState({
          available: authAvailable,
          remembered: readRemembered(),
          returningFromSignIn: returningFromSignIn(location.search),
        }),
  );

  useEffect(() => {
    const apply = (answer: AuthAnswer, remembered: RememberedAuth | null) => setState((current) => settleAuth(current, answer, remembered));
    if (cloudE2eEnabled) {
      return subscribeCloudE2eAuth((user) => apply(answerOfUser(user), null));
    }
    if (!authAvailable) return; // offline mode: nobody to ask
    let active = true;
    // What the device remembered, as of the start: a failed answer falls back to it.
    const remembered = readRemembered();
    // A change without a reload (sign-out, a lost session) is newer than any answer still on
    // its way: a `/me` sent before the sign-out must not bring the account back.
    let changedSinceStart = false;
    const unsubscribe = subscribeAuthUser((user) => {
      changedSinceStart = true;
      if (active) apply(answerOfUser(user), remembered);
    });
    const early = takeAuthCheck();
    void (early ?? requestAuthUser())
      .then<AuthAnswer, AuthAnswer>(
        (user) => answerOfUser(user),
        // A missing response and a missing session are different things (D-098): the first
        // keeps whatever was remembered, the second ends the session.
        () => ({ kind: 'failed' }),
      )
      .then((answer) => {
        clearSignInAttempt();
        if (!active || changedSinceStart) return;
        writeRemembered(rememberedAfter(answer, remembered));
        apply(answer, remembered);
      });
    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  return state;
}
