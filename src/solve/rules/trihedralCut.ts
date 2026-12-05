/** Three parallelograms at one vertex carry two parallel triangles of edge endpoints.
 * Equal edge shares cut a hexagon out of a triangle similar to the first one. */
import { RAD_ONE, radAdd, radCmp, radEq, radFromInt, radMul, radSign, radSquare, radSub } from '../../math/rad';
import { factKey } from '../claim/identity';
import { trihedralCorner, trihedralCutEdges, trihedralFaces } from '../claim/trihedralCorner';
import type { Claim, FigureSource, LineRef, RuleView, TrihedralCorner, TrihedralCut } from '../claim/types';
import { validateFigureSource } from './figureSources';
import { findClaim, makeRule, result, sameLine } from './pilotIncidence';

type Division = Extract<Claim, { kind: 'division' }>;

function nativeCut(figure: FigureSource, cut: TrihedralCut) {
  const frame = trihedralCorner(figure, cut.reference);
  return frame?.apex === cut.apex && frame.opposite.every((p, at) => p === cut.opposite[at]);
}
// A directed pair of opposite sides certifies a parallelogram. A square prism base supplies its square directly.
export function trihedralFacePremises(frame: TrihedralCorner, figure: FigureSource): Claim[] {
  return trihedralFaces(frame).map((cycle) => {
    const [o, a, u, b] = cycle;
    if (figure.kind === 'regular-prism' && [figure.bottom, figure.top].some((base) => cycle.every((p) => base.includes(p))))
      return { kind: 'square', cycle };
    return { kind: 'equal-directed-segments', first: [o, a], second: [b, u] };
  });
}
export function cutPlanePremises(cut: TrihedralCut, plane: string, directions: readonly LineRef[]): Claim[] | null {
  const sides = cut.reference.map((p, at): LineRef => [p, cut.reference[(at + 1) % 3]]);
  const pair = sides.filter((side) => directions.some((line) => sameLine(side, line))).slice(0, 2);
  if (pair.length !== 2) return null;
  return [{ kind: 'in-plane', point: cut.cycle[0], plane }, ...pair.map((line): Claim => ({ kind: 'direction-in-plane', line, plane }))];
}

function checkedCuts(cut: TrihedralCut, facts: readonly Claim[]) {
  if (cut.cycle.length !== 6 || new Set([cut.apex, ...cut.reference, ...cut.opposite, ...cut.cycle]).size !== 13) return null;
  const edges = trihedralCutEdges(cut);
  const divisions: Division[] = [];
  for (const [at, edge] of edges.entries()) {
    const division = findClaim(facts, 'division', (d) => d.point === cut.cycle[at] && sameLine([d.a, d.b], edge));
    if (!division) return null;
    divisions.push(division);
  }
  const shares = divisions.map((d, at) => (d.a === edges[at][0] ? d.t : radSub(RAD_ONE, d.t)));
  const t = shares[0];
  return radSign(t) > 0 && radCmp(t, RAD_ONE) < 0 && shares.every((s) => radEq(s, t)) ? { t, divisions } : null;
}
function* requested(view: RuleView) {
  for (const binding of view.requestedBindings ?? []) {
    if (!view.spend()) return;
    yield binding;
  }
}

export const parallelEdgeCuts = makeRule({
  id: 'section.parallel-edge-cuts',
  family: 'stereometry',
  chapter: 'parallelism',
  cost: 2,
  print: 'step',
  theorem: {
    outputs: (b) => b.cycle.slice(1).map((point) => ({ kind: 'in-plane', point, plane: b.plane })),
  },
  *bindings(view) {
    for (const b of requested(view)) if (b.kind === 'section.parallel-edge-cuts') yield b;
  },
  hypotheses(snapshot, b, facts) {
    const figure = validateFigureSource(snapshot);
    if (!figure || !nativeCut(figure, b)) return null;
    const cut = checkedCuts(b, facts);
    const directions = facts.flatMap((c) => (c.kind === 'direction-in-plane' && c.plane === b.plane ? [c.line] : []));
    const plane = cutPlanePremises(b, b.plane, directions);
    return cut && plane ? [...plane, ...trihedralFacePremises(b, figure), ...cut.divisions] : null;
  },
  conclude(_snapshot, b) {
    // Each successive chord is parallel to a reference side by the intercept theorem on its face.
    return result(...b.cycle.slice(1).map((point): Claim => ({ kind: 'in-plane', point, plane: b.plane })));
  },
});

export const threeSimilarCutsArea = makeRule({
  id: 'section.area-three-similar-cuts',
  family: 'planimetry',
  chapter: 'planimetry',
  cost: 2,
  print: 'step',
  theorem: { outputs: (b) => [{ kind: 'polygon-area-sq', cycle: b.cycle }] },
  *bindings(view) {
    for (const b of requested(view)) if (b.kind === 'section.area-three-similar-cuts') yield b;
  },
  hypotheses(snapshot, b, facts) {
    const figure = validateFigureSource(snapshot);
    if (!figure || !nativeCut(figure, b)) return null;
    const cut = checkedCuts(b, facts);
    const key = factKey({ kind: 'noncollinear', triangle: b.reference });
    const area = findClaim(
      facts,
      'triangle-area-sq',
      (c) => radSign(c.value) > 0 && factKey({ kind: 'noncollinear', triangle: c.triangle }) === key,
    );
    return cut && area ? [area, ...trihedralFacePremises(b, figure), ...cut.divisions, { kind: 'convex-polygon', cycle: b.cycle }] : null;
  },
  conclude(_snapshot, b, premises) {
    const area = premises[0],
      cut = checkedCuts(b, premises);
    if (area.kind !== 'triangle-area-sq' || !cut) return null;
    // On each native face the ray extension and the cut side are in the same ratio as the edge division.
    // The three extended rays give scale 1+t and each tip has two corresponding sides at scale t.
    // The tips are disjoint since their combined share of each outer side is 2t/(1+t) < 1.
    const factor = radSub(radSquare(radAdd(RAD_ONE, cut.t)), radMul(radFromInt(3), radSquare(cut.t)));
    return result({ kind: 'polygon-area-sq', cycle: b.cycle, value: radMul(radSquare(factor), area.value) });
  },
});
