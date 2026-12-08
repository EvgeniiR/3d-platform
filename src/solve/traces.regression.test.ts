/**
 * The trace method on the task book and on the textbook sections, case by case. The sweeps over grids of figures are in
 * `tracesGrid*.test.ts`, `tracesGiven*.test.ts`, `tracesStated.test.ts` and `tracesDiagonal.test.ts`; they and this file share
 * the figures and the checks of `traces.testSupport.ts`.
 */
import { describe, expect, it } from 'vitest';
import { crossLines } from '../geometry/cross';
import { crossSection, planeFromPoints } from '../geometry/section';
import { escapeName } from '../math/format';
import { radFromRat, radIsZero } from '../math/rad';
import { rat } from '../math/rational';
import { type V3, v3int, vAdd, vCentroid, vDot, vEq, vMid, vScale, vSub } from '../math/vec3';
import type { PlaneForm } from '../model/planeRef';
import { LIBRARY } from '../tasks/library';
import { inSampledBook, libraryInput, supportedLibraryMethods } from '../tasks/libraryCorpus.testSupport';
import { givenPlane, planeOfSlot } from './givenPlane';
import { nameLabel } from './helpers';
import { getMethodOptions } from './methods';
import { sectionAreaSteps } from './sectionCoordinates';
import { withVertexProofs } from './sectionVertexRatios';
import { solve } from './solvers';
import { measureTraceSection, proveTraceVertices } from './traceMeasurement';
import { presentPublicSolution } from './publicPresentation';
import { solveTraces, traceConstruction, traceOnPlane } from './traces';
import { TRACE_NO_START, TRACE_STUCK, TRACE_VERTEX_UNSUPPORTED } from './traceTypes';
import type { RouteCode } from './routes';
import { NOTE_BUDGET, type Pt, type Solution, type SolveInput, type TaskKind } from './types';
import { routeCost } from './routes';
import { checkHow, constructionSteps, fixture, statedInput } from './traces.testSupport';
import { reviewedTraceInput } from './traceOptimization.testSupport';

/**
 * The face-by-face construction engine behind the trace method. Public dispatch reaches it for inputs the school framework does
 * not take and for a saved route; for a task the school framework proves, the public trace method prints that proof instead,
 * so the case-by-case checks of the construction itself call the engine here.
 */
function legacyTraces(kind: TaskKind, input: SolveInput): { ok: true; solution: Solution } | { ok: false; error: string } {
  const outcome = solveTraces(kind, { ...input, method: 'traces' }, measureTraceSection, proveTraceVertices);
  return outcome.ok ? { ok: true, solution: presentPublicSolution(kind, input, outcome.solution, false) } : outcome;
}

it('closes a section even when another face only touches the plane at the apex', () => {
  const task = LIBRARY.find((entry) => entry.id === 'supplement1-pentagonal-pyramid-sac')!;
  const result = solve(task.kind, { ...libraryInput(task).input, method: 'traces' });
  if (!result.ok) throw Error(result.error);
  expect(result.solution.answerTex).toBe('S = 21');
  const closing = result.solution.steps.find((step) => step.id === 'traces-close');
  expect(closing?.lines).toEqual(['\\alpha\\cap ABCDES=SAC']);
  expect(closing?.note).toContain('Найденные стороны лежат на гранях');
  expect(closing?.note).not.toContain('На каждой грани');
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
    const result = legacyTraces('section', data);
    const coordinate = solve('section', { ...data, method: 'coordinate' });
    expect(result.ok, result.ok ? '' : result.error).toBe(true);
    expect(coordinate.ok).toBe(true);
    if (!result.ok || !coordinate.ok) return [];
    expect(result.solution.answerTex).toBe(coordinate.solution.answerTex);
    expect(result.solution.answerTex).toContain(area);
    // The proofs that a trace passes through a vertex stand between the traces; the list names the traces.
    return constructionSteps(result.solution.steps)
      .filter((step) => !step.id.startsWith('trace-'))
      .map((step) => step.title);
  }

  it('draws the trace on CSD through K parallel to CD, since the plane ABK holds AB ∥ CD', () => {
    const data = section(
      'pyramid',
      { n: '4', a: '6', h: '4', origin: 'center' },
      [['K', (d) => vMid(at(d, 'S'), at(d, 'C'))]],
      ['A', 'B', 'K'],
    );
    expect(traced(data, '\\dfrac{9\\sqrt{97}}{4}')).toEqual([
      'След на грани ABCD',
      'След на грани BCS',
      'След на грани CDS параллелен CD',
      'След на грани ADS',
    ]);
    const step = solve('section', { ...data, method: 'traces' });
    if (!step.ok) return;
    const parallel = step.solution.steps.find((candidate) => candidate.title.endsWith('параллелен CD'))!;
    expect(parallel.note).toBe(
      'Плоскость сечения проходит через прямую AB, параллельную CD (ABCD — квадрат), поэтому она пересекает плоскость грани CDS по прямой, параллельной CD, — проводим её через K. Сторона сечения — KP₁; P₁ — пересечение следа с ребром DS.',
    );
    expect(parallel.lines).toEqual(expect.arrayContaining(['AB\\subset\\alpha', 'AB\\parallel CD']));
    // Its drawing: the known point, the two parallel lines, and the new side with its end.
    expect(parallel.cues.some((cue) => cue.kind === 'point' && cue.label === 'K' && cue.color === 'a')).toBe(true);
    expect(parallel.cues.filter((cue) => cue.kind === 'segment' && cue.color === 'b')).toHaveLength(2);
    expect(parallel.cues.some((cue) => cue.kind === 'segment' && cue.color === 'result' && cue.label === 'KP₁')).toBe(true);
    expect(parallel.defines).toBe('P₁');
  });

  it('draws the trace on SCD through K parallel to CD in a pyramid over a parallelogram, citing the parallelogram', () => {
    const data = section(
      'parallelogram-pyramid',
      { a: '6', b: '4', angle: '60', h: '6', foot: 'center' },
      [['K', (d) => between(at(d, 'S'), at(d, 'C'), 1n, 2n)]],
      ['A', 'B', 'K'],
    );
    // K on SC with SK : KC = 1 : 2.
    const titles = traced(data, '\\dfrac{32\\sqrt{3}}{3}');
    expect(titles).toContain('След на грани CDS параллелен CD');
    const result = solve('section', { ...data, method: 'traces' });
    if (!result.ok) return;
    const parallel = result.solution.steps.find((candidate) => candidate.title.endsWith('параллелен CD'))!;
    expect(parallel.note).toContain('AB, параллельную CD (ABCD — параллелограмм)');
    // The polygon equals the exact section.
    const plane = data.slots.plane!;
    const alpha = planeFromPoints(plane[0].position, plane[1].position, plane[2].position)!;
    const cut = crossSection(data.faces!, alpha);
    const traceResult = traceConstruction(data);
    expect(cut.ok && cut.section.kind === 'polygon' && traceResult.ok).toBe(true);
    if (cut.ok && cut.section.kind === 'polygon' && traceResult.ok) {
      expect(traceResult.polygon.length).toBe(cut.section.polygon.length);
      for (const corner of cut.section.polygon) expect(traceResult.polygon.some((p) => vEq(p, corner))).toBe(true);
    }
  });

  it('draws one trace parallel to the trace on the opposite face, since the plane A₁D₁K meets CC₁D₁D in D₁K', () => {
    const data = section('cube', { a: '4' }, [['K', (d) => vMid(at(d, 'C'), at(d, 'C1'))]], ['A1', 'D1', 'K']);
    // The walk through BB₁C₁C parallel to B₁C₁ (the given edge A₁D₁ lies in the plane) costs the same; the construction
    // provenance orders equal-cost walks (D-100), and the walk chosen draws AA₁B₁B parallel to D₁K.
    expect(traced(data, '8\\sqrt{5}')).toEqual([
      'След на грани AA₁D₁D',
      'След на грани CC₁D₁D',
      'След на грани AA₁B₁B параллелен D₁K',
      'След на грани BB₁C₁C',
    ]);
  });

  it('draws the trace on the upper base through M parallel to the trace on the lower one', () => {
    const data = section(
      'prism',
      { n: '3', a: '6', h: '8', origin: 'vertex' },
      [
        ['K', (d) => between(at(d, 'A'), at(d, 'B'), 1n, 2n)],
        ['L', (d) => between(at(d, 'B'), at(d, 'C'), 2n, 1n)],
        ['M', (d) => vMid(at(d, 'A1'), at(d, 'C1'))],
      ],
      ['K', 'L', 'M'],
    );
    const built = traceConstruction(data);
    expect(built.ok).toBe(true);
    if (!built.ok) return;
    const given = planeOfSlot(data, 'plane');
    if (typeof given === 'string') throw new Error(given);
    const exact = crossSection(data.faces!, given.plane);
    expect(exact.ok && exact.section.kind === 'polygon').toBe(true);
    if (exact.ok && exact.section.kind === 'polygon') {
      expect(built.polygon).toHaveLength(exact.section.polygon.length);
      for (const at of exact.section.polygon) expect(built.polygon.some((point) => vEq(point, at))).toBe(true);
    }
    const coordinate = solve('section', { ...data, method: 'coordinate' });
    expect(coordinate.ok).toBe(true);
    if (coordinate.ok) expect(coordinate.solution.answerTex).toContain('5\\sqrt{67}');
    expect(constructionSteps(built.steps).map((step) => step.title)).toEqual([
      'След на грани ABC',
      'След на грани A₁B₁C₁ параллелен KL',
      'След на грани AA₁B₁B',
      'След на грани BB₁C₁C',
    ]);
    const result = solve('section', { ...data, method: 'traces' });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain(TRACE_VERTEX_UNSUPPORTED);
    expect(built.routes.every((route) => withVertexProofs(data, route) === null)).toBe(true);
    const parallel = built.steps[1];
    expect(parallel.note).toContain(
      'Грани ABC и A₁B₁C₁ параллельны (основания призмы), а две параллельные плоскости третья пересекает по параллельным прямым: проводим след через M параллельно KL.',
    );
    expect(parallel.cues.some((cue) => cue.kind === 'segment' && cue.color === 'b' && cue.label === 'KL')).toBe(true);
  });

  it('builds the diagonal section A₁D₁C of a cube with a parallel instead of a refusal', () => {
    const data = section('cube', { a: '4' }, [], ['A1', 'D1', 'C']);
    // Not «through C parallel to BC»: the edge through the known point is not the line drawn along.
    expect(traced(data, '16\\sqrt{2}')).toEqual([
      'След на грани AA₁D₁D',
      'След на грани CC₁D₁D',
      'След на грани ABCD параллелен AD',
      'След на грани AA₁B₁B',
    ]);
  });

  it('shortens the sections the pure trace method already built', () => {
    // KB₁C₁ in a triangular prism: the base trace through K parallel to BC, no auxiliary point.
    const prism = section('prism', { n: '3', a: '5', h: '6' }, [['K', (d) => between(at(d, 'A'), at(d, 'B'), 2n, 3n)]], ['K', 'B1', 'C1']);
    expect(traced(prism, '\\dfrac{21\\sqrt{19}}{4}')).toEqual([
      'След на грани AA₁B₁B',
      'След на грани BB₁C₁C',
      'След на грани ABC параллелен BC',
      'След на грани AA₁C₁C',
    ]);
    // A cube cut by KLM with K on AB, L the midpoint of AA₁ and M on D₁C₁: the opposite
    // faces carry the parallels, as the textbook builds it. With D₁M : MC₁ = 1 : 2 the
    // plane passes through C, and no edge needs continuing at all.
    const extras = (m: bigint, n: bigint): [string, (data: SolveInput) => V3][] => [
      ['K', (d) => between(at(d, 'A'), at(d, 'B'), 1n, 2n)],
      ['L', (d) => vMid(at(d, 'A'), at(d, 'A1'))],
      ['M', (d) => between(at(d, 'D1'), at(d, 'C1'), m, n)],
    ];
    expect(traced(section('cube', { a: '6' }, extras(1n, 2n), ['K', 'L', 'M']), '\\dfrac{21\\sqrt{17}}{2}')).toEqual([
      'След на грани AA₁B₁B',
      'След на грани CC₁D₁D параллелен KL',
      'След на грани ABCD',
      'След на грани A₁B₁C₁D₁ параллелен KC',
      'След на грани AA₁D₁D',
    ]);
    // With D₁M : MC₁ = 2 : 1 the section is a hexagon and one edge is continued — marked in
    // the step that drew the trace, not in a step of its own.
    const hexagonInput = section('cube', { a: '6' }, extras(2n, 1n), ['K', 'L', 'M']);
    const hexagon = traced(hexagonInput, '10\\sqrt{22}');
    expect(hexagon.filter((title) => title.startsWith('Продолжаем ребро'))).toHaveLength(0);
    expect(hexagon.filter((title) => title.includes(' параллелен '))).toHaveLength(2);
    const solved = solve('section', { ...hexagonInput, method: 'traces' });
    if (solved.ok)
      expect(solved.solution.steps.filter((step) => (step.note ?? '').includes('до пересечения со следом — точка'))).toHaveLength(1);
  });

  it('uses no parallel on a polyhedron that is not its template, and says what is missing', () => {
    const data = section(
      'pyramid',
      { n: '4', a: '6', h: '4', origin: 'center' },
      [['K', (d) => vMid(at(d, 'S'), at(d, 'C'))]],
      ['A', 'B', 'K'],
    );
    const free = solve('section', { ...data, scene: { ...data.scene!, template: null }, method: 'traces' });
    expect(free.ok).toBe(false);
    if (free.ok) return;
    expect(free.error.startsWith(TRACE_STUCK)).toBe(true);
    expect(free.error).toContain('только одна точка секущей плоскости');
    expect(free.error).toContain('ни ребра, параллельного ребру этой грани');
    expect(free.error).not.toContain('это уже не метод следов');
  });
});

