/**
 * The questions about a polyhedron on chosen points: its kind, volume and surface.
 *
 * Swept over the subsets of points of a cube (with the centres of its faces and of the body)
 * that resolve into a polyhedron: the volume and the surface the solver prints are the exact
 * numbers of the object's own faces and equal, to 1e-9, a float volume and area worked out
 * here by another route (a fan of tetrahedra from the centroid). The kind the solution names
 * is the classifier's, decided on vertices and faces built independently in the test.
 */

import katex from 'katex';
import { describe, expect, it } from 'vitest';
import { convexHullFaces } from '../geometry/hull';
import { setAppLocale } from '../i18n/locale';
import { polyhedronKindLabel, classifyPolyhedron } from '../geometry/polyhedronKind';
import { bodies, placements, apply } from '../geometry/polyhedronKind.testSupport';
import { radToTex } from '../math/format';
import { radToNumber } from '../math/rad';
import { type V3, vAdd } from '../math/vec3';
import { computeFigure, toSolvePoints } from '../model/figure';
import { resolvePolyhedra, withPolyhedron } from '../model/polyhedra';
import { cubeWithCentres, subsetsOf, tetrahedronWithMidpoints, MID_NAMES } from '../model/polyhedra.testSupport';
import { templateScene } from '../test/scenes';
import { polyhedronSolveInputs } from '../model/polyhedronInputs';
import { measuresOfPolyhedron } from '../model/polyhedronMeasures';
import { resolveScene } from '../model/resolveScene';
import type { Scene } from '../model/types';
import { getMethodOptions } from './methods';
import { polyhedronKindSteps } from './polyhedronKind';
import { solve } from './solvers';
import { NOTE_BUDGET, answerKey, getTaskSpec, type TaskKind, type SolveInput } from './types';
import { nameLabel } from './helpers';

/** The input the workspace builds for a task about the polyhedron `id`, or about the figure when it is null. */
function inputFor(scene: Scene, kind: TaskKind, id: string | null): SolveInput {
  const resolved = resolveScene(scene);
  const geometry = computeFigure(scene, resolved);
  const slot = getTaskSpec(kind).slots.find((candidate) => candidate.target);
  return {
    slots: {},
    scene,
    faces: geometry.faces.map((face) => face.positions),
    allPoints: toSolvePoints(geometry),
    polyhedra: polyhedronSolveInputs(scene, resolvePolyhedra(scene, resolved)),
    targets: slot && id !== null ? { [kind]: id } : {},
  };
}

type Vec = [number, number, number];
const num = (v: V3): Vec => [radToNumber(v.x), radToNumber(v.y), radToNumber(v.z)];
const sub3 = (a: Vec, b: Vec): Vec => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross3 = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot3 = (a: Vec, b: Vec): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** Volume and surface by a fan of tetrahedra from the centroid of the vertices — a route the solver does not take. */
function floatMeasures(faces: readonly (readonly V3[])[]): { volume: number; surface: number } {
  const corners = faces.flat().map(num);
  const centre = corners
    .reduce<Vec>((sum, p) => [sum[0] + p[0], sum[1] + p[1], sum[2] + p[2]], [0, 0, 0])
    .map((x) => x / corners.length) as Vec;
  let volume = 0;
  let surface = 0;
  for (const face of faces) {
    const points = face.map(num);
    for (let i = 1; i + 1 < points.length; i += 1) {
      const u = sub3(points[i], points[0]);
      const v = sub3(points[i + 1], points[0]);
      surface += Math.sqrt(dot3(cross3(u, v), cross3(u, v))) / 2;
      volume += Math.abs(dot3(sub3(points[0], centre), cross3(u, v))) / 6;
    }
  }
  return { volume, surface };
}

/** Vertices and faces of an object as the classifier is fed, built from the hull directly. */
function verticesAndFaces(scene: Scene, refs: string[]): { vertices: V3[]; faces: number[][] } {
  const resolved = resolveScene(scene);
  const hull = convexHullFaces(refs.map((id) => ({ id, position: resolved.byId.get(id)!.position as V3 })));
  return {
    vertices: refs.map((id) => resolved.byId.get(id)!.position as V3),
    faces: hull.faces.map((face) => face.map((id) => refs.indexOf(id))),
  };
}

const relative = (a: number, b: number): number => Math.abs(a - b) / Math.max(1, Math.abs(b));

