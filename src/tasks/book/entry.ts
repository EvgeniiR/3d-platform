/**
 * How the task book is written down: every collection is a list of `BookEntry` records, and the
 * collection's defaults (`collection`) fill in what its entries share, so an entry states only what
 * is its own. The loader and the catalogue read the finished `LibraryTask`.
 */
import type { LibraryTask } from '../library';

/** An entry as its author writes it: the preferred and the offered methods may come from the collection. */
export type BookEntry = Omit<LibraryTask, 'method' | 'methods'> & Partial<Pick<LibraryTask, 'method' | 'methods'>>;

type Defaults = Partial<Pick<LibraryTask, 'collection' | 'sourceFamily' | 'level' | 'method' | 'methods'>>;

/**
 * The builder of one collection. An entry's own value wins over the default; an entry that offers
 * methods and names no preferred one opens with the first of them, and one that offers none gets the
 * collection's.
 */
function collection(defaults: Defaults): (entry: BookEntry) => LibraryTask {
  return (entry) => {
    const methods = entry.methods ?? defaults.methods ?? ['coordinate'];
    return {
      ...defaults,
      ...entry,
      methods,
      method: entry.method ?? defaults.method ?? methods[0],
    };
  };
}

/** The core taskbook: the coordinate method unless an entry names its own. */
export const CORE = collection({ method: 'coordinate', methods: ['coordinate'] });
/** Original school exercises: the geometric and the coordinate method, the geometric one first. */
export const SCHOOL = collection({ sourceFamily: 'platform-school', level: 'standard', methods: ['synthetic', 'coordinate'] });
/** Solid-measure practice: the coordinate method unless an entry names its own. */
export const PRACTICE = collection({ sourceFamily: 'platform-school', level: 'standard', methods: ['coordinate'] });
/** Supplement 1 (`catalogMetadata.ts`). */
export const SUPPLEMENT_1 = collection({ collection: 'supplement-1', sourceFamily: 'platform-school', level: 'standard' });