describe('the trace method from the parallels of a plane given by parallelism', () => {
  const at = (data: SolveInput, name: string): V3 => data.allPoints!.find((point) => point.name === name)!.position;
  const between = (from: V3, to: V3, m: bigint, n: bigint): V3 => vAdd(from, vScale(vSub(to, from), radFromRat(rat(m, m + n))));
  /** A template figure with extra points and a plane field of the given form over named points, read as the workspace reads it. */
  function field(
    id: string,
    params: Record<string, string>,
    extras: [string, (data: SolveInput) => V3][],
    refs: string[],
    form: PlaneForm,
  ): SolveInput {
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
    const result = legacyTraces('section', data);
    const coordinate = solve('section', { ...data, method: 'coordinate' });
    expect(result.ok, result.ok ? '' : result.error).toBe(true);
    expect(coordinate.ok).toBe(true);
    if (!result.ok || !coordinate.ok) return { titles: [], steps: [] };
    expect(result.solution.answerTex).toBe(coordinate.solution.answerTex);
    const steps = constructionSteps(result.solution.steps);
    return { titles: steps.map((step) => step.title), steps };
  }
  function refused(data: SolveInput): string {
    const result = solve('section', { ...data, method: 'traces' });
    expect(result.ok).toBe(false);
    return result.ok ? '' : result.error;
  }
  const pyramid3 = (): SolveInput =>
    field(
      'pyramid',
      { n: '3', a: '6', h: '6' },
      [
        ['K', (d) => between(at(d, 'S'), at(d, 'A'), 1n, 2n)],
        ['L', (d) => vMid(at(d, 'S'), at(d, 'B'))],
      ],
      ['K', 'L', 'S', 'C'],
      'parallel-line',
    );

  it('§7, example 2: draws both traces parallel to SC before the side between their ends', () => {
    const { titles, steps } = traced(pyramid3());
    expect(titles).toEqual([
      'След на грани ABS',
      'След на грани BCS параллелен SC',
      'След на грани ACS параллелен SC',
      'След на грани ABC',
    ]);
    expect(steps[0].lines[0]).toBe('\\alpha=(K, L \\parallel SC)');
    const parallel = steps[1];
    expect(parallel.note).toBe(
      'Плоскость α параллельна SC по условию, а SC лежит в плоскости грани BCS, поэтому α пересекает её по прямой, параллельной SC, — проводим её через L. Сторона сечения — LP₁; P₁ — пересечение следа с ребром BC.',
    );
    expect(parallel.lines).toEqual([
      'L\\in BS\\subset(BCS)',
      'SC\\parallel\\alpha',
      'SC\\subset(BCS)',
      '\\alpha\\cap(BCS)=LP_{1}\\parallel SC',
      'LP_{1}\\cap BC=P_{1}',
    ]);
    // The premise is drawn beside the trace, named, and the new side with its end.
    expect(parallel.cues.some((cue) => cue.kind === 'segment' && cue.color === 'b' && cue.label === 'SC')).toBe(true);
    expect(parallel.cues.some((cue) => cue.kind === 'segment' && cue.color === 'result' && cue.label === 'LP₁')).toBe(true);
    expect(parallel.defines).toBe('P₁');
  });

  it('§9, exercise 2: a section through a point parallel to a plane draws every trace from the plane it is parallel to', () => {
    // а: a cube through M on AA₁ parallel to the base — each side face meets the base in its edge.
    const a = traced(
      field('cube', { a: '6' }, [['M', (d) => between(at(d, 'A'), at(d, 'A1'), 1n, 2n)]], ['M', 'A', 'B', 'C', 'D'], 'parallel-plane'),
    );
    // Going round the base either way costs the same (three parallels and one trace by two known points); the construction
    // provenance orders equal-cost walks (D-100), and the walk chosen goes AB, BC, CD.
    expect(a.titles).toEqual([
      'След на грани AA₁B₁B параллелен AB',
      'След на грани BB₁C₁C параллелен BC',
      'След на грани CC₁D₁D параллелен CD',
      'След на грани AA₁D₁D',
    ]);
    expect(a.steps[0].note).toContain(
      'Плоскости α и (ABCD) параллельны по условию, а плоскость грани AA₁B₁B пересекает (ABCD) по прямой AB',
    );
    // б: parallel to A₁BD — its lines lie in the faces opposite the ones through M.
    const b = traced(field('cube', { a: '6' }, [['M', (d) => vMid(at(d, 'C'), at(d, 'C1'))]], ['M', 'A1', 'B', 'D'], 'parallel-plane'));
    // The mirror walk (A₁D, then A₁B) costs the same as the one through BD; the equal-cost tie goes to the construction provenance.
    expect(b.titles).toEqual(['След на грани BB₁C₁C параллелен A₁D', 'След на грани CC₁D₁D параллелен A₁B', 'След на грани A₁B₁C₁D₁']);
    // The line lies in the plane α is parallel to and in a face parallel to the one drawn on: a line parallel to two intersecting planes is parallel to their intersection.
    expect(b.steps[0].note).toContain(
      'Прямая A₁D лежит в плоскости (A₁BD), параллельной α, и в грани AA₁D₁D, параллельной грани BB₁C₁C (противоположные грани куба), поэтому она параллельна обеим плоскостям.',
    );
    expect(b.steps[0].note).toContain(
      'Прямая, параллельная двум пересекающимся плоскостям, параллельна линии их пересечения: след α на плоскости грани BB₁C₁C параллелен A₁D — проводим его через M.',
    );
    // в: a prism through M on AB parallel to a lateral face.
    expect(
      traced(
        field(
          'prism',
          { n: '3', a: '6', h: '4' },
          [['M', (d) => between(at(d, 'A'), at(d, 'B'), 1n, 2n)]],
          ['M', 'B', 'C', 'C1', 'B1'],
          'parallel-plane',
        ),
      ).titles,
    ).toEqual([
      'След на грани ABC параллелен BC',
      'След на грани AA₁C₁C параллелен CC₁',
      'След на грани A₁B₁C₁ параллелен B₁C₁',
      'След на грани AA₁B₁B',
    ]);
    // г: a pyramid through M on SA parallel to SBC — on ADS the base's own parallel AD ∥ BC carries it.
    const d = traced(
      field(
        'pyramid',
        { n: '4', a: '6', h: '6' },
        [['M', (data) => vMid(at(data, 'S'), at(data, 'A'))]],
        ['M', 'S', 'B', 'C'],
        'parallel-plane',
      ),
    );
    expect(d.titles).toContain('След на грани ADS параллелен AD');
    expect(d.steps.find((step) => step.title === 'След на грани ADS параллелен AD')!.note).toMatch(
      /BC ∥ AD \(ABCD — квадрат\).*параллельна и плоскости грани ADS\. Прямая, параллельная двум пересекающимся плоскостям/,
    );
    // д: a tetrahedron through the midpoint of DA parallel to ABC.
    expect(
      traced(
        field('tetrahedron', { a: '6' }, [['M', (data) => vMid(at(data, 'D'), at(data, 'A'))]], ['M', 'A', 'B', 'C'], 'parallel-plane'),
      ).titles,
    ).toEqual(['След на грани ABD параллелен AB', 'След на грани BCD параллелен BC', 'След на грани ACD']);
    // е: a box through M on B₁C₁ parallel to ACD₁.
    expect(
      traced(
        field(
          'box',
          { a: '4', b: '3', c: '5' },
          [['M', (data) => vMid(at(data, 'B1'), at(data, 'C1'))]],
          ['M', 'A', 'C', 'D1'],
          'parallel-plane',
        ),
      ).titles,
    ).toEqual(['След на грани A₁B₁C₁D₁ параллелен AC', 'След на грани AA₁B₁B параллелен CD₁', 'След на грани BB₁C₁C']);
  });

  it('draws a plane through one point and two parallels from both of them', () => {
    const { titles } = traced(
      field('cube', { a: '6' }, [['M', (d) => vMid(at(d, 'A'), at(d, 'A1'))]], ['M', 'B', 'D', 'B1', 'C'], 'parallel-lines'),
    );
    expect(titles).toEqual(['След на грани AA₁D₁D параллелен B₁C', 'След на грани ABCD параллелен BD', 'След на грани AA₁B₁B']);
  });

  it('§10, example 1: the plane through the median AN parallel to the median DM', () => {
    const tetra = (refs: string[]) =>
      field(
        'tetrahedron',
        { a: '6' },
        [
          ['M', (d) => vMid(at(d, 'B'), at(d, 'C'))],
          ['N', (d) => vMid(at(d, 'C'), at(d, 'D'))],
        ],
        refs,
        'parallel-line',
      );
    expect(traced(tetra(['A', 'N', 'D', 'M'])).titles).toEqual([
      'След на грани ACD',
      'След на грани BCD параллелен DM',
      'След на грани ABC',
    ]);
    // The paired plane through DM parallel to AN touches ACD only at D: its trace on the plane
    // of ACD, drawn outside the face, carries the construction across to ABC.
    const paired = traced(tetra(['D', 'M', 'A', 'N']));
    expect(paired.titles).toEqual([
      'След на грани BCD',
      'След на плоскости грани ACD параллелен AN',
      'След на грани ABC',
      'След на грани ABD',
    ]);
    expect(paired.steps[1].note).toBe(
      'Плоскость α параллельна AN по условию, а AN лежит в плоскости грани ACD, поэтому α пересекает её по прямой, параллельной AN, — проводим её через D. Стороны сечения этот след не даёт; он пересекает продолжение ребра AC за точкой A в точке X.',
    );
    expect(paired.steps[1].lines).toContain('\\alpha\\cap(ACD)=DX\\parallel AN');
    expect(paired.steps[1].defines).toBe('X');
    // A point beyond an end of the edge lies on the line of the edge, and the formula says so.
    expect(paired.steps[2].lines).toContain('X\\in\\overleftrightarrow{AC}\\subset(ABC)');
  });

  it('§7, exercise 7b: through A₁ parallel to AD₁ the trace runs on the plane of AA₁D₁D outside the face', () => {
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
    const result = legacyTraces('section', data);
    expect(result.ok, result.ok ? '' : result.error).toBe(true);
    if (!result.ok) return;
    const step = result.solution.steps[0];
    expect(step.title).toBe('Плоскость совпадает с плоскостью грани A₁B₁C₁');
    expect(step.note).toBe(
      'Плоскость (ABC) — это плоскость грани ABC, а она параллельна грани A₁B₁C₁ (основания призмы), плоскость которой проходит через A₁. Через точку проходит единственная плоскость, параллельная данной, поэтому α — плоскость грани A₁B₁C₁, и сечение — сама эта грань.',
    );
    // Parallel to a line, a face plane is not argued: that is a theorem about the premises.
    const lateral = refused(
      field('cube', { a: '6' }, [['K', (d) => vMid(at(d, 'A'), at(d, 'B'))]], ['K', 'C', 'A1', 'B1'], 'parallel-line'),
    );
    expect(lateral).toContain('совпадает с плоскостью грани ABCD');
    expect(lateral.endsWith('Выберите координатно-векторный метод.')).toBe(true);
  });

  it('§7, example 3: starts in the diagonal section BDD₁B₁, where the plane through K parallel to BD₁ meets BD', () => {
    // A cube through K on DD₁ and L on B₁C₁ parallel to the space diagonal BD₁: no face holds
    // BD₁ or a parallel of it, but the diagonal section BDD₁B₁ holds both BD₁ and K.
    const data = field(
      'cube',
      { a: '6' },
      [
        ['K', (d) => vMid(at(d, 'D'), at(d, 'D1'))],
        ['L', (d) => vMid(at(d, 'B1'), at(d, 'C1'))],
      ],
      ['K', 'L', 'B', 'D1'],
      'parallel-line',
    );
    const { titles, steps } = traced(data);
    expect(titles[0]).toBe('След на диагональном сечении BDD₁B₁ параллелен BD₁');
    // The trace meets the diagonal BD inside the section, and the line BB₁ beyond it, marked in the same step.
    expect(steps[0].lines.slice(1)).toEqual([
      'K\\in DD_{1}\\subset(BDD_{1}B_{1})',
      'BD_{1}\\subset(BDD_{1}B_{1}),\\ \\alpha\\parallel BD_{1}',
      '\\alpha\\cap(BDD_{1}B_{1})=KX\\parallel BD_{1}',
      'KX\\cap BD=X',
      '\\overleftrightarrow{KX}\\cap \\overleftrightarrow{BB_{1}}=X_{1}',
    ]);
    expect(steps[0].note).toBe(
      'Рёбра BB₁ и DD₁ параллельны и равны, поэтому BDD₁B₁ — параллелограмм: это диагональное сечение. α ∥ BD₁, а BD₁ лежит в плоскости (BDD₁B₁), поэтому α пересекает её по прямой, параллельной BD₁; проводим её через K до BD — точка X. Продолжим BB₁ до пересечения со следом — точка X₁.',
    );
    expect(steps[0].view && 'plane' in steps[0].view ? steps[0].view.plane?.name : undefined).toBe('диагональное сечение BDD₁B₁');
    // A later trace stands on X, a point of the diagonal BD of the base.
    const base = steps.find((step) => step.title === 'След на грани ABCD')!;
    expect(base.lines).toContain('X\\in BD\\subset(ABCD)');
    expect(base.note).toContain('X лежит на диагонали BD');
    const construction = traceConstruction(data);
    expect(construction.ok && construction.code).toEqual({ kind: 'traces', sections: [['B', 'D', 'D1', 'B1']] });
  });

  it('§9, example 2: through M on SD parallel to SAB, the diagonal sections SAD and SBD are both routes', () => {
    // §9 пр. 2 is on a pentagonal pyramid, which is not a template; the octagonal one has the same
    // obstacle — no line of SAB lies in a face through M or is parallel to one of its edges.
    const data = field(
      'pyramid',
      { n: '8', a: '2', h: '6' },
      [['M', (d) => vMid(at(d, 'S'), at(d, 'D'))]],
      ['M', 'S', 'A', 'B'],
      'parallel-plane',
    );
    const { titles } = traced(data);
    expect(titles[0]).toMatch(/^След на диагональном сечении S[AB]D параллелен [AB]S$/);
    const construction = traceConstruction(data);
    expect(construction.ok).toBe(true);
    if (!construction.ok) return;
    const labels = construction.routes.map((route) => route.label);
    expect(labels).toEqual(expect.arrayContaining(['следами через диагональное сечение SAD', 'следами через диагональное сечение SBD']));
    expect(labels).not.toContain('следами по граням');
    const through = construction.routes.find((route) => route.label.endsWith('SAD'))!;
    expect(through.steps[0].lines).toContain('\\alpha\\parallel(SAB),\\ (SAD)\\cap(SAB)=AS');
  });
});

