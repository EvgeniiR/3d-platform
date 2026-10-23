import { CADICAL_WASM, LRAT_WASM } from './wasm/runtimePins';

export interface BrowserSatBounds {
  readonly wallMilliseconds: number;
  readonly maxSlices: number;
  readonly conflictsPerSlice: number;
  readonly decisionsPerSlice: number;
  readonly proofBytes: number;
  readonly signal?: AbortSignal;
}
type BrowserSatPhase = 'load' | 'initialize' | 'add' | 'solve' | 'model' | 'proof' | 'release';
export type BrowserSatStop =
  | 'invalid-query'
  | 'busy'
  | 'aborted'
  | 'deadline'
  | 'limit'
  | 'cnf-limit'
  | 'proof-limit'
  | 'proof-rejected'
  | 'asset-load'
  | 'engine-fault';
export interface BrowserSatLedger {
  readonly phase: BrowserSatPhase;
  readonly wallMilliseconds: number;
  readonly phaseMilliseconds: Readonly<Record<BrowserSatPhase, number>>;
  readonly backendStatus: 0 | 10 | 20 | null;
  readonly proofStatus: 'not-run' | 'verified' | 'rejected';
  readonly slices: number;
  /** Reservations are upper bounds, not measurements of native conflicts. */
  readonly conflictsReserved: number;
  readonly decisionsReserved: number;
  readonly clauses: number;
  readonly literals: number;
  readonly nativeInputBytes: number;
  readonly nativeBatchBytes: number;
  readonly cnfSerializationBytes: number;
  readonly proofBytes: number;
  readonly proofCapacityBytes: number;
  /** External backing storage, including unused view capacity, capped before copying. */
  readonly proofInputBytes: number;
  readonly checkerInputBytes: number;
  readonly modelValues: number;
  /** Charged 64-bit model slots plus an array header, not a VM heap measurement. */
  readonly modelBytes: number;
  /** Explicit buffers and bounded digest copies; the browser gate measures VM overhead separately. */
  readonly jsBufferBytesPeak: number;
  readonly wasmMemoryBytes: number;
  readonly maximumWasmMemoryBytes: number;
  readonly resetBytes: number;
  readonly resetMilliseconds: number;
  readonly assetBytes: number;
}
interface Cnf {
  readonly variables: number;
  readonly clauses: readonly (readonly number[])[];
}
export interface BrowserSatProofCheck {
  readonly solverSource: string | null;
  readonly solverWasm: string | null;
  readonly checkerSource: string;
  readonly checkerWasm: string;
  readonly cnfSha256: string;
  readonly proofSha256: string;
  readonly cnfBytes: number;
  readonly proofBytes: number;
  readonly format: 'binary-lrat' | 'lrat';
  readonly checkedEmptyClauseExit: 20;
}
export type BrowserSatModuleResult =
  | { readonly status: 'sat'; readonly values: readonly number[]; readonly ledger: BrowserSatLedger }
  | { readonly status: 'checked-unsat'; readonly check: BrowserSatProofCheck; readonly ledger: BrowserSatLedger }
  | { readonly status: 'inconclusive'; readonly reason: BrowserSatStop; readonly ledger: BrowserSatLedger };

