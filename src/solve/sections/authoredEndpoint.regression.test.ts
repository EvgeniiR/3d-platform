/** An authored point at the share 0 or 1 of a native edge is that vertex: the plane through it is a plane through the vertex. */
import { afterEach, describe, expect, it } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { addPoint } from '../../model/sceneObjects';
import { templateScene } from '../../test/scenes';
import { DEEP } from '../../test/deep.testSupport';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { replay } from '../claim/replay';
import { solve } from '../solvers';
import { SECTION_AUTHORITY } from '../rules/sectionSources';
import { checkedSectionBoundary } from './boundary.testSupport';
import { sectionConstructionGoalPolicy } from './goalPolicy';
import { sectionInput } from './prepare.testSupport';
import type { SolveInput } from '../types';

afterEach(() => setAppLocale('ru'));

const IDENTIFICATION = 'position.endpoint-identification';
function pyramid(plane: (point: string) => readonly string[], definition?: { a: string; b: string; t: string }): SolveInput {
  let scene = templateScene('pyramid', { n: '4', a: '4', h: '3' });
  if (definition) scene = addPoint(scene, { name: 'K', role: 'aux', def: { kind: 'on-line', ...definition } }).scene;
  return {
    ...assembleSolveInput({ scene, taskKind: 'section', slots: { plane: [...plane('K')] } }),
    chapter: 'polyhedra',
    method: 'synthetic',
  };
}
const solved = (input: SolveInput) => {
  const result = solve('section', input);
  if (!result.ok) throw Error(result.error);
  return result.solution;
};
const text = (solution: ReturnType<typeof solved>) =>
  solution.steps.flatMap((step) => [step.title, step.note ?? '', ...step.lines]).join('\n');

describe('a cube section through an authored point at a vertex', () => {
  // The triangle A C D1 is equilateral with the side a sqrt(2), so S = a^2 sqrt(3) / 2.
  it.each([
    { size: '6', area: '18\\sqrt{3}' },
    { size: '2', area: '2\\sqrt{3}' },
    { size: 'sqrt(2)', area: '\\sqrt{3}' },
  ])('proves the triangle A C D1 of the plane through K = A parallel to A1 B C1, edge $size', ({ size, area }) => {
    const input = { ...sectionInput('cube', '0', size), chapter: 'polyhedra' as const, method: 'synthetic' as const };
    const checked = checkedSectionBoundary(input);
    // The vertices A, C, D1 are reached with no constructed point.
    expect(checked.snapshot.section!.goalCorners).toEqual([]);
    expect(checked.proof.applications.flatMap((app) => app.introduces)).toEqual([]);
    // The cycle names the native vertex that the authored point is identified with.
    expect(checked.recipe.cycle).toEqual(['A', 'C', 'D1']);
    const identification = checked.proof.applications.filter((app) => app.rule === IDENTIFICATION);
    expect(identification.map((app) => app.binding)).toEqual([
      { kind: IDENTIFICATION, point: 'K', endpoint: 'A', plane: expect.any(String) },
    ]);
    expect(solved(input).answerTex).toMatch(new RegExp(`^S = ${area.replace(/[\\{}]/g, '\\$&')}( |$)`));
  });
  it('states the coincidence once, with the teacher name and the ratio, in both languages', () => {
    const input = { ...sectionInput('cube', '0'), chapter: 'polyhedra' as const, method: 'synthetic' as const };
    setAppLocale('ru');
    const ru = text(solved(input));
    expect(ru.match(/Точка K совпадает с A, так как AK : AA₁ = 0\./g)).toHaveLength(1);
    setAppLocale('en');
    const en = text(solved(input));
    expect(en.match(/The point K coincides with A, because AK : AA₁ = 0\./g)).toHaveLength(1);
  });
  it('cannot place the vertex in the plane once the identification is removed from the certificate', () => {
    const checked = checkedSectionBoundary({ ...sectionInput('cube', '0'), chapter: 'polyhedra', method: 'synthetic' });
    const identification = checked.proof.applications.find((app) => app.rule === IDENTIFICATION)!;
    const without = { ...checked.candidate, applications: checked.candidate.applications.filter((id) => id !== identification.id) };
    expect(without.applications.length).toBe(checked.candidate.applications.length - 1);
    const replayed = replay(checked.snapshot, without, checked.store, checked.rules, checked.limits, SECTION_AUTHORITY, {
      context: checked.context,
      goalPolicy: sectionConstructionGoalPolicy(checked.snapshot, checked.context),
    });
    expect(replayed.ok).toBe(false);
  });
  it('identifies nothing at an interior share', () => {
    const input = { ...sectionInput('cube', '1/2'), chapter: 'polyhedra' as const, method: 'synthetic' as const };
    const checked = checkedSectionBoundary(input);
    expect(checked.proof.applications.some((app) => app.rule === IDENTIFICATION)).toBe(false);
  });
});

