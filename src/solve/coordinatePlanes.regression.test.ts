import { describe, expect, it } from 'vitest';
import { displayName, lengthAnswer } from '../math/format';
import { radIsZero } from '../math/rad';
import { rat } from '../math/rational';
import { vAdd, vCross, vDot, vIsZero, vScaleRat, vSub, type V3 } from '../math/vec3';
import { computeFigure } from '../model/figure';
import type { PlaneRef } from '../model/planeRef';
import { resolveScene } from '../model/resolveScene';
import { addPoint } from '../model/sceneObjects';
import { sceneFromTemplate } from '../model/sceneTemplate';
import type { Scene } from '../model/types';
import { crossSection, polygonArea } from '../geometry/section';
import { givenPlane } from './givenPlane';
import { solve } from './solvers';
import { NOTE_BUDGET, type GivenPlane, type Pt, type Solution, type SolveInput } from './types';
import { assembleSolveInput } from '../tasks/taskSolveInput';

/**
 * The coordinate solution of a section whose plane is given by parallelism (D-097): the
 * plane is read from its construction, so the answer must be the exact area of the section
 * the resolved plane cuts, for every form, figure and point of the grid, and the steps must
 * say the construction they used.
 */

interface World {
  name: string;
  /** Every point of the grid, named. */
  grid: Pt[];
  vertices: Pt[];
  faces: V3[][];
  faceRefs: Pt[][];
}

function world(name: string, id: string, params: Record<string, string>): World {
  const built = sceneFromTemplate(id, params);
  if (!built.ok) throw new Error(built.error);
  const resolved = resolveScene(built.scene);
  const figure = computeFigure(built.scene, resolved);
  const byId = new Map<string, Pt>();
  const edges = new Map<string, [string, string]>();
  for (const face of figure.faces) {
    face.ids.forEach((v, i) => {
      if (!byId.has(v)) byId.set(v, { id: v, name: figure.points.find((p) => p.id === v)?.name ?? v, position: face.positions[i] });
      const w = face.ids[(i + 1) % face.ids.length];
      edges.set([v, w].sort().join('|'), [v, w]);
    });
  }
  const vertices = [...byId.values()];
  const grid = [...vertices];
  let index = 0;
  for (const [a, b] of edges.values()) {
    const from = byId.get(a)!.position;
    const d = vSub(byId.get(b)!.position, from);
    for (const [n, m] of [
      [1n, 3n],
      [1n, 2n],
      [2n, 3n],
    ]) {
      index += 1;
      grid.push({ id: `g${index}`, name: `M${index}`, position: vAdd(from, vScaleRat(d, rat(n, m))) });
    }
  }
  return {
    name,
    grid,
    vertices,
    faces: figure.faces.map((face) => face.positions),
    faceRefs: figure.faces.map((face) => face.ids.map((v) => byId.get(v)!)),
  };
}

const WORLDS = [
  world('cube a=6', 'cube', { a: '6' }),
  world('box 4x3x5', 'box', { a: '4', b: '3', c: '5' }),
  world('prism n=3', 'prism', { n: '3', a: '4', h: '5' }),
  world('prism n=6', 'prism', { n: '6', a: '2', h: '3' }),
  world('pyramid n=3', 'pyramid', { n: '3', a: '6', h: '4' }),
  world('pyramid n=4', 'pyramid', { n: '4', a: '6', h: '6' }),
];

/** Every `stride`-th cell of an enumeration longer than the cap; deterministic. */
function capped<T>(cells: T[], cap: number): T[] {
  if (cells.length <= cap) return cells;
  const stride = [2, 3, 5, 7, 11, 13, 17, 19, 23, 29, 31, 37, 41, 43, 47, 53, 59, 61, 67, 71, 73, 79, 83, 89, 97].find(
    (p) => p * cap >= cells.length,
  )!;
  return cells.filter((_, i) => i % stride === 0);
}

function pairsOf<T>(items: T[]): [T, T][] {
  return items.flatMap((a, i) => items.slice(i + 1).map((b): [T, T] => [a, b]));
}

const onPlane = (plane: GivenPlane['plane'], at: V3) => radIsZero(vDot(plane.normal, vSub(at, plane.point)));

/** The plane really is the construction named: through its points, along its lines. */
function expectConstruction(given: GivenPlane) {
  const { plane } = given;
  expect(vIsZero(plane.normal)).toBe(false);
  for (const point of given.through) expect(onPlane(plane, point.position)).toBe(true);
  for (const [a, b] of given.lines) expect(radIsZero(vDot(plane.normal, vSub(b.position, a.position)))).toBe(true);
  if (given.parallelTo) {
    const [a, b, c] = given.parallelTo;
    const base = vCross(vSub(b.position, a.position), vSub(c.position, a.position));
    expect(vIsZero(vCross(plane.normal, base))).toBe(true);
  }
}

