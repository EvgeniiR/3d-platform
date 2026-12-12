import { afterEach, describe, expect, it } from 'vitest';
import { setAppLocale } from '../i18n/locale';
import { radToTex, vecToTex } from '../math/format';
import { parseExact } from '../math/parse';
import { RAD_ONE, radDiv, radMul, radSub } from '../math/rad';
import { vAdd, vEq, vScale, vSub } from '../math/vec3';
import { resolveScene } from '../model/resolveScene';
import { addPoint, emptyScene } from '../model/sceneObjects';
import { sceneFromTemplate } from '../model/sceneTemplate';
import { computeFigure, toSolvePoints } from '../model/figure';
import { NOTE_BUDGET, answerKey, type Pt, type SolveInput } from './types';
import { TRACE_VERTEX_UNSUPPORTED } from './traceTypes';
import { KIND_METHODS } from './methodSupport';
import { spread } from './worlds.testSupport';
import { solve } from './solvers';
import { LIBRARY } from '../tasks/library';
import { libraryInput } from '../tasks/libraryCorpus.testSupport';
import { assembleSolveInput } from '../tasks/taskSolveInput';
import { templateScene } from '../test/scenes';
import { solveTraces } from './traces';
import { measureTraceSection, proveTraceVertices } from './traceMeasurement';

/** A figure of the template with named points added; `pick` names a point of the result. */
function figure(
  template: string,
  params: Record<string, string>,
  extras: { name: string; a: string; b: string; m?: string; n?: string; t?: string }[],
) {
  let scene = templateScene(template, params);
  for (const extra of extras) {
    const idOf = (name: string) => scene.points.find((point) => point.name === name)!.id;
    const def =
      extra.t !== undefined
        ? { kind: 'on-line' as const, a: idOf(extra.a), b: idOf(extra.b), t: extra.t }
        : extra.m !== undefined && extra.n !== undefined
          ? { kind: 'ratio' as const, a: idOf(extra.a), b: idOf(extra.b), m: extra.m, n: extra.n }
          : { kind: 'midpoint' as const, a: idOf(extra.a), b: idOf(extra.b) };
    scene = addPoint(scene, { name: extra.name, role: 'aux', def }).scene;
  }
  const geometry = computeFigure(scene, resolveScene(scene));
  const points = toSolvePoints(geometry);
  const pick = (name: string): Pt => points.find((point) => point.name === name) as Pt;
  const input = (slots: Record<string, Pt[]>): SolveInput => ({
    slots,
    scene,
    allPoints: points,
    faces: geometry.faces.map((face) => face.positions),
  });
  return { pick, input };
}

const words = (outcome: ReturnType<typeof solve>): string => {
  if (!outcome.ok) throw new Error(outcome.error);
  return outcome.solution.answerText ?? '';
};

