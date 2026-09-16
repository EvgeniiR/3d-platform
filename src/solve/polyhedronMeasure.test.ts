/**
 * «Объём тела» and «Площадь полной поверхности» over a polyhedron.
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
import { resolveScene, sceneFromTemplate } from '../model/scene';
import { SUPPORTED_NGONS } from '../model/templates';
import { radToNumber } from '../math/rad';
import { radToTex } from '../math/format';
import { getMethodOptions } from './methods';
import { solve, type SolveInput } from './solvers';
import type { TaskKind } from './types';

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
      else if (line[i] === '}') { depth -= 1; if (depth === 0) break; }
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
 * one distinct from the base(s), is always the one printed last: `readSolid` (school.ts)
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
      expect(steps[0].id).toBe('coords');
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

  it('lists one line per face for the surface, and one per pyramid for the volume', () => {
    const input = figureInput('prism', { n: '6', a: '2', h: '5' });
    const measures = measuresOfPolyhedron(input.faces ?? []);
    if (!measures) throw new Error('no measures');

    const surface = solve('solid-surface-area', input);
    if (!surface.ok) throw new Error(surface.error);
    const faceStep = surface.solution.steps.find((step) => step.id === 'polyhedron-face-areas');
    // Faces of equal area are measured once and named together: this prism has eight
    // faces and two areas, and eight derivations of two numbers is a column nobody reads.
    const areas = new Set(measures.faces.map((face) => face.area.tex));
    expect(areas.size).toBe(2);
    // One cross-product sum per distinct area, and its length is written out: half of it
    // is the area, so the step carries the arithmetic and not only the answer.
    const vectors = faceStep?.lines.filter((line) => /^\\vec\{u_/.test(line)) ?? [];
    const halves = faceStep?.lines.filter((line) => line.includes('\\dfrac{1}{2}\\cdot')) ?? [];
    expect(vectors).toHaveLength(areas.size);
    expect(halves).toHaveLength(areas.size);
    expect(faceStep?.lines.some((line) => /\\left\|\\vec\{u_\{1\}\}\\right\|\^\{2\}/.test(line))).toBe(true);
    // The face is named the way the rest of the platform names it, not in hull order.
    expect(faceStep?.lines.join(' ')).toContain('S_{AA_{1}B_{1}B}');
    expect(faceStep?.lines.some((line) => line.endsWith('= 10'))).toBe(true);

    const volume = solve('solid-volume', input);
    if (!volume.ok) throw new Error(volume.error);
    const pieces = volume.solution.steps.find((step) => step.id === 'polyhedron-pyramids');
    // Equal pyramids are derived once and named together, the way equal faces above are:
    // this prism's five pyramids are three distinct volumes — two symmetric lateral pairs
    // and the base — so listing all five regardless would print two numbers twice over.
    const volumes = new Set(measures.pyramids.map((piece) => radToTex(piece.volume)));
    expect(volumes.size).toBe(3);
    expect(measures.pyramids.reduce((count, piece) => count + piece.tetrahedra.length, 0)).toBeGreaterThan(5);
    // One block per DISTINCT volume — not one per face the apex misses, and not one per
    // triangle of every fan either, which is what a listing per piece or per fan triangle
    // would have produced. The block is the face's area vector, the rule in letters, and
    // the substitution: its numerator used to be the modulus of a mixed product written
    // nowhere at all. A group of more than one piece adds one more line naming the rest
    // equal to it, rather than re-deriving each from its own (different) vector.
    expect(pieces?.lines.filter((line) => /^\\vec\{u_\{\d+\}\} = /.test(line))).toHaveLength(volumes.size);
    expect(pieces?.lines.filter((line) => /\\dfrac\{1\}\{6\}\\left\|\\vec\{u_/.test(line))).toHaveLength(volumes.size);
    for (const line of pieces?.lines ?? []) expect(line).toMatch(/^(V_\{A[A-Z0-9_{}\\ldots]+\}|\\vec\{u_\{\d+\}\}) = /);
    expect(pieces?.lines.some((line) => line.endsWith('= 0'))).toBe(false);
    // Every distinct value the step divides by six is one the core actually computed for
    // some piece, so the printed argument cannot drift from the volume the answer sums.
    for (const value of volumes) expect(pieces?.lines.join(' ')).toContain(`= ${value}`);
    // The two lateral pyramids a reflection of this hexagon through A and D exchanges are
    // named equal to each other, not each re-derived from its own vector for one number.
    expect(pieces?.lines).toContain('V_{ABB_{1}C_{1}C} = V_{AEE_{1}F_{1}F} = \\dfrac{10\\sqrt{3}}{3}');
    // Exactly one naming line per group of more than one piece — never per piece, and
    // never omitted where two pieces really do share a volume.
    const counts = new Map<string, number>();
    for (const piece of measures.pyramids) counts.set(radToTex(piece.volume), (counts.get(radToTex(piece.volume)) ?? 0) + 1);
    const chainedGroups = [...counts.values()].filter((count) => count > 1).length;
    expect(pieces?.lines).toHaveLength(volumes.size * 3 + chainedGroups);
    // Equal pieces are collected into a multiple rather than listed one by one.
    const total = volume.solution.steps.find((step) => step.id === 'polyhedron-volume');
    expect(total?.lines.join(' ')).toContain('2\\cdot');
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
    expect(Number(panel[0].value.replace(',', '.').split(' ≈ ')[1] ?? panel[0].value))
      .toBeCloseTo(radToNumber(measures.volume), 4);
    expect(Number(panel[1].value.replace(',', '.').split(' ≈ ')[1] ?? panel[1].value))
      .toBeCloseTo(measures.surface.approx, 4);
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
      bodies: [{ id: built.scene.bodies[0].id, label: 'шар', geometry: { kind: 'sphere', center: { x: { terms: [] }, y: { terms: [] }, z: { terms: [] } }, radiusSq: { terms: [{ c: { n: 9n, d: 1n }, r: 1n }] } } }],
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

  it('greys the geometric method out over an octahedron only where the volume is asked for', () => {
    const input = figureInput('octahedron', { a: '3' });
    for (const kind of MEASURES) {
      const options = getMethodOptions(kind, input);
      expect(options.find((option) => option.method === 'coordinate')?.available, kind).toBe(true);
      const synthetic = options.find((option) => option.method === 'synthetic');
      // Eight equal equilateral faces are the figure's own definition; summing them needs
      // neither two parallel bases nor a vertex off a plane.
      if (kind === 'solid-surface-area') { expect(synthetic?.available, kind).toBe(true); continue; }
      expect(synthetic?.available, kind).toBe(false);
      expect(synthetic?.reason, kind).toContain('не призма и не пирамида');
      expect(synthetic?.reason, kind).toContain('координатно-векторный');
      // The reason a teacher reads names the volume, and promises nothing about the surface.
      expect(synthetic?.reason, kind).toContain('Объём');
      expect(synthetic?.reason, kind).not.toMatch(/поверхност/i);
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
      bodies: [{ id: body.id, label: 'конус', geometry: { kind: 'cone', base: geometry.points.find((p) => p.name === 'O')!.position, apex: geometry.points.find((p) => p.name === 'S')!.position, radiusSq: { terms: [{ c: { n: 9n, d: 1n }, r: 1n }] } } }],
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
  ...['1', '5'].flatMap((a) => ['2', '√3'].flatMap((b) => ['3', '1/2']
    .map((c): [string, Record<string, string>] => ['box', { a, b, c }]))),
  ...['1', '4', '√6'].map((a): [string, Record<string, string>] => ['tetrahedron', { a }]),
  ...SUPPORTED_NGONS.flatMap((n) => ['2', '5', '√2'].flatMap((a) => ['1/3', '4', '√3']
    .flatMap((h): [string, Record<string, string>][] => [
      ['prism', { n: String(n), a, h }],
      ['pyramid', { n: String(n), a, h }],
    ]))),
];

/**
 * The templates no reading as a prism or as a pyramid fits.
 *
 * That reading is what the volume formulas need, and only they: a total surface is a sum
 * of face areas, so the same figures answer it. Refusing both measurements in the words
 * of the volume named a limit the surface does not have.
 */
