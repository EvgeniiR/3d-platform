import { describe, expect, it } from 'vitest';
import { RAD_ONE } from '../math/rad';
import { vEq } from '../math/vec3';
import { computeFigure, toSolvePoints } from '../model/figure';
import { addPoint } from '../model/sceneObjects';
import { resolveScene } from '../model/resolveScene';
import type { Scene } from '../model/types';
import { KIND_METHODS } from './methodSupport';
import { solve } from './solvers';
import type { Pt, SlotValue, SolutionMethod, TaskKind, SolveInput } from './types';
import { displayName } from '../math/format';
import { assembleSolveInput } from '../tasks/taskSolveInput';
import { templateScene } from '../test/scenes';

/**
 * A task that is degenerate by its own statement — the line is given by two of the points that
 * define the plane, the point is one of the points that define the line, two lines are given
 * through a common point — has a defined answer (0° or 0), and every method states it in one
 * step instead of arguing the general case through a collapsed construction (`incidence.ts`).
 * The sweep takes every such pair across six figures, not one example.
 */

const FIGURES: [string, string, Record<string, string>][] = [
  ['cube', 'cube', { a: '2' }],
  ['box 3×4×12', 'box', { a: '3', b: '4', c: '12' }],
  ['regular prism of 6 sides', 'prism', { n: '6', baseMeasure: 'side', a: '2', h: '3', origin: 'vertex' }],
  [
    'regular pyramid of 4 sides, apothem',
    'pyramid',
    { n: '4', baseMeasure: 'side', a: '6', heightMode: 'apothem', apothem: '3*√2', origin: 'center' },
  ],
  ['regular tetrahedron', 'tetrahedron', { a: '6' }],
  ['regular octahedron', 'octahedron', { a: '4' }],
];