describe('a polyhedron on chosen points: volume, surface and kind over subsets of points', () => {
  const scene = cubeWithCentres();
  const vertices = scene.points.filter((point) => point.role === 'vertex').map((point) => point.id);
  const pool = [...vertices, 'K', 'L', 'M', 'N', 'P', 'Q', 'T'];
  const subsets = subsetsOf(pool, [4, 5, 6, 7, 8], 400, 7);

  it('measures every subset that resolves exactly as its own faces are measured, and refuses the others with their reason', () => {
    let built = 0;
    let refused = 0;
    for (const refs of subsets) {
      const withObject = withPolyhedron(scene, refs);
      const [object] = resolvePolyhedra(withObject, resolveScene(withObject));
      const id = withObject.polyhedra[0].id;
      const volume = solve('solid-volume', inputFor(withObject, 'solid-volume', id));
      const surface = solve('solid-surface-area', inputFor(withObject, 'solid-surface-area', id));
      const kind = solve('polyhedron-kind', inputFor(withObject, 'polyhedron-kind', id));
      const where = refs.join(',');
      if (object.error !== null) {
        refused += 1;
        for (const outcome of [volume, surface, kind]) {
          expect(outcome.ok, where).toBe(false);
          if (!outcome.ok) expect(outcome.error, where).toBe(object.error);
        }
        continue;
      }
      built += 1;
      const faces = object.faces.map((face) => face.positions);
      const exact = measuresOfPolyhedron(faces);
      if (!exact || !volume.ok || !surface.ok || !kind.ok) throw new Error(`${where}: unsolved`);
      const reference = floatMeasures(faces);
      expect(relative(radToNumber(exact.volume), reference.volume), where).toBeLessThan(1e-9);
      expect(relative(exact.surface.approx, reference.surface), where).toBeLessThan(1e-9);
      expect(volume.solution.answerTex.startsWith(`V = ${radToTex(exact.volume)}`), where).toBe(true);
      expect(surface.solution.answerTex, where).toContain(exact.surface.tex);
      expect(volume.solution.question, where).toContain('Объём');

      const { vertices: corners, faces: indexed } = verticesAndFaces(withObject, refs);
      const label = polyhedronKindLabel(classifyPolyhedron(corners, indexed));
      expect(kind.solution.answerText, where).toMatch(new RegExp(` — ${label}$`));
      expect(kind.solution.answerText, where).toMatch(/^Многогранник /);
      expect(kind.solution.steps.map((step) => step.id).slice(-2), where).toEqual(['hull-faces', 'kind-facts']);
      expect(kind.solution.answerTex, where).not.toMatch(/[А-Яа-яЁё]/);
    }
    // The sweep is worth something only if it met both outcomes.
    expect(built).toBeGreaterThan(50);
    expect(refused).toBeGreaterThan(50);
  });

  it('sums the same volume over a split into tetrahedra of the hull', () => {
    let checked = 0;
    for (const refs of subsets.slice(0, 120)) {
      const withObject = withPolyhedron(scene, refs);
      const [object] = resolvePolyhedra(withObject, resolveScene(withObject));
      if (object.error !== null) continue;
      const faces = object.faces.map((face) => face.positions);
      const exact = measuresOfPolyhedron(faces);
      if (!exact) throw new Error('no measures');
      // Six times the volume of the split, taken from any single vertex, is the volume the answer states.
      const pieces = exact.pyramids.flatMap((pyramid) => pyramid.tetrahedra);
      const total = pieces.reduce((sum, piece) => sum + radToNumber(piece.volume), 0);
      expect(relative(total, radToNumber(exact.volume))).toBeLessThan(1e-9);
      checked += 1;
    }
    expect(checked).toBeGreaterThan(20);
  });
});

