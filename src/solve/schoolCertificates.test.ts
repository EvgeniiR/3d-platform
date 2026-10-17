/** Adversarial proof-domain checks, independent of the authored catalogue. */
import { describe, expect, it } from 'vitest';
import { addPoint } from '../model/sceneObjects';
import { resolveScene } from '../model/resolveScene';
import type { Scene } from '../model/types';
import { getMethodOptions } from './methods';
import { solve } from './solvers';
import type { Solution, TaskKind, SolveInput } from './types';
import { LIBRARY, loadLibraryTask } from '../tasks/library';
import { type SlotValue } from './types';
import { assembleSolveInput } from '../tasks/taskSolveInput';
import { templateScene } from '../test/scenes';

function input(scene: Scene, slots: Record<string, SlotValue>): SolveInput {
  return assembleSolveInput({ scene, slots });
}
function school(kind: TaskKind, data: SolveInput, method: 'synthetic' | 'volume' = 'synthetic'): Solution {
  const result = solve(kind, { ...data, method });
  expect(result.ok, result.ok ? '' : result.error).toBe(true);
  if (!result.ok) throw new Error(result.error);
  return result.solution;
}
function text(solution: Solution): string {
  return solution.steps.flatMap((step) => [...step.lines, step.note ?? '']).join('\n');
}

/*
 * A volume used to find a height must have been obtained independently of that height
 * (D-091), and choosing another base of the tetrahedron is what usually makes it so.
 * A figure symmetric enough defeats that choice: every face of a regular tetrahedron is
 * the same distance from the opposite vertex, so the volume is built out of the answer and
 * shows it three steps before the method claims to derive it. The same thing happens to
 * the pairs a cube and a regular prism carry — `B₁` to `(ACD₁)` against `D₁` to `(ACB₁)`.
 * The sweep runs the whole family of faces and several edge lengths, because which vertex
 * a solution is asked about is exactly what one example cannot vary.
 */
describe('a volume that rests on the height it is asked for', () => {
  const refusal = (data: SolveInput) => getMethodOptions('distance-point-plane', data);
  it.each(['3', '6', '√2'])('refuses every face of a regular tetrahedron and names the argument that works (a=%s)', (a) => {
    const scene = templateScene('tetrahedron', { a });
    for (const [point, plane] of [
      ['D', ['A', 'B', 'C']],
      ['A', ['B', 'C', 'D']],
      ['B', ['A', 'C', 'D']],
      ['C', ['A', 'B', 'D']],
    ] as [string, string[]][]) {
      const options = refusal(input(scene, { point: [point], plane }));
      const volume = options.find((option) => option.method === 'volume')!;
      expect(volume.available, `${point} → (${plane.join('')})`).toBe(false);
      expect(volume.reason).toContain('геометрический');
      expect(options.find((option) => option.method === 'synthetic')!.available, `${point} → (${plane.join('')})`).toBe(true);
    }
  });
  /*
   * The twin is no longer a refusal. Four vertices of a box that no edge joins have a volume
   * of their own — the box less four corner tetrahedra — which reads no height of the
   * tetrahedron, so dividing it by the area of a face is an independent measurement (D-091)
   * where «another base» used to measure the answer itself.
   */
  it.each([
    ['cube', { a: '4' }, 'B1', ['A', 'C', 'D1']],
    ['cube', { a: '4' }, 'D1', ['A', 'C', 'B1']],
    ['box', { a: '3', b: '4', c: '12' }, 'B1', ['A', 'D1', 'C']],
  ] as [string, Record<string, string>, string, string[]][])(
    'takes the volume of the tetrahedron inscribed in %s from the box less its corners',
    (id, params, point, plane) => {
      const data = input(templateScene(id, params), { point: [point], plane });
      expect(refusal(data).find((option) => option.method === 'volume')!.available).toBe(true);
      const volume = school('distance-point-plane', data, 'volume');
      const coordinate = solve('distance-point-plane', { ...data, method: 'coordinate' });
      expect(coordinate.ok).toBe(true);
      if (coordinate.ok) expect(volume.answerTex).toBe(coordinate.solution.answerTex);
      expect(volume.steps.some((step) => step.title === 'Четыре угловых тетраэдра')).toBe(true);
    },
  );
  /*
   * Refused only when every base collides. Which base gives the shortest chain is decided
   * before this question is asked, so a collision there is an accident of brevity, not a
   * property of the figure: the volume carries its other bases with it and the argument
   * takes the next one instead of losing the method. A regular triangular prism is the
   * case that shows the difference — the distance from `B` to `(AA₁C₁)` has a base whose
   * height is genuinely something else.
   */
  it('takes another base rather than refusing when one is independent', () => {
    const data = input(templateScene('prism', { n: '3', a: '6', h: '8', origin: 'vertex' }), { point: ['B'], plane: ['A', 'A1', 'C1'] });
    const volume = refusal(data).find((option) => option.method === 'volume')!;
    expect(volume.available).toBe(true);
    const result = solve('distance-point-plane', { ...data, method: 'volume' });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.solution.answerTex).toBe('d = 3\\sqrt{3} \\approx 5,1962');
  });
  /*
   * The other side of the rule: a base that really is a different measurement keeps the
   * method, and so does a point of the plane itself, where both heights are zero because
   * the figure is flat there and showing that is the whole of what the method has to say.
   */
  it('keeps the method where another base measures something else', () => {
    const pyramid = input(templateScene('pyramid', { n: '3', a: '6', h: '6', origin: 'center' }), { point: ['S'], plane: ['A', 'B', 'C'] });
    expect(refusal(pyramid).find((option) => option.method === 'volume')!.available).toBe(true);
    const box = input(templateScene('box', { a: '3', b: '4', c: '12' }), { point: ['A'], plane: ['B', 'D', 'A1'] });
    expect(refusal(box).find((option) => option.method === 'volume')!.available).toBe(true);
  });
});

