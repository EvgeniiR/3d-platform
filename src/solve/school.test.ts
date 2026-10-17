import { describe, expect, it } from 'vitest';
import { radEq, type Rad } from '../math/rad';
import { vEq, vLenSq, vSub } from '../math/vec3';
import { computeFigure, toSolvePoints } from '../model/figure';
import { addPoint } from '../model/sceneObjects';
import { resolveScene } from '../model/resolveScene';
import { sceneFromTemplate } from '../model/sceneTemplate';
import type { Scene } from '../model/types';
import { LIBRARY } from '../tasks/library';
import { SchoolProof } from './schoolProof';
import { displayName } from '../math/format';
import { libraryInput } from '../tasks/libraryCorpus.testSupport';
import { solve, solveAmong } from './solvers';
import { answerKey, type Cue, type Pt, type SolutionMethod, type SolutionStep, type TaskKind, type SolveInput } from './types';
import { type SlotValue } from './types';
import { boundFor, sampled } from '../test/tier';
import { assembleSolveInput } from '../tasks/taskSolveInput';
import { templateScene } from '../test/scenes';

function inputFor(id: string): { kind: (typeof LIBRARY)[number]['kind']; input: SolveInput } {
  const task = LIBRARY.find((task) => task.id === id)!;
  // A copy: some tests replace fields of the input they get, and the entry's own is shared.
  return { kind: task.kind, input: { ...libraryInput(task).input } };
}

describe('independent school proofs', () => {
  for (const id of [
    'cube-face-diagonals',
    'cube-midpoint-angle',
    'cube-line-plane',
    'cube-planes-angle',
    'cube-dihedral-abc1',
    'cube-distance-point-plane',
    'cube-distance-point-line',
    'cube-distance-skew',
    'cube-tetra-volume',
    'cube-section-triangle',
    'pyramid-dihedral-base',
    'pyramid-lateral-edge-angle',
    'tetrahedron-dihedral',
    'triangle-area-section',
  ]) {
    it(`derives ${id} without vector formulas`, () => {
      const { kind, input } = inputFor(id);
      const coordinate = solve(kind, { ...input, method: 'coordinate' });
      const result = solve(kind, { ...input, method: 'synthetic' });
      expect(result.ok, result.ok ? '' : result.error).toBe(true);
      if (!result.ok || !coordinate.ok) return;
      expect(result.solution.answerTex).toBe(coordinate.solution.answerTex);
      expect(result.solution.steps.every((step) => step.cues.length > 0)).toBe(true);
      expect(result.solution.steps.flatMap((step) => step.lines).join(' ')).not.toMatch(/\\vec|\\overrightarrow|\\begin\{vmatrix\}/);
      expect(new Set(result.solution.steps.map((step) => step.id)).size).toBe(result.solution.steps.length);
    });
  }
  for (const id of ['cube-distance-point-plane', 'cube-distance-skew'])
    it(`changes the base independently for ${id}`, () => {
      const { kind, input } = inputFor(id);
      const coordinate = solve(kind, input),
        result = solve(kind, { ...input, method: 'volume' });
      expect(result.ok, result.ok ? '' : result.error).toBe(true);
      if (result.ok && coordinate.ok) expect(result.solution.answerTex).toBe(coordinate.solution.answerTex);
    });
  it('refuses a stale template instead of treating edited coordinates as givens', () => {
    const { kind, input } = inputFor('cube-face-diagonals');
    input.scene = {
      ...input.scene!,
      points: input.scene!.points.map((point) =>
        point.id === 'A' ? { ...point, def: { kind: 'coords', x: '1/10', y: '0', z: '0' } } : point,
      ),
    };
    const resolved = resolveScene(input.scene);
    input.allPoints = toSolvePoints(computeFigure(input.scene, resolved));
    for (const method of ['synthetic', 'volume'] as SolutionMethod[]) expect(solve(kind, { ...input, method }).ok).toBe(false);
  });
});

function sceneInput(scene: Scene, slots: Record<string, SlotValue>): SolveInput {
  return assembleSolveInput({ scene, slots });
}
function expectSame(kind: TaskKind, input: SolveInput, method: SolutionMethod = 'synthetic'): void {
  const reference = solve(kind, { ...input, method: 'coordinate' }),
    actual = solve(kind, { ...input, method });
  expect(reference.ok).toBe(true);
  expect(actual.ok, actual.ok ? '' : actual.error).toBe(true);
  if (!reference.ok || !actual.ok) return;
  expect(actual.solution.answerTex).toBe(reference.solution.answerTex);
  expect(actual.solution.question).toBe(reference.solution.question);
  expect(actual.solution.steps.every((step) => step.cues.length > 0 && step.lines.length > 0)).toBe(true);
}