type Mutable<T> = { -readonly [P in keyof T]: T[P] };
type Role = 'cadical' | 'lrat';
type NativeModule = Record<string, unknown> & {
  _p0_init(variables: number, deadline: number): number;
  _p0_load(): number;
  _p0_solve(conflicts: number, decisions: number, deadline: number): number;
  _p0_value(variable: number): number;
  _p0_finish(): number;
  _p0_release(): void;
  _p0_check(): number;
};
interface Arena {
  readonly memory: WebAssembly.Memory;
  generation: number;
}
interface Compiled {
  readonly code: WebAssembly.Module;
  readonly memory: { readonly module: string; readonly name: string };
  readonly factory: (options: Record<string, unknown>) => Promise<Record<string, unknown>>;
}
export const BROWSER_SAT_LIMITS = Object.freeze({
  wallMilliseconds: 30000,
  maxSlices: 256,
  conflictsPerSlice: 100000,
  decisionsPerSlice: 1000000,
  proofBytes: 16 * 1024 * 1024,
  cnfBytes: 16 * 1024 * 1024,
  variables: 100000,
  clauses: 400000,
  literals: 2000000,
  solverMemoryBytes: 128 * 1024 * 1024,
  checkerMemoryBytes: 128 * 1024 * 1024,
  assetBytes: 1900000,
  nativeOutputBytes: 65536,
});
const MAX_CNF_BYTES = BROWSER_SAT_LIMITS.cnfBytes;
const MAX_PROOF_BYTES = BROWSER_SAT_LIMITS.proofBytes;
const MEMORY_BYTES = BROWSER_SAT_LIMITS.solverMemoryBytes;
const INITIAL_BYTES = 16 * 1024 * 1024;
const assets: Readonly<Record<string, { readonly bytes: number; readonly sha256: string }>> = Object.freeze({
  'cadical.wasm': CADICAL_WASM,
  'lrat.wasm': LRAT_WASM,
});
const arenas: Partial<Record<Role, Arena>> = {};
const compiled: Partial<Record<Role, Promise<Compiled>>> = {};
let active = false;
class Stop extends Error {
  constructor(readonly reason: BrowserSatStop) {
    super(reason);
  }
}
const integer = (value: number, min: number, max: number) => Number.isSafeInteger(value) && value >= min && value <= max;
const now = () => performance.now();
const macrotask = () => new Promise<void>((resolve) => setTimeout(resolve, 0));
const typedArrayByteLength = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(Uint8Array.prototype), 'byteLength')!.get!;
const typedArrayBuffer = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(Uint8Array.prototype), 'buffer')!.get!;
const arrayBufferByteLength = Object.getOwnPropertyDescriptor(ArrayBuffer.prototype, 'byteLength')!.get!;
const memoryBytes = () => Object.values(arenas).reduce((sum, arena) => sum + arena!.memory.buffer.byteLength, 0);

function initialLedger(): Mutable<BrowserSatLedger> {
  return {
    phase: 'load',
    wallMilliseconds: 0,
    phaseMilliseconds: { load: 0, initialize: 0, add: 0, solve: 0, model: 0, proof: 0, release: 0 },
    backendStatus: null,
    proofStatus: 'not-run',
    slices: 0,
    conflictsReserved: 0,
    decisionsReserved: 0,
    clauses: 0,
    literals: 0,
    nativeInputBytes: 0,
    nativeBatchBytes: 0,
    cnfSerializationBytes: 0,
    proofBytes: 0,
    proofCapacityBytes: 0,
    proofInputBytes: 0,
    checkerInputBytes: 0,
    modelValues: 0,
    modelBytes: 0,
    jsBufferBytesPeak: 0,
    wasmMemoryBytes: memoryBytes(),
    maximumWasmMemoryBytes: 2 * MEMORY_BYTES,
    resetBytes: 0,
    resetMilliseconds: 0,
    assetBytes: 0,
  };
}

async function sha256(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest(
    'SHA-256',
    bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer,
  );
  return [...new Uint8Array(digest)].map((value) => value.toString(16).padStart(2, '0')).join('');
}

