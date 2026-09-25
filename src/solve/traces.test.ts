/**
 * The trace method over a grid of figures and point triples, not over the examples that
 * happened to work.
 *
 * The construction is checked against the exact section (`crossSection`) as an oracle:
 * whenever the plane cuts a polygon, the method either builds exactly that polygon — the
 * same vertex set, as exact points — or refuses with one of its two documented reasons,
 * and the reason has to be the true one. A method that returned a plausible but
 * different polygon, or that refused a start it could have made, would fail here on some
 * cell of the grid rather than on the one lesson a teacher happens to open (D-069, D-091).
 */
import { describe, expect, it } from 'vitest';
import { crossSection, planeFromPoints } from '../geometry/section';
import { plainName, radToPlain } from '../math/format';
import { radFromRat, radIsZero, radSign } from '../math/rad';
import { rat } from '../math/rational';
import { type V3, vAdd, vCentroid, vCross, vDot, vEq, vIsZero, vMid, vScale, vSub } from '../math/vec3';
import { computeFigure, slotsToPoints, toSolvePoints } from '../model/figure';
import { resolveScene, sceneFromTemplate } from '../model/scene';
import type { Scene } from '../model/types';
import { LIBRARY, loadLibraryTask } from '../tasks/library';
import { getMethodOptions } from './methods';
import { solve, type SolveInput } from './solvers';
import { TRACE_NO_START, TRACE_STUCK, traceConstruction } from './traces';
import { NOTE_BUDGET, type Pt } from './types';

interface Fixture { id: string; scene: Scene; points: Pt[]; faces: V3[][]; grid: Pt[] }

const THIRD = radFromRat(rat(1n, 3n));

/** The figure, its named points and a grid of surface points: vertices, midpoints, thirds and face centres. */
function fixture(id: string, params: Record<string, string>): Fixture {
  const built = sceneFromTemplate(id, params);
  if (!built.ok) throw new Error(built.error);
  const scene = built.scene;
  const figure = computeFigure(scene, resolveScene(scene));
  const points = toSolvePoints(figure);
  const faces = figure.faces.map((face) => face.positions);
  const grid: Pt[] = [...points];
  const add = (at: V3) => {
    if (!grid.some((point) => vEq(point.position, at))) grid.push({ id: `grid-${grid.length}`, name: `G${grid.length}`, position: at });
  };
  const seen = new Set<string>();
  for (const face of faces) {
    for (let i = 0; i < face.length; i += 1) {
      const from = face[i];
      const to = face[(i + 1) % face.length];
      const key = [from, to].map((p) => [p.x, p.y, p.z].map(radToPlain).join(',')).sort().join('#');
      if (seen.has(key)) continue;
      seen.add(key);
      add(vMid(from, to));
      add(vAdd(from, vScale(vSub(to, from), THIRD)));
    }
    add(vCentroid(face));
  }
  return { id, scene, points, faces, grid };
}

const FIGURES: [string, Record<string, string>][] = [
  ['cube', { a: '4' }],
  ['box', { a: '3', b: '4', c: '6' }],
  ['prism', { n: '3', a: '6', h: '4' }],
  ['prism', { n: '6', a: '2', h: '5' }],
  ['pyramid', { n: '3', a: '6', h: '4' }],
  ['pyramid', { n: '4', a: '6', h: '4' }],
  ['tetrahedron', { a: '6' }],
  ['octahedron', { a: '4' }],
];

/** The three chosen points as the solver receives them: scene points keep their names, grid points are called M, N, K. */
function chosen(fixture: Fixture, triple: readonly Pt[]): Pt[] {
  const spare = ['M', 'N', 'K'].filter((name) => !fixture.points.some((point) => plainName(point.name) === name));
  return triple.map((point) => (fixture.points.some((p) => p.id === point.id) ? point : { ...point, name: spare.shift() ?? point.name }));
}

function input(fixture: Fixture, plane: Pt[]): SolveInput {
  return { scene: fixture.scene, allPoints: fixture.points, faces: fixture.faces, slots: { plane }, targets: {} };
}

/** An independent reading of «two of the points lie in one face plane with a school reason»: on the face or on the line of one of its edges. */
function shareFace(fixture: Fixture, p: V3, q: V3): boolean {
  return fixture.faces.some((face) => {
    const plane = planeFromPoints(face[0], face[1], face[2]);
    if (!plane) return false;
    const onFaceOrEdgeLine = (at: V3): boolean => {
      if (!radIsZero(vDot(plane.normal, vSub(at, plane.point)))) return false;
      let sign = 0;
      for (let i = 0; i < face.length; i += 1) {
        const from = face[i];
        const to = face[(i + 1) % face.length];
        if (vIsZero(vCross(vSub(at, from), vSub(to, from)))) return true;
        const s = radSign(vDot(vCross(vSub(to, from), vSub(at, from)), plane.normal));
        if (sign === 0) sign = s;
        else if (s !== sign) return false;
      }
      return true;
    };
    return onFaceOrEdgeLine(p) && onFaceOrEdgeLine(q);
  });
}

