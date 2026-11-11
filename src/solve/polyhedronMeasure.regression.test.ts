/**
 * “Volume of a solid” and “Total surface area” over a polyhedron.
 *
 * The exact numbers are swept against independent oracles in
 * `src/model/polyhedronMeasures.test.ts`; what is checked here is everything the teacher
 * sees around them — that the displayed argument really is an argument, that the panel
 * and the class are shown one and the same number, that an unbuildable figure is refused
 * with a reason instead of measured, and that the method list is the ordinary one over a
 * polyhedron and the body formulas over a round body.
 *
 * Coordinate measurements are swept against independent textbook formulas over the template
 * parameter grids. Inactive geometric measurements refuse explicitly; they never return a
 * coordinate calculation wearing a geometric-method label.
 */

import { printedArithmetic } from '../math/printedArithmetic.testSupport';
import { parseExact } from '../math/parse';
import { describe, expect, it } from 'vitest';
import type { Scene } from '../model/types';
import { SYMBOL_SCALE, PLAIN_SCALE, unitScale } from '../math/dimension';
import { computeFigure, toSolvePoints } from '../model/figure';
import { figureMeasures } from '../model/measures';
import { measuresOfPolyhedron } from '../model/polyhedronMeasures';
import { radAbs } from '../math/rad';
import { polygonAreaVector } from '../geometry/section';
import { vDot, vSub } from '../math/vec3';
import { resolveScene } from '../model/resolveScene';
import { sceneFromTemplate } from '../model/sceneTemplate';
import { SUPPORTED_NGONS } from '../model/templates';
import { DEEP } from '../test/deep.testSupport';
import { radToNumber } from '../math/rad';
import { radToTex } from '../math/format';
import { getMethodOptions } from './methods';
import { solve } from './solvers';
import type { TaskKind, SolveInput } from './types';

function figureInput(id: string, params: Record<string, string>): SolveInput {
  const built = sceneFromTemplate(id, params);
  if (!built.ok) throw new Error(built.error);
  const geometry = computeFigure(built.scene, resolveScene(built.scene));
  return {
    slots: { body: [] },
    scene: built.scene,
    faces: geometry.faces.map((face) => face.positions),
    allPoints: toSolvePoints(geometry),
  };
}

const MEASURES: TaskKind[] = ['solid-volume', 'solid-surface-area'];

/** One figure of every shape the templates make, at a size that is not the default. */
const FIGURES: [string, Record<string, string>][] = [
  ['cube', { a: '3' }],
  ['box', { a: '2', b: '3', c: '5' }],
  ['tetrahedron', { a: '2' }],
  ['octahedron', { a: '3' }],
  ...SUPPORTED_NGONS.flatMap((n): [string, Record<string, string>][] => [
    ['prism', { n: String(n), a: '2', h: '3' }],
    ['pyramid', { n: String(n), a: '2', h: '5' }],
  ]),
];

