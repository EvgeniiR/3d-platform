import { expect, it } from 'vitest';
import { templateScene } from '../../test/scenes';
import { resolveScene } from '../../model/resolveScene';
import type { Scene } from '../../model/types';
import type { SolveInput } from '../types';
import { POINT_PLANE_RULES } from '../rules/pointPlaneRegistry';
import { preparePointPlane } from './prepare';
import { solvePointPlane } from './solve';

function input(scene: Scene, method: 'synthetic' | 'volume'): SolveInput {
  const resolved = resolveScene(scene);
  const named = (id: string) => ({ id, name: scene.points.find((p) => p.id === id)!.name, position: resolved.byId.get(id)!.position! });
  return { scene, points: resolved.points, slots: { point: [named('A')], plane: ['B', 'D', 'C1'].map(named) }, method } as SolveInput;
}
// The synthetic argument for this box is outside what the bounded search proves.
it.each(['volume'] as const)(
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
