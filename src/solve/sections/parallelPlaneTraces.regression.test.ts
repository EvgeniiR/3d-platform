/** Two parallel planes cut by a third: the sides of a section on opposite faces of a box are parallel, by the theorem and not by coordinates. */
import { describe, expect, it } from 'vitest';
import { addPoint } from '../../model/sceneObjects';
import { templateScene } from '../../test/scenes';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { replay } from '../claim/replay';
import { SECTION_AUTHORITY } from '../rules/sectionSources';
import { solve } from '../solvers';
import { SECTION_RULES } from './registry';

const RULE = 'position.parallel-plane-traces';
function input(template: 'cube' | 'box', e: string, k: string) {
  let scene = templateScene(template, template === 'cube' ? { a: '4' } : { a: '4', b: '3', c: '5' });
  scene = addPoint(scene, { name: 'E', role: 'aux', def: { kind: 'on-line', a: 'A', b: 'B', t: e } }).scene;
  scene = addPoint(scene, { name: 'K', role: 'aux', def: { kind: 'on-line', a: 'D', b: 'D1', t: k } }).scene;
  return assembleSolveInput({ scene, taskKind: 'section-kind', slots: { plane: { refs: ['D1', 'C', 'E', 'K'], form: 'parallel-plane' } } });
}

describe('the sides of a section on parallel faces', () => {
  it('reads the opposite faces of an oblique parallelepiped from its parallelogram base', () => {
    let scene = templateScene('parallelepiped', { a: '4', b: '3', angle: '60', h: '4', foot: 'A' });
    scene = addPoint(scene, { name: 'K', role: 'aux', def: { kind: 'midpoint', a: 'C', b: 'C1' } }).scene;
    const given = assembleSolveInput({ scene, taskKind: 'section-kind', slots: { plane: ['A1', 'D1', 'K'] } });
    const school = solve('section-kind', { ...given, method: 'synthetic' });
    if (!school.ok) throw Error(school.error);
    expect(school.solution.argument).toBe('school');
    if (school.diagnostics?.kind !== 'semantic-proof') throw Error('A checked proof is required');
    expect(school.diagnostics.proof.applications.some((app) => app.rule === RULE)).toBe(true);
  });
  it.each([
    ['cube', '1/2', '1/2'],
    ['cube', '1/3', '1/2'],
    ['box', '1/2', '1/2'],
  ] as const)('prove a parallelogram of the %s with E at %s and K at %s', (template, e, k) => {
    const given = input(template, e, k);
    const school = solve('section-kind', { ...given, method: 'synthetic' });
    if (!school.ok) throw Error(school.error);
    const exact = solve('section-kind', { ...given, method: 'coordinate' });
    if (!exact.ok) throw Error(exact.error);
    expect(school.solution.answerTex).toBe(exact.solution.answerTex);
    expect(school.solution.argument).toBe('school');
    if (school.diagnostics?.kind !== 'semantic-proof') throw Error('A checked proof is required');
    const { proof, snapshot } = school.diagnostics;
    const theorem = proof.applications.filter((app) => app.rule === RULE);
    expect(theorem).toHaveLength(2);
    // The theorem stands on its premises: without it the parallel sides have no reason left.
    const applications = proof.applications.filter((app) => app.rule !== RULE);
    const checked = replay(
      snapshot!,
      { root: proof.root, applications: applications.map((app) => app.id) },
      Object.fromEntries(applications.map((app) => [app.id, app])),
      SECTION_RULES,
      undefined,
      SECTION_AUTHORITY,
      { context: proof.context },
    );
    expect(checked.ok).toBe(false);
  });
});
