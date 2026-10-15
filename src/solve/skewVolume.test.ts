/**
 * The volume method for skew lines must build what it talks about.
 *
 * `6V = a·b·d·sinφ` used to arrive as a single 546-character sentence about a
 * parallelepiped no step drew and a common base no step measured — in the one method
 * whose whole value is the school derivation, the class had to take it on trust. These
 * are properties of the decomposition rather than of the three authored tasks that reach
 * it: every note stays inside the reading budget of the 309 px explanation column, and
 * every object a step names is drawn by that step's own cues.
 */
import { describe, expect, it } from 'vitest';
import type { Scene } from '../model/types';
import { displayName } from '../math/format';
import { vEq, type V3 } from '../math/vec3';
import { LIBRARY, loadLibraryTask } from '../tasks/library';
import { solve } from './solvers';
import { NOTE_BUDGET, type Cue, type Solution, type SolutionStep, type SolveInput } from './types';
import { type SlotValue } from './types';
import { assembleSolveInput } from '../tasks/taskSolveInput';
import { templateScene } from '../test/scenes';

// The bound and its reasoning live beside `SolutionStep.note`; the sentence this test was
// written for held 546. `explainedSteps.test.ts` holds the whole task book to the same one.

/** Scalars a step may name without being a point of the figure. */
const SYMBOLS = new Set(['V', 'S', 'R']);

const SUBSCRIPTS = '₀₁₂₃₄₅₆₇₈₉';
const NAME = /[A-Z][₀-₉]*/g;
const RUN = /[A-Z][₀-₉]*(?:[A-Z][₀-₉]*)*/g;
const PLANE = /\(([A-Z][₀-₉]*(?:[A-Z][₀-₉]*)+)\)/g;
const AREA = /S_ ([A-Z][₀-₉]*(?:[A-Z][₀-₉]*)+)/g;

/** A formula line as the class reads it: commands dropped, subscripts lowered. */
function plainFromTex(line: string): string {
  return line
    .replace(/\\[a-zA-Z]+/g, ' ')
    .replace(/_\{([0-9]+)\}/g, (_match, digits: string) => digits.replace(/[0-9]/g, (digit) => SUBSCRIPTS[Number(digit)]))
    .replace(/[{}]/g, ' ');
}
function names(run: string): string[] {
  return run.match(NAME) ?? [];
}
/** `V`, `V₀`, `S`, `R`: a scalar the argument introduces, not a point of the figure. */
function isSymbol(name: string, placed: Map<string, V3>): boolean {
  return !placed.has(name) && SYMBOLS.has(name.replace(/[₀-₉]/g, ''));
}
function outlines(cues: readonly Cue[]): V3[][] {
  return cues.flatMap((cue) => (cue.kind === 'polygon' ? [cue.points] : cue.kind === 'plane' && cue.outline ? [cue.outline] : []));
}
function segments(cues: readonly Cue[]): [V3, V3][] {
  const drawn = cues.flatMap((cue): [V3, V3][] => (cue.kind === 'segment' || cue.kind === 'vector' ? [[cue.from, cue.to]] : []));
  const sides = outlines(cues).flatMap((points) => points.map((point, index): [V3, V3] => [point, points[(index + 1) % points.length]]));
  return [...drawn, ...sides];
}
function shows(cues: readonly Cue[], position: V3): boolean {
  return cues.some((cue) =>
    cue.kind === 'point'
      ? vEq(cue.at, position)
      : cue.kind === 'segment' || cue.kind === 'vector'
        ? vEq(cue.from, position) || vEq(cue.to, position)
        : cue.kind === 'polygon'
          ? cue.points.some((corner) => vEq(corner, position))
          : cue.kind === 'plane'
            ? Boolean(cue.outline?.some((corner) => vEq(corner, position)))
            : cue.kind === 'angle'
              ? [cue.at, cue.toward1, cue.toward2].some((corner) => vEq(corner, position))
              : false,
  );
}
function showsSide(cues: readonly Cue[], from: V3, to: V3): boolean {
  return segments(cues).some(([one, other]) => (vEq(one, from) && vEq(other, to)) || (vEq(one, to) && vEq(other, from)));
}
/** A whole polygon, named by all its corners at once, drawn as a polygon or a plane. */
function showsPolygon(cues: readonly Cue[], corners: V3[]): boolean {
  return outlines(cues).some(
    (outline) =>
      outline.length === corners.length &&
      outline.every((corner) => corners.some((point) => vEq(point, corner))) &&
      corners.every((point) => outline.some((corner) => vEq(corner, point))),
  );
}

/** Every point label the solution ever writes on the figure, with its one position. */
function placedPoints(input: SolveInput, solution: Solution): Map<string, V3> {
  const placed = new Map<string, V3>();
  for (const point of input.allPoints ?? []) placed.set(displayName(point.name), point.position);
  for (const cue of [...solution.steps.flatMap((step) => step.cues), ...solution.cues])
    if (cue.kind === 'point' && cue.label) placed.set(cue.label, cue.at);
  return placed;
}

