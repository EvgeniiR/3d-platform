/**
 * The figures, fixtures and checks the trace tests share (`traces*.test.ts`). The two sweeps that are slowest, over a grid of
 * figures and over planes given by parallelism, are defined here as functions of the share of the figures they walk, so that
 * a test file of its own can run each share on a worker of its own.
 *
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
import { beforeAll, describe, expect, it } from 'vitest';
import { crossSection, planeFromPoints, type Plane } from '../geometry/section';
import { tr } from '../i18n/messages';
import { displayName, plainName, radToPlain } from '../math/format';
import { radFromRat, radIsZero, radSign } from '../math/rad';
import { rat } from '../math/rational';
import { type V3, vAdd, vCentroid, vCross, vDot, vEq, vIsZero, vMid, vScale, vSub } from '../math/vec3';
import { computeFigure, toSolvePoints } from '../model/figure';
import type { PlaneForm } from '../model/planeRef';
import { resolveScene } from '../model/resolveScene';
import { addPoint } from '../model/sceneObjects';
import type { Scene } from '../model/types';
import { givenPlane } from './givenPlane';
import { presentPublicSolution } from './publicPresentation';
import { solve } from './solvers';
import { measureTraceSection, proveTraceVertices } from './traceMeasurement';
import { solveTraces, traceConstruction } from './traces';
import { TRACE_NO_PARALLEL_START, TRACE_NO_START, TRACE_STUCK, TRACE_VERTEX_UNSUPPORTED, type TraceRoute } from './traceTypes';
import type { PointHow } from './planarRatio';
import { NOTE_BUDGET, type Pt, type SolutionStep, type SolveInput, type TaskKind } from './types';
import { withVertexProofs } from './sectionVertexRatios';
import { wordRefusal } from './methodSupport';
import { assembleSolveInput } from '../tasks/taskSolveInput';
import { templateScene } from '../test/scenes';
import { DEEP, sweepSize } from '../test/deep.testSupport';

/** Exercise the face-by-face continuation independently of selection of a complete school proof. */
export function legacyTraces(kind: TaskKind, input: SolveInput) {
  const outcome = solveTraces(kind, { ...input, method: 'traces' }, measureTraceSection, proveTraceVertices);
  return outcome.ok ? { ...outcome, solution: presentPublicSolution(kind, input, outcome.solution, false) } : outcome;
}

/** Public metric support is separate from exact trace construction coverage. */
export const tracePublicOutcomes = { answered: 0, unsupportedVertex: 0 };
/**
 * The two honest refusals of the trace method's metric argument: a vertex proof the platform does not give, and a school proof that
 * the search did not complete (the coordinate method answers instead). Anything else is a defect.
 */
function refusalKind(error: string): 'vertex' | 'school-proof' | null {
  if (error.startsWith(TRACE_VERTEX_UNSUPPORTED)) return 'vertex';
  return error.startsWith(tr('Не удалось завершить точное школьное доказательство для этих данных. {{0}}', ['']).trim())
    ? 'school-proof'
    : null;
}
/** The built cells of a grid sweep whose tail is checked: one in 12 in the default tier, one in 4 with `DEEP=1` (which also solves every cell's metric part). */
const TAIL_EVERY = sweepSize(12, 4);
/** The cells of a grid sweep whose metric solves ran (all built cells with `DEEP=1`, every twelfth otherwise). */
const metricCells = { count: 0 };

/** Every metric solve ends in an answer or in the refusal of an unsupported vertex proof, and some answer. */
export function expectTracePublicOutcomes(): void {
  expect(tracePublicOutcomes.answered + tracePublicOutcomes.unsupportedVertex).toBe(metricCells.count);
  expect(tracePublicOutcomes.answered).toBeGreaterThan(0);
}

/** Each selected sweep owns its ledger even when Vitest reuses this module across files. */
/** A suite that checks the counts resets them first: files of one worker share this module's state. */
export function resetTracePublicOutcomes(): void {
  tracePublicOutcomes.answered = 0;
  tracePublicOutcomes.unsupportedVertex = 0;
  metricCells.count = 0;
}

export interface Fixture {
  id: string;
  scene: Scene;
  points: Pt[];
  faces: V3[][];
  grid: Pt[];
}

const THIRD = radFromRat(rat(1n, 3n));

/**
 * A refusal without its closing «Выберите … метод.»: `traceConstruction` words it for every method
 * the kind has, `solve` only for those that answer these data.
 */
const withoutAdvice = (error: string): string => error.replace(/\s*(Выберите|Другой метод)[^.]*\.$/, '');