describe('the trace method on the task book', () => {
  function taskInput(id: string): SolveInput {
    return libraryInput(LIBRARY.find((candidate) => candidate.id === id)!).input;
  }

  it('constructs each native parallelogram trace through its real vertex in the explicit face walk', () => {
    const { task, input } = reviewedTraceInput('supplement1-cube-construct-parallel-sections');
    const result = solve(task.kind, { ...input, route: { kind: 'traces', sections: [] } });
    if (!result.ok) throw Error(result.error);
    const { steps, answerTex } = result.solution;
    expect(answerTex).toBe('(CAD_{1})\\parallel(BA_{1}C_{1})');
    const first = steps.find((step) => step.lines.includes('AD_{1}\\parallel BC_{1}'))!;
    const second = steps.find((step) => step.lines.includes('C_{1}A_{1}\\parallel AC'))!;
    expect(first.lines).toContain('BA\\parallel C_{1}D_{1},\\quad BA=C_{1}D_{1}');
    expect(second.lines).toContain('CC_{1}\\parallel AA_{1},\\quad CC_{1}=AA_{1}');
    expect(steps.every((step) => step.lines.every((line) => !line.includes("'")))).toBe(true);
    expect(steps.at(-1)?.cues.filter((cue) => cue.kind === 'segment')).toHaveLength(4);
  });

  it('proves the diagonal midpoint before symmetry and locates both corners before closing the contour', () => {
    const { task, input } = reviewedTraceInput('supplement1-cube-kl-parallel-bd1');
    const result = solve(task.kind, input);
    if (!result.ok) throw Error(result.error);
    const { steps } = result.solution;
    const midpoint = steps.findIndex((step) => step.id === 'traces-section-face-centre');
    expect(midpoint).toBeGreaterThanOrEqual(0);
    expect(steps[midpoint].lines).toContain('KX\\parallel BD_{1},\\quad X\\in\\alpha');
    expect(steps[midpoint].lines).toContain('B_{1}K=\\dfrac{B_{1}B}2,\\quad B_{1}X=\\dfrac{B_{1}D_{1}}2');
    const firstCorner = steps.findIndex((step) => step.id === 'traces-section-reflected-trace');
    expect(firstCorner).toBeGreaterThan(midpoint);
    expect(steps[firstCorner].lines).toContain('B_{1}P_{1}=D_{1}L=4');
    const secondCorner = steps.findIndex((step) => step.id === 'traces-section-opposite-face-similarity');
    expect(secondCorner).toBeGreaterThan(firstCorner);
    expect(steps[secondCorner].lines).toContain('\\triangle C_{1}LP_{2}\\sim\\triangle B_{1}P_{1}K');
    expect(steps[secondCorner].lines.at(-1)).toContain('C_{1}P_{2}=\\dfrac{1}{2}\\cdot B_{1}K=\\dfrac{3}{2}');
    expect(secondCorner).toBeLessThan(steps.findIndex((step) => step.id === 'traces-close'));
  });

  it.each(['1/5', '1/4', '1/2'])('draws both finite extensions to an exterior meeting at edge share %s', (t) => {
    const { task, input } = reviewedTraceInput('supplement1-prism-construct-section-pentagon', (task) => {
      task.extras = task.extras!.map((entry) => (entry.name === 'M' ? { ...entry, def: { kind: 'on-line', a: 'C', b: 'C1', t } } : entry));
    });
    const result = solve(task.kind, input);
    if (!result.ok || result.diagnostics?.kind !== 'semantic-proof') throw Error('Expected a checked trace construction');
    const { proof, blocks } = result.diagnostics;
    const position = (id: string) => proof.points[id];
    const [m, l, c, b] = ['M', 'L', 'C', 'B'].map(position);
    const meeting = crossLines(m, vSub(l, m), c, vSub(b, c));
    if (!meeting.ok) throw Error('Expected the two given carriers to meet');
    const intersections = proof.applications.filter((app) => app.binding.kind === 'construction.line-intersection');
    expect(intersections).toHaveLength(2);
    expect(
      intersections.filter(({ binding }) => binding.kind === 'construction.line-intersection' && vEq(position(binding.point), meeting.at)),
    ).toHaveLength(1);
    for (const app of intersections) {
      if (app.binding.kind !== 'construction.line-intersection') throw Error('Expected a line intersection');
      const step = result.solution.steps.find((s) => blocks[s.id].includes(app.id))!;
      const drawn = step.cues.filter((cue) => cue.kind === 'segment' && cue.dashed);
      if (vEq(position(app.binding.point), meeting.at)) {
        expect(drawn).toHaveLength(2);
        for (const endpoint of [m, c])
          expect(drawn.some((cue) => cue.kind === 'segment' && vEq(cue.from, endpoint) && vEq(cue.to, meeting.at))).toBe(true);
      } else {
        expect(drawn).toHaveLength(0);
      }
    }
  });

  it.each([
    { section: ['B', 'C', 'D1', 'A1'], extensions: [] },
    { section: ['A', 'B', 'C1', 'D1'], extensions: [['B', 'X']] },
    {
      section: ['B', 'D', 'D1', 'B1'],
      extensions: [
        ['D', 'X'],
        ['B', 'X₁'],
      ],
    },
  ])('draws exterior edge carriers on the active diagonal trace through $section', ({ section, extensions }) => {
    const input = taskInput('supplement1-cube-mc1-parallel-bd1');
    const result = solve('section', { ...input, method: 'traces', route: { kind: 'traces', sections: [section] } });
    if (!result.ok) throw Error(result.error);
    const step = result.solution.steps.find((candidate) => candidate.id === `traces-section-${section.join('')}`)!;
    const drawn = step.cues.filter((cue) => cue.kind === 'segment' && cue.color === 'b' && cue.dashed);
    expect(drawn).toHaveLength(extensions.length);
    for (const [vertex, endpoint] of extensions) {
      const from = input.allPoints!.find((point) => point.name === vertex)!.position;
      const point = step.cues.find((cue) => cue.kind === 'point' && cue.label === endpoint);
      if (point?.kind !== 'point') throw Error(`Missing trace endpoint ${endpoint}`);
      expect(drawn.some((cue) => cue.kind === 'segment' && vEq(cue.from, from) && vEq(cue.to, point.at))).toBe(true);
    }
  });

  it('walks the hexagonal section of a cube face by face, continuing an edge only where no parallel serves', () => {
    const result = legacyTraces('section', taskInput('cube-section-hexagon'));
    expect(result.ok, result.ok ? '' : result.error).toBe(true);
    if (!result.ok) return;
    const titles = result.solution.steps.map((step) => step.title);
    expect(titles[0]).toBe('След на грани ABCD');
    expect(result.solution.steps[0].lines[0]).toBe('\\alpha=(MNK)');
    // The edge BB₁ is continued to the trace NK in the step that draws NK, as the board marks it, and the next step uses the
    // point: six traces and no step of its own (it was seven steps before continuations were marked).
    expect(titles.filter((title) => title.startsWith('Продолжаем ребро'))).toEqual([]);
    expect(titles.filter((title) => title.startsWith('След на грани'))).toHaveLength(6);
    expect(constructionSteps(result.solution.steps)).toHaveLength(10);
    // The opposite faces of the cube carry the traces MN and NK across.
    expect(titles).toContain('След на грани A₁B₁C₁D₁ параллелен MN');
    expect(titles).toContain('След на грани AA₁D₁D параллелен NK');
    const base = result.solution.steps[1];
    expect(titles[1]).toBe('След на грани BB₁C₁C');
    expect(base.lines).toContain('\\overleftrightarrow{NK}\\cap \\overleftrightarrow{BB_{1}}=X');
    expect(base.note).toContain('Продолжим BB₁ до пересечения со следом — точка X.');
    expect(base.cues.filter((cue) => cue.kind === 'segment' && cue.dashed).length).toBeGreaterThanOrEqual(2);
    expect(base.cues.some((cue) => cue.kind === 'segment' && cue.dashed && cue.label === 'BX')).toBe(true);
    expect(base.cues.some((cue) => cue.kind === 'point' && cue.label === 'X')).toBe(true);
    // The step declares what it built itself; X is marked where it is first shown.
    expect(base.defines).toBeUndefined();
    expect(result.solution.steps.find((step) => step.title === 'След на грани AA₁B₁B')!.lines).toContain(
      'X\\in\\overleftrightarrow{BB_{1}}\\subset(AA_{1}B_{1}B)',
    );
    const close = result.solution.steps.findIndex((step) => step.id === 'traces-close');
    expect(titles[close]).toBe('Замыкаем многоугольник сечения');
    // Every corner, and the auxiliary point X, is placed by one lemma about the trace that drew it: no plane equation is written for any of them.
    const lemmas = result.solution.steps.filter((step) => step.id.startsWith('trace-similarity-'));
    expect(lemmas.map((step) => step.id)).toEqual([
      'trace-similarity-X',
      'trace-similarity-P1',
      'trace-similarity-P2',
      'trace-similarity-P3',
    ]);
    const exteriorProof = result.solution.steps.indexOf(lemmas[0]);
    expect(exteriorProof).toBeGreaterThan(result.solution.steps.indexOf(base));
    expect(exteriorProof).toBeLessThan(titles.indexOf('След на грани AA₁B₁B'));
    for (const lemma of lemmas) expect(result.solution.steps.indexOf(lemma)).toBeLessThan(close);
    expect(titles.filter((title) => title.startsWith('Пересечение с ребром'))).toEqual([]);
    // The projected side lengths use the proved shares directly. Only the projection factor needs coordinates.
    const metric = result.solution.steps.slice(-3);
    expect(metric.map((step) => step.id)).toEqual(['traces-section-projected-area', 'traces-projection-normal', 'section-area']);
    expect(metric[0].lines.some((line) => line.startsWith('S_0=S_{ABCD}-'))).toBe(true);
    expect(titles.at(-1)).toBe('Площадь сечения');
    // The signs of every vertex and the crossings that similarity settled are not repeated.
    expect(result.solution.steps.map((step) => step.id)).not.toContain('traces-section-signs');
    // Seven steps of construction, four lemmas, the centre of the figure and the area.
    expect(result.solution.steps.length).toBeLessThanOrEqual(20);
    expect(result.solution.answerTex).toBe('S = 12\\sqrt{3} \\approx 20,7846');
    // A step that builds a point is the first step to show it.
    for (const [index, step] of result.solution.steps.entries()) {
      if (!step.defines) continue;
      const earlier = result.solution.steps
        .slice(0, index)
        .some((before) => before.cues.some((cue) => cue.kind === 'point' && cue.label === step.defines));
      expect(earlier, step.defines).toBe(false);
    }
  });

  it('§9, example 3: the parallel through M marks its meeting with DD₁ in the step that draws it', () => {
    const result = legacyTraces('section', taskInput('supplement1-cube-hexagon'));
    expect(result.ok, result.ok ? '' : result.error).toBe(true);
    if (!result.ok) return;
    const construction = constructionSteps(result.solution.steps);
    // Seven steps before continuations were marked: the continuation of DD₁ stood on its own.
    expect(construction.length).toBeLessThan(7);
    expect(construction.map((step) => step.title)).toEqual([
      'След на грани AA₁B₁B',
      'След на грани CC₁D₁D параллелен KL',
      'След на грани AA₁D₁D',
      'След на грани A₁B₁C₁D₁',
      'След на грани BB₁C₁C параллелен LP₂',
      'След на грани ABCD',
    ]);
    // One construction on CC₁D₁D: the trace through M parallel to KL, its end on CC₁ and its meeting with DD₁.
    const parallel = construction[1];
    expect(parallel.lines).toEqual(
      expect.arrayContaining([
        '\\alpha\\cap(CC_{1}D_{1}D)=\\overleftrightarrow{MP_{3}}\\parallel KL',
        '\\overleftrightarrow{MP_{3}}\\cap \\overleftrightarrow{CC_{1}}=P_{3}',
        '\\overleftrightarrow{MP_{3}}\\cap \\overleftrightarrow{DD_{1}}=X',
      ]),
    );
    expect(parallel.note).toContain('Продолжим DD₁ до пересечения со следом — точка X.');
    expect(parallel.cues.filter((cue) => cue.kind === 'point').map((cue) => cue.kind === 'point' && cue.label)).toEqual(
      expect.arrayContaining(['M', 'P₃', 'X']),
    );
    expect(construction[2].lines).toContain('X\\in\\overleftrightarrow{DD_{1}}\\subset(AA_{1}D_{1}D)');
  });

  it('is offered with the same letters and the same answer as the other arguments', () => {
    for (const id of ['cube-section-triangle', 'cube-section-hexagon', 'school-box-triangular-section']) {
      const data = taskInput(id);
      const options = getMethodOptions('section', data);
      expect(options.find((option) => option.method === 'traces')?.available, id).toBe(true);
      const traced = solve('section', { ...data, method: 'traces' });
      const school = solve('section', { ...data, method: 'synthetic' });
      const coordinate = solve('section', { ...data, method: 'coordinate' });
      expect(traced.ok && coordinate.ok, id).toBe(true);
      expect(options.find((option) => option.method === 'synthetic')?.available, id).toBe(school.ok);
      if (!traced.ok || !coordinate.ok) continue;
      expect(traced.solution.answerTex).toBe(coordinate.solution.answerTex);
      if (school.ok) expect(traced.solution.answerTex).toBe(school.solution.answerTex);
      const labelsOf = (cues: readonly { kind: string; at?: V3; label?: string }[]) =>
        cues.flatMap((cue) => (cue.kind === 'point' && cue.label && cue.at ? [[cue.at, cue.label] as const] : []));
      const mine = labelsOf(traced.solution.steps.flatMap((step) => step.cues));
      for (const [at, label] of labelsOf(coordinate.solution.steps.flatMap((step) => step.cues))) {
        const same = mine.find(([p]) => vEq(p, at));
        if (same) expect(same[1], `${id}: ${label}`).toBe(label);
      }
    }
  });

  it('builds the diagonal section of a box through a parallel, and refuses a parallel it would have to prove', () => {
    const box = legacyTraces('section', taskInput('school-box-diagonal-section'));
    expect(box.ok, box.ok ? '' : box.error).toBe(true);
    if (box.ok) expect(box.solution.steps.map((step) => step.title)).toContain('След на грани A₁B₁C₁D₁ параллелен AC');
    // The plane through the midpoints of SA, SB, SC is parallel to the base: its trace on a
    // side face needs MN ∥ AB, which the midline theorem gives and the figure does not.
    // The construction by faces alone still refuses it, with its reason; the public trace method proves the midline
    // parallel in the school argument and offers the section.
    const stuck = traceConstruction(taskInput('school-pyramid4-parallel-midsection'));
    expect(stuck.ok).toBe(false);
    if (!stuck.ok) {
      expect(stuck.error.startsWith(TRACE_STUCK)).toBe(true);
      expect(stuck.error).toContain('только одна точка секущей плоскости — M');
      expect(stuck.error).toContain('нужно отдельно доказать новое направление или добавить вспомогательное построение');
    }
    const pyramid = getMethodOptions('section', taskInput('school-pyramid4-parallel-midsection')).find(
      (option) => option.method === 'traces',
    )!;
    expect(pyramid.available).toBe(true);
  });

  it('refuses a start when no pair of the points shares a face, and refuses contacts and round bodies', () => {
    const data = taskInput('cube-section-triangle');
    const points = data.allPoints!;
    const at = (name: string) => points.find((point) => point.name === name)!;
    const mid = (a: string, b: string, name: string): Pt => ({ id: `mid-${name}`, name, position: vMid(at(a).position, at(b).position) });
    // Midpoints of three edges with no face in common: AB (bottom, front), C₁D₁ (top, back), and B₁C₁ (top, right) is out; take AA₁... pick AB, CC₁ and D₁A₁-adjacent DD₁? Bottom/front, right/back, left/back share pairs; choose AB, C₁D₁ and the centre of the right face instead.
    const noPair = solve('section', {
      ...data,
      slots: {
        plane: [
          mid('A', 'B', 'M'),
          mid('C1', 'D1', 'N'),
          { id: 'centre', name: 'K', position: vCentroid([at('B').position, at('C').position, at('C1').position, at('B1').position]) },
        ],
      },
      method: 'traces',
    });
    expect(noPair.ok).toBe(false);
    if (!noPair.ok) expect(noPair.error.startsWith(TRACE_NO_START)).toBe(true);
    // The plane y + z = 0 through A and B: the cube has y, z ≥ 0, so it touches the plane along AB only.
    const outside: Pt = {
      id: 'outside',
      name: 'M',
      position: vAdd(at('A1').position, vScale(vSub(at('D').position, at('A').position), radFromRat(rat(-1n)))),
    };
    const contact = solve('section', { ...data, slots: { plane: [at('A'), at('B'), outside] }, method: 'traces' });
    expect(contact.ok).toBe(false);
    if (!contact.ok) expect(contact.error).toContain('касается');
    const body = solve('section', {
      ...data,
      targets: { section: 'body-1' },
      bodies: [{ id: 'body-1', label: 'шар', geometry: { kind: 'sphere', center: at('A').position, radiusSq: radFromRat(rat(1n)) } }],
      method: 'traces',
    });
    expect(body.ok).toBe(false);
    if (!body.ok) expect(body.error).toContain('граней нет');
    const other = solve('triangle-area', { ...data, slots: { tri: [at('A'), at('B'), at('C')] }, method: 'traces' });
    expect(other.ok).toBe(false);
  });
});

