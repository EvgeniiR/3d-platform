import { expect, it } from 'vitest';
import { parseExact } from '../../math/parse';
import { radEq, radFromRat } from '../../math/rad';
import { rat } from '../../math/rational';
import { addPoint } from '../../model/sceneObjects';
import { findLibraryTask } from '../../tasks/library';
import { libraryInput } from '../../tasks/libraryCorpus.testSupport';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { templateScene } from '../../test/scenes';
import { exteriorPoints } from '../claim/teachingQuality';
import { sameLine } from '../rules/pilotIncidence';
import type { SolveInput } from '../types';
import { solveSection } from './solve';

function rotatedSection(kind: 'section' | 'section-kind', shape: 'cube' | 'box') {
  let scene = shape === 'cube' ? templateScene('cube', { a: '3/2' }) : templateScene('box', { a: '2', b: '3', c: '5' });
  const first = addPoint(scene, { name: 'U', role: 'aux', def: { kind: 'midpoint', a: 'B', b: 'C' } });
  const second = addPoint(first.scene, { name: 'V', role: 'aux', def: { kind: 'midpoint', a: 'A1', b: 'A' } });
  scene = { ...second.scene, points: second.scene.points.map((p, i) => ({ ...p, name: `Q${i + 1}` })) };
  return assembleSolveInput({
    scene,
    taskKind: kind,
    slots: { plane: { refs: ['A1', second.id, 'D', first.id], form: 'parallel-plane' } },
  });
}

function checkedInterior(input: SolveInput, edges: readonly (readonly [string, string])[]) {
  const result = solveSection({ ...input, method: 'traces' }, 'section-kind');
  expect(result.status).toBe('proved');
  if (result.status !== 'proved') return;
  expect(result.sectionKind).toBe('parallelogram');
  expect(exteriorPoints(result.snapshot, result.proof)).toEqual([]);
  expect(result.solution.steps).toHaveLength(6);
  expect(result.derivation.gaps).toEqual([]);
  const similarities = result.solution.steps.flatMap(({ lines }) =>
    lines.filter((line) => line.startsWith('\\triangle') && line.includes('\\sim')),
  );
  expect(similarities).toHaveLength(2);
  expect(similarities.filter((line) => line.includes('=\\dfrac{1}{2}\\overrightarrow'))).toHaveLength(1);
  expect(similarities.filter((line) => line.includes('=-\\dfrac{1}{2}\\overrightarrow'))).toHaveLength(1);
  const positions = result.solution.steps.flatMap(({ lines }) => lines.filter((line) => line.includes('\\in[')));
  expect(positions.filter((line) => line.startsWith('\\overrightarrow') && line.includes('=\\dfrac{1}{4}\\overrightarrow'))).toHaveLength(
    2,
  );
  const divisions = result.proof.applications.flatMap(({ outputs }) => outputs.filter((c) => c.kind === 'division'));
  for (const [index, edge] of edges.entries()) {
    const corner = result.snapshot.section?.goalCorners.find(({ edge: carrier }) => sameLine(edge, carrier));
    expect(corner).toBeDefined();
    const share = radFromRat(rat(index + 1, 4));
    const reverse = radFromRat(rat(3 - index, 4));
    expect(
      divisions.some((d) => d.point === corner?.point && sameLine([d.a, d.b], edge) && radEq(d.t, d.a === edge[0] ? share : reverse)),
    ).toBe(true);
  }
  return result;
}

it('certifies three native edge placements with an interior trace through a face diagonal', () => {
  const task = findLibraryTask('supplement1-cube-kind-parallel-d1cek');
  if (!task) throw Error('Section task unavailable');
  const result = checkedInterior(libraryInput(task).input, [
    ['B', 'B1'],
    ['C', 'C1'],
    ['A', 'A1'],
  ]);
  const midpoint = result?.solution.steps.find(({ definedPoints, defines }) => definedPoints?.includes('M') || defines === 'M');
  const segments = midpoint?.cues.flatMap((cue) => (cue.kind === 'segment' ? (cue.label ?? []) : []));
  expect(segments).toContain('EM');
  expect(segments?.some((label) => label === 'BA₁' || label === 'A₁B')).toBe(true);
  expect(segments?.some((label) => label === 'D₁C' || label === 'CD₁')).toBe(true);
  const reverseCut = result?.solution.steps.find(({ lines }) => lines.some((line) => line.includes('}=-1' + '\\overrightarrow')));
  expect(reverseCut?.note).toMatch(/противоположны|opposite/);
});

it('uses the same interior trace on a rotated, renamed cube with a rational edge', () => {
  checkedInterior(rotatedSection('section-kind', 'cube'), [
    ['C', 'C1'],
    ['D', 'D1'],
    ['B', 'B1'],
  ]);
});

it.each([
  ['cube', '1701/256'],
  ['box', '1201/16'],
] as const)('measures a rotated and renamed %s from the same trace positions', (shape, squaredArea) => {
  const input = { ...rotatedSection('section', shape), method: 'traces' as const };
  const result = solveSection(input, 'section');
  if (result.status !== 'proved') throw Error(result.status);
  expect(radEq(result.squaredArea, parseExact(squaredArea))).toBe(true);
  expect(result.derivation.gaps).toEqual([]);
  expect(result.solution.steps.length).toBeLessThanOrEqual(12);
  expect(exteriorPoints(result.snapshot, result.proof)).toEqual([]);
  expect(result.proof.applications.some(({ rule }) => rule === 'section.area-parallelogram')).toBe(true);
});