/** Every method other than the traces that answers the section (the ones a refusal may send the teacher to). */
function answeringOthers(data: SolveInput): string[] {
  return (['synthetic', 'coordinate'] as const).filter((method) => solve('section', { ...data, method }).ok);
}

/** The face construction ends before coordinates and metric derivations begin. */
export function constructionSteps(steps: readonly SolutionStep[]): SolutionStep[] {
  const close = steps.findIndex((step) => step.id === 'traces-close');
  expect(close, 'the trace construction closes its polygon').toBeGreaterThanOrEqual(0);
  return steps.slice(0, close);
}

/** The figure, its named points and a grid of surface points: vertices, midpoints, thirds and face centres. */
export function fixture(id: string, params: Record<string, string>): Fixture {
  const scene = templateScene(id, params);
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
      const key = [from, to]
        .map((p) => [p.x, p.y, p.z].map(radToPlain).join(','))
        .sort()
        .join('#');
      if (seen.has(key)) continue;
      seen.add(key);
      add(vMid(from, to));
      add(vAdd(from, vScale(vSub(to, from), THIRD)));
    }
    add(vCentroid(face));
  }
  return { id, scene, points, faces, grid };
}

export const FIGURES: [string, Record<string, string>][] = [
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
  ['parallelepiped', { a: '4', b: '3', angle: '60', h: '5', foot: 'mid-AB' }],
  ['parallelepiped', { a: '4', b: '3', angle: '45', h: '5', foot: 'center' }],
  ['general-prism', { a: '6', b: '4', angle: '120', h: '4', foot: 'centroid' }],
  ['parallelogram-pyramid', { a: '6', b: '4', angle: '60', h: '4', foot: 'center' }],
  ['general-triangular-pyramid', { a: '6', b: '4', angle: '90', h: '4', foot: 'circumcenter' }],
];

/** The three chosen points as the solver receives them: scene points keep their names, grid points are called M, N, K. */
function chosen(fixture: Fixture, triple: readonly Pt[]): Pt[] {
  const spare = ['M', 'N', 'K'].filter((name) => !fixture.points.some((point) => plainName(point.name) === name));
  return triple.map((point) => (fixture.points.some((p) => p.id === point.id) ? point : { ...point, name: spare.shift() ?? point.name }));
}

export function input(fixture: Fixture, plane: Pt[]): SolveInput {
  return { scene: fixture.scene, allPoints: fixture.points, faces: fixture.faces, slots: { plane }, targets: {} };
}

/** A figure with midpoints the statement defines (`M` = midpoint of `a b`) and the named points of each field. */
export function statedInput(
  id: string,
  params: Record<string, string>,
  midpoints: [string, string, string][],
  fields: Record<string, string[]>,
): SolveInput {
  let scene = templateScene(id, params);
  const idOf = (name: string): string => scene.points.find((point) => point.name === name)!.id;
  for (const [name, a, b] of midpoints)
    scene = addPoint(scene, { name, role: 'aux', def: { kind: 'midpoint', a: idOf(a), b: idOf(b) } }).scene;
  return assembleSolveInput({ scene, slots: Object.fromEntries(Object.entries(fields).map(([key, names]) => [key, names.map(idOf)])) });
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

/** Every triple of the grid, thinned to a fixed budget to bound the regression run; every all-vertex triple is kept. */
export function* triples(fixture: Fixture, budget: number): Generator<Pt[]> {
  const total = (fixture.grid.length * (fixture.grid.length - 1) * (fixture.grid.length - 2)) / 6;
  const stride = Math.max(1, Math.ceil(total / budget));
  let index = 0;
  for (let i = 0; i < fixture.grid.length; i += 1)
    for (let j = i + 1; j < fixture.grid.length; j += 1)
      for (let k = j + 1; k < fixture.grid.length; k += 1) {
        const triple = [fixture.grid[i], fixture.grid[j], fixture.grid[k]];
        const vertices = triple.every((point) => fixture.points.some((p) => p.id === point.id));
        // Every all-vertex triple is kept.
        if (vertices || index % stride === 0) yield triple;
        index += 1;
      }
}

/**
 * The planes the parallels of a figure are for: through the line of an edge and a grid
 * point, and through two grid points of one face and one of a face parallel to it — found
 * by the faces' exact normals, not by the template reading the method uses.
 */
export function* parallelTriples(fixture: Fixture, budget: number): Generator<Pt[]> {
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
      for (let i = 0; i < onFace[x].length; i += 1)
        for (let j = i + 1; j < onFace[x].length; j += 1) for (const far of onFace[y]) cells.push([onFace[x][i], onFace[x][j], far]);
    }
  }
  const stride = Math.max(1, Math.ceil(cells.length / budget));
  for (let index = 0; index < cells.length; index += stride) yield cells[index];
}

