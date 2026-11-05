/** Small injected rule graphs isolate proof bookkeeping from the geometric rule registry. */
import { parseExact } from '../../math/parse';
import { renderSemanticProof } from './semanticPublication';
import { v3int } from '../../math/vec3';
import { applicationId, factKey, freezeSnapshot, stableKey } from './identity';
import type {
  Application,
  ApplicationStore,
  Candidate,
  Claim,
  EvidenceRef,
  PointRecord,
  ProofSnapshot,
  RuleBinding,
  RuleSpec,
  SourceAuthority,
} from './types';

export const q = parseExact;
export const fixed = (x: number, y: number, z: number): PointRecord => ({
  origin: 'given',
  definition: { kind: 'fixed', position: v3int(x, y, z) },
});
export const R: Claim = { kind: 'length-sq', segment: ['A', 'B'], value: q('1') };
export const X: Claim = { kind: 'length-sq', segment: ['A', 'C'], value: q('1') };
export const Y: Claim = { kind: 'length-sq', segment: ['A', 'D'], value: q('1') };
export const SHARED: Claim = { kind: 'length-sq', segment: ['B', 'C'], value: q('2') };
export const GOAL: Claim = { kind: 'distance-sq', point: 'D', plane: 'base', value: q('1') };
export function world(): ProofSnapshot {
  return freezeSnapshot({
    points: { A: fixed(0, 0, 0), B: fixed(1, 0, 0), C: fixed(0, 1, 0), D: fixed(0, 0, 1) },
    planes: { base: { triple: ['A', 'B', 'C'] } },
    sources: { edge: { claim: R, origin: { kind: 'template', clause: 'stated-edge' } } },
    reservedNames: [],
  });
}
export function graphRule(
  binding: RuleBinding,
  premises: readonly Claim[],
  outputs: readonly Claim[],
  cost = 0,
  print: RuleSpec['print'] = 'inline',
): RuleSpec {
  const keys = premises.map(factKey);
  return {
    id: binding.kind,
    revision: 1,
    theorem: {
      forwardFacts: true,
      reads: [...new Set(premises.map((claim) => claim.kind))],
      outputKinds: [...new Set(outputs.map((claim) => claim.kind))],
      outputs: (actual) => (stableKey(actual) === stableKey(binding) ? outputs : undefined),
    },
    family: 'definition',
    chapter: 'foundations',
    cost,
    print,
    *propose(view) {
      if (!view.spend()) return;
      if (keys.every((key) => view.facts.some((fact) => fact.key === key))) yield { binding, premises: keys };
    },
    check(_snapshot, actual, inputs) {
      return stableKey(actual) === stableKey(binding) && stableKey(inputs.map(factKey)) === stableKey(keys)
        ? { outputs, introduces: [] }
        : null;
    },
  };
}
export const source = () => graphRule({ kind: 'source.admit', source: 'edge' }, [], [R]);
export function application(
  snapshot: ProofSnapshot,
  binding: RuleBinding,
  premises: readonly EvidenceRef[],
  outputs: readonly Claim[],
  introduces: readonly string[] = [],
  /** The rule's registered revision; a rule revised since its first version replays only under it. */
  revision = 1,
): Application {
  const payload = { snapshot: snapshot.id, rule: binding.kind, revision, binding, premises, outputs, introduces };
  return { ...payload, id: applicationId(payload) };
}
export function ref(app: Application, output = 0): EvidenceRef {
  return { app: app.id, output, fact: factKey(app.outputs[output]) };
}
export function candidate(apps: readonly Application[], root = apps.at(-1)!): { candidate: Candidate; store: ApplicationStore } {
  return {
    candidate: { root: ref(root), applications: apps.map((app) => app.id) },
    store: Object.fromEntries(apps.map((app) => [app.id, app])),
  };
}

/** Explicit authority for the four fixed points in the handcrafted bookkeeping fixtures. */
export const fixtureAuthority: SourceAuthority = {
  validate(snapshot) {
    const points = world().points;
    return Object.entries(snapshot.points).every(
      ([id, record]) => record.origin !== 'given' || (points[id] && stableKey(record.definition) === stableKey(points[id].definition)),
    );
  },
};

/** `renderProof` with the checked semantic explanation that ordinary publication requires (the fixtures' rules are real ones). */
export const semanticRender = (...args: Parameters<typeof renderSemanticProof>) => renderSemanticProof(...args).rendered;

/** A published step list whose displayed lines state no calculation, so that the printed-proof audit reports a content gap. */
export const gapSteps = <S extends { readonly lines: readonly string[] }>(steps: readonly S[], gapped: boolean): S[] =>
  gapped ? steps.map((step) => ({ ...step, lines: ['The distance follows from the data.'] })) : [...steps];
