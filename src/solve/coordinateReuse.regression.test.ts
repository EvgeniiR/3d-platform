/**
 * A projection uses the common direction already printed, and one cross product serves both
 * planes of a pair: the visible operation work decreases while the printed values stay the exact ones.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { setAppLocale } from '../i18n/locale';
import { SYMBOL_SCALE, unitScale } from '../math/dimension';
import { radToTex, reducedNormal, vecToTex } from '../math/format';
import { RAD_ONE, radDiv, radIsZero, radSign, radSub } from '../math/rad';
import { vCross, vDot, vSub, vTriple, vNeg } from '../math/vec3';
import { LIBRARY, type LibraryTask } from '../tasks/library';
import { libraryInput } from '../tasks/libraryCorpus.testSupport';
import { replayCoordinateOperations } from './coordinateOperations';
import { coordinateWork } from './coordinateWork.testSupport';
import { solve } from './solvers';
import type { SolveInput, Solution } from './types';

afterEach(() => setAppLocale('ru'));

const entry = (id: string): LibraryTask => {
  const found = LIBRARY.find((task) => task.id === id);
  if (!found) throw new Error(`Unknown task ${id}`);
  return found;
};
const BOXES = [
  ['3', '4', '5'],
  ['1/3', '7/2', '2'],
  ['sqrt(2)', '3', 'sqrt(3)'],
] as const;
const SCALES = [undefined, SYMBOL_SCALE, unitScale('cm')] as const;

function solved(task: LibraryTask, vary: Partial<Pick<SolveInput, 'scale'>> = {}): { solution: Solution; input: SolveInput } {
  const input = libraryInput(task).input;
  const result = solve(task.kind, { ...input, method: 'coordinate', scale: vary.scale ?? null });
  if (!result.ok) throw new Error(`${task.id}: ${result.error}`);
  return { solution: result.solution, input };
}
const step = (solution: Solution, id: string) => {
  const found = solution.steps.find((candidate) => candidate.id === id);
  if (!found) throw new Error(`Missing step ${id}`);
  return found;
};
const position = (input: SolveInput, name: string) => {
  const point = input.allPoints!.find((candidate) => candidate.name === name);
  if (!point) throw new Error(`Unknown point ${name}`);
  return point.position;
};

describe('mixed product through the printed cross product', () => {
  // Skew pairs of edges, face diagonals and space diagonals of a box.
  const SKEW: readonly (readonly [readonly [string, string], readonly [string, string]])[] = [
    [
      ['A', 'B1'],
      ['B', 'C1'],
    ],
    [
      ['A', 'C'],
      ['B1', 'D1'],
    ],
    [
      ['A', 'A1'],
      ['B', 'C'],
    ],
    [
      ['A', 'B'],
      ['C', 'C1'],
    ],
    [
      ['A', 'C1'],
      ['B', 'D'],
    ],
  ];
  it('projects onto the common perpendicular after one cross product, for every sampled skew pair, box and scale', () => {
    let checked = 0;
    for (const [a, b, c] of BOXES)
      for (const [l1, l2] of SKEW)
        for (const reversed of [false, true]) {
          const scale = SCALES[checked++ % SCALES.length];
          setAppLocale(reversed ? 'en' : 'ru');
          const task: LibraryTask = {
            ...entry('cube-distance-skew'),
            template: { id: 'box', params: { a, b, c } },
            slots: { l1: reversed ? [...l2] : [...l1], l2: reversed ? [...l1] : [...l2] },
          };
          const { solution, input } = solved(task, { scale });
          const [p1, p2] = task.slots.l1 as string[];
          const [q1, q2] = task.slots.l2 as string[];
          const u = vSub(position(input, p2), position(input, p1));
          const v = vSub(position(input, q2), position(input, q1));
          const ac = vSub(position(input, q1), position(input, p1));
          const raw = vCross(u, v);
          const distance = step(solution, 'distance').lines;
          const joined = distance.join(' ');
          expect(joined, `${task.id} ${p1}${p2}/${q1}${q2}`).not.toContain('vmatrix');
          const cross = step(solution, 'common-perpendicular').lines.join(' ');
          if (!scale) {
            const candidate = reducedNormal(raw);
            const axis = (['x', 'y', 'z'] as const).find((component) => !radIsZero(raw[component]))!;
            const divisor = radDiv(raw[axis], candidate[axis])!;
            const reduced = radSign(radSub(divisor, RAD_ONE)) > 0;
            const normal = reduced ? candidate : raw;
            expect(cross).toContain(`\\vec{${reduced ? 'w' : 'n'}} = ${vecToTex(raw)}`);
            if (reduced) expect(cross).toContain(`\\vec{n} = \\dfrac{\\vec{w}}{${radToTex(divisor)}} = ${vecToTex(normal)}`);
            expect(
              distance.some((line) => line.endsWith(`=${radToTex(vDot(ac, normal))}`)),
              `${p1}${p2}/${q1}${q2} ${joined}`,
            ).toBe(true);
          }
          expect(joined).toContain('\\cdot \\vec{n}');
          const work = coordinateWork(solution.steps);
          expect(work.reusableTriples, `${p1}${p2}/${q1}${q2}`).toEqual([]);
          expect(work.counts).toMatchObject({ cross: 1, triple: 0 });
          expect(work.repeats).toEqual([]);
        }
  });
  it('uses the small signed perpendicular for opposite lines of a triangular pyramid', () => {
    for (const [l1, signedDot] of [
      [['A', 'B'], '-9\\sqrt{3}'],
      [['B', 'A'], '9\\sqrt{3}'],
    ] as const) {
      const task = { ...entry('school-pyramid3-skew-opposite-edges'), slots: { l1: [...l1], l2: ['C', 'S'] } };
      const { solution } = solved(task);
      const perpendicular = step(solution, 'common-perpendicular').lines.join(' ');
      expect(perpendicular).toContain('\\dfrac{\\vec{w}}{12}');
      const distance = step(solution, 'distance').lines;
      expect(distance.some((line) => line.endsWith(`=${signedDot}`))).toBe(true);
      expect(solution.answerTex).toContain('\\dfrac{9}{2}');
    }
  });
  it('keeps the determinant where no cross product of the directions is printed (skew lines of the position task)', () => {
    for (const [l1, l2] of SKEW) {
      const task: LibraryTask = { ...entry('supplement1-cube-diagonals-meet'), slots: { l1: [...l1], l2: [...l2] } };
      const { solution } = solved(task);
      const mixed = step(solution, 'mixed-product').lines.join(' ');
      expect(mixed).toContain('vmatrix');
      expect(solution.steps.some((candidate) => candidate.id === 'directions-cross')).toBe(false);
      expect(coordinateWork(solution.steps).reusableTriples).toEqual([]);
    }
  });
  it('shows the zero mixed product of meeting lines as the scalar product with the printed a × b', () => {
    const MEETING = [
      [
        ['A', 'C1'],
        ['B', 'D1'],
      ],
      [
        ['A', 'B1'],
        ['A1', 'B'],
      ],
      [
        ['A', 'C'],
        ['B', 'D'],
      ],
      [
        ['A', 'B'],
        ['B', 'C'],
      ],
    ] as const;
    for (const [a, b, c] of BOXES)
      for (const [l1, l2] of MEETING) {
        const task: LibraryTask = {
          ...entry('supplement1-cube-diagonals-meet'),
          template: { id: 'box', params: { a, b, c } },
          slots: { l1: [...l1], l2: [...l2] },
        };
        const { solution, input } = solved(task);
        const u = vSub(position(input, l1[1]), position(input, l1[0]));
        const v = vSub(position(input, l2[1]), position(input, l2[0]));
        expect(radIsZero(vTriple(vSub(position(input, l2[0]), position(input, l1[0])), u, v)), `${l1}/${l2}`).toBe(true);
        const mixed = step(solution, 'mixed-product').lines.join(' ');
        expect(mixed).not.toContain('vmatrix');
        expect(mixed).toContain('\\left(\\vec{a}\\times\\vec{b}\\right)');
        expect(mixed).toMatch(/=0$/);
        expect(step(solution, 'directions-cross').lines.join(' ')).toContain(radToTex(vCross(u, v).x));
        expect(coordinateWork(solution.steps).reusableTriples).toEqual([]);
      }
  });
});

describe('one cross product for both planes of a parallel pair', () => {
  it('computes the second normal from the first cross product with its sign, over cube sizes, locales and scales', () => {
    let checked = 0;
    for (const size of ['1', '7/3', '5', 'sqrt(2)'])
      for (const id of ['supplement1-cube-construct-parallel-sections']) {
        setAppLocale(checked % 2 ? 'en' : 'ru');
        const scale = SCALES[checked++ % SCALES.length];
        const task: LibraryTask = { ...entry(id), template: { id: 'cube', params: { a: size } } };
        const { solution, input } = solved(task, { scale });
        const evidence = solution.coordinateOperations!;
        expect(evidence.operations).toHaveLength(1);
        expect(evidence.uses.map((use) => [use.establishes, use.orientation])).toEqual([
          [true, 1],
          [false, -1],
        ]);
        expect(
          replayCoordinateOperations(
            evidence,
            solution.steps.map((candidate) => candidate.id),
            { allPoints: input.allPoints, scale: scale ?? null },
          ),
        ).toBe(true);
        const [p, q] = task.slots.l1 as string[];
        const [r, s] = task.slots.l2 as string[];
        const first = vCross(vSub(position(input, q), position(input, p)), vSub(position(input, s), position(input, r)));
        expect(evidence.operations[0].raw).toEqual(first);
        const beta = step(solution, 'beta-cutting-plane').lines.join(' ');
        expect(beta).not.toContain('vmatrix');
        expect(beta).toContain(`=-${evidence.operations[0].symbol}=`);
        if (!scale) expect(beta).toContain(radToTex(vNeg(first).x));
        const work = coordinateWork(solution.steps);
        expect(work.counts.cross).toBe(1);
        expect(work.repeats).toEqual([]);
      }
  });
  it('does not treat equal normals of unrelated planes as one cross product', () => {
    // Two section tasks on the same cube are separate solutions; only the pair task shares its context.
    const { solution } = solved(entry('supplement1-tetrahedron-construct-parallel-sections'));
    expect(solution.coordinateOperations!.operations).toHaveLength(1);
    expect(solution.coordinateOperations!.points.length).toBeGreaterThan(4);
  });
});
