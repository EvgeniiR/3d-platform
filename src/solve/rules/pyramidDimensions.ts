/** The apothem of a regular pyramid meets a native side at its proved midpoint. */
import type {
  BackwardObligation,
  Claim,
  ClaimPattern,
  Cycle,
  FigureSource,
  LineRef,
  PointDefinition,
  ProofSnapshot,
  RuleBinding,
  Triple,
} from '../claim/types';
import { planeTriple } from '../claim/planes';
import { RAD_ONE, radAdd, radCmp, radEq, radFromRat, radMulRat, radSign, radSquare, radSub, type Rad } from '../../math/rad';
import { rat } from '../../math/rational';
import { validateFigureSource } from './figureSources';
import { findClaim, line, makeRule, result, sameLine } from './pilotIncidence';
import { pyramidInradiusFactor } from './pyramidAltitude';
import { altitudeRow } from './incrementalMeasures';
import { centreId } from '../planning/structure/virtualPoints';
import { acquireIndexedDefinition } from './incrementalObjects';
import { definitionWitnesses } from '../definitions/declarations';
import type { IncrementalGeometryCursor, IncrementalGeometryEvent, IncrementalGeometryView } from './incrementalGeometry';

const HALF = radFromRat(rat(1, 2));
const isSide = (cycle: Cycle, side: LineRef) => cycle.some((point, at) => sameLine(side, [point, cycle[(at + 1) % cycle.length]]));
function native(snapshot: ProofSnapshot, apex: string, side: LineRef) {
  const figure = validateFigureSource(snapshot);
  return figure?.kind === 'regular-pyramid' && figure.apex === apex && isSide(figure.base, side) ? figure : null;
}
function midpointPremises(cycle: Cycle, midpoint: string, side: LineRef): readonly Claim[] {
  return [
    { kind: 'regular-polygon', cycle },
    { kind: 'division', point: midpoint, a: side[0], b: side[1], t: HALF },
  ];
}

/** Use the stated apothem as the height of its own lateral triangle. */
export function* statedPyramidLateralArea(
  view: IncrementalGeometryView,
  triangle: Triple,
): Generator<IncrementalGeometryEvent, boolean, string | null> {
  const figure = view.snapshot().figure;
  if (figure?.kind !== 'regular-pyramid' || figure.mode !== 'side-apothem' || !triangle.includes(figure.apex)) return false;
  const [a, b] = triangle.filter((point) => point !== figure.apex);
  const side = line(a, b);
  if (!isSide(figure.base, side) || !view.rules?.some(({ id }) => id === 'pyramid.stated-apothem') || !view.spend()) return false;
  const midpoint = yield {
    kind: 'acquire',
    request: { kind: 'midpoint', a: side[0], b: side[1], preferredName: 'M', structural: true },
  };
  if (!midpoint) return false;
  yield {
    kind: 'row',
    obligation: {
      binding: { kind: 'pyramid.stated-apothem', apex: figure.apex, midpoint, side },
      premises: midpointPremises(figure.base, midpoint, side),
      conditions: [],
    },
  };
  yield altitudeRow(triangle, figure.apex, midpoint, side);
  return true;
}

/** The midpoint in a square pyramid's axial triangle belongs to a native base side. */
export function squarePyramidBaseSide(figure: FigureSource | undefined, apex: string, midpoint: PointDefinition | undefined) {
  if (figure?.kind !== 'regular-pyramid' || figure.base.length !== 4 || figure.apex !== apex || midpoint?.kind !== 'midpoint') return;
  const side: LineRef = [midpoint.a, midpoint.b];
  if (isSide(figure.base, side)) return { cycle: figure.base, side };
}

/** A native lateral face opposite a base vertex of a square pyramid with a stated height. */
export function squarePyramidLateralFace(snapshot: ProofSnapshot, point: string, plane: string) {
  const figure = snapshot.figure;
  if (figure?.kind !== 'regular-pyramid' || figure.mode !== 'side-height' || figure.base.length !== 4 || !figure.base.includes(point))
    return;
  const face = planeTriple(snapshot, plane);
  if (!face?.includes(figure.apex) || face.includes(point)) return;
  const [a, b] = face.filter((vertex) => vertex !== figure.apex);
  if (isSide(figure.base, [a, b])) return face;
}

/** An opposite base vertex and a native lateral face of a regular triangular pyramid with a stated height. */
export function triangularPyramidLateralFace(snapshot: ProofSnapshot, point: string, plane: string) {
  const figure = snapshot.figure;
  if (figure?.kind !== 'regular-pyramid' || figure.mode !== 'side-height' || figure.base.length !== 3 || !figure.base.includes(point))
    return;
  const triple = planeTriple(snapshot, plane);
  const side = figure.base.filter((vertex) => vertex !== point);
  if (side.length !== 2 || !triple?.includes(figure.apex) || !side.every((vertex) => triple.includes(vertex))) return;
  return { apex: figure.apex, side: line(side[0], side[1]), base: figure.base as readonly [string, string, string] };
}

