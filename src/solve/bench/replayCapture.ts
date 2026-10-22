/** Opt-in offline certificates. Digests detect changes; trusted local adapters remain the authority. */
import { createHash } from 'node:crypto';
import { serialize, deserialize } from 'node:v8';
import type { CompetitionPool } from '../claim/competition';
import { hasSnapshotIdentity, immutable, stableKey } from '../claim/identity';
import { replay, searchLimits } from '../claim/replay';
import type { ApplicationStore, Candidate, ProofContext, ProofSnapshot, ReplayedProof, SearchLimits } from '../claim/types';
import type { SchoolRenderPlan } from '../claim/schoolRenderPlanTypes';
import { SECTION_RULES } from '../sections/registry';
import { SECTION_AUTHORITY } from '../rules/sectionSources';
import { sectionGoalPolicy } from '../sections/goalPolicy';
import { prepareSectionSource } from '../sections/prepare';
import type { SolveInput } from '../types';

export const CAPTURE_LIMITS = Object.freeze({ bytes: 64 * 1024 * 1024, nodes: 1_000_000, certificates: 32 });
export interface CaptureCodeIdentity {
  readonly revision: string;
  readonly sourceDigest: string;
  readonly node: string;
  readonly v8: string;
}
export interface CaptureSource {
  readonly task: string;
  readonly method: 'synthetic' | 'traces';
  readonly taskDigest: string;
  readonly kind: 'section' | 'section-kind';
  readonly input: SolveInput;
}
interface Certificate {
  readonly plan: string;
  readonly snapshot: ProofSnapshot;
  readonly candidate: Candidate;
  readonly store: ApplicationStore;
  readonly proof: ReplayedProof;
  readonly renderPlan: SchoolRenderPlan;
  readonly limits: SearchLimits;
  readonly context: ProofContext;
  readonly policy: string;
}
export interface ReplayCapture {
  readonly schema: 'original-section-certificates-v1';
  readonly scope: 'observed-retained-prefix';
  readonly adapter: 'section-v1';
  readonly code: CaptureCodeIdentity;
  readonly source: CaptureSource;
  readonly registry: readonly unknown[];
  readonly observed: { readonly pools: number; readonly retained: number; readonly captured: number };
  readonly certificates: readonly Certificate[];
}
const decodedCaptures = new WeakSet<ReplayCapture>();
const digest = (data: Uint8Array) => createHash('sha256').update(data).digest('hex');
export const captureDataDigest = (data: unknown): string => createHash('sha256').update(stableKey(data)).digest('hex');
function sourceAdmission(source: CaptureSource) {
  requireCondition(source.input.method === source.method, 'Source method mismatch');
  const admitted = prepareSectionSource(source.input, source.kind);
  requireCondition(admitted.status === 'ready', 'Unsupported original section request');
  return admitted;
}
const registry = () =>
  SECTION_RULES.map(({ id, revision, cost, family, chapter, print }) => ({ id, revision, cost, family, chapter, print }));
function requireCondition(value: unknown, message: string): asserts value {
  if (!value) throw Error(message);
}

/** Bound expanded data before copying/encoding and after V8 decoding; the byte envelope bounds decoder input. */
function boundData(value: unknown): void {
  const active = new WeakSet<object>();
  let bytes = 0,
    nodes = 0;
  function visit(item: unknown, depth: number): void {
    requireCondition(depth < 256, 'Capture nesting limit');
    requireCondition(++nodes <= CAPTURE_LIMITS.nodes, 'Capture node limit');
    requireCondition(!['function', 'symbol'].includes(typeof item), 'Capture requires plain data');
    if (item && typeof item === 'object') {
      requireCondition(!active.has(item), 'Capture cyclic data');
      const array = Array.isArray(item),
        proto = Object.getPrototypeOf(item);
      requireCondition(array ? proto === Array.prototype : proto === Object.prototype || proto === null, 'Capture requires plain data');
      if (array) {
        requireCondition(item.length <= CAPTURE_LIMITS.nodes, 'Capture array limit');
        const keys = Object.keys(item);
        requireCondition(
          keys.length === item.length && keys.every((key, index) => key === String(index)),
          'Capture requires dense arrays without extra properties',
        );
      }
      active.add(item);
      bytes += 16;
      for (const [key, child] of Object.entries(item)) {
        bytes += key.length * 2 + 16;
        visit(child, depth + 1);
      }
      active.delete(item);
    } else {
      requireCondition(typeof item !== 'number' || Number.isFinite(item), 'Capture requires finite numbers');
      bytes += typeof item === 'string' ? item.length * 2 + 16 : typeof item === 'bigint' ? item.toString().length + 16 : 16;
    }
    requireCondition(bytes <= CAPTURE_LIMITS.bytes, 'Capture byte limit');
  }
  // Charge every expanded occurrence, including aliases: stableKey also expands their representation.
  visit(value, 0);
}