export interface Outcomes {
  built: number;
  noStart: number;
  stuck: number;
  contact: number;
}

/** The default route draws a trace in a diagonal section. */
export const viaSection = (construction: Extract<ReturnType<typeof traceConstruction>, { ok: true }>): boolean =>
  construction.code.kind === 'traces' && construction.code.sections.length > 0;

/**
 * What every built construction must satisfy, whatever gave its plane: the exact section's
 * polygon, steps that are steps, points exactly where the steps say, one set of letters,
 * every parallel trace exactly parallel to the line its title names, and the coordinate
 * argument's answer.
 */
export function checkConstruction(
  fig: Fixture,
  where: string,
  construction: Extract<ReturnType<typeof traceConstruction>, { ok: true }>,
  data: SolveInput,
  alpha: Plane,
  polygon: V3[],
  plane: Pt[],
  metric = true,
): { traced: ReturnType<typeof solve>; coordinate: ReturnType<typeof solve> } | null {
  // The same polygon as the exact section: same vertex set, exact equality, any order.
  expect(construction.polygon.length, where).toBe(polygon.length);
  for (const corner of polygon)
    expect(
      construction.polygon.some((p) => vEq(p, corner)),
      `${where}: corner missing`,
    ).toBe(true);
  const closing = construction.steps.at(-1)!;
  const drawn = closing.cues.find((cue) => cue.kind === 'polygon');
  expect(
    drawn &&
      drawn.kind === 'polygon' &&
      drawn.points.length === polygon.length &&
      polygon.every((corner) => drawn.points.some((p) => vEq(p, corner))),
    where,
  ).toBe(true);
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
  const sideLabels = sideSteps.flatMap((step) =>
    step.cues.flatMap((cue) => (cue.kind === 'segment' && cue.color === 'result' && cue.label ? [cue] : [])),
  );
  for (const [index, cue] of sideLabels.entries()) {
    const twin = sideLabels
      .slice(index + 1)
      .find(
        (other) =>
          other.kind === 'segment' &&
          cue.kind === 'segment' &&
          ((vEq(other.from, cue.from) && vEq(other.to, cue.to)) || (vEq(other.from, cue.to) && vEq(other.to, cue.from))),
      );
    expect(twin, `${where}: side drawn twice`).toBeUndefined();
  }
  // A parallel trace names the line it is parallel to and the theorem that makes it so.
  for (const step of sideSteps.filter((candidate) => candidate.title.includes(' параллелен '))) {
    expect(step.note, `${where}: ${step.title}`).toMatch(/параллельн/);
    expect(
      step.cues.some((cue) => cue.kind === 'segment' && cue.color === 'b'),
      `${where}: ${step.title}`,
    ).toBe(true);
    expect(
      step.lines.some((line) => line.includes('\\parallel')),
      `${where}: ${step.title}`,
    ).toBe(true);
  }
  // Every point the construction found lies exactly on α and on the line of the edge it was found on.
  for (const point of construction.built) {
    expect(radIsZero(vDot(alpha.normal, vSub(point.at, alpha.point))), `${where}: ${point.label.display} off the plane`).toBe(true);
    expect(
      vIsZero(vCross(vSub(point.at, point.edge[0]), vSub(point.edge[1], point.edge[0]))),
      `${where}: ${point.label.display} off its edge line`,
    ).toBe(true);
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
  // Every admitted metric answer agrees exactly; an unsupported vertex proof has a distinct reason.
  // The two metric solves are the cost of a cell, so a sweep may run them on a share of its cells
  // (`metric = false`) and keep the exactness of the construction above on every cell.
  let metricSolves: { traced: ReturnType<typeof solve>; coordinate: ReturnType<typeof solve> } | null = null;
  if (metric) {
    const traced = solve('section', { ...data, method: 'traces' });
    const coordinate = solve('section', { ...data, method: 'coordinate' });
    metricSolves = { traced, coordinate };
    if (!traced.ok) {
      expect(refusalKind(traced.error), `${where}: ${traced.error}`).not.toBeNull();
      if (refusalKind(traced.error) === 'vertex')
        expect(
          construction.routes.every((route) => withVertexProofs(data, route) === null),
          `${where}: a justified route is available`,
        ).toBe(true);
      tracePublicOutcomes.unsupportedVertex += 1;
    } else tracePublicOutcomes.answered += 1;
    expect(coordinate.ok, where).toBe(true);
    if (traced.ok && coordinate.ok) {
      expect(traced.solution.answerTex, where).toBe(coordinate.solution.answerTex);
      expect(traced.solution.method).toBe('traces');
      expect(traced.solution.answerTex, where).toMatch(/^S = /);
    }
  }
  for (const route of construction.routes) checkRoute(`${where} ${route.label}`, route, construction, data, alpha, polygon, plane);
  return metricSolves;
}

/**
 * What every route of a construction satisfies, the default one included: it closes on the
 * exact polygon, every point it found lies on α and on its line, and every trace its title
 * calls parallel is drawn exactly parallel to the line named.
 */
function checkRoute(
  where: string,
  route: TraceRoute,
  construction: Extract<ReturnType<typeof traceConstruction>, { ok: true }>,
  data: SolveInput,
  alpha: Plane,
  polygon: V3[],
  plane: Pt[],
): void {
  const closing = route.steps.at(-1)!.cues.find((cue) => cue.kind === 'polygon');
  expect(
    closing &&
      closing.kind === 'polygon' &&
      closing.points.length === polygon.length &&
      polygon.every((corner) => closing.points.some((p) => vEq(p, corner))),
    where,
  ).toBe(true);
  for (const point of route.built) {
    expect(radIsZero(vDot(alpha.normal, vSub(point.at, alpha.point))), `${where}: ${point.label.display} off the plane`).toBe(true);
    expect(
      vIsZero(vCross(vSub(point.at, point.edge[0]), vSub(point.edge[1], point.edge[0]))),
      `${where}: ${point.label.display} off its line`,
    ).toBe(true);
    checkHow(`${where}: ${point.label.display}`, point.at, point.how);
  }
  for (const step of route.steps) {
    expect((step.note ?? '').length, `${where}: ${step.title}`).toBeLessThanOrEqual(NOTE_BUDGET);
    for (const line of step.lines) expect(line, where).not.toMatch(/[А-Яа-яЁё]/);
  }
  expect(new Set(route.steps.map((step) => step.id)).size, where).toBe(route.steps.length);
  // A parallel trace is drawn exactly parallel to the line its title names — the side it
  // gives, or on a face plane the section does not cross, the dashed line it is drawn as.
  const named = new Map<string, V3>();
  for (const point of [...(data.allPoints ?? []), ...plane]) named.set(displayName(point.name), point.position);
  construction.labels.forEach((label, index) => named.set(label.display, construction.polygon[index]));
  for (const point of route.built) named.set(point.label.display, point.at);
  for (const step of route.steps) {
    const title = /параллелен (.+)$/.exec(step.title);
    if (!title) continue;
    const reference = title[1];
    const split = [...Array(reference.length).keys()]
      .slice(1)
      .map((cut) => [reference.slice(0, cut), reference.slice(cut)])
      .find(([p, q]) => named.has(p) && named.has(q));
    expect(split, `${where}: ${step.title} names no line`).toBeDefined();
    if (!split) continue;
    const along = vSub(named.get(split[1])!, named.get(split[0])!);
    // A trace that is no side of the section — on a face plane the section misses, or in a diagonal section — is drawn dashed.
    const dashed = step.title.startsWith('След на плоскости') || step.title.startsWith('След на диагональном сечении');
    const trace = step.cues.find(
      (cue) => cue.kind === 'segment' && (dashed ? cue.color === 'a' && cue.dashed : cue.color === 'result' && cue.label !== undefined),
    );
    expect(
      trace && trace.kind === 'segment' && vIsZero(vCross(vSub(trace.to, trace.from), along)),
      `${where}: ${step.title} is not drawn parallel to ${reference}`,
    ).toBe(true);
  }
}

/**
 * A point's provenance, as the planar ratio engine will take it, holds exactly: it lies on the
 * line it was cut on, on the trace through its known points or along its parallel, and in the
 * plane that trace was drawn in.
 */
export function checkHow(where: string, at: V3, how: PointHow): void {
  const onLine = (p: V3, q: V3) => vIsZero(vCross(vSub(at, p), vSub(q, p)));
  if (how.kind === 'vertex') return;
  expect(onLine(how.on[0].position, how.on[1].position), `${where}: off the line it was cut on`).toBe(true);
  if (how.kind === 'given') {
    expect(
      vEq(vAdd(how.on[0].position, vScale(vSub(how.on[1].position, how.on[0].position), how.share)), at),
      `${where}: not at its share`,
    ).toBe(true);
    return;
  }
  const corners = how.carrier.points.map((point) => point.position);
  const carrierPlane = planeFromPoints(corners[0], corners[1], corners[2])!;
  const inCarrier = (p: V3) => radIsZero(vDot(carrierPlane.normal, vSub(p, carrierPlane.point)));
  expect(inCarrier(at) && inCarrier(how.on[0].position) && inCarrier(how.on[1].position), `${where}: off its carrier`).toBe(true);
  if (how.kind === 'join') {
    expect(onLine(how.through[0].position, how.through[1].position), `${where}: off its trace`).toBe(true);
  } else {
    expect(
      vIsZero(vCross(vSub(at, how.through.position), vSub(how.along[1].position, how.along[0].position))),
      `${where}: not along its parallel`,
    ).toBe(true);
  }
}

/**
 * One cell of a sweep: the construction equals the exact section, or it refuses with the
 * true one of its reasons. Returns whether it was built.
 */
export function checkCell(fig: Fixture, label: string, triple: Pt[], outcomes: Outcomes): boolean {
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
  const pairShares =
    shareFace(fig, plane[0].position, plane[1].position) ||
    shareFace(fig, plane[0].position, plane[2].position) ||
    shareFace(fig, plane[1].position, plane[2].position);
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
    if (!refused.ok) {
      expect(withoutAdvice(refused.error), where).toBe(withoutAdvice(wordRefusal(construction.error, null)));
      // The advice names the methods that answer these data and no other.
      const advice = refused.error.slice(withoutAdvice(refused.error).length);
      expect(advice.includes('геометрический'), where).toBe(answeringOthers(data).includes('synthetic'));
      expect(advice.includes('координатно-векторный'), where).toBe(answeringOthers(data).includes('coordinate'));
    }
    return false;
  }
  outcomes.built += 1;
  // Without a pair in one face, the start is a diagonal section's trace.
  expect(pairShares || viaSection(construction), `${where}: built without a pair in one face`).toBe(true);
  // The metric solves and the tail of the explanation run on every twelfth built cell in the default tier; with `DEEP=1` the metric
  // solves run on every cell and the tail on every fourth.
  const metric = DEEP || outcomes.built % TAIL_EVERY === 0;
  const solves = checkConstruction(fig, where, construction, data, alpha, cut.section.polygon, plane, metric);
  if (solves) {
    metricCells.count += 1;
    if (outcomes.built % TAIL_EVERY === 0) checkTail(where, data, solves.traced, solves.coordinate);
  }
  return true;
}