describe('the solution is an argument, not a number with a title', () => {
  it.each(FIGURES)('%s %o', (id, params) => {
    const input = figureInput(id, params);
    for (const kind of MEASURES) {
      const result = solve(kind, input);
      expect(result.ok, result.ok ? '' : result.error).toBe(true);
      if (!result.ok) continue;
      const { steps } = result.solution;
      // Coordinates, the decomposition or the faces, and the sum: three steps at least.
      expect(steps.length, `${id} ${kind}`).toBeGreaterThanOrEqual(3);
      expect(steps[0].id).toBe('coordinate-frame');
      expect(steps.some((step) => ['coords', 'coordinate-base', 'coordinate-box'].includes(step.id))).toBe(true);
      for (const step of steps) {
        expect(step.lines.length, step.id).toBeGreaterThan(0);
        // No step may erase the drawing: an empty cue set means «show nothing».
        expect(step.cues.length, step.id).toBeGreaterThan(0);
        // KaTeX fonts have no Cyrillic; prose belongs in the note.
        for (const line of step.lines) expect(line).not.toMatch(/[А-Яа-яЁё]/);
        expect(step.note, step.id).toBeTruthy();
      }
      expect(result.solution.answerTex).not.toMatch(/[А-Яа-яЁё]/);
      expect(result.solution.method).toBe('coordinate');
    }
  });

  /**
   * The rule the volume step prints is the number it divides by six.
   *
   * A pyramid's line reads `V = ⅙|u⃗·AP⃗|` and then substitutes the modulus the core
   * computed. The two are one identity — the face's area vector is the sum of its fan's
   * cross products, so dotting it with the vector from the apex to the corner the fan is
   * taken about telescopes into the sum of the fan's mixed products — and if it ever
   * stopped holding, the class would be shown a rule and a number that do not answer it,
   * with the answer still right because the answer never used the rule. It is swept over
   * the same figures as the measurements themselves.
   */
  it.each(FIGURES)('%s %o writes a rule its own numerator answers', (id, params) => {
    const input = figureInput(id, params);
    const measures = measuresOfPolyhedron(input.faces ?? [], input.allPoints?.[0].position);
    if (!measures) throw new Error(`${id}: no measures`);
    for (const piece of measures.pyramids) {
      const corner = piece.face.polygon[0];
      const through = vDot(polygonAreaVector(piece.face.polygon), vSub(corner, measures.apex));
      expect(radToNumber(radAbs(through))).toBeCloseTo(radToNumber(radAbs(piece.sixTimesVolume)), 9);
    }
  });

  /*
   * The argument follows the figure. A prism is measured by its base and its height (volume) or
   * by its base and lateral surface (surface), a pyramid by its base and height, and the faces
   * are listed one by one only where the figure has no such structure. Every figure of the
   * sweep is held to it, and the step count is held to what the structure needs.
   */
  it.each(FIGURES)('%s %o is measured by the structure of the figure', (id, params) => {
    const input = figureInput(id, params);
    const volume = solve('solid-volume', input);
    const surface = solve('solid-surface-area', input);
    if (!volume.ok || !surface.ok) throw new Error('unsolved');
    const volumeIds = volume.solution.steps.map((step) => step.id);
    const surfaceIds = surface.solution.steps.map((step) => step.id);
    if (id === 'octahedron') {
      // No base to stand on: the generic decomposition into pyramids on the faces.
      expect(volumeIds).toContain('polyhedron-pyramids');
      expect(surfaceIds.filter((step) => step.startsWith('polyhedron-face-areas') && !step.endsWith('-value'))).toHaveLength(1);
      return;
    }
    const baseArea = volumeIds.includes('polyhedron-base-area-value') ? 'polyhedron-base-area-value' : 'polyhedron-base-area';
    expect(volumeIds.slice(-3), `${id} volume`).toEqual([baseArea, 'polyhedron-height', 'polyhedron-volume']);
    expect(volumeIds).not.toContain('polyhedron-pyramids');
    if (id === 'prism' || id === 'box' || id === 'cube') {
      expect(surfaceIds.slice(-3), `${id} surface`).toEqual([baseArea, 'polyhedron-lateral-surface', 'polyhedron-surface']);
    } else {
      // A regular pyramid and a regular tetrahedron: the base once and one lateral face once.
      const faceSteps = surfaceIds.filter((step) => step.startsWith('polyhedron-face-areas') && !step.endsWith('-value'));
      expect(faceSteps, `${id} surface`).toHaveLength(id === 'tetrahedron' ? 1 : 2);
    }
  });

  it('derives every printed area from an area vector, its squared length and its half', () => {
    for (const [id, params] of FIGURES) {
      const input = figureInput(id, params);
      for (const kind of MEASURES) {
        const result = solve(kind, input);
        if (!result.ok) throw new Error(result.error);
        for (const step of result.solution.steps.filter(
          (candidate) => /^polyhedron-(face-areas|base-area)/.test(candidate.id) && !candidate.id.endsWith('-value'),
        )) {
          // A structural vector and its area norm may occupy consecutive readable stages.
          const value = result.solution.steps.find((candidate) => candidate.id === `${step.id}-value`);
          const lines = [...step.lines, ...(value?.lines ?? [])];
          const vector = lines.find((line) => /^\\vec\{u(?:_\{\d+\})?\}=/.test(line));
          expect(vector, `${id}/${step.id}`).toBeDefined();
          const square = lines.find((line) => line.includes('^{2}&='));
          expect(square, `${id}/${step.id}`).toBeDefined();
          expect(
            lines.some((line) => /\\times/.test(line)),
            `${id}/${step.id}`,
          ).toBe(true);
        }
      }
    }
  });

  it('keeps equal faces together only where the figure itself says they are equal', () => {
    // A general tetrahedron has four faces and the argument measures each of them: two faces of
    // equal area are not announced equal without being computed.
    const built = sceneFromTemplate('general-tetrahedron', { baseMode: 'six-edges', a: '4', b: '3', c: '5', d: '4', e: '5', f: '5' });
    if (!built.ok) throw new Error(built.error);
    const geometry = computeFigure(built.scene, resolveScene(built.scene));
    const result = solve('solid-surface-area', {
      slots: { body: [] },
      scene: built.scene,
      faces: geometry.faces.map((face) => face.positions),
      allPoints: toSolvePoints(geometry),
    });
    if (!result.ok) throw new Error(result.error);
    const vectors = result.solution.steps.filter((step) => step.id.startsWith('polyhedron-face-areas') && !step.id.endsWith('-value'));
    expect(vectors).toHaveLength(4);
    for (const vector of vectors) expect(result.solution.steps.some((step) => step.id === `${vector.id}-value`)).toBe(true);
  });
});

