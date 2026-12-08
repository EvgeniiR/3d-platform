import { sectionProofFixture } from './proof.testSupport';
/** Ordinary source search and fresh replay precede the shared teaching layout. */
import { afterEach, expect, it } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { radEq } from '../../math/rad';
import { vEq } from '../../math/vec3';
import { findLibraryTask, loadLibraryTask } from '../../tasks/library';
import { libraryInput } from '../../tasks/libraryCorpus.testSupport';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { GENERAL_BOOK_FIXTURES } from '../bench/references.general-source-fixtures';
import { GENERAL_SOURCE_REFERENCES } from '../bench/references.general-source';
import { replay } from '../claim/replay';
import { SECTION_AUTHORITY } from '../rules/sectionSources';
import { sectionGoalPolicy } from './goalPolicy';
import { solve } from '../solvers';
import { auditPublishedSolution } from '../claim/presentationFinalize';
import { SECTION_EXTENSIONS } from './presentationContract';
import { SECTION_RULES } from './registry';
it('derives the MNK section area through its projection, within three auxiliaries and without affine length formulas', () => {
  const loaded = loadLibraryTask(GENERAL_BOOK_FIXTURES[3]);
  if (!loaded.ok) throw Error(loaded.error);
  const input = {
    ...assembleSolveInput({ scene: loaded.loaded.scene, taskKind: 'section', slots: loaded.loaded.slots }),
    method: 'synthetic' as const,
  };
  const result = sectionProofFixture(input, 'synthetic');
  const { snapshot, recipe } = result;
  const checked = replay(snapshot, result.candidate, result.store, SECTION_RULES, result.attempts[0].allocatedLimits, SECTION_AUTHORITY, {
    context: result.proof.context,
    goalPolicy: sectionGoalPolicy(snapshot, result.proof.context),
  });
  expect(checked.ok, !checked.ok ? checked.error : '').toBe(true);
  if (!checked.ok) return;
  const root = checked.proof.applications.find((app) => app.id === checked.proof.root.app)!.outputs[checked.proof.root.output],
    reference = GENERAL_SOURCE_REFERENCES.find((r) => r.task === GENERAL_BOOK_FIXTURES[3].id && r.method === 'synthetic')!;
  if (root.kind !== 'section-area-sq' || !('squared' in reference.expected)) throw Error('Area root expected');
  expect(radEq(root.value, reference.expected.squared)).toBe(true);
  expect(checked.proof.applications.some((app) => app.rule === 'section.area-projection')).toBe(true);
  expect(checked.proof.applications.some((app) => app.rule === 'metric.affine-length')).toBe(false);
  // The projected area comes from the corners of the base triangle, by the theorem on triangles with a common angle.
  for (const rule of ['section.area-triangle-cuts', 'area.common-angle'])
    expect(
      checked.proof.applications.some((app) => app.rule === rule),
      rule,
    ).toBe(true);
  expect(Object.keys(recipe.auxiliaries).filter((id) => !recipe.goalCorners.some((p) => p.point === id)).length).toBeLessThanOrEqual(3);
});

afterEach(() => setAppLocale('ru'));

it('reads an exterior trace with ordinary lengths after renaming and changing a base edge', () => {
  setAppLocale('en');
  const task = GENERAL_BOOK_FIXTURES[3];
  const loaded = loadLibraryTask({ ...task, template: { ...task.template, params: { ...task.template.params, a: '8' } } });
  if (!loaded.ok) throw Error(loaded.error);
  const { scene, slots } = loaded.loaded;
  scene.points.reverse();
  scene.points.forEach((point, i) => (point.name = `V${i + 1}`));
  const input = assembleSolveInput({ scene, taskKind: 'section', slots });
  const result = solve('section', { ...input, method: 'traces' });
  if (!result.ok || result.diagnostics?.kind !== 'semantic-proof') throw Error('Expected a replayed trace argument');
  expect(result.solution.answerTex).toContain('2\\sqrt{34}');
  const { applications } = result.diagnostics.proof;
  expect(applications.some(({ rule }) => rule === 'construction.midpoint')).toBe(true);
  expect(applications.some(({ rule }) => rule === 'perpendicular.plane-section')).toBe(false);
  const { steps } = result.solution;
  const note = steps.map((step) => step.note).join(' ');
  expect(note).toContain('lies between');
  expect(applications.some(({ binding }) => binding.kind === 'metric.right-triangle-offset-altitude')).toBe(true);
  expect(applications.some(({ binding }) => binding.kind === 'section.area-projection')).toBe(true);
  expect(steps.flatMap((step) => step.lines).join(' ')).toContain('=4+2=6');
  expect(auditPublishedSolution(result.solution, result.diagnostics, SECTION_EXTENSIONS).gaps).toEqual([]);
});

