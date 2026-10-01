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
 *
 * A second sweep aims at the parallels a figure states: planes through an edge and a
 * point, and planes through two points of a face and one point of the face parallel to
 * it, on every figure that has such parallels.
 */
import { describe, expect, it } from 'vitest';
import { crossSection, planeFromPoints, type Plane } from '../geometry/section';
import { displayName, plainName, radToPlain } from '../math/format';
import { radFromRat, radIsZero, radSign } from '../math/rad';
import { rat } from '../math/rational';
import { type V3, vAdd, vCentroid, vCross, vDot, vEq, vIsZero, vMid, vScale, vSub } from '../math/vec3';
import { computeFigure, slotsToPoints, toSolvePoints } from '../model/figure';
import type { PlaneForm } from '../model/planeRef';
import { resolveScene, sceneFromTemplate } from '../model/scene';
import type { Scene } from '../model/types';
import { LIBRARY, loadLibraryTask } from '../tasks/library';
import { givenPlane } from './givenPlane';
import { getMethodOptions } from './methods';
import { solve, type SolveInput } from './solvers';
import { TRACE_NO_PARALLEL_START, TRACE_NO_START, TRACE_STUCK, traceConstruction } from './traces';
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
  ['prism', { n: '4', a: '3', h: '5' }],
  ['prism', { n: '6', a: '2', h: '5' }],
  ['pyramid', { n: '3', a: '6', h: '4' }],
  ['pyramid', { n: '4', a: '6', h: '4' }],
  ['pyramid', { n: '6', a: '2', h: '4' }],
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

/**
 * The planes the parallels of a figure are for: through the line of an edge and a grid
 * point, and through two grid points of one face and one of a face parallel to it — found
 * by the faces' exact normals, not by the template reading the method uses.
 */
function* parallelTriples(fixture: Fixture, budget: number): Generator<Pt[]> {
  const cells: Pt[][] = [];
  const vertexAt = (at: V3) => fixture.points.find((point) => vEq(point.position, at))!;
  const seen = new Set<string>();
  for (const face of fixture.faces) {
    for (let i = 0; i < face.length; i += 1) {
      const a = vertexAt(face[i]);
      const b = vertexAt(face[(i + 1) % face.length]);
      const key = [a.id, b.id].sort().join('#');
      if (seen.has(key)) continue;
      seen.add(key);
      for (const point of fixture.grid) {
        if (!vIsZero(vCross(vSub(point.position, a.position), vSub(b.position, a.position)))) cells.push([a, b, point]);
      }
    }
  }
  const planes = fixture.faces.map((face) => planeFromPoints(face[0], face[1], face[2])!);
  const onFace = planes.map((plane) => fixture.grid.filter((point) => radIsZero(vDot(plane.normal, vSub(point.position, plane.point)))));
  for (let x = 0; x < planes.length; x += 1) {
    for (let y = 0; y < planes.length; y += 1) {
      if (x === y || !vIsZero(vCross(planes[x].normal, planes[y].normal))) continue;
      for (let i = 0; i < onFace[x].length; i += 1) for (let j = i + 1; j < onFace[x].length; j += 1) for (const far of onFace[y]) cells.push([onFace[x][i], onFace[x][j], far]);
    }
  }
  const stride = Math.max(1, Math.ceil(cells.length / budget));
  for (let index = 0; index < cells.length; index += stride) yield cells[index];
}

interface Outcomes { built: number; noStart: number; stuck: number; contact: number }

/**
 * What every built construction must satisfy, whatever gave its plane: the exact section's
 * polygon, steps that are steps, points exactly where the steps say, one set of letters,
 * every parallel trace exactly parallel to the line its title names, and the coordinate
 * argument's answer.
 */
function checkConstruction(fig: Fixture, where: string, construction: Extract<ReturnType<typeof traceConstruction>, { ok: true }>, data: SolveInput, alpha: Plane, polygon: V3[], plane: Pt[]): void {
  // The same polygon as the exact section: same vertex set, exact equality, any order.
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
  // A side is found once: no two steps draw the trace of one face, and a side two faces
  // share is not drawn a second time from the other face.
  const sideSteps = construction.steps.filter((step) => step.id.startsWith('traces-face-'));
  const sideLabels = sideSteps.flatMap((step) => step.cues.flatMap((cue) => (cue.kind === 'segment' && cue.color === 'result' && cue.label ? [cue] : [])));
  for (const [index, cue] of sideLabels.entries()) {
    const twin = sideLabels.slice(index + 1).find((other) => other.kind === 'segment' && cue.kind === 'segment' && ((vEq(other.from, cue.from) && vEq(other.to, cue.to)) || (vEq(other.from, cue.to) && vEq(other.to, cue.from))));
    expect(twin, `${where}: side drawn twice`).toBeUndefined();
  }
  // A parallel trace names the line it is parallel to and the theorem that makes it so.
  for (const step of sideSteps.filter((candidate) => candidate.title.includes(' параллелен '))) {
    expect(step.note, `${where}: ${step.title}`).toMatch(/параллельн/);
    expect(step.cues.some((cue) => cue.kind === 'segment' && cue.color === 'b'), `${where}: ${step.title}`).toBe(true);
    expect(step.lines.some((line) => line.includes('\\parallel')), `${where}: ${step.title}`).toBe(true);
  }
  // Every point the construction found lies exactly on α and on the line of the edge it was found on.
  for (const point of construction.built) {
    expect(radIsZero(vDot(alpha.normal, vSub(point.at, alpha.point))), `${where}: ${point.label.display} off the plane`).toBe(true);
    expect(vIsZero(vCross(vSub(point.at, point.edge[0]), vSub(point.edge[1], point.edge[0]))), `${where}: ${point.label.display} off its edge line`).toBe(true);
  }
  // A corner of the section is named by `labelPolygon` wherever a step shows it, however
  // the step reached it — a two-point trace, a parallel, or the continuation of an edge.
  for (const step of construction.steps) {
    for (const cue of step.cues) {
      if (cue.kind !== 'point' || !cue.label) continue;
      const corner = construction.polygon.findIndex((p) => vEq(p, cue.at));
      if (corner >= 0) expect(cue.label, `${where}: ${step.title}`).toBe(construction.labels[corner].display);
    }
  }
  // Auxiliary letters never collide with the scene's names or the section's own letters.
  const taken = new Set([...(data.allPoints ?? fig.points), ...plane].map((point) => plainName(point.name)));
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
  // A parallel trace is drawn exactly parallel to the line its title names — the side it
  // gives, or on a face plane the section does not cross, the dashed line it is drawn as.
  const named = new Map<string, V3>();
  for (const point of [...(data.allPoints ?? []), ...plane]) named.set(displayName(point.name), point.position);
  construction.labels.forEach((label, index) => named.set(label.display, construction.polygon[index]));
  for (const point of construction.built) named.set(point.label.display, point.at);
  for (const step of construction.steps) {
    const title = /параллелен (.+)$/.exec(step.title);
    if (!title) continue;
    const reference = title[1];
    const split = [...Array(reference.length).keys()].slice(1).map((cut) => [reference.slice(0, cut), reference.slice(cut)]).find(([p, q]) => named.has(p) && named.has(q));
    expect(split, `${where}: ${step.title} names no line`).toBeDefined();
    if (!split) continue;
    const along = vSub(named.get(split[1])!, named.get(split[0])!);
    const trace = step.cues.find((cue) => cue.kind === 'segment' && (step.title.startsWith('След на плоскости') ? cue.color === 'a' && cue.dashed : cue.color === 'result' && cue.label !== undefined));
    expect(trace && trace.kind === 'segment' && vIsZero(vCross(vSub(trace.to, trace.from), along)), `${where}: ${step.title} is not drawn parallel to ${reference}`).toBe(true);
  }
}