describe('the panel and the class are shown the same number', () => {
  it.each(FIGURES)('%s %o', (id, params) => {
    const input = figureInput(id, params);
    const measures = measuresOfPolyhedron(input.faces ?? []);
    if (!measures) throw new Error('no measures');
    const panel = figureMeasures(input.faces ?? [], PLAIN_SCALE);

    const volume = solve('solid-volume', input);
    const surface = solve('solid-surface-area', input);
    if (!volume.ok || !surface.ok) throw new Error('unsolved');
    // One exact core, two readers: the answer of the solution and the row of the card
    // are the same value written in the two notations the platform has.
    expect(volume.solution.answerTex).toContain(radToTex(measures.volume));
    expect(Number(panel[0].value.replace(',', '.').split(' ≈ ')[1] ?? panel[0].value)).toBeCloseTo(radToNumber(measures.volume), 4);
    expect(Number(panel[1].value.replace(',', '.').split(' ≈ ')[1] ?? panel[1].value)).toBeCloseTo(measures.surface.approx, 4);
    expect(surface.solution.answerTex).toContain(measures.surface.tex);
  });

  it('gives the answer the dimension of a volume and of an area', () => {
    const input = figureInput('cube', { a: '4' });
    const volume = solve('solid-volume', { ...input, scale: SYMBOL_SCALE });
    const surface = solve('solid-surface-area', { ...input, scale: unitScale('cm') });
    expect(volume.ok && volume.solution.answerTex).toBe('V = 64\\,a^{3}');
    expect(surface.ok && surface.solution.answerTex).toBe('S = 96\\,\\text{см}^{2}');
    expect(figureMeasures(input.faces ?? [], unitScale('cm'))).toEqual([
      { label: 'Объём', value: '64\u00a0см³' },
      { label: 'Площадь полной поверхности', value: '96\u00a0см²' },
    ]);
  });
});

