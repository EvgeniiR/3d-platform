/** Bounded perturbations exercise the public source-owned proof path, not a plan fixture. */
import { afterEach, expect, it } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { parseExact } from '../../math/parse';
import { radEq } from '../../math/rad';
import { templateScene } from '../../test/scenes';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { replay } from '../claim/replay';
import { SECTION_AUTHORITY } from '../rules/sectionSources';
import { sectionGoalPolicy } from './goalPolicy';
import { SECTION_RULES } from './registry';
import { solveSection } from './solve';
import type { Scene } from '../../model/types';

afterEach(() => setAppLocale('ru'));

function checked(scene: Scene, plane: string[] | { form: 'parallel-line'; refs: string[] }, squared: string, ceiling = 8) {
  const result = solveSection({ ...assembleSolveInput({ scene, taskKind: 'section', slots: { plane } }), method: 'synthetic' }, 'section');
  expect(
    result.status,
    result.status === 'proved' ? '' : JSON.stringify({ status: result.status, reason: 'reason' in result ? result.reason : undefined }),
  ).toBe('proved');
  if (result.status !== 'proved' || result.kind !== 'section') throw Error(result.status);
  expect(radEq(result.squaredArea, parseExact(squared))).toBe(true);
  expect(result.derivation.gaps).toEqual([]);
  expect(
    replay(
      result.snapshot,
      result.candidate,
      result.store,
      SECTION_RULES,
      { auxiliaries: 3, goalCorners: result.snapshot.section!.goalCorners.length },
      SECTION_AUTHORITY,
      { context: result.proof.context, goalPolicy: sectionGoalPolicy(result.snapshot, result.proof.context) },
    ).ok,
  ).toBe(true);
  expect(result.proof.applications.some((app) => app.rule === 'section.boundary')).toBe(true);
  expect(result.proof.applications.some((app) => app.rule === 'section.area-goal')).toBe(true);
  expect(result.visibleSteps).toBeLessThanOrEqual(ceiling);
  return result;
}

it.each([
  ['2', ['B', 'D', 'A1'], '12'],
  ['sqrt(2)', ['A1', 'B', 'D'], '3'],
  ['7/3', ['D', 'A1', 'B'], '2401/108'],
] as const)(
  'keeps a complete native triangle proof at scale %s with reordered plane and irrelevant authored points',
  (a, plane, squared) => {
    const scene = templateScene('cube', { a });
    scene.points.forEach((point, at) => {
      point.name = `Teacher${at}`;
    });
    scene.points.push({ id: 'unused', name: 'Unrelated', role: 'aux', def: { kind: 'midpoint', a: 'C', b: 'C1' } });
    scene.points.reverse();
    const result = checked(scene, [...plane], squared);
    expect(result.solution.steps.flatMap((step) => [step.title, step.note, ...step.lines]).join('\n')).not.toContain('Unrelated');
    expect(result.solution.answerTex).toBeTruthy();
  },
);

it.each([
  ['1/3', '3/4'],
  ['1/2', '243/64'],
  ['2/3', '12'],
  ['1', '243/4'],
])('proves the equal-share cube corner triangle at edge share %s', (t, squared) => {
  const scene = templateScene('cube', { a: '3' });
  for (const [id, b] of [
    ['M', 'B'],
    ['N', 'D'],
    ['K', 'A1'],
  ])
    scene.points.push({ id, name: `Teacher${id}`, role: 'aux', def: { kind: 'on-line', a: 'A', b, t } });
  const result = checked(scene, ['K', 'N', 'M'], squared);
  expect(result.solution.steps.flatMap((step) => [step.title, step.note, ...step.lines]).join('\n')).toContain('Teacher');
});

it('retains the same endpoint section when each authored edge is reversed and its share is zero', () => {
  const scene = templateScene('cube', { a: '3' });
  for (const [id, a] of [
    ['M', 'B'],
    ['N', 'D'],
    ['K', 'A1'],
  ])
    scene.points.push({ id, name: `Teacher${id}`, role: 'aux', def: { kind: 'on-line', a, b: 'A', t: '0' } });
  checked(scene, ['M', 'K', 'N'], '243/4');
});

it('refuses a collapsed equal-share plane instead of treating the numeric corner as a section', () => {
  const scene = templateScene('cube', { a: '3' });
  for (const [id, b] of [
    ['M', 'B'],
    ['N', 'D'],
    ['K', 'A1'],
  ])
    scene.points.push({ id, name: id, role: 'aux', def: { kind: 'on-line', a: 'A', b, t: '0' } });
  const result = solveSection(
    { ...assembleSolveInput({ scene, taskKind: 'section', slots: { plane: ['M', 'N', 'K'] } }), method: 'synthetic' },
    'section',
  );
  expect(result.status).not.toBe('proved');
});

it('shares one checked fourth midpoint without extra mathematical work under point and language perturbations', () => {
  const results = [false, true].map((perturbed) => {
    const scene = templateScene('tetrahedron', { a: '6' });
    for (const [id, a, b] of [
      [perturbed ? 'P1' : 'M', 'A', 'B'],
      [perturbed ? 'P2' : 'N', 'A', 'C'],
      [perturbed ? 'P3' : 'K', 'C', 'D'],
    ])
      scene.points.push({ id, name: perturbed ? `Teacher${id}` : id, role: 'aux', def: { kind: 'midpoint', a, b } });
    if (perturbed) {
      scene.points.push({ id: 'noise', name: 'Unrelated', role: 'aux', def: { kind: 'midpoint', a: 'A', b: 'D' } });
      scene.points.reverse();
      setAppLocale('en');
    }
    // Bilingual publication can split the same mathematical work into different cards.
    const result = checked(scene, perturbed ? ['P3', 'P1', 'P2'] : ['M', 'N', 'K'], '81', 10);
    const introduced = result.proof.applications.flatMap((app) => app.introduces);
    expect(new Set(introduced).size).toBe(introduced.length);
    expect(result.snapshot.section!.goalCorners).toHaveLength(1);
    const corner = result.snapshot.section!.goalCorners[0].point;
    expect(
      result.proof.applications.some((app) =>
        app.outputs.some((output) => output.kind === 'section-boundary' && output.cycle.includes(corner)),
      ),
    ).toBe(true);
    expect(result.proof.applications.filter((app) => app.introduces.includes(corner))).toHaveLength(1);
    return result;
  });
  expect(results[1].selection!.score).toBeLessThanOrEqual(results[0].selection!.score);
});

it('does not replace relative construction premises with numerically equal fixed coordinates', () => {
  const scene = templateScene('cube', { a: '3' });
  for (const [id, x, y, z] of [
    ['M', '1', '0', '0'],
    ['N', '0', '1', '0'],
    ['K', '0', '0', '1'],
  ])
    scene.points.push({ id, name: id, role: 'aux', def: { kind: 'coords', x, y, z } });
  const result = solveSection(
    { ...assembleSolveInput({ scene, taskKind: 'section', slots: { plane: ['M', 'N', 'K'] } }), method: 'synthetic' },
    'section',
  );
  expect(result.status).not.toBe('proved');
});
