/** Native box linear-angle strategies with theorem-derived plane intersections. */
import { radEq } from '../../math/rad';
import { compare, stableKey } from '../claim/identity';
import { planeTriple } from '../claim/planes';
import type { FigureSource, LineRef, Square } from '../claim/types';
import { readsByTangent } from '../rules/angleMetric';
import { AngleMetricSpine } from './metricDemands';
import type { AnglePlanRecipe, AngleStrategyInput, ClaimDemand } from './types';

const length = (segment: LineRef): ClaimDemand => ({ kind: 'length-sq', segment });
const on = (point: string, line: LineRef): ClaimDemand => ({ kind: 'on-line', point, line });
const inside = (point: string, plane: string): ClaimDemand => ({ kind: 'in-plane', point, plane });
const ortho = (first: LineRef, second: LineRef): ClaimDemand => ({ kind: 'orthogonal-directions', first, second });
const pair = (a: string, b: string): LineRef => [a, b].sort(compare) as unknown as LineRef;
const samePair = (a: LineRef, b: LineRef) => stableKey(pair(...a)) === stableKey(pair(...b));

interface BoxFace {
  readonly cycle: Square;
  readonly across: Square;
  readonly square: boolean;
}
/** Six native face frames, with the corresponding vertex on the opposite face. */
function boxFaces(figure: Extract<FigureSource, { kind: 'box' }>): readonly BoxFace[] {
  const b = figure.bottom,
    t = figure.top;
  return [
    { cycle: b, across: t, square: radEq(figure.edges[0], figure.edges[1]) },
    { cycle: t, across: b, square: radEq(figure.edges[0], figure.edges[1]) },
    ...b.map((point, i): BoxFace => ({
      cycle: [point, b[(i + 1) % 4], t[(i + 1) % 4], t[i]],
      across: [b[(i + 3) % 4], b[(i + 2) % 4], t[(i + 2) % 4], t[(i + 3) % 4]],
      square: radEq(figure.edges[i % 2], figure.edges[2]),
    })),
  ];
}

function rightRatio(spine: AngleMetricSpine, at: string, first: string, second: string, right: string) {
  const legs = [at, first, second].filter((point) => point !== right);
  for (const [a, b] of [
    [first, second],
    [second, first],
  ])
    spine.add({ kind: readsByTangent(spine.snapshot, at, a, b, right) ? 'angle.right-tangent' : 'angle.right-ratio', at, a, b, right }, [
      ortho([right, legs[0]], [right, legs[1]]),
      length([right, legs[0]]),
      length([right, legs[1]]),
    ]);
}

/** A native rectangle supplies a positive directed transport, never a substitute side ID. */
function planNativeBoxDihedral(input: AngleStrategyInput): AnglePlanRecipe | null {
  const f = input.base.figure;
  if (input.question.kind !== 'dihedral-edge' || f?.kind !== 'box') return null;
  const { first, second } = input.question.target,
    edge = pair(...input.question.target.edge);
  for (const { cycle, across } of boxFaces(f))
    for (const [side, raised] of [
      [first, second],
      [second, first],
    ]) {
      const index = cycle.indexOf(side);
      if (index < 0 || edge.includes(side)) continue;
      const foot = cycle[(index + 1) % 4],
        other = cycle[(index + 2) % 4],
        ray = cycle[(index + 3) % 4];
      // Both cyclic directions name the same finite native role pattern.
      const reversedFoot = ray,
        reversedRay = foot;
      for (const [a, c] of [
        [foot, ray],
        [reversedFoot, reversedRay],
      ]) {
        if (!samePair(edge, [a, other]) || across[cycle.indexOf(c)] !== raised) continue;
        const spine = new AngleMetricSpine(input.base),
          face = spine.carrier([other, c, raised]);
        if (!spine.ensureLength(other, c) || !spine.ensureLength(c, raised) || !spine.contained(pair(other, raised), face)) return null;
        for (const point of edge) if (!spine.membership(point, { kind: 'line', line: edge })) return null;
        spine.add({ kind: 'perpendicular.plane-direction', normal: edge, line: pair(other, raised), plane: face }, [
          { kind: 'line-perp-plane', line: edge, plane: face },
          { kind: 'line-in-plane', line: pair(other, raised), plane: face },
        ]);
        for (const [point, at] of [
          [side, a],
          [raised, other],
        ])
          spine.add({ kind: 'projection.foot-line', point, foot: at, line: edge }, [on(at, edge), ortho([at, point], edge)]);
        rightRatio(spine, other, c, raised, c);
        spine.add(
          {
            kind: 'angle.dihedral-realization',
            edge,
            first,
            second,
            firstFoot: first === side ? a : other,
            secondFoot: second === side ? a : other,
            at: other,
            firstRay: first === side ? c : raised,
            secondRay: second === side ? c : raised,
          },
          [
            { kind: 'foot-line', point: side, line: edge, foot: a },
            { kind: 'foot-line', point: raised, line: edge, foot: other },
            on(other, edge),
            { kind: 'equal-directed-segments', first: [other, c], second: [a, side] },
            { kind: 'angle', target: { kind: 'rays', at: other, first: c, second: raised } },
          ],
        );
        return spine.finish('dihedral.native-box-transport');
      }
    }
  return null;
}

