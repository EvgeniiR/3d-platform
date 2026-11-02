import { expect, it } from 'vitest';
import { templateScene } from '../../test/scenes';
import { addPoint } from '../../model/sceneObjects';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { checkedSectionBoundary } from './boundary.testSupport';
import { cubeMidpointChords } from '../rules/cubeMidpointChords';

const cases = [
  { dimensions: { a: '4', b: '4', c: '4' }, path: ['A', 'B', 'C', 'C1'], renamed: false },
  { dimensions: { a: '3', b: '4', c: '5' }, path: ['A', 'A1', 'B1', 'C1'], renamed: true },
  { dimensions: { a: 'sqrt(2)', b: 'sqrt(2)', c: 'sqrt(2)' }, path: ['C1', 'C', 'B', 'A'], renamed: true },
];
it.each(cases)(
  'constructs a central midpoint boundary from original diagonal-parallelogram theorems: $path',
  ({ dimensions, path, renamed }) => {
    let scene = templateScene('box', dimensions);
    for (const [index, name] of ['M', 'N', 'K'].entries())
      scene = addPoint(scene, { name, role: 'aux', def: { kind: 'midpoint', a: path[index], b: path[index + 1] } }).scene;
    if (renamed) scene.points.forEach((point, index) => (point.name = `Teacher${index + 1}`));
    const checked = checkedSectionBoundary(assembleSolveInput({ scene, taskKind: 'section', slots: { plane: ['M', 'N', 'K'] } }));
    const introduced = checked.proof.applications.flatMap((app) => app.introduces);
    expect(introduced).toHaveLength(4);
    expect(introduced.every((point) => checked.snapshot.points[point].definition.kind === 'midpoint')).toBe(true);
    expect(checked.snapshot.section!.goalCorners).toHaveLength(3);
    expect(introduced.filter((point) => !checked.snapshot.section!.goalCorners.some((role) => role.point === point))).toHaveLength(1);
    expect(checked.proof.applications.some((app) => app.rule === 'section.parallelogram-bimedian')).toBe(true);
    expect(checked.proof.applications.some((app) => app.rule === 'section.division-solve')).toBe(false);
    expect(
      checked.proof.applications
        .filter((app) => app.rule === 'section.parallelogram-bimedian')
        .every((app) => app.revision === 2 && app.outputs[0].kind === 'division' && app.outputs[1].kind === 'on-line'),
    ).toBe(true);
    expect(checked.proof.applications.some((app) => app.rule === 'section.diagonal-midpoints')).toBe(true);
    expect(
      checked.proof.applications.some(
        (app) => app.rule === 'construction.line-intersection' || app.rule === 'construction.parallel-intersection',
      ),
    ).toBe(false);
    const heights = new Map<string, number>();
    for (const app of checked.proof.applications)
      heights.set(app.id, 1 + Math.max(0, ...app.premises.map((port) => heights.get(port.app) ?? 0)));
    expect(heights.get(checked.proof.root.app)).toBeLessThanOrEqual(12);
    const claims = checked.proof.applications.flatMap((app) => app.outputs);
    const boundary = claims.find((claim) => claim.kind === 'section-boundary')!;
    if (boundary.kind !== 'section-boundary') throw Error('Missing checked boundary');
    if (new Set(Object.values(dimensions)).size !== 1)
      expect(
        cubeMidpointChords.check(
          checked.snapshot,
          { kind: 'section.cube-midpoint-chords', plane: boundary.plane, cycle: boundary.cycle },
          claims,
        ),
      ).toBeNull();
  },
);
