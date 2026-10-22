import { figureCapabilities } from '../rules/figureCapabilities';
/** Selected lengths use their own metric root; no distance adapter or resolved metric is imported. */
import { RAD_ONE, radDiv, radEq, radFromInt } from '../../math/rad';
import type { LineRef, ProofContext, ProofSnapshot } from '../claim/types';
import { MetricSpine, metricLine as line, lengthDemand as length, orthogonalDemand as orthogonal } from '../planning/metricDemands';
import { BOX_VERTEX_BITS } from '../planning/pointPlaneRecipes';
import { admittedMeasurePoints, finishMeasure } from './divisionRecipes';
import type { MeasureRecipe } from './types';

const HALF = radDiv(RAD_ONE, radFromInt(2))!;
function isosceles(plan: MetricSpine, vertex: string, midpoint: string): boolean {
  const d = plan.division(midpoint);
  if (!d || !radEq(d.t, HALF) || !plan.construct(midpoint)) return false;
  plan.add({ kind: 'metric.isosceles-altitude', vertex, a: d.a, b: d.b, midpoint }, [
    d,
    length(vertex, d.a),
    length(vertex, d.b),
    length(d.a, d.b),
  ]);
  return true;
}
function oppositeMidpoints(base: ProofSnapshot, segment: LineRef): MeasureRecipe | null {
  const f = figureCapabilities(base.figure);
  if (f?.kind !== 'regular-tetrahedron') return null;
  const plan = new MetricSpine(base),
    [m, n] = segment,
    p = plan.division(m),
    q = plan.division(n);
  if (
    !p ||
    !q ||
    !radEq(p.t, HALF) ||
    !radEq(q.t, HALF) ||
    new Set([p.a, p.b, q.a, q.b]).size !== 4 ||
    ![p.a, p.b, q.a, q.b].every((point) => f.vertices.includes(point))
  )
    return null;
  for (const pair of [
    [p.a, p.b],
    [q.a, q.b],
    [p.a, q.a],
    [p.b, q.a],
    [p.a, q.b],
    [p.b, q.b],
  ])
    if (!plan.ensureLength(...(pair as [string, string]))) return null;
  if (!isosceles(plan, q.a, m) || !isosceles(plan, q.b, m) || !isosceles(plan, m, n)) return null;
  return finishMeasure(plan, 'measure.length.opposite-midpoints', 'isosceles-altitude');
}
function pyramidMidpoints(base: ProofSnapshot, segment: LineRef): MeasureRecipe | null {
  const f = figureCapabilities(base.figure);
  if (f?.kind !== 'regular-pyramid' || f.base.length !== 3) return null;
  const plan = new MetricSpine(base),
    m = segment.find((point) => {
      const d = plan.division(point);
      return d && [d.a, d.b].includes(f.apex);
    });
  if (!m) return null;
  const n = segment.find((point) => point !== m)!,
    p = plan.division(m),
    q = plan.division(n);
  if (!p || !q || !radEq(p.t, HALF) || !radEq(q.t, HALF)) return null;
  const a = p.a === f.apex ? p.b : p.a;
  if (!f.base.includes(a) || ![q.a, q.b].every((point) => f.base.includes(point) && point !== a) || q.a === q.b) return null;
  if (
    !plan.construct(m) ||
    !plan.construct(n) ||
    ![line(a, q.a), line(a, q.b), line(q.a, q.b)].every((pair) => plan.ensureLength(...pair)) ||
    !isosceles(plan, a, n)
  )
    return null;
  const o = plan.centre(f.base),
    division = plan.division(o)!,
    height = line(f.apex, o);
  plan.add({ kind: 'metric.division-length', point: o, a: division.a, b: division.b }, [division, length(a, n)]);
  const centre = { kind: 'polygon-centre' as const, point: o, cycle: f.base };
  plan.add({ kind: 'pyramid.height-direction', apex: f.apex, centre: o, base: f.basePlane }, [centre]);
  plan.add({ kind: 'pyramid.stated-height', apex: f.apex, centre: o, base: f.basePlane }, [centre]);
  for (const endpoint of [a, n]) {
    const carrier = line(o, endpoint);
    if (!plan.contained(carrier, f.basePlane)) return null;
    plan.add({ kind: 'perpendicular.plane-direction', normal: height, line: carrier, plane: f.basePlane }, [
      { kind: 'line-perp-plane', line: height, plane: f.basePlane },
      { kind: 'line-in-plane', line: carrier, plane: f.basePlane },
    ]);
    for (const [first, second] of [
      [f.apex, endpoint],
      [endpoint, f.apex],
    ])
      plan.add({ kind: 'metric.pythagoras', at: o, a: first, b: second }, [
        orthogonal(height, carrier),
        length(f.apex, o),
        length(endpoint, o),
      ]);
  }
  plan.add({ kind: 'metric.affine-length', point: m, a: p.a, b: p.b, vertex: n }, [p, length(n, p.a), length(n, p.b), length(p.a, p.b)]);
  return finishMeasure(plan, 'measure.length.pyramid-median', 'segment-metric');
}
function parallelBoxEdges(base: ProofSnapshot, segment: LineRef): MeasureRecipe | null {
  const f = figureCapabilities(base.figure);
  if (f?.kind !== 'box') return null;
  const native = [...f.bottom, ...f.top];
  const bits = (point: string) => BOX_VERTEX_BITS[native.indexOf(point)];
  for (const [k, m] of [segment, [...segment].reverse()]) {
    const plan = new MetricSpine(base),
      p = plan.division(k),
      q = plan.division(m);
    if (!p || !q || !radEq(q.t, HALF) || ![p.a, p.b, q.a, q.b].every((point) => native.includes(point))) continue;
    const axes = (a: string, b: string) => bits(a).flatMap((bit, i) => (bit !== bits(b)[i] ? [i] : [])),
      pa = axes(p.a, p.b),
      qa = axes(q.a, q.b);
    if (pa.length !== 1 || qa.length !== 1 || pa[0] !== qa[0] || [q.a, q.b].includes(p.a) || [q.a, q.b].includes(p.b)) continue;
    const a = p.a,
      b = p.b,
      c = bits(q.a)[pa[0]] === bits(a)[pa[0]] ? q.a : q.b,
      d = c === q.a ? q.b : q.a;
    const h = plan.addAux({ kind: 'midpoint', a, b }, 'H'),
      connector = line(a, c),
      hm = line(h, m);
    if (!plan.construct(h) || !plan.construct(k) || !plan.construct(m) || !plan.ensureLength(a, c)) continue;
    const equality = { kind: 'equal-directed-segments' as const, first: [h, m] as LineRef, second: [a, c] as LineRef };
    plan.add({ kind: 'parallel.midpoint-transfer', a, b, p: c, q: d, h, m }, [
      { kind: 'equal-directed-segments', first: [a, b], second: [c, d] },
      plan.division(h)!,
      q,
    ]);
    plan.add({ kind: 'metric.equal-segment', first: connector, second: hm }, [equality, length(...connector)]);
    if (h !== k) {
      const kh = line(k, h);
      if (!plan.ensureLength(k, h) || !plan.orthogonal(kh, connector)) continue;
      plan.add({ kind: 'parallel.perpendicular-transfer', first: connector, second: hm, normal: kh }, [
        equality,
        orthogonal(connector, kh),
      ]);
      for (const [a, b] of [
        [k, m],
        [m, k],
      ])
        plan.add({ kind: 'metric.pythagoras', at: h, a, b }, [orthogonal(kh, hm), length(k, h), length(m, h)]);
    }
    return finishMeasure(plan, 'measure.length.parallel-box-edges', 'parallel-projection');
  }
  return null;
}
export function selectedLengthRecipes(base: ProofSnapshot, segment: LineRef, _context: ProofContext): readonly MeasureRecipe[] {
  if (!admittedMeasurePoints(base, segment)) return [];
  const elementary = oppositeMidpoints(base, segment) ?? pyramidMidpoints(base, segment) ?? parallelBoxEdges(base, segment),
    recipes: MeasureRecipe[] = elementary ? [elementary] : [];
  const plan = new MetricSpine(base);
  if (plan.ensureLength(...segment)) {
    const recipe = finishMeasure(plan, 'measure.length.metric', 'segment-metric');
    if (recipe) recipes.push(recipe);
  }
  return recipes;
}
