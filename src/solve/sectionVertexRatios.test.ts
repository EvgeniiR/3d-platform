/**
 * Where a corner of a section lies on its edge, derived from the construction
 * (`sectionVertexRatios.ts`), and the geometric section that rests on it.
 *
 * The exact geometry is the oracle: a share the construction derives is compared with the share
 * of the corner on its edge, and a corner no derivation reaches is listed, not guessed.
 */
import { describe, expect, it } from 'vitest';
import { crossSection, planeFromPoints } from '../geometry/section';
import { displayName } from '../math/format';
import { radDiv, radEq } from '../math/rad';
import { vDot, vSub, type V3 } from '../math/vec3';
import { computeFigure, toSolvePoints } from '../model/figure';
import { resolveScene } from '../model/resolveScene';
import { sceneFromTemplate } from '../model/sceneTemplate';
import type { PointDef, Scene } from '../model/types';
import { LIBRARY } from '../tasks/library';
import { libraryInput } from '../tasks/libraryCorpus.testSupport';
import { readFigure } from './figureParallels';
import { solveSchool } from './school';
import { SchoolProof } from './schoolProof';
import { constructionRatios } from './sectionVertexRatios';
import { solve } from './solvers';
import { traceConstruction } from './traces';
import { answerKey, type Pt, type SolveInput } from './types';
import { boundFor, FAST_TIER } from '../test/tier';

/** The share of `corner` on the edge `from to`, from the coordinates. */
function exactShare(corner: V3, from: V3, to: V3) {
  const along = vSub(to, from);
  return radDiv(vDot(vSub(corner, from), along), vDot(along, along));
}

function ratiosOf(input: SolveInput) {
  const traced = traceConstruction(input);
  if (!traced.ok) return null;
  const proof = new SchoolProof(
    input.scene,
    input.allPoints,
    new Set(
      Object.values(input.slots)
        .flat()
        .map((p) => p.id),
    ),
    input.planeNames,
  );
  const result = constructionRatios(
    input,
    { steps: traced.steps, known: traced.known, built: traced.built },
    { figure: readFigure(input.scene, input.faces ?? []), names: [], proof },
  );
  return { traced, result };
}

function expectExact(result: NonNullable<ReturnType<typeof ratiosOf>>['result'], label: string): void {
  for (const ratio of result.ratios) {
    const share = exactShare(ratio.corner.position, ratio.edge[0].position, ratio.edge[1].position);
    expect(share && radEq(share, ratio.t), `${label}: ${ratio.corner.name} on ${ratio.edge[0].name}${ratio.edge[1].name}`).toBe(true);
    expect(ratio.steps.length, label).toBeGreaterThan(0);
    // The step that ends a derivation is the lemma about the trace (`trace-similarity-…`), the ratio on the edge, or the symmetry step.
    const last = ratio.steps.at(-1)!;
    expect(
      last.id.startsWith('trace-similarity-') || /^(Отношение|Противоположные вершины сечения)/.test(last.title),
      `${label}: ${last.title}`,
    ).toBe(true);
  }
}

describe('the ratio of every section corner from the construction, over the task book', () => {
  /** The corners no derivation reaches, by task: pinned so that a new gap shows up as a change of this list. */
  const GAPS: Record<string, string[]> = {};

  it('derives each corner inside an edge with its exact share, or lists it', () => {
    const gaps: Record<string, string[]> = {};
    let derived = 0;
    for (const task of LIBRARY) {
      if (task.kind !== 'section' && task.kind !== 'section-kind') continue;
      const { input } = libraryInput(task);
      if (!input.faces?.length) continue;
      let outcome: ReturnType<typeof ratiosOf>;
      try {
        outcome = ratiosOf(input);
      } catch {
        continue;
      }
      if (!outcome) continue;
      const { traced, result } = outcome;
      expectExact(result, task.id);
      derived += result.ratios.length;
      const corners = traced.built.filter(
        (point) => point.kind === 'corner' && (point.how.kind === 'join' || point.how.kind === 'parallel'),
      );
      // Every corner is either derived or missing.
      expect(result.ratios.length + result.missing.length, task.id).toBe(corners.length);
      if (result.missing.length > 0) gaps[task.id] = result.missing.map((m) => m.edge.map((p) => displayName(p.name)).join('')).sort();
    }
    expect(gaps).toEqual(GAPS);
    expect(derived).toBeGreaterThan(40);
  }, 120_000);
});

