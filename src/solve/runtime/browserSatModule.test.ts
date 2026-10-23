import { readFile } from 'node:fs/promises';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BrowserSatBounds } from './browserSatModule';

const controls = vi.hoisted(() => ({
  pause: undefined as (() => Promise<void>) | undefined,
  entered: undefined as (() => void) | undefined,
  truncate: false,
  trap: false,
  corruptAsset: false,
  proofTrace: [] as number[],
  checkerDiagnostics: [] as string[],
  solverMemories: new Set<WebAssembly.Memory>(),
  checkerMemories: new Set<WebAssembly.Memory>(),
}));
vi.mock('./wasm/cadical.mjs', async (original) => {
  const real = await original<typeof import('./wasm/cadical.mjs')>();
  return {
    default: async (options: Record<string, unknown>) => {
      controls.solverMemories.add(options.wasmMemory as WebAssembly.Memory);
      controls.entered?.();
      if (controls.pause) await controls.pause();
      const write = options.proofWrite as (at: number, count: number) => boolean;
      const memory = options.wasmMemory as WebAssembly.Memory;
      options = {
        ...options,
        proofWrite: (at: number, count: number) => {
          if (count <= 4096 - controls.proofTrace.length) controls.proofTrace.push(...new Uint8Array(memory.buffer, at, count));
          return write(at, controls.truncate ? Math.max(0, count - 1) : count);
        },
      };
      return real.default(options);
    },
  };
});
vi.mock('./wasm/lrat.mjs', async (original) => {
  const real = await original<typeof import('./wasm/lrat.mjs')>();
  return {
    default: async (options: Record<string, unknown>) => {
      controls.checkerMemories.add(options.wasmMemory as WebAssembly.Memory);
      const capture = (original: unknown) => (line: string) => {
        if (controls.checkerDiagnostics.length < 32) controls.checkerDiagnostics.push(line.slice(0, 512));
        (original as (line: string) => void)(line);
      };
      options = { ...options, print: capture(options.print), printErr: capture(options.printErr) };
      const native = await real.default(options);
      if (controls.trap)
        native._p0_check = () => {
          throw new WebAssembly.RuntimeError('Controlled checker trap');
        };
      return native;
    },
  };
});
import { BROWSER_SAT_LIMITS, runBrowserSatModule } from './browserSatModule';

const bounds: BrowserSatBounds = { wallMilliseconds: 5000, maxSlices: 8, conflictsPerSlice: 64, decisionsPerSlice: 1024, proofBytes: 4096 };
const cnf = (variables: number, clauses: readonly (readonly number[])[]) =>
  Object.freeze({ variables, clauses: Object.freeze(clauses.map((clause) => Object.freeze([...clause]))) });
const satisfiable = cnf(2, [
  [1, 2],
  [-1, 2],
]);
const contradiction = cnf(1, [[1], [-1]]);
const proofRequired = cnf(2, [
  [1, 2],
  [-1, 2],
  [1, -2],
  [-1, -2],
]);

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}
beforeEach(() => {
  controls.proofTrace.length = controls.checkerDiagnostics.length = 0;
  vi.stubGlobal('fetch', async (url: URL) => {
    const data = new Uint8Array(await readFile(url));
    if (controls.corruptAsset) data[0] ^= 1;
    return new Response(data);
  });
});
afterEach(() => {
  controls.pause = controls.entered = undefined;
  controls.truncate = controls.trap = controls.corruptAsset = false;
  vi.unstubAllGlobals();
});