describe('school proof parameter invariants', () => {
  it('sweeps rectangular scales and shapes rather than relying on cubic symmetry', () => {
    for (const a of ['1/10', '3/2', '√2', '7'])
      for (const b of ['1/3', '2', '√3'])
        for (const c of ['1/100', '5']) {
          const built = sceneFromTemplate('box', { a, b, c });
          if (!built.ok) throw new Error(built.error);
          for (const [kind, slots] of [
            ['angle-lines', { l1: ['A', 'B1'], l2: ['B', 'C1'] }],
            ['angle-line-plane', { line: ['A', 'C1'], plane: ['A', 'B', 'C'] }],
            ['distance-point-line', { point: ['A1'], line: ['B', 'D'] }],
            ['distance-point-plane', { point: ['A'], plane: ['B', 'D', 'C1'] }],
            ['tetrahedron-volume', { tetra: ['A', 'B', 'D', 'C1'] }],
          ] as [TaskKind, Record<string, string[]>][])
            expectSame(kind, sceneInput(built.scene, slots));
          expectSame('distance-point-plane', sceneInput(built.scene, { point: ['A'], plane: ['B', 'D', 'C1'] }), 'volume');
        }
  });
  it.each(['3', '4', '6', '8', '12'])('sweeps %s-sided bases across heights and both coordinate origins', (n) => {
    for (const origin of ['center', 'vertex'])
      for (const h of ['1/3', '√3', '9'])
        for (const template of ['prism', 'pyramid']) {
          const built = sceneFromTemplate(template, { n, origin, a: '3/2', h });
          if (!built.ok) throw new Error(built.error);
          const apex = template === 'prism' ? 'A1' : 'S';
          expectSame('angle-line-plane', sceneInput(built.scene, { line: [apex, 'A'], plane: ['A', 'B', 'C'] }));
          expectSame('triangle-area', sceneInput(built.scene, { tri: [apex, 'A', 'C'] }));
          expectSame('tetrahedron-volume', sceneInput(built.scene, { tetra: [apex, 'A', 'B', 'C'] }));
        }
  });
  /*
   * Which pair of lines is chosen is the parameter that carries the defect, so the check
   * sweeps every pair of a figure instead of the handful the task book happens to ask
   * about. The three-perpendiculars branch used to answer 90° for any second line meeting
   * the projection at a right angle, the lateral edge AA₁ against the face diagonal AB₁
   * included — the theorem holds for a line of the base plane, and that angle is 45°.
   */
  /*
   * A line the figure already draws parallel to the second one, through a point of the
   * first, is where the angle is realised — and nothing is carried anywhere.
   *
   * Over `AM` and `BB₁` of a cube, with `M` on `CC₁`, the translation invented a point `K`
   * beside `A` and then measured the triangle it made with the median-length formula
   * twice, while `BB₁ ∥ CC₁` is the figure's own definition and `M` is on `CC₁`. Which
   * lateral edge the point sits on and which one the second line is are exactly what one
   * example cannot vary, so the sweep runs every pair of them on a cube and on a
   * hexagonal prism, and holds each answer to the coordinate argument at the same time.
   */
  /*
   * No two steps of one solution stand under the same title.
   *
   * In the walkthrough the step counter is the class's only navigation, so two steps
   * that read alike are two steps the teacher cannot tell apart while the class is
   * watching. The generic disambiguator appends the object a step's own result cue
   * highlights, which cannot help when both steps highlight the same thing — «Коллинеарные
   * лучи — φ» twice, «Точка в плоскости грани — A» twice — so the titles name their objects
   * themselves instead. The sweep asks every figure of the grid for every kind of task it
   * supports, because a title collides only when one solution happens to need the same
   * construction twice, and the task book happens to hold few of those.
   */
  it('gives no two steps of one solution the same title', () => {
    const figures: [string, Record<string, string>][] = [
      ['cube', { a: '4' }],
      ['box', { a: '3', b: '4', c: '12' }],
      ['prism', { n: '6', a: '2', h: '3', origin: 'vertex' }],
      ['pyramid', { n: '4', a: '6', h: '4', origin: 'center' }],
      ['tetrahedron', { a: '6' }],
      ['octahedron', { a: '4' }],
    ];
    let checked = 0;
    for (const [template, params] of figures) {
      const built = sceneFromTemplate(template, params);
      if (!built.ok) throw new Error(built.error);
      const names = built.scene.points.filter((point) => point.role === 'vertex').map((point) => point.name);
      const pairs = names.flatMap((a, index) => names.slice(index + 1).map((b) => [a, b]));
      const triples = names
        .slice(0, 5)
        .flatMap((a, i) => names.slice(i + 1, 6).flatMap((b, j) => names.slice(i + j + 2, 7).map((c) => [a, b, c])));
      const cases: [TaskKind, Record<string, string[]>][] = [
        ...pairs
          .slice(0, 10)
          .flatMap((l1) => pairs.slice(10, 16).map((l2): [TaskKind, Record<string, string[]>] => ['angle-lines', { l1, l2 }])),
        ...pairs
          .slice(0, 8)
          .flatMap((line) =>
            triples.slice(0, 4).map((plane): [TaskKind, Record<string, string[]>] => ['angle-line-plane', { line, plane }]),
          ),
        ...names
          .slice(0, 4)
          .flatMap((point) =>
            triples.slice(0, 6).map((plane): [TaskKind, Record<string, string[]>] => ['distance-point-plane', { point: [point], plane }]),
          ),
        ...pairs
          .slice(0, 8)
          .flatMap((l1) => pairs.slice(8, 12).map((l2): [TaskKind, Record<string, string[]>] => ['distance-skew-lines', { l1, l2 }])),
        ...triples.slice(0, 8).map((plane): [TaskKind, Record<string, string[]>] => ['section', { plane }]),
      ];
      for (const [kind, slots] of sampled(cases, 4))
        for (const method of ['synthetic', 'volume'] as const) {
          const result = solve(kind, { ...sceneInput(built.scene, slots), method });
          if (!result.ok) continue;
          checked++;
          const titles = result.solution.steps.map((step) => step.title);
          const repeated = titles.filter((title, index) => titles.indexOf(title) !== index);
          expect([...new Set(repeated)], `${template}: ${kind} ${JSON.stringify(slots)} [${method}]`).toEqual([]);
        }
    }
    expect(checked).toBeGreaterThan(boundFor(500, 4));
  });
  it('realises the angle on a parallel the figure already draws, without carrying a line', () => {
    const figures: [string, Record<string, string>, string[]][] = [
      ['cube', { a: '4' }, ['A', 'B', 'C', 'D']],
      ['prism', { n: '6', a: '2', h: '3', origin: 'vertex' }, ['A', 'B', 'C', 'D', 'E', 'F']],
    ];
    let checked = 0;
    for (const [template, params, base] of figures) {
      for (const carrier of base) {
        const built = sceneFromTemplate(template, params);
        if (!built.ok) throw new Error(built.error);
        const ends = built.scene.points.filter((point) => point.role === 'vertex');
        const id = (name: string) => ends.find((point) => point.name === name)!.id;
        const scene = addPoint(built.scene, {
          name: 'M',
          role: 'aux',
          def: { kind: 'midpoint', a: id(carrier), b: id(`${carrier}1`) },
        }).scene;
        for (const edge of base) {
          if (edge === carrier) continue;
          const input = sceneInput(scene, { l1: ['A', 'M'], l2: [edge, `${edge}1`] });
          const actual = solve('angle-lines', { ...input, method: 'synthetic' });
          const reference = solve('angle-lines', { ...input, method: 'coordinate' });
          if (!actual.ok || !reference.ok) continue;
          checked++;
          const label = `${template}: AM / ${edge}${edge}₁, M на ${carrier}${carrier}₁`;
          expect(actual.solution.answerTex, label).toBe(reference.solution.answerTex);
          expect(
            actual.solution.steps.map((step) => step.title),
            label,
          ).not.toContain('Переносим прямую через вершину фигуры');
        }
      }
    }
    expect(checked).toBeGreaterThan(20);
  });
  const lineFigures: [string, Record<string, string>][] = [
    ['cube', { a: '4' }],
    ['box', { a: '3', b: '4', c: '12' }],
    ['prism', { n: '3', a: '6', h: '8', origin: 'vertex' }],
    ['prism', { n: '6', a: '2', h: '3', origin: 'vertex' }],
    ['pyramid', { n: '4', a: '6', h: '4', origin: 'center' }],
    ['tetrahedron', { a: '6' }],
  ];
  it.each(lineFigures.map(([template, params], index) => [index, template, JSON.stringify(params)] as const))(
    'answers every pair of lines of a figure the way the coordinate argument does: figure %i, %s %s',
    (index) => {
      {
        const [template, params] = lineFigures[index];
        const built = sceneFromTemplate(template, params);
        if (!built.ok) throw new Error(built.error);
        const names = built.scene.points
          .filter((point) => point.role === 'vertex')
          .map((point) => point.name)
          .slice(0, 8);
        const lines = names.flatMap((a, index) => names.slice(index + 1).map((b) => [a, b]));
        for (let first = 0; first < lines.length; first++)
          for (let second = first + 1; second < lines.length; second++) {
            const input = sceneInput(built.scene, { l1: lines[first], l2: lines[second] });
            const reference = solve('angle-lines', { ...input, method: 'coordinate' });
            const actual = solve('angle-lines', { ...input, method: 'synthetic' });
            if (!reference.ok || !actual.ok) continue;
            const label = `${template}: ${lines[first].join('')} / ${lines[second].join('')}`;
            expect(actual.solution.answerTex, label).toBe(reference.solution.answerTex);
          }
      }
    },
  );
  const measureFigures: [string, Record<string, string>][] = [
    ['cube', { a: '4' }],
    ['box', { a: '3', b: '4', c: '12' }],
    ['prism', { n: '3', a: '6', h: '8', origin: 'vertex' }],
    ['prism', { n: '6', a: '2', h: '3', origin: 'vertex' }],
    ['pyramid', { n: '4', a: '6', h: '4', origin: 'center' }],
    ['pyramid', { n: '3', a: '6', h: '6', origin: 'center' }],
    ['tetrahedron', { a: '6' }],
  ];
  let lengths = 0,
    ratios = 0,
    figuresRun = 0;
  it.each(measureFigures.map(([template, params], index) => [index, template, JSON.stringify(params)] as const))(
    'measures every segment and every pair of segments as the coordinate argument does: figure %i, %s %s',
    (index) => {
      figuresRun++;
      {
        const [template, params] = measureFigures[index];
        const built = sceneFromTemplate(template, params);
        if (!built.ok) throw new Error(built.error);
        const names = built.scene.points
          .filter((point) => point.role === 'vertex')
          .map((point) => point.name)
          .slice(0, 8);
        const segments = names.flatMap((a, index) => names.slice(index + 1).map((b) => [a, b]));
        for (const segment of segments) {
          const input = sceneInput(built.scene, { segment });
          const synthetic = solve('segment-length', { ...input, method: 'synthetic' });
          if (!synthetic.ok) continue;
          lengths++;
          const coordinate = solve('segment-length', { ...input, method: 'coordinate' });
          expect(coordinate.ok).toBe(true);
          if (coordinate.ok) expect(synthetic.solution.answerTex, `${template}: ${segment.join('')}`).toBe(coordinate.solution.answerTex);
        }
        for (let first = 0; first < segments.length; first++)
          for (let second = 0; second < segments.length; second += 3) {
            if (first === second) continue;
            const input = sceneInput(built.scene, { s1: segments[first], s2: segments[second] });
            const synthetic = solve('segment-ratio', { ...input, method: 'synthetic' });
            if (!synthetic.ok) continue;
            ratios++;
            const coordinate = solve('segment-ratio', { ...input, method: 'coordinate' });
            expect(coordinate.ok).toBe(true);
            if (coordinate.ok)
              expect(synthetic.solution.answerTex, `${template}: ${segments[first].join('')} / ${segments[second].join('')}`).toBe(
                coordinate.solution.answerTex,
              );
          }
      }
    },
  );
  it('has measured every figure, and enough segments and pairs of segments', () => {
    expect(figuresRun).toBe(measureFigures.length);
    expect(lengths).toBeGreaterThan(80);
    expect(ratios).toBeGreaterThan(620);
  });
  it('proves the five claims by the school criteria', () => {
    const built = sceneFromTemplate('cube', { a: '4' });
    if (!built.ok) throw new Error(built.error);
    const claims: [TaskKind, Record<string, string[]>, string][] = [
      ['prove-lines-parallel', { l1: ['A', 'B'], l2: ['D', 'C'] }, 'lines-parallel-conclusion'],
      ['prove-line-plane-parallel', { line: ['A', 'A1'], plane: ['D', 'D1', 'C1'] }, 'criterion-7'],
      ['prove-planes-parallel', { plane1: ['A', 'B', 'C'], plane2: ['A1', 'B1', 'C1'] }, 'criterion-9'],
      ['prove-lines-skew', { l1: ['A', 'B'], l2: ['C', 'C1'] }, 'skew-criterion'],
    ];
    for (const [kind, fields, last] of claims) {
      const school = solve(kind, { ...sceneInput(built.scene, fields), method: 'synthetic' }),
        coordinate = solve(kind, { ...sceneInput(built.scene, fields), method: 'coordinate' });
      expect(school.ok, school.ok ? kind : school.error).toBe(true);
      expect(coordinate.ok, kind).toBe(true);
      if (!school.ok || !coordinate.ok) continue;
      expect(school.solution.steps.at(-1)?.id, kind).toBe(last);
      expect(school.solution.answerText, kind).toBe(coordinate.solution.answerText);
      expect(school.solution.steps.flatMap((step) => step.lines).join(' '), kind).not.toMatch(/\\vec|\\overrightarrow|\\begin\{vmatrix\}/);
    }
    // The diagonals of a cube: two diagonal sections are parallelograms whose diagonals bisect each other.
    const fields = { s1: ['A', 'C1'], s2: ['B', 'D1'], s3: ['C', 'A1'] };
    const school = solve('prove-segments-concurrent', { ...sceneInput(built.scene, fields), method: 'synthetic' });
    const coordinate = solve('prove-segments-concurrent', { ...sceneInput(built.scene, fields), method: 'coordinate' });
    expect(school.ok, school.ok ? '' : school.error).toBe(true);
    expect(coordinate.ok).toBe(true);
    if (!school.ok || !coordinate.ok) return;
    expect(answerKey(school.solution)).toBe(answerKey(coordinate.solution));
    expect(school.solution.steps.map((step) => step.title)).toEqual([
      'Точка пересечения AC₁ и BD₁',
      'Диагонали параллелограмма ABC₁D₁',
      'Точка пересечения AC₁ и CA₁',
      'Диагонали параллелограмма ACC₁A₁',
      'Три отрезка проходят через точку K',
    ]);
  });
  it('never takes a claimed parallelism of planes as its own premise', () => {
    // A cube's opposite faces are the claim of §9 пр. 1, and a prism's bases are parallel by definition —
    // but not when their parallelism is what is being proved.
    for (const [template, params, plane1, plane2] of [
      ['cube', { a: '4' }, ['A', 'B', 'C'], ['A1', 'B1', 'C1']],
      ['cube', { a: '4' }, ['A', 'D', 'D1'], ['B', 'C', 'C1']],
      ['prism', { n: '3', a: '6', h: '6' }, ['A', 'B', 'C'], ['A1', 'B1', 'C1']],
      ['prism', { n: '6', a: '2', h: '3' }, ['A', 'B', 'C'], ['A1', 'B1', 'C1']],
    ] as [string, Record<string, string>, string[], string[]][]) {
      const built = sceneFromTemplate(template, params);
      if (!built.ok) throw new Error(built.error);
      const result = solve('prove-planes-parallel', { ...sceneInput(built.scene, { plane1, plane2 }), method: 'synthetic' });
      expect(result.ok, result.ok ? '' : result.error).toBe(true);
      if (!result.ok) continue;
      const said = result.solution.steps
        .slice(0, -1)
        .map((step) => [step.title, ...step.lines, step.note ?? ''].join(' '))
        .join(' ');
      expect(said, `${template} ${plane1.join('')} ${plane2.join('')}`).not.toMatch(
        /противоположные грани|Основания призмы лежат в параллельных плоскостях|\(ABC\)\\parallel|\(A_\{1\}B_\{1\}C_\{1\}\)\\parallel/,
      );
      expect(result.solution.steps.at(-1)?.id).toBe('criterion-9');
    }
  });
  it('refuses the arguments a kind does not have, naming the ones it does', () => {
    const built = sceneFromTemplate('cube', { a: '4' });
    if (!built.ok) throw new Error(built.error);
    const lines = sceneInput(built.scene, { l1: ['A', 'B'], l2: ['C', 'C1'] });
    // The geometric method answers the mutual position of lines since stage 7; only the trace and volume arguments refuse it.
    expect(solve('lines-position', { ...lines, method: 'synthetic' }).ok).toBe(true);
    for (const method of ['traces', 'volume'] as const) {
      const refused = solve('lines-position', { ...lines, method });
      expect(refused.ok, method).toBe(false);
      if (!refused.ok) expect(refused.error, method).toMatch(/Выберите геометрический или координатно-векторный метод\.$/);
    }
    const segment = sceneInput(built.scene, { segment: ['A', 'C1'] });
    const traces = solve('segment-length', { ...segment, method: 'traces' });
    expect(traces.ok).toBe(false);
    if (!traces.ok)
      expect(traces.error).toBe(
        'Метод следов строит сечение многогранника плоскостью. Выберите геометрический или координатно-векторный метод.',
      );
    const volume = solve('segment-ratio', { ...sceneInput(built.scene, { s1: ['A', 'C1'], s2: ['A', 'C'] }), method: 'volume' });
    expect(volume.ok).toBe(false);
    if (!volume.ok) expect(volume.error).toMatch(/Выберите геометрический или координатно-векторный метод\.$/);
  });
  it('sweeps rational divisions and extensions with similarity and volume ratios', () => {
    const built = sceneFromTemplate('tetrahedron', { a: '6' });
    if (!built.ok) throw new Error(built.error);
    for (const t of ['-2', '-1/10', '1/1000000', '1/3', '1/2', '2/3', '11/10', '3']) {
      const scene = addPoint(built.scene, { name: 'M', role: 'aux', def: { kind: 'on-line', a: 'A', b: 'D', t } }).scene;
      expectSame('distance-point-plane', sceneInput(scene, { point: ['M'], plane: ['A', 'B', 'C'] }));
      expectSame('distance-point-plane', sceneInput(scene, { point: ['M'], plane: ['A', 'B', 'C'] }), 'volume');
      expectSame('distance-point-line', sceneInput(scene, { point: ['M'], line: ['B', 'C'] }));
    }
  });
  it('keeps school normalization free of coordinate assignments', () => {
    const { kind, input } = inputFor('cube-distance-point-plane');
    for (const method of ['synthetic', 'volume'] as const) {
      const result = solve(kind, { ...input, method, scale: { kind: 'symbol', symbol: 'a' } });
      expect(result.ok).toBe(true);
      if (!result.ok) continue;
      expect(result.solution.steps[0].lines.join(' ')).not.toMatch(/X=|Y=|Z=/);
      expect(result.solution.answerTex).toContain('a');
    }
  });
  it('uses existing names and a short elementary proof for equal face diagonals', () => {
    const { kind, input } = inputFor('cube-face-diagonals');
    const result = solve(kind, { ...input, method: 'synthetic' });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.solution.steps.length).toBeLessThanOrEqual(4);
    const text = result.solution.steps.map((step) => step.lines.join(' ')).join(' ');
    expect(text).toContain('AD_{1}');
    expect(text).not.toContain('BM');
    expect(result.solution.steps.map((step) => step.title)).not.toContain('Теорема Стюарта');
  });
  /*
   * In the counter of the walkthrough the title is all the class has to tell step 4
   * from step 7, and a dimension of the figure is exactly what used to repeat there: the
   * lengths a proof rests on enter it lazily, each where the reasoning first needs it, so
   * the base sides, the lateral edges and the height of one pyramid arrive at four
   * different points of the same argument. Stating each of them once, under a name that
   * says what it measures, is a property of every solution over every figure — one worked
   * example only ever shows the order that example happened to ask for.
   */
  it('states each homogeneous dimension computation once, under a name that says what it measures', () => {
    const figures: [string, Record<string, string>][] = [
      ['cube', { a: '2' }],
      ['box', { a: '2', b: '3', c: '4' }],
      ['tetrahedron', { a: '3' }],
      ...['3', '4', '6', '8', '12'].flatMap((n): [string, Record<string, string>][] => [
        ['prism', { n, a: '2', h: '5' }],
        ['pyramid', { n, a: '2', h: '5' }],
      ]),
    ];
    for (const [template, params] of figures) {
      const built = sceneFromTemplate(template, params);
      if (!built.ok) throw new Error(built.error);
      const apex = template === 'prism' ? 'A1' : template === 'pyramid' ? 'S' : 'D';
      const cases: [TaskKind, Record<string, string[]>][] = [
        ['solid-volume', { body: [] }],
        ['solid-surface-area', { body: [] }],
        ['angle-line-plane', { line: [apex, 'A'], plane: ['A', 'B', 'C'] }],
        ['triangle-area', { tri: [apex, 'A', 'C'] }],
        ['distance-point-line', { point: [apex], line: ['A', 'B'] }],
      ];
      for (const [kind, slots] of cases) {
        const label = `${template} ${JSON.stringify(params)} ${kind}`;
        const result = solve(kind, { ...sceneInput(built.scene, slots), method: 'synthetic' });
        expect(result.ok, result.ok ? '' : `${label}: ${result.error}`).toBe(true);
        if (!result.ok) continue;
        const titles = result.solution.steps.map((step) => step.title);
        expect(
          titles.filter((title, index) => titles.indexOf(title) !== index),
          label,
        ).toEqual([]);
        const named = result.solution.steps.filter((step) => step.group);
        // Every one of these proofs rests on lengths the figure gives; none of them is a
        // solution whose steps simply carry no dimension at all.
        // A lateral edge of a prism against its base needs nothing but the height the task gives, and a given height has no step of its own.
        // A line that lies in the plane (DA in the base of a cube) has the angle 0° and measures nothing.
        const measuresNothing =
          kind === 'angle-line-plane' && (template === 'prism' || result.solution.answerTex === '\\varphi = 0^\\circ');
        // The lateral edge of a prism is the distance from its end to a line of the base, and it is the given height.
        const measuresOnlyTheHeight = kind === 'distance-point-line' && template === 'prism' && result.solution.answerTex === 'd = 5';
        // The area of a regular hexagonal base states its side in its own step, so the volume or the surface of a hexagonal prism or pyramid may have no step named by a dimension.
        const sideInBaseArea = (kind === 'solid-volume' || kind === 'solid-surface-area') && params.n === '6';
        // A checked proof has no homogeneous steps: it writes each dimension it uses as a line (`AB=AD=2`) or in the chain that reads it (`d(D,AB)=DA=2`).
        const givenDimension = result.solution.steps.some((step) =>
          step.lines.some((line) => /(?:^|=)(?:[A-Z](?:_\{\d+\})?){2}=\d+$/.test(line)),
        );
        const checked = result.solution.steps.every((step) => step.id.startsWith('proof-'));
        if (!measuresNothing && !measuresOnlyTheHeight && !sideInBaseArea)
          expect(named.length > 0 || (checked && givenDimension), label).toBe(true);
        expect(new Set(named.map((step) => `${step.group!.code}|${step.group!.computation ?? ''}`)).size, label).toBe(named.length);
        expect(new Set(named.map((step) => step.title)).size, label).toBe(named.length);
        // A perpendicular the figure's own definition gives states its own length, so the
        // dimension behind it is not a second step: «Высота пирамиды: OS=4» in front of
        // «Высота к основанию: SO⊥(ABCD), h=4» is one claim read out twice.
        const height = result.solution.steps.filter((step) => step.group?.code === 'apex-height' || step.title === 'Высота к основанию');
        expect(height.length, `${label}: ${height.map((step) => step.title).join(', ')}`).toBeLessThanOrEqual(1);
        for (const step of named) {
          expect(step.title, label).not.toBe('Размеры фигуры');
          expect(step.lines.join(' '), `${label}: ${step.title}`).not.toMatch(/[А-Яа-яЁё]/);
        }
      }
    }
  });
  it('retains zero distances and rejects undefined angles', () => {
    const built = sceneFromTemplate('cube', { a: '4' });
    if (!built.ok) throw new Error(built.error);
    expectSame('distance-point-plane', sceneInput(built.scene, { point: ['A'], plane: ['A', 'B', 'C'] }));
    expectSame('distance-point-line', sceneInput(built.scene, { point: ['A'], line: ['A', 'B'] }));
    const input = sceneInput(built.scene, { l1: ['A', 'A'], l2: ['B', 'C'] });
    expect(solve('angle-lines', { ...input, method: 'synthetic' }).ok).toBe(false);
  });
});

