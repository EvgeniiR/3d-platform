/** Engineering-only Node adapter. Production workers consume the same pure encoder through WASM. */
import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, statSync, writeFileSync, writeSync } from 'node:fs';
import { join } from 'node:path';
import {
  resourceClosureDecisionView,
  serializeResourceClosureDecision,
  parseResourceClosureDimacsResult,
  type ResourceClosureDecision,
  type ResourceClosureDecisionBinding,
  type ResourceClosureSatModel,
} from '../claim/resourceClosureEncoding';

const RESOURCE_CADICAL_PIN = Object.freeze({
  version: '2.1.3',
  revision: 'f13d74439a5b5c963ac5b02d05ce93a8098018b8',
  sha256: '860cb0ce6522f63431d40567ae40c4aeccd7908cb60fed8d7d3eeb5140111150',
});
export const RESOURCE_CLI_LIMITS = Object.freeze({
  calls: 5,
  wallMs: 30_000,
  callMs: 2_000,
  solverMs: 10_000,
  cleanupMs: 2_000,
  childBytes: 512 * 1024 * 1024,
  aggregateRssBytes: 1024 * 1024 * 1024,
  stdoutBytes: 2 * 1024 * 1024,
  stderrBytes: 128 * 1024,
  cnfProofBytes: 32 * 1024 * 1024,
});
export type ResourceCliLimits = { readonly [K in keyof typeof RESOURCE_CLI_LIMITS]: number };
interface ResourceCliLedger {
  readonly calls: number;
  readonly solverMs: number;
  readonly stdoutBytes: number;
  readonly stderrBytes: number;
  readonly cnfProofBytes: number;
  readonly peakSampledRss: number;
}
interface ResourceCliChild {
  readonly pid: number | null;
  /** Only the child's close event confirms local cleanup; a kill request or timeout does not. */
  readonly cleanupVerified: boolean;
}
export interface ResourceCliTranscript {
  readonly binding: ResourceClosureDecisionBinding;
  readonly stdout: string;
  readonly exitCode: number | null;
  readonly signal: string | null;
  readonly guardFailure?: string;
  readonly child?: ResourceCliChild;
}
export type ResourceCliInterpretation =
  | { readonly status: 'sat'; readonly model: ResourceClosureSatModel }
  | { readonly status: 'backend-unsat'; readonly binding: ResourceClosureDecisionBinding }
  | { readonly status: 'inconclusive'; readonly binding: ResourceClosureDecisionBinding; readonly reason: string };

/** This accepts an untrusted transcript, not a proof receipt or a lower-bound certificate. */
export function interpretResourceCliTranscript(
  decision: ResourceClosureDecision,
  transcript: ResourceCliTranscript,
): ResourceCliInterpretation {
  const { binding } = resourceClosureDecisionView(decision);
  if (transcript.binding !== binding) return Object.freeze({ status: 'inconclusive', binding, reason: 'backend:foreign-query' });
  if (transcript.child?.cleanupVerified === false)
    return Object.freeze({ status: 'inconclusive', binding, reason: 'backend:cleanup-unverified' });
  if (transcript.guardFailure || transcript.signal || transcript.exitCode === null)
    return Object.freeze({ status: 'inconclusive', binding, reason: transcript.guardFailure ?? `backend:signal:${transcript.signal}` });
  return parseResourceClosureDimacsResult(decision, transcript.stdout, transcript.exitCode);
}
interface ResourceCliArtifacts {
  readonly cnf: { readonly path: string; readonly bytes: number; readonly sha256: string };
  readonly proof?: {
    readonly path: string;
    readonly bytes: number;
    readonly sha256: string;
    readonly format: 'LRAT';
    readonly validation: 'not-performed';
  };
  readonly stdout: string;
  readonly stderr: string;
  readonly record: string;
}
type ResourceCliResult = ResourceCliInterpretation & {
  readonly ledger: ResourceCliLedger;
  readonly artifacts?: ResourceCliArtifacts;
  readonly child?: ResourceCliChild;
  readonly timing: {
    readonly setupMs: number;
    readonly solveMs: number;
    readonly artifactMs: number;
    readonly parseMs: number;
    readonly totalMs: number;
  };
  readonly proofCheck: 'not-performed';
  readonly nativeCheck: 'not-performed';
};
export interface ResourceClosureCliBackend {
  /** One runner owns cumulative limits; replacing it is not permission to restart a frozen run. */
  run(decision: ResourceClosureDecision, signal?: AbortSignal): Promise<ResourceCliResult>;
  ledger(): ResourceCliLedger;
}
const natural = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
const sha = (value: string | Uint8Array) => createHash('sha256').update(value).digest('hex');
function writeAll(fd: number, chunk: Buffer): void {
  let offset = 0;
  while (offset < chunk.length) offset += writeSync(fd, chunk, offset, chunk.length - offset);
}
function pinnedBinary(path: string): void {
  const info = statSync(path);
  if (!info.isFile() || info.size > 32 * 1024 * 1024 || sha(readFileSync(path)) !== RESOURCE_CADICAL_PIN.sha256)
    throw Error('Unpinned resource backend');
}
function sampledRss(pid: number): number {
  try {
    const match = /^VmRSS:\s+(\d+)\s+kB$/m.exec(readFileSync(`/proc/${pid}/status`, 'utf8'));
    return match ? Number(match[1]) * 1024 : 0;
  } catch {
    return 0;
  }
}

