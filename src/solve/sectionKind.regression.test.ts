import { describe, expect, it } from 'vitest';
import { classifyPolygon, polygonKindLabel } from '../geometry/polygonKind';
import { crossSection, planeFromPoints } from '../geometry/section';
import { radAdd, radMulRat } from '../math/rad';
import { rat } from '../math/rational';
import { type V3, v3, v3int, vApprox } from '../math/vec3';
import { computeFigure, toSolvePoints } from '../model/figure';
import { resolveScene } from '../model/resolveScene';
import { sceneFromTemplate } from '../model/sceneTemplate';
import { NOTE_BUDGET, answerKey, type Pt } from './types';
import { KIND_METHODS } from './methodSupport';
import { solve } from './solvers';
import { sectionKindSteps } from './sectionKind';
import { prepareSection } from './sections/prepare';
import { SECTION_KIND_PLANNERS } from './sections/registry';
import { sectionTraceCertificate } from './sections/traceCertificate';

const pt = (name: string, position: V3): Pt => ({ id: name, name, position });

function cube(edge = '4') {
  const built = sceneFromTemplate('cube', { a: edge });
  if (!built.ok) throw new Error(built.error);
  const figure = computeFigure(built.scene, resolveScene(built.scene));
  const points = toSolvePoints(figure);
  const at = (name: string): Pt => {
    const found = points.find((p) => p.name === name);
    if (!found) throw new Error(name);
    return found;
  };
  return { scene: built.scene, faces: figure.faces.map((face) => [...face.positions]), points, at };
}

