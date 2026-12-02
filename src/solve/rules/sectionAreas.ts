import { polygonCornerCutsInverse } from './polygonCornerCutsInverse';
import { triangleCornerCutsInverse, triangleCutsOutline } from './triangleCornerCutsInverse';
import { polygonAreaProjectionInverse } from './polygonAreaProjectionInverse';
/** Area theorems consume proved metric and partition evidence, never coordinate areas. */
import { polygonFans } from '../claim/polygonFans';
import { factKey } from '../claim/identity';
import type { BoundRuleView, Claim, Cycle, RuleBinding, RuleRegistry, RuleView, Square, Triple } from '../claim/types';
import {
  RAD_ONE,
  RAD_ZERO,
  radAdd,
  radCmp,
  radDiv,
  radFromInt,
  radMul,
  radSign,
  radSqrt,
  radSquare,
  radSub,
  type Rad,
} from '../../math/rad';
import { polygonMetricProposals, openPolygonMetric, regularFanCovers } from './polygonMetricProposals';
import { holds } from '../claim/truth';
import { boundPremises, findClaim, makeRule, orthogonal, result, sameLine } from './pilotIncidence';

type CutsBinding = Extract<RuleBinding, { kind: 'section.area-corner-cuts' }>;
const validCycle = (cycle: Cycle) => cycle.length >= 3 && cycle.length <= 40 && new Set(cycle).size === cycle.length;
const convex = (cycle: Cycle): Claim => ({ kind: 'convex-polygon', cycle });
const sameCycle = (a: Cycle, b: Cycle) => factKey(convex(a)) === factKey(convex(b));
const polygonArea = (cycle: Cycle, value: Rad): Claim => ({ kind: 'polygon-area-sq', cycle, value });
const rectangle = (facts: readonly Claim[], cycle: Square) =>
  findClaim(facts, 'square', (c) => sameCycle(c.cycle, cycle)) ??
  findClaim(facts, 'shape', (c) => c.property === 'rectangle' && sameCycle(c.cycle, cycle));
const metric = (facts: readonly Claim[], cycle: Cycle) =>
  findClaim(facts, 'polygon-area-sq', (c) => sameCycle(c.cycle, cycle) && radSign(c.value) > 0);
const triangleKey = (triangle: Triple) => factKey({ kind: 'noncollinear', triangle });

/** Ear removal is a combinatorial certificate of a complete, nonoverlapping triangulation. */
function triangulates(cycle: Cycle, triangles: readonly Triple[]): boolean {
  if (!validCycle(cycle) || triangles.length !== cycle.length - 2) return false;
  if (triangles.some((t) => t.length !== 3 || new Set(t).size !== 3 || t.some((p) => !cycle.includes(p)))) return false;
  const remaining = new Set(triangles.map(triangleKey));
  if (remaining.size !== triangles.length) return false;
  const polygon = [...cycle];
  while (polygon.length > 3) {
    const ear = polygon.findIndex((p, i) =>
      remaining.has(triangleKey([polygon[(i + polygon.length - 1) % polygon.length], p, polygon[(i + 1) % polygon.length]])),
    );
    if (ear < 0) return false;
    remaining.delete(
      triangleKey([polygon[(ear + polygon.length - 1) % polygon.length], polygon[ear], polygon[(ear + 1) % polygon.length]]),
    );
    polygon.splice(ear, 1);
  }
  return remaining.size === 1 && remaining.has(triangleKey([polygon[0], polygon[1], polygon[2]]));
}
function areaSum(facts: readonly Claim[]): Rad | null {
  let sum = RAD_ZERO;
  for (const claim of facts) {
    if (claim.kind !== 'triangle-area-sq' || radSign(claim.value) < 0) return null;
    const root = radSqrt(claim.value);
    if (!root) return null;
    sum = radAdd(sum, root);
  }
  return sum;
}
function division(facts: readonly Claim[], point: string, a: string, b: string) {
  return findClaim(facts, 'division', (c) => c.point === point && ((c.a === a && c.b === b) || (c.a === b && c.b === a)));
}
function share(c: Extract<Claim, { kind: 'division' }>, a: string) {
  return c.a === a ? c.t : radSub(RAD_ONE, c.t);
}
function outlineOf(cycle: Square, cuts: CutsBinding['cuts']): Cycle {
  return cycle.flatMap((point, corner) => {
    const cut = cuts.find((c) => c.corner === corner);
    return cut ? [cut.incoming, cut.outgoing] : [point];
  });
}
function* rectangleCycles(view: RuleView): Iterable<Square> {
  const seen = new Set<string>();
  for (const { claim } of view.facts) {
    if (!view.spend()) return;
    if (claim.kind !== 'square' && !(claim.kind === 'shape' && claim.property === 'rectangle')) continue;
    if (claim.cycle.length !== 4 || !validCycle(claim.cycle)) continue;
    const cycle: Square = [claim.cycle[0], claim.cycle[1], claim.cycle[2], claim.cycle[3]];
    const key = factKey(convex(cycle));
    if (!seen.has(key)) {
      seen.add(key);
      yield cycle;
    }
  }
}

