/**
 * A projection uses the common direction already printed, and one cross product serves both
 * planes of a pair: the visible operation work decreases while the printed values stay the exact ones.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { setAppLocale } from '../i18n/locale';
import { SYMBOL_SCALE, unitScale } from '../math/dimension';
import { escapeName, radToTex, reducedNormal, vecToTex } from '../math/format';
import { parseExact } from '../math/parse';
import { RAD_ONE, RAD_ZERO, radDiv, radIsZero, radSign, radSub } from '../math/rad';
import { v3, v3int, vAdd, vCross, vDot, vIsZero, vNeg, vScale, vSub, vTriple } from '../math/vec3';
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
      const { solution, input } = solved(task);
      const [a, b] = l1.map((name) => position(input, name));
      const [c, d] = l2.map((name) => position(input, name));
      const value = vTriple(vSub(c, a), vSub(b, a), vSub(d, c));
      expect(radIsZero(value)).toBe(false);
      const mixed = step(solution, 'mixed-product').lines.join(' ');
      expect(mixed).toContain('vmatrix');
      expect(mixed.endsWith('=' + radToTex(value))).toBe(true);
      expect(solution.steps.some((candidate) => candidate.id === 'directions-cross')).toBe(false);
      const work = coordinateWork(solution.steps);
      expect(work.counts).toMatchObject({ cross: 0, triple: 1 });
      expect(work.reusableTriples).toEqual([]);
    }
  });
  it('proves a unique meeting point by substituting the solved parameters in both lines', () => {
    const MEETING = [
      { l1: ['A', 'C1'], l2: ['B', 'D1'], parameters: ['1/2', '1/2'] },
      { l1: ['A', 'B1'], l2: ['A1', 'B'], parameters: ['1/2', '1/2'] },
      { l1: ['A', 'C'], l2: ['B', 'D'], parameters: ['1/2', '1/2'] },
      { l1: ['A', 'B'], l2: ['B', 'C'], parameters: ['1', '0'] },
    ] as const;
    for (const [a, b, c] of BOXES)
      for (const { l1, l2, parameters } of MEETING) {
        const task: LibraryTask = {
          ...entry('supplement1-cube-diagonals-meet'),
          template: { id: 'box', params: { a, b, c } },
          slots: { l1: [...l1], l2: [...l2] },
        };
        const { solution, input } = solved(task);
        const [start, end] = l1.map((name) => position(input, name));
        const [other, fourth] = l2.map((name) => position(input, name));
        const [t, s] = parameters.map((value) => parseExact(value));
        const u = vSub(end, start);
        const v = vSub(fourth, other);
        const point = vAdd(start, vScale(u, t));
        expect(vIsZero(vCross(u, v)), l1.join('') + '/' + l2.join('')).toBe(false);
        expect(vAdd(other, vScale(v, s))).toEqual(point);
        const meeting = step(solution, 'meeting-point');
        const tTex = radToTex(t);
        const sTex = radToTex(s);
        const startTex = escapeName(l1[0]);
        const otherTex = escapeName(l2[0]);
        const pointTex = vecToTex(point);
        expect(meeting.lines[0]).toBe(startTex + '+t\\,\\vec{a}=' + otherTex + '+s\\,\\vec{b}');
        const calculation = meeting.lines.slice(1, -2);
        if (tTex === sTex) {
          expect(calculation).toContain('t=s');
          expect(calculation.at(-1)).toBe('t=s=' + tTex);
        } else {
          expect(calculation.slice(-2)).toEqual(['t=' + tTex, 's=' + sTex]);
        }
        expect(meeting.lines.at(-2)).toContain(startTex + '+' + tTex + '\\,\\vec{a}');
        expect(meeting.lines.at(-2)).toContain(pointTex);
        expect(meeting.lines.at(-1)).toBe(otherTex + '+' + sTex + '\\,\\vec{b}=' + pointTex);
        expect(meeting.cues).toContainEqual(expect.objectContaining({ kind: 'point', color: 'result', at: point }));
        expect(solution.steps.map(({ id }) => id)).not.toContain('mixed-product');
        expect(coordinateWork(solution.steps).counts).toMatchObject({ cross: 0, triple: 0 });
      }
  });
  it('checks coplanarity with a zero determinant when an exact parameter pivot is too wide', () => {
    const x = parseExact('sqrt(2)+sqrt(3)+sqrt(5)+sqrt(7)+sqrt(11)');
    expect(radDiv(RAD_ONE, x)).toBeNull();
    const a = { id: 'A', name: 'A', position: v3int(0, 0, 0) };
    const b = { id: 'B', name: 'B', position: v3(x, RAD_ONE, RAD_ZERO) };
    const c = { id: 'C', name: 'C', position: v3int(0, 2, 0) };
    const d = { id: 'D', name: 'D', position: v3int(1, 2, 0) };
    const outcome = solve('lines-position', { method: 'coordinate', slots: { l1: [a, b], l2: [c, d] } });
    if (!outcome.ok) throw new Error(outcome.error);
    const { solution } = outcome;
    const u = vSub(b.position, a.position);
    const v = vSub(d.position, c.position);
    expect(radIsZero(vTriple(vSub(c.position, a.position), u, v))).toBe(true);
    const mixed = step(solution, 'mixed-product');
    expect(mixed.lines[0]).toBe('\\vec{a}\\times\\vec{b}=' + vecToTex(v3int(0, 0, -1)) + '\\ne 0');
    expect(mixed.lines.at(-1)).toContain(
      '\\begin{vmatrix}0 & 2 & 0\\\\' + radToTex(x) + ' & 1 & 0\\\\1 & 0 & 0\\end{vmatrix}=0',
    );
    const point = vScale(u, parseExact('2'));
    const meeting = step(solution, 'meeting-point');
    expect(meeting.lines.at(-2)).toMatch(/=2$/);
    expect(meeting.lines.at(-1)).toContain(vecToTex(point));
    expect(meeting.cues).toContainEqual(expect.objectContaining({ kind: 'point', color: 'result', at: point }));
    expect(coordinateWork(solution.steps).counts.triple).toBe(1);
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
  it('transfers the whole section by a checked reflection after a point moves on the first line', () => {
    const original = entry('supplement1-cube-construct-parallel-sections');
    const moved = solved({
      ...original,
      extras: [...(original.extras ?? []), { name: 'K', def: { kind: 'ratio', a: 'A', b: 'C', m: '2', n: '3' } }],
      slots: { ...original.slots, l1: ['A', 'K'] },
    }).solution;
    expect(moved.answerTex).toBe(solved(original).solution.answerTex);
    const transfer = step(moved, 'beta-section-reflection');
    expect(transfer.lines).toContain('R(A)=C_{1}\\in\\beta,\\quad R(\\alpha)=\\beta');
    expect(transfer.cues.filter(({ kind }) => kind === 'polygon')).toHaveLength(2);
    expect(moved.steps.some(({ id }) => id.startsWith('beta-section-sign'))).toBe(false);
  });
  it('does not treat equal normals of unrelated planes as one cross product', () => {
    // Two section tasks on the same cube are separate solutions; only the pair task shares its context.
    const { solution } = solved(entry('supplement1-tetrahedron-construct-parallel-sections'));
    expect(solution.coordinateOperations!.operations).toHaveLength(1);
    expect(solution.coordinateOperations!.points.length).toBeGreaterThan(4);
    expect(solution.steps.some(({ id }) => id === 'beta-section-reflection')).toBe(false);
  });
});
