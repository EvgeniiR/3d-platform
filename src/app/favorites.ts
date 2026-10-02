import { tr } from '../i18n/messages';
import type { FavoriteEntry, TaskbookTarget } from './catalog';
import type { PersistenceScope } from './repository';

export type { FavoriteEntry };

/**
 * A favourite is a teacher's private mark on a taskbook address. It is not part of any
 * document: it never enters `DocumentState`, the undo history, a snapshot, or a share —
 * the document keeps the codes of a task, and the list of what one teacher wants at hand
 * is not one of them (D-016).
 *
 * The address is the one the taskbook already uses for votes and comments
 * (`TaskbookTarget`), so a built-in exercise and a published task are marked alike and
 * no second identity for a taskbook row has to exist. Unlike votes and comments, the mark
 * is private: it never joins a public count and never reorders anyone else's list.
 */

/**
 * A change that has not reached the account yet.
 *
 * Kept one per address, not as a history of taps: an address is either marked or not, so
 * the last action on it is the whole truth about it. A teacher who marks and unmarks the
 * same task on a train owes the server one write, and replaying the taps in order would
 * only invent conflicts with another device.
 */
export interface PendingFavorite {
  source: TaskbookTarget['source'];
  id: string;
  favorite: boolean;
  at: string;
}

export interface FavoritesState {
  /** What the teacher sees: the account list with local changes already applied. */
  entries: FavoriteEntry[];
  pending: PendingFavorite[];
}

/**
 * How many marks one list holds. The mark is a shortcut to the exercises a teacher
 * actually teaches from, not a second copy of the taskbook; past a few hundred the list
 * stops being faster to scan than the search field it was meant to spare.
 */
export const FAVORITES_LIMIT = 300;

export function favoriteKey(target: TaskbookTarget): string {
  return `${target.source}:${target.id}`;
}

export function emptyFavorites(): FavoritesState {
  return { entries: [], pending: [] };
}

/** Newest mark first; equal marks keep a stable order so a list never shuffles itself. */
function byRecency(left: FavoriteEntry, right: FavoriteEntry): number {
  return right.addedAt.localeCompare(left.addedAt) || left.id.localeCompare(right.id);
}

export function sortedFavorites(entries: readonly FavoriteEntry[]): FavoriteEntry[] {
  return [...entries].sort(byRecency);
}

export function isFavorite(state: FavoritesState, target: TaskbookTarget): boolean {
  const key = favoriteKey(target);
  return state.entries.some((entry) => favoriteKey(entry) === key);
}

export function favoriteCount(state: FavoritesState): number {
  return state.entries.length;
}

export class FavoritesLimitError extends Error {
  constructor() {
    super(tr("В избранном уже {{0}} задач. Снимите отметку с ненужных, чтобы добавить новые.", [FAVORITES_LIMIT]));
    this.name = 'FavoritesLimitError';
  }
}

/**
 * Mark or unmark one address.
 *
 * `queue` is false for a teacher without an account: there is no account for the change
 * to travel to, and a queue nobody drains would only grow until sign-in and then push a
 * stranger's marks into the first account used on a shared school computer (D-077).
 */
export function setFavorite(
  state: FavoritesState, target: TaskbookTarget, favorite: boolean,
  at: string, queue: boolean,
): FavoritesState {
  const key = favoriteKey(target);
  const marked = isFavorite(state, target);
  if (marked === favorite) return state;
  if (favorite && state.entries.length >= FAVORITES_LIMIT) throw new FavoritesLimitError();
  const entries = favorite
    ? [{ source: target.source, id: target.id, addedAt: at }, ...state.entries]
    : state.entries.filter((entry) => favoriteKey(entry) !== key);
  const pending = queue
    ? [...state.pending.filter((change) => favoriteKey(change) !== key),
      { source: target.source, id: target.id, favorite, at }]
    : state.pending;
  return { entries: sortedFavorites(entries), pending };
}

/** The account list seen through the changes that have not reached it yet. */
export function applyPending(
  entries: readonly FavoriteEntry[], pending: readonly PendingFavorite[],
): FavoriteEntry[] {
  const result = new Map(entries.map((entry) => [favoriteKey(entry), entry]));
  for (const change of pending) {
    const key = favoriteKey(change);
    if (change.favorite) result.set(key, { source: change.source, id: change.id, addedAt: change.at });
    else result.delete(key);
  }
  return sortedFavorites([...result.values()]).slice(0, FAVORITES_LIMIT);
}

/**
 * Accept the account list. Local changes stay ahead of it: they are what this teacher
 * just did, and the answer that arrived was prepared before they did it.
 */
export function mergeRemote(state: FavoritesState, remote: readonly FavoriteEntry[]): FavoritesState {
  return { entries: applyPending(remote, state.pending), pending: state.pending };
}

/** Drop the changes the account has confirmed, keeping any that arrived after the push. */
export function settlePending(state: FavoritesState, sent: readonly PendingFavorite[]): FavoritesState {
  const confirmed = new Map(sent.map((change) => [favoriteKey(change), change.at]));
  return { entries: state.entries, pending: state.pending.filter((change) => confirmed.get(favoriteKey(change)) !== change.at) };
}