/** Only an unsigned plane target may choose the native corner below its other side witness. */
function planNativeBoxPlanes(input: AngleStrategyInput): AnglePlanRecipe | null {
  const f = input.base.figure;
  if (input.question.kind !== 'angle-planes' || f?.kind !== 'box') return null;
  const { first, second } = input.question.target;
  for (const [base, oblique] of [
    [first, second],
    [second, first],
  ]) {
    const baseTriple = planeTriple(input.base, base),
      obliqueTriple = planeTriple(input.base, oblique);
    if (!baseTriple || !obliqueTriple) continue;
    for (const { cycle, across, square } of boxFaces(f)) {
      if (!square || !baseTriple.every((point) => cycle.includes(point))) continue;
      const common = obliqueTriple.filter((point) => cycle.includes(point));
      const raised = obliqueTriple.find((point) => !cycle.includes(point));
      if (common.length !== 2 || !raised || (cycle.indexOf(common[0]) + 2) % 4 !== cycle.indexOf(common[1])) continue;
      const at = across.indexOf(raised),
        side = cycle[at];
      if (at < 0 || common.includes(side)) continue;
      const edge = pair(common[0], common[1]),
        spine = new AngleMetricSpine(input.base);
      const h = spine.addAux({ kind: 'midpoint', a: edge[0], b: edge[1] }, 'H');
      if (
        !spine.construct(h) ||
        !spine.pythagoras(side, ...edge) ||
        !edge.every((point) => spine.pythagoras(side, point, raised)) ||
        !spine.membership(h, { kind: 'line', line: edge }) ||
        !spine.contained(pair(side, h), base)
      )
        return null;
      const division = spine.division(h)!;
      for (const vertex of [side, raised])
        spine.add({ kind: 'metric.isosceles-altitude', vertex, a: division.a, b: division.b, midpoint: h }, [
          division,
          length([vertex, division.a]),
          length([vertex, division.b]),
          length(edge),
        ]);
      spine.add({ kind: 'perpendicular.plane-direction', normal: pair(side, raised), line: pair(side, h), plane: base }, [
        { kind: 'line-perp-plane', line: pair(side, raised), plane: base },
        { kind: 'line-in-plane', line: pair(side, h), plane: base },
      ]);
      rightRatio(spine, h, side, raised, side);
      const firstSide = first === base ? side : raised,
        secondSide = second === base ? side : raised;
      spine.add(
        { kind: 'angle.linear-dihedral', edge, first: firstSide, second: secondSide, firstFoot: h, secondFoot: h, translated: secondSide },
        [
          on(h, edge),
          ortho([h, side], edge),
          ortho([h, raised], edge),
          { kind: 'angle', target: { kind: 'rays', at: h, first: side, second: raised } },
        ],
      );
      for (const plane of [first, second]) for (const point of edge) if (!spine.membership(point, { kind: 'plane', plane })) return null;
      if (!spine.membership(firstSide, { kind: 'plane', plane: first }) || !spine.membership(secondSide, { kind: 'plane', plane: second }))
        return null;
      spine.add({ kind: 'angle.planes', first, second, edge, firstSide, secondSide }, [
        ...edge.map((point) => inside(point, first)),
        ...edge.map((point) => inside(point, second)),
        inside(firstSide, first),
        inside(secondSide, second),
        { kind: 'angle', target: { kind: 'dihedral', edge, first: firstSide, second: secondSide } },
      ]);
      return spine.finish('dihedral.native-box-plane-section');
    }
  }
  return null;
}

