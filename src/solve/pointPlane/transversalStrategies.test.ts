import { withCompetitionScope } from '../claim/competitionScope';
import { expect, it } from 'vitest';
import { templateScene } from '../../test/scenes';
import { resolveScene } from '../../model/resolveScene';
import type { Scene } from '../../model/types';
import type { SolveInput } from '../types';
import { POINT_PLANE_RULES } from '../rules/pointPlaneRegistry';
import { preparePointPlane } from './prepare';
import { solvePointPlane, solvePreparedPointPlane } from './solve';

function input(scene: Scene, method: 'synthetic' | 'volume'): SolveInput {
  const resolved = resolveScene(scene);
  const named = (id: string) => ({ id, name: scene.points.find((p) => p.id === id)!.name, position: resolved.byId.get(id)!.position! });
  return { scene, points: resolved.points, slots: { point: [named('A')], plane: ['B', 'D', 'C1'].map(named) }, method } as SolveInput;
}
function nonVolume(request: SolveInput) {
  const task = preparePointPlane(request);
  if (task.status !== 'ready') throw Error(task.status);
  return withCompetitionScope(
    {
      id: 'reflected-section-original-proof',
      accept: (_owner, _snapshot, proof) =>
        !proof.applications.some((app) => app.rule === 'distance.from-volume') &&
        proof.applications.some((app) => app.rule === 'distance.central-symmetry') &&
        proof.applications.some((app) => app.rule === 'perpendicular.plane-section'),
    },
    () => solvePreparedPointPlane(task, { rules: POINT_PLANE_RULES }),
  );
}
it.each(['synthetic', 'volume'] as const)(
  'derives an unequal-box transversal distance by %s',
  (method) => {
    const request = input(templateScene('box', { a: '2', b: '3', c: '4' }), method);
    const prepared = preparePointPlane(request);
    expect(prepared.status).toBe('ready');
    const result = solvePointPlane(request, { rules: POINT_PLANE_RULES });
    if (result.status !== 'proved')
      throw Error(
        JSON.stringify({
          status: result.status,
          reason: 'reason' in result ? result.reason : '',
          diagnostics:
            'planDiagnostics' in result
              ? result.planDiagnostics.map((p) => ({
                  outcome: p.outcome,
                  reason: p.reason,
                  stats: p.stats,
                  rules: Object.values(p.applications).map((a) => a.rule),
                }))
              : [],
        }),
      );
    expect(result.solution.method).toBe(method);
  },
  60_000,
);

it('freshly refuses a removed symmetry premise rule, a forged source and an omitted independent volume producer', async () => {
  const { replay } = await import('../claim/replay');
  const { FIGURE_AUTHORITY } = await import('../rules/figureSources');
  const { pointPlaneMethodPolicy } = await import('./pointPlaneMethodPolicy');
  const { freezeSnapshot } = await import('../claim/identity');
  for (const method of ['synthetic', 'volume'] as const) {
    const request = input(templateScene('box', { a: '2', b: '3', c: '4' }), method);
    const result = method === 'synthetic' ? nonVolume(request) : solvePointPlane(request, { rules: POINT_PLANE_RULES });
    if (result.status !== 'proved') throw Error(result.status);
    const goal = result.checkedProof.applications.find((app) => app.id === result.checkedProof.root.app)!.outputs[
      result.checkedProof.root.output
    ];
    if (goal.kind !== 'distance-sq') throw Error('Wrong goal');
    const options = {
      context: result.checkedProof.context,
      goalPolicy: pointPlaneMethodPolicy(result.snapshot, goal, result.argumentPlan),
    };
    expect(replay(result.snapshot, result.proof, result.applications, POINT_PLANE_RULES, undefined, FIGURE_AUTHORITY, options).ok).toBe(
      true,
    );
    const blocked = method === 'synthetic' ? 'distance.central-symmetry' : 'volume.base-height';
    expect(
      replay(
        result.snapshot,
        result.proof,
        result.applications,
        POINT_PLANE_RULES.map((rule) => (rule.id === blocked ? { ...rule, check: () => null } : rule)),
        undefined,
        FIGURE_AUTHORITY,
        options,
      ).ok,
    ).toBe(false);
    const producer = result.checkedProof.applications.find((app) => app.rule === blocked)!;
    const incomplete = { ...result.applications };
    delete incomplete[producer.id];
    expect(replay(result.snapshot, result.proof, incomplete, POINT_PLANE_RULES, undefined, FIGURE_AUTHORITY, options).ok).toBe(false);
    const { id: _id, ...retained } = structuredClone(result.snapshot);
    retained.admission!.scene.template!.params.a = '99';
    const forged = freezeSnapshot(retained);
    expect(FIGURE_AUTHORITY.validate(forged)).toBe(false);
    expect(replay(forged, result.proof, result.applications, POINT_PLANE_RULES, undefined, FIGURE_AUTHORITY, options).ok).toBe(false);
    expect(
      replay(result.snapshot, result.proof, result.applications, POINT_PLANE_RULES, undefined, { validate: () => false }, options).ok,
    ).toBe(false);
  }
}, 60_000);