/**
 * What the trace method adds after its construction is the metric part and no more: the same
 * exact area as the coordinate argument, with only the retained coordinate and area
 * derivations and none of the bookkeeping the construction has already done (the
 * signs of every vertex, the edges lying in the plane, the corners that were given).
 */
function checkTail(where: string, data: SolveInput, traced: ReturnType<typeof solve>, coordinate: ReturnType<typeof solve>): void {
  expect(coordinate.ok, where).toBe(true);
  if (!coordinate.ok) return;
  if (!traced.ok) {
    expect(refusalKind(traced.error), `${where}: ${traced.error}`).not.toBeNull();
    const construction = traceConstruction(data);
    expect(construction.ok, where).toBe(true);
    if (construction.ok && refusalKind(traced.error) === 'vertex')
      expect(
        construction.routes.every((route) => withVertexProofs(data, route) === null),
        where,
      ).toBe(true);
    return;
  }
  expect(traced.solution.answerTex, where).toBe(coordinate.solution.answerTex);
  const ids = traced.solution.steps.map((step) => step.id);
  expect(new Set(ids).size, `${where}: one id per step`).toBe(ids.length);
  for (const id of ids)
    expect(id, where).not.toMatch(/section-(signs|on-plane|polygon|given-corners|intersection-rule|edge-)|area-triangle/);
  for (const step of traced.solution.steps) {
    expect(step.cues.length, `${where}: ${step.id} draws nothing`).toBeGreaterThan(0);
    expect((step.note ?? '').length, `${where}: ${step.id} note`).toBeGreaterThan(0);
    expect(step.note!.length, `${where}: ${step.id} note over budget`).toBeLessThanOrEqual(NOTE_BUDGET);
  }
  const frame = ids.findIndex((id) => id.startsWith('traces-coordinate'));
  if (frame >= 0) {
    // A native face retains its frame, vertex coordinates, vector area and norm.
    // The coordinate adapter can put the last two calculations in one paragraph.
    const bound = ids.includes('traces-face') ? 4 : coordinate.solution.steps.length - 2;
    expect(ids.length - frame, `${where}: retained metric tail ${ids.slice(frame).join(', ')}`).toBeLessThanOrEqual(bound);
  }
  // A corner found inside an edge is read from the plane once, in one step, however many there are.
  expect(ids.filter((id) => id === 'traces-section-corners').length, where).toBeLessThanOrEqual(1);
}