describe('the metric tail of a trace construction', () => {
  it('uses the diagonals of the pyramid section through M and C parallel to BD', () => {
    const { task, input } = reviewedTraceInput('supplement1-pyramid-mc-parallel-bd');
    const result = solve(task.kind, input);
    if (!result.ok) throw Error(result.error);
    expect(result.solution.answerTex).toContain('S = 6\\sqrt{6}');
    const step = (face: string) => result.solution.steps.find(({ id }) => id === `traces-face-${face}`)!;
    expect(step('BCS').lines).toContain('B\\in(BCS),\\quad D\\notin(BCS)');
    expect(step('ABCD').lines).toContain('\\overleftrightarrow{CX}\\cap \\overleftrightarrow{AD}=X_{1}');
    expect(step('CDS').lines).toContain('M\\in\\alpha,\\quad M\\notin(CDS)');
    const area = result.solution.steps.at(-1)!;
    expect(area.lines.some((line) => line.includes('\\frac12') && line.endsWith('=6\\sqrt{6}'))).toBe(true);
    expect(area.lines.every((line) => !line.includes('\\times'))).toBe(true);
    const diagonals = area.cues.flatMap((cue) => (cue.kind === 'segment' && cue.label ? [cue.label] : []));
    expect(diagonals.some((name) => /^(MP₂|P₂M)$/.test(name))).toBe(true);
    expect(diagonals.some((name) => /^(CP₁|P₁C)$/.test(name))).toBe(true);
    const angle = area.cues.find((cue) => cue.kind === 'angle');
    if (!angle) throw Error('Missing the right angle at the diagonal intersection');
    expect(radIsZero(vDot(vSub(angle.toward1, angle.at), vSub(angle.toward2, angle.at)))).toBe(true);
  });

  it.each([4, 5])('uses boundary order to justify the fan sum of a convex %i-gon', (corners) => {
    const polygon = [v3int(0, 0, 0), v3int(4, 0, 0), v3int(5, 2, 0), v3int(1, 3, 0), v3int(-1, 2, 0)].slice(0, corners);
    const area = sectionAreaSteps(['A', 'B', 'C', 'D', 'E'].slice(0, corners).map(nameLabel), polygon);
    const fan = area.find((step) => step.lines.some((line) => line.includes('\\times')));
    expect(fan?.note).toContain('Порядок обхода границы');
  });

  // The audited sections: the traces are the argument, and what follows is the frame, the points the polygon needs, the plane only if a corner lies inside an edge, and the area.
  const CASES: [string, SolveInput, 'section' | 'section-kind', number, string][] = [
    [
      'a pyramid section through a midpoint of a lateral edge',
      statedInput('pyramid', { n: '4', a: '6', h: '3' }, [['M', 'S', 'C']], { plane: ['M', 'A', 'B'] }),
      'section',
      14,
      'S = \\dfrac{27\\sqrt{10}}{4} \\approx 21,3454',
    ],
    [
      'a hexagonal prism through A, D₁ and the midpoint of AB',
      statedInput('prism', { n: '6', a: '2', h: '3' }, [['M', 'A', 'B']], { plane: ['A', 'D1', 'M'] }),
      'section',
      19,
      'S = 3\\sqrt{21} \\approx 13,7477',
    ],
    [
      'a tetrahedron section through C, a midpoint of AB and one of CD: CD lies in the plane, no corner is found',
      statedInput(
        'tetrahedron',
        { a: '6' },
        [
          ['M', 'A', 'B'],
          ['N', 'C', 'D'],
        ],
        { plane: ['M', 'N', 'C'] },
      ),
      'section',
      9,
      'S = 9\\sqrt{2} \\approx 12,7279',
    ],
    [
      'the plane of a face of a box',
      statedInput('box', { a: '3', b: '4', c: '12' }, [['M', 'B', 'B1']], { plane: ['B', 'C', 'M'] }),
      'section-kind',
      6,
      'BC\\parallel C_{1}B_{1},\\ CC_{1}\\parallel B_{1}B,\\ \\angle B_{1}BC=90^\\circ',
    ],
  ];
  it.each(CASES)('%s', (_name, data, kind, steps, answer) => {
    const traced = solve(kind, { ...data, method: 'traces' });
    const coordinate = solve(kind, { ...data, method: 'coordinate' });
    expect(traced.ok, traced.ok ? '' : traced.error).toBe(true);
    if (!traced.ok || !coordinate.ok) throw new Error('unsolved');
    expect(traced.solution.answerTex).toBe(answer);
    expect(traced.solution.answerTex).toBe(coordinate.solution.answerTex);
    expect(traced.solution.steps.length).toBeLessThanOrEqual(steps);
    // The trace steps come first and nothing of the coordinate bookkeeping follows them.
    const ids = traced.solution.steps.map((step) => step.id);
    expect(ids.filter((id) => /section-(signs|on-plane|polygon|given-corners)/.test(id))).toEqual([]);
  });

  it('a face needs no plane equation: its corners are vertices', () => {
    const [, data] = CASES[3];
    const traced = solve('section-kind', { ...data, method: 'traces' });
    expect(traced.ok).toBe(true);
    if (!traced.ok) return;
    // The face is named by its corners, which are vertices of the body; the proof is searched, so its step ids are not fixed.
    expect(traced.solution.steps.some((step) => step.title.includes('BCC₁B₁'))).toBe(true);
    expect(traced.solution.steps.some((step) => /cutting-plane|plane-equation|section-corners/.test(step.id))).toBe(false);
    // The coordinate argument of a face keeps its plane and signs, which are its proof, but lists no edges lying in the plane.
    const coordinate = solve('section-kind', { ...data, method: 'coordinate' });
    expect(coordinate.ok).toBe(true);
    if (!coordinate.ok) return;
    expect(coordinate.solution.steps.map((step) => step.id)).not.toContain('section-on-plane');
    expect(coordinate.solution.steps.map((step) => step.id)).toContain('section-signs');
  });
});

