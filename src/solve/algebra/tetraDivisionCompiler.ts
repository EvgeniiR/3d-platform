/** Compile one certified affine expression to ordinary school applications and demands.
 * The Gram certificate guides construction; only existing primitive rules establish claims.
 */
import { radEq } from '../../math/rad';
import { applicationId, canonicalLine, factKey, immutable, stableKey } from '../claim/identity';
import { ruleAllowed } from '../claim/policy';
import { replay } from '../claim/replay';
import type {
  Application,
  ApplicationStore,
  Candidate,
  Claim,
  EvidenceRef,
  LineRef,
  ProofContext,
  ProofSnapshot,
  ReplayedProof,
  RuleBinding,
  RuleSpec,
} from '../claim/types';
import type { MeasureRecipe } from '../measures/types';
import type { RuleDemand } from '../planning/demandTypes';
import { metricAffineLength } from '../rules/elementaryMetric';
import { FIGURE_AUTHORITY } from '../rules/figureSources';
import { sourceAdmit } from '../rules/pilotSources';
import {
  checkTetraGramCertificate,
  certifyTetraDivisionLength,
  type TetraGramCertificate,
  type TetraGramResult,
} from './tetraGramCertificate';

export const TETRA_DIVISION_RULES = Object.freeze([sourceAdmit, metricAffineLength]);
export interface TetraDivisionProof {
  readonly certificate: TetraGramCertificate;
  readonly candidate: Candidate;
  readonly store: ApplicationStore;
  readonly proof: ReplayedProof;
  readonly demands: readonly RuleDemand[];
}
export type TetraDivisionCompilation =
  | Exclude<TetraGramResult, { status: 'certified' }>
  | { readonly status: 'unsupported'; readonly reason: 'method' | 'curriculum' | 'reconstruction' }
  | { readonly status: 'invalid-input'; readonly reason: 'certificate' }
  | { readonly status: 'compiled'; readonly result: TetraDivisionProof };

const outputRef = (app: Application): EvidenceRef => ({ app: app.id, output: 0, fact: factKey(app.outputs[0]) });
const segmentKey = (segment: LineRef) => stableKey(canonicalLine(segment));

export function reconstructTetraDivisionProof(
  snapshot: ProofSnapshot,
  certificate: TetraGramCertificate,
  context: ProofContext,
): TetraDivisionCompilation {
  if (context.method !== 'synthetic') return { status: 'unsupported', reason: 'method' };
  if (!TETRA_DIVISION_RULES.every((rule) => ruleAllowed(rule, context))) return { status: 'unsupported', reason: 'curriculum' };
  if (!checkTetraGramCertificate(snapshot, certificate)) return { status: 'invalid-input', reason: 'certificate' };
  const applications: Application[] = [],
    demands: RuleDemand[] = [];
  const append = (rule: RuleSpec, binding: RuleBinding, inputs: readonly Application[]): Application | null => {
    const premises = inputs.map((app) => app.outputs[0]),
      checked = rule.check(snapshot, binding, premises);
    if (!checked || checked.outputs.length !== 1 || checked.introduces.length) return null;
    const payload = {
      snapshot: snapshot.id,
      rule: rule.id,
      revision: rule.revision,
      binding,
      premises: inputs.map(outputRef),
      outputs: checked.outputs,
      introduces: checked.introduces,
    };
    const app = immutable({ ...payload, id: applicationId(payload) });
    applications.push(app);
    demands.push({
      binding,
      facts: premises.map((claim) => (claim.kind === 'length-sq' ? { kind: claim.kind, segment: claim.segment } : claim)),
    });
    return app;
  };
  for (const source of [...certificate.metrics.map(({ source }) => source), ...certificate.definitions])
    if (!append(sourceAdmit, { kind: 'source.admit', source }, [])) return { status: 'unsupported', reason: 'reconstruction' };
  const find = (predicate: (claim: Claim) => boolean) => applications.find((app) => predicate(app.outputs[0]));
  const length = (a: string, b: string) => find((claim) => claim.kind === 'length-sq' && segmentKey(claim.segment) === segmentKey([a, b]));
  const division = (point: string) => find((claim) => claim.kind === 'division' && claim.point === point);
  const affineLength = (point: string, vertex: string): Application | null => {
    const d = division(point),
      claim = d?.outputs[0];
    if (!d || claim?.kind !== 'division') return null;
    const first = length(vertex, claim.a),
      second = length(vertex, claim.b),
      base = length(claim.a, claim.b);
    return first && second && base
      ? append(metricAffineLength, { kind: 'metric.affine-length', point, vertex, a: claim.a, b: claim.b }, [d, first, second, base])
      : null;
  };
  const [m, n] = certificate.segment,
    second = division(n)?.outputs[0];
  if (second?.kind !== 'division' || !affineLength(m, second.a) || !affineLength(m, second.b))
    return { status: 'unsupported', reason: 'reconstruction' };
  const root = affineLength(n, m);
  if (root?.outputs[0].kind !== 'length-sq' || !radEq(root.outputs[0].value, certificate.value))
    return { status: 'unsupported', reason: 'reconstruction' };
  const store = immutable(Object.fromEntries(applications.map((app) => [app.id, app]))),
    candidate = immutable({ root: outputRef(root), applications: applications.map((app) => app.id) }),
    checked = replay(snapshot, candidate, store, TETRA_DIVISION_RULES, undefined, FIGURE_AUTHORITY, { context });
  return checked.ok
    ? immutable({ status: 'compiled', result: { certificate, candidate, store, proof: checked.proof, demands } })
    : { status: 'unsupported', reason: 'reconstruction' };
}

export function compileTetraDivisionLength(snapshot: ProofSnapshot, segment: LineRef, context: ProofContext): TetraDivisionCompilation {
  if (context.method !== 'synthetic') return { status: 'unsupported', reason: 'method' };
  const normalized = certifyTetraDivisionLength(snapshot, segment);
  return normalized.status === 'certified' ? reconstructTetraDivisionProof(snapshot, normalized.certificate, context) : normalized;
}

/** Explicit adapter for an ordinary competitor; default planning does not enroll this experiment. */
export function tetraDivisionLengthRecipe(snapshot: ProofSnapshot, segment: LineRef, context: ProofContext): MeasureRecipe | null {
  // Do not validate/rebuild unrelated source families at the adapter boundary.
  if (snapshot.figure?.kind !== 'six-edge-tetrahedron') return null;
  const compiled = compileTetraDivisionLength(snapshot, segment, context);
  return compiled.status === 'compiled'
    ? immutable({
        id: 'measure.length.affine-gram',
        argument: 'segment-metric',
        auxiliaries: {},
        planes: {},
        witnesses: [],
        ruleIds: TETRA_DIVISION_RULES.map((rule) => rule.id),
        demands: compiled.result.demands,
      })
    : null;
}