/** The figures of the grid: a template and the midpoints that make a plane through three of its points. */
const mid =
  (a: string, b: string) =>
  (n: (name: string) => string): PointDef => ({ kind: 'midpoint', a: n(a), b: n(b) });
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
      { name: 'N', def: mid('A', 'A1') },
      { name: 'P', def: mid('B1', 'C1') },
    ],
  },
  {
    label: 'box',
    id: 'box',
    params: { a: '3', b: '4', c: '6' },
    extras: [
      { name: 'M', def: mid('A', 'D') },
      { name: 'N', def: mid('C', 'C1') },
      { name: 'P', def: mid('A1', 'B1') },
    ],
  },
  {
    label: 'prism3',
    id: 'prism',
    params: { n: '3', a: '6', h: '8' },
    extras: [
      { name: 'M', def: mid('A', 'A1') },
      { name: 'N', def: mid('B', 'C') },
      { name: 'K', def: mid('B1', 'C1') },
    ],
  },
  {
    label: 'prism6',
    id: 'prism',
    params: { n: '6', a: '2', h: '3', origin: 'vertex' },
    extras: [
      { name: 'M', def: mid('A', 'B') },
      { name: 'N', def: mid('C', 'C1') },
      { name: 'K', def: mid('E1', 'F1') },
    ],
  },
  {
    label: 'pyramid4',
    id: 'pyramid',
    params: { n: '4', a: '6', h: '6' },
    extras: [
      { name: 'N', def: mid('S', 'C') },
      { name: 'M', def: mid('A', 'B') },
      { name: 'P', def: mid('S', 'D') },
    ],
  },
  {
    label: 'tetrahedron',
    id: 'tetrahedron',
    params: { a: '6' },
    extras: [
      { name: 'K', def: mid('D', 'A') },
      { name: 'L', def: mid('D', 'C') },
      { name: 'M', def: mid('A', 'B') },
    ],
  },
];

function build(figure: (typeof FIGURES)[number]) {
  const built = sceneFromTemplate(figure.id, figure.params);
  if (!built.ok) throw new Error(built.error);
  const vertexId = new Map(built.scene.points.map((point) => [point.name, point.id]));
  const scene: Scene = { ...built.scene, points: [...built.scene.points] };
  for (const extra of figure.extras)
    scene.points.push({ id: `extra-${extra.name}`, name: extra.name, role: 'aux', def: extra.def((n) => vertexId.get(n) ?? `extra-${n}`) });
  const computed = computeFigure(scene, resolveScene(scene));
  return { scene, points: toSolvePoints(computed), faces: computed.faces.map((face) => face.positions) };
}

/** Every plane through three of the points that cuts a polygon, one in `stride` of them. */
function planes(figure: ReturnType<typeof build>, stride: number): Pt[][] {
  const triples: Pt[][] = [];
  const { points, faces } = figure;
  const extras = points.filter((point) => point.id.startsWith('extra-'));
  let seen = 0;
  for (const extra of extras) {
    for (let i = 0; i < points.length; i += 1) {
      for (let j = i + 1; j < points.length; j += 1) {
        const triple = [extra, points[i], points[j]];
        if (new Set(triple.map((p) => p.id)).size < 3) continue;
        const plane = planeFromPoints(triple[0].position, triple[1].position, triple[2].position);
        if (!plane) continue;
        const cut = crossSection(faces, plane);
        if (!cut.ok || cut.section.kind !== 'polygon') continue;
        seen += 1;
        if (seen % stride === 0) triples.push(triple);
      }
    }
  }
  return triples;
}