describe('“Shape of the section” on a cube', () => {
  const { faces, points, at } = cube();
  const run = (plane: Pt[], method?: 'coordinate' | 'traces' | 'synthetic') =>
    solve('section-kind', { slots: { plane }, faces, allPoints: points, method });

  it('names the section and the facts that decide it', () => {
    const triangle = run([at('B'), at('D'), at('A1')]);
    expect(triangle.ok).toBe(true);
    if (!triangle.ok) return;
    expect(triangle.solution.answerText).toBe('Сечение DBA₁ — равносторонний треугольник');
    expect(triangle.solution.answerTex).toMatch(/^DB=/);
    expect(triangle.solution.steps.map((step) => step.id)).toEqual([
      'coords',
      'coords-2',
      'cutting-plane-normal',
      'cutting-plane',
      'section-signs',
      'section-on-plane',
      'section-polygon',
      'section-sides',
      'section-kind',
    ]);
    for (const step of triangle.solution.steps) expect((step.note ?? '').length).toBeLessThanOrEqual(NOTE_BUDGET);
    expect(triangle.solution.method).toBe('coordinate');

    const rectangle = run([at('A'), at('C'), at('C1')]);
    expect(rectangle.ok && rectangle.solution.answerText).toBe('Сечение CAA₁C₁ — прямоугольник');
    const hexagon = run([pt('M', v3int(2, 0, 0)), pt('N', v3int(4, 2, 0)), pt('K', v3int(4, 4, 2))]);
    expect(hexagon.ok && hexagon.solution.answerText).toMatch(/— правильный шестиугольник$/);
  });

  it('refuses a plane that only touches the figure, saying where', () => {
    const vertex = [at('A'), pt('X', v3int(1, -1, 0)), pt('Y', v3int(0, 1, -1))];
    const edge = [at('A'), at('B'), pt('X', v3int(0, -1, 1))];
    for (const method of [undefined, 'traces', 'synthetic'] as const) {
      const touch = solve('section-kind', { slots: { plane: vertex }, faces, allPoints: points, method });
      expect(touch).toEqual({
        ok: false,
        error: 'Плоскость касается многогранника в вершине A: сечения-многоугольника нет.',
        search: { status: 'not-searched', family: 'public', outcome: 'validation' },
      });
      const along = solve('section-kind', { slots: { plane: edge }, faces, allPoints: points, method });
      expect(along).toEqual({
        ok: false,
        error: expect.stringMatching(/^Плоскость касается многогранника по ребру (AB|BA): сечения-многоугольника нет\.$/),
        search: { status: 'not-searched', family: 'public', outcome: 'validation' },
      });
    }
  });

  it('classifies geometrically by a checked proof and prints the coordinate answer', () => {
    const { scene } = cube();
    const plane = [at('B'), at('D'), at('A1')];
    const outcome = solve('section-kind', { slots: { plane }, scene, faces, allPoints: points, method: 'synthetic' });
    expect(outcome.ok, outcome.ok ? '' : outcome.error).toBe(true);
    if (!outcome.ok) return;
    expect(outcome.solution.method).toBe('synthetic');
    expect(outcome.diagnostics?.kind).toBe('semantic-proof');
    const coordinate = run(plane);
    expect(coordinate.ok).toBe(true);
    if (coordinate.ok) expect(answerKey(outcome.solution)).toBe(answerKey(coordinate.solution));
    expect(KIND_METHODS['section-kind']).toEqual(['coordinate', 'synthetic', 'traces']);
  });

  it('is built by the trace method too, with the same answer', () => {
    const { scene } = cube();
    const plane = [at('B'), at('D'), at('A1')];
    const coordinate = run(plane);
    const traces = solve('section-kind', { slots: { plane }, scene, faces, allPoints: points, method: 'traces' });
    expect(coordinate.ok && traces.ok).toBe(true);
    if (!coordinate.ok || !traces.ok) return;
    expect(answerKey(traces.solution)).toBe(answerKey(coordinate.solution));
    expect(traces.diagnostics?.kind).toBe('semantic-proof');
    if (traces.diagnostics?.kind !== 'semantic-proof') throw Error('Expected the checked native classification');
    const proof = traces.diagnostics.proof;
    const root = proof.applications.find((app) => app.id === proof.root.app)!.outputs[proof.root.output];
    expect(root).toMatchObject({ kind: 'section-kind', value: 'equilateral-triangle' });
    expect(traces.diagnostics.blocks[traces.solution.steps.at(-1)!.id]).toContain(proof.root.app);
    const prepared = prepareSection(
      { slots: { plane }, scene, faces, allPoints: points, method: 'traces' },
      'section-kind',
      SECTION_KIND_PLANNERS,
    );
    if (prepared.status !== 'ready') throw Error(prepared.reason);
    expect(sectionTraceCertificate(prepared.plans[0].snapshot, prepared.plans[0].recipe, proof)).not.toBeNull();
  });
});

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