/** Propose the native face altitude with its actual midpoint and source-side premise. */
export function pyramidFaceApothemObligation(
  snapshot: ProofSnapshot,
  apex: string,
  midpoint: string,
  side: LineRef,
  centre?: string,
): BackwardObligation | null {
  const figure = native(snapshot, apex, side);
  if (figure?.mode !== 'side-height' || !pyramidInradiusFactor(figure.base.length)) return null;
  return {
    binding: { kind: 'pyramid.face-apothem', apex, midpoint, side, ...(centre ? { centre } : {}) },
    premises: [
      ...midpointPremises(figure.base, midpoint, side),
      { kind: 'length-sq', segment: side },
      ...(centre ? [{ kind: 'polygon-centre' as const, point: centre, cycle: figure.base }] : []),
    ],
    conditions: [],
  };
}
export const pyramidStatedApothem = makeRule({
  id: 'pyramid.stated-apothem',
  revision: 2,
  backwardKinds: ['orthogonal-directions'],
  *backward(view) {
    const goal = view.goal;
    if (goal.kind !== 'orthogonal-directions') return;
    for (const [altitude, side] of [
      [goal.first, goal.second],
      [goal.second, goal.first],
    ] as const) {
      const figure = view.snapshot.figure;
      if (figure?.kind !== 'regular-pyramid' || !altitude.includes(figure.apex)) continue;
      const midpoint = altitude.find((point) => point !== figure.apex);
      if (!midpoint || native(view.snapshot, figure.apex, side)?.mode !== 'side-apothem') continue;
      yield {
        binding: { kind: 'pyramid.stated-apothem', apex: figure.apex, midpoint, side },
        premises: midpointPremises(figure.base, midpoint, side),
        conditions: [],
      };
    }
  },
  family: 'definition',
  chapter: 'foundations',
  cost: 0,
  *bindings(view) {
    const figure = view.snapshot.figure;
    if (figure?.kind !== 'regular-pyramid' || figure.mode !== 'side-apothem') return;
    for (const { claim } of view.facts) {
      if (!view.spend()) return;
      if (claim.kind === 'division' && radEq(claim.t, HALF))
        yield { kind: 'pyramid.stated-apothem', apex: figure.apex, midpoint: claim.point, side: line(claim.a, claim.b) };
    }
  },
  hypotheses(snapshot, binding) {
    const figure = native(snapshot, binding.apex, binding.side);
    return figure?.mode === 'side-apothem' ? midpointPremises(figure.base, binding.midpoint, binding.side) : null;
  },
  conclude(snapshot, binding) {
    const figure = native(snapshot, binding.apex, binding.side);
    return figure?.mode === 'side-apothem'
      ? result(
          { kind: 'length-sq', segment: line(binding.apex, binding.midpoint), value: radSquare(figure.apothem) },
          { kind: 'orthogonal-directions', first: line(binding.apex, binding.midpoint), second: binding.side },
        )
      : null;
  },
});

/** A segment subdivision on a lateral edge cuts off a similar right triangle in the lateral face. */
function* dividedFaceAltitude(
  apex: string,
  side: LineRef,
  midpoint: string,
  point: string,
  anchor: string,
  share: Rad,
): IncrementalGeometryCursor {
  const foot = yield {
    kind: 'acquire',
    request: {
      kind: 'definition',
      definition: { kind: 'division', a: anchor, b: midpoint, t: share },
      preferredName: 'H',
      structural: true,
    },
  };
  if (!foot) return;
  const full: LineRef = [apex, midpoint],
    near: LineRef = [point, foot];
  const rows: readonly (readonly [RuleBinding, readonly ClaimPattern[]])[] = [
    [
      { kind: 'section.thales-converse', apex: anchor, first: full, second: near },
      [
        { kind: 'noncollinear', triangle: [anchor, ...full] },
        { kind: 'division', point, a: anchor, b: apex, t: share },
        { kind: 'division', point: foot, a: anchor, b: midpoint, t: share },
      ],
    ],
    [
      { kind: 'parallel.perpendicular-transfer', first: full, second: near, normal: side },
      [
        { kind: 'parallel-directions', first: full, second: near },
        { kind: 'orthogonal-directions', first: full, second: side },
      ],
    ],
    [
      { kind: 'projection.foot-line', point, foot, line: side },
      [
        { kind: 'on-line', point: foot, line: side },
        { kind: 'orthogonal-directions', first: near, second: side },
      ],
    ],
    [
      { kind: 'section.scale-length', first: near, second: full },
      [
        { kind: 'directed-scale', first: near, second: full, scale: share },
        { kind: 'length-sq', segment: full },
      ],
    ],
    [
      { kind: 'distance.to-line', point, foot, line: side },
      [
        { kind: 'foot-line', point, foot, line: side },
        { kind: 'length-sq', segment: near },
      ],
    ],
  ];
  for (const [binding, premises] of rows) yield { kind: 'row', obligation: { binding, premises, conditions: [] } };
}

