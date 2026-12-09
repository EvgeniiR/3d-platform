/** Authenticated face-centre role frame and open theorem ports, independent of discovery and rule instances. */
import { RAD_ONE, radDiv, radEq, radFromInt } from '../../math/rad';
import { stableKey } from '../claim/identity';
import { planeTriple } from '../claim/planes';
import type { BackwardObligation, Claim, ClaimPattern, LineRef, ProofSnapshot, RuleBinding, Square } from '../claim/types';
import { authoredDivision, authoredFaceCentre, FIGURE_AUTHORITY, selectedDefinitionClosure } from './figureSources';
const half = radDiv(RAD_ONE, radFromInt(2))!;
const setKey = (ids: readonly string[]) => stableKey([...ids].sort());
/** A native parallelogram diagonal midpoint is a centre by its definition, not by coordinate coincidence. */
function faceCentreEvidence(snapshot: ProofSnapshot, point: string, face: readonly string[]): Claim | null {
  if (!snapshot.admission || !snapshot.figure) return null;
  const { scene, selected } = snapshot.admission,
    closure = selectedDefinitionClosure(scene, selected);
  if (!closure) return null;
  const authored = authoredFaceCentre(scene, closure, snapshot.figure, point);
  if (authored?.claim.kind === 'parallelogram-centre' && setKey(authored.claim.cycle) === setKey(face)) return authored.claim;
  const d = authoredDivision(scene, closure, point);
  if (!d || !radEq(d.t, half) || ![0, 1].some((i) => setKey([d.a, d.b]) === setKey([face[i], face[i + 2]]))) return null;
  return { kind: 'division', point, ...d };
}
export interface FaceCentreBody {
  readonly equator: Square;
  readonly poles: LineRef;
}
export function boxCentreBody(snapshot: ProofSnapshot, vertices: readonly string[]): FaceCentreBody | null {
  const f = snapshot.figure;
  if (
    !FIGURE_AUTHORITY.validate(snapshot) ||
    f?.kind !== 'box' ||
    f.mode !== 'edges' ||
    vertices.length !== 6 ||
    new Set(vertices).size !== 6 ||
    !snapshot.admission
  )
    return null;
  const { scene, selected } = snapshot.admission,
    closure = selectedDefinitionClosure(scene, selected);
  if (!closure) return null;
  const faces = [f.bottom, f.top, ...f.bottom.map((a, i) => [a, f.bottom[(i + 1) % 4], f.top[(i + 1) % 4], f.top[i]])];
  const centres = faces.map((face) =>
    vertices.filter((id) => {
      return !!faceCentreEvidence(snapshot, id, face);
    }),
  );
  return centres.every((c) => c.length === 1) && new Set(centres.flat()).size === 6
    ? { equator: centres.slice(2).flat() as unknown as Square, poles: [centres[0][0], centres[1][0]] }
    : null;
}
export type CentreFrame = FaceCentreBody & { readonly centre: string; readonly plane: string };
export function centreFrameSources(snapshot: ProofSnapshot, b: CentreFrame): Claim[] | null {
  const config = boxCentreBody(snapshot, [...b.equator, ...b.poles]),
    triple = planeTriple(snapshot, b.plane);
  if (
    !config ||
    stableKey(config) !== stableKey({ equator: b.equator, poles: b.poles }) ||
    !triple ||
    !triple.every((id) => b.equator.includes(id))
  )
    return null;
  const d = snapshot.points[b.centre]?.definition;
  if (!d || (d.kind !== 'midpoint' && !(d.kind === 'division' && radEq(d.t, half))) || setKey([d.a, d.b]) !== setKey(b.poles)) return null;
  const f = snapshot.figure;
  if (f?.kind !== 'box') return null;
  const faces = [...f.bottom.map((a, i) => [a, f.bottom[(i + 1) % 4], f.top[(i + 1) % 4], f.top[i]]), f.bottom, f.top];
  const claims = [...b.equator, ...b.poles].map((point, i) => faceCentreEvidence(snapshot, point, faces[i]));
  return claims.every(Boolean) ? [...(claims as Claim[]), { kind: 'division', point: b.centre, a: d.a, b: d.b, t: half }] : null;
}
export function centreFrameOutputs(snapshot: ProofSnapshot, b: CentreFrame): readonly Claim[] {
  const f = snapshot.figure;
  if (f?.kind !== 'box') return [];
  const [a, c, d, e] = b.equator,
    o = b.centre;
  return [
    { kind: 'convex-polygon', cycle: b.equator },
    ...[...b.equator, o].map((point): Claim => ({ kind: 'in-plane', point, plane: b.plane })),
    { kind: 'division', point: o, a, b: d, t: half },
    { kind: 'division', point: o, a: c, b: e, t: half },
    { kind: 'equal-directed-segments', first: [a, d], second: [f.bottom[0], f.bottom[3]] },
    { kind: 'equal-directed-segments', first: [c, e], second: [f.bottom[1], f.bottom[0]] },
    { kind: 'equal-directed-segments', first: b.poles, second: [f.bottom[0], f.top[0]] },
    { kind: 'orthogonal-directions', first: [a, d], second: [c, e] },
    ...b.poles.map((pole): Claim => ({ kind: 'line-perp-plane', line: [pole, o], plane: b.plane })),
  ];
}
/** Checked face-centre structure and its partition expose open ports independently of a strategy sequence. */
export function faceCentreBodyOutputs(snapshot: ProofSnapshot, binding: RuleBinding): readonly ClaimPattern[] {
  if (binding.kind === 'structure.box-centre-frame') return centreFrameOutputs(snapshot, binding);
  if (binding.kind === 'volume.bipyramid-partition') return [{ ...binding, kind: 'bipyramid-partition' }];
  if (binding.kind === 'volume.bipyramid-sum' || binding.kind === 'volume.bipyramid-common-altitude')
    return [{ kind: 'polyhedron-volume-sq', vertices: [...binding.equator, ...binding.poles] }];
  return [];
}
export function* faceCentreBodyObligations(
  snapshot: ProofSnapshot,
  binding: RuleBinding,
  spend: () => boolean,
): Iterable<BackwardObligation> {
  if (!spend()) return;
  if (binding.kind === 'structure.box-centre-frame') {
    const premises = centreFrameSources(snapshot, binding);
    if (premises) yield { binding, premises, conditions: [] };
  } else if (binding.kind === 'volume.bipyramid-partition') {
    const d = snapshot.points[binding.centre]?.definition;
    if (!d || (d.kind !== 'midpoint' && d.kind !== 'division')) return;
    const split: Claim = { kind: 'division', point: binding.centre, a: d.a, b: d.b, t: d.kind === 'midpoint' ? half : d.t };
    yield {
      binding,
      premises: [
        { kind: 'convex-polygon', cycle: binding.equator },
        split,
        ...[...binding.equator, binding.centre].map((point): Claim => ({ kind: 'in-plane', point, plane: binding.plane })),
        ...binding.poles.map((pole): Claim => ({ kind: 'line-perp-plane', line: [pole, binding.centre], plane: binding.plane })),
        { kind: 'division', point: binding.centre, a: binding.equator[0], b: binding.equator[2], t: half },
        { kind: 'division', point: binding.centre, a: binding.equator[1], b: binding.equator[3], t: half },
      ],
      conditions: [],
    };
  } else if (binding.kind === 'volume.bipyramid-common-altitude') {
    yield {
      binding,
      premises: [
        { ...binding, kind: 'bipyramid-partition' },
        { kind: 'polygon-area-sq', cycle: binding.equator },
        { kind: 'length-sq', segment: binding.poles },
      ],
      conditions: [],
    };
  } else if (binding.kind === 'volume.bipyramid-sum')
    yield {
      binding,
      premises: [
        { ...binding, kind: 'bipyramid-partition' },
        ...binding.poles.map((pole): ClaimPattern => ({ kind: 'polyhedron-volume-sq', vertices: [pole, ...binding.equator] })),
      ],
      conditions: [],
    };
}