function expectedAnswer(w: World, plane: GivenPlane['plane']): { ok: true; answerTex: string } | { ok: false; error: string } {
  const outcome = crossSection(w.faces, plane);
  if (!outcome.ok) return { ok: false, error: outcome.error };
  return {
    ok: true,
    answerTex: outcome.section.kind === 'polygon' ? `S = ${lengthAnswer(polygonArea(outcome.section.polygon))}` : 'S = 0',
  };
}

let solvedCells = 0;
let refusedCells = 0;

/** One cell of a sweep: the field's ref, solved by the coordinate method, against the exact section. */
function checkCell(w: World, ref: PlaneRef, ids: Pt[]) {
  const byId = new Map(ids.map((p) => [p.id, p]));
  const given = givenPlane(ref, byId);
  const where = `${w.name} ${ref.form}: ${ref.refs.join(' ')}`;
  if (typeof given === 'string') {
    // A refused construction is refused by the resolution's sentence, whatever the method.
    const input: SolveInput = { slots: { plane: [] }, planes: { plane: given }, faces: w.faces };
    const outcome = solve('section', input);
    expect(outcome.ok, where).toBe(false);
    if (!outcome.ok) expect(outcome.error, where).toBe(given);
    refusedCells += 1;
    return;
  }
  expectConstruction(given);
  const input: SolveInput = { slots: { plane: given.through }, planes: { plane: given }, faces: w.faces, allPoints: ids };
  const outcome = solve('section', input);
  const expected = expectedAnswer(w, given.plane);
  if (!expected.ok) {
    expect(outcome.ok, where).toBe(false);
    if (!outcome.ok) expect(outcome.error, where).toBe(expected.error);
    refusedCells += 1;
    return;
  }
  expect(outcome.ok, where).toBe(true);
  if (!outcome.ok) return;
  solvedCells += 1;
  const solution = outcome.solution;
  expect(solution.answerTex, where).toBe(expected.answerTex);
  expect(solution.question, where).toBe(`Сечение плоскостью ${given.name.display}`);
  expectSteps(solution, given, where);
}

function expectSteps(solution: Solution, given: GivenPlane, where: string) {
  for (const step of solution.steps) {
    expect(step.cues.length, `${where}: ${step.title} cues`).toBeGreaterThan(0);
    expect((step.note ?? '').length, `${where}: ${step.title} note`).toBeLessThanOrEqual(NOTE_BUDGET);
  }
  const cutting = solution.steps.find((step) => step.id === 'cutting-plane')!;
  expect(cutting, where).toBeDefined();
  // The step is the construction: its vectors are written from the field's own points.
  expect(solution.steps.find((step) => step.id === 'cutting-plane-normal')!.lines.join(' '), where).toContain('\\times');
  const coords = solution.steps.filter((step) => /^coords(?:-|$)/.test(step.id));
  expect(coords[0].id).toBe('coords');
  const listed = coords
    .flatMap((step) => step.cues)
    .filter((cue) => cue.kind === 'point')
    .map((cue) => (cue.kind === 'point' ? (cue.label ?? '') : ''));
  const needed = [...given.through, ...given.lines.flat(), ...(given.parallelTo ?? [])].map((p) => p.name);
  for (const name of needed)
    expect(
      listed.some((label) => label.startsWith(displayName(name))),
      `${where}: ${name} listed`,
    ).toBe(true);
  // Each point once.
  expect(new Set(listed).size, where).toBe(listed.length);
}