/**
 * Split a list into what is marked and what is not, keeping every item exactly once.
 *
 * The marked group is ordered by the mark, not by the collection: a teacher who marked a
 * task for tomorrow's lesson looks for it where they left it, at the top.
 */
export function partitionByFavorite<T>(
  items: readonly T[], state: FavoritesState, address: (item: T) => TaskbookTarget,
): { favorites: T[]; rest: T[] } {
  const order = new Map(state.entries.map((entry) => [favoriteKey(entry), entry.addedAt]));
  const favorites: T[] = [];
  const rest: T[] = [];
  for (const item of items) (order.has(favoriteKey(address(item))) ? favorites : rest).push(item);
  return {
    favorites: favorites.sort((left, right) => {
      const leftAt = order.get(favoriteKey(address(left))) ?? '';
      const rightAt = order.get(favoriteKey(address(right))) ?? '';
      return rightAt.localeCompare(leftAt);
    }),
    rest,
  };
}

const STORAGE_PREFIX = 'stereometry:favorites:';

/** Device work and every account keep separate lists, like every other stored library. */
export function favoritesStorageKey(scope: PersistenceScope): string {
  return `${STORAGE_PREFIX}${scope}`;
}

function validEntry(raw: unknown): FavoriteEntry | null {
  if (!raw || typeof raw !== 'object') return null;
  const value = raw as Record<string, unknown>;
  if (value.source !== 'builtin' && value.source !== 'publication') return null;
  if (typeof value.id !== 'string' || !value.id || value.id.length > 128) return null;
  if (typeof value.addedAt !== 'string' || !Number.isFinite(Date.parse(value.addedAt))) return null;
  return { source: value.source, id: value.id, addedAt: value.addedAt };
}

function validPending(raw: unknown): PendingFavorite | null {
  const entry = validEntry(raw ? { ...(raw as object), addedAt: (raw as { at?: unknown }).at } : null);
  const favorite = (raw as { favorite?: unknown } | null)?.favorite;
  return entry && typeof favorite === 'boolean'
    ? { source: entry.source, id: entry.id, favorite, at: entry.addedAt } : null;
}

/** One id twice is not a conflict worth reporting: the newer mark wins and the list loads. */
function dedupe(entries: readonly FavoriteEntry[]): FavoriteEntry[] {
  const kept = new Map<string, FavoriteEntry>();
  for (const entry of entries) {
    const previous = kept.get(favoriteKey(entry));
    if (!previous || previous.addedAt < entry.addedAt) kept.set(favoriteKey(entry), entry);
  }
  return sortedFavorites([...kept.values()]).slice(0, FAVORITES_LIMIT);
}

export function parseFavorites(raw: unknown): FavoritesState {
  if (!raw || typeof raw !== 'object') return emptyFavorites();
  const value = raw as { entries?: unknown; pending?: unknown };
  const entries = Array.isArray(value.entries) ? value.entries.map(validEntry).filter((entry): entry is FavoriteEntry => entry !== null) : [];
  const pending = Array.isArray(value.pending) ? value.pending.map(validPending).filter((change): change is PendingFavorite => change !== null) : [];
  const collapsed = new Map(pending.map((change) => [favoriteKey(change), change]));
  return { entries: dedupe(entries), pending: [...collapsed.values()] };
}

/**
 * Reading a mark must never be able to fail the window: a browser in private mode, a
 * cleared origin, or a teacher who disabled storage simply starts with an empty list.
 */
export function readFavorites(scope: PersistenceScope): FavoritesState {
  try {
    return parseFavorites(JSON.parse(localStorage.getItem(favoritesStorageKey(scope)) ?? 'null'));
  } catch { return emptyFavorites(); }
}

export function writeFavorites(scope: PersistenceScope, state: FavoritesState): void {
  try {
    if (!state.entries.length && !state.pending.length) localStorage.removeItem(favoritesStorageKey(scope));
    else localStorage.setItem(favoritesStorageKey(scope), JSON.stringify(state));
  } catch { /* The list stays in memory for this session. */ }
}

const TRANSFER_PREFIX = 'stereometry:favorites-transfer:';

/**
 * Whether this browser has already finished offering its signed-out marks to this account.
 *
 * The offer is a one-time question, so the answer is remembered per browser and account:
 * otherwise unmarking a transferred task in the account would make the device list look
 * untransferred again and raise the same question at every opening.
 */
export function transferSettled(scope: PersistenceScope): boolean {
  try { return localStorage.getItem(`${TRANSFER_PREFIX}${scope}`) === '1'; } catch { return false; }
}

export function settleTransfer(scope: PersistenceScope): void {
  try { localStorage.setItem(`${TRANSFER_PREFIX}${scope}`, '1'); } catch { /* The question returns next session at worst. */ }
}

/** Marks made before signing in, offered for an explicit transfer and never adopted silently. */
export function transferableFromDevice(device: FavoritesState, account: FavoritesState): FavoriteEntry[] {
  const known = new Set(account.entries.map(favoriteKey));
  return sortedFavorites(device.entries.filter((entry) => !known.has(favoriteKey(entry))));
}