it.each([
  ['book dimensions', false, '\\dfrac{3\\sqrt{41}}{2}'],
  ['rescaled figure with renamed points', true, '6\\sqrt{41}'],
] as const)('identifies the linear angle before computing its cosine on the projected area route with %s', (_label, changed, area) => {
  setAppLocale('en');
  const task = findLibraryTask('supplement1-tetrahedron-mnk')!;
  const base = libraryInput(task).input;
  let input = base;
  if (changed) {
    const loaded = loadLibraryTask({
      ...task,
      template: { ...task.template, params: { ...task.template.params, a: '12', b: '8', h: '18' } },
    });
    if (!loaded.ok) throw Error(loaded.error);
    const { scene, slots, statement } = loaded.loaded;
    const names: Record<string, string> = { A: 'E', B: 'F', C: 'G', D: 'J', K: 'V', M: 'R', N: 'U' };
    const renamed = { ...scene, points: scene.points.map((point) => ({ ...point, name: names[point.name] ?? point.name })) };
    input = assembleSolveInput({
      scene: renamed,
      taskKind: 'section',
      slots,
      statement: { mode: 'scene', nodes: statement, edited: false, generator: { kind: 'library', taskId: task.id } },
    });
  }
  const result = solve('section', { ...input, method: 'traces' });
  if (!result.ok || result.diagnostics?.kind !== 'semantic-proof') throw Error('Expected a checked section area by projection');
  expect(result.solution.answerTex).toContain(area);
  const { steps } = result.solution;
  const { applications, points } = result.diagnostics.proof;
  const projectionAt = steps.findIndex(({ title }) => title === 'Projection of the section onto the base');
  const angleAt = steps.findIndex(({ title }) => title === 'The linear angle and its cosine');
  expect(projectionAt).toBeGreaterThan(0);
  expect(angleAt).toBe(projectionAt + 1);
  const angleStep = steps[angleAt];
  expect(angleStep.lines[0]).toContain('\\perp');
  expect(angleStep.lines[1]).toMatch(/^\\varphi=.*\\angle /);
  expect(angleStep.lines.at(-1)).toMatch(/^\\cos\\varphi=/);
  expect(
    steps
      .slice(0, angleAt)
      .flatMap(({ lines }) => lines)
      .some((line) => line.includes('\\cos')),
  ).toBe(false);
  expect(steps.at(-1)?.lines.some((line) => line.startsWith('S_') && line.includes('\\cos'))).toBe(true);
  const linear = applications.find(({ binding }) => binding.kind === 'angle.linear-dihedral')?.binding;
  if (linear?.kind !== 'angle.linear-dihedral') throw Error('Missing the checked linear angle at the section trace');
  const [foot, first, second] = [linear.firstFoot, linear.first, linear.second].map((point) => points[point]);
  expect(
    angleStep.cues.some(
      (cue) =>
        cue.kind === 'angle' &&
        vEq(cue.at, foot) &&
        ((vEq(cue.toward1, first) && vEq(cue.toward2, second)) || (vEq(cue.toward1, second) && vEq(cue.toward2, first))),
    ),
  ).toBe(true);
  expect(auditPublishedSolution(result.solution, result.diagnostics, SECTION_EXTENSIONS).gaps).toEqual([]);
});