/** Every triple of the grid, thinned to a fixed budget so the sweep stays a unit test; every all-vertex triple is kept. */
function* triples(fixture: Fixture, budget: number): Generator<Pt[]> {
  const total = (fixture.grid.length * (fixture.grid.length - 1) * (fixture.grid.length - 2)) / 6;
  const stride = Math.max(1, Math.ceil(total / budget));
  let index = 0;
  for (let i = 0; i < fixture.grid.length; i += 1) for (let j = i + 1; j < fixture.grid.length; j += 1) for (let k = j + 1; k < fixture.grid.length; k += 1) {
    const triple = [fixture.grid[i], fixture.grid[j], fixture.grid[k]];
    const vertices = triple.every((point) => fixture.points.some((p) => p.id === point.id));
    if (vertices || index % stride === 0) yield triple;
    index += 1;
  }
}

describe('the trace method over a grid of figures and point triples', () => {
  const outcomes = { built: 0, noStart: 0, stuck: 0, contact: 0 };
  const perFigure = new Map<string, number>();

  it('builds exactly the section or refuses with the true reason, on every cell', () => {
    for (const [id, params] of FIGURES) {
      const fig = fixture(id, params);
      const label = `${id}(${Object.values(params).join(',')})`;
      let built = 0;
      for (const triple of triples(fig, 260)) {
        const plane = chosen(fig, triple);
        const alpha = planeFromPoints(plane[0].position, plane[1].position, plane[2].position);
        if (!alpha) continue;
        const cut = crossSection(fig.faces, alpha);
        if (!cut.ok) continue;
        const data = input(fig, plane);
        const construction = traceConstruction(data);
        const where = `${label} ${plane.map((p) => p.name).join('')}`;
        if (cut.section.kind !== 'polygon') {
          expect(construction.ok, where).toBe(false);
          if (!construction.ok) expect(construction.error, where).toContain('касается');
          outcomes.contact += 1;
          continue;
        }
        const pairShares = shareFace(fig, plane[0].position, plane[1].position)
          || shareFace(fig, plane[0].position, plane[2].position)
          || shareFace(fig, plane[1].position, plane[2].position);
        if (!construction.ok) {
          if (construction.error.startsWith(TRACE_NO_START)) {
            expect(pairShares, `${where}: refused a start it could have made`).toBe(false);
            outcomes.noStart += 1;
          } else {
            expect(construction.error.startsWith(TRACE_STUCK), `${where}: ${construction.error}`).toBe(true);
            expect(pairShares, `${where}: stuck without a start`).toBe(true);
            outcomes.stuck += 1;
          }
          const refused = solve('section', { ...data, method: 'traces' });
          expect(refused.ok, where).toBe(false);
          if (!refused.ok) expect(refused.error).toBe(construction.error);
          continue;
        }
        built += 1;
        outcomes.built += 1;
        expect(pairShares, `${where}: built without a pair in one face`).toBe(true);
        // The same polygon as the exact section: same vertex set, exact equality, any order.
        const polygon = cut.section.polygon;
        expect(construction.polygon.length, where).toBe(polygon.length);
        for (const corner of polygon) expect(construction.polygon.some((p) => vEq(p, corner)), `${where}: corner missing`).toBe(true);
        const closing = construction.steps.at(-1)!;
        const drawn = closing.cues.find((cue) => cue.kind === 'polygon');
        expect(drawn && drawn.kind === 'polygon' && drawn.points.length === polygon.length && polygon.every((corner) => drawn.points.some((p) => vEq(p, corner))), where).toBe(true);
        // Every step is a step: its own cues, its own sentence within the reading budget, a stable id and a title of its own.
        const ids = construction.steps.map((step) => step.id);
        const titles = construction.steps.map((step) => step.title);
        expect(new Set(ids).size, where).toBe(ids.length);
        expect(new Set(titles).size, where).toBe(titles.length);
        for (const step of construction.steps) {
          expect(step.cues.length, `${where}: ${step.title}`).toBeGreaterThan(0);
          expect(step.lines.length, `${where}: ${step.title}`).toBeGreaterThan(0);
          expect((step.note ?? '').trim().length, `${where}: ${step.title}`).toBeGreaterThan(0);
          expect((step.note ?? '').length, `${where}: ${step.title}`).toBeLessThanOrEqual(NOTE_BUDGET);
          for (const line of step.lines) expect(line, where).not.toMatch(/[А-Яа-яЁё]/);
        }
        // Every point the construction found lies exactly on α and on the line of the edge it was found on.
        for (const point of construction.built) {
          expect(radIsZero(vDot(alpha.normal, vSub(point.at, alpha.point))), `${where}: ${point.label.display} off the plane`).toBe(true);
          expect(vIsZero(vCross(vSub(point.at, point.edge[0]), vSub(point.edge[1], point.edge[0]))), `${where}: ${point.label.display} off its edge line`).toBe(true);
        }
        // Auxiliary letters never collide with the scene's names or the section's own letters.
        const taken = new Set([...fig.points, ...plane].map((point) => plainName(point.name)));
        for (const point of construction.built) {
          if (point.kind !== 'aux') continue;
          expect(taken.has(plainName(point.label.display)), `${where}: ${point.label.display} taken`).toBe(false);
          expect(point.label.display, where).not.toMatch(/^P[₀-₉]/);
          taken.add(plainName(point.label.display));
        }
        // Through the solver: available, and the same exact answer the coordinate argument gives.
        const traced = solve('section', { ...data, method: 'traces' });
        const coordinate = solve('section', { ...data, method: 'coordinate' });
        expect(traced.ok, `${where}: ${traced.ok ? '' : traced.error}`).toBe(true);
        expect(coordinate.ok, where).toBe(true);
        if (traced.ok && coordinate.ok) {
          expect(traced.solution.answerTex, where).toBe(coordinate.solution.answerTex);
          expect(traced.solution.method).toBe('traces');
          expect(traced.solution.steps.map((step) => step.id)).toContain('section-area');
        }
      }
      perFigure.set(label, built);
    }
    // The properties above are not vacuous: every figure has constructions, and every
    // outcome a polygon can lead to occurs. A contact cannot: three surface points of a
    // convex polyhedron in one supporting plane lie on the touched edge and are collinear,
    // so contacts are refused in the task-book test below instead.
    for (const [label, built] of perFigure) expect(built, label).toBeGreaterThan(0);
    expect(outcomes.built).toBeGreaterThan(200);
    expect(outcomes.noStart).toBeGreaterThan(20);
    expect(outcomes.stuck).toBeGreaterThan(20);
    expect(outcomes.contact).toBe(0);
  }, 240000);
});