describe('“Construct a line through a point parallel to a line”', () => {
  const pyramid = figure('pyramid', { n: '4', a: '6', h: '6' }, [{ name: 'K', a: 'S', b: 'B', m: '1', n: '2' }]);

  it('names the far end and where it stands, for a point on a lateral edge', () => {
    const outcome = solve(
      'construct-parallel-line',
      pyramid.input({ point: [pyramid.pick('K')], line: [pyramid.pick('S'), pyramid.pick('C')] }),
    );
    expect(words(outcome)).toMatch(/^Искомая прямая — K[A-Z]\S*: точка [A-Z]\S* на ребре BC$/);
    if (!outcome.ok) return;
    expect(outcome.solution.answerTex).toMatch(/^K\w+\\parallel [A-Z]{2}$/);
    expect(outcome.solution.steps.map((step) => step.id)).toContain('construction-line');
    for (const step of outcome.solution.steps) expect((step.note ?? '').length).toBeLessThanOrEqual(NOTE_BUDGET);
  });

  it("answers “edge” when the line is an edge, and refuses a point on the line in the press's words", () => {
    const edge = figure('cube', { a: '4' }, []);
    expect(words(solve('construct-parallel-line', edge.input({ point: [edge.pick('A')], line: [edge.pick('D'), edge.pick('C')] })))).toBe(
      'Искомая прямая — ребро AB',
    );
    const on = solve('construct-parallel-line', edge.input({ point: [edge.pick('A')], line: [edge.pick('A'), edge.pick('B')] }));
    expect(on.ok).toBe(false);
    if (!on.ok) expect(on.error).toBe('A лежит на прямой AB: прямая через A параллельно AB — сама AB');
  });

  it('certifies the two different bounds of a tetrahedron chord in either direction', () => {
    let scene = emptyScene();
    for (const [name, x, y, z] of [
      ['A', '0', '0', '0'],
      ['B', '6', '0', '0'],
      ['C', '0', '4', '0'],
      ['D', '1', '1', '5'],
    ]) {
      scene = addPoint(scene, { name, role: 'vertex', def: { kind: 'coords', x, y, z } }).scene;
    }
    for (const [name, first, last] of [
      ['M', 'A', 'D'],
      ['N', 'B', 'C'],
      ['P', 'M', 'N'],
    ]) {
      const a = scene.points.find((point) => point.name === first)!.id;
      const b = scene.points.find((point) => point.name === last)!.id;
      const def = name === 'P' ? { kind: 'ratio' as const, a, b, m: '1', n: '2' } : { kind: 'midpoint' as const, a, b };
      scene = addPoint(scene, { name, role: 'aux', def }).scene;
    }
    const [a, b] = scene.points;
    const p = scene.points.at(-1)!;
    for (const [line, bounds] of [
      [[a.id, b.id], '-\\dfrac{1}{6}\\le t\\le \\dfrac{1}{3}'],
      [[b.id, a.id], '-\\dfrac{1}{3}\\le t\\le \\dfrac{1}{6}'],
    ] as const) {
      const kind = 'construct-parallel-line';
      const input = assembleSolveInput({ scene, taskKind: kind, slots: { point: [p.id], line: [...line] } });
      const result = solve(kind, { ...input, method: 'coordinate' });
      if (!result.ok) throw new Error(result.error);
      expect(result.solution.steps.find((step) => step.id === 'tetrahedron-line-interval')?.lines).toContain(bounds);
      const last = result.solution.steps.at(-1)!;
      expect(last.lines.join(' ')).toContain('\\dfrac{10}{3}');
      expect(
        last.cues
          .filter((cue) => cue.kind === 'polygon')
          .map((cue) => cue.label)
          .sort(),
      ).toEqual(['ACD', 'BCD']);
    }
    const outside = addPoint(scene, {
      name: 'T',
      role: 'aux',
      def: { kind: 'coords', x: '-1', y: '1', z: '1' },
    });
    const kind = 'construct-parallel-line';
    const input = assembleSolveInput({ scene: outside.scene, taskKind: kind, slots: { point: [outside.id], line: [a.id, b.id] } });
    const result = solve(kind, { ...input, method: 'coordinate' });
    if (!result.ok) throw new Error(result.error);
    expect(result.solution.steps.some((step) => step.id === 'tetrahedron-line-interval')).toBe(false);
    expect(
      result.solution.steps.find((step) => step.id === 'construction-line-face-1')?.lines.some((line) => line.includes('\\le 1')),
    ).toBe(true);
  });

  it('is answered by no geometric argument, and by the trace method only where it is offered', () => {
    const outcome = solve('construct-parallel-line', {
      ...pyramid.input({ point: [pyramid.pick('K')], line: [pyramid.pick('S'), pyramid.pick('C')] }),
      method: 'synthetic',
    });
    expect(outcome.ok).toBe(false);
    if (!outcome.ok)
      expect(outcome.error).toContain('Эту задачу на построение решает метод следов: он проводит след плоскости на каждой грани по шагам.');
  });
});