describe('nondegenerate premises and signed divisions', () => {
  it.each(['1/3', '4', '√2'])('refuses collapsed lines and collinear planes before every method (%s)', (a) => {
    const cube = templateScene('cube', { a });
    const coincident = addPoint(cube, { name: 'M', role: 'aux', def: { kind: 'on-line', a: 'A', b: 'B', t: '0' } }).scene;
    const line = input(coincident, { line: ['A', 'M'], plane: ['A', 'B', 'C'] });
    expect(() => getMethodOptions('angle-line-plane', line)).not.toThrow();
    expect(getMethodOptions('angle-line-plane', line).every((option) => !option.available)).toBe(true);
    const midpoint = addPoint(cube, { name: 'M', role: 'aux', def: { kind: 'midpoint', a: 'A', b: 'B' } }).scene;
    const plane = input(midpoint, { point: ['A1'], plane: ['A', 'B', 'M'] });
    expect(() => getMethodOptions('distance-point-plane', plane)).not.toThrow();
    expect(getMethodOptions('distance-point-plane', plane).every((option) => !option.available)).toBe(true);
  });
  it.each(['-2', '-1/2', '0', '1/2', '1', '2'])('proves membership without a zero-height similarity ratio at t=%s', (t) => {
    const scene = addPoint(templateScene('cube', { a: '4' }), {
      name: 'M',
      role: 'aux',
      def: { kind: 'on-line', a: 'A', b: 'B', t },
    }).scene;
    for (const method of ['synthetic', 'volume'] as const) {
      const result = school('distance-point-plane', input(scene, { point: ['M'], plane: ['A', 'B', 'C'] }), method);
      expect(result.answerTex).toBe('d = 0');
      expect(text(result)).not.toMatch(/\\dfrac\{MM\}|\\dfrac\{[^}]*\}\{BB\}/);
      expect(result.steps.map((step) => step.title)).not.toContain('Перпендикуляр из M');
    }
  });
  it.each(['-2', '-1/2', '0', '1/2', '1', '2'])('keeps length ratios nonnegative and separates collapsed figures at t=%s', (t) => {
    let scene = templateScene('tetrahedron', { a: '6' });
    for (const [name, end] of [
      ['M', 'B'],
      ['N', 'C'],
      ['K', 'D'],
    ])
      scene = addPoint(scene, { name, role: 'aux', def: { kind: 'on-line', a: 'A', b: end, t } }).scene;
    for (const [kind, slots] of [
      ['triangle-area', { tri: ['M', 'N', 'K'] }],
      ['tetrahedron-volume', { tetra: ['A', 'M', 'N', 'K'] }],
    ] as [TaskKind, Record<string, string[]>][]) {
      const data = input(scene, slots),
        result = school(kind, data),
        reference = solve(kind, { ...data, method: 'coordinate' });
      expect(reference.ok).toBe(true);
      if (reference.ok) expect(result.answerTex).toBe(reference.solution.answerTex);
      expect(text(result)).not.toMatch(/\\dfrac\{A[MKN]\}\{[ABCD]+\}[^\n]*=-/);
      if (t === '0') expect(result.steps.map((step) => step.title).join(' ')).not.toMatch(/подоб|Подоб/);
    }
  });
  it.each(['-2', '1/2', '2'])('does not apply solid similarity to coplanar rays at t=%s', (t) => {
    let scene = templateScene('cube', { a: '4' });
    for (const [name, end] of [
      ['M', 'B'],
      ['N', 'C'],
      ['K', 'D'],
    ])
      scene = addPoint(scene, { name, role: 'aux', def: { kind: 'on-line', a: 'A', b: end, t } }).scene;
    const result = school('tetrahedron-volume', input(scene, { tetra: ['A', 'M', 'N', 'K'] }));
    expect(result.answerTex).toBe('V = 0');
    expect(result.steps.map((step) => step.title)).not.toContain('Объёмы подобных пирамид');
  });
  it('treats coplanar nonparallel lines as intersecting in both methods', () => {
    const data = input(templateScene('cube', { a: '4' }), { l1: ['A', 'C'], l2: ['B', 'D'] });
    for (const method of ['synthetic', 'volume'] as const) {
      const result = school('distance-skew-lines', data, method);
      expect(result.answerTex).toBe('d = 0');
      expect(text(result)).not.toMatch(/BD\\parallel \(|тождество метода объёмов/);
    }
  });
  /*
   * One policy for a pair of lines that is not skew, and it is the same in all three
   * arguments: the degeneracy is decided before anything the answer does not use, an
   * argument refuses only where its own machinery degenerates, and a refusal names the
   * argument that answers instead.
   *
   * Before this, the geometric argument reached `d = 0` through twelve steps of a cosine
   * rule whose result the conclusion never read, and printed `V = ⅓·S_{CBD}·AA = ⅓·8·0 = 0`
   * — a height whose two ends are one point. The sweep runs every pair of parallel edges
   * and every pair of crossing diagonals a cube and a box have, because which pair a
   * teacher happens to click is exactly what one example cannot vary.
   */
  it.each([
    ['cube', { a: '4' }],
    ['box', { a: '3', b: '4', c: '12' }],
  ] as [string, Record<string, string>][])('answers a degenerate pair of lines by one policy in %s', (id, params) => {
    const scene = templateScene(id, params);
    const crossing: [string[], string[]][] = [
      [
        ['A', 'C'],
        ['B', 'D'],
      ],
      [
        ['A', 'C1'],
        ['B', 'D1'],
      ],
      [
        ['A', 'B1'],
        ['B', 'A1'],
      ],
    ];
    for (const [l1, l2] of crossing) {
      const data = input(scene, { l1, l2 });
      for (const method of ['synthetic', 'volume', 'coordinate'] as const) {
        const result = solve('distance-skew-lines', { ...data, method });
        expect(result.ok, `${l1.join('')}/${l2.join('')} [${method}]`).toBe(true);
        if (!result.ok) continue;
        expect(result.solution.answerTex, `${l1.join('')}/${l2.join('')} [${method}]`).toBe('d = 0');
        // No height from a point to itself, in any figure and under any name.
        for (const line of result.solution.steps.flatMap((step) => step.lines)) {
          expect(line, `${l1.join('')}/${l2.join('')} [${method}]`).not.toMatch(/([A-ZА-Я](?:_\{\d\})?)\1(?![A-Za-z_])/);
        }
        // The degeneracy is decided before anything the answer does not use: no cosine
        // rule, no supplementary-angle construction, nothing about the angle at all.
        for (const title of result.solution.steps.map((step) => step.title)) {
          expect(title, `${l1.join('')}/${l2.join('')} [${method}]`).not.toMatch(/Теорема косинусов|Острый угол|Противоположный луч/);
        }
        expect(result.solution.steps.length, `${l1.join('')}/${l2.join('')} [${method}]`).toBeLessThanOrEqual(8);
      }
    }
    const parallel: [string[], string[]][] = [
      [
        ['A', 'B'],
        ['D', 'C'],
      ],
      [
        ['A', 'A1'],
        ['B', 'B1'],
      ],
      [
        ['A', 'B'],
        ['A1', 'B1'],
      ],
    ];
    for (const [l1, l2] of parallel) {
      const data = input(scene, { l1, l2 });
      const geometric = solve('distance-skew-lines', { ...data, method: 'synthetic' });
      expect(geometric.ok, `${l1.join('')}/${l2.join('')} [synthetic]`).toBe(true);
      if (geometric.ok) {
        expect(geometric.solution.steps.length, `${l1.join('')}/${l2.join('')}`).toBeLessThanOrEqual(6);
        for (const title of geometric.solution.steps.map((step) => step.title)) {
          expect(title, `${l1.join('')}/${l2.join('')}`).not.toMatch(/Теорема косинусов|Острый угол/);
        }
      }
      for (const method of ['volume', 'coordinate'] as const) {
        const result = solve('distance-skew-lines', { ...data, method });
        expect(result.ok, `${l1.join('')}/${l2.join('')} [${method}]`).toBe(false);
        if (!result.ok) expect(result.error, `${l1.join('')}/${l2.join('')} [${method}]`).toContain('геометрический метод');
      }
    }
  });
});

