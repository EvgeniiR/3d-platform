/**
 * “Solid volume” and “Total surface area” over a polyhedron.
 *
 * The exact numbers are swept against independent oracles in
 * `src/model/polyhedronMeasures.test.ts`; what is checked here is everything the teacher
 * sees around them — that the displayed argument really is an argument, that the panel
 * and the class are shown one and the same number, that an unbuildable figure is refused
 * with a reason instead of measured, and that the method list is the ordinary one over a
 * polyhedron and the body formulas over a round body.
 *
 * The geometric argument is swept against the coordinate one: over every template and a
 * grid of its parameters the two must agree on the very same `Rad`, and where the
 * geometric one refuses, the refusal must be a refusal and not a quieter wrong number.
 */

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

/**
 * Every `S_{...}` face symbol of a printed line, in order — brace-aware, because a face
 * name carries subscripted vertices of its own: `S_{AA_{1}B_{1}B}` nests a `{1}` inside
 * the outer `{...}` a naive `[^}]*` match would stop at.
 */
function faceSymbols(line: string): string[] {
  const symbols: string[] = [];
  for (let at = line.indexOf('S_{'); at >= 0; at = line.indexOf('S_{', at + 1)) {
    const open = at + 2;
    let depth = 0;
    let i = open;
    for (; i < line.length; i += 1) {
      if (line[i] === '{') depth += 1;
      else if (line[i] === '}') {
        depth -= 1;
        if (depth === 0) break;
      }
    }
    symbols.push(line.slice(open + 1, i));
  }
  return symbols;
}

/**
 * The last line, among several, that names two or more faces as equal.
 *
 * A step may state more than one equality — a prism's bases and its lateral ring, a
 * pyramid's equal lateral edges and its equal lateral faces — and the ring, when there is
 * one distinct from the base(s), is always the one printed last: `readSolid` (solidSchool.ts)
 * and `solvePolyhedronMeasure` (solvers.ts) both build the base's own equality first and
 * only then the lateral one, and a base of exactly one member is filtered out entirely.
 */