describe('a plane through two base vertices and an authored point at the apex or at a base vertex', () => {
  // [A, B, K] with K on S-C at the share 0 (the apex S, the lateral face A B S) or 1 (the vertex C, the base A B C D).
  const native = (...plane: string[]) => solved(pyramid(() => plane));
  it.each([
    { t: '0', end: 'S' },
    { t: '1', end: 'C' },
  ])('proves the face section of K at the share $t and equals the section through the vertex $end', ({ t, end }) => {
    const authored = pyramid((k) => ['A', 'B', k], { a: 'S', b: 'C', t });
    const solution = solved(authored);
    expect(solution.answerTex).toBe(native('A', 'B', end).answerTex);
    const checked = checkedSectionBoundary(authored);
    expect(checked.proof.applications.flatMap((app) => app.introduces)).toEqual([]);
    expect(checked.recipe.cycle).toEqual(t === '0' ? ['A', 'B', 'S'] : ['A', 'B', 'C', 'D']);
    expect(text(solution)).toContain('K');
  });
  it.each(DEEP ? ['A', 'B', 'C', 'D'] : ['A', 'C'])(
    'keeps the answer when the authored share is written from the base vertex %s',
    (vertex) => {
      // K = on-line(vertex, S, 1 - t) is the same point as on-line(S, vertex, t); the plane is the face through it.
      const others = ['A', 'B', 'C', 'D'].filter((point) => point !== vertex).slice(0, 2);
      const authored = pyramid((k) => [...others, k], { a: vertex, b: 'S', t: '0' });
      expect(solved(authored).answerTex).toBe(native(...others, vertex).answerTex);
    },
  );
});

describe('a plane through three authored points that are the base vertices', () => {
  // M0, M1, M2 on the rays S-A, S-B, S-C at the share 1 are A, B, C: the plane is the base plane.
  function level(n: string, t: string): SolveInput {
    let scene = templateScene('pyramid', { n, a: '4', h: '3' });
    const base = ['A', 'B', 'C', 'D', 'E', 'F'].slice(0, Number(n));
    for (let i = 0; i < 3; i++)
      scene = addPoint(scene, { name: `M${i}`, role: 'aux', def: { kind: 'on-line', a: 'S', b: base[i], t } }).scene;
    return {
      ...assembleSolveInput({ scene, taskKind: 'section', slots: { plane: ['M0', 'M1', 'M2'] } }),
      chapter: 'polyhedra',
      method: 'synthetic',
    };
  }
  it.each(
    DEEP
      ? [
          ['4', '16'],
          ['6', '24\\\\sqrt{3}'],
        ]
      : [['4', '16']],
  )('proves the base face of the pyramid on %s corners through three identifications', (n, area) => {
    const input = level(n, '1');
    const checked = checkedSectionBoundary(input);
    expect(checked.proof.applications.filter((app) => app.rule === IDENTIFICATION)).toHaveLength(3);
    expect(checked.recipe.cycle).toEqual(['A', 'B', 'C', 'D', 'E', 'F'].slice(0, Number(n)));
    expect(solved(input).answerTex).toMatch(new RegExp(`^S = ${area}( |$)`));
    // The same plane with native base vertices has the same answer.
    const native = {
      ...assembleSolveInput({
        scene: templateScene('pyramid', { n, a: '4', h: '3' }),
        taskKind: 'section',
        slots: { plane: ['A', 'B', 'C'] },
      }),
      chapter: 'polyhedra' as const,
      method: 'synthetic' as const,
    };
    expect(solved(native).answerTex).toBe(solved(input).answerTex);
  });
});
