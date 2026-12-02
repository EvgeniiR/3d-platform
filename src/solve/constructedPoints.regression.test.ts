/**
 * A point a scene defines as an intersection is found inside the coordinate solution, not
 * listed with the given ones. The derivation's printed coordinates are checked against the
 * scene's own resolution of the point, over a spread of the constructions a figure allows —
 * three-point planes and planes given by parallelism, the first line through two points or
 * «through A parallel to CM», two lines — and over chains where one point stands on another.
 */
import { describe, expect, it } from 'vitest';
import { vecToTex } from '../math/format';
import { vEq } from '../math/vec3';
import { computeFigure, toSolvePoints } from '../model/figure';
import { resolveScene } from '../model/resolveScene';
import { addPoint } from '../model/sceneObjects';
import type { PointDef, Scene } from '../model/types';
import { LIBRARY } from '../tasks/library';
import { libraryInput } from '../tasks/libraryCorpus.testSupport';
import { SYMBOL_SCALE } from '../math/dimension';
import { coordinateSteps } from './constructedPoints';
import { coordsStep } from './planeSteps';
import { solve } from './solvers';
import { NOTE_BUDGET, type Pt, type SolveInput } from './types';
import { at, combos, spread, world, len, sub, type World } from './worlds.testSupport';

const FIGURES = (): World[] => [
  world('cube', { a: '6' }, [
    { name: 'M', a: 'A', b: 'B' },
    { name: 'N', a: 'C', b: 'C1' },
    { name: 'T', a: 'A', b: 'C1', m: '1', n: '2' },
  ]),
  world('tetrahedron', { a: '6' }, [
    { name: 'M', a: 'A', b: 'B' },
    { name: 'N', a: 'C', b: 'D' },
  ]),
];

/** The input the workspace builds for a scene. */
function inputOf(scene: Scene, slots: Record<string, Pt[]>): SolveInput {
  const resolved = resolveScene(scene);
  const figure = computeFigure(scene, resolved);
  const points = toSolvePoints(figure);
  return { scene, allPoints: points, faces: figure.faces.map((face) => face.positions), slots };
}

/** The scene with `def` added as a point named `X`, and its id, or null when it does not resolve. */
function withPoint(scene: Scene, name: string, def: PointDef): { scene: Scene; id: string } | null {
  const added = addPoint(scene, { name, role: 'aux', def });
  const resolved = resolveScene(added.scene).byId.get(added.id);
  return resolved?.position ? added : null;
}

/** Definitions of derived points over the named points of a figure: a spread of every kind. */
function definitions(w: World): PointDef[] {
  const scene = w.input.scene!;
  const id = (name: string) => scene.points.find((point) => point.name === name)!.id;
  const names = w.points.map((point) => point.name);
  const lines = combos(names, 2);
  const out: PointDef[] = [];
  for (const [a, b, ...refs] of spread(combos(names, 5), 250)) {
    out.push({ kind: 'cross-plane', a: id(a), b: id(b), refs: refs.map(id) });
  }
  for (const [a, b, p, q, l, m] of spread(combos(names, 6), 150)) {
    out.push({ kind: 'cross-plane', a: id(a), b: id(b), refs: [id(p), id(q), id(l), id(m)], form: 'parallel-line' });
  }
  for (const [a, b, ...refs] of spread(combos(names, 7), 250)) {
    out.push({ kind: 'cross-plane', a: id(a), b: id(b), refs: refs.map(id), form: 'parallel-lines' });
  }
  for (const [a, b, ...refs] of spread(combos(names, 6), 250)) {
    out.push({ kind: 'cross-plane', a: id(a), b: id(b), refs: refs.map(id), form: 'parallel-plane' });
  }
  for (const [a, c, d, ...refs] of spread(combos(names, 6), 150)) {
    out.push({ kind: 'cross-plane', a: id(a), along: [id(c), id(d)], refs: refs.map(id) });
  }
  for (const [[a, b], [c, d]] of spread(combos(lines, 2), 300)) {
    out.push({ kind: 'cross-lines', a: id(a), b: id(b), c: id(c), d: id(d) });
  }
  for (const [[a, c], [p, q]] of spread(combos(lines, 2), 150)) {
    out.push({ kind: 'cross-lines', a: id(a), along: [id(c), id(q)], c: id(p), d: id(names.find((name) => name !== p) ?? p) });
  }
  return out;
}

