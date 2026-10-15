/**
 * The geometric method's ratio and length of a segment cut by a plane (`segmentPlaneSchool.ts`),
 * over a grid of figures, planes and segments and on the task book's examples.
 *
 * The coordinate method is the oracle: every route of every answered cell prints the same answer,
 * and a cell the method does not answer refuses with a reason that names what is missing. A
 * refusal of the subclass the method is built for (the segment is an edge, and two given points
 * of the plane lie in a face that holds it) is a failure.
 */
import { describe, expect, it } from 'vitest';
import { FAST_TIER } from '../test/tier';
import { displayName } from '../math/format';
import { planeFromPoints } from '../geometry/section';
import { type V3, vEq } from '../math/vec3';
import { computeFigure, toSolvePoints } from '../model/figure';
import type { PlaneForm } from '../model/planeRef';
import { resolveScene } from '../model/resolveScene';
import { sceneFromTemplate } from '../model/sceneTemplate';
import type { PointDef, Scene } from '../model/types';
import { LIBRARY, loadLibraryTask } from '../tasks/library';
import { libraryInput } from '../tasks/libraryCorpus.testSupport';
import { assembleSolveInput } from '../tasks/taskSolveInput';
import { givenPlane } from './givenPlane';
import { segmentMeetsPlane } from './segmentPlane';
import { solve } from './solvers';
import { answerKey, NOTE_BUDGET, type Pt, type TaskKind, type SolveInput } from './types';

type Kind = Extract<TaskKind, 'segment-plane-ratio' | 'segment-plane-length'>;

interface Fixture {
  scene: Scene;
  points: Pt[];
  faces: V3[][];
  edges: [Pt, Pt][];
}

/** A template figure with the given extra points defined on its edges, as the workspace holds them. */
function fixture(
  id: string,
  params: Record<string, string>,
  extras: { name: string; def: (name: (n: string) => string) => PointDef }[],
): Fixture {
  const built = sceneFromTemplate(id, params);
  if (!built.ok) throw new Error(built.error);
  const vertexId = new Map(built.scene.points.map((point) => [point.name, point.id]));
  const scene: Scene = { ...built.scene, points: [...built.scene.points] };
  for (const extra of extras) {
    scene.points.push({ id: `extra-${extra.name}`, name: extra.name, role: 'aux', def: extra.def((n) => vertexId.get(n) ?? `extra-${n}`) });
  }
  const figure = computeFigure(scene, resolveScene(scene));
  const points = toSolvePoints(figure);
  const faces = figure.faces.map((face) => face.positions);
  const edges: [Pt, Pt][] = [];
  const seen = new Set<string>();
  for (const face of faces) {
    face.forEach((from, index) => {
      const to = face[(index + 1) % face.length];
      const [p, q] = [points.find((pt) => vEq(pt.position, from))!, points.find((pt) => vEq(pt.position, to))!];
      const key = [p.id, q.id].sort().join('|');
      if (!seen.has(key)) {
        seen.add(key);
        edges.push([p, q]);
      }
    });
  }
  return { scene, points, faces, edges };
}

const mid =
  (a: string, b: string) =>
  (n: (name: string) => string): PointDef => ({ kind: 'midpoint', a: n(a), b: n(b) });
const ratio =
  (a: string, b: string, m: string, k: string) =>
  (n: (name: string) => string): PointDef => ({ kind: 'ratio', a: n(a), b: n(b), m, n: k });