function* boundRectangles(view: BoundRuleView, cycle: Square): Iterable<Claim> {
  yield* view.matching('square', (claim) => sameCycle(claim.cycle, cycle));
  yield* view.matching('shape', (claim) => claim.property === 'rectangle' && sameCycle(claim.cycle, cycle));
}
function boundMetric(view: BoundRuleView, cycle: Cycle) {
  return view.matching('polygon-area-sq', (claim) => sameCycle(claim.cycle, cycle) && radSign(claim.value) > 0);
}
function boundLength(view: BoundRuleView, segment: readonly [string, string]) {
  return view.matching('length-sq', (claim) => sameLine(claim.segment, segment) && radSign(claim.value) > 0);
}
/** The enumerator requests fans in cyclic order, rather than arbitrary triangulations. */
function boundFan(view: BoundRuleView, cycle: Cycle, triangles: readonly Triple[]): boolean {
  if (!validCycle(cycle) || triangles.length !== cycle.length - 2) return false;
  for (let start = 0; start < cycle.length; start++) {
    if (!view.spend()) return false;
    let matches = true;
    for (let at = 0; at < triangles.length; at++) {
      if (!view.spend()) return false;
      if (
        triangleKey(triangles[at]) !==
        triangleKey([cycle[start], cycle[(start + at + 1) % cycle.length], cycle[(start + at + 2) % cycle.length]])
      ) {
        matches = false;
        break;
      }
    }
    if (matches) return true;
  }
  return false;
}

