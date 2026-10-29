import { withCompetitionScope } from '../claim/competitionScope';
import { preparePointPlane } from './prepare';
/** Agent-derived school references: exact formulas, not human-reviewed reference enrollment. */
import { DEEP } from '../../test/deep.testSupport';
import { expect, it } from 'vitest';
import { templateScene } from '../../test/scenes';
import { resolveScene } from '../../model/resolveScene';
import type { Scene } from '../../model/types';
import { parseExact } from '../../math/parse';
import { radAdd, radDiv, radEq, radMul, radSquare } from '../../math/rad';
import { FIGURE_AUTHORITY } from '../rules/figureSources';
import { POINT_PLANE_RULES } from '../rules/pointPlaneRegistry';
import { replay } from '../claim/replay';
import type { SolveInput } from '../types';
import { solvePointPlane, solvePreparedPointPlane } from './solve';
import { pointPlaneMethodPolicy, auditPointPlaneMethod } from './pointPlaneMethodPolicy';

function input(scene: Scene, method: 'synthetic' | 'volume', point = 'A', plane: readonly string[] = ['B', 'D', 'C1']): SolveInput {
  const resolved = resolveScene(scene);
  const named = (id: string) => ({ id, name: scene.points.find((p) => p.id === id)!.name, position: resolved.byId.get(id)!.position! });
  return { scene, points: resolved.points, slots: { point: [named(point)], plane: plane.map(named) }, method } as SolveInput;
}
function schoolSquared(a: string, b: string, c: string) {
  const [x, y, z] = [a, b, c].map((v) => radSquare(parseExact(v)));
  // CH² = a²b²/(a²+b²); altitude² in the perpendicular right triangle is CH²c²/(CH²+c²).
  // Independently, V²=a²b²c²/36 and Heron S²=(a²b²+a²c²+b²c²)/4 give this same 9V²/S².
  return radDiv(radMul(radMul(x, y), z), radAdd(radAdd(radMul(x, y), radMul(x, z)), radMul(y, z)))!;
}
function prove(request: SolveInput, expected: ReturnType<typeof schoolSquared>) {
  const check = (result: ReturnType<typeof solvePointPlane>) => {
    expect(
      result.status,
      `${request.method}: ${'error' in result ? result.error : 'reason' in result ? result.reason : result.status}`,
    ).toBe('proved');
    if (result.status !== 'proved') throw Error(result.status);
    expect(result.squared).toEqual(expected);
    expect(FIGURE_AUTHORITY.validate(result.snapshot)).toBe(true);
    const goal = result.checkedProof.applications.find((app) => app.id === result.checkedProof.root.app)!.outputs[
      result.checkedProof.root.output
    ];
    if (goal.kind !== 'distance-sq') throw Error('Wrong goal');
    const fresh = replay(result.snapshot, result.proof, result.applications, POINT_PLANE_RULES, undefined, FIGURE_AUTHORITY, {
      context: result.checkedProof.context,
      goalPolicy: pointPlaneMethodPolicy(result.snapshot, goal, result.argumentPlan),
    });
    expect(fresh.ok, fresh.ok ? '' : fresh.error).toBe(true);
    expect(auditPointPlaneMethod(result.snapshot, result.checkedProof, goal, result.argumentPlan)).toEqual({ ok: true });
    expect(result.solution.method).toBe(request.method);
    expect(result.solution.steps.every((step) => step.cues.length && step.note)).toBe(true);
    return result;
  };
  const publicResult = check(solvePointPlane(request, { rules: POINT_PLANE_RULES }));
  let result = publicResult;
  if (request.method === 'synthetic') {
    // Public school geometry may use an independently justified volume argument. Verify the new
    // non-volume competitor separately under the unchanged single-plan limits, even when it loses.
    const task = preparePointPlane(request);
    if (task.status !== 'ready') throw Error(task.status);
    result = check(
      withCompetitionScope(
        {
          id: 'reflected-affine-original-proof',
          accept: (_owner, _snapshot, proof) =>
            !proof.applications.some((app) => app.rule === 'distance.from-volume') &&
            proof.applications.some((app) => app.rule === 'distance.central-symmetry') &&
            proof.applications.some((app) => app.rule === 'perpendicular.plane-section'),
        },
        () => solvePreparedPointPlane(task, { rules: POINT_PLANE_RULES }),
      ),
    );
  }
  const rules = result.checkedProof.applications.map((app) => app.rule);
  if (request.method === 'synthetic') {
    expect(result.argumentPlan).toBe('geometry');
    expect(rules).toContain('distance.central-symmetry');
    expect(rules).toContain('distance.equal-transfer');
    expect(rules).toContain('perpendicular.plane-section');
    expect(rules.filter((id) => id === 'metric.right-triangle-altitude' || id === 'metric.isosceles-altitude')).toHaveLength(2);
    expect(rules).not.toContain('distance.from-volume');
    if (result.snapshot.figure?.kind === 'box')
      expect(result.solution.steps.map((step) => step.note).join(' ')).toMatch(/прямоугольники|квадраты/);
  } else {
    expect(result.argumentPlan).toBe('volume');
    expect(rules).toContain('volume.base-height');
    expect(rules).toContain('distance.from-volume');
    expect(rules).not.toContain('distance.central-symmetry');
  }
  expect(result.solution.method).toBe(request.method);
  expect(result.solution.steps.every((step) => step.cues.length && step.note)).toBe(true);
  return result;
}

