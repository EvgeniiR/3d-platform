import { describe, expect, it } from 'vitest';
import { lengthAnswer, rootValue } from '../math/format';
import { parseExact } from '../math/parse';
import { addPoint } from '../model/sceneObjects';
import { sceneFromTemplate } from '../model/sceneTemplate';
import { slotsToPoints } from '../model/figure';
import type { Scene } from '../model/types';
import { solve } from './solvers';
import { NOTE_BUDGET, type SolveInput } from './types';
import { assembleSolveInput } from '../tasks/taskSolveInput';
import { preparePointPlane } from './pointPlane/prepare';

/**
 * The distance from a point of an edge to the base as a share of the height (`distanceByHeightShare`).
 *
 * Swept over the figures with an apex over a base, the lateral edge the point lies on, which end
 * of the edge the ratio counts from, and the share: the line through the point parallel to the
 * height meets the base at a point of the segment from the base end to the foot of the height, and
 * every one of these changes which vertex plays the part of `X` and where `M₁` falls.
 *
 * The plane is the base named by every run of consecutive vertices, not only by the first three:
 * when the end of the edge in the plane is the fourth vertex of the base, the proof has to show
 * that it lies in that plane before the argument leans on it.
 */
const FIGURES: [string, string, Record<string, string>, string[], string[]][] = [
  ['tetrahedron', 'tetrahedron', { a: '6' }, ['A', 'B', 'C'], ['D']],
  ['pyramid n=3', 'pyramid', { n: '3', a: '6', h: '4', origin: 'center' }, ['A', 'B', 'C'], ['S']],
  ['pyramid n=4', 'pyramid', { n: '4', a: '6', h: '4', origin: 'center' }, ['A', 'B', 'C', 'D'], ['S']],
  ['pyramid n=6', 'pyramid', { n: '6', a: '2', h: '3', origin: 'center' }, ['A', 'B', 'C', 'D', 'E', 'F'], ['S']],
];
const SHARES: [string, string][] = [
  ['1', '2'],
  ['1', '1'],
  ['2', '1'],
  ['1', '3'],
  ['3', '1'],
];

const TITLE = 'Перпендикуляр из M';

type Def = { kind: 'ratio'; m: string; n: string } | { kind: 'on-line'; t: string };

function build(id: string, params: Record<string, string>, from: string, to: string, def: Def): { scene: Scene; data: SolveInput } {
  const built = sceneFromTemplate(id, params);
  if (!built.ok) throw new Error(built.error);
  const find = (scene: Scene, name: string) => scene.points.find((point) => point.name === name)!.id;
  const a = find(built.scene, from),
    b = find(built.scene, to);
  const scene = addPoint(built.scene, {
    name: 'M',
    role: 'aux',
    def: def.kind === 'ratio' ? { kind: 'ratio', a, b, m: def.m, n: def.n } : { kind: 'on-line', a, b, t: def.t },
  }).scene;
  return { scene, data: assembleSolveInput({ scene, slots: {} }) };
}

/** Every run of three consecutive vertices of the base: the same plane, named from every side. */
function runs(base: string[]): string[][] {
  return base.map((_, i) => [0, 1, 2].map((k) => base[(i + k) % base.length]));
}

/** The TeX of a point name as the step lines write it: `H₁` is `H_{1}`. */
const texName = (name: string) => name.replace(/[₀-₉]/g, (digit) => `_{${'₀₁₂₃₄₅₆₇₈₉'.indexOf(digit)}}`);

/**
 * The order of the argument: the foot is not named before the step that draws the line through `M` and meets
 * the base at it (the letter is read from the step, whichever the figure leaves free), and that step says "parallel",
 * then "perpendicular", then "similar", in this order.
 */
function expectArguedInOrder(steps: { title: string; lines: string[]; note?: string; defines?: string }[], where: string): void {
  const at = steps.findIndex((step) => step.title === TITLE);
  expect(at, `${where}: ${steps.map((step) => step.title).join(' | ')}`).toBeGreaterThan(0);
  // A native step defines the foot; the textbook step of the legacy argument names it in its own sentence.
  const foot = steps[at].defines ?? steps[at].note?.match(/пересекает прямую \S+ в точке ([^\s.,]+)/)?.[1];
  expect(foot, `${where}: the step draws the foot`).toBeTruthy();
  for (const earlier of steps.slice(0, at))
    expect(earlier.lines.join(' '), `${where}: the foot is named before it is drawn`).not.toContain(`M${texName(foot!)}`);
  const note = steps[at].note ?? '';
  const order = ['параллельную', `в точке ${foot}`, 'тоже перпендикулярна', 'подобны'].map((word) => note.indexOf(word));
  expect(
    order.every((index) => index >= 0),
    `${where}: ${note}`,
  ).toBe(true);
  expect(
    [...order].sort((x, y) => x - y),
    `${where}: ${note}`,
  ).toEqual(order);
}