describe('the derivation of a point defined as an intersection, over a spread of constructions', () => {
  const failures: string[] = [];
  let derived = 0;
  const byShape = new Map<string, number>();

  for (const w of FIGURES()) {
    let index = 0;
    for (const def of definitions(w)) {
      index += 1;
      const added = withPoint(w.input.scene!, 'X', def);
      if (!added) continue;
      const input = inputOf(added.scene, {});
      const point = input.allPoints!.find((candidate) => candidate.id === added.id)!;
      const vertex = input.allPoints!.find((candidate) => candidate.name === 'A')!;
      const where = `${w.label} #${index} ${def.kind}`;
      // A point that falls on the vertex leaves no segment to measure.
      if (vEq(point.position, vertex.position)) continue;
      const outcome = solve('segment-length', { ...input, slots: { segment: [vertex, point] } });
      if (!outcome.ok) {
        failures.push(`${where}: refused «${outcome.error}»`);
        continue;
      }
      const steps = outcome.solution.steps;
      const step = steps.find((candidate) => candidate.id === `derive-${added.id}`);
      if (!step) {
        failures.push(`${where}: no derive step; steps ${steps.map((s) => s.id).join()}`);
        continue;
      }
      derived += 1;
      const shape = `${def.kind}/${'along' in def ? 'along' : 'ends'}/${def.kind === 'cross-plane' ? (def.form ?? 'points') : '-'}`;
      byShape.set(shape, (byShape.get(shape) ?? 0) + 1);
      // The printed coordinates are the scene's own resolution of the point.
      if (!step.lines.at(-1)!.endsWith(vecToTex(point.position)))
        failures.push(`${where}: last line «${step.lines.at(-1)}» is not ${vecToTex(point.position)}`);
      if (step.cues.length === 0) failures.push(`${where}: empty cues`);
      if (step.title !== 'Точка X') failures.push(`${where}: title ${step.title}`);
      if ((step.note ?? '').length === 0 || (step.note ?? '').length > NOTE_BUDGET)
        failures.push(`${where}: note of ${(step.note ?? '').length}`);
      if (/[а-яё]/i.test(step.lines.join(''))) failures.push(`${where}: Cyrillic in a formula`);
      // The point is not listed as given, its refs are, and the derivation comes right after the coordinates.
      const coords = steps.find((candidate) => candidate.id === 'coords')!;
      if (coords?.lines.some((line) => line.startsWith('X\\left('))) failures.push(`${where}: X listed with the given`);
      if (steps.indexOf(step) <= steps.indexOf(coords!)) failures.push(`${where}: derivation before dependencies`);
      // The answer is still the length of AX, read off the printed formula.
      const truth = len(sub(at(point), at(vertex)));
      const tex = outcome.solution.answerTex;
      const number = tex.includes('\\approx') ? tex.split('\\approx')[1].match(/(\d+(?:,\d+)?)/) : tex.match(/=\s*(\d+)\s*$/);
      if (number && Math.abs(Number(number[1].replace(',', '.')) - truth) > 1e-3 * Math.max(1, truth))
        failures.push(`${where}: answer ${tex}, truth ${truth}`);
    }
  }

  it("finds every constructed point in a step of its own, with the scene's coordinates", () => {
    expect(failures.slice(0, 10)).toEqual([]);
  });

  it('reaches enough constructions', () => {
    // A third below the 896 the grid reaches today.
    expect(derived).toBeGreaterThan(590);
  });

  it('derives every shape of construction: a plane of three points or by parallelism, a line through two points or along one', () => {
    expect([...byShape.keys()].sort()).toEqual([
      'cross-lines/along/-',
      'cross-lines/ends/-',
      'cross-plane/along/points',
      'cross-plane/ends/parallel-line',
      'cross-plane/ends/parallel-lines',
      'cross-plane/ends/parallel-plane',
      'cross-plane/ends/points',
    ]);
    for (const [shape, count] of byShape) expect(count, shape).toBeGreaterThan(20);
  });
});