it('refuses degenerate planes, stale retained dimensions and numeric aliases before a school result', () => {
  const scene = templateScene('box', { a: '2', b: '3', c: '4' });
  const repeated = input(scene, 'synthetic');
  repeated.slots.plane = [repeated.slots.plane![0], repeated.slots.plane![0], repeated.slots.plane![2]];
  expect(preparePointPlane(repeated)).toEqual({ status: 'invalid-input', reason: 'geometry' });
  const stale = input(structuredClone(scene), 'synthetic');
  stale.scene!.template!.params.a = '99';
  expect(preparePointPlane(stale)).toEqual({ status: 'outside-framework', reason: 'template' });
  const mismatch = input(scene, 'synthetic');
  mismatch.slots.point![0] = { ...mismatch.slots.point![0], position: mismatch.slots.plane![0].position };
  expect(preparePointPlane(mismatch)).toEqual({ status: 'invalid-input', reason: 'point-mismatch' });
  const alias = structuredClone(scene);
  alias.points.push({ id: 'Q', name: 'Q', role: 'aux', def: { kind: 'coords', x: '0', y: '0', z: '0' } });
  const resolved = resolveScene(alias),
    q = resolved.byId.get('Q')!;
  const request = input(alias, 'synthetic');
  request.slots.point = [{ id: 'Q', name: 'Q', position: q.position! }];
  expect(preparePointPlane(request).status).toBe('outside-framework');
});

it('reserves authored O and H and reuses a square-base centre only through a proved altitude', () => {
  const scene = templateScene('box', { a: '3', b: '3', c: '5' });
  scene.points.push(
    { id: 'O', name: 'O', role: 'aux', def: { kind: 'midpoint', a: 'A', b: 'A1' } },
    { id: 'H', name: 'H', role: 'aux', def: { kind: 'midpoint', a: 'B', b: 'B1' } },
  );
  const result = nonVolume(input(scene, 'synthetic'));
  expect(result.status).toBe('proved');
  if (result.status !== 'proved') throw Error(result.status);
  const auxiliary = Object.keys(result.snapshot.points).filter((id) => result.snapshot.points[id].origin === 'auxiliary');
  expect(auxiliary).toHaveLength(2);
  expect(auxiliary.every((id) => !['O', 'H'].includes(result.rendered.names[id]))).toBe(true);
  expect(scene.points.find((point) => point.id === 'O')!.name).toBe('O');
  expect(scene.points.find((point) => point.id === 'H')!.name).toBe('H');
  expect(result.checkedProof.applications.some((app) => app.rule === 'metric.isosceles-altitude')).toBe(true);
}, 60_000);

it('answers an authored midpoint on the target plane as the shared zero-distance case', async () => {
  const { solve } = await import('../solvers');
  const scene = templateScene('box', { a: '2', b: '3', c: '4' });
  scene.points.push({ id: 'M', name: 'M', role: 'aux', def: { kind: 'midpoint', a: 'A', b: 'C' } });
  const resolved = resolveScene(scene);
  for (const method of ['synthetic', 'volume'] as const) {
    const request = input(scene, method);
    request.slots.point = [{ id: 'M', name: 'M', position: resolved.byId.get('M')!.position! }];
    const result = solve('distance-point-plane', request);
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.solution.answerTex).toMatch(/= 0$/);
  }
}, 60_000);