function checkStep(step: SolutionStep, placed: Map<string, V3>, where: string): void {
  const spoken = plainFromTex(step.lines.join(' \n ')),
    note = step.note ?? '';
  expect(note.length, `${where} / ${step.title}: note of ${note.length} characters`).toBeLessThanOrEqual(NOTE_BUDGET);
  expect(note.length, `${where} / ${step.title}: no explanation`).toBeGreaterThan(0);
  for (const run of [...spoken.matchAll(RUN), ...note.matchAll(RUN)].map((match) => match[0]))
    for (const name of names(run))
      expect(
        placed.has(name) || isSymbol(name, placed),
        `${where} / ${step.title}: names ${name} in «${run}», which the solution never places`,
      ).toBe(true);
  // What the sentence names, the drawing beside it shows: a point at a cue, a pair as a
  // side, a whole polygon as a polygon. The old single step named the base of two equal
  // tetrahedra while its cues drew a plane the base did not lie in.
  for (const run of [...note.matchAll(RUN)].map((match) => match[0])) {
    const corners = names(run)
      .filter((name) => placed.has(name))
      .map((name) => placed.get(name)!);
    if (corners.length === 1) expect(shows(step.cues, corners[0]), `${where} / ${step.title}: names ${run}, undrawn`).toBe(true);
    if (corners.length < 2) continue;
    const chained = corners.every((corner, index) => index === 0 || showsSide(step.cues, corners[index - 1], corner));
    expect(chained || showsPolygon(step.cues, corners), `${where} / ${step.title}: names ${run}, which its own cues do not draw`).toBe(
      true,
    );
  }
  for (const [, run] of [...spoken.matchAll(PLANE), ...spoken.matchAll(AREA)]) {
    const corners = names(run).map((name) => placed.get(name)!);
    expect(showsPolygon(step.cues, corners), `${where} / ${step.title}: writes the polygon ${run} without drawing it`).toBe(true);
  }
}

function sceneInput(scene: Scene, slots: Record<string, SlotValue>): SolveInput {
  return assembleSolveInput({ scene, slots });
}
/** A configuration the volume method answers; a refusal is a valid outcome, silence is not. */
function checkVolumeSolution(input: SolveInput, where: string): boolean {
  const result = solve('distance-skew-lines', { ...input, method: 'volume' });
  if (!result.ok) {
    expect(result.error.length, `${where}: refused without an explanation`).toBeGreaterThan(20);
    return false;
  }
  const reference = solve('distance-skew-lines', { ...input, method: 'coordinate' });
  expect(reference.ok).toBe(true);
  if (reference.ok) expect(result.solution.answerTex, where).toBe(reference.solution.answerTex);
  const placed = placedPoints(input, result.solution);
  for (const step of result.solution.steps) {
    expect(step.cues.length, `${where} / ${step.title}: nothing to draw`).toBeGreaterThan(0);
    expect(step.lines.length, `${where} / ${step.title}: nothing to write`).toBeGreaterThan(0);
    checkStep(step, placed, where);
  }
  return true;
}

describe('the volume method for skew lines builds what it names', () => {
  it('states each claim of 6V = a·b·d·sinφ in a step of its own over the task book', () => {
    const tasks = LIBRARY.filter((task) => task.kind === 'distance-skew-lines');
    expect(tasks.length).toBeGreaterThan(0);
    let answered = 0;
    for (const task of tasks) {
      const loaded = loadLibraryTask(task);
      if (!loaded.ok) throw new Error(loaded.error);
      if (checkVolumeSolution(sceneInput(loaded.loaded.scene, loaded.loaded.slots), task.id)) answered += 1;
    }
    expect(answered).toBeGreaterThanOrEqual(3);
  });

  /*
   * The identity is a statement about a continuum of configurations, and a chosen example
   * checks one of them. Scale, shape and the pair of lines all enter the chain: the angle
   * may be right or oblique, the carried line may land on a vertex of the figure or on a
   * constructed point, and the volume may be read from a face of the figure or from a
   * height of its own.
   */
  it('keeps the chain honest across scales, shapes and pairs of skew lines', () => {
    let answered = 0;
    for (const a of ['1/10', '3/2', '√2', '7'])
      for (const [name, other] of [
        ['B', 'C1'],
        ['B', 'D1'],
        ['C', 'D1'],
        ['B1', 'D1'],
      ]) {
        answered += checkVolumeSolution(
          sceneInput(templateScene('cube', { a }), { l1: ['A', 'B1'], l2: [name, other] }),
          `cube ${a} A B1 / ${name} ${other}`,
        )
          ? 1
          : 0;
      }
    for (const b of ['1/3', '2', '√3'])
      for (const c of ['1/100', '5']) {
        const scene = templateScene('box', { a: '3', b, c });
        for (const slots of [
          { l1: ['A', 'B1'], l2: ['B', 'C1'] },
          { l1: ['A', 'C'], l2: ['B1', 'D1'] },
          { l1: ['A', 'A1'], l2: ['B', 'C'] },
        ])
          answered += checkVolumeSolution(sceneInput(scene, slots), `box 3 ${b} ${c} ${JSON.stringify(slots)}`) ? 1 : 0;
      }
    for (const a of ['2', '√6', '9']) {
      answered += checkVolumeSolution(
        sceneInput(templateScene('tetrahedron', { a }), { l1: ['A', 'B'], l2: ['C', 'D'] }),
        `tetrahedron ${a}`,
      )
        ? 1
        : 0;
      answered += checkVolumeSolution(
        sceneInput(templateScene('tetrahedron', { a }), { l1: ['A', 'B'], l2: ['C', 'D'] }),
        `tetrahedron ${a} swapped`,
      )
        ? 1
        : 0;
    }
    for (const n of ['3', '6'])
      for (const h of ['1/3', '5']) {
        answered += checkVolumeSolution(
          sceneInput(templateScene('prism', { n, a: '2', h }), { l1: ['A', 'B1'], l2: ['B', 'C'] }),
          `prism ${n} ${h}`,
        )
          ? 1
          : 0;
        answered += checkVolumeSolution(
          sceneInput(templateScene('pyramid', { n, a: '2', h }), { l1: ['A', 'B'], l2: ['C', 'S'] }),
          `pyramid ${n} ${h}`,
        )
          ? 1
          : 0;
      }
    expect(answered).toBeGreaterThanOrEqual(20);
  });
});
