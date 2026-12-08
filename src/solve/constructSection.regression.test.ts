import { describe, expect, it } from 'vitest';
import { polygonName } from '../geometry/polygonKind';
import { crossSection, planeFromPoints } from '../geometry/section';
import { radAdd, radIsZero, radMulRat } from '../math/rad';
import { rat } from '../math/rational';
import { type V3, v3, vApprox, vCross, vEq, vIsZero, vSub, vTriple } from '../math/vec3';
import { NOT_SKEW_PAIR } from '../model/planeRef';
import { computeFigure, toSolvePoints } from '../model/figure';
import { resolveScene } from '../model/resolveScene';
import { sceneFromTemplate } from '../model/sceneTemplate';
import type { Scene } from '../model/types';
import { NOTE_BUDGET, answerKey, type Pt } from './types';
import { KIND_METHODS } from './methodSupport';
import { sweepSize } from '../test/deep.testSupport';
import { solve } from './solvers';

const bodies: [string, string, Record<string, string>][] = [
  ['cube a=6', 'cube', { a: '6' }],
  ['pyramid n=4', 'pyramid', { n: '4', a: '6', h: '6' }],
  ['prism n=3', 'prism', { n: '3', a: '2', h: '5' }],
  ['tetrahedron', 'tetrahedron', { a: '4' }],
];

/** Vertices and edge midpoints of every face: the planes a teacher names by such points. */
function candidatePoints(faces: readonly (readonly V3[])[]): V3[] {
  const out: V3[] = [];
  const add = (p: V3): void => {
    if (!out.some((q) => vApprox(q).every((c, i) => Math.abs(c - vApprox(p)[i]) < 1e-9))) out.push(p);
  };
  for (const face of faces) for (const p of face) add(p);
  for (const face of faces) {
    face.forEach((p, i) => {
      const q = face[(i + 1) % face.length];
      add(v3(radMulRat(radAdd(p.x, q.x), rat(1, 2)), radMulRat(radAdd(p.y, q.y), rat(1, 2)), radMulRat(radAdd(p.z, q.z), rat(1, 2))));
    });
  }
  return out;
}

/** The scene with every edge midpoint of the faces added as an authored midpoint of the edge's two vertices. */
function withEdgeMidpoints(scene: Scene, vertices: readonly Pt[], faces: readonly (readonly V3[])[]): Scene {
  const next = structuredClone(scene);
  const vertexAt = (position: V3): Pt => vertices.find((point) => vEq(point.position, position))!;
  const seen = new Set<string>();
  for (const face of faces)
    face.forEach((p, i) => {
      const [a, b] = [vertexAt(p), vertexAt(face[(i + 1) % face.length])];
      const key = [a.id, b.id].sort().join('|');
      if (seen.has(key)) return;
      seen.add(key);
      const id = `E${seen.size}`;
      next.points.push({ id, name: id, role: 'aux', def: { kind: 'midpoint', a: a.id, b: b.id } });
    });
  return next;
}

const TRACE_EVERY = sweepSize(12, 1);

function spread<T>(list: readonly T[], cap: number): T[] {
  if (list.length <= cap) return [...list];
  const index = list.map((_, i) => i);
  let state = 20260930;
  const next = (): number => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
  for (let i = index.length - 1; i > 0; i -= 1) {
    const j = Math.floor(next() * (i + 1));
    [index[i], index[j]] = [index[j], index[i]];
  }
  return index
    .slice(0, cap)
    .sort((a, b) => a - b)
    .map((i) => list[i]);
}