it('derives both distinct arguments throughout the 64 independent rectangular dimension triples', () => {
  // The default tier takes the triples whose indices sum to a multiple of 3 (21 of the 64), a spread over all three edges.
  const sides = ['2', '3', '4', '6'];
  for (const [i, a] of sides.entries())
    for (const [j, b] of sides.entries())
      for (const [k, c] of sides.entries()) {
        if (!DEEP && (i + j + k) % 3 !== 0) continue;
        const scene = templateScene('box', { a, b, c });
        for (const method of ['synthetic', 'volume'] as const) prove(input(scene, method), schoolSquared(a, b, c));
      }
}, 180_000);

it('retains rational, radical and equivalent original dimension definitions without replacing authority', () => {
  const variants = [
    { a: '7/3', b: '5/2', c: '11/4' },
    { a: 'sqrt(2)', b: '3', c: 'sqrt(5)' },
    { a: '1', b: 'sqrt(3)', c: 'sqrt(6)' },
  ];
  for (const { a, b, c } of variants)
    for (const method of ['synthetic', 'volume'] as const) prove(input(templateScene('box', { a, b, c }), method), schoolSquared(a, b, c));
  for (const params of [
    { definition: 'space-diagonal', a: '2', b: '3', spaceDiagonal: 'sqrt(29)' },
    { definition: 'face-diagonals', baseDiagonal: 'sqrt(13)', faceDiagonalAB: 'sqrt(20)', faceDiagonalAD: '5' },
  ] as Record<string, string>[])
    for (const method of ['synthetic', 'volume'] as const) {
      const request = input(templateScene('box', params), method),
        prepared = preparePointPlane(request);
      if (prepared.status !== 'ready') throw Error(prepared.status);
      expect(POINT_PLANE_RULES.find((rule) => rule.id === 'inverse.box-edge')).toBeDefined();
      const result = prove(request, schoolSquared('2', '3', '4'));
      const consumedGivens = result.checkedProof.applications.filter((app) => app.rule === 'source.admit').flatMap((app) => app.outputs);
      const diagonals =
        params.definition === 'space-diagonal'
          ? [{ segment: ['A', 'C1'], value: params.spaceDiagonal }]
          : [
              { segment: ['A', 'C'], value: params.baseDiagonal },
              { segment: ['A', 'B1'], value: params.faceDiagonalAB },
              { segment: ['A', 'D1'], value: params.faceDiagonalAD },
            ];
      for (const { segment, value } of diagonals)
        expect(
          consumedGivens.some(
            (claim) =>
              claim.kind === 'length-sq' &&
              segment.every((point) => claim.segment.includes(point)) &&
              radEq(claim.value, radSquare(parseExact(value))),
          ),
        ).toBe(true);
      expect(result.snapshot.figure?.kind === 'box' && result.snapshot.figure.mode).toBe(params.definition);
      const inverseOnly = solvePointPlane(request, {
        rules: POINT_PLANE_RULES.map((rule) => (rule.id === 'metric.pythagoras-leg' ? { ...rule, check: () => null } : rule)),
      });
      expect(inverseOnly.status).toBe('proved');
      if (inverseOnly.status !== 'proved') throw Error(inverseOnly.status);
      expect(inverseOnly.checkedProof.applications.some((app) => app.rule === 'inverse.box-edge')).toBe(true);
      expect(radEq(inverseOnly.squared, result.squared)).toBe(true);
      const root = inverseOnly.checkedProof.applications.find((app) => app.id === inverseOnly.checkedProof.root.app)!.outputs[
        inverseOnly.checkedProof.root.output
      ];
      if (root.kind !== 'distance-sq') throw Error('Wrong distance root');
      const restored = replay(
        inverseOnly.snapshot,
        inverseOnly.proof,
        inverseOnly.applications,
        POINT_PLANE_RULES,
        undefined,
        FIGURE_AUTHORITY,
        {
          context: inverseOnly.checkedProof.context,
          goalPolicy: pointPlaneMethodPolicy(inverseOnly.snapshot, root, inverseOnly.argumentPlan),
        },
      );
      expect(restored.ok, restored.ok ? '' : restored.error).toBe(true);
    }
}, 60_000);