describe('the trace method on the task book', () => {
  function taskInput(id: string): SolveInput {
    const task = LIBRARY.find((candidate) => candidate.id === id)!;
    const loaded = loadLibraryTask(task);
    if (!loaded.ok) throw new Error(loaded.error);
    const scene = loaded.loaded.scene;
    const figure = computeFigure(scene, resolveScene(scene));
    const points = toSolvePoints(figure);
    return { scene, allPoints: points, slots: slotsToPoints(loaded.loaded.slots, points).slots, faces: figure.faces.map((face) => face.positions), targets: {} };
  }

  it('walks the hexagonal section of a cube face by face, drawing each continuation', () => {
    const result = solve('section', { ...taskInput('cube-section-hexagon'), method: 'traces' });
    expect(result.ok, result.ok ? '' : result.error).toBe(true);
    if (!result.ok) return;
    const titles = result.solution.steps.map((step) => step.title);
    expect(titles[0]).toBe('След на грани ABCD');
    expect(result.solution.steps[0].lines[0]).toBe('\\alpha=(MNK)');
    expect(titles.filter((title) => title.startsWith('Продолжаем ребро'))).toHaveLength(3);
    expect(titles.filter((title) => title.startsWith('След на грани'))).toHaveLength(6);
    const continuation = result.solution.steps.find((step) => step.title.startsWith('Продолжаем ребро'))!;
    expect(continuation.cues.filter((cue) => cue.kind === 'segment' && cue.dashed).length).toBeGreaterThanOrEqual(2);
    expect(continuation.cues.some((cue) => cue.kind === 'point' && cue.label === 'X')).toBe(true);
    expect(continuation.defines).toBe('X');
    expect(continuation.lines).toContain('X\\in BB_{1}\\subset(AA_{1}B_{1}B)');
    expect(titles.slice(-3)).toEqual(['Замыкаем многоугольник сечения', 'Вершины сечения', 'Площадь сечения']);
    expect(result.solution.answerTex).toBe('S = 12\\sqrt{3} \\approx 20,7846');
    // A step that builds a point is the first step to show it.
    for (const [index, step] of result.solution.steps.entries()) {
      if (!step.defines) continue;
      const earlier = result.solution.steps.slice(0, index).some((before) => before.cues.some((cue) => cue.kind === 'point' && cue.label === step.defines));
      expect(earlier, step.defines).toBe(false);
    }
  });

  it('is offered with the same letters and the same answer as the other arguments', () => {
    for (const id of ['cube-section-triangle', 'cube-section-hexagon', 'school-box-triangular-section']) {
      const data = taskInput(id);
      const options = getMethodOptions('section', data);
      expect(options.find((option) => option.method === 'traces')?.available, id).toBe(true);
      const traced = solve('section', { ...data, method: 'traces' });
      const school = solve('section', { ...data, method: 'synthetic' });
      const coordinate = solve('section', { ...data, method: 'coordinate' });
      expect(traced.ok && school.ok && coordinate.ok, id).toBe(true);
      if (!traced.ok || !school.ok || !coordinate.ok) continue;
      expect(traced.solution.answerTex).toBe(coordinate.solution.answerTex);
      expect(traced.solution.answerTex).toBe(school.solution.answerTex);
      const labelsOf = (cues: readonly { kind: string; at?: V3; label?: string }[]) => cues.flatMap((cue) => (cue.kind === 'point' && cue.label && cue.at ? [[cue.at, cue.label] as const] : []));
      const mine = labelsOf(traced.solution.steps.flatMap((step) => step.cues));
      for (const [at, label] of labelsOf(coordinate.solution.steps.flatMap((step) => step.cues))) {
        const same = mine.find(([p]) => vEq(p, at));
        if (same) expect(same[1], `${id}: ${label}`).toBe(label);
      }
    }
  });

  it('refuses where the pure trace method cannot go, naming the face and the missing point', () => {
    const box = getMethodOptions('section', taskInput('school-box-diagonal-section')).find((option) => option.method === 'traces')!;
    expect(box.available).toBe(false);
    expect(box.reason).toContain('След на грани A₁B₁C₁D₁');
    expect(box.reason).toContain('только одна точка секущей плоскости — A₁');
    expect(box.reason).toContain('координатно-векторный');
    const pyramid = solve('section', { ...taskInput('school-pyramid4-parallel-midsection'), method: 'traces' });
    expect(pyramid.ok).toBe(false);
    if (!pyramid.ok) expect(pyramid.error.startsWith(TRACE_STUCK)).toBe(true);
  });

  it('refuses a start when no pair of the points shares a face, and refuses contacts and round bodies', () => {
    const data = taskInput('cube-section-triangle');
    const points = data.allPoints!;
    const at = (name: string) => points.find((point) => point.name === name)!;
    const mid = (a: string, b: string, name: string): Pt => ({ id: `mid-${name}`, name, position: vMid(at(a).position, at(b).position) });
    // Midpoints of three edges with no face in common: AB (bottom, front), C₁D₁ (top, back), and B₁C₁ (top, right) is out; take AA₁... pick AB, CC₁ and D₁A₁-adjacent DD₁? Bottom/front, right/back, left/back share pairs; choose AB, C₁D₁ and the centre of the right face instead.
    const noPair = solve('section', { ...data, slots: { plane: [mid('A', 'B', 'M'), mid('C1', 'D1', 'N'), { id: 'centre', name: 'K', position: vCentroid([at('B').position, at('C').position, at('C1').position, at('B1').position]) }] }, method: 'traces' });
    expect(noPair.ok).toBe(false);
    if (!noPair.ok) expect(noPair.error.startsWith(TRACE_NO_START)).toBe(true);
    // The plane y + z = 0 through A and B: the cube has y, z ≥ 0, so it touches the plane along AB only.
    const outside: Pt = { id: 'outside', name: 'M', position: vAdd(at('A1').position, vScale(vSub(at('D').position, at('A').position), radFromRat(rat(-1n)))) };
    const contact = solve('section', { ...data, slots: { plane: [at('A'), at('B'), outside] }, method: 'traces' });
    expect(contact.ok).toBe(false);
    if (!contact.ok) expect(contact.error).toContain('касается');
    const body = solve('section', { ...data, targets: { section: 'body-1' }, bodies: [{ id: 'body-1', label: 'шар', geometry: { kind: 'sphere', center: at('A').position, radiusSq: radFromRat(rat(1n)) } }], method: 'traces' });
    expect(body.ok).toBe(false);
    if (!body.ok) expect(body.error).toContain('граней нет');
    const other = solve('triangle-area', { ...data, slots: { tri: [at('A'), at('B'), at('C')] }, method: 'traces' });
    expect(other.ok).toBe(false);
  });
});
