import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { FIGURE_AUTHORITY } from '../rules/figureSources';
import { withCompetitionScope } from '../claim/competitionScope';
import { afterEach, expect, it, vi } from 'vitest';
import { templateScene } from '../../test/scenes';
import type { Scene } from '../../model/types';
import { radDiv, radEq, radSquare } from '../../math/rad';
import { vCross, vDot, vLenSq, vSub } from '../../math/vec3';
import { resolvePoint } from '../claim/truth';
import { replay } from '../claim/replay';
import { planeTriple } from '../claim/planes';
import type { Triple } from '../claim/types';
import { POINT_PLANE_RULES } from '../rules/pointPlaneRegistry';
import { MetricSpine } from '../planning/metricDemands';
import { solvePreparedPointPlane } from './solve';
import { preparePointPlane, type PreparedPointPlaneTask } from './prepare';
import { pointPlaneMethodPolicy } from './pointPlaneMethodPolicy';

afterEach(() => vi.restoreAllMocks());
function prepare(scene: Scene, point: string, triple: Triple, method: 'synthetic' | 'volume' = 'synthetic'): PreparedPointPlaneTask {
  const prepared = preparePointPlane({
    ...assembleSolveInput({ scene, slots: { point: [point], plane: [...triple] } }),
    method,
    chapter: 'volumes',
  });
  if (prepared.status !== 'ready') throw Error(prepared.status);
  expect(FIGURE_AUTHORITY.validate(prepared.source)).toBe(true);
  return prepared;
}
function prove(task: PreparedPointPlaneTask, argument?: 'geometry' | 'volume', owner?: string) {
  const result = withCompetitionScope(
    {
      id: `distance-method-${argument ?? 'any'}-${owner ?? 'ordinary'}`,
      accept: (_competition, _snapshot, proof) => {
        const volume = proof.applications.some((application) => application.rule === 'distance.from-volume');
        return (
          (!argument || (argument === 'volume' ? volume : !volume)) &&
          (!owner ||
            owner !== 'point-plane.reflected-section' ||
            (proof.applications.some((application) => application.rule === 'distance.central-symmetry') &&
              proof.applications.some((application) => application.rule === 'perpendicular.plane-section')))
        );
      },
    },
    () => solvePreparedPointPlane(task, { rules: POINT_PLANE_RULES }),
  );
  expect(result.status, 'reason' in result ? result.reason : '').toBe('proved');
  if (result.status !== 'proved') throw Error(result.status);
  const target = result.checkedProof.applications.find((a) => a.id === result.checkedProof.root.app)!.outputs[
    result.checkedProof.root.output
  ];
  if (target.kind !== 'distance-sq') throw Error('Wrong root');
  const [a, b, c] = planeTriple(task.source, task.question.plane)!.map((p) => resolvePoint(result.snapshot, p)!);
  const point = resolvePoint(result.snapshot, task.question.point)!,
    normal = vCross(vSub(b, a), vSub(c, a));
  const expected = radDiv(radSquare(vDot(vSub(point, a), normal)), vLenSq(normal))!;
  expect(radEq(result.squared, expected)).toBe(true);
  const options = { context: task.context, goalPolicy: pointPlaneMethodPolicy(result.snapshot, target, result.argumentPlan) };
  expect(replay(result.snapshot, result.proof, result.applications, POINT_PLANE_RULES, undefined, FIGURE_AUTHORITY, options).ok).toBe(true);
  expect(
    replay(result.snapshot, result.proof, result.applications, POINT_PLANE_RULES, undefined, { validate: () => false }, options).ok,
  ).toBe(false);
  return result;
}
it('declares box-corner volume from the original native axes without imperative prerequisite builders', () => {
  for (const method of ['ensureLength', 'membership', 'probe', 'commit'] as const)
    vi.spyOn(MetricSpine.prototype, method).mockImplementation(() => {
      throw Error('Imperative distance fallback');
    });
  for (const method of ['synthetic', 'volume'] as const) {
    const result = prove(prepare(templateScene('box', { a: '2', b: '3', c: '5' }), 'A', ['C', 'B1', 'D1'], method), 'volume');
    expect(result.proofBlocks).toBe(5);
    expect(result.checkedProof.applications.some((a) => a.rule === 'volume.box-corners')).toBe(true);
    expect(result.checkedProof.applications.flatMap((a) => a.introduces)).toHaveLength(0);
  }
});
it('retains reflected-section and independent-height arguments across unequal, square and rational dimensions', () => {
  for (const [a, b, c] of [
    ['2', '3', '4'],
    ['2', '2', '3'],
    ['7/3', '5/2', '11/4'],
  ]) {
    const scene = templateScene('box', { a, b, c });
    const geometry = prove(prepare(scene, 'A', ['B', 'D', 'C1']), 'geometry', 'point-plane.reflected-section');
    const rules = geometry.checkedProof.applications.map((a) => a.rule);
    expect(rules).toContain('distance.central-symmetry');
    expect(rules).toContain('perpendicular.plane-section');
    expect(rules.filter((id) => id === 'metric.right-triangle-altitude' || id === 'metric.isosceles-altitude')).toHaveLength(2);
    expect(rules).not.toContain('distance.from-volume');
    const volume = prove(prepare(scene, 'A', ['B', 'D', 'C1'], 'volume'), 'volume');
    expect(volume.checkedProof.applications.some((a) => a.rule === 'volume.base-height')).toBe(true);
  }
}, 60_000);
it('proves the other-diagonal midpoint incidence in either public method without using a coincident coordinate alias', () => {
  const scene = templateScene('box', { a: '2', b: '3', c: '4' });
  scene.points.push({ id: 'O', name: 'O', role: 'aux', def: { kind: 'midpoint', a: 'A', b: 'C' } });
  for (const method of ['synthetic', 'volume'] as const) {
    const result = prove(prepare(scene, 'O', ['B', 'D', 'C1'], method));
    expect(result.checkedProof.applications.some((a) => a.rule === 'section.diagonal-midpoints')).toBe(true);
    expect(result.checkedProof.applications.find((a) => a.id === result.checkedProof.root.app)!.rule).toBe('distance.zero');
  }
});
it('retains signed authored height transfers as open parent distances', () => {
  for (const t of ['-2', '-1/3', '1/2', '3/2', '2']) {
    const scene = templateScene('box', { a: '2', b: '3', c: '4' });
    scene.points.push({ id: 'P', name: 'P', role: 'aux', def: { kind: 'on-line', a: 'A', b: 'B1', t } });
    const task = prepare(scene, 'P', ['A', 'B', 'C']);
    const result = prove(task, 'geometry');
    expect(result.snapshot.sources['definition.P']).toBeDefined();
  }
}, 60_000);
it('retains native host volumes, all three signed scaling ports and checked midline metrics for an equal-share plane', () => {
  for (const method of ['synthetic', 'volume'] as const) {
    const scene = templateScene('box', { a: '2', b: '3', c: '5' });
    for (const [id, b] of [
      ['M', 'B'],
      ['N', 'D'],
      ['K', 'A1'],
    ])
      scene.points.push({ id, name: id, role: 'aux', def: { kind: 'on-line', a: 'A', b, t: '1/3' } });
    const result = prove(prepare(scene, 'A', ['M', 'N', 'K'], method), 'volume');
    expect(result.checkedProof.applications.filter((a) => a.rule === 'volume.affine-scale')).toHaveLength(3);
    expect(result.checkedProof.applications.filter((a) => a.rule === 'section.thales-converse')).toHaveLength(3);
  }
}, 60_000);