describe('“Construct the projection of a point in a line’s direction”', () => {
  const cube = figure('cube', { a: '4' }, [{ name: 'O', a: 'A', b: 'C1' }]);

  it('transfers an authored directed fraction to the line in the projection plane', () => {
    for (const [extra, fraction, ratio] of [
      [{ a: 'A', b: 'A1', m: '1', n: '2' }, '1/3', '1 : 2'],
      [{ a: 'A1', b: 'A', m: '1', n: '2' }, '2/3', '2 : 1'],
      [{ a: 'A1', b: 'A' }, '1/2', '1 : 1'],
      [{ a: 'A', b: 'A1', t: '-1/2' }, '-1/2', ''],
      [{ a: 'A1', b: 'A', t: '-1/2' }, '3/2', ''],
    ] as const) {
      const world = figure('cube', { a: '6' }, [{ name: 'T', ...extra }]);
      const result = solve('construct-projection', {
        ...world.input({
          point: [world.pick('T')],
          direction: [world.pick('B'), world.pick('A1')],
          plane: ['A', 'B', 'C'].map(world.pick),
        }),
        method: 'coordinate',
        scale: { kind: 'symbol', symbol: 'a' },
      });
      if (!result.ok) throw Error(result.error);
      const proof = result.solution.steps.find((step) => step.id === 'construction-image')!;
      expect(proof.lines[0]).toContain(`${radToTex(parseExact(fraction))},\\quad`);
      expect(proof.lines).toContainEqual(expect.stringContaining('=t\\,\\overrightarrow{A_{1}B}'));
      expect(proof.lines.some((line) => line.includes(':'))).toBe(Boolean(ratio));
      if (ratio) expect(proof.lines.at(-1)).toContain(ratio);
      expect(result.solution.steps.map((step) => step.id)).not.toContain('cutting-plane');
    }
  });

  it('names the image and the face it stands in', () => {
    const outcome = solve(
      'construct-projection',
      cube.input({
        point: [cube.pick('O')],
        direction: [cube.pick('A'), cube.pick('B')],
        plane: [cube.pick('B'), cube.pick('C'), cube.pick('C1')],
      }),
    );
    expect(words(outcome)).toMatch(/^Проекция точки O — точка [A-Z]\S* в грани BB₁C₁C$/);
    if (!outcome.ok) return;
    expect(outcome.solution.answerTex).toMatch(/\\parallel AB,\\ \w+\\in\(BCC_\{1\}\)$/);
    expect(outcome.solution.answerTex).toContain('\\left(4;\\ 2;\\ 2\\right)');
    expect(outcome.solution.steps.at(-1)?.lines).toContainEqual(expect.stringContaining('\\le 1'));
    expect(outcome.solution.steps.at(-1)?.note).toContain('грани BB₁C₁C');
    expect(outcome.solution.steps.at(-1)?.cues).toContainEqual(expect.objectContaining({ kind: 'plane', outline: expect.any(Array) }));
  });

  it.each([
    [
      ['A', 'B'],
      ['B', 'C', 'C1'],
    ],
    [
      ['B', 'A'],
      ['B', 'K', 'C1'],
    ],
  ])('constructs the projected centre as a midpoint on the target face for direction %j and plane %j', (direction, plane) => {
    const task = LIBRARY.find(({ id }) => id === 'supplement1-cube-construct-projection-centre')!;
    const { scene } = libraryInput(task).input;
    const withEdgePoint = addPoint(scene!, { name: 'K', role: 'aux', def: { kind: 'ratio', a: 'B', b: 'C', m: '1', n: '2' } }).scene;
    const input = assembleSolveInput({
      scene: withEdgePoint,
      taskKind: 'construct-projection',
      slots: { point: ['O'], direction, plane },
    });
    const outcome = solve('construct-projection', { ...input, method: 'traces' });
    if (!outcome.ok) throw Error(outcome.error);
    const [section, trace, projection] = outcome.solution.steps;
    expect(section.view?.along).toBe('на плоскость сечения ABC₁D₁');
    expect(section.cues).toContainEqual(expect.objectContaining({ kind: 'segment', label: 'AC₁' }));
    expect(trace.lines[0]).toContain('A\\notin');
    expect(trace.note).toContain('плоскости различны');
    expect(projection.lines).toContainEqual(expect.stringContaining('C_{1}M=MB'));
    expect(projection.note).toContain('средняя линия');
    expect(projection.note).toContain('грани BB₁C₁C');
  });

  it('establishes tetrahedral interior with four positive affine weights after finding the projection', () => {
    let scene = emptyScene();
    for (const [name, x, y, z] of [
      ['A', '0', '0', '0'],
      ['B', '8', '0', '2'],
      ['C', '0', '6', '2'],
      ['S', '2', '2', '8'],
    ]) {
      scene = addPoint(scene, { name, role: 'vertex', def: { kind: 'coords', x, y, z } }).scene;
    }
    const u = addPoint(scene, { name: 'U', role: 'aux', def: { kind: 'midpoint', a: 'A', b: 'C' } });
    const m = addPoint(u.scene, { name: 'M', role: 'aux', def: { kind: 'midpoint', a: 'S', b: 'A' } });
    const p = addPoint(m.scene, { name: 'P', role: 'aux', def: { kind: 'ratio', a: 'S', b: u.id, m: '1', n: '2' } });
    const input = assembleSolveInput({
      scene: p.scene,
      taskKind: 'construct-projection',
      slots: { point: [p.id], direction: ['S', 'B'], plane: { refs: [m.id, 'A', 'B', 'C'], form: 'parallel-plane' } },
    });
    const outcome = solve('construct-projection', { ...input, method: 'coordinate' });
    if (!outcome.ok) throw Error(outcome.error);
    expect(outcome.solution.answerText).toContain('внутри фигуры');
    expect(outcome.solution.answerTex).toContain('\\left(\\dfrac{7}{3};\\ 2;\\ \\dfrac{14}{3}\\right)');
    const last = outcome.solution.steps.at(-1)!;
    expect(last.id).toBe('construction-image-interior');
    expect(last.lines[1]).toContain('\\left(\\dfrac{1}{6};\\,\\dfrac{1}{6};\\,\\dfrac{1}{6};\\,\\dfrac{1}{2}\\right)');
    expect(last.note).toContain('строго внутри тетраэдра');
  });

  it.each([
    ['4', 'A', 'C1', 'B1', 'D'],
    ['6', 'B', 'D1', 'C1', 'A'],
    ['sqrt(2)', 'C', 'A1', 'D1', 'B'],
    ['1/2', 'D', 'B1', 'A1', 'C'],
  ])('constructs an exterior diagonal projection by extending the trace in a cube of edge %s', (a, start, end, point, far) => {
    const world = figure('cube', { a }, []);
    const outcome = solve('construct-projection', {
      ...world.input({
        point: [world.pick(point)],
        direction: [world.pick(start), world.pick(end)],
        plane: ['A', 'B', 'C'].map(world.pick),
      }),
      method: 'traces',
    });
    if (!outcome.ok) throw Error(outcome.error);
    expect(outcome.solution.steps.at(-1)?.lines.join(' ')).toContain(`${start}M=${start}${far}=`);
    expect(outcome.solution.steps.at(-1)?.note).toContain(`за ${start}`);
  });

  it('a vertex image is a vertex, and a point in the plane is its own image', () => {
    const vertex = solve(
      'construct-projection',
      cube.input({
        point: [cube.pick('A1')],
        direction: [cube.pick('A'), cube.pick('B')],
        plane: [cube.pick('B'), cube.pick('C'), cube.pick('C1')],
      }),
    );
    expect(words(vertex)).toBe('Проекция точки A₁ — вершина B₁');
    const trace = solve('construct-projection', {
      ...cube.input({ point: [cube.pick('A1')], direction: ['A', 'B'].map(cube.pick), plane: ['B', 'C', 'C1'].map(cube.pick) }),
      method: 'traces',
    });
    if (!trace.ok) throw Error(trace.error);
    expect(trace.solution.steps.at(-1)?.lines).toContain('A_{1}B_{1}\\parallel AB,\\quad \\ell=\\overleftrightarrow{A_{1}B_{1}}');
    expect(trace.solution.steps.at(-1)?.note).toContain('противоположные стороны A₁B₁ и AB параллельны');
    const itself = solve(
      'construct-projection',
      cube.input({
        point: [cube.pick('A')],
        direction: [cube.pick('A'), cube.pick('A1')],
        plane: [cube.pick('A'), cube.pick('B'), cube.pick('C')],
      }),
    );
    expect(words(itself)).toBe('Точка A лежит в плоскости ABC: её проекция — она сама');
    expect(itself.ok && itself.solution.steps.map((step) => step.id)).toContain('point-in-plane');
  });

  it("refuses a direction parallel to the plane in the planner's words", () => {
    const outcome = solve(
      'construct-projection',
      cube.input({
        point: [cube.pick('O')],
        direction: [cube.pick('A'), cube.pick('B')],
        plane: [cube.pick('A'), cube.pick('B'), cube.pick('C')],
      }),
    );
    expect(outcome.ok).toBe(false);
    if (!outcome.ok) expect(outcome.error).toBe('Прямая AB параллельна плоскости ABC: проекции вдоль неё нет');
  });
});

