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
import { radIsZero, radSign, radToNumber } from '../math/rad';
import { type V3, v3int, vAdd, vDot, vSub } from '../math/vec3';
import { computeFigure, toSolvePoints } from '../model/figure';
import { resolvePolyhedra, withPolyhedron } from '../model/polyhedra';
import { aux, cubeWithCentres, subsetsOf, tetrahedronWithMidpoints, MID_NAMES } from '../model/polyhedra.testSupport';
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
      const classification = classifyPolyhedron(corners, indexed);
      const label = polyhedronKindLabel(classification);
      expect(kind.solution.answerText, where).toMatch(new RegExp(` — ${label}$`));
      expect(kind.solution.answerText, where).toMatch(/^Многогранник /);
      expect(kind.solution.steps.at(-1)?.id, where).toBe('kind-facts');
      expect(
        kind.solution.steps.some((step) => step.id === (classification.top.length ? 'prism-supporting-planes' : 'hull-faces')),
        where,
      ).toBe(true);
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

  it('proves the two pyramids on box face centers and compares their edges in the current scene', () => {
    const names = ['K', 'L', 'M', 'N', 'P', 'Q'];
    for (const [height, halfHeight] of [
      ['8', '4'],
      ['10', '5'],
    ]) {
      const box = templateScene('box', { a: '4', b: '6', c: height });
      const { faces } = computeFigure(box, resolveScene(box));
      const withCentres = faces.reduce(
        (scene, face, i) =>
          aux(scene, names[i], {
            kind: 'face-center',
            refs: face.ids,
            definition: 'parallelogram-diagonals',
          }),
        box,
      );
      const scene = withPolyhedron(withCentres, names);
      const ask = (candidate: Scene) => {
        const input = inputFor(candidate, 'polyhedron-kind', scene.polyhedra[0].id);
        const outcome = solve('polyhedron-kind', { ...input, method: 'coordinate' });
        if (!outcome.ok) throw new Error(outcome.error);
        return outcome.solution;
      };
      const solution = ask(scene);
      expect(solution.answerText).toBe('Многогранник KLMNPQ — октаэдр');
      expect(solution.steps.map(({ id }) => id)).toEqual(['face-centre-coordinates', 'hull-faces', 'kind-facts']);
      const [equator, hull, facts] = solution.steps;
      expect(equator.defines).toBe('O');
      expect(equator.note).toContain('ромб');
      expect(hull.lines.some((line) => line.endsWith(`=${halfHeight}`))).toBe(true);
      expect(hull.lines).toContain('4+4=8');
      expect(hull.note).toContain('две пирамиды');
      expect(hull.cues.filter(({ kind, color }) => kind === 'polygon' && color === 'result')).toHaveLength(8);
      expect(facts.lines).toHaveLength(3);
      expect(facts.cues.filter(({ kind }) => kind === 'segment')).toHaveLength(3);
      expect(facts.note).toContain('разносторонний треугольник');
      for (const step of solution.steps) {
        expect((step.note ?? '').length).toBeLessThanOrEqual(NOTE_BUDGET);
        for (const line of step.lines) expect(() => katex.renderToString(line, { throwOnError: true })).not.toThrow();
      }

      const bottomCentre = names[faces.findIndex((face) => face.positions.every(({ z }) => radIsZero(z)))];
      const replaceBottomCentre = (x: string): Scene => ({
        ...scene,
        points: scene.points.map((point) => (point.id === bottomCentre ? { ...point, def: { kind: 'coords', x, y: '3', z: '0' } } : point)),
      });
      const independent = ask(replaceBottomCentre('2'));
      expect(independent.steps.some(({ id }) => id === 'face-centre-coordinates')).toBe(false);
      expect(independent.steps.find(({ id }) => id === 'hull-faces')?.lines).toContain('\\pm\\xi\\pm\\eta\\pm\\zeta=1');
      const moved = ask(replaceBottomCentre('1'));
      expect(moved.steps.some(({ id }) => id === 'face-centre-coordinates')).toBe(false);
      const movedHull = moved.steps.find(({ id }) => id === 'hull-faces')!;
      expect(movedHull.lines[0]).toContain('\\Delta(p,q,r;x)');
      expect(movedHull.lines).toContain('F\\le 2V-4\\le 8');
      expect(movedHull.cues.filter(({ kind }) => kind === 'polygon')).toHaveLength(8);
    }
  });

  it('measures the octahedron on the edge midpoints of a regular tetrahedron', () => {
    let scene = tetrahedronWithMidpoints();
    scene = withPolyhedron(scene, MID_NAMES);
    const id = scene.polyhedra[0].id;
    const kind = solve('polyhedron-kind', inputFor(scene, 'polyhedron-kind', id));
    expect(kind.ok && kind.solution.answerText).toBe('Многогранник UVWXYZ — правильный октаэдр');
    const surface = solve('solid-surface-area', inputFor(scene, 'solid-surface-area', id));
    expect(surface.ok && surface.solution.answerTex).toMatch(/^S = 18\\sqrt\{3\}( |$)/);
    if (!kind.ok) throw new Error(kind.error);
    if (!surface.ok) throw new Error(surface.error);
    expect(surface.solution.steps.map(({ id }) => id)).toEqual(['midpoint-cuts', 'hull-faces', 'kind-facts', 'polyhedron-surface']);
    expect(surface.solution.steps.slice(0, -1)).toEqual(kind.solution.steps);
    const area = surface.solution.steps.at(-1)!;
    expect(area.lines[0]).toBe('S_{UVW}=\\dfrac{\\sqrt{3}}4\\cdot3^2=\\dfrac{9\\sqrt{3}}{4}');
    const referenceFaceLabels = area.cues.flatMap((cue) => (cue.kind === 'polygon' && cue.color === 'a' ? [cue.label] : []));
    expect(referenceFaceLabels).toEqual(['UVW']);
    for (const { lines } of surface.solution.steps) {
      for (const line of lines) expect(() => katex.renderToString(line, { throwOnError: true })).not.toThrow();
    }

    const moved: Scene = {
      ...scene,
      points: scene.points.map((point) =>
        point.id === MID_NAMES[0] && point.def.kind === 'midpoint'
          ? { ...point, def: { ...point.def, kind: 'ratio', m: '2', n: '3' } }
          : point,
      ),
    };
    const changed = solve('solid-surface-area', inputFor(moved, 'solid-surface-area', id));
    if (!changed.ok) throw new Error(changed.error);
    expect(changed.solution.steps.map(({ id }) => id)).toEqual([
      'polyhedron-tetrahedron-division-faces',
      'polyhedron-division-equal-faces',
      'polyhedron-division-face-heights',
      'polyhedron-division-face-areas',
      'polyhedron-surface',
    ]);
    const areaFaces = changed.solution.steps[0].cues.filter(({ kind }) => kind === 'polygon');
    expect(areaFaces).toHaveLength(8);
    expect(changed.solution.answerTex).toContain('\\sqrt{59}');
    expect(changed.solution.answerTex).toContain('\\sqrt{11}');
    for (const { lines } of changed.solution.steps) {
      for (const line of lines) expect(() => katex.renderToString(line, { throwOnError: true })).not.toThrow();
    }
  });

  it('measures an oblique parallelepiped through three pairs of translated faces', () => {
    const vertices = [
      ['A', '1', '-2', '1'],
      ['B', '5', '-2', '1'],
      ['C', '6', '1', '1'],
      ['D', '2', '1', '1'],
      ['A1', '3', '-1', '5'],
      ['B1', '7', '-1', '5'],
      ['C1', '8', '2', '5'],
      ['D1', '4', '2', '5'],
    ];
    const scene: Scene = {
      ...templateScene('empty', {}),
      points: vertices.map(([name, x, y, z]) => ({ id: name, name, role: 'vertex' as const, def: { kind: 'coords' as const, x, y, z } })),
    };
    const solveSurface = (subject: Scene) => {
      const result = solve('solid-surface-area', inputFor(subject, 'solid-surface-area', null));
      if (!result.ok) throw new Error(result.error);
      return result.solution;
    };
    const solution = solveSurface(scene);
    expect(solution.answerTex).toContain('24+8\\sqrt{17}+2\\sqrt{185}');
    expect(solution.steps.some(({ id }) => id === 'polyhedron-parallelepiped-edges')).toBe(true);
    const area = solution.steps.filter(({ id }) => id.startsWith('polyhedron-parallelepiped-area-'));
    expect(area).toHaveLength(3);
    for (const step of area) {
      expect(step.lines.filter((line) => line.includes('\\times'))).toHaveLength(1);
      expect(step.cues.filter(({ kind }) => kind === 'polygon')).toHaveLength(2);
      expect(step.cues.filter(({ kind }) => kind === 'vector')).toHaveLength(2);
    }
    const moved = {
      ...scene,
      points: scene.points.map((point) =>
        point.id === 'B1' ? { ...point, def: { kind: 'coords' as const, x: '8', y: '-1', z: '5' } } : point,
      ),
    };
    expect(solveSurface(moved).steps.some(({ id }) => id === 'polyhedron-parallelepiped-edges')).toBe(false);
  });

  it('justifies the midpoint hull in both languages and requires authored edge midpoints', () => {
    const scene = withPolyhedron(tetrahedronWithMidpoints(), MID_NAMES);
    const id = scene.polyhedra[0].id;
    const resolved = resolveScene(scene);
    const position = (id: string) => resolved.byId.get(id)!.position!;
    try {
      for (const locale of ['ru', 'en'] as const) {
        setAppLocale(locale);
        const kind = solve('polyhedron-kind', inputFor(scene, 'polyhedron-kind', id));
        if (!kind.ok) throw new Error(kind.error);
        const { steps } = kind.solution;
        expect(steps.map(({ id }) => id)).toEqual(['midpoint-cuts', 'hull-faces', 'kind-facts']);
        const [cuts, faces, equalEdges] = steps;
        expect(cuts.lines).toEqual(['(UVW)\\parallel (BCD)']);
        expect(cuts.note).toContain(locale === 'ru' ? 'гомотетией с центром A' : 'Dilating the opposite face BCD about A');
        expect(faces.cues.flatMap((cue) => (cue.kind === 'polygon' ? [cue.label] : []))).toEqual([
          'XYZ',
          'VWZ',
          'UWY',
          'UVX',
          'UVW',
          'UXY',
          'VXZ',
          'WYZ',
        ]);
        expect(faces.note).toContain(locale === 'ru' ? 'Плоскость (UCD) разделяет A и B' : 'Plane (UCD) separates A and B');
        expect(faces.note).toContain(locale === 'ru' ? 'в середине общего ребра' : 'at their common edge midpoint');
        const separating = faces.cues.find((cue) => cue.kind === 'plane');
        if (!separating) throw new Error('Missing the plane that separates the worked pair of corner tetrahedra');
        expect(separating.label).toBe('(UCD)');
        expect(separating.outline).toEqual(['U', 'C', 'D'].map(position));
        const side = (id: string) => radSign(vDot(separating.plane.normal, vSub(position(id), separating.plane.point)));
        expect(['U', 'C', 'D'].map(side)).toEqual([0, 0, 0]);
        const aSide = side('A');
        expect(aSide).not.toBe(0);
        expect(['V', 'W'].map(side)).toEqual([aSide, aSide]);
        expect(['B', 'X', 'Y'].map(side)).toEqual([-aSide, -aSide, -aSide]);
        expect(equalEdges.lines).toEqual(['UV\\parallel BC', 'UV=\\tfrac12 BC=\\tfrac12\\cdot 6=3']);
        expect(equalEdges.note).toContain(locale === 'ru' ? 'средняя линия треугольника ABC' : 'midline of triangle ABC');
        for (const step of steps) {
          expect((step.note ?? '').length).toBeLessThanOrEqual(NOTE_BUDGET);
          for (const line of step.lines) expect(() => katex.renderToString(line, { throwOnError: true })).not.toThrow();
        }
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
    expect(fallback.solution.steps.some(({ id }) => id === 'midpoint-cuts')).toBe(false);
  });

  it('reads the cuts in a renamed tetrahedron given by six equal edges', () => {
    const midpoints = tetrahedronWithMidpoints().points.filter(({ role }) => role === 'aux');
    const makeScene = (f: string) => {
      const scene = templateScene('general-tetrahedron', { baseMode: 'six-edges', a: '8', b: '8', c: '8', d: '8', e: '8', f });
      const points = [...scene.points, ...midpoints].map((point) => ({ ...point, name: `${point.name}2` }));
      return withPolyhedron({ ...scene, points }, MID_NAMES);
    };
    const equal = makeScene('8');
    const target = equal.polyhedra[0].id;
    const kind = solve('polyhedron-kind', inputFor(equal, 'polyhedron-kind', target));
    if (!kind.ok) throw new Error(kind.error);
    expect(kind.solution.answerText).toContain('правильный октаэдр');
    expect(kind.solution.steps[0].lines).toEqual(['(U_{2}V_{2}W_{2})\\parallel (B_{2}C_{2}D_{2})']);
    expect(kind.solution.steps[1].cues.find((cue) => cue.kind === 'plane')?.label).toBe('(U₂C₂D₂)');
    expect(kind.solution.steps[2].lines[1]).toBe('U_{2}V_{2}=\\tfrac12 B_{2}C_{2}=\\tfrac12\\cdot 8=4');

    const surface = solve('solid-surface-area', inputFor(equal, 'solid-surface-area', target));
    if (!surface.ok) throw new Error(surface.error);
    expect(surface.solution.steps.slice(0, -1)).toEqual(kind.solution.steps);
    expect(surface.solution.answerTex).toMatch(/^S = 32\\sqrt\{3\}( |$)/);

    const unequal = makeScene('6');
    const changed = solve('polyhedron-kind', inputFor(unequal, 'polyhedron-kind', unequal.polyhedra[0].id));
    if (!changed.ok) throw new Error(changed.error);
    expect(changed.solution.steps.some(({ id }) => id === 'midpoint-cuts')).toBe(false);
  });

  it('proves the square bipyramid when any tetrahedron edge midpoint moves within its edge', () => {
    const original = withPolyhedron(tetrahedronWithMidpoints(), MID_NAMES);
    const target = original.polyhedra[0].id;
    try {
      for (const locale of ['ru', 'en'] as const) {
        setAppLocale(locale);
        for (const id of MID_NAMES) {
          for (const m of ['1', '2', '3', '4']) {
            const n = String(5 - Number(m));
            const scene: Scene = {
              ...original,
              points: original.points.map((point) =>
                point.id === id && point.def.kind === 'midpoint' ? { ...point, def: { ...point.def, kind: 'ratio', m, n } } : point,
              ),
            };
            const result = solve('polyhedron-kind', { ...inputFor(scene, 'polyhedron-kind', target), method: 'coordinate' });
            if (!result.ok) throw new Error(result.error);
            const { steps, answerText } = result.solution;
            expect(answerText).toBe(locale === 'ru' ? 'Многогранник UVWXYZ — октаэдр' : 'Polyhedron UVWXYZ: octahedron');
            expect(steps.map(({ id }) => id)).toEqual([
              'tetrahedron-division-frame',
              'tetrahedron-division-coordinates',
              'hull-faces',
              'kind-facts',
            ]);
            expect(steps[1].lines.some((row) => row.startsWith(id + '=') && row.includes(`\\dfrac{${m}}{5}`))).toBe(true);
            const hull = steps[2];
            expect(hull.lines.some((line) => line.includes(String.raw`\vec e\cdot\vec f=0`))).toBe(true);
            expect(hull.lines.some((line) => line.includes(String.raw`=\dfrac{1}{2},\quad 0<r<1`))).toBe(true);
            expect(hull.lines).not.toContain(String.raw`F\le 2V-4\le 8`);
            const bases = hull.cues.filter((cue) => cue.kind === 'polygon');
            expect(bases).toHaveLength(1);
            expect(bases[0].points).toHaveLength(4);
            expect(hull.cues.filter(({ kind }) => kind === 'point')).toHaveLength(7);
            expect(hull.cues.filter(({ kind }) => kind === 'segment')).toHaveLength(1);
            expect(steps[3].note).toContain(locale === 'ru' ? 'октаэдр неправильный' : 'octahedron is nonregular');
            for (const step of steps) {
              expect(step.note?.length).toBeLessThanOrEqual(NOTE_BUDGET);
              for (const line of step.lines) expect(() => katex.renderToString(line, { throwOnError: true })).not.toThrow();
            }
          }
        }
      }
    } finally {
      setAppLocale('ru');
    }
  });

  it('measures and classifies triangular prisms on matching authored edge divisions', () => {
    const labels = ['K', 'L', 'M', 'N', 'P', 'Q'];
    const source = templateScene('prism', { n: '3', a: '6', h: '6' });
    const build = (shares: readonly (readonly [string, string])[], matched = true) => {
      let scene = source;
      for (const [index, [from, to]] of (
        [
          ['A', 'B'],
          ['B', 'C'],
          ['C', 'A'],
        ] as const
      ).entries()) {
        const [m, n] = shares[index];
        scene = aux(scene, labels[index], m === n ? { kind: 'midpoint', a: from, b: to } : { kind: 'ratio', a: from, b: to, m, n });
        const a = to + '1';
        const b = from + '1';
        scene = aux(
          scene,
          labels[index + 3],
          m === n
            ? { kind: 'midpoint', a, b }
            : { kind: 'ratio', a, b, m: !matched && index === 0 ? m : n, n: !matched && index === 0 ? n : m },
        );
      }
      return withPolyhedron(scene, labels);
    };
    for (const [shares, answer] of [
      [
        [
          ['1', '1'],
          ['1', '1'],
          ['1', '1'],
        ],
        '\\dfrac{27\\sqrt{3}}{2}',
      ],
      [
        [
          ['2', '3'],
          ['1', '1'],
          ['1', '1'],
        ],
        '\\dfrac{27\\sqrt{3}}{2}',
      ],
      [
        [
          ['1', '1'],
          ['1', '1'],
          ['1', '4'],
        ],
        '\\dfrac{27\\sqrt{3}}{2}',
      ],
      [
        [
          ['2', '3'],
          ['1', '2'],
          ['1', '3'],
        ],
        '18\\sqrt{3}',
      ],
    ] as const) {
      const scene = build(shares);
      const outcome = solve('solid-volume', inputFor(scene, 'solid-volume', scene.polyhedra[0].id));
      if (!outcome.ok) throw new Error(outcome.error);
      expect(outcome.solution.answerTex).toContain(answer);
      const midpointSides = shares.filter(([m, n]) => m === n).length >= 2;
      expect(outcome.solution.steps.map(({ id }) => id)).toEqual([
        ...(midpointSides ? [] : ['polyhedron-prism-edge-divisions']),
        'polyhedron-prism-matching-bases',
        'polyhedron-prism-division-area',
        'polyhedron-volume',
      ]);
      const areaStep = outcome.solution.steps.find(({ id }) => id === 'polyhedron-prism-division-area')!;
      if (midpointSides) {
        expect(areaStep.lines.join(' ')).not.toContain('\\det');
        expect(areaStep.lines.some((line) => line.includes('\\parallel') && line.includes('\\tfrac12'))).toBe(true);
        expect(areaStep.lines.some((line) => line.includes('\\sim\\triangle') || line.startsWith('d('))).toBe(true);
      } else expect(areaStep.lines.some((line) => line.includes('\\det'))).toBe(true);
      for (const { lines } of outcome.solution.steps) {
        for (const line of lines) expect(() => katex.renderToString(line, { throwOnError: true })).not.toThrow();
      }
    }

    const isoscelesShares = [
      ['1', '1'],
      ['1', '2'],
      ['2', '1'],
    ] as const;
    for (const shares of [
      [
        ['1', '1'],
        ['1', '1'],
        ['1', '1'],
      ],
      [
        ['2', '3'],
        ['2', '3'],
        ['2', '3'],
      ],
      [
        ['2', '3'],
        ['1', '2'],
        ['1', '3'],
      ],
      isoscelesShares,
    ] as const) {
      const scene = build(shares);
      const input = { ...inputFor(scene, 'polyhedron-kind', scene.polyhedra[0].id), method: 'coordinate' as const };
      const result = solve('polyhedron-kind', input);
      const generic = solve('polyhedron-kind', { ...input, scene: undefined });
      if (!result.ok || !generic.ok) throw new Error('No exact classification for the translated hull');
      const { steps, answerText, answerTex } = result.solution;
      const regular = shares.every(([m, n]) => m === shares[0][0] && n === shares[0][1]);
      expect(answerText).toMatch(regular ? / — правильная треугольная призма$/ : / — прямая треугольная призма$/);
      expect(answerText).toBe(generic.solution.answerText);
      expect(answerTex).toBe(generic.solution.answerTex);
      const midpoint = shares.every(([m, n]) => m === n);
      expect(steps).toHaveLength(midpoint ? 3 : 5);
      expect(steps.slice(-3).map(({ id }) => id)).toEqual(['prism-base-divisions', 'prism-vertical-translation', 'kind-facts']);
      expect(generic.solution.steps.some(({ id }) => id === 'prism-vertical-translation')).toBe(false);
      const [divisions, translation, conclusion] = steps.slice(-3);
      const height = midpoint ? '6' : 'h';
      expect(translation.lines).toContain(String.raw`(KLM):\ z=0,\quad (NPQ):\ z=${height}`);
      expect(translation.lines).toContain(String.raw`\vec d\perp(KLM)`);
      expect(translation.cues.filter((cue) => cue.kind === 'vector').map(({ label }) => label)).toEqual(['KN', 'LP', 'MQ']);
      expect(conclusion.cues.filter((cue) => cue.kind === 'polygon').map(({ label }) => label)).toEqual(['KLM', 'NPQ']);
      if (midpoint) {
        expect(divisions.lines).toContain(String.raw`K=\dfrac{A+B}{2}`);
        expect(translation.lines.some((line) => line.includes(String.raw`K+\vec d`))).toBe(true);
        expect(conclusion.lines.some((line) => line.includes(String.raw`\dfrac{(B+C)-(A+B)}{2}`))).toBe(true);
        expect(conclusion.lines).toContain(String.raw`KL=LM=MK=\dfrac{6}{2}=3`);
      }
      if (shares === isoscelesShares) {
        expect(
          conclusion.lines.map((line) =>
            line
              .split('=')
              .at(-1)
              ?.replace(String.raw`\end{aligned}`, ''),
          ),
        ).toEqual(['7', '16', '7']);
        expect(conclusion.note).toContain('У основания есть стороны разной длины');
      }
      for (const step of steps) {
        expect(step.note?.length).toBeLessThanOrEqual(NOTE_BUDGET);
        for (const line of step.lines) expect(() => katex.renderToString(line, { throwOnError: true })).not.toThrow();
      }
    }

    const unmatched = build(
      [
        ['2', '3'],
        ['1', '2'],
        ['1', '3'],
      ],
      false,
    );
    const [object] = resolvePolyhedra(unmatched, resolveScene(unmatched));
    const outcome = solve('solid-volume', inputFor(unmatched, 'solid-volume', unmatched.polyhedra[0].id));
    const exact = measuresOfPolyhedron(object.faces.map(({ positions }) => positions));
    if (!outcome.ok || !exact) throw new Error('No exact volume for the unmatched hull');
    expect(outcome.solution.answerTex.startsWith(`V = ${radToTex(exact.volume)}`)).toBe(true);
    expect(outcome.solution.steps.some(({ id }) => id === 'polyhedron-prism-matching-bases')).toBe(false);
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
        const ids = solved.steps.map((step) => step.id);
        expect(ids.at(-1), where).toBe('kind-facts');
        expect(new Set(ids).size, where).toBe(ids.length);
        if (solved.kind.top.length) {
          expect(ids, where).toContain('prism-supporting-planes');
          if (body.code === 'right-prism' && body.n === 3)
            expect(ids, where).toEqual(['prism-supporting-planes', 'kind-facts']);
          else expect(ids, where).toContain('prism-base-order-1');
        } else {
          expect(ids, where).toEqual(['hull-faces', 'kind-facts']);
        }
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

  it('classifies a right triangular prism in four steps with the translation and unequal sides shown', () => {
    const scene = withPolyhedron(templateScene('box', { a: '4', b: '3', c: '5' }), ['A', 'B', 'D', 'A1', 'B1', 'D1']);
    const input = inputFor(scene, 'polyhedron-kind', scene.polyhedra[0].id);
    try {
      for (const locale of ['ru', 'en'] as const) {
        setAppLocale(locale);
        const outcome = solve('polyhedron-kind', { ...input, method: 'coordinate' });
        if (!outcome.ok) throw Error(outcome.error);
        const { steps, answerTex, answerText } = outcome.solution;
        expect(steps).toHaveLength(4);
        const [support, classification] = steps.slice(-2);
        expect(support.lines).toContain('\\vec t=\\overrightarrow{AA_{1}}=\\left(0;\\ 0;\\ 5\\right)');
        expect(support.lines).toContain('\\overrightarrow{BB_{1}}=\\left(0;\\ 0;\\ 5\\right)');
        expect(support.lines).toContain('\\overrightarrow{DD_{1}}=\\left(0;\\ 0;\\ 5\\right)');
        expect(support.lines).toContain('L(X)=0,\\quad X\\in\\{A,B,D\\}');
        expect(support.lines).toContain('L(X+\\vec t)=L(X)+L(\\vec t)=5');
        expect(support.note!.length).toBeLessThanOrEqual(NOTE_BUDGET);
        expect(classification.lines).toEqual([
          '\\vec t\\times\\vec n=\\vec 0',
          'AB^2=4^2+0^2+0^2=16',
          'BD^2=\\left(-4\\right)^2+3^2+0^2=25',
        ]);
        expect(classification.note!.length).toBeLessThanOrEqual(NOTE_BUDGET);
        expect(answerTex).toContain('AB^2\\ne BD^2');
        expect(answerText).toContain(locale === 'ru' ? 'прямая треугольная призма' : 'right triangular prism');
      }
    } finally {
      setAppLocale('ru');
    }
  });

  it('finds an unequal side when a tilted triangular base starts with two equal sides', () => {
    const base = [v3int(1, -2, 3), v3int(1, 1, 7), v3int(6, 1, 7)];
    const points = [...base, ...base.map((point) => vAdd(point, v3int(0, 4, -3)))];
    const { faces, labels } = asPolyhedron(points);
    const solved = polyhedronKindSteps(points, faces, labels, '');
    expect(solved.kind.code).toBe('right-prism');
    expect(solved.steps).toHaveLength(2);
    expect(solved.steps[0].lines).toContain('L(X+\\vec t)=L(X)+L(\\vec t)=8');
    expect(solved.steps[1].lines).toEqual([
      '\\vec t\\times\\vec n=\\vec 0',
      'P_{1}P_{2}^2=0^2+3^2+4^2=25',
      'P_{3}P_{1}^2=\\left(-5\\right)^2+\\left(-3\\right)^2+\\left(-4\\right)^2=50',
    ]);
    expect(solved.answerTex).toContain('P_{1}P_{2}^2\\ne P_{3}P_{1}^2');
  });

  it('establishes the translated supporting bases of a tilted prism and refutes regularity with unequal sides', () => {
    const projected = [
      [2, 0],
      [7, 0],
      [10, 3],
      [10, 6],
      [8, 8],
      [1, 8],
      [0, 7],
      [0, 2],
    ];
    const base = projected.map(([x, y]) => v3int(x, y, 2 * x - y + 1));
    const points = [...base, ...base.map((point) => vAdd(point, v3int(-4, 2, 2)))];
    const { faces } = asPolyhedron(points);
    const labels = points.map((_, index) => nameLabel('ABCDEFGH'[index % 8] + (index < 8 ? '' : '1')));
    const solved = polyhedronKindSteps(points, faces, labels, '');
    expect(solved.kind.code).toBe('right-prism');
    expect(solved.answerText).toMatch(/прямая восьмиугольная призма$/);
    expect(solved.steps[0].lines).toHaveLength(8);
    expect(solved.steps[0].lines[7]).toBe('\\overrightarrow{HH_{1}}=\\left(-4;\\ 2;\\ 2\\right)');
    expect(solved.steps[1].lines).toContain('L(x,y,z)=-2x+y+z');
    expect(solved.steps[1].lines).toContain('L(X+\\vec t)=L(X)+L(\\vec t)=13');
    expect(solved.steps[2].lines).toContain('n=8');
    expect(solved.steps[2].lines.filter((line) => /^m_\{[A-H]{2}\}/.test(line))).toEqual(['m_{AB}=60>0', 'm_{BC}=54>0']);
    expect(solved.steps[3].lines).toContain('\\vec t\\times\\vec n=\\vec 0');
    expect(solved.steps.at(-1)?.lines).toEqual(['AB^2=5^2+0^2+10^2=125', 'BC^2=3^2+3^2+3^2=27']);
    expect(solved.steps.at(-1)?.note).toContain('основание и призма не являются правильными');
    expect(solved.answerTex).toContain('AB^2\\ne BC^2');
  });

  it('distinguishes an equilateral base with unequal angles from a regular base', () => {
    const base = [v3int(0, 0, 0), v3int(5, 0, 0), v3int(8, 4, 0), v3int(3, 4, 0)];
    const points = [...base, ...base.map((point) => vAdd(point, v3int(0, 0, 6)))];
    const { faces, labels } = asPolyhedron(points);
    const solved = polyhedronKindSteps(points, faces, labels, '');
    expect(solved.kind.code).toBe('right-parallelepiped');
    expect(solved.steps.at(-1)?.lines).toEqual(['P_{1}P_{3}^2=8^2+4^2+0^2=80', 'P_{2}P_{4}^2=\\left(-2\\right)^2+4^2+0^2=20']);
    expect(solved.steps.at(-1)?.note).toContain('выбранное основание не является правильным');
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