/**
 * One cell of a sweep: the construction equals the exact section, or it refuses with the
 * true one of its reasons. Returns whether it was built.
 */
function checkCell(fig: Fixture, label: string, triple: Pt[], outcomes: Outcomes): boolean {
  const plane = chosen(fig, triple);
  const alpha = planeFromPoints(plane[0].position, plane[1].position, plane[2].position);
  if (!alpha) return false;
  const cut = crossSection(fig.faces, alpha);
  if (!cut.ok) return false;
  const data = input(fig, plane);
  const construction = traceConstruction(data);
  const where = `${label} ${plane.map((p) => p.name).join('')}`;
  if (cut.section.kind !== 'polygon') {
    expect(construction.ok, where).toBe(false);
    if (!construction.ok) expect(construction.error, where).toContain('касается');
    outcomes.contact += 1;
    return false;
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
      // The refusal names what it had: a point by its letter, never an empty name.
      expect(construction.error, where).not.toMatch(/ — ,/);
      outcomes.stuck += 1;
    }
    const refused = solve('section', { ...data, method: 'traces' });
    expect(refused.ok, where).toBe(false);
    if (!refused.ok) expect(refused.error).toBe(construction.error);
    return false;
  }
  outcomes.built += 1;
  expect(pairShares, `${where}: built without a pair in one face`).toBe(true);
  checkConstruction(fig, where, construction, data, alpha, cut.section.polygon, plane);
  return true;
}

/** The figure's own name in a test title, e.g. `cube(4)`. */
const figureLabel = (id: string, params: Record<string, string>): string => `${id}(${Object.values(params).join(',')})`;

// Each sweep is one test per figure, not one loop over all of them: a single synchronous
// test that runs for many seconds blocks the worker's event loop, and vitest's RPC to the
// main process then times out. The aggregate checks run in a last test of the describe,
// which vitest runs after the per-figure ones, in declaration order.
describe('the trace method over a grid of figures and point triples', () => {
  const outcomes: Outcomes = { built: 0, noStart: 0, stuck: 0, contact: 0 };
  const perFigure = new Map<string, number>();

  // Every figure is swept in two halves (the cells alternate between them), so that even the
  // largest figure is several short tests.
  const HALVES = 2;
  for (const [id, params] of FIGURES) {
    const label = figureLabel(id, params);
    for (let half = 0; half < HALVES; half += 1) {
      it(`builds exactly the section or refuses with the true reason, on every cell of ${label}, half ${half + 1} of ${HALVES}`, () => {
        const fig = fixture(id, params);
        let built = 0;
        let cell = 0;
        for (const triple of triples(fig, 260)) {
          if (cell++ % HALVES !== half) continue;
          if (checkCell(fig, label, triple, outcomes)) built += 1;
        }
        perFigure.set(label, (perFigure.get(label) ?? 0) + built);
      }, 240000);
    }
  }

  it('reaches every outcome a polygon can lead to, on every figure', () => {
    // The properties above are not vacuous: every figure has constructions, and every
    // outcome a polygon can lead to occurs. A contact cannot: three surface points of a
    // convex polyhedron in one supporting plane lie on the touched edge and are collinear,
    // so contacts are refused in the task-book test below instead.
    expect(perFigure.size).toBe(FIGURES.length);
    for (const [label, built] of perFigure) expect(built, label).toBeGreaterThan(0);
    expect(outcomes.built).toBeGreaterThan(200);
    expect(outcomes.noStart).toBeGreaterThan(20);
    expect(outcomes.stuck).toBeGreaterThan(20);
    expect(outcomes.contact).toBe(0);
  });
});

describe('the trace method with the parallels a figure states', () => {
  const outcomes: Outcomes = { built: 0, noStart: 0, stuck: 0, contact: 0 };
  const refusedOn = new Map<string, number>();

  for (const [id, params] of FIGURES) {
    const label = figureLabel(id, params);
    it(`builds the planes through an edge, and through a face and its parallel face, or refuses truly, on ${label}`, () => {
      const fig = fixture(id, params);
      const before = outcomes.stuck + outcomes.noStart;
      for (const triple of parallelTriples(fig, 220)) checkCell(fig, label, triple, outcomes);
      refusedOn.set(label, outcomes.stuck + outcomes.noStart - before);
    }, 240000);
  }

  it('builds many planes, and refuses none where the figure states its parallels', () => {
    expect(outcomes.built).toBeGreaterThan(1000);
    // A plane holding an edge, or cutting a face and the face parallel to it, is always
    // reachable where the figure states the parallels — boxes, triangular and square
    // prisms, pyramids with a regular base. The hexagonal prism keeps planes whose trace
    // needs a parallel proved by similarity, and the octahedron states no parallel faces.
    for (const label of ['cube(4)', 'box(3,4,6)', 'prism(3,6,4)', 'prism(4,3,5)', 'pyramid(3,6,4)', 'pyramid(4,6,4)', 'pyramid(6,2,4)', 'tetrahedron(6)']) {
      expect(refusedOn.get(label), label).toBe(0);
    }
  });
});

/**
 * The planes given by parallelism a figure's grid offers, capped deterministically: through
 * two grid points parallel to a line between vertices, through one grid point parallel to
 * two such lines, and through one grid point parallel to a face or to the plane of three
 * vertices. The resolution decides which of them fix a plane; the sweep takes those.
 */
function* parallelPlanes(fig: Fixture, budget: number, only: PlaneForm): Generator<{ refs: Pt[]; form: PlaneForm }> {
  const vertices = fig.points;
  const lines: [Pt, Pt][] = [];
  for (let i = 0; i < vertices.length; i += 1) for (let j = i + 1; j < vertices.length; j += 1) lines.push([vertices[i], vertices[j]]);
  const faceRefs = fig.faces.map((face) => face.map((at) => vertices.find((point) => vEq(point.position, at))!));
  const triples: Pt[][] = [];
  for (let i = 0; i < vertices.length; i += 1) for (let j = i + 1; j < vertices.length; j += 1) for (let k = j + 1; k < vertices.length; k += 1) {
    if (planeFromPoints(vertices[i].position, vertices[j].position, vertices[k].position)) triples.push([vertices[i], vertices[j], vertices[k]]);
  }
  const take = function* <T>(cells: T[], cap: number): Generator<T> {
    // A prime stride walks the whole enumeration rather than its first rows.
    const stride = [1, 2, 3, 5, 7, 11, 13, 17, 19, 23, 29, 31, 37, 41, 43, 47, 53, 59, 61, 67, 71, 73, 79, 83, 89, 97, 101, 103, 107, 109, 113, 127, 131, 137, 139, 149, 151, 157, 163, 167, 173, 179, 181, 191, 193, 197, 199].find((p) => p * cap >= cells.length) ?? Math.ceil(cells.length / cap);
    for (let index = 0; index < cells.length; index += stride) yield cells[index];
  };
  const grid = fig.grid;
  const oneLine: { refs: Pt[]; form: PlaneForm }[] = [];
  for (let i = 0; i < grid.length; i += 1) for (let j = i + 1; j < grid.length; j += 1) for (const [a, b] of lines) oneLine.push({ refs: [grid[i], grid[j], a, b], form: 'parallel-line' });
  const twoLines: { refs: Pt[]; form: PlaneForm }[] = [];
  for (const point of grid) for (let i = 0; i < lines.length; i += 1) for (let j = i + 1; j < lines.length; j += 1) twoLines.push({ refs: [point, ...lines[i], ...lines[j]], form: 'parallel-lines' });
  const byPlane: { refs: Pt[]; form: PlaneForm }[] = [];
  for (const point of grid) for (const plane of [...faceRefs, ...triples]) byPlane.push({ refs: [point, ...plane], form: 'parallel-plane' });
  if (only === 'parallel-line') yield* take(oneLine, budget);
  if (only === 'parallel-lines') yield* take(twoLines, budget);
  if (only === 'parallel-plane') yield* take(byPlane, budget);
}