/** A figure with the midpoint of every edge (and what the template adds) as named points. */
function withEdgePoints(template: string, params: Record<string, string>) {
  const base = sceneFromTemplate(template, params);
  if (!base.ok) throw new Error(base.error);
  const geometry = computeFigure(base.scene, resolveScene(base.scene));
  const seen = new Set<string>();
  const extras: { name: string; a: string; b: string; m?: string; n?: string }[] = [];
  for (const face of geometry.faces) {
    face.ids.forEach((a, index) => {
      const b = face.ids[(index + 1) % face.ids.length];
      const key = [a, b].sort().join('|');
      if (seen.has(key)) return;
      seen.add(key);
      extras.push({ name: `Q${extras.length}`, a, b });
    });
  }
  if (template === 'cube') extras.push({ name: 'O', a: 'A', b: 'C1' });
  if (template === 'pyramid') {
    for (const point of base.scene.points)
      if (point.name !== 'S') extras.push({ name: `T${point.name}`, a: 'S', b: point.name, m: '1', n: '2' });
  }
  const world = figure(template, params, extras);
  return {
    ...world,
    names: [...base.scene.points.map((point) => point.name), ...extras.map((extra) => extra.name)],
    vertices: base.scene.points.map((point) => point.name),
  };
}

const figures: [string, string, Record<string, string>][] = [
  ['cube a=6', 'cube', { a: '6' }],
  ['pyramid n=4', 'pyramid', { n: '4', a: '6', h: '6' }],
  ['prism n=3', 'prism', { n: '3', a: '2', h: '5' }],
  ['tetrahedron', 'tetrahedron', { a: '4' }],
];

/** What the trace method may refuse with: the auxiliary section's own refusals and the two of this method. */
const TRACE_REFUSALS = [
  TRACE_VERTEX_UNSUPPORTED,
  'След на грани',
  'Ни одна пара из точек',
  'Методу следов не с чего начать',
  'Точку пересечения следа',
  'Плоскость касается многогранника',
  'Плоскость не пересекает',
  'Не все вершины фигуры названы',
  'Метод следов не проектирует эту точку',
  'Метод следов не проектирует на плоскость',
  'Методу следов нужен отрезок пересечения плоскости через',
];