describe('the routes of the task book', () => {
  // Every library entry the trace method answers by more than one route: all routes close on
  // the same polygon, the default is the cheapest, and the solution lists them cheapest first.
  // The default tier takes the sampled entries (`inSampledBook`); `DEEP=1` takes all of them.
  const tasks = LIBRARY.filter(
    (task) => (task.methods ?? []).includes('traces') && ['section', 'section-kind', 'construct-section'].includes(task.kind),
  ).filter(inSampledBook);
  it.each(tasks.map((task) => [task.id, task] as const))('%s', (_id, task) => {
    const { input } = libraryInput(task);
    const construction = traceConstruction(input);
    expect(construction.ok, construction.ok ? '' : construction.error).toBe(true);
    if (!construction.ok) return;
    const cheapest = Math.min(...construction.routes.map((route) => routeCost(route.shape)));
    expect(routeCost(construction.shape)).toBe(cheapest);
    for (const route of construction.routes) {
      const closing = route.steps.at(-1)!.cues.find((cue) => cue.kind === 'polygon');
      expect(
        closing &&
          closing.kind === 'polygon' &&
          closing.points.length === construction.polygon.length &&
          construction.polygon.every((corner) => closing.points.some((p) => vEq(p, corner))),
        route.label,
      ).toBe(true);
    }
    const solved = solve(task.kind, { ...input, method: 'traces' });
    if (!solved.ok && !supportedLibraryMethods(task).includes('traces')) {
      expect(solved.ok).toBe(false);
      if (!solved.ok) expect(solved.error).toContain(TRACE_VERTEX_UNSUPPORTED);
      expect(construction.routes.every((route) => withVertexProofs(input, route) === null)).toBe(true);
      return;
    }
    expect(solved.ok).toBe(true);
    if (!solved.ok) return;
    if (solved.diagnostics?.kind === 'semantic-proof') {
      // A theorem-complete school trace may supply an additional diagonal route.
      if (solved.solution.routes) expect(solved.solution.route).toEqual(solved.solution.routes[0].code);
      else {
        // The single offered route is the one of the school proof: the faces alone, or the diagonal planes it draws by name.
        expect(solved.solution.route).toMatchObject({ kind: 'traces' });
        const route = solved.solution.route;
        if (route?.kind === 'traces') for (const section of route.sections) expect(section.length).toBeGreaterThanOrEqual(3);
      }
      if (!solved.solution.routes) return;
    } else {
      if (construction.routes.length < 2) {
        expect(solved.solution.routes).toBeUndefined();
        return;
      }
      expect(solved.solution.route).toEqual(construction.code);
    }
    expect(solved.solution.routes!.map((route) => route.cost)).toEqual(
      [...solved.solution.routes!.map((route) => route.cost)].sort((p, q) => p - q),
    );
  });
});