/** The figure's own name in a test title, e.g. `cube(4)`. */
export const figureLabel = (id: string, params: Record<string, string>): string => `${id}(${Object.values(params).join(',')})`;

/**
 * The planes given by parallelism a figure's grid offers, capped deterministically: through
 * two grid points parallel to a line between vertices, through one grid point parallel to
 * two such lines, and through one grid point parallel to a face or to the plane of three
 * vertices. The resolution decides which of them fix a plane; the sweep takes those.
 */
export function* parallelPlanes(fig: Fixture, budget: number, only: PlaneForm): Generator<{ refs: Pt[]; form: PlaneForm }> {
  const vertices = fig.points;
  const lines: [Pt, Pt][] = [];
  for (let i = 0; i < vertices.length; i += 1) for (let j = i + 1; j < vertices.length; j += 1) lines.push([vertices[i], vertices[j]]);
  const faceRefs = fig.faces.map((face) => face.map((at) => vertices.find((point) => vEq(point.position, at))!));
  const triples: Pt[][] = [];
  for (let i = 0; i < vertices.length; i += 1)
    for (let j = i + 1; j < vertices.length; j += 1)
      for (let k = j + 1; k < vertices.length; k += 1) {
        if (planeFromPoints(vertices[i].position, vertices[j].position, vertices[k].position))
          triples.push([vertices[i], vertices[j], vertices[k]]);
      }
  const take = function* <T>(cells: T[], cap: number): Generator<T> {
    // A prime stride walks the whole enumeration rather than its first rows.
    const stride =
      [
        1, 2, 3, 5, 7, 11, 13, 17, 19, 23, 29, 31, 37, 41, 43, 47, 53, 59, 61, 67, 71, 73, 79, 83, 89, 97, 101, 103, 107, 109, 113, 127,
        131, 137, 139, 149, 151, 157, 163, 167, 173, 179, 181, 191, 193, 197, 199,
      ].find((p) => p * cap >= cells.length) ?? Math.ceil(cells.length / cap);
    for (let index = 0; index < cells.length; index += stride) yield cells[index];
  };
  const grid = fig.grid;
  const oneLine: { refs: Pt[]; form: PlaneForm }[] = [];
  for (let i = 0; i < grid.length; i += 1)
    for (let j = i + 1; j < grid.length; j += 1)
      for (const [a, b] of lines) oneLine.push({ refs: [grid[i], grid[j], a, b], form: 'parallel-line' });
  const twoLines: { refs: Pt[]; form: PlaneForm }[] = [];
  for (const point of grid)
    for (let i = 0; i < lines.length; i += 1)
      for (let j = i + 1; j < lines.length; j += 1) twoLines.push({ refs: [point, ...lines[i], ...lines[j]], form: 'parallel-lines' });
  const byPlane: { refs: Pt[]; form: PlaneForm }[] = [];
  for (const point of grid)
    for (const plane of [...faceRefs, ...triples]) byPlane.push({ refs: [point, ...plane], form: 'parallel-plane' });
  if (only === 'parallel-line') yield* take(oneLine, budget);
  if (only === 'parallel-lines') yield* take(twoLines, budget);
  if (only === 'parallel-plane') yield* take(byPlane, budget);
}

