import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  FAVORITES_LIMIT,
  FavoritesLimitError,
  applyPending,
  emptyFavorites,
  favoriteKey,
  isFavorite,
  mergeRemote,
  parseFavorites,
  partitionByFavorite,
  readFavorites,
  setFavorite,
  settlePending,
  transferableFromDevice,
  writeFavorites,
  type FavoriteEntry,
  type FavoritesState,
} from './favorites';
import { LIBRARY } from '../tasks/library';
import { LIBRARY_FIGURES, LIBRARY_LEVELS, LIBRARY_METHODS, matchesLibraryFilters, type LibraryFilters } from '../tasks/catalogMetadata';
import { TASK_SPECS } from '../solve/types';

afterEach(() => vi.unstubAllGlobals());

const address = (task: { id: string }) => ({ source: 'builtin' as const, id: task.id });
const at = (minute: number) => new Date(Date.UTC(2026, 8, 13, 10, minute)).toISOString();

/** Marks spread over the whole collection rather than a lucky card at the top of it. */
function marked(step: number, offset = 0): FavoritesState {
  const entries = LIBRARY.filter((_task, index) => index % step === offset).map((task, index) => ({
    source: 'builtin' as const,
    id: task.id,
    addedAt: at(index),
  }));
  return { entries, pending: [] };
}

/** Every combination a teacher can hold in the taskbook at once, not one chosen pair. */
const filterGrid: LibraryFilters[] = [
  {},
  ...TASK_SPECS.map((spec) => ({ kind: spec.kind })),
  ...LIBRARY_FIGURES.map((figure) => ({ figure: figure.id })),
  ...LIBRARY_METHODS.map((method) => ({ method: method.id })),
  ...LIBRARY_LEVELS.map((level) => ({ level: level.id })),
  ...LIBRARY_FIGURES.flatMap((figure) => LIBRARY_LEVELS.map((level) => ({ figure: figure.id, level: level.id }))),
];

describe('favourites order the taskbook without changing what it contains', () => {
  it.each([2, 3, 7, 1])('keeps every row exactly once over the whole collection, marking every %ith', (step) => {
    const state = marked(step);
    for (const filters of filterGrid) {
      const list = LIBRARY.filter((task) => matchesLibraryFilters(task, filters));
      const { favorites, rest } = partitionByFavorite(list, state, address);
      expect([...favorites, ...rest].map((task) => task.id).sort()).toEqual(list.map((task) => task.id).sort());
      expect(new Set([...favorites, ...rest]).size).toBe(list.length);
    }
  });

  it('puts every marked row ahead of every unmarked one, newest mark first', () => {
    const state = marked(3);
    for (const filters of filterGrid) {
      const list = LIBRARY.filter((task) => matchesLibraryFilters(task, filters));
      const { favorites, rest } = partitionByFavorite(list, state, address);
      expect(favorites.every((task) => isFavorite(state, address(task)))).toBe(true);
      expect(rest.some((task) => isFavorite(state, address(task)))).toBe(false);
      const stamps = favorites.map((task) => state.entries.find((entry) => entry.id === task.id)!.addedAt);
      expect(stamps).toEqual([...stamps].sort().reverse());
    }
  });

  it('obeys the filters instead of overriding them', () => {
    const state = marked(2);
    for (const filters of filterGrid) {
      const list = LIBRARY.filter((task) => matchesLibraryFilters(task, filters));
      const { favorites } = partitionByFavorite(list, state, address);
      expect(favorites.every((task) => matchesLibraryFilters(task, filters))).toBe(true);
    }
  });

  it('leaves an unmarked collection in its own order', () => {
    const { favorites, rest } = partitionByFavorite(LIBRARY, emptyFavorites(), address);
    expect(favorites).toEqual([]);
    expect(rest.map((task) => task.id)).toEqual(LIBRARY.map((task) => task.id));
  });

  it('ignores a mark whose task this build does not have', () => {
    const state: FavoritesState = { entries: [{ source: 'builtin', id: 'task-from-a-later-release', addedAt: at(0) }], pending: [] };
    const { favorites, rest } = partitionByFavorite(LIBRARY, state, address);
    expect(favorites).toEqual([]);
    expect(rest).toHaveLength(LIBRARY.length);
    expect(state.entries).toHaveLength(1);
  });
});

describe('marking and unmarking', () => {
  const task = { source: 'builtin' as const, id: LIBRARY[0].id };

  it('is its own opposite and never grows the list twice', () => {
    const once = setFavorite(emptyFavorites(), task, true, at(0), true);
    expect(isFavorite(once, task)).toBe(true);
    expect(setFavorite(once, task, true, at(1), true)).toBe(once);
    const back = setFavorite(once, task, false, at(2), true);
    expect(isFavorite(back, task)).toBe(false);
    expect(back.entries).toEqual([]);
  });

  it('owes the account one write per address, whatever the teacher tapped offline', () => {
    let state = emptyFavorites();
    for (const [favorite, minute] of [
      [true, 0],
      [false, 1],
      [true, 2],
    ] as const) {
      state = setFavorite(state, task, favorite, at(minute), true);
    }
    expect(state.pending).toEqual([{ ...task, favorite: true, at: at(2) }]);
  });

  it('queues nothing without an account', () => {
    const state = setFavorite(emptyFavorites(), task, true, at(0), false);
    expect(state.pending).toEqual([]);
    expect(state.entries).toHaveLength(1);
  });

  it('refuses to pass the limit and still lets the teacher make room', () => {
    const full: FavoritesState = {
      entries: Array.from({ length: FAVORITES_LIMIT }, (_value, index) => ({
        source: 'builtin' as const,
        id: `full-${index}`,
        addedAt: at(index % 60),
      })),
      pending: [],
    };
    expect(() => setFavorite(full, task, true, at(0), true)).toThrow(FavoritesLimitError);
    const freed = setFavorite(full, { source: 'builtin', id: 'full-7' }, false, at(1), true);
    expect(() => setFavorite(freed, task, true, at(2), true)).not.toThrow();
  });
});