/**
 * Fixed pinned CLI and bounded artifacts only. Independent proof checking is deliberately a
 * separately owned approved checker entry; no digest or callback supplied here can certify LB.
 */
export function createResourceClosureCliBackend(options: {
  readonly binary: string;
  readonly directory: string;
  readonly deadline?: number;
  readonly limits?: Partial<ResourceCliLimits>;
}): ResourceClosureCliBackend {
  const limits = Object.freeze({ ...RESOURCE_CLI_LIMITS, ...options.limits });
  for (const key of Object.keys(limits) as (keyof ResourceCliLimits)[])
    if (!Object.hasOwn(RESOURCE_CLI_LIMITS, key) || !natural(limits[key]) || limits[key] > RESOURCE_CLI_LIMITS[key])
      throw Error('Invalid CLI resource capacity');
  if (!options.binary || !options.directory || (options.deadline !== undefined && !Number.isFinite(options.deadline)))
    throw Error('Invalid resource CLI configuration');
  const binary = options.binary,
    directory = options.directory,
    deadline = Math.min(options.deadline ?? Infinity, performance.now() + limits.wallMs);
  const spent = { calls: 0, solverMs: 0, stdoutBytes: 0, stderrBytes: 0, cnfProofBytes: 0, peakSampledRss: 0 };
  let active = false,
    stopped: string | undefined;
  const ledger = (): ResourceCliLedger => Object.freeze({ ...spent });
  const runner: ResourceClosureCliBackend = Object.freeze({
    ledger,
    async run(decision: ResourceClosureDecision, signal?: AbortSignal): Promise<ResourceCliResult> {
      const { binding } = resourceClosureDecisionView(decision),
        started = performance.now();
      let setupMs = 0,
        solveMs = 0,
        artifactMs = 0,
        parseMs = 0,
        artifacts: ResourceCliArtifacts | undefined,
        child: ResourceCliChild | undefined;
      const result = (value: ResourceCliInterpretation): ResourceCliResult =>
        Object.freeze({
          ...value,
          ledger: ledger(),
          artifacts,
          ...(child ? { child } : {}),
          timing: Object.freeze({ setupMs, solveMs, artifactMs, parseMs, totalMs: performance.now() - started }),
          proofCheck: 'not-performed',
          nativeCheck: 'not-performed',
        });
      const unknown = (reason: string): ResourceCliResult => {
        if (!setupMs && !solveMs) setupMs = performance.now() - started;
        return result(Object.freeze({ status: 'inconclusive', binding, reason }));
      };
      if (active) return unknown('backend:concurrent-call');
      if (stopped) return unknown(`backend:stopped:${stopped}`);
      if (signal?.aborted) return unknown('backend:cancelled');
      if (performance.now() >= deadline || spent.calls >= limits.calls || spent.solverMs >= limits.solverMs)
        return unknown('backend:run-capacity');
      active = true;
      let stdoutFd: number | undefined, stderrFd: number | undefined;
      try {
        if (process.platform !== 'linux' || !existsSync('/usr/bin/prlimit')) throw Error('A capped Linux engineering adapter is required');
        spent.peakSampledRss = Math.max(spent.peakSampledRss, process.memoryUsage().rss);
        if (spent.peakSampledRss > limits.aggregateRssBytes) throw Error('Resource aggregate memory capacity');
        pinnedBinary(binary);
        const serialized = serializeResourceClosureDecision(decision);
        if (serialized.status !== 'serialized') {
          stopped = serialized.reason;
          return unknown(serialized.reason);
        }
        const cnfBytes = Buffer.byteLength(serialized.dimacs, 'utf8');
        if (cnfBytes >= limits.cnfProofBytes - spent.cnfProofBytes) {
          stopped = 'cnf-proof-bytes';
          return unknown('backend:cnf-proof-capacity');
        }
        let timeout = Math.floor(Math.min(limits.callMs, limits.solverMs - spent.solverMs, deadline - performance.now()));
        if (timeout <= 0) return unknown('backend:deadline');
        mkdirSync(directory, { recursive: true });
        const prefix = join(directory, `query-${String(spent.calls + 1).padStart(3, '0')}`);
        const cnfPath = `${prefix}.cnf`,
          proofPath = `${prefix}.lrat`,
          stdoutPath = `${prefix}.stdout`,
          stderrPath = `${prefix}.stderr`,
          recordPath = `${prefix}.json`;
        spent.cnfProofBytes += cnfBytes;
        writeFileSync(cnfPath, serialized.dimacs, { flag: 'wx' });
        const cnfArtifact = Object.freeze({ path: cnfPath, bytes: cnfBytes, sha256: sha(serialized.dimacs) });
        artifacts = Object.freeze({ cnf: cnfArtifact, stdout: stdoutPath, stderr: stderrPath, record: recordPath });
        closeSync(openSync(proofPath, 'wx'));
        stdoutFd = openSync(stdoutPath, 'wx');
        stderrFd = openSync(stderrPath, 'wx');
        const proofCapacity = limits.cnfProofBytes - spent.cnfProofBytes;
        timeout = Math.floor(Math.min(limits.callMs, limits.solverMs - spent.solverMs, deadline - performance.now()));
        if (timeout <= 0) throw Error('Resource deadline before solve');
        setupMs = performance.now() - started;
        spent.calls++;
        const solveStarted = performance.now(),
          stdoutChunks: Buffer[] = [];
        const transcript = await new Promise<ResourceCliTranscript>((resolve) => {
          let guardFailure: string | undefined,
            done = false;
          const processChild = spawn(
            '/usr/bin/prlimit',
            [
              `--as=${limits.childBytes}`,
              `--cpu=${Math.max(1, Math.ceil(timeout / 1000))}`,
              `--fsize=${proofCapacity}`,
              '--',
              binary,
              '-q',
              '--lrat=1',
              '--binary=0',
              '--checkproof=3',
              cnfPath,
              proofPath,
            ],
            { stdio: ['ignore', 'pipe', 'pipe'], detached: true },
          );
          let cleanup: ReturnType<typeof setTimeout> | undefined;
          const kill = (reason: string) => {
            guardFailure ??= reason;
            if (processChild.pid) {
              try {
                process.kill(-processChild.pid, 'SIGKILL');
              } catch {
                /* Exit and group kill may race. */
              }
            }
            cleanup ??= setTimeout(() => finish(null, 'cleanup-incomplete', false), limits.cleanupMs);
          };
          const finish = (exitCode: number | null, childSignal: string | null, cleanupVerified: boolean) => {
            if (done) return;
            done = true;
            child = Object.freeze({ pid: processChild.pid ?? null, cleanupVerified });
            if (!cleanupVerified) stopped = 'cleanup-unverified';
            clearTimeout(timer);
            clearInterval(rss);
            if (cleanup) clearTimeout(cleanup);
            signal?.removeEventListener('abort', abort);
            resolve({
              binding,
              stdout: Buffer.concat(stdoutChunks).toString('utf8'),
              exitCode,
              signal: childSignal,
              child,
              ...(guardFailure ? { guardFailure } : {}),
            });
          };
          const abort = () => kill('backend:cancelled');
          const timer = setTimeout(() => kill('backend:timeout'), timeout);
          const rss = setInterval(() => {
            const measured = process.memoryUsage().rss + (processChild.pid ? sampledRss(processChild.pid) : 0);
            spent.peakSampledRss = Math.max(spent.peakSampledRss, measured);
            if (measured > limits.aggregateRssBytes) kill('backend:aggregate-memory');
          }, 25);
          signal?.addEventListener('abort', abort, { once: true });
          processChild.stdout.on('data', (chunk: Buffer) => {
            if (done || guardFailure) return;
            if (chunk.length > limits.stdoutBytes - spent.stdoutBytes) {
              kill('backend:stdout-capacity');
              return;
            }
            try {
              spent.stdoutBytes += chunk.length;
              writeAll(stdoutFd!, chunk);
              stdoutChunks.push(chunk);
            } catch {
              kill('backend:stdout-write');
            }
          });
          processChild.stderr.on('data', (chunk: Buffer) => {
            if (done || guardFailure) return;
            if (chunk.length > limits.stderrBytes - spent.stderrBytes) {
              kill('backend:stderr-capacity');
              return;
            }
            try {
              spent.stderrBytes += chunk.length;
              writeAll(stderrFd!, chunk);
            } catch {
              kill('backend:stderr-write');
            }
          });
          processChild.once('error', () => kill('backend:spawn-error'));
          processChild.once('close', (code, childSignal) => finish(code, childSignal, true));
          if (signal?.aborted) abort();
        });
        solveMs = performance.now() - solveStarted;
        spent.solverMs += solveMs;
        if (stdoutFd !== undefined) {
          const fd = stdoutFd;
          stdoutFd = undefined;
          closeSync(fd);
        }
        if (stderrFd !== undefined) {
          const fd = stderrFd;
          stderrFd = undefined;
          closeSync(fd);
        }
        const artifactStarted = performance.now();
        pinnedBinary(binary);
        const proofInfo = statSync(proofPath);
        if (!proofInfo.isFile() || proofInfo.size > proofCapacity) throw Error('Resource proof artifact capacity');
        spent.cnfProofBytes += proofInfo.size;
        artifacts = Object.freeze({
          cnf: cnfArtifact,
          ...(proofInfo.size
            ? {
                proof: Object.freeze({
                  path: proofPath,
                  bytes: proofInfo.size,
                  sha256: sha(readFileSync(proofPath)),
                  format: 'LRAT' as const,
                  validation: 'not-performed' as const,
                }),
              }
            : {}),
          stdout: stdoutPath,
          stderr: stderrPath,
          record: recordPath,
        });
        artifactMs = performance.now() - artifactStarted;
        spent.peakSampledRss = Math.max(spent.peakSampledRss, process.memoryUsage().rss);
        if (spent.peakSampledRss > limits.aggregateRssBytes) throw Error('Resource aggregate memory capacity');
        if (performance.now() >= deadline || signal?.aborted)
          throw Error(signal?.aborted ? 'Resource cancelled' : 'Resource deadline after solve');
        const parseStarted = performance.now();
        const interpreted = interpretResourceCliTranscript(decision, transcript);
        parseMs = performance.now() - parseStarted;
        if (performance.now() >= deadline || signal?.aborted)
          throw Error(signal?.aborted ? 'Resource cancelled during parse' : 'Resource deadline after parse');
        if (interpreted.status === 'inconclusive') stopped = interpreted.reason;
        const completed = result(interpreted);
        // Keep exact artifacts and audit pins; do not duplicate the potentially large source key in logs.
        writeFileSync(
          recordPath,
          JSON.stringify(
            {
              query: { ...binding, problemIdentity: sha(binding.problemIdentity) },
              problemIdentityEncoding: 'sha256-of-exact-core-identity',
              solver: RESOURCE_CADICAL_PIN,
              status: completed.status,
              ledger: completed.ledger,
              timing: completed.timing,
              artifacts,
              proofCheck: 'not-performed',
              nativeCheck: 'not-performed',
              exitCode: transcript.exitCode,
              signal: transcript.signal,
              guardFailure: transcript.guardFailure,
              child,
            },
            null,
            2,
          ),
          { flag: 'wx' },
        );
        return completed;
      } catch (error) {
        stopped = error instanceof Error ? error.message : String(error);
        setupMs ||= performance.now() - started;
        const incomplete = unknown(`backend:${stopped}`);
        if (artifacts && !existsSync(artifacts.record)) {
          try {
            writeFileSync(
              artifacts.record,
              JSON.stringify(
                {
                  status: 'inconclusive',
                  reason: stopped,
                  solver: RESOURCE_CADICAL_PIN,
                  query: { ...binding, problemIdentity: sha(binding.problemIdentity) },
                  ledger: incomplete.ledger,
                  timing: incomplete.timing,
                  artifacts,
                  child,
                  proofCheck: 'not-performed',
                  nativeCheck: 'not-performed',
                },
                null,
                2,
              ),
              { flag: 'wx' },
            );
          } catch {
            /* Partial files remain evidence; failure never becomes a bound receipt. */
          }
        }
        return incomplete;
      } finally {
        for (const fd of [stdoutFd, stderrFd])
          if (fd !== undefined) {
            try {
              closeSync(fd);
            } catch {
              stopped ??= 'artifact-close';
            }
          }
        active = false;
      }
    },
  });
  return runner;
}
