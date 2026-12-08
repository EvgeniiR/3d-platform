import { expect, it } from 'vitest';
import { addPoint } from '../../model/sceneObjects';
import { findLibraryTask } from '../../tasks/library';
import { libraryInput } from '../../tasks/libraryCorpus.testSupport';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { templateScene } from '../../test/scenes';
import { auditPublishedSolution } from '../claim/presentationFinalize';
import { checkedTeachingQuality } from '../claim/teachingQuality';
import { solve } from '../solvers';
import type { SolveInput } from '../types';
import { MEASURE_RULES } from './registry';

function projectedLength(input: SolveInput) {
  const result = solve('segment-length', { ...input, method: 'synthetic' });
  if (!result.ok || result.diagnostics?.kind !== 'semantic-proof') throw Error('Expected a checked synthetic length');
  const { proof } = result.diagnostics;
  const root = proof.applications.find(({ id }) => id === proof.root.app);
  expect(root?.binding.kind).toBe('pyramid.projected-median-length');
  expect(auditPublishedSolution(result.solution, result.diagnostics).gaps).toEqual([]);
  return { solution: result.solution, diagnostics: result.diagnostics };
}

it('measures a segment with the projection of the divided lateral edge onto the base median', () => {
  const original = findLibraryTask('supplement1-pyramid-sa-bc')!;
  const result = projectedLength(libraryInput(original).input);
  const { solution: published, diagnostics } = result;
  const { proof, snapshot } = diagnostics;
  if (!snapshot) throw Error('Expected an exact proof snapshot');
  expect(proof.quality?.computations).toBeGreaterThanOrEqual(4); // The median, both legs and the requested length.
  const events = checkedTeachingQuality(snapshot, proof, MEASURE_RULES).events.filter(({ owner }) => owner === proof.root.app);
  expect(events.map(({ technique }) => technique)).toEqual([
    'regular.side-altitude',
    'similarity.parallel-division',
    'section.division-solve',
    'metric.division-length',
    'perpendicular.plane-direction',
    'parallel.perpendicular-transfer',
    'metric.pythagoras',
  ]);
  expect(published.answerTex).toContain('\\sqrt{21}');
  expect(published.steps.flatMap(({ lines }) => lines)).toContain(
    'MN=\\sqrt{MH^2+HN^2}=\\sqrt{3^2+\\left(2\\sqrt{3}\\right)^2}=\\sqrt{21}',
  );
});

it('uses the reversed share on another lateral edge with different height and side length', () => {
  const base = templateScene('pyramid', { n: '3', a: '10', h: '5', origin: 'center' });
  const cut = addPoint(base, { name: 'T', role: 'aux', def: { kind: 'ratio', a: 'S', b: 'C', m: '3', n: '2' } });
  const median = addPoint(cut.scene, { name: 'U', role: 'aux', def: { kind: 'midpoint', a: 'B', b: 'A' } });
  const input = assembleSolveInput({ scene: median.scene, taskKind: 'segment-length', slots: { segment: [median.id, cut.id] } });
  const { solution: published } = projectedLength(input);
  expect(published.answerTex).toContain('\\dfrac{\\sqrt{399}}{3}');
  expect(published.steps.flatMap(({ lines }) => lines).some((row) => row.startsWith('TH=') && row.endsWith('=2'))).toBe(true);
});

it('groups a sum of radicals before multiplying the base median by the remaining share', () => {
  const base = templateScene('pyramid', { n: '3', a: '2+2*sqrt(2)', h: '6', origin: 'center' });
  const cut = addPoint(base, { name: 'M', role: 'aux', def: { kind: 'midpoint', a: 'S', b: 'A' } });
  const median = addPoint(cut.scene, { name: 'N', role: 'aux', def: { kind: 'midpoint', a: 'B', b: 'C' } });
  const input = assembleSolveInput({ scene: median.scene, taskKind: 'segment-length', slots: { segment: [cut.id, median.id] } });
  const rows = projectedLength(input).solution.steps.flatMap(({ lines }) => lines);
  const remaining = rows.find((row) => row.startsWith('HN='));
  expect(remaining).toMatch(/\\dfrac\{2\}\{3\}\\cdot \\left\([^)]*\+[^)]*\\right\)/);
});