/** Capture only a declared prefix of trusted observed pools; never claim closure or pool completeness. */
export function captureOriginalSections(
  pools: readonly CompetitionPool[],
  code: CaptureCodeIdentity,
  source: CaptureSource,
  maximum = 1,
): ReplayCapture {
  requireCondition(
    Number.isSafeInteger(maximum) && maximum > 0 && maximum <= CAPTURE_LIMITS.certificates,
    'Invalid capture certificate limit',
  );
  const admitted = sourceAdmission(source);
  const certificates: Certificate[] = [];
  let retained = 0;
  for (const pool of pools) {
    requireCondition(pool.authority === SECTION_AUTHORITY, 'Unsupported source authority');
    requireCondition(
      pool.registry.length === SECTION_RULES.length && pool.registry.every((rule, index) => rule === SECTION_RULES[index]),
      'Unsupported rule registry',
    );
    retained += pool.candidates.length;
    for (const entry of pool.candidates) {
      if (certificates.length === maximum) continue;
      const { plan, candidate, store, proof, renderPlan, limits } = entry;
      const policy = sectionGoalPolicy(plan.snapshot, pool.context);
      requireCondition(plan.goalPolicy.id === policy.id, 'Unsupported goal policy');
      requireCondition(stableKey(proof.context) === stableKey(pool.context), 'Original proof context mismatch');
      requireCondition(
        stableKey(plan.snapshot.admission) === stableKey(admitted.base.admission) && plan.snapshot.section?.kind === source.kind,
        'Original source admission mismatch',
      );
      requireCondition(stableKey(pool.context) === stableKey(admitted.context), 'Original request context mismatch');
      certificates.push({
        plan: plan.id,
        snapshot: plan.snapshot,
        candidate,
        store,
        proof,
        renderPlan,
        limits,
        context: pool.context,
        policy: policy.id,
      });
    }
  }
  requireCondition(certificates.length > 0, 'No supported retained certificate observed');
  const result: ReplayCapture = {
    schema: 'original-section-certificates-v1',
    scope: 'observed-retained-prefix',
    adapter: 'section-v1',
    code,
    source,
    registry: registry(),
    observed: { pools: pools.length, retained, captured: certificates.length },
    certificates,
  };
  boundData(result);
  return immutable(result);
}

/** The CLI retains only the requested prefix while later competition observations contribute counts. */
export function createSectionCaptureObserver(code: CaptureCodeIdentity, source: CaptureSource, maximum = 1) {
  requireCondition(
    Number.isSafeInteger(maximum) && maximum > 0 && maximum <= CAPTURE_LIMITS.certificates,
    'Invalid capture certificate limit',
  );
  let first: ReplayCapture | undefined,
    pools = 0,
    retained = 0;
  const certificates: Certificate[] = [];
  return {
    observe(pool: CompetitionPool) {
      pools++;
      retained += pool.candidates.length;
      if (certificates.length < maximum && pool.candidates.length) {
        const part = captureOriginalSections([pool], code, source, maximum - certificates.length);
        first ??= part;
        certificates.push(...part.certificates);
      }
    },
    finish(): ReplayCapture {
      requireCondition(first, 'No supported retained certificate observed');
      const result = { ...first, observed: { pools, retained, captured: certificates.length }, certificates };
      boundData(result);
      return immutable(result);
    },
  };
}