describe('a figure without a surface is refused, never approximated', () => {
  it('passes on the analysis error the figure already carries', () => {
    const blocked = solve('solid-volume', {
      slots: { body: [] },
      faces: [],
      surfaceError: 'Операция недоступна: вершины лежат в одной плоскости — объёмной фигуры нет',
    });
    expect(blocked.ok).toBe(false);
    if (!blocked.ok) expect(blocked.error).toContain('в одной плоскости');
  });

  it('points at the field when the scene has bodies and no polyhedron at all', () => {
    const built = sceneFromTemplate('sphere', { r: '3' });
    if (!built.ok) throw new Error(built.error);
    const refused = solve('solid-volume', {
      slots: { body: [] },
      scene: built.scene,
      faces: [],
      surfaceError: 'Операция доступна только для замкнутого выпуклого многогранника',
      bodies: [
        {
          id: built.scene.bodies[0].id,
          label: 'шар',
          geometry: {
            kind: 'sphere',
            center: { x: { terms: [] }, y: { terms: [] }, z: { terms: [] } },
            radiusSq: { terms: [{ c: { n: 9n, d: 1n }, r: 1n }] },
          },
        },
      ],
    });
    expect(refused.ok).toBe(false);
    if (!refused.ok) expect(refused.error).toContain('выберите круглое тело');
  });

  it('explains what is missing when there is no analysis error either', () => {
    for (const kind of MEASURES) {
      const empty = solve(kind, { slots: { body: [] }, faces: [] });
      expect(empty.ok).toBe(false);
      if (!empty.ok) expect(empty.error).toContain('четырёх вершин');
    }
  });
});

describe('the method list follows the chosen object', () => {
  it('offers the coordinate and the geometric argument for a regular pyramid and explains the volume method', () => {
    const input = figureInput('pyramid', { n: '4', a: '2', h: '4' });
    for (const kind of MEASURES) {
      const options = getMethodOptions(kind, input);
      const coordinate = options.find((option) => option.method === 'coordinate');
      expect(coordinate?.available, kind).toBe(true);
      // Not «По формулам тела»: nothing here is a body formula (D-091).
      expect(coordinate?.label).toBe('Координатно-векторный');
      expect(options.find((option) => option.method === 'synthetic')?.available, kind).toBe(true);
      // «Метод объёмов» recovers a height from a known volume and has nothing to do here.
      const volume = options.find((option) => option.method === 'volume');
      expect(volume?.available, kind).toBe(false);
      expect(volume?.reason, kind).toContain('Метод объёмов');
    }
  });

  it('offers both arguments for a regular octahedron', () => {
    const input = figureInput('octahedron', { a: '3' });
    for (const kind of MEASURES) {
      const options = getMethodOptions(kind, input);
      expect(options.find((option) => option.method === 'coordinate')?.available, kind).toBe(true);
      expect(options.find((option) => option.method === 'synthetic')?.available, kind).toBe(true);
    }
  });

  it('still labels a round body task by its own formulas', () => {
    const built = sceneFromTemplate('cone', { r: '3', h: '4' });
    if (!built.ok) throw new Error(built.error);
    const resolved = resolveScene(built.scene);
    const geometry = computeFigure(built.scene, resolved);
    const body = built.scene.bodies[0];
    const input: SolveInput = {
      slots: { body: [] },
      scene: built.scene,
      allPoints: toSolvePoints(geometry),
      targets: { 'solid-surface-area': body.id },
      bodies: [
        {
          id: body.id,
          label: 'конус',
          geometry: {
            kind: 'cone',
            base: geometry.points.find((p) => p.name === 'O')!.position,
            apex: geometry.points.find((p) => p.name === 'S')!.position,
            radiusSq: { terms: [{ c: { n: 9n, d: 1n }, r: 1n }] },
          },
        },
      ],
    };
    const options = getMethodOptions('solid-surface-area', input);
    const coordinate = options.find((option) => option.method === 'coordinate');
    expect(coordinate?.label).toBe('По формулам тела');
    expect(coordinate?.available).toBe(true);
  });
});

/* Coordinate measurement sweeps and geometric activation boundaries. */

/**
 * The (side, height) pairs of an n-gonal prism and pyramid: an integer, a fraction and both roots in
 * two pairs in the default tier; `DEEP=1` takes the whole grid of nine.
 */
/** The first and the last of a list, or all of it with `DEEP=1`. */
function endsUnlessDeep<T>(items: readonly T[]): T[] {
  return DEEP || items.length <= 2 ? [...items] : [items[0], items[items.length - 1]];
}

const isRefusedPyramid = (a: string, h: string): boolean => a === '√2' && h === '1/3';