interface ParallelOutcomes extends Outcomes {
  face: number;
  faceArgued: number;
  unresolved: number;
}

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
  const refs = cell.refs.map((point, index) =>
    index < through && !fig.points.some((p) => p.id === point.id) ? { ...point, name: spare.shift()! } : point,
  );
  const byId = new Map([...fig.points, ...refs].map((point) => [point.id, point]));
  const plane = givenPlane({ refs: refs.map((point) => point.id), form: cell.form }, byId);
  const where = `${label} ${cell.form} ${refs.map((point) => point.name).join(',')}`;
  if (typeof plane === 'string') {
    outcomes.unresolved += 1;
    return false;
  }
  const cut = crossSection(fig.faces, plane.plane);
  if (!cut.ok) return false;
  const allPoints = [...byId.values()];
  const data: SolveInput = {
    scene: fig.scene,
    allPoints,
    faces: fig.faces,
    slots: { plane: plane.through },
    planes: { plane },
    targets: {},
  };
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
      expect(
        plane.form === 'parallel-plane' &&
          fig.faces.some((face) =>
            plane.parallelTo!.every((ref) =>
              radIsZero(vDot(planeFromPoints(face[0], face[1], face[2])!.normal, vSub(ref.position, face[0]))),
            ),
          ),
        `${where}: refused a face it could argue`,
      ).toBe(false);
      return false;
    }
    expect(
      construction.steps.map((step) => step.title),
      where,
    ).toEqual([expect.stringMatching(/^Плоскость совпадает с плоскостью грани /)]);
    expect(construction.polygon.length, where).toBe(cut.section.polygon.length);
    for (const corner of cut.section.polygon)
      expect(
        construction.polygon.some((p) => vEq(p, corner)),
        where,
      ).toBe(true);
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
  const parallelToFace = fig.faces.some(
    (face) => holding(face) && premises.some(([a, b]) => radIsZero(vDot(planeOf(face).normal, vSub(b, a)))),
  );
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
    if (!refused.ok) expect(refused.error).toBe(wordRefusal(construction.error, null));
    return false;
  }
  outcomes.built += 1;
  expect(pairShares || premiseInFace || parallelToFace || viaSection(construction), `${where}: built without a start`).toBe(true);
  checkConstruction(fig, where, construction, data, plane.plane, cut.section.polygon, plane.through);
  return true;
}