const bodies: [string, string, Record<string, string>][] = [
  ['cube a=6', 'cube', { a: '6' }],
  ['box 4x3x5', 'box', { a: '4', b: '3', c: '5' }],
  ['prism n=3', 'prism', { n: '3', a: '2', h: '5' }],
  ['prism n=6', 'prism', { n: '6', a: '2', h: '5' }],
  ['pyramid n=3', 'pyramid', { n: '3', a: '6', h: '4' }],
  ['pyramid n=4', 'pyramid', { n: '4', a: '6', h: '6' }],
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

describe('the kind of a section, over every plane of a grid', () => {
  it.each(bodies)('%s: the label of the exact classifier, or the contact refusal iff there is no polygon', (_name, template, params) => {
    const built = sceneFromTemplate(template, params);
    if (!built.ok) throw new Error(built.error);
    const figure = computeFigure(built.scene, resolveScene(built.scene));
    const faces = figure.faces.map((face) => [...face.positions]);
    const points = candidatePoints(faces);
    const named = toSolvePoints(figure);
    const triples: [V3, V3, V3][] = [];
    for (let i = 0; i < points.length; i += 1)
      for (let j = i + 1; j < points.length; j += 1)
        for (let k = j + 1; k < points.length; k += 1) triples.push([points[i], points[j], points[k]]);
    const seen = new Set<string>();
    let polygons = 0;
    let contacts = 0;
    let traced = 0;
    for (const [a, b, c] of spread(triples, 300)) {
      const plane = planeFromPoints(a, b, c);
      if (!plane) continue;
      const cut = crossSection(faces, plane);
      if (!cut.ok) continue;
      const slots = { plane: [pt('X', a), pt('Y', b), pt('Z', c)] };
      const base = { slots, faces, scene: built.scene, allPoints: [...named, ...slots.plane] };
      const outcome = solve('section-kind', base);
      if (cut.section.kind !== 'polygon') {
        contacts += 1;
        expect(outcome.ok).toBe(false);
        if (!outcome.ok) expect(outcome.error).toContain('сечения-многоугольника нет');
        continue;
      }
      polygons += 1;
      expect(outcome.ok).toBe(true);
      if (!outcome.ok) continue;
      expect(outcome.solution.answerText).toMatch(new RegExp(` — ${polygonKindLabel(classifyPolygon(cut.section.polygon))}$`));
      expect(outcome.solution.answerTex).not.toBe('');
      seen.add(classifyPolygon(cut.section.polygon).code);
      for (const step of outcome.solution.steps) {
        expect(step.lines.length).toBeGreaterThan(0);
        expect((step.note ?? '').length).toBeLessThanOrEqual(NOTE_BUDGET);
        for (const line of step.lines) expect(line).not.toMatch(/[А-Яа-яЁё]/);
      }
      expect(outcome.solution.answerTex).not.toMatch(/[А-Яа-яЁё]/);
      const byTraces = solve('section-kind', { ...base, method: 'traces' });
      if (byTraces.ok) {
        traced += 1;
        expect(answerKey(byTraces.solution)).toBe(answerKey(outcome.solution));
      }
    }
    expect(polygons).toBeGreaterThan(50);
    expect(traced).toBeGreaterThan(10);
    expect(contacts).toBeGreaterThanOrEqual(0);
    // The trace method tries every diagonal section of the figure as a route: several seconds on a hexagonal prism.
  });
});

describe('sectionKindSteps on a shape the templates never cut', () => {
  it('argues an isosceles right triangle from the equal legs and the zero product', () => {
    const polygon = [v3int(0, 0, 0), v3int(3, 0, 0), v3int(0, 3, 0)];
    const labels = ['K', 'L', 'M'].map((name) => ({ tex: name, display: name }));
    const result = sectionKindSteps(polygon, labels);
    expect(result.answerText).toBe('Сечение KLM — равнобедренный прямоугольный треугольник');
    expect(result.answerTex).toBe('MK=KL,\\ \\angle MKL=90^\\circ');
    expect(result.steps.at(-1)?.lines.join('\n')).toContain('\\overrightarrow{MK}\\cdot\\overrightarrow{KL}');
  });

  const labelsOf = (names: string): { tex: string; display: string }[] => [...names].map((name) => ({ tex: name, display: name }));

  it('shows that neither leg of a trapezoid is perpendicular to its bases', () => {
    // Bases KL and NM, legs LM and NK, none of the four angles right.
    const polygon = [v3int(0, 0, 0), v3int(6, 0, 0), v3int(4, 2, 0), v3int(1, 2, 0)];
    const lines = sectionKindSteps(polygon, labelsOf('KLMN')).steps.at(-1)!.lines.join('\n');
    expect(lines).toContain('\\overrightarrow{KL}\\cdot\\overrightarrow{LM}');
    expect(lines).toContain('\\overrightarrow{NK}\\cdot\\overrightarrow{KL}');
    expect(lines.match(/\\ne 0/g)).toHaveLength(2);
  });

  it('names the equal angles of a regular polygon beside its equal sides', () => {
    const polygon = [v3int(0, 0, 0), v3int(1, 0, 0), v3int(1, 1, 0), v3int(0, 1, 0)];
    const result = sectionKindSteps(polygon, labelsOf('ABCD'));
    expect(result.answerTex).toMatch(/\\angle/);
  });
});