export function encodeReplayCapture(capture: ReplayCapture): Uint8Array {
  boundData(capture);
  const payload = serialize(capture);
  requireCondition(payload.byteLength <= CAPTURE_LIMITS.bytes, 'Capture byte limit');
  // Fixed ASCII header is checked before the V8 decoder is allowed to allocate objects.
  return Buffer.concat([Buffer.from(`section-capture-v1:${digest(payload)}\n`), payload]);
}

export function decodeReplayCapture(bytes: Uint8Array, expectedCode: CaptureCodeIdentity, expectedSource: CaptureSource): ReplayCapture {
  requireCondition(bytes.byteLength <= CAPTURE_LIMITS.bytes + 84, 'Capture byte limit');
  const buffer = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength),
    newline = buffer.indexOf(10);
  requireCondition(newline === 83, 'Invalid capture header');
  const payload = buffer.subarray(newline + 1);
  requireCondition(buffer.subarray(0, newline).toString('ascii') === `section-capture-v1:${digest(payload)}`, 'Capture integrity mismatch');
  const data = deserialize(payload) as ReplayCapture;
  boundData(data);
  requireCondition(
    data.schema === 'original-section-certificates-v1' && data.scope === 'observed-retained-prefix' && data.adapter === 'section-v1',
    'Unsupported capture schema or adapter',
  );
  requireCondition(stableKey(data.code) === stableKey(expectedCode), 'Capture code identity mismatch');
  requireCondition(stableKey(data.source) === stableKey(expectedSource), 'Capture source identity mismatch');
  requireCondition(stableKey(data.registry) === stableKey(registry()), 'Capture registry mismatch');
  requireCondition(
    Array.isArray(data.certificates) && data.certificates.length > 0 && data.certificates.length <= CAPTURE_LIMITS.certificates,
    'Invalid certificate count',
  );
  requireCondition(
    data.observed.captured === data.certificates.length &&
      Number.isSafeInteger(data.observed.retained) &&
      data.observed.retained >= data.observed.captured &&
      Number.isSafeInteger(data.observed.pools) &&
      data.observed.pools > 0,
    'Invalid observed prefix accounting',
  );
  // Retain the original id. freezeSnapshot({...snapshot}) would hash the old id into a different identity.
  const capture = immutable(data);
  const admitted = sourceAdmission(expectedSource);
  for (const entry of capture.certificates) {
    requireCondition(hasSnapshotIdentity(entry.snapshot), 'Stale original snapshot identity');
    requireCondition(
      stableKey(entry.snapshot.admission) === stableKey(admitted.base.admission) && entry.snapshot.section?.kind === expectedSource.kind,
      'Original source admission mismatch',
    );
    requireCondition(stableKey(entry.context) === stableKey(admitted.context), 'Original request context mismatch');
    requireCondition(entry.context.method === expectedSource.method, 'Capture method context mismatch');
    requireCondition(stableKey(entry.context) === stableKey(entry.proof.context), 'Capture proof context mismatch');
    requireCondition(sectionGoalPolicy(entry.snapshot, entry.context).id === entry.policy, 'Capture goal policy mismatch');
    requireCondition(stableKey(searchLimits(entry.limits)) === stableKey(entry.limits), 'Invalid allocated limits');
  }
  decodedCaptures.add(capture);
  return capture;
}

/** No search-session cache, new candidates or reconstructed snapshots enter this boundary. */
export function replayOriginalCapture(capture: ReplayCapture): readonly ReplayedProof[] {
  requireCondition(decodedCaptures.has(capture), 'Capture requires trusted code/source decoding');
  return capture.certificates.map((entry) => {
    const checked = replay(entry.snapshot, entry.candidate, entry.store, SECTION_RULES, entry.limits, SECTION_AUTHORITY, {
      context: entry.context,
      goalPolicy: sectionGoalPolicy(entry.snapshot, entry.context),
    });
    requireCondition(checked.ok, checked.ok ? '' : checked.error);
    requireCondition(stableKey(checked.proof) === stableKey(entry.proof), 'Original observed proof mismatch');
    return checked.proof;
  });
}
