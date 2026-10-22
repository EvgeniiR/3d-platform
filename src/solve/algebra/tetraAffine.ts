/** The narrow source-bound chart for divisions of two opposite tetrahedron edges.
 * Figure admission may check realized geometry; coefficient construction below never reads it.
 */
import { RAD_ONE, RAD_ZERO, radAdd, radMul, radSub, type Rad } from '../../math/rad';
import { canonicalLine, compare, hasSnapshotIdentity, immutable } from '../claim/identity';
import type { Claim, LineRef, ProofSnapshot, Tetra } from '../claim/types';
import { FIGURE_AUTHORITY } from '../rules/figureSources';
import { gramNorm, type GramEquation, type GramRow } from './gramLinear';

type Coefficients = readonly [Rad, Rad, Rad];
export interface DivisionWitness {
  readonly source: string;
  readonly claim: Extract<Claim, { kind: 'division' }>;
  readonly coefficients: Coefficients;
}
export interface TetraGramSource {
  readonly snapshot: string;
  readonly basis: Tetra;
  readonly segment: LineRef;
  readonly divisions: readonly [DivisionWitness, DivisionWitness];
  readonly equations: readonly (GramEquation & { readonly source: string; readonly claim: Extract<Claim, { kind: 'length-sq' }> })[];
  readonly target: GramRow;
}
export type TetraGramPreparation =
  | { readonly status: 'ready'; readonly source: TetraGramSource }
  | { readonly status: 'invalid-input'; readonly reason: 'authority' | 'target' | 'sources' }
  | { readonly status: 'unsupported'; readonly reason: 'figure' | 'division' | 'opposite-edges' };

const difference = (a: Coefficients, b: Coefficients): Coefficients => [radSub(a[0], b[0]), radSub(a[1], b[1]), radSub(a[2], b[2])];

/** A source subset is useful for independent checks: omitted data stays omitted. */
export function prepareTetraGram(snapshot: ProofSnapshot, requested: LineRef, sourceIds?: readonly string[]): TetraGramPreparation {
  if (!hasSnapshotIdentity(snapshot) || !FIGURE_AUTHORITY.validate(snapshot)) return { status: 'invalid-input', reason: 'authority' };
  if (snapshot.figure?.kind !== 'six-edge-tetrahedron') return { status: 'unsupported', reason: 'figure' };
  if (requested.length !== 2 || requested[0] === requested[1] || requested.some((point) => !snapshot.points[point]))
    return { status: 'invalid-input', reason: 'target' };
  const included = new Set(sourceIds ?? Object.keys(snapshot.sources));
  if ((sourceIds && included.size !== sourceIds.length) || [...included].some((id) => !Object.hasOwn(snapshot.sources, id)))
    return { status: 'invalid-input', reason: 'sources' };
  const basis = snapshot.figure.vertices,
    [a, b, c, d] = basis,
    coefficients = new Map<string, Coefficients>([
      [a, [RAD_ZERO, RAD_ZERO, RAD_ZERO]],
      [b, [RAD_ONE, RAD_ZERO, RAD_ZERO]],
      [c, [RAD_ZERO, RAD_ONE, RAD_ZERO]],
      [d, [RAD_ZERO, RAD_ZERO, RAD_ONE]],
    ]),
    segment = canonicalLine(requested);
  const division = (point: string): DivisionWitness | null => {
    if (basis.includes(point) || snapshot.points[point].origin !== 'given') return null;
    for (const [source, entry] of Object.entries(snapshot.sources)) {
      const claim = entry.claim;
      if (
        !included.has(source) ||
        entry.origin.kind !== 'point-definition' ||
        entry.origin.point !== point ||
        claim.kind !== 'division' ||
        claim.point !== point
      )
        continue;
      const first = coefficients.get(claim.a),
        second = coefficients.get(claim.b);
      if (!first || !second) return null;
      const at = (axis: number) => radAdd(first[axis], radMul(claim.t, radSub(second[axis], first[axis])));
      return { source, claim, coefficients: [at(0), at(1), at(2)] };
    }
    return null;
  };
  const first = division(segment[0]),
    second = division(segment[1]);
  if (!first || !second) return { status: 'unsupported', reason: 'division' };
  if (new Set([first.claim.a, first.claim.b, second.claim.a, second.claim.b]).size !== 4)
    return { status: 'unsupported', reason: 'opposite-edges' };
  const equations: TetraGramSource['equations'][number][] = [];
  for (const [source, entry] of Object.entries(snapshot.sources).sort(([a], [b]) => compare(a, b))) {
    const claim = entry.claim;
    if (
      !included.has(source) ||
      entry.origin.kind !== 'template' ||
      entry.origin.clause !== 'stated-tetrahedron-edge' ||
      claim.kind !== 'length-sq'
    )
      continue;
    const from = coefficients.get(claim.segment[0]),
      to = coefficients.get(claim.segment[1]);
    if (!from || !to) continue;
    equations.push({ source, claim, row: gramNorm(difference(to, from)), value: claim.value });
  }
  return immutable({
    status: 'ready',
    source: {
      snapshot: snapshot.id,
      basis,
      segment,
      divisions: [first, second],
      equations,
      target: gramNorm(difference(second.coefficients, first.coefficients)),
    },
  });
}
