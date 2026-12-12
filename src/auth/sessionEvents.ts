/** A report can discover an expired session without loading the workspace and its draft handoff. */
import { cloudConfigured, cloudE2eEnabled } from '../cloud/config';
import type { AuthUser } from './authRequest';
import { writeRemembered } from './rememberedAuth';

export const authAvailable = cloudConfigured || cloudE2eEnabled;

type AuthListener = (user: AuthUser | null) => void;
const listeners = new Set<AuthListener>();

/** All changes without a page reload, including password sign-in and session loss. */
export function subscribeAuthUser(listener: AuthListener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function emitAuthUser(user: AuthUser | null): void {
  // Remember the authoritative answer for the next start (D-098).
  writeRemembered({ user });
  for (const listener of listeners) listener(user);
}

/** A 401 ends the session. Its local library stays on this device (D-022). */
export function reportSignedOut(): void {
  emitAuthUser(null);
}