function rectangleHypotheses(
  { cycle }: Extract<RuleBinding, { kind: 'section.area-rectangle' }>,
  facts: readonly Claim[],
): readonly Claim[] | null {
  if (cycle.length !== 4 || !validCycle(cycle)) return null;
  const shape = rectangle(facts, cycle);
  const first = findClaim(facts, 'length-sq', (c) => sameLine(c.segment, [cycle[0], cycle[1]]) && radSign(c.value) > 0);
  const second = findClaim(facts, 'length-sq', (c) => sameLine(c.segment, [cycle[1], cycle[2]]) && radSign(c.value) > 0);
  return shape && first && second ? [shape, first, second] : null;
}
export const sectionAreaRectangle = makeRule({
  id: 'section.area-rectangle',
  backwardKinds: ['polygon-area-sq'],
  *backward(view) {
    const goal = view.goal;
    if (goal.kind !== 'polygon-area-sq' || goal.cycle.length !== 4 || !validCycle(goal.cycle)) return;
    const cycle = goal.cycle as Square,
      binding = { kind: 'section.area-rectangle', cycle } as const;
    const metrics = polygonMetricProposals(view.snapshot, cycle, [], view.spend);
    for (const shape of [
      { kind: 'shape', cycle, property: 'rectangle' },
      { kind: 'square', cycle },
    ] as const) {
      if (!view.spend() || !holds(view.snapshot, shape)) continue;
      const premises = rectangleHypotheses(binding, [shape, ...metrics]);
      if (premises) yield { binding, premises: premises.map(openPolygonMetric), conditions: [] };
    }
  },
  theorem: {
    backwardEarly: true,
    outputs: (binding) => {
      return [{ kind: 'polygon-area-sq', cycle: binding.cycle }];
    },
    dependencies: (binding) => ({ points: [...binding.cycle], planes: [] }),
  },
  family: 'planimetry',
  chapter: 'planimetry',
  cost: 1,
  print: 'step',
  *bindings(view) {
    for (const cycle of rectangleCycles(view)) yield { kind: 'section.area-rectangle', cycle };
  },
  bound: {
    domain: (_view, { cycle }) => cycle.length === 4 && validCycle(cycle),
    *select(view, { cycle }) {
      for (const shape of boundRectangles(view, cycle))
        for (const first of boundLength(view, [cycle[0], cycle[1]]))
          for (const second of boundLength(view, [cycle[1], cycle[2]])) yield [shape, first, second];
    },
  },
  hypotheses: (_snapshot, binding, facts) => rectangleHypotheses(binding, facts),
  conclude(_snapshot, { cycle }, premises) {
    const [first, second] = premises.slice(1);
    return first.kind === 'length-sq' && second.kind === 'length-sq' ? result(polygonArea(cycle, radMul(first.value, second.value))) : null;
  },
});
function fanHypotheses(
  { cycle, triangles }: Extract<RuleBinding, { kind: 'section.area-fan' }>,
  facts: readonly Claim[],
): readonly Claim[] | null {
  if (!triangulates(cycle, triangles)) return null;
  const areas = triangles.map((t) => findClaim(facts, 'triangle-area-sq', (c) => triangleKey(c.triangle) === triangleKey(t)));
  if (areas.some((a) => !a)) return null;
  const proved = areas.filter((a) => a !== undefined);
  return areaSum(proved) !== null ? [convex(cycle), ...proved] : null;
}
export const sectionAreaFan = makeRule({
  id: 'section.area-fan',
  backwardKinds: ['polygon-area-sq'],
  *backward(view) {
    const goal = view.goal;
    if (goal.kind !== 'polygon-area-sq' || !validCycle(goal.cycle) || regularFanCovers(view.snapshot, goal.cycle)) return;
    for (const triangles of polygonFans(goal.cycle, view.spend)) {
      const binding = { kind: 'section.area-fan', cycle: goal.cycle, triangles } as const;
      const premises = fanHypotheses(binding, polygonMetricProposals(view.snapshot, [], triangles, view.spend));
      if (premises) yield { binding, premises: premises.map(openPolygonMetric), conditions: [] };
    }
  },
  theorem: {
    outputs: (binding) => {
      return [{ kind: 'polygon-area-sq', cycle: binding.cycle }];
    },
    dependencies: (binding) => ({ points: [...binding.cycle, ...binding.triangles.flat()], planes: [] }),
  },
  family: 'planimetry',
  chapter: 'planimetry',
  cost: 1,
  print: 'step',
  *bindings(view) {
    for (const { claim } of view.facts) {
      if (!view.spend()) return;
      if (claim.kind !== 'convex-polygon' || !validCycle(claim.cycle)) continue;
      if (view.requestedPolygons && !view.requestedPolygons.some((cycle) => sameCycle(cycle, claim.cycle))) continue;
      for (const triangles of polygonFans(claim.cycle, view.spend)) yield { kind: 'section.area-fan', cycle: claim.cycle, triangles };
    }
  },
  bound: {
    domain: (view, { cycle, triangles }) => boundFan(view, cycle, triangles),
    *select(view, { cycle, triangles }) {
      const polygon = view.lookup(convex(cycle));
      if (!polygon) return;
      function* visit(at: number, selected: readonly Claim[], sum: Rad): Iterable<readonly Claim[]> {
        if (!view.spend()) return;
        if (at === triangles.length) {
          if (radSign(sum) > 0) yield [polygon!, ...selected];
          return;
        }
        for (const area of view.matching('triangle-area-sq', (claim) => triangleKey(claim.triangle) === triangleKey(triangles[at]))) {
          if (radSign(area.value) < 0) continue;
          const root = radSqrt(area.value);
          if (root) yield* visit(at + 1, [...selected, area], radAdd(sum, root));
        }
      }
      yield* visit(0, [], RAD_ZERO);
    },
  },
  hypotheses: (_snapshot, binding, facts) => fanHypotheses(binding, facts),
  conclude(_snapshot, { cycle }, premises) {
    const sum = areaSum(premises.slice(1));
    return sum && radSign(sum) > 0 ? result(polygonArea(cycle, radSquare(sum))) : null;
  },
});
export const sectionAreaCornerCuts = makeRule({
  id: 'section.area-corner-cuts',
  theorem: {
    inverse: polygonCornerCutsInverse,
    backwardEarly: true,
    backwardFacts: ['square', 'shape'],
    outputKinds: ['polygon-area-sq'],
    outputs: (binding) => [
      { kind: 'convex-polygon', cycle: binding.outline },
      { kind: 'polygon-area-sq', cycle: binding.outline },
    ],
  },
  family: 'planimetry',
  chapter: 'planimetry',
  cost: 1,
  print: 'step',
  *bindings(view) {
    for (const rectangle of rectangleCycles(view)) {
      const facts = view.facts.map((f) => f.claim);
      const choices: CutsBinding['cuts'][number][][] = [[], [], [], []];
      for (let corner = 0; corner < 4; corner++) {
        const previous = rectangle[(corner + 3) % 4],
          at = rectangle[corner],
          next = rectangle[(corner + 1) % 4];
        for (const { claim } of view.facts) {
          if (!view.spend()) return;
          if (claim.kind !== 'triangle-area-sq' || !claim.triangle.includes(at)) continue;
          const ends = claim.triangle.filter((p) => p !== at);
          for (const [incoming, outgoing] of [ends, [...ends].reverse()]) {
            if (!view.spend()) return;
            if (division(facts, incoming, previous, at) && division(facts, outgoing, at, next))
              choices[corner].push({ corner: corner as 0 | 1 | 2 | 3, incoming, outgoing });
          }
        }
      }
      let exhausted = false;
      function* subsets(at: number, cuts: CutsBinding['cuts']): Iterable<CutsBinding> {
        if (exhausted) return;
        if (!view.spend()) {
          exhausted = true;
          return;
        }
        if (at === 4) {
          if (cuts.length) yield { kind: 'section.area-corner-cuts', rectangle, outline: outlineOf(rectangle, cuts), cuts };
          return;
        }
        yield* subsets(at + 1, cuts);
        for (const cut of choices[at]) yield* subsets(at + 1, [...cuts, cut]);
      }
      yield* subsets(0, []);
      if (exhausted) return;
    }
  },
  bound: {
    domain: (_view, { rectangle: cycle, outline, cuts }) =>
      cycle.length === 4 &&
      validCycle(cycle) &&
      cuts.length > 0 &&
      cuts.length <= 4 &&
      new Set(cuts.map((cut) => cut.corner)).size === cuts.length &&
      cuts.every(
        (cut) =>
          Number.isInteger(cut.corner) &&
          cut.corner >= 0 &&
          cut.corner <= 3 &&
          !cycle.includes(cut.incoming) &&
          !cycle.includes(cut.outgoing),
      ) &&
      validCycle(outline) &&
      sameCycle(outline, outlineOf(cycle, cuts)),
    *select(view, binding) {
      const { rectangle: cycle, cuts } = binding;
      for (const shape of boundRectangles(view, cycle))
        for (const whole of boundMetric(view, cycle)) {
          const root = radSqrt(whole.value);
          if (!root) continue;
          function* visit(
            at: number,
            placements: readonly Claim[],
            areas: readonly Claim[],
            intervals: ReadonlyMap<number, { incoming: Rad; outgoing: Rad }>,
            removed: Rad,
          ): Iterable<readonly Claim[]> {
            if (!view.spend()) return;
            if (at === cuts.length) {
              if (radSign(radSub(root!, removed)) > 0) yield [shape, whole, ...placements, ...areas];
              return;
            }
            const cut = cuts[at],
              corner = cycle[cut.corner],
              previous = cycle[(cut.corner + 3) % 4],
              next = cycle[(cut.corner + 1) % 4];
            for (const incoming of view.matching('division', (d) => !!division([d], cut.incoming, previous, corner))) {
              const t = share(incoming, previous);
              if (radSign(t) <= 0 || radCmp(t, RAD_ONE) >= 0) continue;
              for (const outgoing of view.matching('division', (d) => !!division([d], cut.outgoing, corner, next))) {
                const u = share(outgoing, corner);
                if (radSign(u) <= 0 || radCmp(u, RAD_ONE) >= 0) continue;
                const before = intervals.get((cut.corner + 3) % 4),
                  after = intervals.get((cut.corner + 1) % 4);
                if ((before && radCmp(before.outgoing, t) >= 0) || (after && radCmp(u, after.incoming) >= 0)) continue;
                for (const area of view.matching(
                  'triangle-area-sq',
                  (a) => triangleKey(a.triangle) === triangleKey([cut.incoming, corner, cut.outgoing]) && radSign(a.value) > 0,
                )) {
                  const part = radSqrt(area.value);
                  if (!part) continue;
                  const extended = new Map(intervals);
                  extended.set(cut.corner, { incoming: t, outgoing: u });
                  yield* visit(at + 1, [...placements, incoming, outgoing], [...areas, area], extended, radAdd(removed, part));
                }
              }
            }
          }
          yield* visit(0, [], [], new Map(), RAD_ZERO);
        }
    },
  },
  hypotheses(_snapshot, binding, facts) {
    const { rectangle: cycle, outline, cuts } = binding;
    if (
      cycle.length !== 4 ||
      !validCycle(cycle) ||
      !cuts.length ||
      cuts.length > 4 ||
      new Set(cuts.map((c) => c.corner)).size !== cuts.length
    )
      return null;
    if (cuts.some((c) => !Number.isInteger(c.corner) || c.corner < 0 || c.corner > 3)) return null;
    if (!validCycle(outline) || !sameCycle(outline, outlineOf(cycle, cuts))) return null;
    const shape = rectangle(facts, cycle),
      whole = metric(facts, cycle);
    if (!shape || !whole || !radSqrt(whole.value)) return null;
    const placements: Claim[] = [],
      areas: Claim[] = [];
    const intervals = new Map<number, { incoming: Rad; outgoing: Rad }>();
    for (const cut of cuts) {
      const at = cycle[cut.corner],
        previous = cycle[(cut.corner + 3) % 4],
        next = cycle[(cut.corner + 1) % 4];
      if (cycle.includes(cut.incoming) || cycle.includes(cut.outgoing)) return null;
      const incoming = division(facts, cut.incoming, previous, at),
        outgoing = division(facts, cut.outgoing, at, next);
      if (!incoming || !outgoing) return null;
      const t = share(incoming, previous),
        u = share(outgoing, at);
      if (radSign(t) <= 0 || radCmp(t, RAD_ONE) >= 0 || radSign(u) <= 0 || radCmp(u, RAD_ONE) >= 0) return null;
      const triangle: Triple = [cut.incoming, at, cut.outgoing];
      const area = findClaim(facts, 'triangle-area-sq', (c) => triangleKey(c.triangle) === triangleKey(triangle) && radSign(c.value) > 0);
      if (!area) return null;
      placements.push(incoming, outgoing);
      areas.push(area);
      intervals.set(cut.corner, { incoming: t, outgoing: u });
    }
    // On every common edge the two cuts leave a strictly positive interval between them.
    for (const [corner, interval] of intervals) {
      const next = intervals.get((corner + 1) % 4);
      if (next && radCmp(interval.outgoing, next.incoming) >= 0) return null;
    }
    return areaSum(areas) !== null ? [shape, whole, ...placements, ...areas] : null;
  },
  conclude(_snapshot, { outline, cuts }, premises) {
    const whole = premises[1],
      removed = areaSum(premises.slice(2 + 2 * cuts.length));
    if (whole.kind !== 'polygon-area-sq' || !removed) return null;
    const root = radSqrt(whole.value);
    if (!root) return null;
    const area = radSub(root, removed);
    return radSign(area) > 0 ? result(convex(outline), polygonArea(outline, radSquare(area))) : null;
  },
});
type TriangleCuts = Extract<RuleBinding, { kind: 'section.area-triangle-cuts' }>;
function triangleCutsHypotheses({ triangle, outline, cuts }: TriangleCuts, facts: readonly Claim[]): readonly Claim[] | null {
  if (new Set(triangle).size !== 3 || !cuts.length || cuts.length > 3 || new Set(cuts.map((cut) => cut.corner)).size !== cuts.length)
    return null;
  if (cuts.some((cut) => ![0, 1, 2].includes(cut.corner) || triangle.includes(cut.incoming) || triangle.includes(cut.outgoing)))
    return null;
  if (!validCycle(outline) || !sameCycle(outline, triangleCutsOutline(triangle, cuts))) return null;
  const key = triangleKey(triangle);
  const whole = findClaim(facts, 'triangle-area-sq', (claim) => triangleKey(claim.triangle) === key && radSign(claim.value) > 0);
  if (!whole) return null;
  const placements: Claim[] = [],
    areas: Claim[] = [],
    intervals = new Map<number, { incoming: Rad; outgoing: Rad }>();
  for (const cut of cuts) {
    const at = triangle[cut.corner],
      previous = triangle[(cut.corner + 2) % 3],
      next = triangle[(cut.corner + 1) % 3];
    const incoming = division(facts, cut.incoming, previous, at),
      outgoing = division(facts, cut.outgoing, at, next);
    if (!incoming || !outgoing) return null;
    const t = share(incoming, previous),
      u = share(outgoing, at);
    if (radSign(t) <= 0 || radCmp(t, RAD_ONE) >= 0 || radSign(u) <= 0 || radCmp(u, RAD_ONE) >= 0) return null;
    const area = findClaim(
      facts,
      'triangle-area-sq',
      (claim) => triangleKey(claim.triangle) === triangleKey([at, cut.incoming, cut.outgoing]) && radSign(claim.value) > 0,
    );
    if (!area) return null;
    placements.push(incoming, outgoing);
    areas.push(area);
    intervals.set(cut.corner, { incoming: t, outgoing: u });
  }
  // Two cuts of one side leave no overlap: they may meet in a point of it.
  for (const [corner, interval] of intervals) {
    const next = intervals.get((corner + 1) % 3);
    if (next && radCmp(interval.outgoing, next.incoming) > 0) return null;
  }
  return areaSum(areas) !== null && radSqrt(whole.value) ? [whole, ...placements, ...areas] : null;
}
/** A polygon left of a triangle by cutting off its corners: the area of the triangle less the areas of the corners. */
export const sectionAreaTriangleCuts = makeRule({
  id: 'section.area-triangle-cuts',
  theorem: {
    inverse: triangleCornerCutsInverse,
    backwardEarly: true,
    outputKinds: ['polygon-area-sq'],
    reads: ['division', 'triangle-area-sq'],
    outputs: (binding) => [{ kind: 'polygon-area-sq', cycle: binding.outline }],
  },
  family: 'planimetry',
  chapter: 'planimetry',
  cost: 1,
  print: 'step',
  *bindings(view) {
    for (const binding of view.requestedBindings ?? []) {
      if (!view.spend()) return;
      if (binding.kind === 'section.area-triangle-cuts') yield binding;
    }
  },
  hypotheses: (_snapshot, binding, facts) => triangleCutsHypotheses(binding, facts),
  conclude(_snapshot, { outline, cuts }, premises) {
    const whole = premises[0],
      removed = areaSum(premises.slice(1 + 2 * cuts.length));
    if (whole.kind !== 'triangle-area-sq' || !removed) return null;
    const root = radSqrt(whole.value);
    if (!root) return null;
    const area = radSub(root, removed);
    return radSign(area) > 0 ? result(polygonArea(outline, radSquare(area))) : null;
  },
});
export const sectionAreaProjection = makeRule({
  id: 'section.area-projection',
  theorem: {
    inverse: polygonAreaProjectionInverse,
    backwardEarly: true,
    backwardFacts: ['convex-polygon', 'in-plane', 'foot-plane'],
    outputKinds: ['polygon-area-sq'],
    outputs: (binding) => [{ kind: 'polygon-area-sq', cycle: binding.cycle }],
  },
  family: 'stereometry',
  chapter: 'perpendicularity',
  cost: 1,
  print: 'step',
  *bindings(view) {
    const cycles = view.facts.filter((f) => f.claim.kind === 'convex-polygon');
    for (const { claim } of view.facts) {
      if (!view.spend()) return;
      if (claim.kind !== 'angle' || claim.target.kind !== 'planes') continue;
      for (const [first, second] of [
        [claim.target.first, claim.target.second],
        [claim.target.second, claim.target.first],
      ])
        for (const a of cycles)
          for (const b of cycles) {
            if (!view.spend()) return;
            if (a.claim.kind !== 'convex-polygon' || b.claim.kind !== 'convex-polygon' || a.claim.cycle.length !== b.claim.cycle.length)
              continue;
            const targetCycle = a.claim.cycle;
            if (view.requestedPolygons && !view.requestedPolygons.some((cycle) => sameCycle(cycle, targetCycle))) continue;
            for (const order of [b.claim.cycle, [...b.claim.cycle].reverse()])
              for (let start = 0; start < order.length; start++) {
                if (!view.spend()) return;
                yield {
                  kind: 'section.area-projection',
                  cycle: a.claim.cycle,
                  projected: [...order.slice(start), ...order.slice(0, start)],
                  first,
                  second,
                };
              }
          }
    }
  },
  bound: {
    domain: (_view, { cycle, projected }) => validCycle(cycle) && validCycle(projected) && cycle.length === projected.length,
    *select(view, { cycle, projected, first, second }) {
      const expected: Claim[] = [convex(cycle), convex(projected)],
        feet: Claim[] = [];
      for (let at = 0; at < cycle.length; at++) {
        if (!view.spend()) return;
        expected.push({ kind: 'in-plane', point: cycle[at], plane: first }, { kind: 'in-plane', point: projected[at], plane: second });
        if (cycle[at] !== projected[at]) feet.push({ kind: 'foot-plane', point: cycle[at], plane: second, foot: projected[at] });
      }
      const support = boundPremises(view, [...expected, ...feet]);
      if (!support) return;
      for (const area of boundMetric(view, projected))
        for (const angle of view.matching(
          'angle',
          (claim) =>
            claim.target.kind === 'planes' &&
            ((claim.target.first === first && claim.target.second === second) ||
              (claim.target.first === second && claim.target.second === first)) &&
            claim.value.cosSign === 1 &&
            radSign(claim.value.cosSquared) > 0 &&
            radCmp(claim.value.cosSquared, RAD_ONE) <= 0,
        ))
          if (radDiv(area.value, angle.value.cosSquared)) yield [...support, area, angle];
    },
  },
  hypotheses(_snapshot, { cycle, projected, first, second }, facts) {
    if (!validCycle(cycle) || !validCycle(projected) || cycle.length !== projected.length) return null;
    const projectedArea = metric(facts, projected);
    const angle = findClaim(
      facts,
      'angle',
      (c) =>
        c.target.kind === 'planes' &&
        ((c.target.first === first && c.target.second === second) || (c.target.first === second && c.target.second === first)) &&
        c.value.cosSign === 1 &&
        radSign(c.value.cosSquared) > 0 &&
        radCmp(c.value.cosSquared, RAD_ONE) <= 0,
    );
    if (!projectedArea || !angle || !radDiv(projectedArea.value, angle.value.cosSquared)) return null;
    const memberships: Claim[] = [],
      feet: Claim[] = [];
    for (let i = 0; i < cycle.length; i++) {
      memberships.push({ kind: 'in-plane', point: cycle[i], plane: first }, { kind: 'in-plane', point: projected[i], plane: second });
      if (cycle[i] !== projected[i]) feet.push({ kind: 'foot-plane', point: cycle[i], plane: second, foot: projected[i] });
    }
    return [convex(cycle), convex(projected), ...memberships, ...feet, projectedArea, angle];
  },
  conclude(_snapshot, { cycle }, premises) {
    const area = premises.at(-2),
      angle = premises.at(-1);
    if (area?.kind !== 'polygon-area-sq' || angle?.kind !== 'angle') return null;
    const value = radDiv(area.value, angle.value.cosSquared);
    return value ? result(polygonArea(cycle, value)) : null;
  },
});
export const sectionAreaGoal = makeRule({
  id: 'section.area-goal',
  backwardKinds: ['section-area-sq'],
  *backward(view) {
    const goal = view.goal;
    if (goal.kind !== 'section-area-sq' || !validCycle(goal.cycle) || !view.spend()) return;
    yield {
      binding: { kind: 'section.area-goal', plane: goal.plane, cycle: goal.cycle },
      conditions: [],
      premises: [
        { kind: 'section-boundary', plane: goal.plane, cycle: goal.cycle },
        { kind: 'polygon-area-sq', cycle: goal.cycle },
      ],
    };
  },
  family: 'strategy',
  chapter: 'polyhedra',
  cost: 0,
  print: 'inline',
  *bindings(view) {
    for (const { claim } of view.facts) {
      if (!view.spend()) return;
      if (claim.kind === 'section-boundary') yield { kind: 'section.area-goal', plane: claim.plane, cycle: claim.cycle };
    }
  },
  bound: {
    domain: (_view, { cycle }) => validCycle(cycle),
    *select(view, { plane, cycle }) {
      const boundary = view.lookup({ kind: 'section-boundary', plane, cycle });
      if (!boundary) return;
      for (const area of boundMetric(view, cycle)) yield [boundary, area];
    },
  },
  hypotheses(_snapshot, { plane, cycle }, facts) {
    if (!validCycle(cycle)) return null;
    const area = metric(facts, cycle);
    return area ? [{ kind: 'section-boundary', plane, cycle }, area] : null;
  },
  conclude(_snapshot, { plane, cycle }, premises) {
    const area = premises[1];
    return area.kind === 'polygon-area-sq' ? result({ kind: 'section-area-sq', plane, cycle, value: area.value }) : null;
  },
});
/** Convexity guarantees the internal diagonal intersection without introducing a point. */
function diagonalHypotheses(
  { cycle }: Extract<RuleBinding, { kind: 'section.area-perpendicular-diagonals' }>,
  facts: readonly Claim[],
): readonly Claim[] | null {
  if (cycle.length !== 4 || !validCycle(cycle)) return null;
  const [a, b, c, d] = cycle;
  const first = findClaim(facts, 'length-sq', (claim) => sameLine(claim.segment, [a, c]) && radSign(claim.value) > 0);
  const second = findClaim(facts, 'length-sq', (claim) => sameLine(claim.segment, [b, d]) && radSign(claim.value) > 0);
  return first && second ? [convex(cycle), orthogonal([a, c], [b, d]), first, second] : null;
}
export const sectionAreaPerpendicularDiagonals = makeRule({
  id: 'section.area-perpendicular-diagonals',
  backwardKinds: ['polygon-area-sq'],
  *backward(view) {
    const goal = view.goal;
    if (goal.kind !== 'polygon-area-sq' || goal.cycle.length !== 4 || !validCycle(goal.cycle)) return;
    const cycle = goal.cycle as Square;
    const support: Claim[] = [];
    for (const claim of [...(view.factsOfKind?.('convex-polygon') ?? []), ...(view.factsOfKind?.('orthogonal-directions') ?? [])]) {
      if (!view.spend()) return;
      if (claim.kind === 'convex-polygon' && sameCycle(claim.cycle, cycle)) support.push(claim);
      if (claim.kind === 'orthogonal-directions' && factKey(claim) === factKey(orthogonal([cycle[0], cycle[2]], [cycle[1], cycle[3]])))
        support.push(claim);
    }
    // The perpendicularity of the diagonals is the premise to prove where the figure shows it, not a condition to find established.
    const diagonals = orthogonal([cycle[0], cycle[2]], [cycle[1], cycle[3]]);
    if (!support.some((claim) => claim.kind === 'convex-polygon')) return;
    // A rhombus (a square among them) has the perpendicularity from its own sides; that route is already open.
    if (
      !support.some((claim) => claim.kind === 'orthogonal-directions') &&
      (!holds(view.snapshot, diagonals) || holds(view.snapshot, { kind: 'shape', cycle, property: 'rhombus' }))
    )
      return;
    const binding = { kind: 'section.area-perpendicular-diagonals', cycle } as const;
    const premises = diagonalHypotheses(binding, polygonMetricProposals(view.snapshot, cycle, [], view.spend));
    if (premises) yield { binding, premises: premises.map(openPolygonMetric), conditions: [] };
  },
  theorem: {
    backwardFacts: ['convex-polygon', 'orthogonal-directions'],
    reads: ['convex-polygon', 'orthogonal-directions', 'length-sq'],
    outputs: (binding) => {
      return [{ kind: 'polygon-area-sq', cycle: binding.cycle }];
    },
    dependencies: (binding) => ({ points: [...binding.cycle], planes: [] }),
  },
  family: 'planimetry',
  chapter: 'planimetry',
  cost: 1,
  print: 'step',
  *bindings(view) {
    const orthogonals = new Set<string>();
    for (const { claim } of view.facts) {
      if (!view.spend()) return;
      if (claim.kind === 'orthogonal-directions') orthogonals.add(factKey(claim));
    }
    const seen = new Set<string>();
    for (const { claim } of view.facts) {
      if (!view.spend()) return;
      if (claim.kind !== 'convex-polygon' || claim.cycle.length !== 4 || !validCycle(claim.cycle)) continue;
      const [a, b, c, d] = claim.cycle;
      const key = factKey(claim);
      if (seen.has(key) || !orthogonals.has(factKey(orthogonal([a, c], [b, d])))) continue;
      seen.add(key);
      yield { kind: 'section.area-perpendicular-diagonals', cycle: [a, b, c, d] };
    }
  },
  bound: {
    domain: (_view, { cycle }) => cycle.length === 4 && validCycle(cycle),
    *select(view, { cycle }) {
      const [a, b, c, d] = cycle;
      const support = boundPremises(view, [convex(cycle), orthogonal([a, c], [b, d])]);
      if (!support) return;
      for (const first of view.matchingShape<'length-sq'>({ kind: 'length-sq', segment: [a, c] }, (claim) => radSign(claim.value) > 0))
        for (const second of view.matchingShape<'length-sq'>({ kind: 'length-sq', segment: [b, d] }, (claim) => radSign(claim.value) > 0))
          yield [...support, first, second];
    },
  },
  hypotheses: (_snapshot, binding, facts) => diagonalHypotheses(binding, facts),
  conclude(_snapshot, { cycle }, premises) {
    const [first, second] = premises.slice(2);
    return first.kind === 'length-sq' && second.kind === 'length-sq'
      ? result(polygonArea(cycle, radDiv(radMul(first.value, second.value), radFromInt(4))!))
      : null;
  },
});

export const SECTION_AREA_RULES: RuleRegistry = [
  sectionAreaRectangle,
  sectionAreaFan,
  sectionAreaCornerCuts,
  sectionAreaProjection,
  sectionAreaGoal,
  sectionAreaPerpendicularDiagonals,
  sectionAreaTriangleCuts,
];