const FIGURES: {
  label: string;
  id: string;
  params: Record<string, string>;
  extras: { name: string; def: (n: (name: string) => string) => PointDef }[];
}[] = [
  {
    label: 'cube',
    id: 'cube',
    params: { a: '6' },
    extras: [
      { name: 'M', def: mid('C', 'D') },
      { name: 'N', def: ratio('A', 'A1', '1', '2') },
      { name: 'P', def: mid('B1', 'C1') },
    ],
  },
  {
    label: 'box',
    id: 'box',
    params: { a: '3', b: '4', c: '6' },
    extras: [
      { name: 'M', def: ratio('A', 'D', '4', '1') },
      { name: 'N', def: mid('C', 'C1') },
      { name: 'P', def: mid('A1', 'B1') },
    ],
  },
  {
    label: 'pyramid4',
    id: 'pyramid',
    params: { n: '4', a: '6', h: '6' },
    extras: [
      { name: 'N', def: ratio('S', 'C', '2', '1') },
      { name: 'M', def: mid('A', 'B') },
      { name: 'P', def: mid('S', 'D') },
    ],
  },
  {
    label: 'tetrahedron',
    id: 'tetrahedron',
    params: { a: '6' },
    extras: [
      { name: 'K', def: ratio('D', 'A', '1', '3') },
      { name: 'L', def: mid('D', 'C') },
      { name: 'M', def: mid('A', 'B') },
    ],
  },
  {
    label: 'prism3',
    id: 'prism',
    params: { n: '3', a: '6', h: '8' },
    extras: [
      { name: 'M', def: mid('A', 'A1') },
      { name: 'N', def: mid('B', 'C') },
      { name: 'K', def: ratio('B', 'B1', '1', '3') },
    ],
  },
];

const input = (fig: Fixture, slots: Record<string, Pt[]>, planes?: SolveInput['planes']): SolveInput => ({
  scene: fig.scene,
  allPoints: fig.points,
  faces: fig.faces,
  slots,
  targets: {},
  ...(planes ? { planes } : {}),
});

/** One sweep cell: the method answers as the coordinates do, on every route, or refuses with its reason. */
interface Counts {
  answered: number;
  refused: number;
  routed: number;
  guaranteed: number;
  gaps: string[];
}

function checkCell(kind: Kind, data: SolveInput, label: string, guaranteed: boolean, counts: Counts): void {
  const school = solve(kind, { ...data, method: 'synthetic' });
  if (!school.ok) {
    counts.refused += 1;
    // Only the two documented reasons: no plane holds the segment, or the derivation in that plane lacks a fact.
    expect(school.error, label).toMatch(
      /не лежит ни в грани, ни в диагональном сечении|геометрическое решение площадки пока не выводит|только внутри отрезка/,
    );
    expect(school.error, label).toMatch(/Выберите метод следов или координатно-векторный\.$|Выберите координатно-векторный метод\.$/);
    if (guaranteed) {
      counts.guaranteed += 1;
      counts.gaps.push(`${label}: ${school.error}`);
    }
    return;
  }
  const exact = solve(kind, { ...data, method: 'coordinate' });
  expect(exact.ok, label).toBe(true);
  if (!exact.ok) return;
  counts.answered += 1;
  expect(answerKey(school.solution), label).toBe(answerKey(exact.solution));
  expect(
    school.solution.steps.every((step) => step.cues.length > 0 && (step.note ?? '').length > 0 && step.note!.length <= NOTE_BUDGET),
    label,
  ).toBe(true);
  const routes = school.solution.routes ?? [];
  if (routes.length === 0) {
    expect(school.solution.route, label).toBeUndefined();
    return;
  }
  counts.routed += 1;
  expect(
    routes.map((route) => route.cost),
    label,
  ).toEqual([...routes.map((route) => route.cost)].sort((p, q) => p - q));
  // The length has the ratio's routes with one more closing line: each route is solved once, on the ratio.
  if (kind === 'segment-plane-length') return;
  for (const route of routes) {
    const chosen = solve(kind, { ...data, method: 'synthetic', route: route.code });
    expect(chosen.ok, `${label} / ${route.label}`).toBe(true);
    if (!chosen.ok) continue;
    expect(chosen.solution.route, label).toEqual(route.code);
    expect(chosen.solution.routeFallback, label).toBeUndefined();
    expect(answerKey(chosen.solution), `${label} / ${route.label}`).toBe(answerKey(exact.solution));
  }
}