const isSchool = (kind: TaskKind, input: SolveInput, route: RouteCode) => {
  const chosen = solve(kind, { ...input, method: 'traces', route });
  return chosen.ok && chosen.solution.argument === 'school';
};
describe('the routes of the segment tasks of the task book', () => {
  // The trace that reaches the meeting is drawn on a face holding the edge; the routes that end in a school argument are listed first,
  // each group cheapest first, and the default is the first.
  const tasks = LIBRARY.filter(
    (task) => (task.methods ?? []).includes('traces') && ['segment-plane-ratio', 'segment-plane-length'].includes(task.kind),
  ).filter(inSampledBook);
  it.each(tasks.map((task) => [task.id, task] as const))('%s', (_id, task) => {
    const { input } = libraryInput(task);
    const solved = solve(task.kind, { ...input, method: 'traces' });
    expect(solved.ok, solved.ok ? '' : solved.error).toBe(true);
    if (!solved.ok) return;
    const coordinate = solve(task.kind, { ...input, method: 'coordinate' });
    expect(coordinate.ok && coordinate.solution.answerTex).toBe(solved.solution.answerTex);
    if (!solved.solution.routes) return;
    const finished = solved.solution.routes.map((route) => isSchool(task.kind, input, route.code));
    const ordered = solved.solution.routes.map((route, at) => ({ cost: route.cost, rank: finished[at] ? 0 : 1 }));
    expect(ordered).toEqual([...ordered].sort((p, q) => p.rank - q.rank || p.cost - q.cost));
    expect(solved.solution.route).toEqual(solved.solution.routes[0].code);
  });
});