describe('the ratio of a section corner over a grid of planes', () => {
  it('no derived ratio disagrees with the exact one, on cube, box, prisms, pyramid and tetrahedron', () => {
    let total = 0;
    let withCorners = 0;
    let missing = 0;
    for (const figure of FIGURES) {
      const built = build(figure);
      for (const triple of planes(built, 12 * (FAST_TIER ? 3 : 1))) {
        total += 1;
        const input: SolveInput = {
          scene: built.scene,
          allPoints: built.points,
          faces: built.faces,
          slots: { plane: triple },
          targets: {},
        };
        let outcome: ReturnType<typeof ratiosOf>;
        try {
          outcome = ratiosOf(input);
        } catch {
          continue;
        }
        if (!outcome) continue;
        expectExact(outcome.result, `${figure.label} ${triple.map((p) => p.name).join('')}`);
        // The hexagonal prism is left out of the tally: a derivation by the search that draws a trace the route drew already, under other lines, is refused (`sectionVertexRatios.ts`), and its planes have few lemmas of their own.
        if (figure.label !== 'prism6') withCorners += outcome.result.ratios.length;
        // A regular hexagon has few similar triangles of its own: a plane through arbitrary points of a hexagonal prism may have none to give.
        if (figure.label !== 'prism6')
          expect(
            outcome.result.missing.map((m) => m.corner.name),
            `${figure.label} ${triple.map((p) => p.name).join('')}`,
          ).toEqual([]);
        if (figure.label !== 'prism6') missing += outcome.result.missing.length;
      }
    }
    expect(total).toBeGreaterThan(boundFor(30, 3));
    expect(total).toBeLessThanOrEqual(150);
    expect(withCorners).toBeGreaterThan(boundFor(15, 3));
    // A corner the construction does not reach is allowed (the geometric method then names the share and proves membership), but it is rare.
    expect(missing).toBeLessThan(withCorners);
  }, 300_000);

  it("the geometric section prints the coordinate method's area", () => {
    let answered = 0;
    for (const figure of FIGURES) {
      const built = build(figure);
      for (const triple of planes(built, 30)) {
        const input: SolveInput = {
          scene: built.scene,
          allPoints: built.points,
          faces: built.faces,
          slots: { plane: triple },
          targets: {},
        };
        const exact = solve('section', { ...input, method: 'coordinate' });
        const school = solve('section', { ...input, method: 'synthetic' });
        if (!school.ok) continue;
        answered += 1;
        expect(exact.ok, figure.label).toBe(true);
        if (exact.ok)
          expect(answerKey(school.solution), `${figure.label} ${triple.map((p) => p.name).join('')}`).toBe(answerKey(exact.solution));
      }
    }
    expect(answered).toBeGreaterThan(8);
  }, 300_000);
});