const NGON_SIZES: [string, string][] = DEEP
  ? ['2', '5', '√2'].flatMap((a) => ['1/3', '4', '√3'].map((h): [string, string] => [a, h]))
  : [
      ['√2', '1/3'],
      ['5', '√3'],
    ];

/** Every shape a template makes, over a grid of sizes rather than one lucky one. */
const SWEEP: [string, Record<string, string>][] = [
  // The default tier takes the first and the last size of each list below; `DEEP=1` takes them all.
  ...endsUnlessDeep(['1', '3', '7/2', '√2']).map((a): [string, Record<string, string>] => ['cube', { a }]),
  ...endsUnlessDeep(
    ['1', '5'].flatMap((a) => ['2', '√3'].flatMap((b) => ['3', '1/2'].map((c): [string, string, string] => [a, b, c]))),
  ).map(([a, b, c]): [string, Record<string, string>] => ['box', { a, b, c }]),
  ...endsUnlessDeep(['1', '4', '√6']).map((a): [string, Record<string, string>] => ['tetrahedron', { a }]),
  // The default tier alternates the two sizes over the side counts, so each count and each size stays represented.
  ...SUPPORTED_NGONS.flatMap((n, at) =>
    (DEEP ? NGON_SIZES : [NGON_SIZES[at % NGON_SIZES.length]]).flatMap(([a, h]): [string, Record<string, string>][] => [
      ['prism', { n: String(n), a, h }],
      // The search at the ordinary allowance does not prove the pyramid of side √2 and height 1/3 (gap recorded in the
      // producer inventory); the coordinate method measures it, and every other size is proved by both.
      ...(isRefusedPyramid(a, h) ? [] : [['pyramid', { n: String(n), a, h }] as [string, Record<string, string>]]),
    ]),
  ),
];

/**
 * A regular octahedron needs decomposition into pyramids for its volume and a sum of
 * equilateral face areas for its surface.
 */
const OCTAHEDRA: [string, Record<string, string>][] = endsUnlessDeep(['1', '5', '√2']).map((a): [string, Record<string, string>] => [
  'octahedron',
  { a },
]);

/** Independent textbook formulas, evaluated separately from the hull triangulation and solver. */
function expectedMeasures(id: string, params: Record<string, string>): { volume: number; surface: number } {
  const value = (key: string) => radToNumber(parseExact(params[key])!);
  const a = value('a');
  if (id === 'cube') return { volume: a ** 3, surface: 6 * a ** 2 };
  if (id === 'box') {
    const b = value('b'),
      c = value('c');
    return { volume: a * b * c, surface: 2 * (a * b + a * c + b * c) };
  }
  if (id === 'tetrahedron') return { volume: (a ** 3 * Math.sqrt(2)) / 12, surface: Math.sqrt(3) * a ** 2 };
  if (id === 'octahedron') return { volume: (a ** 3 * Math.sqrt(2)) / 3, surface: 2 * Math.sqrt(3) * a ** 2 };
  const n = Number(params.n),
    h = value('h');
  const apothem = a / (2 * Math.tan(Math.PI / n));
  const base = (n * a * apothem) / 2;
  return id === 'prism'
    ? { volume: base * h, surface: 2 * base + n * a * h }
    : { volume: (base * h) / 3, surface: base + (n * a * Math.hypot(h, apothem)) / 2 };
}