describe('the coordinate section solution for a plane given by parallelism', () => {
  it.each(WORLDS.map((w) => [w.name, w] as const))('parallel-line: the exact section on %s', (_, w) => {
    const cells: [[Pt, Pt], [Pt, Pt]][] = [];
    for (const pq of pairsOf(w.grid)) for (const line of pairsOf(w.vertices)) cells.push([pq, line]);
    for (const [[p, q], [a, b]] of capped(cells, 350)) {
      checkCell(w, { refs: [p.id, q.id, a.id, b.id], form: 'parallel-line' }, [...w.grid, a, b]);
    }
  });

  it.each(WORLDS.map((w) => [w.name, w] as const))('parallel-lines: the exact section on %s', (_, w) => {
    const lines = pairsOf(w.vertices);
    const cells: [Pt, [Pt, Pt], [Pt, Pt]][] = [];
    for (const m of w.grid) for (const [first, second] of pairsOf(lines)) cells.push([m, first, second]);
    for (const [m, [a, b], [c, d]] of capped(cells, 350)) {
      checkCell(w, { refs: [m.id, a.id, b.id, c.id, d.id], form: 'parallel-lines' }, w.grid);
    }
  });

  it.each(WORLDS.map((w) => [w.name, w] as const))('parallel-plane: the exact section on %s', (_, w) => {
    for (const m of w.grid) {
      for (const face of w.faceRefs) {
        checkCell(w, { refs: [m.id, ...face.map((p) => p.id)], form: 'parallel-plane' }, w.grid);
        // Three of the face's corners name the same plane as the whole face.
        checkCell(w, { refs: [m.id, ...face.slice(0, 3).map((p) => p.id)], form: 'parallel-plane' }, w.grid);
      }
    }
  });

  it('reaches both an answer and a refusal in the sweeps above', () => {
    expect(solvedCells).toBeGreaterThan(1000);
    expect(refusedCells).toBeGreaterThan(50);
  });

  it('writes the construction each form names, in the words of the plan', () => {
    const cube = WORLDS[0];
    const at = (name: string) => cube.vertices.find((p) => p.name === name)!;
    const mid = (a: string, b: string): Pt => ({
      id: `mid-${a}${b}`,
      name: 'K',
      position: vAdd(at(a).position, vScaleRat(vSub(at(b).position, at(a).position), rat(1n, 2n))),
    });
    const k = mid('A', 'B');
    const l: Pt = { ...mid('B', 'C'), id: 'L', name: 'L' };
    const solveRef = (ref: PlaneRef, extra: Pt[]) => {
      const byId = new Map([...cube.vertices, k, l, ...extra].map((p) => [p.id, p]));
      const given = givenPlane(ref, byId) as GivenPlane;
      const outcome = solve('section', {
        slots: { plane: given.through },
        planes: { plane: given },
        faces: cube.faces,
        allPoints: [...byId.values()],
      });
      if (!outcome.ok) throw new Error(outcome.error);
      const cutting = outcome.solution.steps.find((step) => step.id === 'cutting-plane')!;
      const normal = outcome.solution.steps.find((step) => step.id === 'cutting-plane-normal')!;
      return { cutting, normal };
    };
    const line = solveRef({ refs: [k.id, l.id, at('B').id, at('B1').id], form: 'parallel-line' }, []);
    expect(line.normal.note).toContain('от одной точки плоскости');
    expect(line.normal.lines[0]).toBe('\\vec{w}_{KL,BB_{1}}=\\overrightarrow{KL}\\times\\overrightarrow{BB_{1}}');
    expect(line.cutting.note).toContain('Точка B не удовлетворяет уравнению плоскости');
    expect(line.cutting.lines).toContainEqual(expect.stringMatching(/\\vec\{n\}\\cdot\\overrightarrow\{KB\}=.+\\ne 0/));
    const lines = solveRef({ refs: [k.id, at('B').id, at('B1').id, at('A').id, at('D').id], form: 'parallel-lines' }, []);
    expect(lines.cutting.note).toContain('Точки B и A не удовлетворяют уравнению');
    for (const endpoint of ['KB', 'KA']) {
      expect(lines.cutting.lines).toContainEqual(expect.stringContaining(`\\vec{n}\\cdot\\overrightarrow{${endpoint}}=`));
    }
    expect(lines.cutting.lines.filter((row) => row.endsWith('\\ne 0'))).toHaveLength(2);
    const plane = solveRef({ refs: [at('C1').id, at('A').id, at('B').id, at('C').id, at('D').id], form: 'parallel-plane' }, []);
    expect(plane.cutting.note).toBe(
      'Параллельные плоскости имеют общую нормаль: берём нормаль плоскости ABCD и проводим плоскость через C₁.',
    );
  });
});