describe('the trace method builds what the coordinate method answers', () => {
  it('offers both methods for the two kinds and refuses the geometric one', () => {
    expect(KIND_METHODS['construct-parallel-line']).toEqual(['coordinate', 'traces']);
    expect(KIND_METHODS['construct-projection']).toEqual(['coordinate', 'traces']);
  });

  it.each(figures)(
    '%s: a line through a point — the same answer, or a refusal that names the coordinate method',
    (_name, template, params) => {
      const world = withEdgePoints(template, params);
      const configs = world.names.flatMap((point) =>
        world.vertices.flatMap((from, i) => world.vertices.slice(i + 1).map((to): [string, string, string] => [point, from, to])),
      );
      let traced = 0;
      let sectioned = 0;
      for (const [point, from, to] of spread(configs, 300)) {
        const input = world.input({ point: [world.pick(point)], line: [world.pick(from), world.pick(to)] });
        const coordinate = solve('construct-parallel-line', input);
        const traces = solve('construct-parallel-line', { ...input, method: 'traces' });
        if (!coordinate.ok) {
          // A refusal of the planner is every method's refusal, in the same words.
          expect(traces.ok).toBe(false);
          if (!traces.ok) expect(traces.error).toBe(coordinate.error);
          continue;
        }
        if (!traces.ok) {
          expect(
            TRACE_REFUSALS.some((prefix) => traces.error.startsWith(prefix)),
            traces.error,
          ).toBe(true);
          expect(traces.error).toMatch(/Выберите координатно-векторный метод\.$/);
          continue;
        }
        traced += 1;
        expect(answerKey(traces.solution), `${point} ${from}${to}`).toBe(answerKey(coordinate.solution));
        const ids = traces.solution.steps.map((step) => step.id);
        expect(ids[0]).toBe('aux-plane');
        expect(ids.at(-1)).toBe('parallel-in-plane');
        if (ids.length > 2) sectioned += 1;
        for (const step of traces.solution.steps) {
          expect(step.cues.length).toBeGreaterThan(0);
          expect((step.note ?? '').length, `${step.id}: ${step.note}`).toBeLessThanOrEqual(NOTE_BUDGET);
          for (const line of step.lines) expect(line).not.toMatch(/[А-Яа-яЁё]/);
        }
      }
      expect(traced).toBeGreaterThan(10);
      if (template === 'cube') expect(sectioned, 'the auxiliary plane is a section of the figure for some points').toBeGreaterThan(0);
    },
  );

  it.each(figures)('%s: a projection — the same answer, or a refusal that names the coordinate method', (_name, template, params) => {
    const world = withEdgePoints(template, params);
    const base = sceneFromTemplate(template, params);
    if (!base.ok) throw new Error(base.error);
    const faces = computeFigure(base.scene, resolveScene(base.scene)).faces;
    const lines = world.vertices.flatMap((from, i) => world.vertices.slice(i + 1).map((to): [string, string] => [from, to]));
    const configs = faces.flatMap((face) =>
      world.names.flatMap((point) => lines.map((line): [string[], string, [string, string]] => [face.ids.slice(0, 3), point, line])),
    );
    let traced = 0;
    let refused = 0;
    let itself = 0;
    for (const [plane, point, line] of spread(configs, 300)) {
      const input = world.input({
        point: [world.pick(point)],
        direction: [world.pick(line[0]), world.pick(line[1])],
        plane: plane.map((name) => world.pick(name)),
      });
      const coordinate = solve('construct-projection', input);
      const traces = solve('construct-projection', { ...input, method: 'traces' });
      if (!coordinate.ok) {
        expect(traces.ok).toBe(false);
        if (!traces.ok) expect(traces.error).toBe(coordinate.error);
        continue;
      }
      if (!traces.ok) {
        refused += 1;
        expect(
          TRACE_REFUSALS.some((prefix) => traces.error.startsWith(prefix)),
          traces.error,
        ).toBe(true);
        expect(traces.error).toMatch(/Выберите координатно-векторный метод\.$/);
        continue;
      }
      traced += 1;
      expect(traces.solution.answerText).toBe(coordinate.solution.answerText);
      const image = traces.solution.cues.find((cue) => cue.kind === 'point' && cue.color === 'result');
      expect(image).toBeDefined();
      expect(coordinate.solution.cues).toContainEqual(image);
      const ids = traces.solution.steps.map((step) => step.id);
      if (coordinate.solution.answerText?.includes('она сама')) {
        expect(coordinate.solution.answerTex).toBe(traces.solution.answerTex);
        itself += 1;
        expect(ids).toEqual(['point-in-plane']);
      } else {
        if (image?.kind !== 'point') throw Error('Missing image point');
        expect(coordinate.solution.answerTex).toContain(vecToTex(image.at));
        expect(coordinate.solution.answerTex.endsWith(traces.solution.answerTex)).toBe(true);
        expect(traces.solution.answerTex).not.toContain(vecToTex(image.at));
        expect(ids.slice(-2)).toEqual(['trace-on-plane', 'parallel-in-plane']);
        expect(ids[0]).toBe('aux-plane');
      }
      for (const step of traces.solution.steps) {
        expect(step.cues.length).toBeGreaterThan(0);
        expect((step.note ?? '').length, `${step.id}: ${step.note}`).toBeLessThanOrEqual(NOTE_BUDGET);
        for (const line of step.lines) expect(line).not.toMatch(/[А-Яа-яЁё]/);
      }
    }
    expect(traced).toBeGreaterThan(10);
    expect(refused + itself).toBeGreaterThan(0);
  });

  it('refuses a plane of projection that is not a face, and a point on the direction line, in words', () => {
    const cube = figure('cube', { a: '4' }, [{ name: 'O', a: 'A', b: 'C1' }]);
    const notFace = solve('construct-projection', {
      ...cube.input({
        point: [cube.pick('O')],
        direction: [cube.pick('A'), cube.pick('A1')],
        plane: [cube.pick('B'), cube.pick('D'), cube.pick('C1')],
      }),
      method: 'traces',
    });
    expect(notFace.ok).toBe(false);
    if (!notFace.ok)
      expect(notFace.error).toBe(
        'Метод следов не проектирует на плоскость BDC₁: он умеет это только для грани фигуры. Выберите координатно-векторный метод.',
      );
    const online = solve('construct-projection', {
      ...cube.input({
        point: [cube.pick('A1')],
        direction: [cube.pick('A'), cube.pick('A1')],
        plane: [cube.pick('B'), cube.pick('C'), cube.pick('C1')],
      }),
      method: 'traces',
    });
    expect(online.ok).toBe(false);
  });

  it('writes the school construction of a line and of a projection as three and two steps of a plane', () => {
    const pyramid = figure('pyramid', { n: '4', a: '6', h: '6' }, [{ name: 'K', a: 'S', b: 'B', m: '1', n: '2' }]);
    const line = solve('construct-parallel-line', {
      ...pyramid.input({ point: [pyramid.pick('K')], line: [pyramid.pick('S'), pyramid.pick('C')] }),
      method: 'traces',
    });
    expect(line.ok && line.solution.steps.map((step) => step.title)).toEqual(['Плоскость грани BCS', 'Прямая через K параллельно SC']);
    const cube = figure('cube', { a: '4' }, [{ name: 'M', a: 'A1', b: 'B1' }]);
    const projection = solve('construct-projection', {
      ...cube.input({
        point: [cube.pick('M')],
        direction: [cube.pick('A'), cube.pick('B')],
        plane: [cube.pick('B'), cube.pick('C'), cube.pick('C1')],
      }),
      method: 'traces',
    });
    expect(projection.ok && projection.solution.steps.map((step) => step.title)).toEqual([
      'Плоскость грани ABB₁A₁',
      'След на плоскости проекции',
      'Прямая через M параллельно AB',
    ]);
  });

  it('writes a line that holds a side of the polygon as that side, not as an intersection of its boundary', () => {
    // supplement1-cube-construct-parallel-bc1: the parallel to BC₁ through K is the side KM of BKMC₁.
    let sides = 0,
      crossings = 0;
    for (const task of LIBRARY.filter((entry) => entry.kind === 'construct-parallel-line')) {
      const outcome = solve(task.kind, { ...libraryInput(task).input, method: 'traces' });
      if (!outcome.ok) continue;
      const last = outcome.solution.steps[outcome.solution.steps.length - 1];
      if (last.id !== 'parallel-in-plane') continue;
      if (last.lines[1].startsWith('\\ell=')) {
        sides += 1;
        expect(last.lines[1], task.id).not.toContain('partial');
        expect(last.note, task.id).toContain('Она содержит сторону');
      } else {
        crossings += 1;
        expect(last.lines[1], task.id).toMatch(/\\cup|=\\ell\\cap /u);
      }
    }
    expect(sides).toBeGreaterThan(0);
    expect(crossings).toBeGreaterThan(0);
    const bc1 = LIBRARY.find((entry) => entry.id === 'supplement1-cube-construct-parallel-bc1')!;
    const outcome = solve(bc1.kind, { ...libraryInput(bc1).input, method: 'traces' });
    const exit = outcome.ok && outcome.solution.steps.at(-1)!;
    expect(exit && exit.lines[1]).toBe('\\ell=KM');
    expect(exit && exit.lines[2]).toBe('M=\\ell\\cap A_{1}D_{1}');
    expect(exit && exit.note).toContain('направлении от B к C₁');
  });

  it.each([
    ['1/4', '\\dfrac{1}{4}', '\\dfrac{3}{4}'],
    ['sqrt(2)-1', '\\left(\\sqrt{2}-1\\right)', '\\left(2-\\sqrt{2}\\right)'],
  ])('constructs the image at the given face height from either side of the rectangle, at share %s', (u, direct, complement) => {
    const scene = addPoint(templateScene('box', { a: '3', b: '7', c: '5' }), {
      name: 'M',
      role: 'aux',
      def: { kind: 'on-face', refs: ['A', 'B', 'B1', 'A1'], u, v: '1/2' },
    }).scene;
    const geometry = computeFigure(scene, resolveScene(scene));
    const allPoints = toSolvePoints(geometry);
    const byName = (name: string) => allPoints.find((point) => point.name === name)!;
    for (const [direction, plane, expected] of [
      [['A', 'B'], ['B', 'C', 'C1'], 'BN=NB_{1}=\\dfrac{BB_{1}}{2}'],
      [['B1', 'A1'], ['B', 'C', 'C1'], 'B_{1}N=NB=\\dfrac{B_{1}B}{2}'],
      [['A', 'A1'], ['A', 'B', 'C'], `AN=${direct}\\cdot AB`],
      [['B1', 'B'], ['A', 'B', 'C'], `BN=${complement}\\cdot BA`],
    ] as const) {
      const outcome = solve('construct-projection', {
        scene,
        allPoints,
        faces: geometry.faces.map((face) => face.positions),
        method: 'traces',
        slots: { point: [byName('M')], direction: direction.map(byName), plane: plane.map(byName) },
      });
      if (!outcome.ok) throw Error(outcome.error);
      expect(outcome.solution.steps).toHaveLength(1);
      const [step] = outcome.solution.steps;
      expect(step.lines.join(' ')).toContain(expected);
      expect(step.note).toContain('искомая проекция');
      expect(step.note!.length).toBeLessThanOrEqual(NOTE_BUDGET);
      expect(step.cues.some((cue) => cue.kind === 'point' && cue.color === 'result')).toBe(true);
    }
  });

  it.each([
    ['-1/4', 'B'],
    ['5/4', 'B1'],
  ])('extends the trace past the near endpoint for an exterior face height %s', (height, endpoint) => {
    const scene = addPoint(templateScene('box', { a: '3', b: '7', c: '5' }), {
      name: 'M',
      role: 'aux',
      def: { kind: 'on-face', refs: ['A', 'B', 'B1', 'A1'], u: '1/4', v: height },
    }).scene;
    const geometry = computeFigure(scene, resolveScene(scene));
    const allPoints = toSolvePoints(geometry);
    const byName = (name: string) => allPoints.find((point) => point.name === name)!;
    const outcome = solve('construct-projection', {
      scene,
      allPoints,
      faces: geometry.faces.map((face) => face.positions),
      method: 'traces',
      slots: { point: [byName('M')], direction: ['A', 'B'].map(byName), plane: ['B', 'C', 'C1'].map(byName) },
    });
    if (!outcome.ok) throw Error(outcome.error);
    const last = outcome.solution.steps.at(-1)!;
    const image = last.cues.find((cue) => cue.kind === 'point' && cue.color === 'result');
    if (image?.kind !== 'point') throw Error('Missing image point');
    expect(last.note).toContain('продлим сторону');
    expect(last.cues).toContainEqual({ kind: 'segment', from: byName(endpoint).position, to: image.at, color: 'aux', dashed: true });
  });
});