/**
 * The planes a diagonal section is for: through two points of edges, at a third, a half or two
 * thirds of each, parallel to a diagonal of the figure — a space diagonal, which no face holds,
 * or a diagonal of a face. The cells are taken with a prime stride through the whole
 * enumeration, so that every edge pair and every diagonal is visited on some figure.
 */
export function* diagonalPlanes(fig: Fixture, kind: 'space' | 'face', budget: number): Generator<{ refs: Pt[]; form: PlaneForm }> {
  const vertices = fig.points;
  const faceOfBoth = (p: V3, q: V3) => fig.faces.some((face) => face.some((v) => vEq(v, p)) && face.some((v) => vEq(v, q)));
  const edges: [Pt, Pt][] = [];
  const diagonals: [Pt, Pt][] = [];
  for (let i = 0; i < vertices.length; i += 1) {
    for (let j = i + 1; j < vertices.length; j += 1) {
      const [p, q] = [vertices[i], vertices[j]];
      const isEdge = fig.faces.some((face) =>
        face.some(
          (v, k) =>
            (vEq(v, p.position) && vEq(face[(k + 1) % face.length], q.position)) ||
            (vEq(v, q.position) && vEq(face[(k + 1) % face.length], p.position)),
        ),
      );
      if (isEdge) edges.push([p, q]);
      else if ((kind === 'face') === faceOfBoth(p.position, q.position)) diagonals.push([p, q]);
    }
  }
  const shares = [radFromRat(rat(1n, 3n)), radFromRat(rat(1n, 2n)), radFromRat(rat(2n, 3n))];
  const cells: { refs: Pt[]; form: PlaneForm }[] = [];
  for (let i = 0; i < edges.length; i += 1) {
    for (let j = i + 1; j < edges.length; j += 1) {
      for (const [si, first] of shares.entries()) {
        for (const [sj, second] of shares.entries()) {
          const [a, b] = edges[i];
          const [c, d] = edges[j];
          const m: Pt = { id: `diag-m-${i}-${si}`, name: 'M', position: vAdd(a.position, vScale(vSub(b.position, a.position), first)) };
          const n: Pt = { id: `diag-n-${j}-${sj}`, name: 'N', position: vAdd(c.position, vScale(vSub(d.position, c.position), second)) };
          for (const [p, q] of diagonals) cells.push({ refs: [m, n, p, q], form: 'parallel-line' });
        }
      }
    }
  }
  const primes = [
    7, 11, 13, 17, 19, 23, 29, 31, 37, 41, 43, 47, 53, 59, 61, 67, 71, 73, 79, 83, 89, 97, 101, 103, 107, 109, 113, 127, 131, 137, 139, 149,
    151, 157, 163, 167, 173, 179, 181, 191, 193, 197, 199, 211, 223, 227, 229, 233,
  ];
  const stride = primes.find((prime) => prime * budget >= cells.length) ?? Math.ceil(cells.length / budget);
  for (let index = 0; index < cells.length; index += stride) yield cells[index];
}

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

/**
 * The sweep over the grid of figures and point triples, in `parts` shares of the figures (alternate ones), one test file
 * for each, so that the files of the full run go to different workers. The lower bounds of the aggregate check
 * are scaled by the share of the figures the file walks.
 */
