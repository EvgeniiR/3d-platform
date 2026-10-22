/** Tiny bounded reference SAT enumeration for encoding tests only; never production search or an optimization backend. */
import type { ConcreteSupportEncoding } from './concreteSupportEncoding';

export interface TinyConcreteSATLimits {
  readonly work: number;
  readonly branches: number;
  readonly models: number;
  readonly bytes: number;
}
export interface TinyConcreteSATStats {
  readonly work: number;
  readonly branches: number;
  readonly models: number;
  readonly bytes: number;
}
export type TinyConcreteSATCompletion = { readonly stats: TinyConcreteSATStats } & (
  | { readonly status: 'complete' }
  | { readonly status: 'inconclusive'; readonly limit: keyof TinyConcreteSATLimits | 'variables' | 'clauses' }
);
const MAXIMUM: TinyConcreteSATLimits = { work: 20_000_000, branches: 10_000, models: 4096, bytes: 8 * 1024 * 1024 };
class SATLimit {
  constructor(readonly limit: keyof TinyConcreteSATLimits) {}
}

/** Full assignments are indexed by DIMACS ID; index zero is false and unused. Drain for a completion status. */
export function* enumerateTinyConcreteSAT(
  encoding: ConcreteSupportEncoding,
  overrides: Partial<TinyConcreteSATLimits> = {},
): Generator<readonly boolean[], TinyConcreteSATCompletion, void> {
  const limits = { ...MAXIMUM, ...overrides };
  for (const key of Object.keys(MAXIMUM) as (keyof TinyConcreteSATLimits)[])
    if (!Number.isSafeInteger(limits[key]) || limits[key] < 0 || limits[key] > MAXIMUM[key]) throw Error('Invalid tiny SAT limit');
  const stats = { work: 0, branches: 0, models: 0, bytes: 0 };
  const finish = (limit?: keyof TinyConcreteSATLimits | 'variables' | 'clauses'): TinyConcreteSATCompletion =>
    limit === undefined ? { status: 'complete', stats: { ...stats } } : { status: 'inconclusive', limit, stats: { ...stats } };
  const count = encoding.variables.length;
  if (count > 512) return finish('variables');
  if (encoding.clauses.length > 4096) return finish('clauses');
  const check = (key: keyof TinyConcreteSATLimits, amount = 1) => {
    if (amount > limits[key] - stats[key]) throw new SATLimit(key);
  };
  const spend = (key: keyof TinyConcreteSATLimits, amount = 1) => {
    check(key, amount);
    stats[key] += amount;
  };
  try {
    // Typed arrays, primary mask, trail and occurrence counters are reserved before allocation.
    spend('bytes', 4 * 24 + (count + 1) * 10);
    const values = new Int8Array(count + 1).fill(-1);
    const trail = new Int32Array(count + 1),
      frequencies = new Int32Array(count + 1),
      primary = new Uint8Array(count + 1);
    for (const id of encoding.primary) primary[id] = 1;
    let used = 0;
    const assign = (id: number, value: number) => {
      if (values[id] !== -1) return values[id] === value;
      values[id] = value;
      trail[used++] = id;
      return true;
    };
    const rollback = (mark: number) => {
      while (used > mark) values[trail[--used]] = -1;
    };
    const propagate = () => {
      let changed = true;
      while (changed) {
        changed = false;
        for (const clause of encoding.clauses) {
          spend('work');
          let satisfied = false,
            unknown = 0,
            last = 0;
          for (const literal of clause) {
            spend('work');
            const value = values[Math.abs(literal)];
            if (value === -1) {
              unknown++;
              last = literal;
            } else if (value === Number(literal > 0)) {
              satisfied = true;
              break;
            }
          }
          if (satisfied) continue;
          if (!unknown) return false;
          if (unknown === 1) {
            if (!assign(Math.abs(last), Number(last > 0))) return false;
            changed = true;
          }
        }
      }
      return true;
    };
    const choose = () => {
      spend('work', count + 1);
      frequencies.fill(0);
      for (const clause of encoding.clauses) {
        let satisfied = false;
        for (const literal of clause) {
          spend('work');
          if (values[Math.abs(literal)] === Number(literal > 0)) {
            satisfied = true;
            break;
          }
        }
        if (!satisfied)
          for (const literal of clause) {
            spend('work');
            if (values[Math.abs(literal)] === -1) frequencies[Math.abs(literal)]++;
          }
      }
      let best = 0;
      for (let id = 1; id <= count; id++) {
        spend('work');
        if (values[id] !== -1) continue;
        if (!best || primary[id] > primary[best] || (primary[id] === primary[best] && frequencies[id] > frequencies[best])) best = id;
      }
      return best;
    };
    function* visit(): Generator<readonly boolean[], void, void> {
      spend('branches');
      const mark = used;
      try {
        if (!propagate()) return;
        const variable = choose();
        if (!variable) {
          const bytes = 24 + 8 * (count + 1);
          check('models');
          check('bytes', bytes);
          check('work', count + 1);
          stats.models++;
          stats.bytes += bytes;
          stats.work += count + 1;
          const model = new Array<boolean>(count + 1);
          model[0] = false;
          for (let id = 1; id <= count; id++) model[id] = values[id] === 1;
          yield Object.freeze(model);
          return;
        }
        const branch = used;
        for (const value of [0, 1]) {
          assign(variable, value);
          yield* visit();
          rollback(branch);
        }
      } finally {
        rollback(mark);
      }
    }
    yield* visit();
    return finish();
  } catch (error) {
    if (error instanceof SATLimit) return finish(error.limit);
    throw error;
  }
}