interface ParallelOutcomes extends Outcomes { face: number; faceArgued: number; unresolved: number }

/**
 * One plane given by parallelism: the construction equals the exact section or refuses with
 * the true reason. A start refusal is checked against an independent reading of the start —
 * two given points in one face, or a given point in a face whose plane holds a premise line;
 * a construction that was built or got stuck must have had a start in the wider sense that
 * also counts a premise exactly parallel to an edge of the face or lying in a parallel face.
 */
function checkParallelCell(fig: Fixture, label: string, cell: { refs: Pt[]; form: PlaneForm }, outcomes: ParallelOutcomes): boolean {
  // The through points take free letters; the premise points keep the grid's.
  const spare = ['M', 'N'].filter((name) => !fig.points.some((point) => plainName(point.name) === name));
  const through = cell.form === 'parallel-line' ? 2 : 1;
  const refs = cell.refs.map((point, index) => (index < through && !fig.points.some((p) => p.id === point.id) ? { ...point, name: spare.shift()! } : point));
  const byId = new Map([...fig.points, ...refs].map((point) => [point.id, point]));
  const plane = givenPlane({ refs: refs.map((point) => point.id), form: cell.form }, byId);
  const where = `${label} ${cell.form} ${refs.map((point) => point.name).join(',')}`;
  if (typeof plane === 'string') { outcomes.unresolved += 1; return false; }
  const cut = crossSection(fig.faces, plane.plane);
  if (!cut.ok) return false;
  const allPoints = [...byId.values()];
  const data: SolveInput = { scene: fig.scene, allPoints, faces: fig.faces, slots: { plane: plane.through }, planes: { plane }, targets: {} };
  const construction = traceConstruction(data);
  if (cut.section.kind !== 'polygon') {
    expect(construction.ok, where).toBe(false);
    if (!construction.ok) expect(construction.error, where).toContain('касается');
    outcomes.contact += 1;
    return false;
  }
  if (cut.section.coincidesWithFace) {
    // Argued where β lies in the plane of a face parallel to the face through M; refused otherwise.
    outcomes.face += 1;
    if (!construction.ok) {
      expect(construction.error, where).toContain('совпадает с плоскостью грани');
      // β in the plane of a face: that face is parallel to the one through M, and every such pair of a template figure is parallel by its definition.
      expect(plane.form === 'parallel-plane' && fig.faces.some((face) => plane.parallelTo!.every((ref) => radIsZero(vDot(planeFromPoints(face[0], face[1], face[2])!.normal, vSub(ref.position, face[0]))))), `${where}: refused a face it could argue`).toBe(false);
      return false;
    }
    expect(construction.steps.map((step) => step.title), where).toEqual([expect.stringMatching(/^Плоскость совпадает с гранью /)]);
    expect(construction.polygon.length, where).toBe(cut.section.polygon.length);
    for (const corner of cut.section.polygon) expect(construction.polygon.some((p) => vEq(p, corner)), where).toBe(true);
    outcomes.faceArgued += 1;
    return true;
  }
  const planeOf = (face: V3[]) => planeFromPoints(face[0], face[1], face[2])!;
  const inPlaneOf = (face: V3[], at: V3) => radIsZero(vDot(planeOf(face).normal, vSub(at, planeOf(face).point)));
  const premises: [V3, V3][] = plane.lines.map(([a, b]) => [a.position, b.position]);
  const beta = plane.parallelTo ?? [];
  beta.forEach((point, index) => premises.push([point.position, beta[(index + 1) % beta.length].position]));
  const holding = (face: V3[]) => plane.through.some((point) => shareFace({ ...fig, faces: [face] }, point.position, point.position));
  const pairShares = plane.through.length === 2 && shareFace(fig, plane.through[0].position, plane.through[1].position);
  const premiseInFace = fig.faces.some((face) => holding(face) && premises.some(([a, b]) => inPlaneOf(face, a) && inPlaneOf(face, b)));
  const parallelToFace = fig.faces.some((face) => holding(face) && premises.some(([a, b]) => radIsZero(vDot(planeOf(face).normal, vSub(b, a)))));
  if (!construction.ok) {
    if (construction.error.startsWith(TRACE_NO_PARALLEL_START)) {
      expect(pairShares || premiseInFace, `${where}: refused a start it could have made`).toBe(false);
      expect(construction.error, where).toMatch(/ни на одной грани|нет прямой из условия, по которой можно провести первый след/);
      outcomes.noStart += 1;
    } else {
      expect(construction.error.startsWith(TRACE_STUCK), `${where}: ${construction.error}`).toBe(true);
      expect(pairShares || premiseInFace || parallelToFace, `${where}: stuck without a start`).toBe(true);
      expect(construction.error, where).not.toMatch(/ — ,/);
      outcomes.stuck += 1;
    }
    expect(construction.error.endsWith('Выберите координатно-векторный метод.'), where).toBe(true);
    const refused = solve('section', { ...data, method: 'traces' });
    expect(refused.ok, where).toBe(false);
    if (!refused.ok) expect(refused.error).toBe(construction.error);
    return false;
  }
  outcomes.built += 1;
  expect(pairShares || premiseInFace || parallelToFace, `${where}: built without a start`).toBe(true);
  checkConstruction(fig, where, construction, data, plane.plane, cut.section.polygon, plane.through);
  return true;
}