describe('semantic constructions and elementary strategies', () => {
  it('recognizes the same base center from the face-center tool and opposite-vertex midpoint', () => {
    const base = templateScene('pyramid', { n: '4', a: '6', h: '4', origin: 'center' });
    const scenes = [
      addPoint(base, {
        name: 'O',
        role: 'aux',
        def: { kind: 'face-center', refs: ['A', 'B', 'C', 'D'], definition: 'parallelogram-diagonals' },
      }).scene,
      addPoint(base, { name: 'O', role: 'aux', def: { kind: 'midpoint', a: 'A', b: 'C' } }).scene,
    ];
    const results = scenes.map((scene) => school('distance-point-plane', input(scene, { point: ['O'], plane: ['S', 'A', 'B'] })));
    expect(results.map((result) => result.answerTex)).toEqual(['d = \\dfrac{12}{5} \\approx 2,4', 'd = \\dfrac{12}{5} \\approx 2,4']);
    for (const result of results) {
      expect(result.steps.length).toBeLessThanOrEqual(15);
      // The native proof of the midpoint scene names the plane of the section in the title: «Перпендикулярное сечение (SOM)».
      expect(result.steps.some((step) => step.title.startsWith('Перпендикулярное сечение'))).toBe(true);
    }
  });
  it('resolves a construction DAG independently of storage order and irrelevant free points', () => {
    const cube = templateScene('cube', { a: '4' });
    let defined = addPoint(cube, { name: 'M', role: 'aux', def: { kind: 'midpoint', a: 'A', b: 'B' } }).scene;
    defined = addPoint(defined, { name: 'H', role: 'aux', def: { kind: 'foot-line', point: 'M', a: 'B', b: 'C1' } }).scene;
    defined = addPoint(defined, { name: 'N', role: 'aux', def: { kind: 'midpoint', a: 'M', b: 'H' } }).scene;
    const counts = defined.points.length;
    for (let offset = 0; offset < counts; offset++)
      for (const reverse of [false, true]) {
        const rotated = [...defined.points.slice(offset), ...defined.points.slice(0, offset)];
        const scene = { ...defined, points: reverse ? rotated.reverse() : rotated };
        expect(resolveScene(scene).errors).toEqual([]);
        expect(school('triangle-area', input(scene, { tri: ['A', 'B', 'C'] })).answerTex).toBe('S = 8');
        const selected = input(scene, { point: ['N'], line: ['B', 'C1'] });
        const actual = school('distance-point-line', selected),
          reference = solve('distance-point-line', selected);
        expect(reference.ok).toBe(true);
        if (reference.ok) expect(actual.answerTex).toBe(reference.solution.answerTex);
      }
    let unrelated = addPoint(cube, { name: 'F', role: 'aux', def: { kind: 'coords', x: '1', y: '1', z: '1' } }).scene;
    unrelated = addPoint(unrelated, { name: 'H', role: 'aux', def: { kind: 'foot-line', point: 'F', a: 'B', b: 'C1' } }).scene;
    expect(resolveScene(unrelated).errors).toEqual([]);
    expect(school('triangle-area', input(unrelated, { tri: ['A', 'B', 'C'] })).answerTex).toBe('S = 8');
    const unavailable = solve('triangle-area', { ...input(unrelated, { tri: ['A', 'H', 'C'] }), method: 'synthetic' });
    expect(unavailable.ok).toBe(false);
    if (!unavailable.ok) expect(unavailable.error).not.toMatch(/K|P|H/);
  });
  it.each(['-1', '0', '1/3', '1', '2'])('preserves a coincident foot when its defining line is reversed at t=%s', (t) => {
    let scene = addPoint(templateScene('cube', { a: '4' }), { name: 'M', role: 'aux', def: { kind: 'on-line', a: 'B', b: 'C1', t } }).scene;
    scene = addPoint(scene, { name: 'H', role: 'aux', def: { kind: 'foot-line', point: 'M', a: 'C1', b: 'B' } }).scene;
    for (const slots of [
      { point: ['H'], line: ['A', 'D'] },
      { point: ['H'], line: ['C1', 'B'] },
    ]) {
      const data = input(scene, slots),
        reference = solve('distance-point-line', data),
        actual = school('distance-point-line', data);
      expect(reference.ok).toBe(true);
      if (reference.ok) expect(actual.answerTex).toBe(reference.solution.answerTex);
    }
  });
  it('does not bind the proof to vertex ids, source order, or original names', () => {
    const original = templateScene('cube', { a: '4' }),
      map = new Map(original.points.map((p, i) => [p.id, { id: `vertex-${i}`, name: `Q${i}` }]));
    const scene = { ...original, points: original.points.map((p) => ({ ...p, ...map.get(p.id)! })).reverse() };
    const ids = (names: string[]) => names.map((name) => map.get(name)!.id);
    const result = school('distance-skew-lines', input(scene, { l1: ids(['A', 'B1']), l2: ids(['B', 'C1']) }), 'volume');
    expect(text(result)).not.toMatch(/основанию ABC|AB·CD/);
    expect(result.question).toContain('Q');
  });
  it.each(['school-tetrahedron-skew-distance', 'school-pyramid3-skew-opposite-edges', 'cube-section-hexagon'])(
    'uses an elementary spatial strategy for %s',
    (id) => {
      const task = LIBRARY.find((task) => task.id === id)!;
      const loaded = loadLibraryTask(task);
      if (!loaded.ok) throw new Error(loaded.error);
      const result = school(task.kind, input(loaded.loaded.scene, loaded.loaded.slots));
      expect(result.steps.length).toBeLessThanOrEqual(id === 'cube-section-hexagon' ? 20 : 12);
      expect(result.steps.map((step) => step.title).join(' ')).toMatch(
        id === 'cube-section-hexagon' ? /Центр фигуры лежит в сечении/ : /Общий перпендикуляр в плоском сечении/,
      );
    },
  );
});