describe('“Construct section”: the answer is the section itself', () => {
  it('offers the coordinate and the trace method and refuses the geometric one', () => {
    expect(KIND_METHODS['construct-section']).toEqual(['coordinate', 'traces']);
    const built = sceneFromTemplate('cube', { a: '4' });
    if (!built.ok) throw new Error(built.error);
    const figure = computeFigure(built.scene, resolveScene(built.scene));
    const points = toSolvePoints(figure);
    const at = (name: string): Pt => points.find((p) => p.name === name) as Pt;
    const outcome = solve('construct-section', {
      slots: { plane: [at('B'), at('D'), at('A1')] },
      faces: figure.faces.map((face) => [...face.positions]),
      allPoints: points,
      scene: built.scene,
      method: 'synthetic',
    });
    expect(outcome.ok).toBe(false);
    if (outcome.ok) return;
    expect(outcome.error).toContain('Эту задачу на построение решает метод следов: он проводит след плоскости на каждой грани по шагам.');
    expect(outcome.error).toMatch(/Выберите метод следов или координатно-векторный метод\.$/);
  });

  it.each(bodies)('%s: the polygon of crossSection, by both methods, or the refusal iff there is none', (_name, template, params) => {
    const built = sceneFromTemplate(template, params);
    if (!built.ok) throw new Error(built.error);
    const figure = computeFigure(built.scene, resolveScene(built.scene));
    const faces = figure.faces.map((face) => [...face.positions]);
    const points = candidatePoints(faces);
    // The section methods read the plane's points as scene points: a midpoint is authored as one.
    const scene = withEdgeMidpoints(built.scene, toSolvePoints(figure), faces);
    const named = toSolvePoints(computeFigure(scene, resolveScene(scene)));
    const triples: [V3, V3, V3][] = [];
    for (let i = 0; i < points.length; i += 1)
      for (let j = i + 1; j < points.length; j += 1)
        for (let k = j + 1; k < points.length; k += 1) triples.push([points[i], points[j], points[k]]);
    let polygons = 0;
    let traced = 0;
    for (const [a, b, c] of spread(triples, 250)) {
      const plane = planeFromPoints(a, b, c);
      if (!plane) continue;
      const cut = crossSection(faces, plane);
      if (!cut.ok) continue;
      const slots = { plane: [a, b, c].map((position) => named.find((point) => vEq(point.position, position))!) };
      const base = { slots, faces, scene, allPoints: named };
      const outcome = solve('construct-section', base);
      if (cut.section.kind !== 'polygon') {
        expect(outcome.ok).toBe(false);
        if (!outcome.ok) expect(outcome.error).toContain('сечения-многоугольника нет');
        continue;
      }
      polygons += 1;
      expect(outcome.ok).toBe(true);
      if (!outcome.ok) continue;
      const polygon = cut.section.polygon;
      expect(outcome.solution.answerText).toMatch(new RegExp(` — ${polygonName(polygon.length)}$`));
      expect(outcome.solution.answerTex).not.toMatch(/[А-Яа-яЁё]/);
      // The section drawn as the result is exactly the exact polygon.
      const drawn = outcome.solution.cues.find((cue) => cue.kind === 'polygon' && cue.color === 'result');
      expect(
        drawn &&
          drawn.kind === 'polygon' &&
          drawn.points.length === polygon.length &&
          polygon.every((corner) => drawn.points.some((other) => vEq(corner, other))),
      ).toBe(true);
      for (const step of outcome.solution.steps) {
        expect(step.lines.length).toBeGreaterThan(0);
        expect(step.cues.length).toBeGreaterThan(0);
        expect((step.note ?? '').length).toBeLessThanOrEqual(NOTE_BUDGET);
        for (const line of step.lines) expect(line).not.toMatch(/[А-Яа-яЁё]/);
      }
      // A trace proof is a search of its own, 0.5 to 4 s: the default tier traces every TRACE_EVERY-th polygon once enough traces
      // have been checked, the deep tier all.
      if (traced > 5 && polygons % TRACE_EVERY !== 0) continue;
      const byTraces = solve('construct-section', { ...base, method: 'traces' });
      if (byTraces.ok) {
        traced += 1;
        expect(answerKey(byTraces.solution)).toBe(answerKey(outcome.solution));
        // The constructed contour ends the argument in its last step: it carries the section drawn.
        const last = byTraces.solution.steps.at(-1)!;
        expect(last.cues.some((cue) => cue.kind === 'polygon')).toBe(true);
      }
    }
    expect(polygons).toBeGreaterThan(30);
    expect(traced).toBeGreaterThan(5);
  });
});