describe('a chain of constructed points', () => {
  const tetrahedron = world('tetrahedron', { a: '6' }, [
    { name: 'K', a: 'B', b: 'D' },
    { name: 'L', a: 'C', b: 'D' },
    { name: 'M', a: 'A', b: 'B' },
  ]);
  const scene = tetrahedron.input.scene!;
  const id = (name: string) => scene.points.find((point) => point.name === name)!.id;

  it('groups independent parallel divisions and retains a later point’s dependency on both', () => {
    const box = world('box', { a: '5/2', b: '4', c: '6' }, [
      { name: 'M', a: 'B', b: 'B1', m: '1', n: '2' },
      { name: 'N', a: 'D1', b: 'D', m: '1', n: '2' },
    ]);
    const state = box.input.scene!;
    const m = state.points.find((point) => point.name === 'M')!.id;
    const n = state.points.find((point) => point.name === 'N')!.id;
    const q = withPoint(state, 'Q', { kind: 'midpoint', a: m, b: n });
    if (!q) throw new Error('Q does not resolve');
    const input = inputOf(q.scene, {});
    const at = input.allPoints!.find((point) => point.id === q.id)!;
    const steps = coordinateSteps(input, [at]);
    const group = steps.find((step) => step.id === 'derive-' + m)!;
    expect(group.lines).toContain('t_{M}=\\dfrac{1}{1+2}=\\dfrac{1}{3}');
    expect(group.lines).toContain('t_{N}=\\dfrac{1}{1+2}=\\dfrac{1}{3}');
    expect(group.lines.join(' ')).toContain('z_{M}=\\dfrac{1}{3}\\cdot 6=2');
    expect(group.lines.join(' ')).toContain('z_{N}=6+\\dfrac{1}{3}\\cdot \\left(-6\\right)=4');
    expect(group.cues.some((cue) => cue.kind === 'point' && cue.label === 'N')).toBe(true);
    expect(steps.find((step) => step.id === 'derive-' + n)).toBeUndefined();
    expect(steps.at(-1)?.dependsOn).toEqual([group.id]);
  });

  it('derives P before Q, and lists what both stand on', () => {
    const p = withPoint(scene, 'P', {
      kind: 'cross-plane',
      a: id('A'),
      b: id('K'),
      refs: [id('B'), id('L'), id('C'), id('M')],
      form: 'parallel-line',
    });
    if (!p) throw new Error('P does not resolve');
    const q = withPoint(p.scene, 'Q', { kind: 'cross-lines', a: p.id, along: [id('C'), id('M')], c: id('B'), d: id('L') });
    if (!q) throw new Error('Q does not resolve');
    const input = inputOf(q.scene, {});
    const [pp, qq] = [p.id, q.id].map((pointId) => input.allPoints!.find((point) => point.id === pointId)!);
    const outcome = solve('segment-length', { ...input, slots: { segment: [pp, qq] } });
    if (!outcome.ok) throw new Error(outcome.error);
    const steps = outcome.solution.steps;
    expect(steps.findIndex((step) => step.id === `derive-${p.id}`)).toBeLessThan(steps.findIndex((step) => step.id === `derive-${q.id}`));
    const listed = steps
      .filter((step) => !step.id.startsWith('derive-'))
      .flatMap((step) => step.lines)
      .join('\n');
    for (const name of ['A', 'B', 'C', 'D']) expect(listed, name).toContain(name);
    expect(listed).not.toContain('P\\left(');
    expect(listed).not.toContain('Q\\left(');
    // The second derivation stands on the first: its lines name P.
    expect(steps.find((step) => step.id === `derive-${q.id}`)!.lines.join('')).toContain('P');
  });

  it("keeps the given points given: a midpoint, a moved section's corner, and the whole of a scene without definitions", () => {
    const points = tetrahedron.points.slice(0, 3);
    const plain = inputOf(scene, {});
    expect(coordinateSteps(plain, points).some((step) => step.id === 'coordinate-frame')).toBe(true);
    expect(coordinateSteps({ slots: {} }, points)).toEqual([coordsStep(points)]);

    const moved = withPoint(scene, 'S', { kind: 'cross-plane', a: id('A'), b: id('K'), refs: [id('B'), id('L'), id('C')], shift: '1/8' });
    if (!moved) throw new Error('the moved corner does not resolve');
    const input = inputOf(moved.scene, {});
    const corner = input.allPoints!.find((point) => point.id === moved.id)!;
    expect(coordinateSteps(input, [corner]).map((step) => step.id)).toEqual(['coords']);
  });

  it('is unchanged for a scene point whose derivation does not reproduce it, and under a scale', () => {
    const p = withPoint(scene, 'P', { kind: 'cross-plane', a: id('A'), b: id('K'), refs: [id('B'), id('L'), id('C')] });
    if (!p) throw new Error('P does not resolve');
    const input = { ...inputOf(p.scene, {}), scale: SYMBOL_SCALE };
    const point = input.allPoints!.find((candidate) => candidate.id === p.id)!;
    const steps = coordinateSteps(input, [point]);
    expect(steps.at(-1)!.id).toBe(`derive-${p.id}`);
  });
});

describe('the library coordinate preparation', () => {
  it('lists only independent coordinates and derives every supported dependent point', () => {
    let checked = 0;
    for (const task of LIBRARY) {
      const { input } = libraryInput(task);
      const derivable = input.scene!.points.some(
        (point) => point.def.kind === 'cross-lines' || (point.def.kind === 'cross-plane' && point.def.shift === undefined),
      );
      // A library task with a constructed point (CT-4) is derived on purpose and is not this test's subject.
      if (derivable) continue;
      const points = input.allPoints!;
      const steps = coordinateSteps(input, points);
      const given = steps.find((step) => step.id === 'coords')!;
      for (const point of input.scene!.points.filter((point) =>
        ['midpoint', 'ratio', 'face-center', 'polyhedron-center', 'foot-line', 'foot-plane'].includes(point.def.kind),
      )) {
        expect(
          steps.some((step) => step.id === `derive-${point.id}`),
          `${task.id} / ${point.name}`,
        ).toBe(true);
        expect(given?.lines.some((line) => line.startsWith(`${point.name}\\left(`)) ?? false, `${task.id} / ${point.name}`).toBe(false);
      }
      checked += 1;
    }
    // The library has 96 such scenes today.
    expect(checked).toBeGreaterThan(64);
  });
});