export const pyramidFaceApothem = makeRule({
  id: 'pyramid.face-apothem',
  family: 'planimetry',
  chapter: 'perpendicularity',
  cost: 3,
  print: 'step',
  theorem: {
    backwardEarly: true,
    *inverse(view) {
      const goal = view.goal;
      if (goal.kind !== 'triangle-area-sq' && goal.kind !== 'distance-to-line-sq') return;
      const figure = view.snapshot().figure;
      if (figure?.kind !== 'regular-pyramid' || figure.mode !== 'side-height' || !pyramidInradiusFactor(figure.base.length)) return;
      const sideVertices = goal.kind === 'triangle-area-sq' ? goal.triangle.filter((point) => point !== figure.apex) : goal.line;
      if (sideVertices.length !== 2) return;
      const side = line(sideVertices[0], sideVertices[1]);
      if (!isSide(figure.base, side) || !view.spend()) return;
      const subdivided = goal.kind === 'distance-to-line-sq' && goal.point !== figure.apex;
      const target = subdivided ? view.snapshot().points[goal.point]?.definition : undefined;
      const division =
        target && goal.kind === 'distance-to-line-sq'
          ? definitionWitnesses(goal.point, target).find(
              (claim): claim is Extract<Claim, { kind: 'division' }> =>
                claim.kind === 'division' &&
                [claim.a, claim.b].includes(figure.apex) &&
                [claim.a, claim.b].some((end) => side.includes(end)) &&
                radSign(claim.t) > 0 &&
                radCmp(claim.t, RAD_ONE) < 0,
            )
          : undefined;
      if (subdivided && !division) return;
      // Construct the foot of this face before general-purpose triangle altitudes compete for the same construction budget.
      const midpoint = yield {
        kind: 'acquire',
        request: { kind: 'midpoint', a: side[0], b: side[1], preferredName: subdivided ? 'T' : 'H', structural: true },
      };
      if (!midpoint) return;
      // An even base gives a centre with one midpoint, while the triangular base uses a separate median construction.
      const proposedCentre = goal.kind === 'distance-to-line-sq' && figure.base.length % 2 === 0 ? centreId(figure.base) : null;
      const centre = proposedCentre ? yield* acquireIndexedDefinition(view, proposedCentre, 'O', undefined, true) : null;
      const apothem = pyramidFaceApothemObligation(view.snapshot(), figure.apex, midpoint, side, centre ?? undefined);
      if (!apothem) return;
      yield { kind: 'row', obligation: apothem };
      if (goal.kind === 'triangle-area-sq') yield altitudeRow(goal.triangle, figure.apex, midpoint, side);
      else if (division) {
        const at = division.a === figure.apex ? division.b : division.a;
        const share = division.a === at ? division.t : radSub(RAD_ONE, division.t);
        yield* dividedFaceAltitude(figure.apex, side, midpoint, goal.point, at, share);
      }
    },
    outputs: (b) => [
      { kind: 'length-sq', segment: line(b.apex, b.midpoint) },
      { kind: 'orthogonal-directions', first: line(b.apex, b.midpoint), second: b.side },
    ],
  },
  *bindings(view) {
    for (const binding of view.requestedBindings ?? []) {
      if (!view.spend()) return;
      if (binding.kind === 'pyramid.face-apothem') yield binding;
    }
  },
  hypotheses(snapshot, b, facts) {
    const figure = native(snapshot, b.apex, b.side);
    if (figure?.mode !== 'side-height' || !pyramidInradiusFactor(figure.base.length)) return null;
    const side = findClaim(facts, 'length-sq', (claim) => sameLine(claim.segment, b.side) && radEq(claim.value, radSquare(figure.side)));
    return side
      ? [
          ...midpointPremises(figure.base, b.midpoint, b.side),
          side,
          ...(b.centre ? [{ kind: 'polygon-centre' as const, point: b.centre, cycle: figure.base }] : []),
        ]
      : null;
  },
  conclude(snapshot, b, premises) {
    const figure = native(snapshot, b.apex, b.side),
      side = premises[2];
    const factor = figure && pyramidInradiusFactor(figure.base.length);
    if (figure?.mode !== 'side-height' || !factor || side.kind !== 'length-sq') return null;
    return result(
      { kind: 'length-sq', segment: line(b.apex, b.midpoint), value: radAdd(radSquare(figure.height), radMulRat(side.value, factor)) },
      { kind: 'orthogonal-directions', first: line(b.apex, b.midpoint), second: b.side },
    );
  },
});

/** Families with their own normal section request the apothem after establishing its roles. */
export const requestedPyramidFaceApothem = Object.freeze({
  ...pyramidFaceApothem,
  theorem: Object.freeze({ ...pyramidFaceApothem.theorem, inverse: undefined, backwardEarly: undefined }),
});
