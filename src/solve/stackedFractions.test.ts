/**
 * No generated line nests a `\dfrac` inside the numerator or denominator of another one.
 *
 * The lengths a school argument divides really do come out as fractions — a ratio point
 * with denominator 3 on a cube's diagonal produces `16/3` and `32/3` as ordinary lengths —
 * and a division that stacks one of those inside another `\dfrac` prints three storeys of
 * fraction in the 309 px explanation column: `\dfrac{\dfrac{16}{3}}{4\cdot\dfrac{4\sqrt3}{3}}`.
 * `ratioSubstitutionTex` and `quotientSubstitutionTex` (`./helpers`) both switch to a colon
 * division instead once either side already prints as a fraction, and every generator that
 * substitutes a division goes through one of the two (or through `dividedTex` in
 * `solvers.ts`, which asks `quotientSubstitutionTex` the same question for a single already-
 * signed numerator). This file is the property that the switch actually happens everywhere
 * it needs to, read off the printed lines rather than off a list of call sites — the same
 * reading `substitutedSteps.test.ts` already uses for the substitution line itself.
 *
 * One shape is exempt, narrow and explained where it is defined below: a regular base's
 * circumradius read off its central angle, where a table cosine prints as one small
 * fraction inside a parenthesised difference and a colon would only widen the line.
 * Anything else that stacks is a failure, so a regression anywhere new is still caught,
 * and a companion test below keeps the exemption honest by requiring it to actually match
 * something in the same grid.
 */
import { describe, expect, it } from 'vitest';
import { resolveScene } from '../model/resolveScene';
import { addPoint } from '../model/sceneObjects';
import { computeFigure, toSolvePoints } from '../model/figure';
import { resolveBodies } from '../model/bodies';
import { loadLibraryTask } from '../tasks/library';
import { atLeast, BOOK } from '../tasks/libraryTier.testSupport';
import { boundFor, sampled } from '../test/tier';
import { solve } from './solvers';
import type { Pt, SolutionMethod, TaskKind, SolveInput } from './types';
import { slotIds } from './types';
import { templateScene } from '../test/scenes';

/** Every `\dfrac` group that contains another `\dfrac`, one entry per offending group. */
function nestedFractionHits(tex: string): string[] {
  const hits: string[] = [];
  for (let at = tex.indexOf('\\dfrac'); at >= 0; at = tex.indexOf('\\dfrac', at + 1)) {
    let cursor = at + '\\dfrac'.length;
    for (let group = 0; group < 2; group += 1) {
      while (tex[cursor] === ' ') cursor += 1;
      if (tex[cursor] !== '{') break;
      let depth = 0;
      const start = cursor + 1;
      let end = cursor;
      for (; end < tex.length; end += 1) {
        if (tex[end] === '{') depth += 1;
        else if (tex[end] === '}') {
          depth -= 1;
          if (depth === 0) break;
        }
      }
      if (tex.slice(start, end).includes('\\dfrac')) hits.push(tex.slice(at, end + 1));
      cursor = end + 1;
    }
  }
  return hits;
}

/**
 * `R^2 = side^2 / (2(1 - cos θ))`, the circumradius of a regular base from its central
 * angle (`src/solve/schoolProof.ts`, the non-square-base branch around line 462). The
 * table cosine of 60°, 120°, 45°... prints as a small `\dfrac` inside the parenthesised
 * difference, which is a two-level nesting, not the three-storey shape the property is
 * about — `R^2=\dfrac{4}{2\left(1-\dfrac{1}{2}\right)}=4` stays a single narrow `\dfrac`
 * with one small fraction inside it. Rewriting it as a colon division would read
 * `4 : \left(2\left(1-\dfrac{1}{2}\right)\right)=4`: a colon and an embedded `\dfrac` on
 * one line, with an extra pair of parentheses, for a line that was not too wide to begin
 * with. Left as `\dfrac` deliberately, with both shapes written out above.
 */