async function load(role: Role, ledger: Mutable<BrowserSatLedger>, deadline: number): Promise<Compiled> {
  if (compiled[role]) return compiled[role]!;
  const pending = (async () => {
    const pin = assets[`${role}.wasm`];
    if (!pin || !integer(pin.bytes, 1, BROWSER_SAT_LIMITS.assetBytes)) throw new Stop('asset-load');
    const url = role === 'cadical' ? new URL('./wasm/cadical.wasm', import.meta.url) : new URL('./wasm/lrat.wasm', import.meta.url);
    const abort = new AbortController();
    const timer = setTimeout(() => abort.abort(), Math.max(0, deadline - now()));
    let response: Response;
    try {
      response = await fetch(url, { signal: abort.signal });
    } catch (error) {
      clearTimeout(timer);
      if (abort.signal.aborted) throw new Stop('deadline');
      throw error;
    }
    if (!response.ok || !response.body) {
      clearTimeout(timer);
      throw new Stop('asset-load');
    }
    ledger.jsBufferBytesPeak = Math.max(
      ledger.jsBufferBytesPeak,
      ledger.proofInputBytes + ledger.proofCapacityBytes + ledger.cnfSerializationBytes + 2 * pin.bytes,
    );
    const bytes = new Uint8Array(pin.bytes);
    const reader = response.body.getReader();
    let length = 0;
    try {
      while (true) {
        const chunk = await reader.read();
        if (chunk.done) break;
        if (chunk.value.byteLength > bytes.byteLength - length) throw new Stop('asset-load');
        bytes.set(chunk.value, length);
        length += chunk.value.byteLength;
        ledger.assetBytes += chunk.value.byteLength;
      }
    } catch (error) {
      if (abort.signal.aborted) throw new Stop('deadline');
      throw error;
    } finally {
      clearTimeout(timer);
      await reader.cancel();
    }
    if (length !== pin.bytes || (await sha256(bytes)) !== pin.sha256) throw new Stop('asset-load');
    const code = await WebAssembly.compile(bytes);
    const memories = WebAssembly.Module.imports(code).filter((entry) => entry.kind === 'memory');
    if (memories.length !== 1) throw new Stop('asset-load');
    const factory = role === 'cadical' ? (await import('./wasm/cadical.mjs')).default : (await import('./wasm/lrat.mjs')).default;
    return { code, memory: memories[0], factory };
  })();
  compiled[role] = pending;
  try {
    return await pending;
  } catch (error) {
    delete compiled[role];
    throw error;
  }
}

function arenaFor(role: Role, ledger: Mutable<BrowserSatLedger>): Arena {
  const arena = (arenas[role] ??= {
    memory: new WebAssembly.Memory({ initial: INITIAL_BYTES / 65536, maximum: MEMORY_BYTES / 65536 }),
    generation: 0,
  });
  const start = now();
  // Exactly two imported Memory objects survive across requests. A fresh native
  // instance on zeroed storage resets lrat-trim's process globals as well as its
  // allocator. Native release alone would leave a grown linear memory alive.
  new Uint8Array(arena.memory.buffer).fill(0);
  ledger.resetBytes += arena.memory.buffer.byteLength;
  ledger.resetMilliseconds += now() - start;
  arena.generation++;
  return arena;
}

async function instantiate(
  role: Role,
  ledger: Mutable<BrowserSatLedger>,
  phase: (value: BrowserSatPhase) => void,
  deadline: number,
  checkpoint: () => void,
  hooks: (arena: Arena) => Record<string, unknown>,
): Promise<{ native: NativeModule; arena: Arena }> {
  phase('load');
  const module = await load(role, ledger, deadline);
  checkpoint();
  phase('initialize');
  const arena = arenaFor(role, ledger);
  const generation = arena.generation;
  let outputBytes = 0;
  const output = (line: string) => {
    outputBytes += line.length;
    if (outputBytes > BROWSER_SAT_LIMITS.nativeOutputBytes) throw new Stop('engine-fault');
  };
  const native = await module.factory({
    wasmMemory: arena.memory,
    print: output,
    printErr: output,
    ...hooks(arena),
    instantiateWasm(imports: WebAssembly.Imports, receive: (instance: WebAssembly.Instance, code: WebAssembly.Module) => void) {
      if (arena.generation !== generation) throw new Stop('engine-fault');
      // Release builds minify import names. Authenticate the actual one-memory
      // binding instead of assuming the debug spelling env.memory.
      if (imports[module.memory.module]?.[module.memory.name] !== arena.memory) throw new Stop('engine-fault');
      const instance = new WebAssembly.Instance(module.code, imports);
      receive(instance, module.code);
      return instance.exports;
    },
  });
  if (arena.generation !== generation) throw new Stop('engine-fault');
  return { native: native as NativeModule, arena };
}

