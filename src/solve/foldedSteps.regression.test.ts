/**
 * Steps that only repeat or prepare are told once, with the step that uses them: the congruences of right triangles that
 * serve one later step are one remark listing every equal segment, a section's radii of the regular base are one step,
 * and the stated height, the directions it gives and the stated datum of a section join the theorem that uses them.
 * Each case is solved by the geometric and the coordinate method: they give one answer, and the geometric proof stays
 * within the step bar of its group.
 */
import { describe, expect, it } from 'vitest';
import type { LibraryTask } from '../tasks/library';
import { librarySolve } from '../tasks/libraryCorpus.testSupport';

const CONGRUENCE = 'Равенство прямоугольных треугольников';
const CUBE_VERTICES = ['A', 'B', 'C', 'D', 'A1', 'B1', 'C1', 'D1'] as const;

function task(
  label: string,
  template: string,
  params: Record<string, string>,
  kind: LibraryTask['kind'],
  slots: Record<string, string[]>,
  extras?: LibraryTask['extras'],
): LibraryTask {
  return {
    id: `folded-${label}`,
    title: label,
    statement: 'Find the answer {figure}.',
    template: { id: template, params },
    kind,
    slots,
    ...(extras ? { extras } : {}),
  };
}

function solved(entry: LibraryTask) {
  const synthetic = librarySolve(entry, 'synthetic'),
    coordinate = librarySolve(entry, 'coordinate');
  expect(synthetic.ok, `${entry.id}: the geometric method answers`).toBe(true);
  expect(coordinate.ok, `${entry.id}: the coordinate method answers`).toBe(true);
  if (!synthetic.ok || !coordinate.ok) throw Error(entry.id);
  expect(synthetic.solution.answerTex, `${entry.id}: one answer by both methods`).toBe(coordinate.solution.answerTex);
  return synthetic.solution;
}

/** The vertices of the cube adjacent to `vertex`: one edge away. */
function neighbours(vertex: string): string[] {
  const base = vertex.replace('1', ''),
    top = vertex.endsWith('1');
  const ring = ['A', 'B', 'C', 'D'];
  const at = ring.indexOf(base);
  return [`${ring[(at + 1) % 4]}${top ? '1' : ''}`, `${ring[(at + 3) % 4]}${top ? '1' : ''}`, top ? base : `${base}1`];
}
const antipode = (vertex: string): string => {
  const base = vertex.replace('1', ''),
    top = vertex.endsWith('1');
  return `${['C', 'D', 'A', 'B'][['A', 'B', 'C', 'D'].indexOf(base)]}${top ? '' : '1'}`;
};

describe('equal right triangles that serve one later step', () => {
  it('lists every equal side in one step: the distance from C1 to the plane A1BD', () => {
    for (const a of ['6', '1', '5/2']) {
      const solution = solved(task(`cube-${a}`, 'cube', { a }, 'distance-point-plane', { point: ['C1'], plane: ['A1', 'B', 'D'] }));
      expect(solution.steps.filter((step) => step.title.startsWith(CONGRUENCE)).length, `${a}: congruence steps`).toBeLessThanOrEqual(1);
      expect(solution.steps.length, `${a}: steps`).toBeLessThanOrEqual(5);
    }
  });

  it('tells the equal sides of the plane through the neighbours of the antipode once, from every vertex', () => {
    // The base told the congruences in two steps and needed seven or eight steps in all.
    for (const vertex of CUBE_VERTICES) {
      const solution = solved(
        task(`cube-${vertex}`, 'cube', { a: '6' }, 'distance-point-plane', { point: [vertex], plane: neighbours(antipode(vertex)) }),
      );
      expect(solution.steps.length, `${vertex}: steps`).toBeLessThanOrEqual(7);
      expect(solution.steps.filter((step) => step.title.startsWith(CONGRUENCE)).length, `${vertex}: congruence steps`).toBeLessThanOrEqual(
        2,
      );
    }
  });

  it('keeps the dihedral angle at the diagonal of a cube face within eight steps and two congruence steps', () => {
    const edges: [string, string, string, string][] = [
      ['B', 'D', 'A1', 'C1'],
      ['A', 'C', 'B1', 'D1'],
      ['A1', 'C1', 'B', 'D'],
      ['B1', 'D1', 'A', 'C'],
    ];
    for (const a of ['6', '2'])
      for (const [first, second, p1, p2] of edges) {
        const solution = solved(
          task(`dihedral-${a}-${first}${second}`, 'cube', { a }, 'dihedral-edge', { edge: [first, second], p1: [p1], p2: [p2] }),
        );
        expect(solution.steps.length, `${a}/${first}${second}: steps`).toBeLessThanOrEqual(8);
        expect(
          solution.steps.filter((step) => step.title.startsWith(CONGRUENCE)).length,
          `${a}/${first}${second}: congruence steps`,
        ).toBeLessThanOrEqual(2);
      }
  });
});

describe('section steps that only prepare a theorem', () => {
  it('tells the radii of a regular base once and leaves no numbered duplicate of a title', () => {
    for (const [a, h] of [
      ['6', '4'],
      ['2', '3'],
    ])
      for (const side of ['B', 'D']) {
        const solution = solved(
          task(`pyramid-section-${a}-${h}-${side}`, 'pyramid', { n: '4', a, h, origin: 'center' }, 'section', { plane: ['A', 'C', 'M'] }, [
            { name: 'M', def: { kind: 'midpoint', a: 'S', b: side } },
          ]),
        );
        const titles = solution.steps.map((step) => step.title);
        expect(
          titles.filter((title) => title.startsWith('Радиусы правильного основания')),
          `${a}/${h}/${side}: radii steps`,
        ).toHaveLength(1);
        expect(
          titles.filter((title) => /\(\d\)$/.test(title)),
          `${a}/${h}/${side}: numbered titles`,
        ).toEqual([]);
        // The stated data of the section through the midpoint of SB join the theorem that uses them.
        if (side === 'B')
          expect(
            titles.filter((title) => title === 'Свойства заданной фигуры'),
            `${a}/${h}: bare data steps`,
          ).toEqual([]);
        expect(solution.steps.length, `${a}/${h}/${side}: steps`).toBeLessThanOrEqual(side === 'B' ? 13 : 14);
      }
  });
});
