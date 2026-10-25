/** Finite authored-division and diagonal witnesses; coordinates do not authorize premises. */
import { RAD_ONE, radEq, radIsZero, radSub } from '../../math/rad';
import { canonicalLine, compare, stableKey } from '../claim/identity';
import type { LineRef, Square, Triple } from '../claim/types';
import type { ClaimDemand } from '../planning/demandTypes';
import { MetricSpine } from '../planning/metricDemands';
import { appendParallelDirections } from '../planning/schoolConstructions';
import { sectionNativeFaces } from '../rules/sectionIncidence';
import type { PositionPlannerInput, PositionRecipe } from './types';

const key = (line: LineRef) => stableKey(canonicalLine(line));
/** The same polygon up to rotation and reversal. */
const sameCycle = (x: readonly string[], y: readonly string[]) =>
  x.length === y.length &&
  [x, [...x].reverse()].some((order) => order.some((_, shift) => order.every((point, i) => point === y[(i + shift) % y.length])));
const nc = (triangle: Triple): ClaimDemand => ({ kind: 'noncollinear', triangle });
const parallel = (first: LineRef, second: LineRef): ClaimDemand => ({ kind: 'parallel-directions', first, second });
const on = (point: string, line: LineRef): ClaimDemand => ({ kind: 'on-line', point, line });
const member = (point: string, plane: string): ClaimDemand => ({ kind: 'in-plane', point, plane });

export function nativeTriangle(spine: MetricSpine, vertices: readonly string[]): Triple | null {
  const cycle = sectionNativeFaces(spine.base.figure!).find((face) => vertices.every((point) => face.includes(point)));
  if (!cycle) return null;
  const triangle = cycle.filter((point) => vertices.includes(point)) as unknown as Triple;
  if (triangle.length !== 3) return null;
  const plane = spine.carrier([cycle[0], cycle[1], cycle[2]]);
  spine.add({ kind: 'section.native-face', cycle, plane });
  spine.add({ kind: 'section.noncollinear', triangle, cycle }, [{ kind: 'convex-polygon', cycle }]);
  return triangle;
}
export function collinear(spine: MetricSpine, first: LineRef, second: LineRef, carrier: LineRef): boolean {
  carrier = canonicalLine(carrier);
  if (![...first, ...second].every((point) => spine.membership(point, { kind: 'line', line: carrier }))) return false;
  const pair = [canonicalLine(first), canonicalLine(second)].sort((a, b) => compare(key(a), key(b)));
  for (const a of [pair[0], [pair[0][1], pair[0][0]] as LineRef])
    for (const b of [pair[1], [pair[1][1], pair[1][0]] as LineRef])
      spine.add(
        { kind: 'section.collinear-directions', first: a, second: b, carrier },
        [...new Set([...first, ...second])].map((point) => on(point, carrier)),
      );
  return true;
}
/** Both reference orientations are finite representations of the same already-proved triangle. */
export function transferTriangle(spine: MetricSpine, triangle: Triple, reference: Triple): void {
  for (const order of [
    [0, 1, 2],
    [0, 2, 1],
  ]) {
    const t = order.map((i) => triangle[i]) as unknown as Triple,
      r = order.map((i) => reference[i]) as unknown as Triple;
    spine.add({ kind: 'section.noncollinear-transfer', triangle: t, reference: r }, [
      nc(reference),
      parallel([t[0], t[1]], [r[0], r[1]]),
      parallel([t[0], t[2]], [r[0], r[2]]),
    ]);
  }
}
function nonparallel(spine: MetricSpine, triangle: Triple, first: LineRef, second: LineRef): void {
  // The proposer retains the producer's triangle ordering, not the canonical fact ordering.
  for (const t of [triangle, [triangle[0], triangle[2], triangle[1]] as Triple]) {
    const sides: LineRef[] = [
      [t[0], t[1]],
      [t[0], t[2]],
      [t[1], t[2]],
    ];
    const pair = sides.filter((side) => key(side) === key(first) || key(side) === key(second));
    spine.add({ kind: 'section.nonparallel', triangle: t, first: pair[0], second: pair[1] }, [nc(t)]);
  }
}
function finish(spine: MetricSpine, id: string): readonly PositionRecipe[] {
  const recipe = spine.finish(id);
  return recipe ? [recipe] : [];
}