describe('a point of a lateral edge and the base plane', () => {
  it.each(FIGURES)(
    'is at a share of the height of the apex: %s',
    (_label, id, params, base, apex) => {
      let checked = 0;

      for (const plane of runs(base))
        for (const vertex of base)
          for (const [from, to] of [
            [apex[0], vertex],
            [vertex, apex[0]],
          ])
            for (const [m, n] of SHARES) {
              const { scene, data } = build(id, params, from, to, { kind: 'ratio', m, n });
              const slots = slotsToPoints({ point: ['M'], plane }, data.allPoints ?? []).slots;
              const where = `${from}${to} ${m}:${n} → (${plane.join('')})`;
              const school = solve('distance-point-plane', { ...data, scene, slots, method: 'synthetic' });
              const reference = solve('distance-point-plane', { ...data, scene, slots, method: 'coordinate' });
              if (id === 'tetrahedron') {
                expect(school.ok, where).toBe(preparePointPlane({ ...data, scene, slots, method: 'synthetic' }).status === 'ready');
                if (!school.ok) expect(school.error).toContain('пока не поддерживает полное доказательство');
                expect(reference.ok, where).toBe(true);
                const share = from === apex[0] ? `${n}/(${m}+${n})` : `${m}/(${m}+${n})`;
                if (reference.ok)
                  expect(reference.solution.answerTex, where).toBe(`d = ${lengthAnswer(rootValue(parseExact(`24*(${share})^2`)))}`);
                if (school.ok && reference.ok) expect(school.solution.answerTex, where).toBe(reference.solution.answerTex);
                checked += 1;
                continue;
              }
              expect(school.ok, `${where}: ${school.ok ? '' : school.error}`).toBe(true);
              expect(reference.ok, where).toBe(true);
              if (!school.ok || !reference.ok) continue;
              expect(school.solution.answerTex, where).toBe(reference.solution.answerTex);
              // The point is on the segment strictly between the end in the plane and the apex: the share of the height, argued in order.
              if (Number(m) > 0 && Number(n) > 0) expectArguedInOrder(school.solution.steps, where);
              for (const step of school.solution.steps)
                expect((step.note ?? '').length, `${where}: ${step.title}`).toBeLessThanOrEqual(NOTE_BUDGET);
              checked += 1;
            }
      const cells = runs(base).length * base.length * 2 * SHARES.length;
      expect(checked).toBe(cells);
    },
    240_000,
  );

  it.each(FIGURES)(
    'beyond the segment the same argument holds, with the angle at the plane named: %s',
    (label, id, params, base, apex) => {
      let checked = 0;

      for (const vertex of base)
        for (const [from, to] of [
          [apex[0], vertex],
          [vertex, apex[0]],
        ])
          for (const t of ['-1/2', '3/2', '2']) {
            const plane = runs(base)[0];
            const { scene, data } = build(id, params, from, to, { kind: 'on-line', t });
            const slots = slotsToPoints({ point: ['M'], plane }, data.allPoints ?? []).slots;
            const where = `${from}${to} t=${t} → (${plane.join('')})`;
            const school = solve('distance-point-plane', { ...data, scene, slots, method: 'synthetic' });
            const reference = solve('distance-point-plane', { ...data, scene, slots, method: 'coordinate' });
            if (id === 'tetrahedron') {
              expect(school.ok, where).toBe(preparePointPlane({ ...data, scene, slots, method: 'synthetic' }).status === 'ready');
              if (!school.ok) expect(school.error).toContain('пока не поддерживает полное доказательство');
              expect(reference.ok, where).toBe(true);
              const share = from === apex[0] ? `1-(${t})` : t;
              if (reference.ok)
                expect(reference.solution.answerTex, where).toBe(`d = ${lengthAnswer(rootValue(parseExact(`24*(${share})^2`)))}`);
              if (school.ok && reference.ok) expect(school.solution.answerTex, where).toBe(reference.solution.answerTex);
              checked += 1;
              continue;
            }
            if (!school.ok || !reference.ok) continue;
            expect(school.solution.answerTex, where).toBe(reference.solution.answerTex);
            const share = school.solution.steps.find((step) => step.title === TITLE);
            // The plane of a tetrahedron face is no simple plane of a template: its perpendicular section is tried before the division, and its own longer proof prints there.
            if (label !== 'tetrahedron')
              expect(share, `${where}: ${school.solution.steps.map((step) => step.title).join(' | ')}`).toBeDefined();
            if (share) {
              expectArguedInOrder(school.solution.steps, where);
              // Vertical angles where the point is beyond the end in the plane, the common angle where it is beyond the apex.
              const beyondPlane = apex.includes(from) ? t !== '-1/2' : t === '-1/2';
              expect(share.note, where).toMatch(beyondPlane ? /по вертикальным углам/ : /по общему углу/);
            }
            checked += 1;
          }
      expect(checked).toBeGreaterThan(0);
    },
    120_000,
  );
});