/** The letter of a doubled vertex or vector: the text of a degenerate construction (`incidence-letters` of the lint). */
const DOUBLED = /(?<![A-Za-z_\\])([A-Z](?:_\{\d+\})?)\1(?![A-Za-z_{\d])/;

interface Figure {
  scene: Scene;
  points: Pt[];
  faces: Pt[][];
  edges: [Pt, Pt][];
}

function figureOf(templateId: string, params: Record<string, string>, extras: { name: string; a: string; b: string }[] = []): Figure {
  let scene = templateScene(templateId, params);
  for (const extra of extras) {
    const id = (name: string) => scene.points.find((p) => p.name === name)!.id;
    scene = addPoint(scene, { name: extra.name, role: 'aux', def: { kind: 'midpoint', a: id(extra.a), b: id(extra.b) } }).scene;
  }
  const figure = computeFigure(scene, resolveScene(scene));
  const points = toSolvePoints(figure);
  const vertexIds = new Set(scene.points.filter((p) => p.role === 'vertex').map((p) => p.id));
  const vertexAt = (position: Pt['position']) => points.find((p) => vertexIds.has(p.id) && vEq(p.position, position))!;
  const faces = figure.faces.map((face) => face.positions.map(vertexAt));
  const edges = faces.flatMap((face) => face.map((from, index): [Pt, Pt] => [from, face[(index + 1) % face.length]]));
  return { scene, points, faces, edges };
}

function inputOf(figure: Figure, slots: Record<string, SlotValue>, method: SolutionMethod): SolveInput {
  return { ...assembleSolveInput({ scene: figure.scene, slots }), method };
}

const names = (...points: Pt[]): string[] => points.map((p) => p.id);
const methodsOf = (kind: TaskKind): readonly SolutionMethod[] => KIND_METHODS[kind];

/** Shared evident incidence answers in one step, without running a method-specific proof. */
function expectIncidence(figure: Figure, kind: TaskKind, slots: Record<string, SlotValue>, answerTex: string, where: string): number {
  let checked = 0;
  for (const method of methodsOf(kind)) {
    const result = solve(kind, inputOf(figure, slots, method));
    expect(result.ok, `${where} / ${method}: ${result.ok ? '' : result.error}`).toBe(true);
    if (!result.ok) continue;
    expect(result.solution.answerTex, `${where} / ${method}`).toBe(answerTex);
    expect(
      result.solution.steps.map((step) => step.id),
      `${where} / ${method}`,
    ).toEqual([expect.stringMatching(/^incidence-/)]);
    for (const step of result.solution.steps) {
      for (const line of step.lines) expect(line, `${where} / ${method}: ${line}`).not.toMatch(DOUBLED);
      expect(step.cues.length, `${where} / ${method}: nothing to draw`).toBeGreaterThan(0);
    }
    expect(result).not.toHaveProperty('diagnostics');
    checked += 1;
  }
  return checked;
}

describe('a task that is degenerate by its statement is answered in one step by every method', () => {
  it.each(FIGURES)('%s', (_label, templateId, params) => {
    const figure = figureOf(templateId, params);
    const counts = { line: 0, point: 0, onLine: 0, skew: 0 };
    for (const face of figure.faces) {
      const triple = face.slice(0, 3);
      const plane = names(...triple);
      // A line through two of the points that define a plane lies in it: the angle is 0°.
      for (const [i, j] of [
        [0, 1],
        [1, 2],
        [0, 2],
        [1, 0],
      ]) {
        counts.line += expectIncidence(
          figure,
          'angle-line-plane',
          { line: names(triple[i], triple[j]), plane },
          '\\varphi = 0^\\circ',
          `${displayName(triple[i].name)}${displayName(triple[j].name)} in ${plane.join('')}`,
        );
      }
      // A point that defines the plane is in it.
      for (const point of triple) {
        counts.point += expectIncidence(
          figure,
          'distance-point-plane',
          { point: names(point), plane },
          'd = 0',
          `${displayName(point.name)} in ${plane.join('')}`,
        );
      }
    }
    for (const [from, to] of figure.edges) {
      // A point that defines a line is on it.
      for (const point of [from, to]) {
        counts.onLine += expectIncidence(
          figure,
          'distance-point-line',
          { point: names(point), line: names(from, to) },
          'd = 0',
          `${displayName(point.name)} on ${displayName(from.name)}${displayName(to.name)}`,
        );
      }
    }
    // Two edges that share a vertex intersect: the distance is 0 whichever end the statement names first.
    for (const face of figure.faces) {
      face.forEach((corner, index) => {
        const next = face[(index + 1) % face.length],
          previous = face[(index + face.length - 1) % face.length];
        for (const [first, second] of [
          [
            [corner, next],
            [corner, previous],
          ],
          [
            [next, corner],
            [previous, corner],
          ],
          [
            [next, corner],
            [corner, previous],
          ],
        ] as [Pt, Pt][][]) {
          counts.skew += expectIncidence(
            figure,
            'distance-skew-lines',
            { l1: names(...first), l2: names(...second) },
            'd = 0',
            `${first.map((p) => displayName(p.name)).join('')} and ${second.map((p) => displayName(p.name)).join('')}`,
          );
        }
      });
    }
    expect(counts.line).toBeGreaterThan(0);
    expect(counts.point).toBeGreaterThan(0);
    expect(counts.onLine).toBeGreaterThan(0);
    expect(counts.skew).toBeGreaterThan(0);
  });

  it('leaves a method the kind does not have to its own refusal', () => {
    const figure = figureOf('cube', { a: '2' });
    const [a, b, c] = figure.faces[0];
    const traces = solve('angle-line-plane', inputOf(figure, { line: names(a, b), plane: names(a, b, c) }, 'traces'));
    expect(traces.ok).toBe(false);
    // The volume method has the angle of a line with a plane now (`angleByVolume`), so a kind without it stands in.
    const volume = solve('distance-point-line', inputOf(figure, { point: names(a), line: names(a, b) }, 'volume'));
    expect(volume.ok).toBe(false);
  });

  it('does not decide an angle whose line has one point of the plane only', () => {
    const figure = figureOf('cube', { a: '2' });
    const base = figure.faces[0];
    const above = figure.points.find(
      (p) => !base.some((q) => q.id === p.id) && p.name.endsWith('1') && p.name.startsWith(displayName(base[0].name)),
    )!;
    const result = solve(
      'angle-line-plane',
      inputOf(figure, { line: names(base[0], above), plane: names(...base.slice(0, 3)) }, 'synthetic'),
    );
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.solution.answerTex).toBe('\\varphi = 90^\\circ');
  });
});