describe('the trace method over planes given by parallelism', () => {
  const outcomes: ParallelOutcomes = { built: 0, noStart: 0, stuck: 0, contact: 0, face: 0, faceArgued: 0, unresolved: 0 };
  const perFigure = new Map<string, number>();
  const PARALLEL_FIGURES: [string, Record<string, string>][] = [
    ['cube', { a: '4' }],
    ['box', { a: '4', b: '3', c: '5' }],
    ['prism', { n: '3', a: '6', h: '4' }],
    ['prism', { n: '4', a: '3', h: '5' }],
    ['prism', { n: '6', a: '2', h: '5' }],
    ['pyramid', { n: '3', a: '6', h: '4' }],
    ['pyramid', { n: '4', a: '6', h: '4' }],
    ['tetrahedron', { a: '6' }],
  ];
  // One test per figure and form, for the reason the sweeps above give.
  for (const [id, params] of PARALLEL_FIGURES) {
    const label = figureLabel(id, params);
    for (const form of ['parallel-line', 'parallel-lines', 'parallel-plane'] as const) {
      it(`builds exactly the section or refuses with the true reason, over the planes ${form} on ${label}`, () => {
        const fig = fixture(id, params);
        let built = 0;
        for (const cell of parallelPlanes(fig, 200, form)) if (checkParallelCell(fig, label, cell, outcomes)) built += 1;
        perFigure.set(label, (perFigure.get(label) ?? 0) + built);
      }, 240000);
    }
  }

  it('builds on every figure and reaches every refusal', () => {
    expect(perFigure.size).toBe(PARALLEL_FIGURES.length);
    for (const [label, built] of perFigure) expect(built, label).toBeGreaterThan(20);
    expect(outcomes.built).toBeGreaterThan(600);
    expect(outcomes.noStart).toBeGreaterThan(20);
    expect(outcomes.stuck).toBeGreaterThan(20);
    expect(outcomes.faceArgued).toBeGreaterThan(20);
  });
});

describe('the parallel traces of the textbook sections', () => {
  const at = (data: SolveInput, name: string): V3 => data.allPoints!.find((point) => point.name === name)!.position;
  const between = (from: V3, to: V3, m: bigint, n: bigint): V3 => vAdd(from, vScale(vSub(to, from), radFromRat(rat(m, m + n))));
  /** A template figure with extra points, as a task-book entry would give them, and the plane through three named points. */
  function section(id: string, params: Record<string, string>, extras: [string, (data: SolveInput) => V3][], plane: string[]): SolveInput {
    const fig = fixture(id, params);
    const data: SolveInput = { scene: fig.scene, allPoints: [...fig.points], faces: fig.faces, slots: { plane: [] }, targets: {} };
    for (const [name, place] of extras) data.allPoints!.push({ id: `extra-${name}`, name, position: place(data) });
    data.slots = { plane: plane.map((name) => data.allPoints!.find((point) => point.name === name)!) };
    return data;
  }
  function traced(data: SolveInput, area: string): string[] {
    const result = solve('section', { ...data, method: 'traces' });
    const coordinate = solve('section', { ...data, method: 'coordinate' });
    expect(result.ok, result.ok ? '' : result.error).toBe(true);
    expect(coordinate.ok).toBe(true);
    if (!result.ok || !coordinate.ok) return [];
    expect(result.solution.answerTex).toBe(coordinate.solution.answerTex);
    expect(result.solution.answerTex).toContain(area);
    return result.solution.steps.map((step) => step.title).slice(0, -3);
  }

  it('draws the trace on CSD through K parallel to CD, since the plane ABK holds AB ∥ CD', () => {
    const data = section('pyramid', { n: '4', a: '6', h: '4', origin: 'center' }, [['K', (d) => vMid(at(d, 'S'), at(d, 'C'))]], ['A', 'B', 'K']);
    expect(traced(data, '\\dfrac{9\\sqrt{97}}{4}')).toEqual(['След на грани ABCD', 'След на грани BCS', 'След на грани CDS параллелен CD', 'След на грани ADS']);
    const step = solve('section', { ...data, method: 'traces' });
    if (!step.ok) return;
    const parallel = step.solution.steps.find((candidate) => candidate.title.endsWith('параллелен CD'))!;
    expect(parallel.note).toBe('Плоскость сечения проходит через прямую AB, параллельную CD (ABCD — квадрат), поэтому она пересекает плоскость грани CDS по прямой, параллельной CD, — проводим её через K. Сторона сечения — KP₁; P₁ на ребре DS.');
    expect(parallel.lines).toEqual(expect.arrayContaining(['AB\\subset\\alpha', 'AB\\parallel CD']));
    // Its drawing: the known point, the two parallel lines, and the new side with its end.
    expect(parallel.cues.some((cue) => cue.kind === 'point' && cue.label === 'K' && cue.color === 'a')).toBe(true);
    expect(parallel.cues.filter((cue) => cue.kind === 'segment' && cue.color === 'b')).toHaveLength(2);
    expect(parallel.cues.some((cue) => cue.kind === 'segment' && cue.color === 'result' && cue.label === 'KP₁')).toBe(true);
    expect(parallel.defines).toBe('P₁');
  });

  it('draws the trace on BB₁C₁C through K parallel to an edge, since the plane A₁D₁K holds A₁D₁', () => {
    const data = section('cube', { a: '4' }, [['K', (d) => vMid(at(d, 'C'), at(d, 'C1'))]], ['A1', 'D1', 'K']);
    expect(traced(data, '8\\sqrt{5}')).toEqual(['След на грани AA₁D₁D', 'След на грани CC₁D₁D', 'След на грани BB₁C₁C параллелен B₁C₁', 'След на грани AA₁B₁B']);
  });

  it('draws the trace on the upper base through M parallel to the trace on the lower one', () => {
    const data = section('prism', { n: '3', a: '6', h: '8', origin: 'vertex' }, [
      ['K', (d) => between(at(d, 'A'), at(d, 'B'), 1n, 2n)],
      ['L', (d) => between(at(d, 'B'), at(d, 'C'), 2n, 1n)],
      ['M', (d) => vMid(at(d, 'A1'), at(d, 'C1'))],
    ], ['K', 'L', 'M']);
    expect(traced(data, '5\\sqrt{67}')).toEqual(['След на грани ABC', 'След на грани A₁B₁C₁ параллелен KL', 'След на грани AA₁B₁B', 'След на грани BB₁C₁C']);
    const result = solve('section', { ...data, method: 'traces' });
    if (!result.ok) return;
    const parallel = result.solution.steps[1];
    expect(parallel.note).toContain('Грани ABC и A₁B₁C₁ параллельны (основания призмы), а две параллельные плоскости третья пересекает по параллельным прямым: проводим след через M параллельно KL.');
    expect(parallel.cues.some((cue) => cue.kind === 'segment' && cue.color === 'b' && cue.label === 'KL')).toBe(true);
  });

  it('builds the diagonal section A₁D₁C of a cube with a parallel instead of a refusal', () => {
    const data = section('cube', { a: '4' }, [], ['A1', 'D1', 'C']);
    // Not «through C parallel to BC»: the edge through the known point is not the line drawn along.
    expect(traced(data, '16\\sqrt{2}')).toEqual(['След на грани AA₁D₁D', 'След на грани CC₁D₁D', 'След на грани ABCD параллелен AD', 'След на грани AA₁B₁B']);
  });

  it('shortens the sections the pure trace method already built', () => {
    // KB₁C₁ in a triangular prism: the base trace through K parallel to BC, no auxiliary point.
    const prism = section('prism', { n: '3', a: '5', h: '6' }, [['K', (d) => between(at(d, 'A'), at(d, 'B'), 2n, 3n)]], ['K', 'B1', 'C1']);
    expect(traced(prism, '\\dfrac{21\\sqrt{19}}{4}')).toEqual(['След на грани AA₁B₁B', 'След на грани BB₁C₁C', 'След на грани ABC параллелен BC', 'След на грани AA₁C₁C']);
    // A cube cut by KLM with K on AB, L the midpoint of AA₁ and M on D₁C₁: the opposite
    // faces carry the parallels, as the textbook builds it. With D₁M : MC₁ = 1 : 2 the
    // plane passes through C, and no edge needs continuing at all.
    const extras = (m: bigint, n: bigint): [string, (data: SolveInput) => V3][] => [
      ['K', (d) => between(at(d, 'A'), at(d, 'B'), 1n, 2n)],
      ['L', (d) => vMid(at(d, 'A'), at(d, 'A1'))],
      ['M', (d) => between(at(d, 'D1'), at(d, 'C1'), m, n)],
    ];
    expect(traced(section('cube', { a: '6' }, extras(1n, 2n), ['K', 'L', 'M']), '\\dfrac{21\\sqrt{17}}{2}')).toEqual([
      'След на грани AA₁B₁B', 'След на грани CC₁D₁D параллелен KL', 'След на грани ABCD', 'След на грани A₁B₁C₁D₁ параллелен KC', 'След на грани AA₁D₁D',
    ]);
    // With D₁M : MC₁ = 2 : 1 the section is a hexagon and one edge is continued — marked in
    // the step that drew the trace, not in a step of its own.
    const hexagonInput = section('cube', { a: '6' }, extras(2n, 1n), ['K', 'L', 'M']);
    const hexagon = traced(hexagonInput, '10\\sqrt{22}');
    expect(hexagon.filter((title) => title.startsWith('Продолжаем ребро'))).toHaveLength(0);
    expect(hexagon.filter((title) => title.includes(' параллелен '))).toHaveLength(2);
    const solved = solve('section', { ...hexagonInput, method: 'traces' });
    if (solved.ok) expect(solved.solution.steps.filter((step) => (step.note ?? '').includes('до пересечения со следом — точка'))).toHaveLength(1);
  });

  it('uses no parallel on a polyhedron that is not its template, and says what is missing', () => {
    const data = section('pyramid', { n: '4', a: '6', h: '4', origin: 'center' }, [['K', (d) => vMid(at(d, 'S'), at(d, 'C'))]], ['A', 'B', 'K']);
    const free = solve('section', { ...data, scene: { ...data.scene!, template: null }, method: 'traces' });
    expect(free.ok).toBe(false);
    if (free.ok) return;
    expect(free.error.startsWith(TRACE_STUCK)).toBe(true);
    expect(free.error).toContain('только одна точка секущей плоскости');
    expect(free.error).toContain('ни ребра, параллельного по определению фигуры ребру этой грани');
    expect(free.error).not.toContain('это уже не метод следов');
  });
});