function frozenCnf(cnf: Cnf | undefined, ledger: Mutable<BrowserSatLedger>, checkpoint: () => void): asserts cnf is Cnf {
  if (
    !cnf ||
    !Object.isFrozen(cnf) ||
    !integer(cnf.variables, 0, BROWSER_SAT_LIMITS.variables) ||
    !Array.isArray(cnf.clauses) ||
    !Object.isFrozen(cnf.clauses) ||
    cnf.clauses.length > BROWSER_SAT_LIMITS.clauses
  )
    throw new Stop('invalid-query');
  for (const clause of cnf.clauses) {
    checkpoint();
    if (!Array.isArray(clause) || !Object.isFrozen(clause)) throw new Stop('invalid-query');
    ledger.clauses++;
    for (const literal of clause) {
      if (typeof literal !== 'number' || !integer(Math.abs(literal), 1, cnf.variables)) throw new Stop('invalid-query');
      if (++ledger.literals > BROWSER_SAT_LIMITS.literals) throw new Stop('cnf-limit');
      if (!(ledger.literals % 1024)) checkpoint();
    }
  }
}

function dimacs(cnf: Cnf, ledger: Mutable<BrowserSatLedger>, checkpoint: () => void): Uint8Array {
  const header = `p cnf ${cnf.variables} ${cnf.clauses.length}\n`;
  let length = header.length;
  for (const clause of cnf.clauses) {
    checkpoint();
    length += 2;
    for (const literal of clause) length += String(literal).length + 1;
    if (length > MAX_CNF_BYTES) throw new Stop('cnf-limit');
  }
  // Reserve before allocation; write short number strings without constructing a
  // second formula-sized JavaScript string or a MEMFS copy.
  const bytes = new Uint8Array(length);
  ledger.jsBufferBytesPeak = Math.max(
    ledger.jsBufferBytesPeak,
    ledger.proofInputBytes + ledger.proofCapacityBytes + length + ledger.nativeBatchBytes,
  );
  let offset = 0;
  const write = (value: string) => {
    for (let i = 0; i < value.length; i++) bytes[offset++] = value.charCodeAt(i);
  };
  write(header);
  for (const clause of cnf.clauses) {
    checkpoint();
    for (const literal of clause) {
      write(String(literal));
      write(' ');
    }
    write('0\n');
  }
  ledger.cnfSerializationBytes = length;
  return bytes;
}