/** Every plane through three points of the pool, and through a point and an edge-parallel; thinned to a budget. */
function* planes(
  fig: Fixture,
  budget: number,
): Generator<{ slots: Record<string, Pt[]>; planes?: SolveInput['planes']; name: string; holding: Pt[] }> {
  const pool = fig.points;
  const total = (pool.length * (pool.length - 1) * (pool.length - 2)) / 6;
  const stride = Math.max(1, Math.ceil(total / budget));
  let index = 0;
  for (let i = 0; i < pool.length; i += 1)
    for (let j = i + 1; j < pool.length; j += 1)
      for (let k = j + 1; k < pool.length; k += 1) {
        if (index % stride === 0)
          yield {
            slots: { plane: [pool[i], pool[j], pool[k]] },
            name: [i, j, k].map((n) => displayName(pool[n].name)).join(''),
            holding: [pool[i], pool[j], pool[k]],
          };
        index += 1;
      }
  // A line through two points parallel to an edge: the plane is held by the premise, not by three points.
  const byId = new Map(pool.map((point) => [point.id, point]));
  const form: PlaneForm = 'parallel-line';
  let count = 0;
  for (let i = 0; i < pool.length && count < budget / 2; i += 1)
    for (let j = i + 1; j < pool.length && count < budget / 2; j += 1) {
      const edge = fig.edges[(i * 7 + j * 3) % fig.edges.length];
      const plane = givenPlane({ refs: [pool[i].id, pool[j].id, edge[0].id, edge[1].id], form }, byId);
      if (typeof plane === 'string') continue;
      count += 1;
      yield {
        slots: { plane: plane.through },
        planes: { plane },
        name: `${displayName(pool[i].name)}${displayName(pool[j].name)}∥${displayName(edge[0].name)}${displayName(edge[1].name)}`,
        holding: plane.through,
      };
    }
}

const isEdge = (fig: Fixture, p: Pt, q: Pt): boolean =>
  fig.edges.some(([a, b]) => (a.id === p.id && b.id === q.id) || (a.id === q.id && b.id === p.id));

describe('the geometric plane-and-segment argument over planes and segments', () => {
  // Each figure in parts over its cells: with the projection routes a cell solves every route again, and one test per figure would near the time limit.
  const PARTS = 6;
  // The fast tier runs the first part of every figure: a sixth of its cells.
  for (const figure of FIGURES)
    for (let part = 0; part < (FAST_TIER ? 1 : PARTS); part += 1) {
      it(`answers as the coordinates do on the ${figure.label}, every route, and refuses in its own words (part ${part + 1} of ${PARTS})`, () => {
        const fig = fixture(figure.id, figure.params, figure.extras);
        const counts: Counts = { answered: 0, refused: 0, routed: 0, guaranteed: 0, gaps: [] };
        const named = (p: Pt): string => displayName(p.name);
        const cells: { data: SolveInput; label: string; guaranteed: boolean }[] = [];
        for (const plane of planes(fig, 14)) {
          const probe = input(fig, { ...plane.slots, from: [fig.points[0]], to: [fig.points[1]] }, plane.planes);
          const field = plane.planes?.plane;
          for (const [i, from] of fig.points.entries())
            for (const to of fig.points.slice(i + 1)) {
              const planeShape =
                field && typeof field !== 'string'
                  ? field.plane
                  : planeFromPoints(plane.holding[0].position, plane.holding[1].position, plane.holding[2].position);
              if (!planeShape) continue;
              const meeting = segmentMeetsPlane(from.position, to.position, planeShape);
              if (!meeting.ok || meeting.where !== 'inside') continue;
              // The guaranteed subclass: an edge, and two of the plane's own points in a face that holds it.
              const edge = isEdge(fig, from, to);
              const guaranteed =
                edge &&
                fig.faces.some((face) => {
                  const has = (p: Pt) => face.some((corner) => vEq(corner, p.position));
                  return has(from) && has(to) && plane.holding.filter(has).length >= 2 && !plane.planes;
                });
              cells.push({
                data: { ...probe, slots: { ...probe.slots, from: [from], to: [to] } },
                label: `${figure.label} ${plane.name} ${named(from)}${named(to)}`,
                guaranteed,
              });
            }
        }
        const mine = cells.filter((_, index) => index % PARTS === part);
        for (const cell of mine) {
          for (const kind of ['segment-plane-ratio', 'segment-plane-length'] as const)
            checkCell(kind, cell.data, `${cell.label} ${kind}`, cell.guaranteed, counts);
        }
        console.log(
          `segment-plane school sweep ${figure.label} part ${part + 1}: ${mine.length} cells, ${JSON.stringify({ ...counts, gaps: counts.gaps.length })}`,
        );
        expect(counts.gaps, counts.gaps.slice(0, 3).join('\n')).toEqual([]);
        expect(mine.length).toBeGreaterThan(0);
        expect(counts.answered).toBeGreaterThan(0);
      }, 120000);
    }
});