function pyramidParallel({ base, question }: PositionPlannerInput): readonly PositionRecipe[] {
  const figure = base.figure;
  if (
    figure?.kind !== 'regular-pyramid' ||
    figure.base.length !== 4 ||
    (question.kind !== 'prove-lines-parallel' && question.kind !== 'lines-position')
  )
    return [];
  for (const [authored, opposite] of [
    [question.first, question.second],
    [question.second, question.first],
  ] as const) {
    const spine = new MetricSpine(base),
      first = canonicalLine(authored),
      second = canonicalLine(opposite),
      [m, n] = first,
      md = spine.division(m),
      nd = spine.division(n),
      apex = figure.apex;
    if (!md || !nd || ![md.a, md.b].includes(apex) || ![nd.a, nd.b].includes(apex)) continue;
    const a = md.a === apex ? md.b : md.a,
      b = nd.a === apex ? nd.b : nd.a,
      mt = md.a === apex ? md.t : radSub(RAD_ONE, md.t),
      nt = nd.a === apex ? nd.t : radSub(RAD_ONE, nd.t);
    if (!radEq(mt, nt) || radIsZero(mt) || radEq(mt, RAD_ONE)) continue;
    const at = figure.base.indexOf(a),
      bt = figure.base.indexOf(b);
    if (
      at < 0 ||
      bt < 0 ||
      (at - bt + 4) % 2 !== 1 ||
      key(second) !== key(figure.base.filter((point) => point !== a && point !== b) as unknown as LineRef)
    )
      continue;
    const reference = canonicalLine([a, b]),
      plane = spine.carrier([figure.base[0], figure.base[1], figure.base[2]]);
    if (
      !spine.construct(m) ||
      !spine.construct(n) ||
      !nativeTriangle(spine, [apex, a, b]) ||
      !spine.contained(second, plane) ||
      !spine.membership(a, { kind: 'plane', plane }) ||
      !spine.membership(m, { kind: 'line', line: first })
    )
      continue;
    spine.add({ kind: 'section.thales-converse', apex, first: [a, b], second: first }, [nc([apex, a, b]), md, nd]);
    spine.add({ kind: 'regular.parallel-chords', cycle: figure.base, first: reference, second }, [
      { kind: 'regular-polygon', cycle: figure.base },
      { kind: 'square', cycle: figure.base as readonly [string, string, string, string] },
    ]);
    spine.add({ kind: 'parallel.transitive', first, via: reference, second }, [
      parallel(first, reference),
      { kind: 'directed-scale', first, second: [a, b], scale: mt },
      parallel(reference, second),
    ]);
    spine.add({ kind: 'position.native-outside', point: apex, plane, face: figure.base });
    spine.add({ kind: 'position.division-outside', point: m, a, b: apex, plane }, [
      md,
      member(a, plane),
      { kind: 'not-in-plane', point: apex, plane },
    ]);
    spine.add({ kind: 'position.parallel-lines', first, second, witness: { kind: 'outside-plane', point: m, plane } }, [
      parallel(first, second),
      on(m, first),
      { kind: 'line-in-plane', line: second, plane },
      { kind: 'not-in-plane', point: m, plane },
    ]);
    return finish(spine, 'position.division-parallel');
  }
  return [];
}