describe('the section of a round solid by a plane given by parallelism', () => {
  const named = (scene: Scene, points: [string, string, string, string][]): Scene =>
    points.reduce((acc, [name, x, y, z]) => addPoint(acc, { name, role: 'aux', def: { kind: 'coords', x, y, z } }).scene, scene);

  function run(
    template: string,
    params: Record<string, string>,
    extra: [string, string, string, string][],
    ref: (id: (name: string) => string) => { refs: string[]; form: NonNullable<PlaneRef['form']> },
  ) {
    const built = sceneFromTemplate(template, params);
    if (!built.ok) throw new Error(built.error);
    const scene = named(built.scene, extra);
    const resolved = resolveScene(scene);
    expect(resolved.errors).toEqual([]);
    const id = (name: string) => scene.points.find((p) => p.name === name)!.id;
    const input = assembleSolveInput({ scene, taskKind: 'section', slots: { plane: ref(id), target: ['body-1'] } });
    const outcome = solve('section', input);
    if (!outcome.ok) throw new Error(outcome.error);
    return outcome.solution;
  }

  const base: [string, string, string, string][] = [
    ['P', '2', '0', '0'],
    ['Q', '0', '2', '0'],
  ];

  it('cuts a cylinder by a plane parallel to the base: the base circle', () => {
    const solution = run('cylinder', { r: '2', h: '5' }, [...base, ['M', '0', '0', '2']], (id) => ({
      refs: [id('M'), id('O'), id('P'), id('Q')],
      form: 'parallel-plane',
    }));
    expect(solution.answerTex).toBe('S = 4\\pi \\approx 12,5664');
    expect(solution.question).toContain('плоскостью (M ∥ OPQ)');
    expect(solution.steps.map((s) => s.id)).toEqual([
      'coordinate-round-axis',
      'coords',
      'cutting-plane-normal',
      'cutting-plane',
      'body-section-axis-intersection',
      'body-section-circle',
      'body-section-area',
    ]);
    expect(solution.steps[0].lines).toContain('O=(0;0;0)');
    expect(solution.steps.find((step) => step.id === 'coords')!.cues.some((cue) => cue.kind === 'point' && cue.label === 'O')).toBe(false);
    expect(solution.steps.some((s) => s.id === 'body-section-level')).toBe(false);
  });

  it('cuts a cylinder axially by a plane through two axis points parallel to a line', () => {
    const solution = run(
      'cylinder',
      { r: '2', h: '5' },
      [
        ['K', '0', '0', '1'],
        ['L', '0', '0', '4'],
        ['F', '0', '1', '0'],
        ['E', '1', '1', '0'],
      ],
      (id) => ({ refs: [id('K'), id('L'), id('F'), id('E')], form: 'parallel-line' }),
    );
    expect(solution.answerTex).toBe('S = 20');
    expect(solution.question).toMatch(/^Сечение цилиндра .* плоскостью \(K, L ∥ FE\)$/);
    expect(solution.steps.map((s) => s.id)).toContain('body-section-polygon');
    const cue = solution.steps.find((s) => s.id === 'cutting-plane')!.cues[0];
    // The sheet is the section itself, or nothing: the plane has no three corners.
    expect(cue.kind === 'plane' && cue.outline?.length).toBe(4);
  });

  it('cuts a cylinder axially by a plane through a point parallel to two lines', () => {
    const solution = run(
      'cylinder',
      { r: '2', h: '5' },
      [
        ['M', '0', '0', '2'],
        ['F', '0', '1', '0'],
        ['E', '1', '1', '0'],
        ['G', '1', '1', '5'],
      ],
      (id) => ({ refs: [id('M'), id('F'), id('E'), id('E'), id('G')], form: 'parallel-lines' }),
    );
    expect(solution.answerTex).toBe('S = 20');
  });

  it('cuts a cone axially and a sphere by a plane parallel to a plane', () => {
    const cone = run(
      'cone',
      { r: '2', h: '5' },
      [
        ['F', '0', '1', '0'],
        ['E', '1', '1', '0'],
      ],
      (id) => ({ refs: [id('O'), id('S'), id('F'), id('E')], form: 'parallel-line' }),
    );
    expect(cone.answerTex).toBe('S = 10');
    const sphere = run('sphere', { r: '3' }, [...base, ['M', '0', '0', '1']], (id) => ({
      refs: [id('M'), id('O'), id('P'), id('Q')],
      form: 'parallel-plane',
    }));
    expect(sphere.answerTex).toBe('S = 8\\pi \\approx 25,1327');
  });
});

describe('a plane given by three points keeps its steps', () => {
  it('names the plane by its points and draws the sheet through them', () => {
    const cube = WORLDS[0];
    const [a, b, c] = ['A', 'B', 'C1'].map((name) => cube.vertices.find((p) => p.name === name)!);
    const outcome = solve('section', { slots: { plane: [a, b, c] }, faces: cube.faces, allPoints: cube.vertices });
    if (!outcome.ok) throw new Error(outcome.error);
    const cue = outcome.solution.steps.find((s) => s.id === 'cutting-plane')!.cues[0];
    expect(outcome.solution.question).toBe('Сечение плоскостью ABC₁');
    expect(cue.kind === 'plane' && cue.outline).toEqual([a.position, b.position, c.position]);
    expect(outcome.solution.steps.filter((step) => /^coords(?:-|$)/.test(step.id)).flatMap((step) => step.lines)).toHaveLength(
      cube.vertices.length,
    );
  });
});