describe('an incidence that needs a proof respects each method support boundary', () => {
  // The prism of the grid scenarios: M is the midpoint of AB, so the plane ACM is the plane of the base, and A₁D₁ ∥ AD lies above it.
  const prism = figureOf('prism', { n: '6', baseMeasure: 'side', a: '2', h: '3', origin: 'vertex' }, [{ name: 'M', a: 'A', b: 'B' }]);
  const byName = (name: string) => prism.points.find((p) => displayName(p.name) === name)!;

  it('answers a parallel line by coordinates and refuses the unsupported geometric proof', () => {
    const slots = { line: names(byName('A₁'), byName('D₁')), plane: names(byName('A'), byName('C'), byName('M')) };
    const synthetic = solve('angle-line-plane', inputOf(prism, slots, 'synthetic'));
    expect(synthetic.ok).toBe(false);
    if (synthetic.ok) throw Error('This geometric incidence proof is not supported');
    expect(synthetic.error).toContain('углу в обоснованном треугольнике');
    const coordinate = solve('angle-line-plane', inputOf(prism, slots, 'coordinate'));
    expect(coordinate.ok).toBe(true);
    if (coordinate.ok) {
      expect(coordinate.solution.answerTex).toBe('\\varphi = 0^\\circ');
      // The coordinate method decides, by one substitution of a point of the line, that it is parallel and not in the plane.
      expect(coordinate.solution.steps.some((step) => step.title === 'Прямая параллельна плоскости')).toBe(true);
    }
  });

  it('a line in the plane through other points than the ones that define it', () => {
    const slots = { line: names(byName('C'), byName('E')), plane: names(byName('A'), byName('B'), byName('F')) };
    const synthetic = solve('angle-line-plane', inputOf(prism, slots, 'synthetic'));
    expect(synthetic.ok, synthetic.ok ? '' : synthetic.error).toBe(true);
    if (!synthetic.ok) throw Error(synthetic.error);
    expect(synthetic.solution.answerTex).toBe('\\varphi = 0^\\circ');
    expect(synthetic.diagnostics?.kind).toBe('semantic-proof');
    if (synthetic.diagnostics?.kind !== 'semantic-proof') throw Error('The incidence needs a checked school proof');
    const proof = synthetic.diagnostics.proof;
    const root = proof.applications.find((application) => application.id === proof.root.app)!;
    expect(root.outputs[proof.root.output]).toMatchObject({
      kind: 'angle',
      target: { kind: 'line-plane', line: slots.line },
      value: { cosSquared: RAD_ONE, cosSign: 1 },
    });
    expect(new Set(Object.values(synthetic.diagnostics.blocks).flat())).toEqual(
      new Set(proof.applications.map((application) => application.id)),
    );
    expect(synthetic.solution.steps.map((step) => step.id)).not.toEqual([expect.stringMatching(/^incidence-/)]);
    const coordinate = solve('angle-line-plane', inputOf(prism, slots, 'coordinate'));
    expect(coordinate.ok).toBe(true);
    if (!coordinate.ok) throw Error(coordinate.error);
    expect(coordinate.solution.answerTex).toBe('\\varphi = 0^\\circ');
    expect(coordinate.solution.steps.length).toBeLessThanOrEqual(9);
    expect(coordinate.solution.steps.some((step) => step.title === 'Прямая лежит в плоскости')).toBe(true);
    for (const step of coordinate.solution.steps) for (const line of step.lines) expect(line).not.toMatch(DOUBLED);
  });

  it('a vertex in the plane of a face it does not define: d = 0 without a perpendicular of length zero', () => {
    const slots = { point: names(byName('C')), plane: names(byName('A'), byName('D'), byName('F')) };
    const volume = solve('distance-point-plane', inputOf(prism, slots, 'volume'));
    expect(volume.ok).toBe(false);
    if (volume.ok) throw Error('This volume incidence proof is not supported');
    expect(volume.error).toContain('независимо от искомой высоты');
    for (const method of ['coordinate', 'synthetic'] as const) {
      const result = solve('distance-point-plane', inputOf(prism, slots, method));
      expect(result.ok, `${method}: ${result.ok ? '' : result.error}`).toBe(true);
      if (!result.ok) continue;
      expect(result.solution.answerTex).toBe('d = 0');
      if (method === 'synthetic') expect(result.diagnostics?.kind).toBe('semantic-proof');
      expect(result.solution.steps.length, method).toBeLessThanOrEqual(6);
      for (const step of result.solution.steps) for (const line of step.lines) expect(line, method).not.toMatch(DOUBLED);
    }
  });

  it('a vertex on the line of an edge it does not define: d = 0', () => {
    // The midpoint M of AB is on the line AB, which the statement gives by the points B and A₁'s neighbour A — here by A and B, M being neither.
    const slots = { point: names(byName('M')), line: names(byName('A'), byName('B')) };
    for (const method of methodsOf('distance-point-line')) {
      const result = solve('distance-point-line', inputOf(prism, slots, method));
      expect(result.ok, `${method}: ${result.ok ? '' : result.error}`).toBe(true);
      if (!result.ok) continue;
      expect(result.solution.answerTex).toBe('d = 0');
      for (const step of result.solution.steps) for (const line of step.lines) expect(line, method).not.toMatch(DOUBLED);
    }
  });
});