function skewDivision(input: PositionPlannerInput): readonly PositionRecipe[] {
  const { base, question } = input;
  if (
    base.figure?.kind !== 'regular-tetrahedron' ||
    !('first' in question) ||
    typeof question.first === 'string' ||
    !['prove-lines-skew', 'lines-position'].includes(question.kind)
  )
    return [];
  for (const [crossing, contained] of [
    [question.first, question.second],
    [question.second, question.first],
  ] as readonly (readonly [LineRef, LineRef])[]) {
    for (const outside of crossing)
      for (const d of contained) {
        const n = crossing.find((p) => p !== outside)!,
          m = contained.find((p) => p !== d)!,
          spine = new MetricSpine(base),
          nd = spine.division(n),
          md = spine.division(m),
          native = base.figure.vertices;
        if (!native.includes(outside) || !native.includes(d) || !nd || !md || ![nd.a, nd.b].includes(d)) continue;
        const b = nd.a === d ? nd.b : nd.a,
          c = md.a === b ? md.b : md.b === b ? md.a : null;
        if (!c || new Set([outside, b, c, d]).size !== 4 || ![b, c].every((p) => native.includes(p))) continue;
        const nt = nd.a === b ? nd.t : radSub(RAD_ONE, nd.t),
          mt = md.a === b ? md.t : radSub(RAD_ONE, md.t);
        if (radEq(nt, RAD_ONE) || radIsZero(mt)) continue;
        const cycle = sectionNativeFaces(base.figure).find((face) => !face.includes(outside))!,
          plane = spine.carrier([cycle[0], cycle[1], cycle[2]]);
        if (!spine.construct(n) || !spine.construct(m) || !nativeTriangle(spine, [b, d, c])) continue;
        if (!collinear(spine, [b, d], [b, d], [b, d]) || !collinear(spine, [b, m], [b, c], [b, c])) continue;
        transferTriangle(spine, [b, d, m], [b, d, c]);
        if (!collinear(spine, [d, n], [d, b], [b, d]) || !collinear(spine, [d, m], [d, m], [d, m])) continue;
        transferTriangle(spine, [d, n, m], [d, b, m]);
        if (!spine.contained(canonicalLine(contained), plane) || !spine.membership(n, { kind: 'plane', plane })) continue;
        for (const point of crossing) if (!spine.membership(point, { kind: 'line', line: canonicalLine(crossing) })) return [];
        spine.add({ kind: 'position.native-outside', point: outside, plane, face: cycle });
        spine.add(
          { kind: 'position.skew', first: canonicalLine(crossing), second: canonicalLine(contained), plane, intersection: n, outside },
          [
            { kind: 'line-in-plane', line: contained, plane },
            on(n, crossing),
            member(n, plane),
            on(outside, crossing),
            { kind: 'not-in-plane', point: outside, plane },
            nc([n, ...contained]),
          ],
        );
        return finish(spine, 'position.division-skew');
      }
  }
  return [];
}