describe('pinned browser SAT modules', () => {
  it('rejects corrupt asset bytes before any instance is created', async () => {
    controls.corruptAsset = true;
    const result = await runBrowserSatModule(satisfiable, bounds);
    expect(result.status).toBe('inconclusive');
    if (result.status !== 'inconclusive') throw Error('Expected an asset refusal');
    expect(result.reason).toBe('asset-load');
    expect(result.ledger.slices).toBe(0);
    expect(controls.solverMemories.size).toBe(0);
  });

  it('matches exhaustive Boolean semantics and independently checks every tiny UNSAT proof', async () => {
    const choices = [[1], [-1], [2], [-2], [1, 2]];
    for (let mask = 0; mask < 32; mask++) {
      const clauses = choices.filter((_, index) => mask & (1 << index));
      const expected = [0, 1, 2, 3].some((values) =>
        clauses.every((row) => row.some((literal) => Boolean(values & (1 << (Math.abs(literal) - 1))) === literal > 0)),
      );
      const result = await runBrowserSatModule(cnf(2, clauses), bounds);
      expect(result.status, `formula ${mask}`).toBe(expected ? 'sat' : 'checked-unsat');
      if (result.status === 'sat') {
        expect(result.values.map(Math.abs)).toEqual([1, 2]);
        expect(clauses.every((row) => row.some((literal) => result.values.includes(literal)))).toBe(true);
        expect(Object.isFrozen(result.values)).toBe(true);
      } else if (result.status === 'checked-unsat') {
        expect(result.ledger.backendStatus).toBe(20);
        expect(result.ledger.proofStatus).toBe('verified');
        expect(result.check.checkedEmptyClauseExit).toBe(20);
        expect(result.check.proofSha256).toMatch(/^[a-f0-9]{64}$/);
      }
      expect(result.ledger.wasmMemoryBytes).toBeLessThanOrEqual(256 * 1024 * 1024);
      const sum = Object.values(result.ledger.phaseMilliseconds).reduce((a, b) => a + b, 0);
      expect(Math.abs(sum - result.ledger.wallMilliseconds)).toBeLessThan(1);
    }
    expect(controls.solverMemories.size).toBe(1);
    expect(controls.checkerMemories.size).toBe(1);
  });

  it('preserves original IDs for clauses after an early contradiction', async () => {
    const clauses = [[1], [-1], [2]];
    for (const order of [
      [0, 1, 2],
      [0, 2, 1],
      [1, 0, 2],
      [1, 2, 0],
      [2, 0, 1],
      [2, 1, 0],
    ]) {
      controls.proofTrace.length = controls.checkerDiagnostics.length = 0;
      const result = await runBrowserSatModule(
        cnf(
          2,
          order.map((index) => clauses[index]),
        ),
        bounds,
      );
      expect(result.status, JSON.stringify({ order, result, proof: controls.proofTrace, checker: controls.checkerDiagnostics })).toBe(
        'checked-unsat',
      );
    }
  });

  it('preserves UNKNOWN under a small independent search quota without an UNSAT receipt', async () => {
    let unknown = 0;
    for (const pigeons of [3, 4, 5]) {
      const holes = pigeons - 1;
      const variable = (pigeon: number, hole: number) => pigeon * holes + hole + 1;
      const clauses: number[][] = [];
      for (let pigeon = 0; pigeon < pigeons; pigeon++) clauses.push(Array.from({ length: holes }, (_, hole) => variable(pigeon, hole)));
      for (let hole = 0; hole < holes; hole++)
        for (let first = 0; first < pigeons; first++)
          for (let second = first + 1; second < pigeons; second++) clauses.push([-variable(first, hole), -variable(second, hole)]);
      const result = await runBrowserSatModule(cnf(pigeons * holes, clauses), {
        ...bounds,
        maxSlices: 1,
        conflictsPerSlice: 1,
        decisionsPerSlice: 1,
      });
      expect(result.status).not.toBe('sat');
      if (result.status === 'inconclusive') {
        expect(result.reason).toBe('limit');
        expect(result.ledger.backendStatus).toBe(0);
        expect(result.ledger.proofStatus).not.toBe('verified');
        unknown++;
      }
      expect(result.ledger.slices).toBe(1);
      expect(result.ledger.conflictsReserved).toBe(1);
      expect(result.ledger.decisionsReserved).toBe(1);
    }
    expect(unknown).toBeGreaterThan(0);
  });

  it('keeps the arena locked until an aborted asynchronous factory settles', async () => {
    const paused = deferred(),
      entered = deferred();
    controls.pause = () => paused.promise;
    controls.entered = entered.resolve;
    const abort = new AbortController();
    const pending = runBrowserSatModule(satisfiable, { ...bounds, signal: abort.signal });
    await entered.promise;
    abort.abort();
    const blocked = await runBrowserSatModule(satisfiable, bounds);
    expect(blocked.status).toBe('inconclusive');
    if (blocked.status !== 'inconclusive') throw Error('Expected the active arena to stay locked');
    expect(blocked.reason).toBe('busy');
    controls.pause = controls.entered = undefined;
    paused.resolve();
    const stopped = await pending;
    expect(stopped.status).toBe('inconclusive');
    if (stopped.status !== 'inconclusive') throw Error('Expected cancellation');
    expect(stopped.reason).toBe('aborted');
    const replacement = await runBrowserSatModule(satisfiable, bounds);
    expect(replacement.status).toBe('sat');
    expect(controls.solverMemories.size).toBe(1);
  });

  it('rejects a truncated native proof and a checker trap, then starts fresh checker state', async () => {
    controls.truncate = true;
    const truncated = await runBrowserSatModule(proofRequired, bounds);
    expect(truncated.status).toBe('inconclusive');
    expect(truncated.ledger.backendStatus).toBe(20);
    expect(truncated.ledger.proofStatus).not.toBe('verified');
    controls.truncate = false;
    controls.trap = true;
    const trapped = await runBrowserSatModule(proofRequired, bounds);
    expect(trapped.status).toBe('inconclusive');
    expect(trapped.ledger.proofStatus).not.toBe('verified');
    controls.trap = false;
    const fresh = await runBrowserSatModule(proofRequired, bounds);
    expect(fresh.status).toBe('checked-unsat');
    expect(controls.checkerMemories.size).toBe(1);
  });

  it('enforces proof and immutable-input caps before admitting an outcome', async () => {
    const overflow = await runBrowserSatModule(contradiction, { ...bounds, proofBytes: 0 });
    expect(overflow.status).toBe('inconclusive');
    if (overflow.status !== 'inconclusive') throw Error('Expected proof overflow');
    expect(overflow.reason).toBe('proof-limit');
    expect(overflow.ledger.proofBytes).toBe(0);
    expect(overflow.ledger.proofStatus).not.toBe('verified');
    const mutable = { variables: 1, clauses: [[1]] };
    const rejected = await runBrowserSatModule(mutable, bounds);
    expect(rejected.status).toBe('inconclusive');
    expect(rejected.ledger.slices).toBe(0);
    const abort = new AbortController();
    abort.abort();
    const cancelled = await runBrowserSatModule(satisfiable, { ...bounds, signal: abort.signal });
    expect(cancelled.status).toBe('inconclusive');
    expect(cancelled.ledger.slices).toBe(0);
  });

  it('copies models off native storage and keeps exactly two hard-bounded memories across replacements', async () => {
    const first = await runBrowserSatModule(satisfiable, bounds);
    if (first.status !== 'sat') throw Error('Expected SAT');
    const values = [...first.values];
    for (let query = 0; query < 5; query++)
      expect((await runBrowserSatModule(query % 2 ? satisfiable : contradiction, bounds)).status).not.toBe('inconclusive');
    expect(first.values).toEqual(values);
    expect(controls.solverMemories.size + controls.checkerMemories.size).toBe(2);
    for (const memory of [...controls.solverMemories, ...controls.checkerMemories]) {
      const before = memory.buffer.byteLength;
      expect(() => memory.grow(BROWSER_SAT_LIMITS.solverMemoryBytes / 65536)).toThrow(RangeError);
      expect(memory.buffer.byteLength).toBe(before);
    }
  });
});
