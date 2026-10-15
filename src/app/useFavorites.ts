import { tr } from '../i18n/messages';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { CatalogBackend, FavoriteEntry, TaskbookTarget } from './catalog';
import {
  FavoritesLimitError,
  emptyFavorites,
  isFavorite,
  mergeRemote,
  readFavorites,
  setFavorite,
  settlePending,
  settleTransfer,
  transferSettled,
  transferableFromDevice,
  writeFavorites,
  type FavoritesState,
  type PendingFavorite,
} from './favorites';
import { isAccountPersistenceScope, type PersistenceScope } from './repository';

export interface FavoritesController {
  state: FavoritesState;
  isFavorite(target: TaskbookTarget): boolean;
  toggle(target: TaskbookTarget): void;
  count: number;
  /**
   * Bumped when the account list arrives or is transferred in, and never by a local tap.
   * A list already on screen can refresh its grouping on this without reordering itself
   * under the teacher's hand at the moment they mark a card.
   */
  remoteRevision: number;
  error: string | null;
  /** Marks left on this device before signing in, waiting for an explicit transfer. */
  deviceOffer: FavoriteEntry[];
  transferDevice(): void;
  dismissDeviceOffer(): void;
}

const message = (failure: unknown) =>
  failure instanceof Error ? failure.message : tr('Не удалось изменить избранное. Отметка сохранена на устройстве.');

/**
 * A refusal the account will repeat for the same request: sending it again would only
 * hold up every later mark behind an address the server will never accept.
 */
function permanent(failure: unknown): boolean {
  const status = (failure as { status?: unknown }).status;
  return typeof status === 'number' && status >= 400 && status < 500 && status !== 401 && status !== 429;
}

/**
 * The teacher's marks for one scope: the device list without an account, the account list
 * with one. The window that shows them turns the hook on, so a teacher who never opens the
 * taskbook costs the account no request at all.
 */
export function useFavorites(
  scope: PersistenceScope,
  catalog: CatalogBackend | null,
  signedIn: boolean,
  online: boolean,
  active: boolean,
): FavoritesController {
  const [state, setState] = useState<FavoritesState>(() => readFavorites(scope));
  const [error, setError] = useState<string | null>(null);
  const [remoteRevision, setRemoteRevision] = useState(0);
  const current = useRef(state);
  const account = Boolean(catalog) && signedIn;
  const apply = useCallback(
    (next: FavoritesState) => {
      current.current = next;
      setState(next);
      writeFavorites(scope, next);
    },
    [scope],
  );

  const sending = useRef(false);
  const push = useCallback(async () => {
    if (!catalog || !signedIn || !online || sending.current) return;
    sending.current = true;
    try {
      while (current.current.pending.length) {
        const change: PendingFavorite = current.current.pending[0];
        try {
          await catalog.setFavorite({ source: change.source, id: change.id }, change.favorite);
        } catch (failure) {
          setError(message(failure));
          if (!permanent(failure)) return;
        }
        apply(settlePending(current.current, [change]));
      }
    } finally {
      sending.current = false;
    }
  }, [apply, catalog, online, signedIn]);

  useEffect(() => {
    if (!active || !catalog || !signedIn || !online) return;
    let alive = true;
    void (async () => {
      try {
        const remote = await catalog.listFavorites();
        if (!alive) return;
        apply(mergeRemote(current.current, remote));
        setRemoteRevision((revision) => revision + 1);
      } catch {
        /* The local list stays usable; the next opening asks again. */
      }
      if (alive) await push();
    })();
    return () => {
      alive = false;
    };
  }, [active, apply, catalog, online, push, signedIn]);

  const toggle = useCallback(
    (target: TaskbookTarget) => {
      const marked = isFavorite(current.current, target);
      try {
        apply(setFavorite(current.current, target, !marked, new Date().toISOString(), account));
        setError(null);
      } catch (failure) {
        setError(failure instanceof FavoritesLimitError ? failure.message : message(failure));
        return;
      }
      void push();
    },
    [account, apply, push],
  );

  // Read once: what this browser held before the teacher signed in cannot change while
  // the account list is open in front of them.
  const [deviceMarks, setDeviceMarks] = useState<FavoritesState>(() =>
    isAccountPersistenceScope(scope) && !transferSettled(scope) ? readFavorites('device') : emptyFavorites(),
  );
  const deviceOffer = useMemo(() => transferableFromDevice(deviceMarks, state), [deviceMarks, state]);
  const closeOffer = useCallback(() => {
    settleTransfer(scope);
    setDeviceMarks(emptyFavorites());
  }, [scope]);
  const transferDevice = useCallback(() => {
    let next = current.current;
    try {
      for (const entry of deviceOffer) {
        next = setFavorite(next, { source: entry.source, id: entry.id }, true, new Date().toISOString(), account);
      }
      setError(null);
    } catch (failure) {
      setError(failure instanceof FavoritesLimitError ? failure.message : message(failure));
    }
    apply(next);
    setRemoteRevision((revision) => revision + 1);
    closeOffer();
    void push();
  }, [account, apply, closeOffer, deviceOffer, push]);

  return {
    state,
    isFavorite: useCallback((target: TaskbookTarget) => isFavorite(state, target), [state]),
    toggle,
    count: state.entries.length,
    remoteRevision,
    error,
    deviceOffer,
    transferDevice,
    dismissDeviceOffer: closeOffer,
  };
}
