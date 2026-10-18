/** Original face-centre semantics and a shared midpoint frame for derived convex bodies. */
import { RAD_ONE, radDiv, radEq, radFromInt, radSign, radSqrt, radSquare, radAdd } from '../../math/rad';
import { factKey, stableKey } from '../claim/identity';
import { planeTriple } from '../claim/planes';
import type { Claim, LineRef, ProofSnapshot, RuleBinding, RuleId, RuleView, Square } from '../claim/types';
import { authoredDivision, authoredFaceCentre, FIGURE_AUTHORITY, selectedDefinitionClosure } from './figureSources';
import { makeRule, result, sameLine } from './pilotIncidence';
const half = radDiv(RAD_ONE, radFromInt(2))!;
const setKey = (ids: readonly string[]) => stableKey([...ids].sort());
/** A native parallelogram diagonal midpoint is a centre by its definition, not by coordinate coincidence. */
export function faceCentreEvidence(snapshot: ProofSnapshot, point: string, face: readonly string[]): Claim | null {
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
const present = (expected: readonly Claim[] | null, facts: readonly Claim[]) =>
  expected && expected.every((c) => facts.some((f) => factKey(f) === factKey(c))) ? expected : null;
function* requested<K extends RuleId>(view: RuleView, kind: K) {
  for (const binding of view.requestedBindings ?? []) {
    if (!view.spend()) return;
    if (binding.kind === kind) yield binding as Extract<RuleBinding, { kind: K }>;
  }
}
export const boxCentreFrame = makeRule({
  id: 'structure.box-centre-frame',
  family: 'stereometry',
  chapter: 'parallelism',
  cost: 8,
  print: 'step',
  *bindings(view) {
    yield* requested(view, 'structure.box-centre-frame');
  },
  hypotheses: (snapshot, b, facts) => present(centreFrameSources(snapshot, b), facts),
  // Translate opposite face midpoints to the halfway section. Its opposite diagonals
  // are native base edges translated to the common midpoint of the two polar centres.
  // These identities prove the entire parallelogram, its incidences and its normal.
  conclude(snapshot, b) {
    const f = snapshot.figure;
    if (f?.kind !== 'box') return null;
    const [a, c, d, e] = b.equator,
      o = b.centre;
    return result(
      { kind: 'convex-polygon', cycle: b.equator },
      ...[...b.equator, o].map((point) => ({ kind: 'in-plane' as const, point, plane: b.plane })),
      { kind: 'division', point: o, a, b: d, t: half },
      { kind: 'division', point: o, a: c, b: e, t: half },
      { kind: 'equal-directed-segments', first: [a, d], second: [f.bottom[0], f.bottom[3]] },
      { kind: 'equal-directed-segments', first: [c, e], second: [f.bottom[1], f.bottom[0]] },
      { kind: 'equal-directed-segments', first: b.poles, second: [f.bottom[0], f.top[0]] },
      { kind: 'orthogonal-directions', first: [a, d], second: [c, e] },
      ...b.poles.map((pole) => ({ kind: 'line-perp-plane' as const, line: [pole, o] as LineRef, plane: b.plane })),
    );
  },
});
export const bipyramidPartition = makeRule({
  id: 'volume.bipyramid-partition',
  family: 'stereometry',
  chapter: 'volumes',
  cost: 4,
  print: 'step',
  *bindings(view) {
    yield* requested(view, 'volume.bipyramid-partition');
  },
  hypotheses(_snapshot, b, facts) {
    if (new Set([...b.equator, ...b.poles, b.centre]).size !== 7) return null;
    const split = facts.find(
      (claim): claim is Extract<Claim, { kind: 'division' }> =>
        claim.kind === 'division' && claim.point === b.centre && sameLine([claim.a, claim.b], b.poles),
    );
    if (!split || !radEq(split.t, half)) return null;
    return present(
      [
        { kind: 'convex-polygon', cycle: b.equator },
        split,
        ...[...b.equator, b.centre].map((point) => ({ kind: 'in-plane' as const, point, plane: b.plane })),
        ...b.poles.map((pole) => ({ kind: 'line-perp-plane' as const, line: [pole, b.centre] as LineRef, plane: b.plane })),
        { kind: 'division', point: b.centre, a: b.equator[0], b: b.equator[2], t: half },
        { kind: 'division', point: b.centre, a: b.equator[1], b: b.equator[3], t: half },
      ],
      facts,
    );
  },
  // The midpoint is strictly inside the convex equator and between the poles.
  // Cancel opposite polar coefficients in any convex combination: the cancelled
  // part is a positive multiple of this interior midpoint. The remaining point is
  // in one pyramid. Thus their union is the full hull, sharing only the base plane.
  conclude: (_snapshot, b) => result({ ...b, kind: 'bipyramid-partition' }),
});
export const bipyramidSum = makeRule({
  id: 'volume.bipyramid-sum',
  family: 'formula',
  chapter: 'volumes',
  cost: 1,
  print: 'step',
  *bindings(view) {
    yield* requested(view, 'volume.bipyramid-sum');
  },
  hypotheses(_snapshot, b, facts) {
    const pieces = b.poles.map((pole) =>
      facts.find(
        (claim): claim is Extract<Claim, { kind: 'polyhedron-volume-sq' }> =>
          claim.kind === 'polyhedron-volume-sq' && setKey(claim.vertices) === setKey([pole, ...b.equator]) && radSign(claim.value) > 0,
      ),
    );
    return pieces.every(Boolean) ? present([{ ...b, kind: 'bipyramid-partition' }, ...(pieces as Claim[])], facts) : null;
  },
  conclude(_snapshot, b, premises) {
    const volumes = premises.slice(1).map((c) => (c.kind === 'polyhedron-volume-sq' ? radSqrt(c.value) : null));
    return volumes.length === 2 && volumes.every((v) => v !== null)
      ? result({ kind: 'polyhedron-volume-sq', vertices: [...b.equator, ...b.poles], value: radSquare(radAdd(volumes[0]!, volumes[1]!)) })
      : null;
  },
});
export const FACE_CENTRE_BODY_RULES = [boxCentreFrame, bipyramidPartition, bipyramidSum];