export function defineGridSweep(part: number, parts: number): void {
  const figures = FIGURES.filter((_, index) => index % parts === part);
  const share = figures.length / FIGURES.length;
  // Solver work has one normal test budget per cell, with the shared setup yielding between tests.
  // The aggregate checks run last, after every retained triple has been checked.
  describe('the trace method over a grid of figures and point triples', () => {
    beforeAll(resetTracePublicOutcomes);
    const outcomes: Outcomes = { built: 0, noStart: 0, stuck: 0, contact: 0 };
    const perFigure = new Map<string, number>();

    // The triple budget is 110 in the default tier and 260 with `DEEP=1`; the three parts keep their order.
    const HALVES = 3;
    for (const [id, params] of figures) {
      const label = figureLabel(id, params);
      const fig = fixture(id, params);
      const allCells = [...triples(fig, sweepSize(110, 260))].map((triple, index) => ({ triple, index }));
      for (let half = 0; half < HALVES; half += 1) {
        const cells = allCells.filter(({ index }) => index % HALVES === half);
        it.each(cells)(
          `builds exactly the section or refuses with the true reason, on ${label}, part ${half + 1} of ${HALVES}, cell $index`,
          ({ triple }) => {
            const built = checkCell(fig, label, triple, outcomes) ? 1 : 0;
            perFigure.set(label, (perFigure.get(label) ?? 0) + built);
          },
        );
      }
    }

    it('reaches every outcome a polygon can lead to, on every figure', () => {
      // The properties above are not vacuous: every figure has constructions, and every
      // outcome a polygon can lead to occurs. A contact cannot: three surface points of a
      // convex polyhedron in one supporting plane lie on the touched edge and are collinear,
      // so contacts are refused in the task-book test below instead.
      expect(perFigure.size).toBe(figures.length);
      for (const [label, built] of perFigure) expect(built, label).toBeGreaterThan(0);
      expect(outcomes.built).toBeGreaterThan(Math.round(sweepSize(80, 200) * share));
      expect(outcomes.noStart).toBeGreaterThan(Math.round(sweepSize(8, 20) * share));
      expect(outcomes.stuck).toBeGreaterThan(Math.round(sweepSize(8, 20) * share));
      expect(outcomes.contact).toBe(0);
    });
  });
}

/** The sweep over planes given by parallelism, in `parts` shares of the figures (alternate ones), as `defineGridSweep`. */
export function defineGivenPlaneSweep(part: number, parts: number): void {
  const figures = PARALLEL_FIGURES.filter((_, index) => index % parts === part);
  const share = figures.length / PARALLEL_FIGURES.length;
  describe('the trace method over planes given by parallelism', () => {
    beforeAll(resetTracePublicOutcomes);
    const outcomes: ParallelOutcomes = { built: 0, noStart: 0, stuck: 0, contact: 0, face: 0, faceArgued: 0, unresolved: 0 };
    const perFigure = new Map<string, number>();
    // One test per figure and form, for the reason the sweeps above give; two halves each.
    const HALVES_PLANES = 2;
    for (const [id, params] of figures) {
      const label = figureLabel(id, params);
      for (const form of ['parallel-line', 'parallel-lines', 'parallel-plane'] as const) {
        for (let half = 0; half < HALVES_PLANES; half += 1) {
          it(`builds exactly the section or refuses with the true reason, over the planes ${form} on ${label}, half ${half + 1} of ${HALVES_PLANES}`, () => {
            const fig = fixture(id, params);
            let built = 0;
            let index = 0;
            for (const cell of parallelPlanes(fig, sweepSize(80, 200), form))
              if (index++ % HALVES_PLANES === half && checkParallelCell(fig, label, cell, outcomes)) built += 1;
            perFigure.set(label, (perFigure.get(label) ?? 0) + built);
          }, 240000);
        }
      }
    }

    it('builds on every figure and reaches every refusal', () => {
      expect(perFigure.size).toBe(figures.length);
      for (const [label, built] of perFigure) expect(built, label).toBeGreaterThan(sweepSize(8, 20));
      expect(outcomes.built).toBeGreaterThan(Math.round(sweepSize(240, 600) * share));
      expect(outcomes.noStart).toBeGreaterThan(Math.round(sweepSize(8, 20) * share));
      // The stuck starts and the planes argued by a face come from a few figures (the prisms n=3 and n=6 of the first share); the other shares do not look for them.
      if (part === 0) {
        expect(outcomes.stuck).toBeGreaterThan(Math.round(sweepSize(8, 20) * share));
        expect(outcomes.faceArgued).toBeGreaterThan(Math.round(sweepSize(8, 20) * share));
      }
    });
  });
}