function lastFaceChain(lines: readonly string[]): string[] {
  let best: string[] = [];
  for (const line of lines) {
    const symbols = faceSymbols(line);
    if (symbols.length >= 2) best = symbols;
  }
  return best;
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
      expect(surfaceIds.filter((step) => step.startsWith('polyhedron-face-areas'))).toHaveLength(1);
      return;
    }
    expect(volumeIds.slice(-3), `${id} volume`).toEqual(['polyhedron-base-area', 'polyhedron-height', 'polyhedron-volume']);
    expect(volumeIds).not.toContain('polyhedron-pyramids');
    if (id === 'prism' || id === 'box' || id === 'cube') {
      expect(surfaceIds.slice(-3), `${id} surface`).toEqual(['polyhedron-base-area', 'polyhedron-lateral-surface', 'polyhedron-surface']);
    } else {
      // A regular pyramid and a regular tetrahedron: the base once and one lateral face once.
      const faceSteps = surfaceIds.filter((step) => step.startsWith('polyhedron-face-areas'));
      expect(faceSteps, `${id} surface`).toHaveLength(id === 'tetrahedron' ? 1 : 2);
    }
  });

  it('derives every printed area from an area vector, its squared length and its half', () => {
    for (const [id, params] of FIGURES) {
      const input = figureInput(id, params);
      for (const kind of MEASURES) {
        const result = solve(kind, input);
        if (!result.ok) throw new Error(result.error);
        for (const step of result.solution.steps.filter((candidate) => /^polyhedron-(face-areas|base-area)/.test(candidate.id))) {
          // The sum of cross products, the vector it equals, its squared length and the half.
          const vector = step.lines.find((line) => /^\\vec\{u(?:_\{\d+\})?\}=/.test(line));
          expect(vector, `${id}/${step.id}`).toBeDefined();
          const square = step.lines.find((line) => line.includes('^{2}&='));
          expect(square, `${id}/${step.id}`).toBeDefined();
          expect(
            step.lines.some((line) => /\\times/.test(line)),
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
    expect(result.solution.steps.filter((step) => step.id.startsWith('polyhedron-face-areas'))).toHaveLength(4);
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
      { label: 'Полная поверхность', value: '96\u00a0см²' },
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
  it('offers the geometric and the coordinate argument over a prism or a pyramid', () => {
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

  it('offers geometric arguments for both octahedron measurements', () => {
    const input = figureInput('octahedron', { a: '3' });
    for (const kind of MEASURES) {
      const options = getMethodOptions(kind, input);
      expect(options.find((option) => option.method === 'coordinate')?.available, kind).toBe(true);
      // The surface sums eight equilateral faces; the volume sums two square pyramids.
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

/* ───────────────────── the geometric argument over a polyhedron ───────────────────── */

/** Every shape a template makes, over a grid of sizes rather than one lucky one. */
const SWEEP: [string, Record<string, string>][] = [
  ...['1', '3', '7/2', '√2'].map((a): [string, Record<string, string>] => ['cube', { a }]),
  ...['1', '5'].flatMap((a) => ['2', '√3'].flatMap((b) => ['3', '1/2'].map((c): [string, Record<string, string>] => ['box', { a, b, c }]))),
  ...['1', '4', '√6'].map((a): [string, Record<string, string>] => ['tetrahedron', { a }]),
  ...SUPPORTED_NGONS.flatMap((n) =>
    ['2', '5', '√2'].flatMap((a) =>
      ['1/3', '4', '√3'].flatMap((h): [string, Record<string, string>][] => [
        ['prism', { n: String(n), a, h }],
        ['pyramid', { n: String(n), a, h }],
      ]),
    ),
  ),
];

/**
 * A regular octahedron needs decomposition into pyramids for its volume and a sum of
 * equilateral face areas for its surface.
 */
const OCTAHEDRA: [string, Record<string, string>][] = [
  ['octahedron', { a: '1' }],
  ['octahedron', { a: '5' }],
  ['octahedron', { a: '√2' }],
];

describe('the geometric argument answers exactly what the coordinate one answers', () => {
  it.each(SWEEP)('%s %o', (id, params) => {
    const input = figureInput(id, params);
    for (const kind of MEASURES) {
      const coordinate = solve(kind, input);
      const geometric = solve(kind, { ...input, method: 'synthetic' });
      expect(coordinate.ok, coordinate.ok ? '' : coordinate.error).toBe(true);
      expect(geometric.ok, geometric.ok ? '' : `${id} ${kind}: ${geometric.error}`).toBe(true);
      if (!coordinate.ok || !geometric.ok) continue;
      // The same exact number, written the same way — not the same rounded decimal.
      expect(geometric.solution.answerTex, `${id} ${kind}`).toBe(coordinate.solution.answerTex);
      expect(geometric.solution.question).toBe(coordinate.solution.question);
      expect(geometric.solution.method).toBe('synthetic');
    }
  });

  /**
   * The two arguments close their chain of equal faces on the same face — not only on
   * the same final number, which the check above already requires.
   *
   * `S_{AA₁B₁B} = … = S_{EE₁F₁F}` used to close a hexagonal prism's lateral chain on its
   * fifth side while the geometric argument closed on the sixth: a teacher switching
   * methods to compare the two explanations on one drawing would watch the chain end on a
   * different facet of the very same drawing. `lastChain` reads the last line of the
   * relevant step that names two or more faces — the lateral ring, whenever the figure
   * has one distinct from its base(s) — from the printed lines rather than from a title,
   * because a step whose formulas changed but whose title happened not to would slip past
   * a check that only compared titles.
   *
   * The cube is excluded on purpose.
   * `readSolid`'s cube branch (`src/solve/solidSchool.ts`) lists all six faces from one
   * hand-written index array that puts both bases ahead of every lateral face — not
   * derived from the figure's vertex order at all — so where every face is equal and the
   * chain therefore runs over all six, the geometric argument closes it on `AA₁D₁D` and
   * the coordinate one on `A₁B₁C₁D₁`. A box is unaffected: its three pairs group the same
   * way in both orders.
   */
  /*
   * A right prism's coordinate surface is 2·S_base + P·H and prints no chain of equal faces; the
   * pyramids and the tetrahedron still do, and are held to the geometric chain below.
   */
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

  it.each(SWEEP.filter(([id]) => id !== 'cube' && id !== 'prism' && id !== 'box'))(
    'closes the equal-face chain on the same face: %s %o',
    (id, params) => {
      const input = figureInput(id, params);
      const coordinate = solve('solid-surface-area', input);
      const geometric = solve('solid-surface-area', { ...input, method: 'synthetic' });
      expect(coordinate.ok, `${id} ${JSON.stringify(params)}`).toBe(true);
      expect(geometric.ok, `${id} ${JSON.stringify(params)}`).toBe(true);
      if (!coordinate.ok || !geometric.ok) return;
      const coordChain = lastFaceChain(
        coordinate.solution.steps.filter((step) => step.id.startsWith('polyhedron-face-areas')).flatMap((step) => step.lines),
      );
      const geometricChain = lastFaceChain(geometric.solution.steps.find((step) => step.title === 'Равные грани')?.lines ?? []);
      const label = `${id} ${JSON.stringify(params)}`;
      expect(coordChain.length, label).toBeGreaterThanOrEqual(2);
      expect(geometricChain.length, label).toBeGreaterThanOrEqual(2);
      expect(coordChain[0], label).toBe(geometricChain[0]);
      expect(coordChain[coordChain.length - 1], label).toBe(geometricChain[geometricChain.length - 1]);
    },
  );

  it.each(SWEEP.filter(([id]) => id === 'prism' || id === 'pyramid' || id === 'cube'))(
    'derives rather than lists coordinates: %s %o',
    (id, params) => {
      const input = figureInput(id, params);
      for (const kind of MEASURES) {
        const result = solve(kind, { ...input, method: 'synthetic' });
        if (!result.ok) throw new Error(result.error);
        const titles = result.solution.steps.map((step) => step.title);
        // Recognising the figure is a step of the proof, not an assumption behind it.
        expect(titles, `${id} ${kind}`).toContain(id === 'pyramid' ? 'Фигура — пирамида' : 'Фигура — призма');
        expect(titles, `${id} ${kind}`).toContain(
          kind === 'solid-volume' ? (id === 'pyramid' ? 'Объём пирамиды' : 'Объём призмы') : 'Полная поверхность',
        );
        // No coordinate listing, and no step from the coordinate solver.
        expect(result.solution.steps.some((step) => step.id === 'coords')).toBe(false);
        for (const step of result.solution.steps) {
          expect(step.lines.length, step.id).toBeGreaterThan(0);
          expect(step.cues.length, step.id).toBeGreaterThan(0);
          expect(step.note, step.id).toBeTruthy();
          // KaTeX fonts have no Cyrillic; prose belongs in the note.
          for (const line of step.lines) expect(line, step.id).not.toMatch(/[А-Яа-яЁё]/);
        }
        expect(result.solution.answerTex).not.toMatch(/[А-Яа-яЁё]/);
      }
    },
  );

  /*
   * A step a teacher reads top to bottom must earn its place.
   *
   * A regular pyramid's height is perpendicular to the base through its centre by the
   * figure's own definition, not because the lateral edges are equal — so a volume must
   * not open by deriving a lateral edge it never uses. The surface does use it, and shows
   * it where the equal lateral faces rest on it.
   */
  it.each(SWEEP.filter(([id]) => id === 'pyramid'))('says nothing a volume never uses: %s %o', (id, params) => {
    const input = figureInput(id, params);
    const volume = solve('solid-volume', { ...input, method: 'synthetic' });
    if (!volume.ok) throw new Error(volume.error);
    expect(volume.solution.steps[0].title).toBe('Фигура — пирамида');
    expect(volume.solution.steps.flatMap((step) => step.lines).join(' ')).not.toMatch(/SA=SB|AS\^2=R\^2/);

    const surface = solve('solid-surface-area', { ...input, method: 'synthetic' });
    if (!surface.ok) throw new Error(surface.error);
    const equal = surface.solution.steps.find((step) => step.title === 'Равные грани');
    expect(equal?.lines[0]).toMatch(/^SA=SB/);
  });

  /*
   * A step's own explanation is about the figure on the screen and no other. The
   * perpendicular-to-the-base step is shared between a prism and a pyramid, and in a
   * volume it is the step the whole formula rests on.
   */
  it.each(SWEEP)('explains only the figure the class is looking at: %s %o', (id, params) => {
    const input = figureInput(id, params);
    const other = id === 'pyramid' || id === 'tetrahedron' ? /призм/ : /пирамид/;
    for (const kind of MEASURES) {
      const result = solve(kind, { ...input, method: 'synthetic' });
      if (!result.ok) throw new Error(result.error);
      for (const step of result.solution.steps) expect(step.note, `${id} ${kind} ${step.title}`).not.toMatch(other);
    }
  });

  it('proves the height instead of reading the lateral edge, so a prism needs the perpendicular', () => {
    const input = figureInput('prism', { n: '6', a: '2', h: '5' });
    const result = solve('solid-volume', { ...input, method: 'synthetic' });
    if (!result.ok) throw new Error(result.error);
    const titles = result.solution.steps.map((step) => step.title);
    expect(titles).toContain('Высота к основанию');
    expect(titles).toContain('Высота призмы');
    // V = S·h, and the base area comes from the school area machinery, not from a fan of
    // mixed products: a regular hexagon is six equilateral triangles.
    expect(titles).toContain('Шесть равносторонних треугольников');
    expect(result.solution.steps.flatMap((step) => step.lines).join(' ')).not.toContain('\\overrightarrow');
  });
});

describe('the geometric method refuses rather than approximating', () => {
  it.each(OCTAHEDRA)('derives the volume of %s %o by decomposition', (id, params) => {
    const input = figureInput(id, params);
    const geometric = solve('solid-volume', { ...input, method: 'synthetic' });
    const coordinate = solve('solid-volume', input);
    expect(geometric.ok, `${id} solid-volume`).toBe(true);
    if (!geometric.ok || !coordinate.ok) return;
    expect(geometric.solution.answerTex).toBe(coordinate.solution.answerTex);
    expect(geometric.solution.steps.some((step) => step.title === 'Две квадратные пирамиды')).toBe(true);
  });

  it.each(OCTAHEDRA)('adds up the faces of %s %o for the total surface', (id, params) => {
    const input = figureInput(id, params);
    const coordinate = solve('solid-surface-area', input);
    const geometric = solve('solid-surface-area', { ...input, method: 'synthetic' });
    expect(coordinate.ok, coordinate.ok ? '' : coordinate.error).toBe(true);
    expect(geometric.ok, geometric.ok ? '' : geometric.error).toBe(true);
    if (!coordinate.ok || !geometric.ok) return;
    expect(geometric.solution.answerTex, id).toBe(coordinate.solution.answerTex);
    // And it explains the figure the class is looking at, which is neither of those two.
    for (const step of geometric.solution.steps) expect(step.note, `${id} ${step.title}`).not.toMatch(/призм|пирамид/);
  });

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