describe('the geometric section locates its corners by the construction', () => {
  const task = (id: string) => {
    const found = LIBRARY.find((candidate) => candidate.id === id);
    if (!found) throw new Error(id);
    return libraryInput(found).input;
  };
  const titles = (id: string): string[] => {
    const outcome = solve('section', { ...task(id), method: 'synthetic' });
    if (!outcome.ok) throw new Error(outcome.error);
    return outcome.solution.steps.map((step) => step.title);
  };

  it('prints a derived ratio instead of a midpoint taken from the candidate list', () => {
    const steps = titles('supplement1-box-a1d1k');
    // P₁ on BB₁ is placed by the parallelogram the trace makes with the edge, once.
    expect(steps.filter((title) => title.startsWith('Параллелограмм'))).toHaveLength(1);
    expect(steps.some((title) => title.startsWith('Середина отрезка'))).toBe(false);
    expect(steps.length).toBeLessThanOrEqual(15);
  });

  it('proves a corner before the trace that passes through it', () => {
    // The trace through P₁ parallel to A₁M reaches the vertex A only because P₁ is the midpoint of BC.
    const steps = titles('supplement1-prism-parallel-a1n-mb');
    const ratio = steps.findIndex((title) => title.startsWith('Средняя линия'));
    const through = steps.findIndex((title) => title.startsWith('След на грани ABC'));
    expect(ratio).toBeGreaterThanOrEqual(0);
    expect(through).toBeGreaterThan(ratio);
    // And the vertex A itself is proved to lie on that trace, right after the step that says so.
    expect(steps[through + 1]).toBe('След P₁A проходит через вершину A');
  });

  // The geometric argument is asked for directly here (`solveSchool`): `solve` hides a solution longer than
  // one and a half times the coordinate-vector one (`sectionLimit.test.ts`), and these checks are about the argument itself.
  it('answers a section by a plane given by parallelism', () => {
    for (const id of [
      'supplement1-cube-parallel-bc1',
      'supplement1-cube-parallel-d1cek',
      'supplement1-pyramid-parallel-sab',
      'supplement1-tetrahedron-parallel-ac-bk',
    ]) {
      const input = task(id);
      const school = solveSchool('section', input, 'synthetic');
      const exact = solve('section', { ...input, method: 'coordinate' });
      expect(school.ok, id).toBe(true);
      expect(exact.ok, id).toBe(true);
      if (school.ok && exact.ok) expect(answerKey(school.solution), id).toBe(answerKey(exact.solution));
    }
  });

  it('keeps the share-by-candidate fallback for a corner no derivation reaches', { timeout: 120_000 }, () => {
    // A plane through arbitrary points of a hexagonal prism has few similar triangles of its own: some corner is only named by a candidate.
    const built = build(FIGURES.find((figure) => figure.label === 'prism6')!);
    let fallback = 0;
    for (const triple of planes(built, 1)) {
      const input: SolveInput = { scene: built.scene, allPoints: built.points, faces: built.faces, slots: { plane: triple }, targets: {} };
      let outcome: ReturnType<typeof ratiosOf>;
      try {
        outcome = ratiosOf(input);
      } catch {
        continue;
      }
      if (!outcome || outcome.result.missing.length === 0) continue;
      const school = solveSchool('section', input, 'synthetic');
      if (school.ok && school.solution.steps.some((step) => step.title.startsWith('Середина отрезка'))) {
        fallback += 1;
        break;
      }
    }
    expect(fallback).toBeGreaterThan(0);
  });

  it('the trace method keeps the plane equation for a corner of a hexagonal prism that no similarity reaches', { timeout: 120_000 }, () => {
    const built = build(FIGURES.find((figure) => figure.label === 'prism6')!);
    let equation = 0;
    for (const triple of planes(built, 1)) {
      const input: SolveInput = { scene: built.scene, allPoints: built.points, faces: built.faces, slots: { plane: triple }, targets: {} };
      let outcome: ReturnType<typeof ratiosOf>;
      try {
        outcome = ratiosOf(input);
      } catch {
        continue;
      }
      if (!outcome || outcome.result.missing.length === 0) continue;
      const result = solve('section', { ...input, method: 'traces' });
      if (
        result.ok &&
        result.solution.steps.some((step) => /^(Секущая плоскость|Пересечение с ребром .+|Вершины сечения на рёбрах)$/.test(step.title))
      ) {
        equation += 1;
        break;
      }
    }
    expect(equation).toBeGreaterThan(0);
  });

  it('no auxiliary letter is drawn twice for two different points', () => {
    for (const id of ['supplement1-hexprism-a1b1d', 'supplement1-cube-hexagon', 'supplement1-cube-parallel-a1bc1']) {
      const outcome = solveSchool('section', task(id), 'synthetic');
      if (!outcome.ok) throw new Error(`${id}: ${outcome.error}`);
      // «DE∩BC=X»: the letter on the right is introduced by that meeting; two different meetings may not share a letter.
      const meetings = new Map<string, Set<string>>();
      for (const step of outcome.solution.steps) {
        for (const line of step.lines) {
          for (const match of line.matchAll(/([A-Za-z_{}\d\\]+\\cap [A-Za-z_{}\d\\]+)=([XYZTLW])(?![A-Za-z_\d])/g))
            meetings.set(match[2], (meetings.get(match[2]) ?? new Set()).add(match[1]));
        }
      }
      for (const [letter, where] of meetings) expect(where.size, `${id}: ${letter} is ${[...where].join(' and ')}`).toBe(1);
    }
  });
});