describe('a joined trace across two triangular faces', () => {
  it.each([
    ['1', '3', 'mid-BC', 'S', 'C', '1', '3'],
    ['2', '3', 'mid-BC', 'S', 'C', '2', '3'],
    ['2', '3', 'mid-AB', 'B', 'A', '4', '9'],
  ])('places the exterior meeting for SK : KA = %s : %s and apex foot %s', (m, n, foot, near, far, numerator, denominator) => {
    const world = figure('general-triangular-pyramid', { baseMode: 'sss', a: '7', b: '8', c: '9', h: '6', foot }, [
      { name: 'K', a: 'S', b: 'A', m, n },
      { name: 'L', a: 'S', b: 'B', m: '3', n: '2' },
      { name: 'M', a: 'A', b: 'C' },
    ]);
    const outcome = solve('construct-section', {
      ...world.input({ plane: ['K', 'L', 'M'].map(world.pick) }),
      method: 'traces',
    });
    if (!outcome.ok) throw Error(outcome.error);
    const { steps } = outcome.solution;
    const placement = steps.findIndex((step) => step.lines.some((line) => line.startsWith(`\\dfrac{X${near}}{X${far}}`)));
    expect(placement).toBeGreaterThanOrEqual(0);
    expect(steps[placement].lines.at(-1)).toContain(`\\dfrac{${numerator}}{${denominator}}<1`);
    expect(steps[placement].note).toMatch(new RegExp(`лежит на продолжении [A-Z]{2} за ${near}`));
    expect(steps[placement].lines.some((line) => line.startsWith('\\overleftrightarrow{') && line.endsWith('=X'))).toBe(true);
    const interior = steps
      .slice(placement + 1)
      .find((step) => step.note?.match(/внутреннюю точку P₁ ребра (BC|CB)|граничная точка P₁ лежит внутри стороны (BC|CB)/));
    expect(interior?.cues.some((cue) => cue.kind === 'segment' && cue.dashed)).toBe(true);
    expect(interior?.lines.some((line) => line.includes('\\cap [BC]=P_{1}'))).toBe(true);
    expect(steps.at(-1)?.lines.at(-1)).toBe('P_{1}\\to M\\to K\\to L\\to P_{1}');
  });
});