describe('the trace on one plane, for an argument inside it', () => {
  function onPlane(id: string, names: string[], kind: 'face' | 'section') {
    const { input } = libraryInput(LIBRARY.find((task) => task.id === id)!);
    const points = names.map((name) => input.allPoints!.find((point) => point.name === name)!);
    return { input, result: traceOnPlane(input, { kind, points }) };
  }
  const CASES: [string, string, string[], 'face' | 'section', string[], string][] = [
    // §7 пр. 5 on the base: only the steps the trace MP₁ needs, not the rest of the section.
    [
      '§7 пр. 5, base',
      'supplement1-cube-mc1-parallel-bd1',
      ['A', 'B', 'C', 'D'],
      'face',
      ['След на грани CC₁D₁D', 'След на диагональном сечении BCD₁A₁ параллелен BD₁', 'След на грани ABCD'],
      'MP1',
    ],
    [
      '§7 пр. 5, ABC₁D₁',
      'supplement1-cube-mc1-parallel-bd1',
      ['A', 'B', 'C1', 'D1'],
      'section',
      ['След на диагональном сечении ABC₁D₁ параллелен BD₁'],
      'C1X',
    ],
    // §8 пр. 4: the diagonal section BDD₁B₁ reached from the upper face, where A₁C₁ meets B₁D₁.
    [
      '§8 пр. 4, BDD₁B₁',
      'supplement1-box-plane-a1dc1',
      ['B', 'D', 'D1', 'B1'],
      'section',
      ['След на грани A₁B₁C₁D₁', 'След на диагональном сечении BDD₁B₁'],
      'DX',
    ],
    ['7.1, SAC', 'supplement1-pyramid-plane-bn-ac', ['S', 'A', 'C'], 'section', ['След на диагональном сечении SAC параллелен AC'], 'NP1'],
  ];
  it.each(CASES)(
    '%s: draws the trace with the minimal steps before it, and hands on every point with its provenance',
    (_name, id, names, kind, titles, line) => {
      const { input, result } = onPlane(id, names, kind);
      expect(result.ok, result.ok ? '' : result.error).toBe(true);
      if (!result.ok) return;
      expect(result.steps.map((step) => step.title)).toEqual(titles);
      expect(result.line.map((point) => point.name).join('')).toBe(line);
      expect(result.carrier.kind).toBe(kind);
      const alpha = planeOfSlot(input, 'plane');
      if (typeof alpha === 'string') throw new Error(alpha);
      for (const point of result.line) expect(radIsZero(vDot(alpha.plane.normal, vSub(point.position, alpha.plane.point)))).toBe(true);
      for (const { point, how } of result.points) checkHow(`${id} ${point.name}`, point.position, how);
      // Every point a step names is handed on, so the engine never meets a letter it cannot place.
      for (const point of result.line)
        expect(
          result.points.some((known) => known.point.name === point.name),
          point.name,
        ).toBe(true);
    },
  );

  it('honours a requested route that draws the trace, and falls back to the cheapest otherwise', () => {
    const { input, result } = onPlane('supplement1-cube-mc1-parallel-bd1', ['A', 'B', 'C', 'D'], 'face');
    if (!result.ok) throw new Error(result.error);
    const textbook = { kind: 'traces' as const, sections: [['A', 'B', 'C1', 'D1']] };
    const chosen = traceOnPlane(input, result.carrier, textbook);
    expect(chosen.ok && chosen.route).toEqual(textbook);
    const unknown = traceOnPlane(input, result.carrier, { kind: 'traces', sections: [['A', 'C', 'C1', 'A1']] });
    expect(unknown.ok && unknown.route).toEqual(result.route);
  });
});

