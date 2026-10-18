/** Complete-plan comparison and an independent clipped-projection oracle for the reviewed hexagon family. */
import { expect, it } from 'vitest';
import { parseExact } from '../../math/parse';
import { RAD_ONE, RAD_ZERO, radAdd, radDiv, radEq, radFromInt, radMul, radSign, radSquare, radSub, type Rad } from '../../math/rad';
import { vEq, vScale } from '../../math/vec3';
import { reviewedTraceInput } from '../traceOptimization.testSupport';
import { solve } from '../solvers';
import { prepareSection } from './prepare';
import { SECTION_AREA_PLANNERS } from './registry';
import { solvePreparedSection } from './solve';
type Pair = readonly [Rad, Rad];
/** Clip the unit XZ square by 0 <= (x/u+z/v-1)/k <= 1, then use the plane's exact area factor. */
function oracle(us: string, vs: string, ws: string, a: string) {
  const u = parseExact(us),
    v = parseExact(vs),
    w = parseExact(ws),
    r = radSub(RAD_ONE, w),
    iu = radDiv(RAD_ONE, u)!,
    iv = radDiv(RAD_ONE, v)!;
  const k = radSub(radAdd(radMul(r, iu), iv), RAD_ONE);
  let polygon: Pair[] = [
    [RAD_ZERO, RAD_ZERO],
    [RAD_ONE, RAD_ZERO],
    [RAD_ONE, RAD_ONE],
    [RAD_ZERO, RAD_ONE],
  ];
  const height = ([x, z]: Pair) => radSub(radAdd(radMul(x, iu), radMul(z, iv)), RAD_ONE);
  for (const sign of [1, -1]) {
    const value = (p: Pair) => (sign === 1 ? height(p) : radSub(k, height(p))),
      next: Pair[] = [];
    for (let i = 0; i < polygon.length; i++) {
      const p = polygon[i],
        q = polygon[(i + 1) % polygon.length],
        f = value(p),
        g = value(q),
        inside = radSign(f) >= 0,
        other = radSign(g) >= 0;
      if (inside) next.push(p);
      if (inside !== other) {
        const t = radDiv(f, radSub(f, g))!;
        next.push([radAdd(p[0], radMul(t, radSub(q[0], p[0]))), radAdd(p[1], radMul(t, radSub(q[1], p[1])))]);
      }
    }
    polygon = next.filter((p, i) => !next.slice(0, i).some((q) => radEq(p[0], q[0]) && radEq(p[1], q[1])));
  }
  const twice = polygon.reduce((sum, p, i) => {
    const q = polygon[(i + 1) % polygon.length];
    return radAdd(sum, radSub(radMul(p[0], q[1]), radMul(q[0], p[1])));
  }, RAD_ZERO);
  const projected = radDiv(twice, radFromInt(2))!,
    factor = radAdd(RAD_ONE, radDiv(radAdd(radSquare(iu), radSquare(iv)), radSquare(k))!);
  return {
    squared: radMul(radMul(radSquare(projected), factor), radSquare(radSquare(parseExact(a)))),
    points: polygon.map((p) => vScale({ x: p[0], y: radDiv(height(p), k)!, z: p[1] }, parseExact(a))),
  };
}
function inputFor(u: string, v: string, w: string, a = '6') {
  return reviewedTraceInput('supplement1-cube-hexagon', (task) => {
    task.template.params.a = a;
    task.extras = [
      { name: 'K', def: { kind: 'on-line', a: 'A', b: 'B', t: u } },
      { name: 'L', def: { kind: 'on-line', a: 'A', b: 'A1', t: v } },
      { name: 'M', def: { kind: 'on-line', a: 'C1', b: 'D1', t: w } },
    ];
  }).input;
}
it('compares fan, polygon partition and congruence reuse as complete replayed proofs under ordinary budgets', () => {
  const input = { ...inputFor('1/3', '1/3', '1/2'), method: 'synthetic' as const },
    p = prepareSection(input, 'section', SECTION_AREA_PLANNERS);
  if (p.status !== 'ready') throw Error(p.status);
  const results = ['fan.1', 'partition.0.2', 'fan-congruent.1'].map((suffix) => {
    const plan = p.plans.find(
      (plan) => plan.recipe.id.includes('face-trace-closure.0.generated.') && plan.recipe.id.endsWith('.' + suffix),
    );
    if (!plan) throw Error(`No producer: ${suffix}`);
    const r = solvePreparedSection({ ...p, plans: [plan] });
    if (r.status !== 'proved' || r.kind !== 'section') throw Error(`${suffix}: ${r.status}`);
    expect(radEq(r.squaredArea, parseExact('421201/196'))).toBe(true);
    expect(r.solution.steps.every((s) => s.lines.length > 0 && s.cues.length > 0)).toBe(true);
    return r;
  });
  const production = solve('section', input);
  if (!production.ok || production.diagnostics?.kind !== 'semantic-proof') throw Error('No public certificate');
  const search = production.search;
  if (search?.status !== 'searched' || !search.candidates) throw Error('Missing searched candidate diagnostics');
  const winner = production.diagnostics.proof.quality!;
  const comparison = results.map((result) => {
    const attempt = search.attempts.find((attempt) => attempt.id === result.planId);
    const unattempted = search.candidates!.unsearchedPlanIds.includes(result.planId);
    if (!attempt && !unattempted) throw Error(`Missing candidate disposition: ${result.planId}`);
    return {
      plan: result.planId,
      isolated: result.proof.quality!,
      allocated: attempt?.allocatedLimits,
      production: attempt
        ? { outcome: attempt.outcome, reason: attempt.reason, completion: attempt.completion, caps: attempt.stats.caps }
        : 'generated-unattempted',
    };
  });
  // A printed stage count never establishes an improvement: retain full checked work for every approach.
  expect(comparison.every(({ isolated }) => isolated.computations > 0 && isolated.theoremCost > 0)).toBe(true);
  for (const attempt of search.attempts)
    if (attempt.outcome === 'proved' && attempt.quality) expect(winner.cost).toBeLessThanOrEqual(attempt.quality.cost);
  for (let at = 0; at < comparison.length; at++) {
    const row = comparison[at];
    if (row.isolated.cost >= winner.cost) continue;
    // Isolated viability is not production selection: a cheaper unsearched or bounded rival remains explicit.
    const attempt = search.attempts.find((attempt) => attempt.id === row.plan);
    if (!attempt) expect(search.candidates.unsearchedPlanIds).toContain(row.plan);
    else
      expect(
        attempt.completion === 'bounded' ||
          attempt.stats.caps.length > 0 ||
          attempt.allocatedLimits.proposals < results[at].attempts[0].allocatedLimits.proposals,
        JSON.stringify(row),
      ).toBe(true);
  }
  // This family has no admitted projection or strip producer: a projected cut polygon still needs its own boundary and plane-angle proof.
  expect(p.plans.some((plan) => plan.recipe.ruleIds.includes('section.area-projection'))).toBe(false);
}, 120000);
/** Authored points lie on the stated edges; intermediate trace intersections may lie outside the box. */
const sectionPositions = [
  ['1/3', '1/3', '1/2', '6'],
  ['1/4', '2/5', '1/3', '7/3'],
  ['3/4', '2/3', '2/3', '2'],
  ['7/20', '3/4', '1/2', '3'],
  ['3/8', '3/4', '1/2', '5'],
] as const;
it('includes a contour transition in the exact clipping reference positions', () => {
  const sizes = new Set(sectionPositions.map(([u, v, w, a]) => oracle(u, v, w, a).points.length));
  expect(sizes.size).toBeGreaterThan(1);
});
it.each(sectionPositions)(
  'checks exact area and complete boundary at u=%s, v=%s, w=%s, a=%s against clipping',
  (u, v, w, a) => {
    const expected = oracle(u, v, w, a),
      r = solve('section', { ...inputFor(u, v, w, a), method: 'synthetic' });
    if (!r.ok || r.diagnostics?.kind !== 'semantic-proof')
      throw Error(`No checked section ${u}/${v}/${w}: ${r.ok ? 'unchecked' : r.error}`);
    const p = r.diagnostics.proof,
      out = p.applications.find((a) => a.id === p.root.app)!.outputs[p.root.output];
    if (out.kind !== 'section-area-sq') throw Error('Wrong area root');
    expect(radEq(out.value, expected.squared)).toBe(true);
    expect(out.cycle).toHaveLength(expected.points.length);
    expect(out.cycle.every((id) => expected.points.some((point) => vEq(point, p.points[id])))).toBe(true);
  },
  120000,
);