function crossingDiagonals({ base, question }: PositionPlannerInput): readonly PositionRecipe[] {
  const figure = base.figure;
  if (question.kind !== 'lines-position' || !figure || (figure.kind !== 'box' && figure.kind !== 'regular-prism')) return [];
  const first = canonicalLine(question.first),
    second = canonicalLine(question.second);
  if (new Set([...first, ...second]).size !== 4) return [];
  // Opposite vertical edges provide the directed side equality for native or diagonal rectangles.
  for (const [a, c] of [first, [first[1], first[0]]] as LineRef[])
    for (const [b, d] of [second, [second[1], second[0]]] as LineRef[]) {
      const vertical = (p: string, q: string) => figure.bottom.some((v, i) => v === p && figure.top[i] === q);
      const nativeEdges = (p: string, q: string, r: string, s: string) => {
        if (vertical(p, q) && vertical(r, s)) return true;
        if (figure.kind === 'box') {
          const bottom = figure.bottom,
            top = figure.top;
          const axes: LineRef[][] = [
            [
              [bottom[0], bottom[1]],
              [bottom[3], bottom[2]],
              [top[0], top[1]],
              [top[3], top[2]],
            ],
            [
              [bottom[0], bottom[3]],
              [bottom[1], bottom[2]],
              [top[0], top[3]],
              [top[1], top[2]],
            ],
          ];
          if (axes.some((axis) => axis.some(([x, y]) => x === p && y === q) && axis.some(([x, y]) => x === r && y === s))) return true;
        }
        return figure.bottom.some(
          (v, i) =>
            v === p &&
            figure.bottom[(i + 1) % figure.bottom.length] === q &&
            figure.top[i] === r &&
            figure.top[(i + 1) % figure.top.length] === s,
        );
      };
      const equality = nativeEdges(a, b, d, c) || nativeEdges(b, a, c, d);
      const quadrilateral = [a, b, c, d] as const;
      // A native face is a convex polygon by the figure and already carries its edge facts: the parallelogram property
      // follows from its two parallel pairs, and the cycle keeps the figure's own order. A diagonal quadrilateral is
      // closed by the directed equality instead.
      const face = sectionNativeFaces(figure).find((native) => native.length === 4 && sameCycle(native, quadrilateral));
      if (!equality && !face) continue;
      const spine = new MetricSpine(base);
      const cycle: Square = (face as Square | undefined) ?? quadrilateral;
      if (face) {
        const [p, q, r, s] = face;
        if (!appendParallelDirections(spine, [p, q], [r, s]) || !appendParallelDirections(spine, [q, r], [s, p])) continue;
        spine.add({ kind: 'section.native-face', cycle: face, plane: spine.carrier([p, q, r]) });
        spine.add({ kind: 'section.shape', cycle, property: 'parallelogram' }, [
          { kind: 'convex-polygon', cycle },
          parallel([p, q], [r, s]),
          parallel([q, r], [s, p]),
        ]);
      } else spine.add({ kind: 'section.parallelogram', cycle }, [{ kind: 'equal-directed-segments', first: [a, b], second: [d, c] }]);
      const triangle: Triple = [a, b, c];
      spine.add({ kind: 'section.noncollinear', triangle, cycle }, [{ kind: 'convex-polygon', cycle }]);
      const o = spine.addAux({ kind: 'midpoint', a: first[0], b: first[1] }, 'K');
      if (!spine.construct(o)) return [];
      const division = spine.division(o)!;
      spine.add({ kind: 'section.diagonal-midpoints', cycle, point: o }, [{ kind: 'shape', cycle, property: 'parallelogram' }, division]);
      if (!collinear(spine, [a, o], [a, c], first) || !collinear(spine, [a, b], [a, b], [a, b])) return [];
      transferTriangle(spine, [a, b, o], [a, b, c]);
      nonparallel(spine, [a, b, o], [o, a], [o, b]);
      // The second incidence is derived from the diagonal theorem, never from the midpoint's coordinates.
      spine.registerDivision(o, b, d, division.t);
      if (!collinear(spine, second, [o, b], second)) return [];
      for (const refFirst of [
        [a, o],
        [o, a],
      ] as LineRef[])
        for (const refSecond of [
          [b, o],
          [o, b],
        ] as LineRef[])
          for (const targetFirst of [first, [first[1], first[0]]] as LineRef[])
            for (const targetSecond of [second, [second[1], second[0]]] as LineRef[])
              spine.add(
                {
                  kind: 'section.nonparallel-transfer',
                  first: targetFirst,
                  second: targetSecond,
                  referenceFirst: refFirst,
                  referenceSecond: refSecond,
                },
                [
                  { kind: 'not-parallel-directions', first: refFirst, second: refSecond },
                  parallel(first, refFirst),
                  parallel(second, refSecond),
                ],
              );
      spine.add({ kind: 'position.intersection', first, second, point: o }, [
        on(o, first),
        on(o, second),
        { kind: 'not-parallel-directions', first, second },
      ]);
      return finish(spine, 'position.crossing-diagonals');
    }
  return [];
}

export function planPositionClosure(input: PositionPlannerInput): readonly PositionRecipe[] {
  if (input.context.method !== 'synthetic' || input.route || !input.base.admission) return [];
  const skew = skewDivision(input);
  if (skew.length) return skew;
  const diagonals = crossingDiagonals(input);
  return diagonals.length ? diagonals : pyramidParallel(input);
}