describe('“Construct parallel sections through skew lines”', () => {
  afterEach(() => setAppLocale('ru'));

  it('uses opposite face diagonals for native triangle sections of a box with unequal edges', () => {
    const world = figure('box', { a: '3', b: '5', c: '7' }, []);
    const [a, c, b, cTop] = ['A', 'C', 'B', 'C1'].map(world.pick);
    for (const slots of [
      { l1: [a, c], l2: [b, cTop] },
      { l1: [cTop, b], l2: [c, a] },
    ]) {
      const input = world.input(slots);
      const traces = solve('construct-parallel-sections', { ...input, method: 'traces' });
      const coordinate = solve('construct-parallel-sections', { ...input, method: 'coordinate' });
      if (!traces.ok || !coordinate.ok) throw new Error('Expected both parallel-section constructions');
      expect(traces.solution.steps.map(({ id }) => id)).toEqual(['pair-opposite-face-diagonals', 'pair-native-triangles']);
      expect(traces.solution.steps[0].lines.filter((line) => line.includes('\\parallel'))).toHaveLength(3);
      expect(traces.solution.steps[0].note).toContain('параллельным переносом');
      expect(traces.solution.steps[1].lines.every((line) => line.includes('=\\triangle '))).toBe(true);
      expect(traces.solution.answerTex).toBe(coordinate.solution.answerTex);
      expect(traces.search && 'generation' in traces.search ? traces.search.generation : undefined).toHaveLength(2);
    }

    const input = world.input({ l1: [a, c], l2: [b, cTop] });
    const withoutSecondProof = solveTraces(
      'construct-parallel-sections',
      { ...input, method: 'traces' },
      measureTraceSection,
      (own, route) => (own.slots.plane[0].id === b.id ? null : proveTraceVertices(own, route)),
    );
    expect(withoutSecondProof.ok).toBe(false);
    if (!withoutSecondProof.ok) expect(withoutSecondProof.error).toContain(TRACE_VERTEX_UNSUPPORTED);
  });

  it('transfers the checked trace on the common face for interior edge divisions', () => {
    const shares = ['1/10', '1/3', '1/2', '9/10'];
    for (const [index, m] of shares.entries())
      for (const n of shares) {
        setAppLocale(index % 2 === 0 ? 'ru' : 'en');
        const world = figure('tetrahedron', { a: '6' }, [
          { name: 'M', a: 'B', b: 'C', t: m },
          { name: 'N', a: 'C', b: 'D', t: n },
        ]);
        const [a, b, c, d, M, N] = ['A', 'B', 'C', 'D', 'M', 'N'].map(world.pick);
        const input = world.input({ l1: index % 2 === 0 ? [a, M] : [M, a], l2: index % 2 === 0 ? [N, b] : [b, N] });
        const result = solve('construct-parallel-sections', { ...input, method: 'traces' });
        const coordinate = solve('construct-parallel-sections', { ...input, method: 'coordinate' });
        if (!result.ok) throw Error(result.error);
        if (!coordinate.ok) throw Error(coordinate.error);
        const { solution } = result;
        expect(solution.answerTex).toBe(coordinate.solution.answerTex);
        expect(solution.steps.map(({ id }) => id)).toEqual([
          'pair-directions',
          m === '1/2' ? 'pair-midline-corner' : 'pair-first-corner',
          'pair-common-face',
          'pair-close-triangles',
        ]);
        expect(solution.steps.every(({ note }) => (note?.length ?? 0) <= NOTE_BUDGET)).toBe(true);

        const fromC = radSub(RAD_ONE, parseExact(m));
        const p1 = vAdd(c.position, vScale(vSub(N.position, c.position), fromC));
        const fromD = radDiv(radSub(RAD_ONE, parseExact(n)), radSub(RAD_ONE, radMul(parseExact(n), fromC)))!;
        const p2 = vAdd(d.position, vScale(vSub(a.position, d.position), fromD));
        const cues = solution.steps[2].cues;
        expect(cues.some((cue) => cue.kind === 'point' && cue.label === 'P₁' && vEq(cue.at, p1))).toBe(true);
        expect(cues.some((cue) => cue.kind === 'point' && cue.label === 'P₂' && vEq(cue.at, p2))).toBe(true);
        const sides = solution.steps[3].cues.filter((cue) => cue.kind === 'segment').map((cue) => cue.label);
        expect(new Set(sides)).toEqual(new Set(['AP₁', 'MP₁', 'NP₂', 'BN', 'AM', 'BP₂']));
      }
  });

  it('still refuses a pair of lines in one face', () => {
    const world = figure('tetrahedron', { a: '6' }, [{ name: 'M', a: 'B', b: 'C' }]);
    const [a, b, c, m] = ['A', 'B', 'C', 'M'].map(world.pick);
    const result = solve('construct-parallel-sections', {
      ...world.input({ l1: [a, m], l2: [b, c] }),
      method: 'traces',
    });
    expect(result.ok).toBe(false);
  });
});