/** A plane through an opposite-face edge meets the native face in its parallel opposite edge. */
function planNativeBoxParallelIntersection(input: AngleStrategyInput): AnglePlanRecipe | null {
  const f = input.base.figure;
  if (input.question.kind !== 'angle-planes' || f?.kind !== 'box') return null;
  const { first, second } = input.question.target;
  for (const [base, oblique] of [
    [first, second],
    [second, first],
  ]) {
    const baseTriple = planeTriple(input.base, base),
      obliqueTriple = planeTriple(input.base, oblique);
    if (!baseTriple || !obliqueTriple) continue;
    for (const { cycle, across } of boxFaces(f)) {
      if (!baseTriple.every((point) => cycle.includes(point))) continue;
      for (let i = 0; i < 4; i++) {
        const raisedEdge = pair(across[i], across[(i + 1) % 4]);
        for (const offset of [2, 3]) {
          const through = cycle[(i + offset) % 4],
            other = cycle[(i + 5 - offset) % 4];
          if (!obliqueTriple.includes(through) || !raisedEdge.every((point) => obliqueTriple.includes(point))) continue;
          const below = cycle[(i + (offset === 2 ? 1 : 0)) % 4],
            raised = across[cycle.indexOf(below)];
          const edge = pair(through, other),
            spine = new AngleMetricSpine(input.base);
          // Every incidence has a school producer: the missing vertex is not admitted from coordinates.
          if (!spine.contained(raisedEdge, oblique) || !spine.membership(through, { kind: 'plane', plane: oblique })) return null;
          spine.add({ kind: 'section.direction-contained', line: raisedEdge, plane: oblique }, [
            { kind: 'line-in-plane', line: raisedEdge, plane: oblique },
          ]);
          spine.add({ kind: 'section.parallel-membership', point: other, through, direction: raisedEdge, plane: oblique }, [
            inside(through, oblique),
            { kind: 'parallel-directions', first: edge, second: raisedEdge },
            { kind: 'direction-in-plane', line: raisedEdge, plane: oblique },
          ]);
          if (
            !spine.ensureLength(through, below) ||
            !spine.ensureLength(below, raised) ||
            !spine.orthogonal([below, through], [below, raised]) ||
            !spine.orthogonal([through, below], edge) ||
            !spine.orthogonal([through, raised], edge) ||
            !spine.membership(through, { kind: 'line', line: edge })
          )
            return null;
          rightRatio(spine, through, below, raised, below);
          const firstSide = first === base ? below : raised,
            secondSide = second === base ? below : raised;
          spine.add(
            {
              kind: 'angle.linear-dihedral',
              edge,
              first: firstSide,
              second: secondSide,
              firstFoot: through,
              secondFoot: through,
              translated: secondSide,
            },
            [
              on(through, edge),
              ortho([through, below], edge),
              ortho([through, raised], edge),
              { kind: 'angle', target: { kind: 'rays', at: through, first: below, second: raised } },
            ],
          );
          for (const point of edge) if (!spine.membership(point, { kind: 'plane', plane: base })) return null;
          if (!spine.membership(below, { kind: 'plane', plane: base }) || !spine.membership(raised, { kind: 'plane', plane: oblique }))
            return null;
          spine.add({ kind: 'angle.planes', first, second, edge, firstSide, secondSide }, [
            ...edge.map((point) => inside(point, first)),
            ...edge.map((point) => inside(point, second)),
            inside(firstSide, first),
            inside(secondSide, second),
            { kind: 'angle', target: { kind: 'dihedral', edge, first: firstSide, second: secondSide } },
          ]);
          return spine.finish('dihedral.native-box-parallel-intersection');
        }
      }
    }
  }
  return null;
}

/** The supported native box role patterns compete with the general transverse-triangle recipe. */
export function planNativeBoxAngle(input: AngleStrategyInput): AnglePlanRecipe | null {
  return planNativeBoxDihedral(input) ?? planNativeBoxPlanes(input) ?? planNativeBoxParallelIntersection(input);
}