it('preserves native role semantics under renamed ids, point order, native orientation and target order', () => {
  for (const reverse of [false, true]) {
    const scene = templateScene('box', { a: '2', b: '3', c: '4' });
    const ids = new Map(scene.points.map((point, i) => [point.id, `legacy-${i}`]));
    scene.points.forEach((point, i) => {
      point.id = ids.get(point.id)!;
      point.name = `V${i}`;
    });
    scene.points.reverse();
    for (const method of ['synthetic', 'volume'] as const) {
      const plane = (reverse ? ['C1', 'D', 'B'] : ['B', 'D', 'C1']).map((id) => ids.get(id)!);
      prove(input(scene, method, ids.get('A')!, plane), schoolSquared('2', '3', '4'));
    }
  }
  for (const [point, plane] of [
    ['C', ['D', 'B', 'A1']],
    ['A1', ['D1', 'B1', 'C']],
  ] as const)
    for (const method of ['synthetic', 'volume'] as const)
      prove(input(templateScene('box', { a: '2', b: '3', c: '4' }), method, point, plane), schoolSquared('2', '3', '4'));
}, 60_000);

it('composes retained directed shares with both independent distance arguments outside the task book', () => {
  for (const t of ['-2', '-1/3', '1/2', '3/2', '2'])
    for (const reverse of [false, true]) {
      const scene = templateScene('box', { a: '2', b: '3', c: '4' });
      scene.points.push({
        id: 'P',
        name: 'P',
        role: 'aux',
        def: { kind: 'on-line', a: reverse ? 'A' : 'B', b: reverse ? 'B' : 'A', t: reverse ? `1-(${t})` : t },
      });
      for (const method of ['synthetic', 'volume'] as const) {
        const result = prove(input(scene, method, 'P'), radMul(radSquare(parseExact(t)), schoolSquared('2', '3', '4')));
        expect(
          result.checkedProof.applications.some(
            (app) => app.rule === (method === 'synthetic' ? 'distance.share-scale' : 'volume.affine-scale'),
          ),
        ).toBe(true);
        expect(result.snapshot.sources['definition.P']).toBeDefined();
        if (t === '-1/3' && !reverse) {
          const note = result.solution.steps.map((step) => step.note).join(' ');
          expect(note).toContain('за точкой B');
          expect(note).not.toMatch(/BP\s*:\s*BA\s*=\s*-/);
          const app = result.checkedProof.applications.find(
            (application) => application.rule === (method === 'synthetic' ? 'distance.share-scale' : 'volume.affine-scale'),
          )!;
          const block = result.plan.blocks.find((candidate) => candidate.applications.some((application) => application.id === app.id))!;
          const lines = result.solution.steps.find((step) => step.id === block.id)!.lines.join(' ');
          expect(lines).not.toContain('-');
        }
      }
    }
}, 60_000);

it('uses the same school composition for a square-based right prism with independently retained prism premises', () => {
  const scene = templateScene('prism', { n: '4', a: '3', h: '5' });
  for (const method of ['synthetic', 'volume'] as const) {
    const result = prove(input(scene, method), schoolSquared('3', '3', '5'));
    expect(result.snapshot.figure?.kind).toBe('regular-prism');
    expect(result.checkedProof.applications.some((app) => app.rule === 'definition.prism')).toBe(true);
    expect(result.checkedProof.applications.some((app) => app.rule === 'definition.box')).toBe(false);
  }
}, 60_000);