describe('the account list and what has not reached it', () => {
  const remote: FavoriteEntry[] = [
    { source: 'builtin', id: 'from-account-a', addedAt: at(1) },
    { source: 'publication', id: 'from-account-b', addedAt: at(2) },
  ];

  it('keeps a local change ahead of an answer prepared before it', () => {
    let state = mergeRemote(emptyFavorites(), remote);
    state = setFavorite(state, { source: 'builtin', id: 'from-account-a' }, false, at(5), true);
    state = setFavorite(state, { source: 'builtin', id: 'marked-here' }, true, at(6), true);
    const answered = mergeRemote(state, remote);
    expect(answered.entries.map(favoriteKey)).toEqual(['builtin:marked-here', 'publication:from-account-b']);
  });

  it('accepts what another device did to an address this one did not touch', () => {
    const state = mergeRemote(emptyFavorites(), remote);
    expect(
      mergeRemote(state, [...remote, { source: 'builtin', id: 'from-other-device', addedAt: at(9) }]).entries.map((entry) => entry.id),
    ).toContain('from-other-device');
  });

  it('settles only the writes the account confirmed', () => {
    let state = setFavorite(emptyFavorites(), { source: 'builtin', id: 'sent' }, true, at(1), true);
    const sent = state.pending;
    state = setFavorite(state, { source: 'builtin', id: 'sent' }, false, at(2), true);
    state = setFavorite(state, { source: 'builtin', id: 'later' }, true, at(3), true);
    expect(settlePending(state, sent).pending.map(favoriteKey)).toEqual(['builtin:sent', 'builtin:later']);
  });

  it('never lets a pending list outgrow the limit', () => {
    const pending = Array.from({ length: FAVORITES_LIMIT + 20 }, (_value, index) => ({
      source: 'builtin' as const,
      id: `queued-${index}`,
      favorite: true,
      at: at(index % 60),
    }));
    expect(applyPending([], pending)).toHaveLength(FAVORITES_LIMIT);
  });
});

describe('stored marks', () => {
  it('survives a round trip and forgets an empty list instead of storing it', () => {
    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => void store.set(key, value),
      removeItem: (key: string) => void store.delete(key),
    });
    const state = setFavorite(emptyFavorites(), { source: 'builtin', id: LIBRARY[0].id }, true, at(0), true);
    writeFavorites('account:teacher', state);
    expect(readFavorites('account:teacher')).toEqual(state);
    expect(readFavorites('device')).toEqual(emptyFavorites());
    writeFavorites('account:teacher', emptyFavorites());
    expect(store.size).toBe(0);
  });

  it('starts empty when the browser refuses storage', () => {
    vi.stubGlobal('localStorage', {
      getItem() {
        throw new Error('denied');
      },
      setItem() {
        throw new Error('denied');
      },
      removeItem() {
        throw new Error('denied');
      },
    });
    expect(readFavorites('device')).toEqual(emptyFavorites());
    expect(() => writeFavorites('device', marked(11))).not.toThrow();
  });

  it('drops unreadable rows and keeps the newer of two marks on one address', () => {
    const state = parseFavorites({
      entries: [
        { source: 'builtin', id: 'kept', addedAt: at(1) },
        { source: 'builtin', id: 'kept', addedAt: at(4) },
        { source: 'nowhere', id: 'dropped', addedAt: at(1) },
        { source: 'builtin', id: '', addedAt: at(1) },
        { source: 'builtin', id: 'no-date', addedAt: 'yesterday' },
        'not an entry',
      ],
      pending: [{ source: 'builtin', id: 'kept', favorite: false, at: at(5) }, { nonsense: true }],
    });
    expect(state.entries).toEqual([{ source: 'builtin', id: 'kept', addedAt: at(4) }]);
    expect(state.pending).toEqual([{ source: 'builtin', id: 'kept', favorite: false, at: at(5) }]);
    expect(parseFavorites(null)).toEqual(emptyFavorites());
    expect(parseFavorites('["entries"]')).toEqual(emptyFavorites());
  });
});

describe('marks made before signing in', () => {
  it('offers only what the account does not already have', () => {
    const device = marked(5);
    const account: FavoritesState = {
      entries: [device.entries[0], { source: 'builtin', id: 'account-only', addedAt: at(0) }],
      pending: [],
    };
    const offered = transferableFromDevice(device, account);
    expect(offered.map((entry) => entry.id)).toEqual(
      device.entries
        .slice(1)
        .reverse()
        .map((entry) => entry.id),
    );
    expect(offered.some((entry) => entry.id === device.entries[0].id)).toBe(false);
  });

  it('offers nothing when the device list is empty', () => {
    expect(transferableFromDevice(emptyFavorites(), marked(4))).toEqual([]);
  });
});