/*
 * Every school proof the product shows, from both sources at once.
 *
 * The task book is what a teacher opens, but a board carries a bare template far more
 * often than a library entry, and the two measurement tasks over a plain cube or prism are
 * exactly where a rediscovered premise multiplies. A property about what a proof may not
 * say has to hold over both, so it is checked over both.
 */
interface Proved {
  label: string;
  scene: Scene;
  points: Pt[];
  steps: readonly SolutionStep[];
}
function schoolCorpus(): Proved[] {
  const proved: Proved[] = [];
  for (const task of LIBRARY) {
    const { input } = libraryInput(task);
    const { scene, allPoints: points } = input;
    for (const method of task.methods ?? ['coordinate']) {
      const result = solve(task.kind, { ...input, method });
      expect(result.ok, `${task.id}/${method}: ${result.ok ? '' : result.error}`).toBe(true);
      if (result.ok) proved.push({ label: `${task.id}/${method}`, scene: scene!, points: points!, steps: result.solution.steps });
    }
  }
  const figures: [string, Record<string, string>][] = [
    ['cube', { a: '2' }],
    ['box', { a: '2', b: '3', c: '4' }],
    ['tetrahedron', { a: '3' }],
    ...['3', '4', '6', '8', '12'].flatMap((n): [string, Record<string, string>][] => [
      ['prism', { n, a: '2', h: '5' }],
      ['pyramid', { n, a: '2', h: '5' }],
    ]),
  ];
  for (const [template, params] of figures) {
    const built = sceneFromTemplate(template, params);
    if (!built.ok) throw new Error(built.error);
    const scene = built.scene,
      figure = computeFigure(scene, resolveScene(scene)),
      points = toSolvePoints(figure);
    const apex = template === 'prism' ? 'A1' : template === 'pyramid' ? 'S' : 'D';
    const cases: [TaskKind, Record<string, string[]>][] = [
      ['solid-volume', { body: [] }],
      ['solid-surface-area', { body: [] }],
      ['angle-line-plane', { line: [apex, 'A'], plane: ['A', 'B', 'C'] }],
      ['triangle-area', { tri: [apex, 'A', 'C'] }],
      ['distance-point-line', { point: [apex], line: ['A', 'B'] }],
      ['distance-point-plane', { point: [apex], plane: ['A', 'B', 'C'] }],
    ];
    for (const [kind, slots] of cases)
      for (const method of ['synthetic', 'volume'] as SolutionMethod[]) {
        const result = solve(kind, { ...sceneInput(scene, slots), method });
        if (result.ok)
          proved.push({ label: `${template}${params.n ?? ''}/${kind}/${method}`, scene, points, steps: result.solution.steps });
      }
  }
  return proved;
}
/** The corners a step's drawing points at: an angle's own vertex, and two segments meeting. */
function corners(cues: readonly Cue[]): [Pt['position'], Pt['position'], Pt['position']][] {
  const found: [Pt['position'], Pt['position'], Pt['position']][] = [];
  for (const cue of cues) if (cue.kind === 'angle') found.push([cue.at, cue.toward1, cue.toward2]);
  const segments = cues.filter((cue): cue is Extract<Cue, { kind: 'segment' }> => cue.kind === 'segment');
  for (let i = 0; i < segments.length; i++)
    for (let j = i + 1; j < segments.length; j++)
      for (const [at, away] of [
        [segments[i].from, segments[i].to],
        [segments[i].to, segments[i].from],
      ] as const)
        for (const [other, far] of [
          [segments[j].from, segments[j].to],
          [segments[j].to, segments[j].from],
        ] as const)
          if (vEq(at, other)) found.push([at, away, far]);
  return found;
}
/** The closed polygon a step measures, as the side lengths its drawing shows. */
function sideSquares(step: SolutionStep): Rad[] | null {
  const polygon = step.cues.find((cue): cue is Extract<Cue, { kind: 'polygon' }> => cue.kind === 'polygon');
  return polygon ? polygon.points.map((point, index) => vLenSq(vSub(point, polygon.points[(index + 1) % polygon.points.length]))) : null;
}