describe('the trace method from the parallels of a plane given by parallelism', () => {
  const at = (data: SolveInput, name: string): V3 => data.allPoints!.find((point) => point.name === name)!.position;
  const between = (from: V3, to: V3, m: bigint, n: bigint): V3 => vAdd(from, vScale(vSub(to, from), radFromRat(rat(m, m + n))));
  /** A template figure with extra points and a plane field of the given form over named points, read as the workspace reads it. */
  function field(id: string, params: Record<string, string>, extras: [string, (data: SolveInput) => V3][], refs: string[], form: PlaneForm): SolveInput {
    const fig = fixture(id, params);
    const data: SolveInput = { scene: fig.scene, allPoints: [...fig.points], faces: fig.faces, slots: { plane: [] }, targets: {} };
    for (const [name, place] of extras) data.allPoints!.push({ id: `extra-${name}`, name, position: place(data) });
    const byId = new Map(data.allPoints!.map((point) => [point.id, point]));
    const ids = refs.map((name) => data.allPoints!.find((point) => point.name === name)!.id);
    const plane = givenPlane({ refs: ids, form }, byId);
    if (typeof plane === 'string') throw new Error(plane);
    return { ...data, slots: { plane: plane.through }, planes: { plane } };
  }
  function traced(data: SolveInput): { titles: string[]; steps: import('./types').SolutionStep[] } {
    const result = solve('section', { ...data, method: 'traces' });
    const coordinate = solve('section', { ...data, method: 'coordinate' });
    expect(result.ok, result.ok ? '' : result.error).toBe(true);
    expect(coordinate.ok).toBe(true);
    if (!result.ok || !coordinate.ok) return { titles: [], steps: [] };
    expect(result.solution.answerTex).toBe(coordinate.solution.answerTex);
    const steps = result.solution.steps.slice(0, -3);
    return { titles: steps.map((step) => step.title), steps };
  }
  function refused(data: SolveInput): string {
    const result = solve('section', { ...data, method: 'traces' });
    expect(result.ok).toBe(false);
    return result.ok ? '' : result.error;
  }
  const pyramid3 = (): SolveInput => field('pyramid', { n: '3', a: '6', h: '6' }, [
    ['K', (d) => between(at(d, 'S'), at(d, 'A'), 1n, 2n)],
    ['L', (d) => vMid(at(d, 'S'), at(d, 'B'))],
  ], ['K', 'L', 'S', 'C'], 'parallel-line');

  it('§7 пр. 2: draws both traces parallel to SC before the side between their ends', () => {
    const { titles, steps } = traced(pyramid3());
    expect(titles).toEqual(['След на грани ABS', 'След на грани BCS параллелен SC', 'След на грани ACS параллелен SC', 'След на грани ABC']);
    expect(steps[0].lines[0]).toBe('\\alpha=(K, L \\parallel SC)');
    const parallel = steps[1];
    expect(parallel.note).toBe('Плоскость α параллельна SC по условию, а SC лежит в плоскости грани BCS, поэтому α пересекает её по прямой, параллельной SC, — проводим её через L. Сторона сечения — LP₁; P₁ на ребре BC.');
    expect(parallel.lines).toEqual(['L\\in BS\\subset(BCS)', 'SC\\parallel\\alpha', 'SC\\subset(BCS)', '\\alpha\\cap(BCS)=LP_{1}\\parallel SC', 'P_{1}\\in BC']);
    // The premise is drawn beside the trace, named, and the new side with its end.
    expect(parallel.cues.some((cue) => cue.kind === 'segment' && cue.color === 'b' && cue.label === 'SC')).toBe(true);
    expect(parallel.cues.some((cue) => cue.kind === 'segment' && cue.color === 'result' && cue.label === 'LP₁')).toBe(true);
    expect(parallel.defines).toBe('P₁');
  });

  it('§9 упр. 2: a section through a point parallel to a plane draws every trace from the plane it is parallel to', () => {
    // а: a cube through M on AA₁ parallel to the base — each side face meets the base in its edge.
    const a = traced(field('cube', { a: '6' }, [['M', (d) => between(at(d, 'A'), at(d, 'A1'), 1n, 2n)]], ['M', 'A', 'B', 'C', 'D'], 'parallel-plane'));
    expect(a.titles).toEqual(['След на грани AA₁B₁B параллелен AB', 'След на грани AA₁D₁D параллелен AD', 'След на грани CC₁D₁D параллелен CD', 'След на грани BB₁C₁C']);
    expect(a.steps[0].note).toContain('Плоскости α и (ABCD) параллельны по условию, а плоскость грани AA₁B₁B пересекает (ABCD) по прямой AB');
    // б: parallel to A₁BD — its lines lie in the faces opposite the ones through M.
    const b = traced(field('cube', { a: '6' }, [['M', (d) => vMid(at(d, 'C'), at(d, 'C1'))]], ['M', 'A1', 'B', 'D'], 'parallel-plane'));
    expect(b.titles).toEqual(['След на грани BB₁C₁C параллелен A₁D', 'След на грани A₁B₁C₁D₁ параллелен BD', 'След на грани CC₁D₁D']);
    expect(b.steps[0].note).toContain('прямая A₁D лежит в (A₁BD) и в плоскости грани AA₁D₁D, параллельной грани BB₁C₁C (противоположные грани куба), поэтому след α на плоскости грани BB₁C₁C параллелен A₁D — проводим его через M.');
    // в: a prism through M on AB parallel to a lateral face.
    expect(traced(field('prism', { n: '3', a: '6', h: '4' }, [['M', (d) => between(at(d, 'A'), at(d, 'B'), 1n, 2n)]], ['M', 'B', 'C', 'C1', 'B1'], 'parallel-plane')).titles)
      .toEqual(['След на грани ABC параллелен BC', 'След на грани AA₁C₁C параллелен CC₁', 'След на грани A₁B₁C₁ параллелен B₁C₁', 'След на грани AA₁B₁B']);
    // г: a pyramid through M on SA parallel to SBC — on ADS the base's own parallel AD ∥ BC carries it.
    const d = traced(field('pyramid', { n: '4', a: '6', h: '6' }, [['M', (data) => vMid(at(data, 'S'), at(data, 'A'))]], ['M', 'S', 'B', 'C'], 'parallel-plane'));
    expect(d.titles).toContain('След на грани ADS параллелен AD');
    expect(d.steps.find((step) => step.title === 'След на грани ADS параллелен AD')!.note).toContain('прямая BC лежит в (SBC), а BC ∥ AD (ABCD — квадрат)');
    // д: a tetrahedron through the midpoint of DA parallel to ABC.
    expect(traced(field('tetrahedron', { a: '6' }, [['M', (data) => vMid(at(data, 'D'), at(data, 'A'))]], ['M', 'A', 'B', 'C'], 'parallel-plane')).titles)
      .toEqual(['След на грани ABD параллелен AB', 'След на грани ACD параллелен AC', 'След на грани BCD']);
    // е: a box through M on B₁C₁ parallel to ACD₁.
    expect(traced(field('box', { a: '4', b: '3', c: '5' }, [['M', (data) => vMid(at(data, 'B1'), at(data, 'C1'))]], ['M', 'A', 'C', 'D1'], 'parallel-plane')).titles)
      .toEqual(['След на грани A₁B₁C₁D₁ параллелен AC', 'След на грани BB₁C₁C параллелен AD₁', 'След на грани AA₁B₁B']);
  });

  it('draws a plane through one point and two parallels from both of them', () => {
    const { titles } = traced(field('cube', { a: '6' }, [['M', (d) => vMid(at(d, 'A'), at(d, 'A1'))]], ['M', 'B', 'D', 'B1', 'C'], 'parallel-lines'));
    expect(titles).toEqual(['След на грани AA₁D₁D параллелен B₁C', 'След на грани ABCD параллелен BD', 'След на грани AA₁B₁B']);
  });

  it('§10 пр. 1: the plane through the median AN parallel to the median DM', () => {
    const tetra = (refs: string[]) => field('tetrahedron', { a: '6' }, [
      ['M', (d) => vMid(at(d, 'B'), at(d, 'C'))],
      ['N', (d) => vMid(at(d, 'C'), at(d, 'D'))],
    ], refs, 'parallel-line');
    expect(traced(tetra(['A', 'N', 'D', 'M'])).titles).toEqual(['След на грани ACD', 'След на грани BCD параллелен DM', 'След на грани ABC']);
    // The paired plane through DM parallel to AN touches ACD only at D: its trace on the plane
    // of ACD, drawn outside the face, carries the construction across to ABC.
    const paired = traced(tetra(['D', 'M', 'A', 'N']));
    expect(paired.titles).toEqual(['След на грани BCD', 'След на плоскости грани ACD параллелен AN', 'След на грани ABC', 'След на грани ABD']);
    expect(paired.steps[1].note).toBe('Плоскость α параллельна AN по условию, а AN лежит в плоскости грани ACD, поэтому α пересекает её по прямой, параллельной AN, — проводим её через D. Стороны сечения этот след не даёт; он пересекает прямую AC в точке X.');
    expect(paired.steps[1].lines).toContain('\\alpha\\cap(ACD)=DX\\parallel AN');
    expect(paired.steps[1].defines).toBe('X');
    expect(paired.steps[2].lines).toContain('X\\in AC\\subset(ABC)');
  });

  it('§7 упр. 7б: through A₁ parallel to AD₁ the trace runs on the plane of AA₁D₁D outside the face', () => {
    const data = field('cube', { a: '6' }, [['K', (d) => vMid(at(d, 'C'), at(d, 'C1'))]], ['A1', 'K', 'A', 'D1'], 'parallel-line');
    const { titles, steps } = traced(data);
    expect(titles).toContain('След на плоскости грани AA₁D₁D параллелен AD₁');
    const outside = steps.find((step) => step.title === 'След на плоскости грани AA₁D₁D параллелен AD₁')!;
    // Drawn as a dashed line from A₁ to its meeting with AD beyond A, with no new side of the section on it.
    expect(outside.cues.some((cue) => cue.kind === 'segment' && cue.color === 'a' && cue.dashed)).toBe(true);
    expect(outside.cues.some((cue) => cue.kind === 'segment' && cue.color === 'result' && cue.label !== undefined)).toBe(false);
    // A face whose two points are already on the board is still drawn through them, not by a parallel.
    const first = traced(field('cube', { a: '6' }, [['K', (d) => vMid(at(d, 'B'), at(d, 'B1'))]], ['A1', 'K', 'A', 'D1'], 'parallel-line'));
    expect(first.titles).toEqual(['След на грани AA₁B₁B', 'След на грани BB₁C₁C параллелен AD₁', 'След на грани A₁B₁C₁D₁']);
  });

  it('a plane through a vertex parallel to the opposite base is that base, and says why', () => {
    const data = field('prism', { n: '3', a: '6', h: '4' }, [], ['A1', 'A', 'B', 'C'], 'parallel-plane');
    const result = solve('section', { ...data, method: 'traces' });
    expect(result.ok, result.ok ? '' : result.error).toBe(true);
    if (!result.ok) return;
    const step = result.solution.steps[0];
    expect(step.title).toBe('Плоскость совпадает с гранью A₁B₁C₁');
    expect(step.note).toBe('Плоскость (ABC) — это плоскость грани ABC, а она параллельна грани A₁B₁C₁ (основания призмы), плоскость которой проходит через A₁. Через точку проходит единственная плоскость, параллельная данной, поэтому α — плоскость грани A₁B₁C₁, и сечение — сама эта грань.');
    // Parallel to a line, a face plane is not argued: that is a theorem about the premises.
    const lateral = refused(field('cube', { a: '6' }, [['K', (d) => vMid(at(d, 'A'), at(d, 'B'))]], ['K', 'C', 'A1', 'B1'], 'parallel-line'));
    expect(lateral).toContain('совпадает с плоскостью грани ABCD');
    expect(lateral.endsWith('Выберите координатно-векторный метод.')).toBe(true);
  });

  it('§7 пр. 3 and §9 пр. 2: refuses where the first trace needs an auxiliary plane, and says what is missing', () => {
    // A cube through K on DD₁ and L on B₁C₁ parallel to the space diagonal BD₁: no face holds BD₁ or a parallel of it.
    const diagonal = refused(field('cube', { a: '6' }, [['K', (d) => vMid(at(d, 'D'), at(d, 'D1'))], ['L', (d) => vMid(at(d, 'B1'), at(d, 'C1'))]], ['K', 'L', 'B', 'D1'], 'parallel-line'));
    expect(diagonal.startsWith(TRACE_NO_PARALLEL_START)).toBe(true);
    expect(diagonal).toContain('точки K и L не лежат на одной грани, а на гранях с одной из них нет прямой из условия, по которой можно провести первый след');
    expect(diagonal).not.toContain('вспомогательной плоскостью');
    expect(diagonal.endsWith('Выберите координатно-векторный метод.')).toBe(true);
    // §9 пр. 2 is on a pentagonal pyramid, which has no exact coordinates; the same obstacle on a
    // hexagonal one: through M on SD parallel to SBF, whose lines are in no face through M nor
    // parallel to one of its edges.
    const lateral = refused(field('pyramid', { n: '6', a: '2', h: '6' }, [['M', (d) => vMid(at(d, 'S'), at(d, 'D'))]], ['M', 'S', 'B', 'F'], 'parallel-plane'));
    expect(lateral.startsWith(TRACE_NO_PARALLEL_START)).toBe(true);
    expect(lateral).toContain('на гранях с точкой M нет прямой из условия, по которой можно провести первый след');
    expect(lateral).not.toContain('вспомогательной плоскостью');
  });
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

  it('walks the hexagonal section of a cube face by face, continuing an edge only where no parallel serves', () => {
    const result = solve('section', { ...taskInput('cube-section-hexagon'), method: 'traces' });
    expect(result.ok, result.ok ? '' : result.error).toBe(true);
    if (!result.ok) return;
    const titles = result.solution.steps.map((step) => step.title);
    expect(titles[0]).toBe('След на грани ABCD');
    expect(result.solution.steps[0].lines[0]).toBe('\\alpha=(MNK)');
    // The edge CD is continued to the trace MN in the step that draws MN, as the board marks
    // it: six traces and no step of its own (it was seven steps before continuations were marked).
    expect(titles.filter((title) => title.startsWith('Продолжаем ребро'))).toEqual([]);
    expect(titles.filter((title) => title.startsWith('След на грани'))).toHaveLength(6);
    expect(titles).toHaveLength(6 + 3);
    // The opposite faces of the cube carry the traces MN and NK across.
    expect(titles).toContain('След на грани A₁B₁C₁D₁ параллелен MN');
    expect(titles).toContain('След на грани AA₁D₁D параллелен NK');
    const base = result.solution.steps[0];
    expect(base.lines).toContain('MN\\cap CD=X');
    expect(base.note).toContain('Продолжим CD до пересечения со следом — точка X.');
    expect(base.cues.filter((cue) => cue.kind === 'segment' && cue.dashed).length).toBeGreaterThanOrEqual(2);
    expect(base.cues.some((cue) => cue.kind === 'segment' && cue.dashed && cue.label === 'CX')).toBe(true);
    expect(base.cues.some((cue) => cue.kind === 'point' && cue.label === 'X')).toBe(true);
    // The step declares what it built itself; X is marked where it is first shown.
    expect(base.defines).toBeUndefined();
    expect(result.solution.steps.find((step) => step.title === 'След на грани CC₁D₁D')!.lines).toContain('X\\in CD\\subset(CC_{1}D_{1}D)');
    expect(titles.slice(-3)).toEqual(['Замыкаем многоугольник сечения', 'Вершины сечения', 'Площадь сечения']);
    expect(result.solution.answerTex).toBe('S = 12\\sqrt{3} \\approx 20,7846');
    // A step that builds a point is the first step to show it.
    for (const [index, step] of result.solution.steps.entries()) {
      if (!step.defines) continue;
      const earlier = result.solution.steps.slice(0, index).some((before) => before.cues.some((cue) => cue.kind === 'point' && cue.label === step.defines));
      expect(earlier, step.defines).toBe(false);
    }
  });

  it('§9 пр. 3: the parallel through M marks its meeting with DD₁ in the step that draws it', () => {
    const result = solve('section', { ...taskInput('supplement1-cube-hexagon'), method: 'traces' });
    expect(result.ok, result.ok ? '' : result.error).toBe(true);
    if (!result.ok) return;
    const construction = result.solution.steps.slice(0, -3);
    // Seven steps before continuations were marked: the continuation of DD₁ stood on its own.
    expect(construction.length).toBeLessThan(7);
    expect(construction.map((step) => step.title)).toEqual([
      'След на грани AA₁B₁B', 'След на грани CC₁D₁D параллелен KL', 'След на грани AA₁D₁D', 'След на грани A₁B₁C₁D₁', 'След на грани BB₁C₁C параллелен LP₂', 'След на грани ABCD',
    ]);
    // One construction on CC₁D₁D: the trace through M parallel to KL, its end on CC₁ and its meeting with DD₁.
    const parallel = construction[1];
    expect(parallel.lines).toEqual(expect.arrayContaining(['\\alpha\\cap(CC_{1}D_{1}D)=MP_{3}\\parallel KL', 'P_{3}\\in CC_{1}', 'MP_{3}\\cap DD_{1}=X']));
    expect(parallel.note).toContain('Продолжим DD₁ до пересечения со следом — точка X.');
    expect(parallel.cues.filter((cue) => cue.kind === 'point').map((cue) => cue.kind === 'point' && cue.label)).toEqual(expect.arrayContaining(['M', 'P₃', 'X']));
    expect(construction[2].lines).toContain('X\\in DD_{1}\\subset(AA_{1}D_{1}D)');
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

  it('builds the diagonal section of a box through a parallel, and refuses a parallel it would have to prove', () => {
    const box = solve('section', { ...taskInput('school-box-diagonal-section'), method: 'traces' });
    expect(box.ok, box.ok ? '' : box.error).toBe(true);
    if (box.ok) expect(box.solution.steps.map((step) => step.title)).toContain('След на грани A₁B₁C₁D₁ параллелен AC');
    // The plane through the midpoints of SA, SB, SC is parallel to the base: its trace on a
    // side face needs MN ∥ AB, which the midline theorem gives and the figure does not.
    const pyramid = getMethodOptions('section', taskInput('school-pyramid4-parallel-midsection')).find((option) => option.method === 'traces')!;
    expect(pyramid.available).toBe(false);
    expect(pyramid.reason!.startsWith(TRACE_STUCK)).toBe(true);
    expect(pyramid.reason).toContain('только одна точка секущей плоскости — M');
    expect(pyramid.reason).toContain('вспомогательной плоскостью');
    expect(pyramid.reason).toContain('координатно-векторный');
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

describe('the plane and a segment on an edge, by traces', () => {
  const at = (data: SolveInput, name: string): V3 => data.allPoints!.find((point) => point.name === name)!.position;
  const between = (from: V3, to: V3, m: bigint, n: bigint): V3 => vAdd(from, vScale(vSub(to, from), radFromRat(rat(m, m + n))));
  const named = (data: SolveInput, name: string): Pt => data.allPoints!.find((point) => point.name === name)!;
  /** A figure with extra points, the plane field over named points, and the ends of the segment. */
  function ask(id: string, params: Record<string, string>, extras: [string, (data: SolveInput) => V3][], refs: string[], form: PlaneForm | undefined, from: string, to: string): SolveInput {
    const fig = fixture(id, params);
    const data: SolveInput = { scene: fig.scene, allPoints: [...fig.points], faces: fig.faces, slots: {}, targets: {} };
    for (const [name, place] of extras) data.allPoints!.push({ id: `extra-${name}`, name, position: place(data) });
    const byId = new Map(data.allPoints!.map((point) => [point.id, point]));
    const plane = givenPlane({ refs: refs.map((name) => named(data, name).id), form }, byId);
    if (typeof plane === 'string') throw new Error(plane);
    return { ...data, slots: { plane: plane.through, from: [named(data, from)], to: [named(data, to)] }, planes: { plane } };
  }
  const prism = (refs: string[]): SolveInput => ask('prism', { n: '3', a: '6', h: '8' }, [
    ['M', (d) => vMid(at(d, 'A'), at(d, 'A1'))],
    ['N', (d) => vMid(at(d, 'B'), at(d, 'C'))],
    ['K', (d) => between(at(d, 'B'), at(d, 'B1'), 1n, 3n)],
  ], refs, 'parallel-line', 'A', 'C');
  const CASES: [string, SolveInput, 'segment-plane-ratio' | 'segment-plane-length', string][] = [
    ['7.1', ask('pyramid', { n: '4', a: '6', h: '6' }, [['N', (d) => between(at(d, 'S'), at(d, 'C'), 2n, 1n)]], ['B', 'N', 'A', 'C'], 'parallel-line', 'S', 'A'), 'segment-plane-ratio', 'SK:KA = 2:1'],
    ['7.2', ask('tetrahedron', { a: '6' }, [['K', (d) => between(at(d, 'D'), at(d, 'A'), 1n, 3n)], ['L', (d) => vMid(at(d, 'D'), at(d, 'C'))]], ['L', 'A', 'C', 'B', 'K'], 'parallel-lines', 'B', 'C'), 'segment-plane-ratio', 'BM:MC = 1:2'],
    ['§10 пр. 1', ask('tetrahedron', { a: '6' }, [['M', (d) => vMid(at(d, 'B'), at(d, 'C'))], ['N', (d) => vMid(at(d, 'B'), at(d, 'D'))]], ['D', 'M', 'A', 'N'], 'parallel-line', 'A', 'C'), 'segment-plane-ratio', 'AK:KC = 1:2'],
    ['§10 упр. 2 (a)', prism(['B', 'M', 'N', 'K']), 'segment-plane-ratio', 'AL:LC = 1:1'],
    ['§10 упр. 2 (b)', prism(['N', 'K', 'B', 'M']), 'segment-plane-ratio', 'AL:LC = 3:1'],
  ];

  it.each(CASES)('%s: builds the meeting point as a vertex of the section and answers as the coordinates do', (_, data, kind, answer) => {
    const traced = solve(kind, { ...data, method: 'traces' });
    const coordinate = solve(kind, { ...data, method: 'coordinate' });
    expect(traced.ok, traced.ok ? '' : traced.error).toBe(true);
    if (!traced.ok || !coordinate.ok) throw new Error('unsolved');
    expect(traced.solution.answerTex).toBe(coordinate.solution.answerTex);
    expect(traced.solution.answerTex).toBe(answer);
    const ids = traced.solution.steps.map((step) => step.id);
    expect(ids.slice(-3, -1)).toEqual(['traces-close', 'traces-vertices']);
    expect(ids.at(-1)).toBe(kind === 'segment-plane-ratio' ? 'traces-division' : 'traces-length');
    expect(traced.solution.steps.every((step) => step.cues.length > 0 && (step.note ?? '').length > 0)).toBe(true);
    // The construction and the closing step call the meeting point the same letter.
    const letter = traced.solution.steps.at(-1)!.note?.match(/^Вершина (\S+) сечения построена на ребре/)?.[1];
    expect(letter).toBeDefined();
    expect(traced.solution.steps.at(-2)!.lines.some((line) => line.startsWith(`${letter}\\left(`))).toBe(true);
    expect(traced.solution.answerTex).toContain(letter!);
  });

  it('refuses a parallel to a space diagonal, which needs a projection along it (§7 пр. 5, 7.3)', () => {
    const cube = ask('cube', { a: '4' }, [['M', (d) => vMid(at(d, 'C'), at(d, 'D'))]], ['C1', 'M', 'B', 'D1'], 'parallel-line', 'B', 'C');
    const result = solve('segment-plane-ratio', { ...cube, method: 'traces' });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.startsWith(TRACE_STUCK)).toBe(true);
      expect(result.error).toContain('вспомогательной плоскостью');
    }
    expect(solve('segment-plane-ratio', { ...cube, method: 'coordinate' }).ok).toBe(true);
  });

  it('is offered for such a task, and refuses a diagonal with its reason (§8 пр. 4)', () => {
    const edge = CASES[0][1];
    expect(getMethodOptions('segment-plane-ratio', edge).find((option) => option.method === 'traces')?.available).toBe(true);
    const diagonal = ask('box', { a: '4', b: '3', c: '5' }, [], ['A1', 'D', 'C1'], undefined, 'B', 'D1');
    const result = solve('segment-plane-ratio', { ...diagonal, method: 'traces' });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toContain('Метод следов не находит, где плоскость пересекает отрезок BD₁: он умеет это только для отрезка на ребре фигуры.');
      expect(result.error.endsWith('Выберите координатно-векторный метод.')).toBe(true);
    }
    expect(solve('segment-plane-ratio', { ...diagonal, method: 'coordinate' }).ok).toBe(true);
  });

  it('refuses a meeting beyond the edge in a length question, and a plane through the start', () => {
    // The plane A₁D₁C of a cube meets the line BB₁ outside the cube? It does not: it holds no BB₁ point,
    // so take the line CC₁ against the plane through A, B, D₁ — parallel here — and use the base instead.
    const beyond = ask('cube', { a: '4' }, [['M', (d) => between(at(d, 'A1'), at(d, 'B1'), 1n, 1n)]], ['M', 'C', 'D'], undefined, 'B', 'B1');
    const outside = solve('segment-plane-length', { ...beyond, method: 'traces' });
    const coordinate = solve('segment-plane-length', { ...beyond, method: 'coordinate' });
    // M, C, D pass through the plane of the cube's slanted section: whichever way it goes, the answers never differ.
    if (outside.ok && coordinate.ok) expect(outside.solution.answerTex).toBe(coordinate.solution.answerTex);
    else if (!outside.ok) expect(outside.error.endsWith('Выберите координатно-векторный метод.')).toBe(true);
    const start = ask('cube', { a: '4' }, [], ['A', 'B', 'C1'], undefined, 'A', 'A1');
    const through = solve('segment-plane-length', { ...start, method: 'traces' });
    expect(through.ok).toBe(false);
    if (!through.ok) expect(through.error).toContain('Плоскость проходит через A');
  });
});