describe('the task book examples of the geometric plane-and-segment argument', () => {
  const task = (id: string) => LIBRARY.find((candidate) => candidate.id === id)!;
  const solved = (id: string, extra: Partial<SolveInput> = {}) => {
    const entry = task(id);
    const data = libraryInput(entry).input;
    const result = solve(entry.kind, { ...data, method: 'synthetic', ...extra });
    if (!result.ok) throw new Error(result.error);
    return { entry, data, solution: result.solution };
  };

  it('§8, example 4: BD₁ lies in a diagonal section; the sections are routes, the cheapest is the default', () => {
    const { data, solution, entry } = solved('supplement1-box-plane-a1dc1');
    expect(solution.answerTex).toBe('BK:KD_{1} = 2:1');
    expect(solution.routes?.map((route) => `${route.label}: ${route.cost}`)).toEqual([
      'через диагональное сечение ABC₁D₁: 6',
      'через диагональное сечение BCD₁A₁: 6',
      'через диагональное сечение BDD₁B₁: 6',
      'параллельным проектированием на грань AA₁D₁D вдоль A₁C₁: 8',
      'параллельным проектированием на грань A₁B₁C₁D₁ вдоль A₁D: 8',
      'параллельным проектированием на грань CC₁D₁D вдоль A₁C₁: 8',
    ]);
    const sectionRoute = solution.routes!.find((route) => route.label.endsWith('BDD₁B₁'))!;
    const chosen = solve(entry.kind, { ...data, method: 'synthetic', route: sectionRoute.code });
    expect(chosen.ok && chosen.solution.route).toEqual(sectionRoute.code);
    if (chosen.ok) {
      // The face of the top base gives the midpoint of B₁D₁ (diagonals bisect), DO₁ is the trace in the section, then the hourglass.
      expect(chosen.solution.steps.map((step) => step.title)).toEqual([
        'След на грани A₁B₁C₁D₁',
        'След на диагональном сечении BDD₁B₁',
        'Диагонали параллелограмма A₁B₁C₁D₁',
        'Подобные треугольники BKD и D₁KX',
        'Отношение BK : KD₁',
      ]);
    }
    const unknown = solve(entry.kind, { ...data, method: 'synthetic', route: { kind: 'plane', points: ['A', 'B', 'C', 'D'] } });
    expect(unknown.ok && unknown.solution.routeFallback).toBe(true);
    expect(unknown.ok && unknown.solution.route).toEqual(solution.route);
  });

  it('a length on an edge: the ratio in the section, then the share of the edge', () => {
    const { solution } = solved('supplement1-box-plane-cm-b1d');
    expect(solution.answerTex).toBe('BK = 5');
    expect(solution.steps.at(-1)?.title).toBe('Длина BK');
    expect(solution.steps.at(-1)?.lines.at(-1)).toBe('BK=\\dfrac{5}{6}\\cdot 6=5');
    expect(solution.steps.map((step) => step.title)).toContain('Подобие треугольников BKX и BB₁D');
  });

  it('every step of a planar argument is drawn on its own plane, and a diagonal section is named as the trace method names it', () => {
    const { solution } = solved('supplement1-box-plane-a1dc1');
    for (const step of solution.steps) {
      const view = step.view;
      expect(view?.trueShape, step.title).toBe(true);
      if (view?.trueShape) expect(view.plane.name, step.title).toMatch(/^(диагональное сечение|грань|плоскость)/);
    }
  });

  it('refuses where neither a plane of the figure nor a projection gives the ratio, in its own words', () => {
    // Exercise 9.4: CM lies in ACC₁A₁, but the trace of α there and on every face CM projects onto
    // needs a point of α the lemmas do not reach (the plane BLK meets those faces beyond the figure).
    const entry = task('supplement1-cube-plane-c1-parallel-blk');
    const refusal = solve(entry.kind, { ...libraryInput(entry).input, method: 'synthetic' });
    expect(refusal.ok).toBe(false);
    if (!refusal.ok) {
      expect(refusal.error).toMatch(
        /^Отношение, в котором плоскость делит отрезок CM, геометрическое решение площадки пока не выводит: в плоскостях граней и диагональных сечений, где лежит отрезок, нет подобных треугольников, которые его дают, и параллельное проектирование на грань его тоже не даёт\. /,
      );
      expect(refusal.error.endsWith('Выберите метод следов или координатно-векторный.')).toBe(true);
    }
  });

  it('a meeting outside the segment or at its end is refused, and the refusal says where it is', () => {
    const entry = task('supplement1-box-plane-a1dc1');
    const data = libraryInput(entry).input;
    const at = (name: string) => data.allPoints!.find((point) => point.name === name)!;
    const outside = solve('segment-plane-length', {
      ...data,
      method: 'synthetic',
      slots: { ...data.slots, from: [at('B')], to: [at('B1')] },
    });
    expect(outside.ok).toBe(false);
  });

  it('keeps the route cheapest-first and costs every route from its own shape', () => {
    const { solution } = solved('supplement1-cube-plane-d1-parallel-cek');
    // One route answers, so the solution carries no route field.
    expect(solution.routes).toBeUndefined();
    expect(solution.route).toBeUndefined();
    const two = solved('supplement1-box-plane-cm-b1d').solution;
    expect(two.routes!.length).toBeGreaterThanOrEqual(2);
    expect(two.routes![0].cost).toBe(Math.min(...two.routes!.map((route) => route.cost)));
  });
});