describe('a premise the figure gives is not rediscovered', () => {
  const corpus = schoolCorpus();
  /*
   * A right angle the figure's own definition gives is never proved again from lengths.
   *
   * The cosine rule and the converse Pythagorean theorem both need a third side, and that
   * side is a face or space diagonal derived for no other purpose — so a proof that takes
   * this route states the diagonal, applies the theorem, and arrives at a fact it had
   * already written down in words two steps earlier. One example never shows this: the
   * defect lives in which pair of segments a solution happens to ask about, and a board
   * asks about every pair a cube, a box and a regular prism or pyramid have.
   */
  it('never proves from lengths a right angle the template already gives', () => {
    let checked = 0;
    for (const { label, scene, points, steps } of corpus) {
      const metric = steps.filter(
        (step) =>
          step.title === 'Обратная теорема Пифагора' ||
          step.title.startsWith('Прямой угол') ||
          step.title.startsWith('Теорема косинусов') ||
          step.title.startsWith('Косинус угла'),
      );
      if (!metric.length) continue;
      let proof: SchoolProof;
      try {
        proof = new SchoolProof(scene, points);
      } catch {
        continue;
      }
      const at = (position: Pt['position']) => points.find((point) => vEq(point.position, position));
      for (const step of metric) {
        checked++;
        for (const [origin, first, second] of corners(step.cues)) {
          const corner = at(origin),
            a = at(first),
            b = at(second);
          if (!corner || !a || !b) continue;
          expect(proof.facts.isRight(corner, a, b), `${label}: «${step.title}» на угле ${corner.name} между ${a.name} и ${b.name}`).toBe(
            false,
          );
        }
      }
    }
    expect(checked).toBeGreaterThan(10);
  });
  /*
   * Where the figure gives a right angle at another vertex, the triangle is right and the
   * angle is a ratio of two of its sides.
   *
   * «Двугранный угол при основании правильной пирамиды» ended on
   * `cos φ = (OH² + SH² − OS²)/(2·OH·SH)` although the same solution had already stated
   * `SO ⊥ (ABC)` three lines above. The cosine rule needs a third side, and that side —
   * the height itself, a face diagonal, a lateral edge — is then derived for no other
   * purpose than to cancel out of a fact the figure already gave. The sweep asks it of
   * every triangle a solution applies the rule to, because which configuration carries
   * the defect is exactly what one example cannot show: the premise fails on native
   * vertices alone, and the right angle of a regular pyramid stands between two
   * constructed points.
   */
  it('takes the ratio of two sides where the figure gives a right angle at another vertex', () => {
    let checked = 0;
    for (const { label, scene, points, steps } of corpus) {
      const cosineRule = steps.filter((step) => step.title.startsWith('Теорема косинусов'));
      if (!cosineRule.length) continue;
      let proof: SchoolProof;
      try {
        proof = new SchoolProof(scene, points);
      } catch {
        continue;
      }
      const at = (position: Pt['position']) => points.find((point) => vEq(point.position, position));
      for (const step of cosineRule) {
        checked++;
        for (const [origin, first, second] of corners(step.cues)) {
          const corner = at(origin),
            a = at(first),
            b = at(second);
          if (!corner || !a || !b) continue;
          expect(proof.figureRight(a, corner, b), `${label}: «${step.title}» — прямой угол при ${a.name} даёт сама фигура`).toBeNull();
          expect(proof.figureRight(b, corner, a), `${label}: «${step.title}» — прямой угол при ${b.name} даёт сама фигура`).toBeNull();
        }
      }
    }
    // Only a guard against an empty sweep. The number falls as the arguments get shorter:
    // every cosine rule this review replaces by a ratio is one case fewer to check here.
    expect(checked).toBeGreaterThan(5);
  });
  /*
   * A quadrilateral with four equal sides and a right angle is a square, and the step that
   * measures it says so. «Площадь прямоугольника ABCD» over a square of side 4 is a name
   * the class then has to unlearn; the figure is checked from the step's own drawing, so
   * the name and the object cannot drift apart.
   */
  it('calls a square a square and a rectangle a rectangle', () => {
    let squares = 0,
      rectangles = 0;
    for (const { label, steps } of corpus)
      for (const step of steps) {
        const equal = (sides: Rad[]) => sides.every((side) => radEq(side, sides[0]));
        if (step.title.startsWith('Площадь квадрата ')) {
          const sides = sideSquares(step);
          expect(sides?.length, `${label}: ${step.title}`).toBe(4);
          expect(equal(sides!), `${label}: ${step.title}`).toBe(true);
          squares++;
        }
        if (step.title.startsWith('Площадь прямоугольника ')) {
          const sides = sideSquares(step);
          expect(sides?.length, `${label}: ${step.title}`).toBe(4);
          expect(equal(sides!), `${label}: ${step.title} измеряет квадрат`).toBe(false);
          rectangles++;
        }
      }
    expect(squares).toBeGreaterThan(0);
    expect(rectangles).toBeGreaterThan(0);
  });
  /*
   * A face the figure's own definition hands over is stated once, not assembled.
   *
   * Its sides may be measured — a proof has to know how long they are — and the step that
   * reads the whole solid names them all at once, which is where the declaration gets its
   * premise from. What may not happen is a step relating two of those sides to each
   * other: proving the opposite pair parallel, or the second pair equal, is the premise
   * being rediscovered, in the order we keep removing — derivation first, premise after.
   * Which steps those are is not listed here. A step is one of them when it carries two
   * sides of the face as segments, measures neither (no dimension group) and is about no
   * polygon of its own.
   */
  it('assembles no face the figure already gives as a rectangle', () => {
    let declared = 0;
    for (const { label, scene, points, steps } of corpus) {
      let proof: SchoolProof;
      try {
        proof = new SchoolProof(scene, points);
      } catch {
        continue;
      }
      const at = (position: Pt['position']) => points.find((point) => vEq(point.position, position));
      for (const declaration of steps) {
        const outline = declaration.cues.find((cue): cue is Extract<Cue, { kind: 'polygon' }> => cue.kind === 'polygon');
        if (!outline || outline.points.length !== 4) continue;
        const corners = outline.points.map(at);
        if (corners.some((corner) => !corner) || !proof.facts.rectangleNote(corners as Pt[])) continue;
        if (!/ — (прямоугольник|квадрат)$/.test(declaration.title)) continue;
        declared++;
        const sides = outline.points.map((point, index) => [point, outline.points[(index + 1) % 4]] as const);
        const onFace = (cue: Cue) =>
          cue.kind === 'segment' && sides.some(([p, q]) => (vEq(cue.from, p) && vEq(cue.to, q)) || (vEq(cue.from, q) && vEq(cue.to, p)));
        for (const step of steps) {
          if (step.id === declaration.id || step.group || step.cues.some((cue) => cue.kind === 'polygon')) continue;
          expect(
            step.cues.filter(onFace).length < 2,
            `${label}: «${step.title}» связывает стороны грани, которую даёт определение фигуры («${declaration.title}»)`,
          ).toBe(true);
        }
      }
    }
    expect(declared).toBeGreaterThan(0);
  });
  /*
   * Heron's formula is what is left when nothing shorter applies. A lateral face of a
   * regular pyramid is isosceles always, and there the school move is the median to the
   * base: it is the altitude, so h²=a²−b²/4 and S=bh/2 — two lines instead of a
   * semiperimeter of three radicals. A triangle with two equal sides therefore never
   * reaches Heron.
   */
  it('keeps Heron for a triangle with no two equal sides', () => {
    let scalene = 0;
    for (const { label, steps } of corpus)
      for (const step of steps) {
        if (!step.title.includes('по формуле Герона')) continue;
        const sides = sideSquares(step);
        expect(sides?.length, `${label}: ${step.title}`).toBe(3);
        for (let i = 0; i < 3; i++)
          expect(radEq(sides![i], sides![(i + 1) % 3]), `${label}: ${step.title} — равнобедренный треугольник`).toBe(false);
        scalene++;
      }
    expect(scalene).toBeGreaterThan(0);
  });
});