const CIRCUMRADIUS_CENTRAL_ANGLE = /\{2\\left\(1-/;

function unexemptedHits(line: string): string[] {
  if (CIRCUMRADIUS_CENTRAL_ANGLE.test(line)) return [];
  return nestedFractionHits(line);
}

/** Every line and the final answer of one solution, labelled for a failure message. */
function linesOf(label: string, steps: readonly { lines: readonly string[] }[], answerTex: string): { label: string; line: string }[] {
  return [...steps.flatMap((step) => step.lines.map((line) => ({ label, line }))), { label: `${label} ANSWER`, line: answerTex }];
}

function badLines(entries: readonly { label: string; line: string }[]): string[] {
  return entries.flatMap(({ label, line }) => unexemptedHits(line).map((hit) => `${label} :: ${hit}`));
}

it('stacks no `\\dfrac` inside another over the whole task book', () => {
  const entries: { label: string; line: string }[] = [];
  for (const task of BOOK) {
    const loaded = loadLibraryTask(task);
    if (!loaded.ok) continue;
    const { scene, slots } = loaded.loaded;
    const resolved = resolveScene(scene);
    const figure = computeFigure(scene, resolved);
    const points = toSolvePoints(figure);
    for (const method of task.methods ?? ['coordinate']) {
      const chosen: Record<string, Pt[]> = {};
      for (const [key, names] of Object.entries(slots)) {
        chosen[key] = slotIds(names)
          .map((name) => points.find((point) => point.name === name))
          .filter((point): point is Pt => point !== undefined);
      }
      const result = solve(task.kind, {
        slots: chosen,
        allPoints: points,
        scene,
        method,
        faces: figure.faces.map((face) => face.positions),
        bodies: resolveBodies(scene, resolved).flatMap((body) =>
          body.geometry ? [{ id: body.id, label: body.kind, geometry: body.geometry }] : [],
        ),
      });
      if (!result.ok) continue;
      entries.push(...linesOf(`${task.id}/${method}`, result.solution.steps, result.solution.answerTex));
    }
  }
  expect(entries.length).toBeGreaterThan(atLeast(500));
  expect(badLines(entries)).toEqual([]);
});

/**
 * The same property over a grid of figures, including a ratio point with denominator 3.
 *
 * The task book happened to hold 23 lines that stacked before the colon rule — far too
 * few to trust that every call site was actually reached, and none of them a median or
 * a school cosine rule (`substitutedSteps.test.ts` has to sweep a grid for the same reason:
 * a generator that works for the task book's own numbers and gives up on a fraction would
 * pass it while failing every teacher's own figure). `T`, one third of the way along an
 * edge from one of its ends, is exactly the ratio point this was measured against: it makes
 * lengths through it come out as thirds, so every angle and distance through it
 * substitutes a fraction somewhere in its chain, in whichever role — numerator or
 * denominator, coordinate or school — that chain's own division happens to need one in.
 */
describe('over a grid of figures with a ratio point of denominator 3', () => {
  const STRIDE = 5;
  const METHODS: SolutionMethod[] = ['coordinate', 'synthetic', 'volume'];

  function world(
    template: string,
    params: Record<string, string>,
    extras: { name: string; a: string; b: string; m?: string; n?: string }[],
  ) {
    let scene = templateScene(template, params);
    const idOf = (name: string) => scene.points.find((point) => point.name === name)!.id;
    for (const extra of extras) {
      const def =
        extra.m !== undefined && extra.n !== undefined
          ? { kind: 'ratio' as const, a: idOf(extra.a), b: idOf(extra.b), m: extra.m, n: extra.n }
          : { kind: 'midpoint' as const, a: idOf(extra.a), b: idOf(extra.b) };
      scene = addPoint(scene, { name: extra.name, role: 'aux', def }).scene;
    }
    const resolved = resolveScene(scene);
    const figure = computeFigure(scene, resolved);
    const points = toSolvePoints(figure);
    const input: SolveInput = {
      scene,
      allPoints: points,
      faces: figure.faces.map((face) => face.positions),
      slots: {},
      bodies: resolveBodies(scene, resolved).flatMap((body) =>
        body.geometry ? [{ id: body.id, label: body.kind, geometry: body.geometry }] : [],
      ),
    };
    return { points, input };
  }

  const WORLDS = [
    // `T` divides `AC1` in ratio 1:2, one third of the way — denominator 3, the point the
    // stacking was measured against; `M`/`N` give further pairs of lines and planes through it.
    world('cube', { a: '4' }, [
      { name: 'M', a: 'A', b: 'B' },
      { name: 'N', a: 'C', b: 'C1' },
      { name: 'T', a: 'A', b: 'C1', m: '1', n: '2' },
    ]),
    // A regular hexagonal base: the circumradius-by-central-angle family (the exemption
    // above) and the figure's own face and pyramid order both live here.
    world('prism', { n: '6', a: '2', h: '3', origin: 'vertex' }, [
      { name: 'M', a: 'A', b: 'B' },
      { name: 'T', a: 'A', b: 'D1', m: '1', n: '2' },
    ]),
    world('prism', { n: '12', a: '2', h: '5', origin: 'vertex' }, [
      { name: 'M', a: 'A', b: 'C' },
      { name: 'T', a: 'A', b: 'G1', m: '1', n: '2' },
    ]),
    // n = 3: a triangular base, where the central angle is 120° and its cosine is negative.
    world('pyramid', { n: '3', a: '6', h: '6', origin: 'center' }, [
      { name: 'M', a: 'A', b: 'B' },
      { name: 'T', a: 'S', b: 'C', m: '1', n: '2' },
    ]),
  ];

  const combos = <T>(list: readonly T[], size: number): T[][] => {
    const out: T[][] = [];
    const walk = (from: number, current: T[]) => {
      if (current.length === size) {
        out.push([...current]);
        return;
      }
      for (let i = from; i < list.length; i += 1) walk(i + 1, [...current, list[i]]);
    };
    walk(0, []);
    return out;
  };

  const entries: { label: string; line: string }[] = [];
  for (const { points, input } of WORLDS) {
    const names = points.map((point) => point.name);
    const pairs = combos(names, 2);
    const triples = combos(names, 3).slice(0, 40);
    const byName = (list: readonly string[]) => list.map((name) => points.find((point) => point.name === name)!);
    const cases: [TaskKind, Record<string, Pt[]>][] = [
      ...combos(pairs, 2)
        .slice(0, 60)
        .map(([l1, l2]): [TaskKind, Record<string, Pt[]>] => ['angle-lines', { l1: byName(l1), l2: byName(l2) }]),
      ...pairs
        .slice(0, 10)
        .flatMap((line) =>
          triples
            .slice(0, 8)
            .map((plane): [TaskKind, Record<string, Pt[]>] => ['angle-line-plane', { line: byName(line), plane: byName(plane) }]),
        ),
      ...combos(triples.slice(0, 8), 2)
        .slice(0, 20)
        .map(([p1, p2]): [TaskKind, Record<string, Pt[]>] => ['angle-planes', { plane1: byName(p1), plane2: byName(p2) }]),
      ...pairs.slice(0, 8).flatMap((edge) =>
        names.slice(0, 4).flatMap((x) =>
          names
            .slice(0, 4)
            .filter((y) => y !== x)
            .slice(0, 1)
            .map((y): [TaskKind, Record<string, Pt[]>] => ['dihedral-edge', { edge: byName(edge), p1: byName([x]), p2: byName([y]) }]),
        ),
      ),
      ...names
        .slice(0, 5)
        .flatMap((point) =>
          triples
            .slice(0, 10)
            .map((plane): [TaskKind, Record<string, Pt[]>] => ['distance-point-plane', { point: byName([point]), plane: byName(plane) }]),
        ),
      ...names
        .slice(0, 5)
        .flatMap((point) =>
          pairs
            .slice(0, 10)
            .map((line): [TaskKind, Record<string, Pt[]>] => ['distance-point-line', { point: byName([point]), line: byName(line) }]),
        ),
      ...combos(pairs, 2)
        .slice(0, 60)
        .map(([l1, l2]): [TaskKind, Record<string, Pt[]>] => ['distance-skew-lines', { l1: byName(l1), l2: byName(l2) }]),
      ...combos(names, 4)
        .slice(0, 30)
        .map((tetra): [TaskKind, Record<string, Pt[]>] => ['tetrahedron-volume', { tetra: byName(tetra) }]),
      ...triples.slice(0, 30).map((plane): [TaskKind, Record<string, Pt[]>] => ['section', { plane: byName(plane) }]),
    ];
    // The fast tier takes every fifth case of each figure.
    for (const [kind, slots] of sampled(cases, STRIDE)) {
      for (const method of METHODS) {
        let result: ReturnType<typeof solve>;
        try {
          result = solve(kind, { ...input, slots, method });
        } catch (error) {
          entries.push({ label: `${kind} [${method}] THROWN`, line: String(error instanceof Error ? error.message : error) });
          continue;
        }
        if (!result.ok) continue;
        entries.push(...linesOf(`${kind} [${method}]`, result.solution.steps, result.solution.answerTex));
      }
    }
  }

  it('reaches enough solutions for the property to mean something', () => {
    // Not the property itself — a guard that the grid actually exercised the solvers,
    // the same guard `substitutedSteps.test.ts` keeps beside its own grid sweep.
    expect(entries.length).toBeGreaterThan(boundFor(2000, STRIDE));
    expect(entries.some(({ line }) => line.includes('\\dfrac{16}{3}') || line.includes('\\dfrac{32}{3}'))).toBe(true);
  });

  it('stacks no `\\dfrac` inside another, and throws nothing', () => {
    expect(entries.filter(({ label }) => label.includes('THROWN'))).toEqual([]);
    expect(badLines(entries).slice(0, 10)).toEqual([]);
  });

  it('keeps the exemption honest: it still matches a real line in this grid', () => {
    // A narrow exemption that stops matching anything is not doing its documented job —
    // it is either dead code or, worse, silently exempting a different, wider shape.
    expect(entries.some(({ line }) => line.startsWith('R^2=') && CIRCUMRADIUS_CENTRAL_ANGLE.test(line))).toBe(true);
  });
}, 120000);