const NO_PRISM_OR_PYRAMID: [string, Record<string, string>][] = [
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
   * The cube is excluded on purpose, and `docs/architecture.md` records the exception.
   * `readSolid`'s cube branch (`src/solve/school.ts`) lists all six faces from one
   * hand-written index array that puts both bases ahead of every lateral face — not
   * derived from the figure's vertex order at all — so where every face is equal and the
   * chain therefore runs over all six, the geometric argument closes it on `AA₁D₁D` and
   * the coordinate one on `A₁B₁C₁D₁`. A box is unaffected: its three pairs group the same
   * way in both orders.
   */
  it.each(SWEEP.filter(([id]) => id !== 'cube'))('closes the equal-face chain on the same face: %s %o', (id, params) => {
    const input = figureInput(id, params);
    const coordinate = solve('solid-surface-area', input);
    const geometric = solve('solid-surface-area', { ...input, method: 'synthetic' });
    expect(coordinate.ok, `${id} ${JSON.stringify(params)}`).toBe(true);
    expect(geometric.ok, `${id} ${JSON.stringify(params)}`).toBe(true);
    if (!coordinate.ok || !geometric.ok) return;
    const coordChain = lastFaceChain(coordinate.solution.steps.find((step) => step.id === 'polyhedron-face-areas')?.lines ?? []);
    const geometricChain = lastFaceChain(geometric.solution.steps.find((step) => step.title === 'Равные грани')?.lines ?? []);
    const label = `${id} ${JSON.stringify(params)}`;
    expect(coordChain.length, label).toBeGreaterThanOrEqual(2);
    expect(geometricChain.length, label).toBeGreaterThanOrEqual(2);
    expect(coordChain[0], label).toBe(geometricChain[0]);
    expect(coordChain[coordChain.length - 1], label).toBe(geometricChain[geometricChain.length - 1]);
  });

  it.each(SWEEP.filter(([id]) => id === 'prism' || id === 'pyramid' || id === 'cube'))(
    'derives rather than lists coordinates: %s %o', (id, params) => {
      const input = figureInput(id, params);
      for (const kind of MEASURES) {
        const result = solve(kind, { ...input, method: 'synthetic' });
        if (!result.ok) throw new Error(result.error);
        const titles = result.solution.steps.map((step) => step.title);
        // Recognising the figure is a step of the proof, not an assumption behind it.
        expect(titles, `${id} ${kind}`).toContain(id === 'pyramid' ? 'Фигура — пирамида' : 'Фигура — призма');
        expect(titles, `${id} ${kind}`).toContain(kind === 'solid-volume'
          ? (id === 'pyramid' ? 'Объём пирамиды' : 'Объём призмы')
          : 'Полная поверхность');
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
    });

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
  it.each(NO_PRISM_OR_PYRAMID)('refuses the volume of %s %o in words about the volume', (id, params) => {
    const input = figureInput(id, params);
    const geometric = solve('solid-volume', { ...input, method: 'synthetic' });
    expect(geometric.ok, `${id} solid-volume`).toBe(false);
    if (geometric.ok) return;
    expect(geometric.error, id).toMatch(/не призма и не пирамида/);
    // The refusal names the way out, and the way out actually works.
    expect(geometric.error).toContain('координатно-векторный');
    expect(solve('solid-volume', input).ok).toBe(true);
    // The surface is available by the same method, so the refusal may not speak for it.
    expect(geometric.error, id).not.toMatch(/поверхност/i);
  });

  it.each(NO_PRISM_OR_PYRAMID)('still adds up the faces of %s %o for the total surface', (id, params) => {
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
      points: built.scene.points.map((point) => (point.def.kind === 'coords' && point.def.z === '3'
        ? { ...point, def: { ...point.def, x: `${Number(point.def.x) + 4}` } } : point)),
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

  it('keeps «Метод объёмов» out of a measurement task', () => {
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
    if (!refused.ok) expect(refused.error).toContain('формула объёма');
  });
});