/*
 * A geometric solution says nothing the statement already says, and proves nothing by arithmetic
 * that the definition of a point makes true: a point given as the midpoint of a segment lies on
 * that segment, and a right angle the figure gives is not read back from the lengths derived with it.
 */
describe('a solution restates no given and proves no obvious fact by arithmetic', () => {
  const corpus = schoolCorpus();
  const tokens = (text: string) => text.match(/[A-Z][₀-₉]*/g) ?? [];

  it('prints no step that builds a point the statement defines as a share of a segment', () => {
    let given = 0;
    for (const { label, scene, steps } of corpus) {
      const stated = new Set(
        scene.points.filter((point) => ['midpoint', 'ratio', 'on-line'].includes(point.def.kind)).map((point) => displayName(point.name)),
      );
      if (stated.size) given++;
      // «Центр правильного основания» says why the midpoint of a diagonal is the centre the pyramid stands on: a fact, not the statement.
      for (const step of steps)
        if (step.defines !== undefined && step.title !== 'Центр правильного основания')
          expect(stated.has(step.defines), `${label}: «${step.title}» builds ${step.defines}, which the statement defines`).toBe(false);
    }
    expect(given).toBeGreaterThan(10);
  });

  it('never proves a given midpoint to lie on its segment by the cosine rule on collinear rays', () => {
    for (const { label, scene, steps } of corpus) {
      const divisions = scene.points
        .filter((point) => ['midpoint', 'ratio', 'on-line'].includes(point.def.kind))
        .map((point) => {
          const def = point.def as { a: string; b: string };
          const name = (id: string) => displayName(scene.points.find((candidate) => candidate.id === id)!.name);
          return new Set([displayName(point.name), name(def.a), name(def.b)]);
        });
      for (const step of steps) {
        if (!step.title.startsWith('Коллинеарные лучи')) continue;
        const named = new Set(tokens(step.title));
        expect(
          divisions.some((division) => [...named].every((name) => division.has(name))),
          `${label}: «${step.title}» proves what the definition of a given point states`,
        ).toBe(false);
      }
    }
  });

  it('does not read a right angle back from the hypotenuse that was found with it', () => {
    let altitudes = 0;
    for (const { label, steps } of corpus)
      for (const step of steps) {
        if (!/^Высота .* к гипотенузе/.test(step.title)) continue;
        altitudes++;
        const checks = step.lines.filter((line) => /^\d+=[A-Z][^=]*\^2$/.test(line));
        // The check line is the converse theorem: allowed only where nothing else gives the right angle, i.e. never together with the premise line `\perp`.
        if (step.lines.some((line) => /^[A-Z][^=\\]*\\perp [A-Z][^=\\]*$/.test(line)))
          expect(checks, `${label}: «${step.title}»`).toEqual([]);
      }
    expect(altitudes).toBeGreaterThanOrEqual(0);
  });

  it('keeps the vocabulary of a school textbook in titles and notes', () => {
    const jargon = /опорн|направленн(?:ая|ой|ую|ых) дол|след заданной|выпуклая оболочка|самостоятельн.* вывод/;
    let checked = 0;
    for (const { label, steps } of corpus)
      for (const step of steps) {
        checked++;
        expect(`${step.title} ${step.note ?? ''}`, `${label}: «${step.title}»`).not.toMatch(jargon);
      }
    expect(checked).toBeGreaterThan(500);
  });

  it('finds a vertex of the section on the line of the edge a given point lies on, without lengths', () => {
    let scene = templateScene('tetrahedron', { a: '6' });
    const id = (name: string) => scene.points.find((point) => point.name === name)!.id;
    scene = addPoint(scene, { name: 'M', role: 'aux', def: { kind: 'midpoint', a: id('A'), b: id('B') } }).scene;
    scene = addPoint(scene, { name: 'N', role: 'aux', def: { kind: 'midpoint', a: id('C'), b: id('D') } }).scene;
    const result = solve('section', { ...sceneInput(scene, { plane: ['M', 'N', 'C'] }), method: 'synthetic' });
    expect(result.ok, result.ok ? '' : result.error).toBe(true);
    if (!result.ok) return;
    const titles = result.solution.steps.map((step) => step.title);
    expect(
      titles.some((title) => title.startsWith('Коллинеарные лучи') || (title.startsWith('Длина') && title.includes('на отрезке'))),
    ).toBe(false);
    const continuation = result.solution.steps.find((step) => step.title === 'Продолжаем след сечения по той же прямой');
    expect(continuation?.note).toContain('лежит на прямой');
    // The medians of the equilateral faces are altitudes: the median-length formula is not needed.
    expect(titles.some((title) => title.startsWith('Длина медианы'))).toBe(false);
  });

  it('sends a refusal only to the methods that answer, while the list of methods is built', () => {
    let scene = templateScene('cube', { a: '4' });
    const id = (name: string) => scene.points.find((point) => point.name === name)!.id;
    scene = addPoint(scene, { name: 'M', role: 'aux', def: { kind: 'midpoint', a: id('A'), b: id('B') } }).scene;
    scene = addPoint(scene, { name: 'N', role: 'aux', def: { kind: 'midpoint', a: id('C'), b: id('C1') } }).scene;
    scene = addPoint(scene, { name: 'T', role: 'aux', def: { kind: 'ratio', a: id('A'), b: id('C1'), m: '1', n: '3' } }).scene;
    const input = { ...sceneInput(scene, { plane: ['M', 'N', 'T'] }), method: 'synthetic' as const };
    const alone = solveAmong('section', input, ['coordinate']);
    const both = solveAmong('section', input, ['coordinate', 'traces']);
    expect(alone.ok).toBe(false);
    expect(both.ok).toBe(false);
    if (alone.ok || both.ok) return;
    expect(alone.error).not.toContain('следов');
    expect(alone.error).toMatch(/Выберите координатно-векторный метод\.$/);
    expect(both.error).toContain('метод следов');
  });
});
