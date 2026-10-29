/** School midpoint and convex square-bipyramid criteria, independent of the hull classifier. */
import { squareBipyramidEdges, squareBipyramidFaces } from '../../geometry/squareBipyramid';
import { radDiv, radEq, radFromInt, radSign, radSquare } from '../../math/rad';
import { canonicalLine, factKey, planeId, stableKey } from '../claim/identity';
import { factShape } from '../claim/factShape';
import type {
  BackwardObligation,
  BackwardView,
  Claim,
  ClaimPattern,
  LineRef,
  ProofSnapshot,
  RuleBinding,
  RuleId,
  Square,
} from '../claim/types';
import { constructionDefinitionMatches, sameDefinition } from '../definitions/declarations';
import { boxCentreBody, centreFrameSources } from '../rules/faceCentreBodies';
import type { IncrementalGeometryCursor, IncrementalGeometryView } from '../rules/incrementalGeometry';
import { makeRule, result } from '../rules/pilotIncidence';

export interface CentreBody {
  readonly equator: Square;
  readonly poles: LineRef;
  readonly centre: string;
}
export type ClassificationRule = Extract<RuleId, `classification.${string}`>;
type ClassificationBinding = Extract<RuleBinding, { kind: ClassificationRule }>;
export function cubeCentreBody(snapshot: ProofSnapshot, vertices: readonly string[]): Omit<CentreBody, 'centre'> | null {
  const f = snapshot.figure;
  return f?.kind === 'box' && f.mode === 'edges' && f.edges.every((edge) => radEq(edge, f.edges[0]))
    ? boxCentreBody(snapshot, vertices)
    : null;
}
function sourcePremises(snapshot: ProofSnapshot, b: CentreBody): Claim[] | null {
  const config = cubeCentreBody(snapshot, [...b.equator, ...b.poles]);
  if (
    !config ||
    stableKey(config) !== stableKey({ equator: b.equator, poles: b.poles }) ||
    !constructionDefinitionMatches(snapshot, b.centre, { kind: 'midpoint', a: b.poles[0], b: b.poles[1] })
  )
    return null;
  const plane = Object.keys(snapshot.planes).find((id) => {
    const record = snapshot.planes[id];
    return 'triple' in record && record.triple.every((p) => b.equator.includes(p));
  });
  return plane ? centreFrameSources(snapshot, { ...b, plane }) : null;
}
const square = (b: CentreBody): Claim => ({ kind: 'square', cycle: b.equator });
const centre = (b: CentreBody): Claim => ({ kind: 'centre', square: b.equator, point: b.centre });
const polar = (b: CentreBody): Claim => ({ kind: 'bipyramid-poles', equator: b.equator, poles: b.poles, centre: b.centre });
const boundary = (b: CentreBody): Claim => ({
  kind: 'square-bipyramid-boundary',
  equator: b.equator,
  poles: b.poles,
  faces: squareBipyramidFaces(b.equator, b.poles),
});
function edgeSource(snapshot: ProofSnapshot): Extract<Claim, { kind: 'length-sq' }> | null {
  const f = snapshot.figure;
  return f?.kind === 'box' ? { kind: 'length-sq', segment: [f.bottom[0], f.bottom[1]], value: radSquare(f.edges[0]) } : null;
}
/** One original schema owns both open prerequisites and the checker that consumes actual ordered evidence. */
export function classificationPrerequisites(snapshot: ProofSnapshot, binding: ClassificationBinding): readonly ClaimPattern[] | null {
  const sources = sourcePremises(snapshot, binding);
  switch (binding.kind) {
    case 'classification.cube-equator':
      return (
        sources && [
          ...sources,
          { kind: 'convex-polygon', cycle: binding.equator },
          {
            kind: 'orthogonal-directions',
            first: [binding.equator[0], binding.equator[2]],
            second: [binding.equator[1], binding.equator[3]],
          },
        ]
      );
    case 'classification.cube-poles':
      return sources && [...sources, square(binding), centre(binding)];
    case 'classification.bipyramid-boundary':
      return [square(binding), centre(binding), polar(binding)];
    case 'classification.cube-centre-edges': {
      const edge = edgeSource(snapshot);
      return sources && edge ? [...sources, boundary(binding), edge] : null;
    }
    case 'classification.regular-octahedron':
      return [
        boundary(binding),
        ...squareBipyramidEdges(binding.equator, binding.poles).map((segment): ClaimPattern => ({ kind: 'length-sq', segment })),
      ];
  }
}
function hypotheses(snapshot: ProofSnapshot, binding: ClassificationBinding, facts: readonly Claim[]): readonly Claim[] | null {
  const roles = classificationPrerequisites(snapshot, binding);
  if (!roles) return null;
  const premises = roles.map((role) =>
    facts.find((claim) =>
      role.kind === 'length-sq'
        ? claim.kind === 'length-sq' &&
          stableKey(canonicalLine(role.segment)) === stableKey(canonicalLine(claim.segment)) &&
          (!('value' in role) || radEq(role.value as Extract<Claim, { kind: 'length-sq' }>['value'], claim.value))
        : factKey(role as Claim) === factKey(claim),
    ),
  );
  if (!premises.every((claim): claim is Claim => !!claim)) return null;
  if (binding.kind === 'classification.regular-octahedron') {
    const lengths = premises.slice(1);
    if (
      !lengths.every((claim): claim is Extract<Claim, { kind: 'length-sq' }> => claim.kind === 'length-sq' && radSign(claim.value) > 0) ||
      !lengths.every((claim) => radEq(claim.value, lengths[0].value))
    )
      return null;
  }
  return premises;
}
export function classificationOutputs(snapshot: ProofSnapshot, binding: ClassificationBinding): readonly Claim[] {
  switch (binding.kind) {
    case 'classification.cube-equator':
      return [square(binding), centre(binding)];
    case 'classification.cube-poles':
      return [polar(binding)];
    case 'classification.bipyramid-boundary':
      return [boundary(binding)];
    case 'classification.cube-centre-edges': {
      const edge = edgeSource(snapshot);
      return edge
        ? squareBipyramidEdges(binding.equator, binding.poles).map((segment) => ({
            kind: 'length-sq',
            segment,
            value: radDiv(edge.value, radFromInt(2))!,
          }))
        : [];
    }
    case 'classification.regular-octahedron':
      return [{ kind: 'polyhedron-kind', vertices: [...binding.equator, ...binding.poles], value: 'regular-octahedron' }];
  }
}
function candidateBodies(snapshot: ProofSnapshot, goal: ClaimPattern): readonly (readonly string[])[] {
  if (goal.kind === 'polyhedron-kind') return [goal.vertices];
  return snapshot.admission?.scene.polyhedra.map((body) => body.refs) ?? [];
}
function* frames(snapshot: ProofSnapshot, goal: ClaimPattern, spend: () => boolean): Iterable<CentreBody> {
  const seen = new Set<string>();
  for (const vertices of candidateBodies(snapshot, goal)) {
    if (!spend()) return;
    const b = cubeCentreBody(snapshot, vertices);
    if (!b) continue;
    const definition = { kind: 'midpoint' as const, a: b.poles[0], b: b.poles[1] };
    for (const [point, record] of Object.entries(snapshot.points)) {
      if (!spend()) return;
      if (!sameDefinition(record.definition, definition)) continue;
      const frame = { ...b, centre: point },
        key = stableKey(frame);
      if (!seen.has(key)) {
        seen.add(key);
        yield frame;
      }
    }
  }
}
/** Point and carrier acquisition are untrusted role proposals; no completed proof sequence is manufactured. */
export function* classificationInverse(view: IncrementalGeometryView): IncrementalGeometryCursor {
  if (view.goal.kind !== 'polyhedron-kind' || view.goal.value !== 'regular-octahedron' || !view.spend()) return;
  const b = cubeCentreBody(view.snapshot(), view.goal.vertices);
  if (!b) return;
  const definition = { kind: 'midpoint' as const, a: b.poles[0], b: b.poles[1] };
  let point: string | undefined;
  for (const [id, record] of Object.entries(view.snapshot().points)) {
    if (!view.spend()) return;
    if (sameDefinition(record.definition, definition)) {
      point = id;
      break;
    }
  }
  if (!point) point = (yield { kind: 'acquire', request: { kind: 'definition', definition, preferredName: 'O' } }) ?? undefined;
  if (!point) return;
  const triple = b.equator.slice(0, 3) as unknown as import('../claim/types').Triple;
  if (!view.snapshot().planes[planeId(triple)]) yield { kind: 'acquire', request: { kind: 'plane', triple } };
}
function backward(kind: ClassificationRule) {
  return function* (view: BackwardView): Iterable<BackwardObligation> {
    for (const frame of frames(view.snapshot, view.goal, view.spend)) {
      if (!view.spend()) return;
      const binding = { kind, ...frame } as ClassificationBinding;
      if (!classificationOutputs(view.snapshot, binding).some((output) => factShape(output) === factShape(view.goal))) continue;
      const premises = classificationPrerequisites(view.snapshot, binding);
      if (premises)
        yield { binding, premises, conditions: kind === 'classification.regular-octahedron' ? ['equal-lengths', 'positive-lengths'] : [] };
    }
  };
}
function rule(kind: ClassificationRule, cost: number, family: 'planimetry' | 'stereometry' | 'definition') {
  return makeRule({
    id: kind,
    family,
    chapter: 'polyhedra',
    cost,
    print: 'step',
    backward: backward(kind),
    theorem: {
      inverse: classificationInverse,
      dependencies: (binding) => ({ points: [...binding.equator, ...binding.poles, binding.centre], planes: [] }),
    },
    *bindings(view) {
      for (const binding of view.requestedBindings ?? []) {
        if (!view.spend()) return;
        if (binding.kind === kind) yield binding as ClassificationBinding;
      }
    },
    hypotheses: (snapshot, binding, facts) => hypotheses(snapshot, binding as ClassificationBinding, facts),
    conclude: (snapshot, binding) => {
      const outputs = classificationOutputs(snapshot, binding as ClassificationBinding);
      return outputs.length ? result(...outputs) : null;
    },
  });
}
// Equal perpendicular equatorial diagonals and midpoint transfers give a square.
const cubeEquator = rule('classification.cube-equator', 8, 'planimetry');
// Opposite face centres lie on the normal through the interior equatorial centre.
const cubePoles = rule('classification.cube-poles', 3, 'stereometry');
// The two supporting triangular fans cover the complete convex square-bipyramid boundary.
const bipyramidBoundary = rule('classification.bipyramid-boundary', 4, 'stereometry');
// Every boundary edge is a triangle midline: its squared length is half a given cube-edge square.
const cubeCentreEdges = rule('classification.cube-centre-edges', 13, 'planimetry');
// The complete octahedral boundary and twelve equal edges prove the regular octahedron.
const regularOctahedron = rule('classification.regular-octahedron', 1, 'definition');
export const CLASSIFICATION_RULES = [cubeEquator, cubePoles, bipyramidBoundary, cubeCentreEdges, regularOctahedron];