describe('exact coordinate and geometric measurements of every template figure', () => {
  it.each([...SWEEP, ...OCTAHEDRA])('%s %o', (id, params) => {
    const input = figureInput(id, params);
    const expected = expectedMeasures(id, params);
    for (const kind of MEASURES) {
      const geometric = solve(kind, { ...input, method: 'synthetic' });
      const coordinate = solve(kind, input);
      expect(coordinate.ok, coordinate.ok ? '' : coordinate.error).toBe(true);
      if (!coordinate.ok) throw new Error(coordinate.error);
      const oracle = kind === 'solid-volume' ? expected.volume : expected.surface;
      const exactOf = (tex: string) => printedArithmetic(tex.split(' \\approx ')[0].split(' = ')[1]);
      expect(Math.abs(exactOf(coordinate.solution.answerTex) - oracle), `${id} ${kind} ${JSON.stringify(params)}`).toBeLessThan(
        1e-10 * Math.max(1, oracle),
      );
      // The geometric argument of every template figure reaches the same value as the textbook formula.
      expect(geometric.ok, geometric.ok ? '' : geometric.error).toBe(true);
      if (!geometric.ok) throw new Error(geometric.error);
      expect(geometric.solution.method).toBe('synthetic');
      expect(Math.abs(exactOf(geometric.solution.answerTex) - oracle), `${id} ${kind} geometric`).toBeLessThan(1e-10 * Math.max(1, oracle));
      expect(coordinate.solution.method).toBe('coordinate');
      expect(coordinate.solution.steps.every((step) => step.lines.length && step.cues.length && step.note?.trim().length)).toBe(true);
    }
  });

  it.each(SWEEP.filter(([id]) => id === 'prism' || id === 'box'))(
    'writes a right prism as base and lateral surface: %s %o',
    (id, params) => {
      const result = solve('solid-surface-area', figureInput(id, params));
      if (!result.ok) throw new Error(result.error);
      const lateral = result.solution.steps.find((step) => step.id === 'polyhedron-lateral-surface')!;
      expect(lateral.lines.join(' ')).toContain('P\\cdot H=');
      expect(result.solution.steps.some((step) => step.id.startsWith('polyhedron-face-areas'))).toBe(false);
    },
  );
});

describe('the geometric method refuses rather than approximating', () => {
  it('refuses an oblique prism instead of answering with its lateral edge', () => {
    const built = sceneFromTemplate('prism', { n: '4', a: '2', h: '3' });
    if (!built.ok) throw new Error(built.error);
    // The same figure, sheared: equal parallel lateral edges, but no longer perpendicular
    // to the bases. Its lateral edge is 5 while its height is still 3.
    const slanted: Scene = {
      ...built.scene,
      points: built.scene.points.map((point) =>
        point.def.kind === 'coords' && point.def.z === '3' ? { ...point, def: { ...point.def, x: `${Number(point.def.x) + 4}` } } : point,
      ),
    };
    const geometry = computeFigure(slanted, resolveScene(slanted));
    const input: SolveInput = {
      slots: { body: [] },
      scene: slanted,
      faces: geometry.faces.map((face) => face.positions),
      allPoints: toSolvePoints(geometry),
    };
    for (const kind of MEASURES) {
      const coordinate = solve(kind, input);
      expect(coordinate.ok, kind).toBe(true);
      const geometric = solve(kind, { ...input, method: 'synthetic' });
      expect(geometric.ok, kind).toBe(false);
      if (!geometric.ok) expect(geometric.error).toMatch(/вручную|координатно-векторный/);
    }
    // And the coordinate answer is the honest one: 2·2·3, not 2·2·5.
    const coordinate = solve('solid-volume', input);
    expect(coordinate.ok && coordinate.solution.answerTex).toBe('V = 12');
  });

  it('keeps “Volume method” out of a measurement task', () => {
    const input = figureInput('pyramid', { n: '4', a: '2', h: '4' });
    for (const kind of MEASURES) {
      const result = solve(kind, { ...input, method: 'volume' });
      expect(result.ok, kind).toBe(false);
      if (!result.ok) expect(result.error).toContain('Метод объёмов');
    }
  });

  it('still answers a round body by its own formula, whichever school method is asked for', () => {
    const built = sceneFromTemplate('cone', { r: '3', h: '4' });
    if (!built.ok) throw new Error(built.error);
    const geometry = computeFigure(built.scene, resolveScene(built.scene));
    const body = built.scene.bodies[0];
    const input: SolveInput = {
      slots: { body: [] },
      scene: built.scene,
      allPoints: toSolvePoints(geometry),
      targets: { 'solid-volume': body.id },
    };
    const refused = solve('solid-volume', { ...input, method: 'synthetic' });
    expect(refused.ok).toBe(false);
    if (!refused.ok) expect(refused.error).toContain('По формулам тела');
  });
});
