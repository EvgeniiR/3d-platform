/** Native endpoint roles retain their original division proof and exact native direction witnesses. */
import { expect, it } from 'vitest';
import { templateScene } from '../../test/scenes';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { addPoint } from '../../model/sceneObjects';
import { factKey } from '../claim/identity';
import { checkedSectionBoundary } from './boundary.testSupport';
import { sectionTraceProofCertificate } from './traceCertificate';

it.each(['2', '4'])('starts a parallel face trace at a native endpoint without inventing an endpoint division at scale %s', (a) => {
  let scene = templateScene('cube', { a });
  for (const [name, first, second] of [
    ['E', 'A', 'B'],
    ['K', 'D', 'D1'],
  ])
    scene = addPoint(scene, { name, role: 'aux', def: { kind: 'midpoint', a: first, b: second } }).scene;
  scene.points.forEach((point, index) => (point.name = `Teacher${index}`));
  const checked = checkedSectionBoundary(
    assembleSolveInput({ scene, taskKind: 'section', slots: { plane: { form: 'parallel-plane', refs: ['D1', 'C', 'E', 'K'] } } }),
  );
  const certificate = sectionTraceProofCertificate(checked.snapshot, checked.proof)!;
  expect(certificate).not.toBeNull();
  expect(checked.proof.applications.some((app) => app.binding.kind === 'section.division-solve' && app.binding.target.point === 'D1')).toBe(
    true,
  );
  expect(certificate.events.some(({ event }) => !certificate.cycle.includes(event.target))).toBe(true);
  const declarations = checked.proof.applications.filter((app) => app.rule === 'construction.division');
  expect(declarations.every((app) => app.binding.kind === 'construction.division' && app.binding.point !== 'D1')).toBe(true);
});
it.each(['2', '4'])('transfers a checked native diagonal direction to the equivalent three-vertex plane at scale %s', (a) => {
  const scene = templateScene('cube', { a });
  const checked = checkedSectionBoundary(
    assembleSolveInput({ scene, taskKind: 'section', slots: { plane: { form: 'parallel-line', refs: ['B', 'D', 'C', 'D1'] } } }),
  );
  const boundary = checked.store[checked.proof.root.app].outputs[checked.proof.root.output];
  expect(boundary.kind).toBe('section-boundary');
  if (boundary.kind !== 'section-boundary') throw Error('Missing original boundary');
  expect(new Set(boundary.cycle)).toEqual(new Set(['B', 'D', 'A1']));
  expect(checked.proof.applications.flatMap((app) => app.introduces)).toEqual([]);
  expect(checked.proof.applications.some((app) => app.rule === 'section.parallelogram')).toBe(true);
  expect(
    checked.proof.applications
      .flatMap((app) => app.outputs)
      .some(
        (claim) =>
          factKey(claim) ===
          factKey({
            kind: 'parallel-directions',
            first: ['B', 'A1'],
            second: ['C', 'D1'],
          }),
      ),
  ).toBe(true);
});