describe('the answers the platform is asked for', () => {
  it('names the octahedron on the face centres of a cube and measures it', () => {
    const scene = withPolyhedron(cubeWithCentres(), ['K', 'L', 'M', 'N', 'P', 'Q']);
    const id = scene.polyhedra[0].id;
    const kind = solve('polyhedron-kind', inputFor(scene, 'polyhedron-kind', id));
    expect(kind.ok && kind.solution.answerText).toBe('Многогранник KLMNPQ — правильный октаэдр');
    expect(kind.ok && kind.solution.question).toBe('Вид многогранника KLMNPQ');
    const volume = solve('solid-volume', inputFor(scene, 'solid-volume', id));
    expect(volume.ok && volume.solution.answerTex).toMatch(/^V = 36( |$)/);
  });

  it('measures the octahedron on the edge midpoints of a regular tetrahedron', () => {
    let scene = tetrahedronWithMidpoints();
    scene = withPolyhedron(scene, MID_NAMES);
    const id = scene.polyhedra[0].id;
    const kind = solve('polyhedron-kind', inputFor(scene, 'polyhedron-kind', id));
    expect(kind.ok && kind.solution.answerText).toBe('Многогранник UVWXYZ — правильный октаэдр');
    const surface = solve('solid-surface-area', inputFor(scene, 'solid-surface-area', id));
    expect(surface.ok && surface.solution.answerTex).toMatch(/^S = 18\\sqrt\{3\}( |$)/);
  });

  it('justifies the midpoint hull in both languages and requires authored edge midpoints', () => {
    const scene = withPolyhedron(tetrahedronWithMidpoints(), MID_NAMES);
    const id = scene.polyhedra[0].id;
    try {
      for (const locale of ['ru', 'en'] as const) {
        setAppLocale(locale);
        const kind = solve('polyhedron-kind', inputFor(scene, 'polyhedron-kind', id));
        if (!kind.ok) throw new Error(kind.error);
        const faces = kind.solution.steps.find(({ id }) => id === 'hull-faces')!;
        expect(faces.cues.filter(({ kind }) => kind === 'polygon')).toHaveLength(8);
        expect(faces.lines[0]).toContain('A & XYZ & UVW');
        expect(() => katex.renderToString(faces.lines[0], { throwOnError: true })).not.toThrow();
        const pairs = kind.solution.steps.find(({ id }) => id === 'midpoint-opposite-pairs')!;
        expect(pairs.cues.filter(({ kind }) => kind === 'segment')).toHaveLength(3);
        expect(pairs.lines).toEqual(['\\frac{U+Z}2=\\frac{V+Y}2=\\frac{W+X}2', '\\frac{U+Z}2=\\frac{A+B+C+D}4']);
        expect(pairs.note).toContain(locale === 'ru' ? 'через UVW не содержит X' : 'through UVW leaves out X');
        expect(pairs.note).toContain(locale === 'ru' ? 'всего 2³ = 8 граней' : 'giving 2³ = 8 faces');
        const equalEdges = kind.solution.steps.find(({ id }) => id === 'kind-facts')!;
        expect(equalEdges.lines).toContain('UV=\\tfrac12\\cdot 6=3');
      }
    } finally {
      setAppLocale('ru');
    }

    const input = inputFor(scene, 'polyhedron-kind', id);
    const independent: Scene = {
      ...scene,
      points: scene.points.map((point) =>
        point.id === MID_NAMES[0] ? { ...point, def: { kind: 'coords', x: '3', y: '0', z: '0' } } : point,
      ),
    };
    const fallback = solve('polyhedron-kind', { ...input, scene: independent });
    if (!fallback.ok) throw new Error(fallback.error);
    expect(fallback.solution.answerText).toBe('Многогранник UVWXYZ — правильный октаэдр');
    expect(fallback.solution.steps.some(({ id }) => id === 'midpoint-opposite-pairs')).toBe(false);
  });

  it('asks the figure its own kind when the field holds the figure, or nothing', () => {
    const cube = templateScene('cube', { a: '4' });
    for (const target of [null, 'figure']) {
      const outcome = solve('polyhedron-kind', inputFor(cube, 'polyhedron-kind', target));
      expect(outcome.ok && outcome.solution.answerText).toBe('Многогранник ABCDA₁B₁C₁D₁ — куб');
    }
    const pyramid = templateScene('pyramid', { n: '4', a: '4', h: '3' });
    const named = solve('polyhedron-kind', inputFor(pyramid, 'polyhedron-kind', null));
    expect(named.ok && named.solution.answerText).toMatch(/ — правильная четырёхугольная пирамида$/);
  });

  it('offers checked face-centre arguments and explains unsupported methods', () => {
    const scene = withPolyhedron(cubeWithCentres(), ['K', 'L', 'M', 'N', 'P', 'Q']);
    const id = scene.polyhedra[0].id;
    const options = (kind: TaskKind) => getMethodOptions(kind, inputFor(scene, kind, id));
    expect(options('polyhedron-kind').map((option) => [option.method, option.available])).toEqual([
      ['synthetic', true],
      ['traces', false],
      ['volume', false],
      ['coordinate', true],
    ]);
    expect(options('polyhedron-kind')[0].reason).toBeUndefined();
    expect(options('polyhedron-kind')[2].reason).toBe(
      'Вид многогранника метод объёмов не определяет. Выберите геометрический или координатно-векторный метод.',
    );
    for (const kind of ['solid-volume', 'solid-surface-area'] as const) {
      // The list is honest: the coordinate argument is always offered, and the geometric one exactly when it answers.
      const input = inputFor(scene, kind, id);
      const geometric = solve(kind, { ...input, method: 'synthetic' }).ok;
      const available = options(kind)
        .filter((option) => option.available)
        .map((option) => option.method);
      expect(available, kind).toEqual(geometric ? ['synthetic', 'coordinate'] : ['coordinate']);
      expect(options(kind).find((option) => option.method === 'volume')?.reason, kind).toBe(
        `Объём и площадь поверхности многогранника на выбранных точках метод объёмов не находит. Выберите ${geometric ? 'геометрический или координатно-векторный' : 'координатно-векторный'} метод.`,
      );
    }
    // The figure keeps the ordinary list of arguments: the whole cube is answered by the geometric family as well.
    const figure = inputFor(scene, 'solid-volume', null);
    expect(
      getMethodOptions('solid-volume', figure)
        .filter((option) => option.available)
        .map((option) => option.method),
    ).toEqual(['synthetic', 'coordinate']);
    const school = solve('solid-volume', { ...figure, method: 'synthetic' });
    const exact = solve('solid-volume', { ...figure, method: 'coordinate' });
    expect(school.ok && exact.ok && answerKey(school.solution)).toBe(exact.ok && answerKey(exact.solution));
  });

  it('refuses an object that has gone, and a round body in a field of polyhedra', () => {
    const scene = cubeWithCentres();
    const gone = solve('solid-volume', inputFor(scene, 'solid-volume', 'polyhedron-K+L+M+N'));
    expect(gone.ok).toBe(false);
    const body = solve('polyhedron-kind', inputFor(scene, 'polyhedron-kind', 'body-1'));
    expect(body.ok).toBe(false);
  });
});