/** Mechanical integer-CNF backend. Only browserSat.ts issues bound receipts. */
export async function runBrowserSatModule(
  cnf: Cnf | undefined,
  supplied: BrowserSatBounds,
  suppliedProof?: Uint8Array,
): Promise<BrowserSatModuleResult> {
  const start = now();
  const ledger = initialLedger();
  const times: Record<BrowserSatPhase, number> = { ...ledger.phaseMilliseconds };
  let phaseStarted = start;
  const phase = (value: BrowserSatPhase) => {
    const end = now();
    times[ledger.phase] += end - phaseStarted;
    phaseStarted = end;
    ledger.phase = value;
  };
  const finish = () =>
    Object.freeze({
      ...ledger,
      wallMilliseconds: now() - start,
      wasmMemoryBytes: memoryBytes(),
      phaseMilliseconds: Object.freeze({ ...times, [ledger.phase]: times[ledger.phase] + now() - phaseStarted }),
    });
  if (active) return Object.freeze({ status: 'inconclusive', reason: 'busy', ledger: finish() });
  // The lock spans asynchronous factories too. Cancellation never races a late
  // instantiation against a reset of the same imported memory.
  active = true;
  let overflow = false;
  type Outcome =
    | { readonly status: 'sat'; readonly values: readonly number[] }
    | { readonly status: 'checked-unsat'; readonly check: BrowserSatProofCheck }
    | { readonly status: 'inconclusive'; readonly reason: BrowserSatStop };
  const execute = async (): Promise<Outcome> => {
    try {
      const bounds = {
        wallMilliseconds: supplied.wallMilliseconds,
        maxSlices: supplied.maxSlices,
        conflictsPerSlice: supplied.conflictsPerSlice,
        decisionsPerSlice: supplied.decisionsPerSlice,
        proofBytes: supplied.proofBytes,
        signal: supplied.signal,
      };
      if (
        !Number.isFinite(bounds.wallMilliseconds) ||
        bounds.wallMilliseconds <= 0 ||
        bounds.wallMilliseconds > BROWSER_SAT_LIMITS.wallMilliseconds ||
        !integer(bounds.maxSlices, 1, BROWSER_SAT_LIMITS.maxSlices) ||
        !integer(bounds.conflictsPerSlice, 1, BROWSER_SAT_LIMITS.conflictsPerSlice) ||
        !integer(bounds.decisionsPerSlice, 1, BROWSER_SAT_LIMITS.decisionsPerSlice) ||
        !integer(bounds.proofBytes, 0, MAX_PROOF_BYTES)
      )
        throw new Stop('invalid-query');
      const deadline = start + bounds.wallMilliseconds;
      const checkpoint = () => {
        if (bounds.signal?.aborted) throw new Stop('aborted');
        if (now() >= deadline) throw new Stop('deadline');
      };
      checkpoint();
      phase('initialize');
      frozenCnf(cnf, ledger, checkpoint);
      const externalProof = suppliedProof !== undefined;
      if (externalProof && !(suppliedProof instanceof Uint8Array)) throw new Stop('invalid-query');
      const externalLength = externalProof ? (typedArrayByteLength.call(suppliedProof) as number) : 0;
      let backingLength = 0;
      if (externalProof) {
        try {
          backingLength = arrayBufferByteLength.call(typedArrayBuffer.call(suppliedProof)) as number;
        } catch {
          throw new Stop('invalid-query');
        }
      }
      if (backingLength > MAX_PROOF_BYTES) throw new Stop('proof-limit');
      if (externalLength > bounds.proofBytes) throw new Stop('proof-limit');
      const proof = new Uint8Array(externalProof ? externalLength : bounds.proofBytes);
      if (suppliedProof !== undefined) proof.set(suppliedProof);
      suppliedProof = undefined;
      ledger.proofCapacityBytes = proof.byteLength;
      ledger.proofInputBytes = backingLength;
      ledger.proofBytes = externalLength;
      ledger.jsBufferBytesPeak = proof.byteLength + backingLength;
      phase(externalProof ? 'proof' : 'add');
      const formula = dimacs(cnf, ledger, checkpoint);
      if (!externalProof) {
        let solverArena: Arena | undefined;
        let solverGeneration = 0;
        const solver = await instantiate('cadical', ledger, phase, deadline, checkpoint, (arena) => {
          solverArena = arena;
          solverGeneration = arena.generation;
          return {
            cnfRead(at: number, count: number, offset: number) {
              checkpoint();
              if (
                arena.generation !== solverGeneration ||
                !integer(at, 0, arena.memory.buffer.byteLength) ||
                !integer(count, 0, arena.memory.buffer.byteLength - at) ||
                !integer(offset, 0, formula.byteLength)
              )
                throw new Stop('engine-fault');
              const length = Math.min(count, formula.byteLength - offset);
              new Uint8Array(arena.memory.buffer, at, length).set(formula.subarray(offset, offset + length));
              ledger.nativeInputBytes += length;
              return length;
            },
            proofWrite(at: number, count: number) {
              if (arena.generation !== solverGeneration) throw new Stop('engine-fault');
              if (!integer(at, 0, arena.memory.buffer.byteLength) || !integer(count, 0, arena.memory.buffer.byteLength - at))
                throw new Stop('engine-fault');
              if (overflow || count > proof.byteLength - ledger.proofBytes) {
                overflow = true;
                return false;
              }
              proof.set(new Uint8Array(arena.memory.buffer, at, count), ledger.proofBytes);
              ledger.proofBytes += count;
              return true;
            },
          };
        });
        const native = solver.native;
        checkpoint();
        phase('initialize');
        if (native._p0_init(cnf.variables, deadline) !== 1) throw new Stop('engine-fault');
        phase('add');
        if (native._p0_load() !== 1) throw new Stop(overflow ? 'proof-limit' : 'engine-fault');
        checkpoint();
        phase('solve');
        let status = 0;
        while (status === 0 && ledger.slices < bounds.maxSlices) {
          checkpoint();
          ledger.slices++;
          ledger.conflictsReserved += bounds.conflictsPerSlice;
          ledger.decisionsReserved += bounds.decisionsPerSlice;
          status = native._p0_solve(bounds.conflictsPerSlice, bounds.decisionsPerSlice, deadline);
          if (status === 0 || status === 10 || status === 20) ledger.backendStatus = status;
          if (overflow) throw new Stop('proof-limit');
          checkpoint();
          if (status !== 0 && status !== 10 && status !== 20) throw new Stop('engine-fault');
          if (status === 0) await macrotask();
        }
        if (status === 0) throw new Stop('limit');
        let values: readonly number[] | undefined;
        if (status === 10) {
          phase('model');
          ledger.modelBytes = 32 + cnf.variables * 8;
          ledger.jsBufferBytesPeak = Math.max(ledger.jsBufferBytesPeak, proof.byteLength + formula.byteLength + ledger.modelBytes);
          const model = new Array<number>(cnf.variables);
          for (let variable = 1; variable <= cnf.variables; variable++) {
            if (!(variable % 1024)) checkpoint();
            const value = native._p0_value(variable);
            if (value !== variable && value !== -variable) throw new Stop('engine-fault');
            model[variable - 1] = value;
            ledger.modelValues++;
          }
          values = Object.freeze(model);
        }
        phase('release');
        if (native._p0_finish() !== 1 || overflow) throw new Stop(overflow ? 'proof-limit' : 'engine-fault');
        native._p0_release();
        // Invalidate the proof callback before the next instance can reset storage.
        if (solverArena) solverArena.generation++;
        checkpoint();
        if (values) return { status: 'sat', values };
      }

      phase('proof');
      ledger.proofStatus = 'rejected';
      const completeProof = proof.subarray(0, ledger.proofBytes);
      const checker = await instantiate('lrat', ledger, phase, deadline, checkpoint, (arena) => {
        const generation = arena.generation;
        return {
          inputRead(input: number, at: number, count: number, offset: number) {
            checkpoint();
            if (arena.generation !== generation || (input !== 0 && input !== 1)) throw new Stop('engine-fault');
            const bytes = input === 0 ? formula : completeProof;
            if (
              !integer(at, 0, arena.memory.buffer.byteLength) ||
              !integer(count, 0, arena.memory.buffer.byteLength - at) ||
              !integer(offset, 0, bytes.byteLength)
            )
              throw new Stop('engine-fault');
            const length = Math.min(count, bytes.byteLength - offset);
            new Uint8Array(arena.memory.buffer, at, length).set(bytes.subarray(offset, offset + length));
            ledger.checkerInputBytes += length;
            return length;
          },
        };
      });
      checkpoint();
      phase('proof');
      const verified = checker.native._p0_check();
      checker.arena.generation++;
      checkpoint();
      if (verified !== 20) throw new Stop('proof-rejected');
      ledger.proofStatus = 'verified';
      ledger.jsBufferBytesPeak = Math.max(
        ledger.jsBufferBytesPeak,
        ledger.proofInputBytes +
          proof.byteLength +
          formula.byteLength +
          ledger.nativeBatchBytes +
          Math.max(formula.byteLength, completeProof.byteLength),
      );
      const cnfSha256 = await sha256(formula);
      const proofSha256 = await sha256(completeProof);
      checkpoint();
      const check: BrowserSatProofCheck = Object.freeze({
        solverSource: externalProof ? null : CADICAL_WASM.source,
        solverWasm: externalProof ? null : assets['cadical.wasm'].sha256,
        checkerSource: LRAT_WASM.source,
        checkerWasm: assets['lrat.wasm'].sha256,
        cnfSha256,
        proofSha256,
        cnfBytes: formula.byteLength,
        proofBytes: completeProof.byteLength,
        format: externalProof ? 'lrat' : 'binary-lrat',
        checkedEmptyClauseExit: 20,
      });
      return { status: 'checked-unsat', check };
    } catch (error) {
      // A trap/aborted runtime is never called again. The next query instantiates
      // fresh process state on the same bounded arena, after this promise settles.
      const reason = overflow
        ? 'proof-limit'
        : error instanceof Stop
          ? error.reason
          : ledger.phase === 'load'
            ? 'asset-load'
            : 'engine-fault';
      return { status: 'inconclusive', reason };
    } finally {
      phase('release');
      for (const arena of Object.values(arenas)) arena!.generation++;
      active = false;
    }
  };
  const result = await execute();
  return Object.freeze({ ...result, ledger: finish() });
}