describe('“Construct parallel sections”: the pair through two lines', () => {
  it('transfers the trace between two triangular sections and keeps the explicit face-walk route', () => {
    const built = sceneFromTemplate('tetrahedron', { a: '9' });
    if (!built.ok) throw new Error(built.error);
    const figure = computeFigure(built.scene, resolveScene(built.scene));
    const faces = figure.faces.map(({ positions }) => [...positions]);
    const scene = withEdgeMidpoints(built.scene, toSolvePoints(figure), faces);
    const allPoints = toSolvePoints(computeFigure(scene, resolveScene(scene)));
    const at = (name: string) => allPoints.find((point) => point.name === name)!;
    const midpoint = (u: string, v: string) =>
      allPoints.find(({ id }) => {
        const def = scene.points.find((point) => point.id === id)?.def;
        return def?.kind === 'midpoint' && [def.a, def.b].includes(at(u).id) && [def.a, def.b].includes(at(v).id);
      })!;
    const slots = { l1: [midpoint('B', 'C'), at('A')], l2: [midpoint('C', 'D'), at('B')] };
    const input = { scene, faces, allPoints, slots, method: 'traces' } as const;
    const compact = solve('construct-parallel-sections', input);
    const faceWalk = solve('construct-parallel-sections', { ...input, route: { kind: 'traces', sections: [] } });
    if (!compact.ok || !faceWalk.ok) throw new Error('Expected both trace constructions');
    expect(compact.solution.steps.map(({ id }) => id)).toEqual([
      'pair-directions',
      'pair-midline-corner',
      'pair-common-face',
      'pair-close-triangles',
    ]);
    expect(compact.solution.steps[1].note).toContain('средняя линия треугольника');
    expect(compact.solution.steps.every(({ note }) => (note?.length ?? 0) <= NOTE_BUDGET)).toBe(true);
    expect(faceWalk.solution.steps.at(-1)?.id).toBe('planes-parallel');
    expect(compact.solution.cues).toEqual(faceWalk.solution.cues);
    expect(answerKey(compact.solution)).toBe(answerKey(faceWalk.solution));
  });

  it('offers the coordinate and the trace method and refuses the geometric one', () => {
    expect(KIND_METHODS['construct-parallel-sections']).toEqual(['coordinate', 'traces']);
  });

  it.each(bodies)(
    '%s: refuses iff the lines are coplanar or a plane misses or touches; both sections lie in parallel planes',
    (_name, template, params) => {
      const built = sceneFromTemplate(template, params);
      if (!built.ok) throw new Error(built.error);
      const figure = computeFigure(built.scene, resolveScene(built.scene));
      const faces = figure.faces.map((face) => [...face.positions]);
      const named = toSolvePoints(figure);
      // The vertices and the midpoints of edges: two skew edges of a tetrahedron cut it in nothing but
      // a contact, so the lines of a teacher's «через середины рёбер» are what makes the sweep cut.
      const vertices: Pt[] = candidatePoints(faces).map(
        (position, index) => named.find((point) => vEq(point.position, position)) ?? { id: `M${index}`, name: `M${index}`, position },
      );
      const extras = vertices.filter((point) => !named.includes(point));
      const lines: [Pt, Pt][] = [];
      for (let i = 0; i < vertices.length; i += 1) for (let j = i + 1; j < vertices.length; j += 1) lines.push([vertices[i], vertices[j]]);
      const pairs: [[Pt, Pt], [Pt, Pt]][] = [];
      for (let i = 0; i < lines.length; i += 1) for (let j = i + 1; j < lines.length; j += 1) pairs.push([lines[i], lines[j]]);
      let built2 = 0;
      let refusedCoplanar = 0;
      let traced = 0;
      for (const [l1, l2] of spread(pairs, 250)) {
        const outcome = solve('construct-parallel-sections', {
          slots: { l1, l2 },
          faces,
          scene: built.scene,
          allPoints: [...named, ...extras],
        });
        const skew = !radIsZero(
          vTriple(vSub(l1[1].position, l1[0].position), vSub(l2[0].position, l1[0].position), vSub(l2[1].position, l1[0].position)),
        );
        const direction = vCross(vSub(l1[1].position, l1[0].position), vSub(l2[1].position, l2[0].position));
        const cuts = [
          [l1[0], direction],
          [l2[0], direction],
        ].map(([through, normal]) => crossSection(faces, { point: (through as Pt).position, normal: normal as V3 }));
        const polygons = cuts.map((cut) => (cut.ok && cut.section.kind === 'polygon' ? cut.section.polygon : null));
        if (!skew || polygons.some((polygon) => polygon === null)) {
          expect(outcome.ok, `${l1.map((p) => p.name)} ${l2.map((p) => p.name)}`).toBe(false);
          if (!outcome.ok && !skew) {
            refusedCoplanar += 1;
            expect(outcome.error).toMatch(/Прямые не скрещиваются|Выберите две разные/);
          }
          if (!outcome.ok && skew) expect(outcome.error).toMatch(/^Сечение через \S+ ∥ \S+ не строится\. /);
          continue;
        }
        built2 += 1;
        expect(outcome.ok).toBe(true);
        if (!outcome.ok) continue;
        const drawn = outcome.solution.cues.filter((cue) => cue.kind === 'polygon');
        expect(drawn.map((cue) => cue.color)).toEqual(['a', 'b']);
        const [first, second] = drawn.map((cue) => (cue.kind === 'polygon' ? cue.points : []));
        // The drawn polygons are the exact sections, each in its plane, and the planes are parallel.
        polygons.forEach((polygon, index) => {
          const shown = index === 0 ? first : second;
          expect(shown.length).toBe(polygon?.length);
          for (const corner of polygon ?? []) expect(shown.some((other) => vEq(corner, other))).toBe(true);
        });
        const normalOf = (polygon: readonly V3[]): V3 => vCross(vSub(polygon[1], polygon[0]), vSub(polygon[2], polygon[0]));
        expect(vIsZero(vCross(normalOf(first), normalOf(second)))).toBe(true);
        expect(vIsZero(vCross(normalOf(first), direction))).toBe(true);
        const ids = outcome.solution.steps.map((step) => step.id);
        expect(new Set(ids).size).toBe(ids.length);
        expect(ids.at(-1)).toBe('planes-parallel');
        for (const step of outcome.solution.steps) {
          expect(step.cues.length).toBeGreaterThan(0);
          expect((step.note ?? '').length).toBeLessThanOrEqual(NOTE_BUDGET);
          for (const line of step.lines) expect(line).not.toMatch(/[А-Яа-яЁё]/);
        }
        expect(outcome.solution.answerText).toMatch(/^Сечения .+ и .+ лежат в параллельных плоскостях$/);
        expect(outcome.solution.answerTex).toMatch(/^\(.+\)\\parallel\(.+\)$/);
        const byTraces = solve('construct-parallel-sections', {
          slots: { l1, l2 },
          faces,
          scene: built.scene,
          allPoints: [...named, ...extras],
          method: 'traces',
        });
        if (byTraces.ok) {
          traced += 1;
          expect(answerKey(byTraces.solution)).toBe(answerKey(outcome.solution));
          // The planes are parallel by the criterion: two intersecting lines of one parallel to two of the other.
          expect(byTraces.solution.steps.some((step) => step.lines.some((line) => line.includes('\\alpha\\parallel\\beta')))).toBe(true);
          const traceIds = byTraces.solution.steps.map((step) => step.id);
          expect(new Set(traceIds).size).toBe(traceIds.length);
          for (const step of byTraces.solution.steps) {
            // The second construction speaks of β, never of the first plane.
            if (step.id.startsWith('beta-')) expect(`${step.title}${step.lines.join('')}${step.note ?? ''}`).not.toMatch(/α|\\alpha/);
            expect(step.cues.length).toBeGreaterThan(0);
            expect((step.note ?? '').length).toBeLessThanOrEqual(NOTE_BUDGET);
            for (const line of step.lines) expect(line.replaceAll(/\\text\{[^{}]*\}/g, '')).not.toMatch(/[А-Яа-яЁё]/);
          }
        }
      }
      expect(built2).toBeGreaterThan(20);
      expect(refusedCoplanar).toBeGreaterThan(5);
      expect(traced).toBeGreaterThan(3);
    },
  );

  it('refuses the geometric method and the same line twice', () => {
    const built = sceneFromTemplate('cube', { a: '6' });
    if (!built.ok) throw new Error(built.error);
    const figure = computeFigure(built.scene, resolveScene(built.scene));
    const points = toSolvePoints(figure);
    const at = (name: string): Pt => points.find((p) => p.name === name) as Pt;
    const faces = figure.faces.map((face) => [...face.positions]);
    // The scene lets the trace method answer, which is what the refusal of the geometric method points to.
    const base = { slots: { l1: [at('A'), at('C')], l2: [at('B'), at('C1')] }, faces, allPoints: points, scene: built.scene };
    const synthetic = solve('construct-parallel-sections', { ...base, method: 'synthetic' });
    expect(synthetic.ok).toBe(false);
    if (!synthetic.ok)
      expect(synthetic.error).toContain(
        'Эту задачу на построение решает метод следов: он проводит след плоскости на каждой грани по шагам.',
      );
    const same = solve('construct-parallel-sections', { ...base, slots: { l1: [at('A'), at('C')], l2: [at('C'), at('A')] } });
    expect(same).toEqual({
      ok: false,
      error: 'Выберите две разные прямые.',
      search: { status: 'not-searched', family: 'public', outcome: 'validation' },
    });
    const meeting = solve('construct-parallel-sections', { ...base, slots: { l1: [at('A'), at('B')], l2: [at('B'), at('C')] } });
    expect(meeting).toEqual({
      ok: false,
      error: NOT_SKEW_PAIR,
      search: { status: 'not-searched', family: 'public', outcome: 'validation' },
    });
  });
});