describe('the argument of the kind', () => {
  const asPolyhedron = (points: V3[]) => {
    const hull = convexHullFaces(points.map((position, at) => ({ id: String(at), position })));
    const faces = hull.faces.map((face) => face.map(Number));
    const labels = points.map((_, at) => nameLabel(`P${at + 1}`));
    return { faces, labels };
  };

  it('writes facts for every constructed kind, in every placement, and names it as the classifier does', () => {
    const shifts = placements().filter((_, at) => at % 9 === 0);
    for (const body of bodies) {
      for (const { name, matrix, shift } of shifts) {
        const points = body.points.map((point) => vAdd(apply(matrix, point), shift));
        const { faces, labels } = asPolyhedron(points);
        const solved = polyhedronKindSteps(points, faces, labels, '');
        const where = `${body.name} / ${name}`;
        expect(solved.kind.code, where).toBe(body.code);
        expect(solved.answerText, where).toContain(polyhedronKindLabel(solved.kind));
        expect(
          solved.steps.map((step) => step.id),
          where,
        ).toEqual(['hull-faces', 'kind-facts']);
        for (const step of solved.steps) {
          expect(step.lines.length, where).toBeGreaterThan(0);
          expect((step.note ?? '').length, where).toBeLessThanOrEqual(NOTE_BUDGET);
          for (const line of step.lines) {
            expect(line, where).not.toMatch(/[А-Яа-яЁё]/);
            // Typesets without an error: a command written without its backslash would render as letters.
            expect(() => katex.renderToString(line, { throwOnError: true }), `${where}: ${line}`).not.toThrow();
          }
        }
        expect(() => katex.renderToString(solved.answerTex, { throwOnError: true }), where).not.toThrow();
        expect(solved.answerTex, where).not.toMatch(/[А-Яа-яЁё]/);
        expect(solved.answerTex, where).not.toBe('');
      }
    }
  });

  it('gives a prism the translation of its base onto its top, and a right one the perpendicularity', () => {
    const box = bodies.find((body) => body.name === 'box 2x3x5')!;
    const { faces, labels } = asPolyhedron(box.points);
    const solved = polyhedronKindSteps(box.points, faces, labels, 'ABCDEFGH');
    expect(solved.answerTex).toContain('\\overrightarrow');
    expect(solved.answerTex).toContain('\\perp');
    const oblique = bodies.find((body) => body.name === 'oblique parallelepiped')!;
    const again = asPolyhedron(oblique.points);
    const obliqueSolved = polyhedronKindSteps(oblique.points, again.faces, again.labels, '');
    expect(obliqueSolved.answerTex).not.toContain('\\perp');
  });
});