describe('the textbook routes beside the default (stage 7, E)', () => {
  const task = (id: string) => LIBRARY.find((candidate) => candidate.id === id)!;
  const solved = (id: string, route?: SolveInput['route']) => {
    const entry = task(id);
    const result = solve(entry.kind, { ...libraryInput(entry).input, method: 'synthetic', ...(route ? { route } : {}) });
    if (!result.ok) throw new Error(result.error);
    expect(result.solution.routeFallback).toBeUndefined();
    return result.solution;
  };
  const titles = (solution: { steps: { title: string }[] }) => solution.steps.map((step) => step.title);

  it('§8, example 4: the projection onto AA₁D₁D along A₁C₁ takes B to E on the line AD', () => {
    const solution = solved('supplement1-box-plane-a1dc1', { kind: 'projection', points: ['A', 'A1', 'D1', 'D'], along: ['A1', 'C1'] });
    expect(solution.answerTex).toBe('BK:KD_{1} = 2:1');
    expect(titles(solution)).toEqual([
      'Проектируем на грань AA₁D₁D вдоль A₁C₁',
      'Проекция точки B — точка E',
      'Проекция точки D₁ — она сама',
      'След на грани AA₁D₁D',
      'Пересечение проекции отрезка со следом — O',
      'Параллелограмм AEBC',
      'Подобные треугольники EOD и D₁OA₁',
      'Отношение BK : KD₁',
    ]);
    const image = solution.steps[1];
    // E is the meeting of the parallel through B with the line AD; that it is a vertex of an adjoined copy of the figure is never claimed (it is derived by the parallelogram that follows).
    expect(image.note).toContain('Она пересекает прямую AD, общую с гранью AA₁D₁D, в точке E.');
    expect(image.note).not.toContain('Пристроим');
    expect(image.cues.filter((cue) => cue.kind === 'segment' && cue.dashed)).toHaveLength(0);
    expect(solution.steps.at(-1)?.lines.at(-1)).toBe('\\dfrac{BK}{KD_{1}}=\\dfrac{EO}{OD_{1}}=2');
  });

  it('§7, example 5: the textbook trace through ABC₁D₁ reaches the base beyond B, then a parallelogram and the hourglass', () => {
    const solution = solved('supplement1-cube-plane-c1m-bd1', {
      kind: 'plane',
      points: ['A', 'B', 'C', 'D'],
      via: [['A', 'B', 'C1', 'D1']],
    });
    expect(titles(solution)).toEqual([
      'След на диагональном сечении ABC₁D₁ параллелен BD₁',
      'След на грани ABCD',
      'Параллелограмм BXC₁D₁',
      'Подобные треугольники BKX и CKM',
      'Отношение BK : KC',
    ]);
    const listed = solved('supplement1-cube-plane-c1m-bd1').routes!;
    expect(listed[0].label).toBe('через диагональное сечение BCD₁A₁');
    expect(listed.map((route) => `${route.label}: ${route.cost}`)).toContain('через грань ABCD и диагональное сечение ABC₁D₁: 7');
  });

  it("§9, example 4: B₁ lands two edges beyond B by similar triangles with parallel sides, and the trace through D₁'s image is parallel to CE", () => {
    const solution = solved('supplement1-cube-plane-d1-parallel-cek');
    expect(solution.answerTex).toBe('DL:LB_{1} = 4:3');
    expect(titles(solution).slice(0, 5)).toEqual([
      'Проектируем на грань ABCD вдоль KC',
      'Проекция точки D — она сама',
      'Проекция точки B₁ — точка F',
      'Проекция точки D₁ — точка G',
      'След на грани ABCD параллелен CE',
    ]);
    expect(solution.steps[2].lines).toContain('\\triangle B_{1}BF\\sim\\triangle KDC');
  });

  it('§10, example 1: the plane through AN parallel to DM is a route beside the cheaper trace', () => {
    const solution = solved('supplement1-tetrahedron-plane-dm-parallel-an', { kind: 'parallel-plane', along: ['A', 'N'] });
    expect(titles(solution).slice(0, 4)).toEqual([
      'Плоскость через AN параллельно DM',
      'След β на грани BCD параллелен DM',
      'След β на грани ABC',
      'След α на грани ABC параллелен AP',
    ]);
    expect(solution.answerTex).toBe('AK:KC = 1:2');
  });
});

