/**
 * The three similarity patterns of the geometric method on the stage-4 bodies, swept over angles,
 * side lengths and the points the top vertex projects into. An answer must be the coordinate
 * method's word for word with every note within budget; what the patterns do not cover must
 * refuse and name the coordinate method.
 */
import { describe, expect, it } from 'vitest';
import { LIBRARY, type LibraryTask } from '../tasks/library';
import { libraryInput } from '../tasks/libraryCorpus.testSupport';
import { solve } from './solvers';
import { NOTE_BUDGET, answerKey } from './types';

const byId = (id: string): LibraryTask => {
  const task = LIBRARY.find((candidate) => candidate.id === id);
  if (!task) throw new Error(id);
  return task;
};
const PRISM = byId('supplement1-prism-face-centres-triangle');
const CENTROIDS = byId('supplement1-tetrahedron-face-centres-volume');
const PARALLELEPIPED = byId('supplement1-parallelepiped-tetrahedron-volume');

const ANGLES = ['30', '45', '60', '90', '120', '135', '150'];
const SIDES: [string, string][] = [
  ['6', '4'],
  ['3', '5'],
  ['2', '7'],
];
const FEET = ['A', 'mid-AB', 'mid-AC', 'centroid', 'circumcenter'];
const PARALLELOGRAM_FEET = ['A', 'mid-AB', 'mid-AD', 'center'];

function withTemplate(task: LibraryTask, params: Record<string, string>, id = task.template.id): LibraryTask {
  return { ...task, template: { id, params: { ...task.template.params, ...params } } };
}

function expectSameAnswer(task: LibraryTask, label: string): void {
  const { input } = libraryInput(task);
  const school = solve(task.kind, { ...input, method: 'synthetic' });
  const exact = solve(task.kind, { ...input, method: 'coordinate' });
  expect(school.ok, `${label}: ${school.ok ? '' : school.error}`).toBe(true);
  expect(exact.ok, label).toBe(true);
  if (!school.ok || !exact.ok) return;
  expect(answerKey(school.solution), label).toBe(answerKey(exact.solution));
  for (const step of school.solution.steps) {
    expect(step.note?.length ?? 0, `${label}: ${step.title}`).toBeLessThanOrEqual(NOTE_BUDGET);
    expect(step.note, `${label}: ${step.title}`).toBeTruthy();
    expect(step.cues.length, `${label}: ${step.title}`).toBeGreaterThan(0);
  }
}

describe('the triangle on the centres of the lateral faces of a prism', () => {
  for (const angle of ANGLES) {
    it(`∠BAC = ${angle}°: a quarter of the base over sizes and feet`, () => {
      for (const [a, b] of SIDES)
        for (const foot of FEET) expectSameAnswer(withTemplate(PRISM, { a, b, angle, foot }), `${a}x${b} ${foot}`);
    });
  }
  it('refuses the base triangle of the prism and names the coordinate method', () => {
    const { input } = libraryInput({ ...PRISM, slots: { tri: ['A', 'B', 'C'] } });
    const result = solve('triangle-area', { ...input, method: 'synthetic' });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain('координатно-векторный');
  });
});

describe('the tetrahedron on the centroids of the faces', () => {
  const pyramid = (task: LibraryTask): LibraryTask => ({
    ...task,
    statement: task.statement
      .replace('{point:D}', '{point:S}')
      .replace('{face:B,C,D}', '{face:B,C,S}')
      .replace('{face:A,C,D}', '{face:A,C,S}')
      .replace('{face:A,B,D}', '{face:A,B,S}'),
    template: { ...task.template, id: 'general-triangular-pyramid' },
    extras: task.extras?.map((extra) =>
      extra.def.kind === 'face-center'
        ? { ...extra, def: { ...extra.def, refs: extra.def.refs.map((ref) => (ref === 'D' ? 'S' : ref)) } }
        : extra,
    ),
  });
  for (const angle of ANGLES) {
    it(`∠BAC = ${angle}°: a twenty-seventh of the tetrahedron, both templates`, () => {
      for (const [a, b] of SIDES)
        for (const foot of FEET) {
          const task = withTemplate(CENTROIDS, { a, b, angle, foot, h: '3' });
          expectSameAnswer(task, `tetrahedron ${a}x${b} ${foot}`);
          expectSameAnswer(pyramid(task), `pyramid ${a}x${b} ${foot}`);
        }
    });
  }
  it('takes the four points in any order', () => {
    for (const order of [
      ['N', 'M', 'L', 'K'],
      ['L', 'K', 'N', 'M'],
      ['M', 'N', 'K', 'L'],
    ])
      expectSameAnswer({ ...CENTROIDS, slots: { tetra: order } }, order.join(''));
  });
  it('refuses a tetrahedron that is not on the four centroids', () => {
    const { input } = libraryInput({ ...CENTROIDS, slots: { tetra: ['K', 'L', 'M', 'A'] } });
    const result = solve('tetrahedron-volume', { ...input, method: 'synthetic' });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain('координатно-векторный');
  });
});

describe('the tetrahedron ACB₁D₁ in a parallelepiped', () => {
  for (const angle of ANGLES) {
    it(`∠BAD = ${angle}°: a third of the volume, both inscribed tetrahedra`, () => {
      for (const [a, b] of SIDES)
        for (const foot of PARALLELOGRAM_FEET)
          for (const tetra of [
            ['A', 'C', 'B1', 'D1'],
            ['B', 'D', 'A1', 'C1'],
          ]) {
            expectSameAnswer(
              { ...withTemplate(PARALLELEPIPED, { a, b, angle, foot, h: '3' }), slots: { tetra } },
              `${a}x${b} ${foot} ${tetra.join('')}`,
            );
          }
    });
  }
  it('refuses a tetrahedron with an edge of the parallelepiped and names the coordinate method', () => {
    const { input } = libraryInput({ ...PARALLELEPIPED, slots: { tetra: ['A', 'B', 'C', 'D1'] } });
    const result = solve('tetrahedron-volume', { ...input, method: 'synthetic' });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain('координатно-векторный');
  });
});