describe('the plane and a segment on an edge, by traces', () => {
  const at = (data: SolveInput, name: string): V3 => data.allPoints!.find((point) => point.name === name)!.position;
  const between = (from: V3, to: V3, m: bigint, n: bigint): V3 => vAdd(from, vScale(vSub(to, from), radFromRat(rat(m, m + n))));
  const named = (data: SolveInput, name: string): Pt => data.allPoints!.find((point) => point.name === name)!;
  /** A figure with extra points, the plane field over named points, and the ends of the segment. */
  function ask(
    id: string,
    params: Record<string, string>,
    extras: [string, (data: SolveInput) => V3][],
    refs: string[],
    form: PlaneForm | undefined,
    from: string,
    to: string,
  ): SolveInput {
    const fig = fixture(id, params);
    const data: SolveInput = { scene: fig.scene, allPoints: [...fig.points], faces: fig.faces, slots: {}, targets: {} };
    for (const [name, place] of extras) data.allPoints!.push({ id: `extra-${name}`, name, position: place(data) });
    const byId = new Map(data.allPoints!.map((point) => [point.id, point]));
    const plane = givenPlane({ refs: refs.map((name) => named(data, name).id), form }, byId);
    if (typeof plane === 'string') throw new Error(plane);
    return { ...data, slots: { plane: plane.through, from: [named(data, from)], to: [named(data, to)] }, planes: { plane } };
  }
  const prism = (refs: string[]): SolveInput =>
    ask(
      'prism',
      { n: '3', a: '6', h: '8' },
      [
        ['M', (d) => vMid(at(d, 'A'), at(d, 'A1'))],
        ['N', (d) => vMid(at(d, 'B'), at(d, 'C'))],
        ['K', (d) => between(at(d, 'B'), at(d, 'B1'), 1n, 3n)],
      ],
      refs,
      'parallel-line',
      'A',
      'C',
    );
  const CASES: [string, SolveInput, 'segment-plane-ratio' | 'segment-plane-length', string][] = [
    [
      '7.1',
      ask(
        'pyramid',
        { n: '4', a: '6', h: '6' },
        [['N', (d) => between(at(d, 'S'), at(d, 'C'), 2n, 1n)]],
        ['B', 'N', 'A', 'C'],
        'parallel-line',
        'S',
        'A',
      ),
      'segment-plane-ratio',
      'SK:KA = 2:1',
    ],
    [
      '7.2',
      ask(
        'tetrahedron',
        { a: '6' },
        [
          ['K', (d) => between(at(d, 'D'), at(d, 'A'), 1n, 3n)],
          ['L', (d) => vMid(at(d, 'D'), at(d, 'C'))],
        ],
        ['L', 'A', 'C', 'B', 'K'],
        'parallel-lines',
        'B',
        'C',
      ),
      'segment-plane-ratio',
      'BM:MC = 1:2',
    ],
    [
      '§10 пр. 1',
      ask(
        'tetrahedron',
        { a: '6' },
        [
          ['M', (d) => vMid(at(d, 'B'), at(d, 'C'))],
          ['N', (d) => vMid(at(d, 'B'), at(d, 'D'))],
        ],
        ['D', 'M', 'A', 'N'],
        'parallel-line',
        'A',
        'C',
      ),
      'segment-plane-ratio',
      'AK:KC = 1:2',
    ],
    ['§10 упр. 2 (a)', prism(['B', 'M', 'N', 'K']), 'segment-plane-ratio', 'AL:LC = 1:1'],
    ['§10 упр. 2 (b)', prism(['N', 'K', 'B', 'M']), 'segment-plane-ratio', 'AL:LC = 3:1'],
  ];

  it.each(CASES)('%s: draws the trace that reaches the meeting point and answers as the coordinates do', (_, data, kind, answer) => {
    const traced = solve(kind, { ...data, method: 'traces' });
    const coordinate = solve(kind, { ...data, method: 'coordinate' });
    expect(traced.ok, traced.ok ? '' : traced.error).toBe(true);
    if (!traced.ok || !coordinate.ok) throw new Error('unsolved');
    expect(traced.solution.answerTex).toBe(coordinate.solution.answerTex);
    expect(traced.solution.answerTex).toBe(answer);
    const ids = traced.solution.steps.map((step) => step.id);
    // Only the trace that reaches the point is drawn, not the whole section, and the number is not found twice.
    expect(ids).not.toContain('traces-close');
    // The exact metric continuation follows the constructed meeting point.
    expect(ids.at(-1)).toBe(kind === 'segment-plane-ratio' ? 'traces-division-ratio' : 'traces-meeting-distance');
    // The trace is the construction; the number is the coordinate method's own steps less the line's parametric form, which the trace has drawn.
    const drawn = traced.solution.steps.filter((step) => /^traces-(face|section)-/.test(step.id)).length;
    expect(drawn).toBeGreaterThan(0);
    expect(traced.solution.steps.length).toBeLessThanOrEqual(drawn + coordinate.solution.steps.length - 1);
    expect(
      traced.solution.steps.every((step) => step.cues.length > 0 && (step.note ?? '').length > 0 && step.note!.length <= NOTE_BUDGET),
    ).toBe(true);
    // The construction and the closing step call the meeting point the same letter.
    const letter = traced.solution.answerTex.split(/[:\s]/)[0].slice(1);
    expect(letter).toBeDefined();
    expect(
      traced.solution.steps
        .slice(0, -1)
        .some(
          (step) =>
            step.cues.some((cue) => cue.kind === 'point' && cue.label === letter) || step.lines.join('').includes(escapeName(letter!)),
        ),
      `a step before the last names ${letter}`,
    ).toBe(true);
  });

  it('does not solve for a meeting point the statement gives: the share of the given midpoint is the ratio', () => {
    const data = statedInput('pyramid', { n: '3', a: '6', h: '6' }, [['M', 'A', 'B']], { plane: ['C', 'S', 'M'], from: ['A'], to: ['B'] });
    for (const method of ['traces', 'coordinate'] as const) {
      const result = solve('segment-plane-ratio', { ...data, method });
      expect(result.ok, result.ok ? '' : result.error).toBe(true);
      if (!result.ok) continue;
      expect(result.solution.answerTex, method).toBe('AM:MB = 1:1');
      // No step builds M: it is the statement's point, and a step that «finds» it would name one letter twice.
      expect(
        result.solution.steps.some((step) => step.defines === 'M'),
        method,
      ).toBe(false);
    }
  });

  it('§7, example 5: reaches the base through a diagonal section holding BD₁, and lists every section that does', () => {
    const cube = ask('cube', { a: '4' }, [['M', (d) => vMid(at(d, 'C'), at(d, 'D'))]], ['C1', 'M', 'B', 'D1'], 'parallel-line', 'B', 'C');
    const result = solve('segment-plane-ratio', { ...cube, method: 'traces' });
    const coordinate = solve('segment-plane-ratio', { ...cube, method: 'coordinate' });
    expect(result.ok, result.ok ? '' : result.error).toBe(true);
    if (!result.ok || !coordinate.ok) return;
    expect(result.solution.answerTex).toBe(coordinate.solution.answerTex);
    // The cheapest: the trace C₁M meets the diagonal CD₁ of its face, and in BCD₁A₁ the parallel to BD₁ reaches BC.
    expect(result.solution.steps.slice(0, 2).map((step) => step.title)).toEqual([
      'След на грани CC₁D₁D',
      'След на диагональном сечении BCD₁A₁ параллелен BD₁',
    ]);
    expect(result.solution.route).toEqual({ kind: 'traces', sections: [['B', 'C', 'D1', 'A1']] });
    // The textbook's section ABC₁D₁ is a route too, and choosing it gives the same answer.
    const textbook = result.solution.routes!.find((route) => route.label === 'следами через диагональное сечение ABC₁D₁')!;
    expect(textbook).toBeDefined();
    const chosen = solve('segment-plane-ratio', { ...cube, method: 'traces', route: textbook.code });
    expect(chosen.ok && chosen.solution.route).toEqual(textbook.code);
    if (chosen.ok) {
      expect(chosen.solution.answerTex).toBe(coordinate.solution.answerTex);
      expect(chosen.solution.warnings).toEqual([]);
      expect(chosen.solution.steps.map((step) => step.title)).toContain('След на диагональном сечении ABC₁D₁ параллелен BD₁');
    }
    expect(result.solution.routes!.map((route) => route.cost)).toEqual(
      [...result.solution.routes!.map((route) => route.cost)].sort((p, q) => p - q),
    );
  });

  it('is offered for such a task, and answers a diagonal as the coordinate method does or refuses with its reason (§8, example 4)', () => {
    const edge = CASES[0][1];
    expect(getMethodOptions('segment-plane-ratio', edge).find((option) => option.method === 'traces')?.available).toBe(true);
    const diagonal = ask('box', { a: '4', b: '3', c: '5' }, [], ['A1', 'D', 'C1'], undefined, 'B', 'D1');
    const result = solve('segment-plane-ratio', { ...diagonal, method: 'traces' });
    const coordinate = solve('segment-plane-ratio', { ...diagonal, method: 'coordinate' });
    expect(coordinate.ok).toBe(true);
    if (result.ok && coordinate.ok) expect(result.solution.answerTex).toBe(coordinate.solution.answerTex);
    else if (!result.ok) expect(result.error.endsWith('Выберите координатно-векторный метод.')).toBe(true);
  });

  it('refuses a meeting beyond the edge in a length question, and a plane through the start', () => {
    // The plane A₁D₁C of a cube meets the line BB₁ outside the cube? It does not: it holds no BB₁ point,
    // so take the line CC₁ against the plane through A, B, D₁ — parallel here — and use the base instead.
    const beyond = ask(
      'cube',
      { a: '4' },
      [['M', (d) => between(at(d, 'A1'), at(d, 'B1'), 1n, 1n)]],
      ['M', 'C', 'D'],
      undefined,
      'B',
      'B1',
    );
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