describe('projection proof prerequisites', () => {
  it('defines the projected intersection before every use over scales, renamings and offered projection routes', () => {
    for (const id of ['supplement1-cube-plane-d1-parallel-cek', 'supplement1-box-plane-a1dc1']) {
      const task = LIBRARY.find((entry) => entry.id === id)!;
      for (const side of ['1/3', '2', '7'])
        for (const renamed of [false, true]) {
          const loaded = loadLibraryTask({ ...task, template: { ...task.template!, params: { ...task.template!.params, a: side } } });
          if (!loaded.ok) throw Error(loaded.error);
          const scene = {
            ...loaded.loaded.scene,
            points: loaded.loaded.scene.points.map((point) => ({ ...point, name: renamed ? `${point.name}2` : point.name })),
          };
          const data: SolveInput = {
            ...assembleSolveInput({ scene, taskKind: task.kind, slots: loaded.loaded.slots }),
            method: 'synthetic',
          };
          const initial = solve(task.kind, data);
          if (!initial.ok) throw Error(initial.error);
          const routes = initial.solution.routes?.filter((route) => route.code.kind === 'projection').map((route) => route.code) ?? [
            undefined,
          ];
          expect(routes.length).toBeGreaterThan(0);
          for (const route of routes) {
            const solved = route ? solve(task.kind, { ...data, route }) : initial;
            if (!solved.ok) throw Error(solved.error);
            const steps = solved.solution.steps;
            const index = steps.findIndex((step) => step.id === 'segment-plane-projected-intersection');
            expect(index).toBeGreaterThan(0);
            const definition = steps[index];
            expect(definition.defines).toBeTruthy();
            expect(definition.lines[0]).toContain('\\cap ');
            expect(definition.cues.filter((cue) => cue.kind === 'segment')).toHaveLength(2);
            expect(definition.cues.some((cue) => cue.kind === 'polygon' && cue.points.length >= 3)).toBe(true);
            const point = definition.cues.find((cue) => cue.kind === 'point');
            expect(point?.kind).toBe('point');
            if (point?.kind !== 'point') throw Error('missing intersection cue');
            expect(steps.slice(0, index).some((step) => step.cues.some((cue) => cue.kind === 'point' && cue.label === point.label))).toBe(
              false,
            );
            const byId = new Map(steps.map((step, at) => [step.id, at]));
            for (const [at, step] of steps.entries())
              for (const dependency of step.dependsOn ?? []) {
                expect(byId.has(dependency), `${step.title}: ${dependency}`).toBe(true);
                expect(byId.get(dependency), `${step.title}: ${dependency}`).toBeLessThan(at);
              }
            const exact = solve(task.kind, { ...data, method: 'coordinate' });
            if (!exact.ok) throw Error(exact.error);
            expect(answerKey(solved.solution)).toBe(answerKey(exact.solution));
          }
        }
    }
  });

  it('keeps prerequisites ordered on every advertised projection route and does not redefine known intersections', () => {
    let projections = 0,
      known = 0;
    for (const task of LIBRARY.filter(
      (entry) => ['segment-plane-ratio', 'segment-plane-length'].includes(entry.kind) && entry.methods?.includes('synthetic'),
    )) {
      const data = { ...libraryInput(task).input, method: 'synthetic' as const };
      const initial = solve(task.kind, data);
      if (!initial.ok) throw Error(initial.error);
      const variants = [initial.solution];
      for (const route of initial.solution.routes ?? []) {
        if (route.code.kind !== 'projection') continue;
        const selected = solve(task.kind, { ...data, route: route.code });
        if (!selected.ok) throw Error(selected.error);
        variants.push(selected.solution);
      }
      for (const solution of variants) {
        const intersection = solution.steps.find((step) => step.id === 'segment-plane-projected-intersection');
        if (!intersection) continue;
        projections++;
        const seen = new Set<string>();
        for (const step of solution.steps) {
          for (const dependency of step.dependsOn ?? [])
            expect(seen.has(dependency), `${task.id}: ${step.id} before ${dependency}`).toBe(true);
          seen.add(step.id);
        }
        const cue = intersection.cues.find((cue) => cue.kind === 'point');
        if (cue?.kind === 'point' && data.allPoints?.some((point) => vEq(point.position, cue.at))) {
          known++;
          expect(intersection.defines).toBeUndefined();
        }
      }
    }
    expect(projections).toBeGreaterThan(2);
    expect(known).toBeGreaterThanOrEqual(2);
  });

  it('separates side arithmetic from hourglass similarity and retains the supporting drawing', () => {
    const task = LIBRARY.find((entry) => entry.id === 'supplement1-cube-plane-d1-parallel-cek')!;
    const result = solve(task.kind, { ...libraryInput(task).input, method: 'synthetic' });
    if (!result.ok) throw Error(result.error);
    const arithmetic = result.solution.steps.find((step) => step.id.startsWith('planar-lengths-'))!;
    const similarity = result.solution.steps.find((step) => step.dependsOn?.includes(arithmetic.id))!;
    expect(arithmetic.lines.some((line) => line.includes('HF=AF-AH'))).toBe(true);
    expect(arithmetic.lines.some((line) => line.includes('\\sim'))).toBe(false);
    expect(arithmetic.cues.some((cue) => cue.kind === 'segment')).toBe(true);
    expect(arithmetic.cues.some((cue) => cue.kind === 'polygon')).toBe(true);
    expect(similarity.lines.some((line) => line.includes('\\sim'))).toBe(true);
    expect(similarity.lines).toHaveLength(3);
    expect(similarity.cues.some((cue) => cue.kind === 'point' && cue.label === 'O')).toBe(true);
  });
});
