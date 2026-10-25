/** Printed formulas remain readable across task-book and fractional-dimension inputs. */
import { beforeAll, describe, expect, it } from 'vitest';
import { resolveScene } from '../model/resolveScene';
import { addPoint } from '../model/sceneObjects';
import { computeFigure, toSolvePoints } from '../model/figure';
import { resolveBodies } from '../model/bodies';
import { sampledLibrarySolutionsYielding } from '../tasks/libraryCorpus.testSupport';
import { sweepSize } from '../test/deep.testSupport';
import { yieldSweep } from '../test/sweep';
import { solve } from './solvers';
import type { Pt, SolutionMethod, TaskKind, SolveInput } from './types';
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

/** Every line and the final answer of one solution, labelled for a failure message. */
function linesOf(label: string, steps: readonly { lines: readonly string[] }[], answerTex: string): { label: string; line: string }[] {
  return [...steps.flatMap((step) => step.lines.map((line) => ({ label, line }))), { label: `${label} ANSWER`, line: answerTex }];
}

function badLines(entries: readonly { label: string; line: string }[]): string[] {
  return entries.flatMap(({ label, line }) => nestedFractionHits(line).map((hit) => `${label} :: ${hit}`));
}

// The default tier reads the first entry of every (kind, method, body) cell of the book; `DEEP=1` reads every pair.
it(
  'stacks no `\\dfrac` inside another over the whole task book',
  async () => {
    const entries: { label: string; line: string }[] = [];
    for (const { task, method, solution } of await sampledLibrarySolutionsYielding())
      entries.push(...linesOf(`${task.id}/${method}`, solution.steps, solution.answerTex));
    expect(entries.length).toBeGreaterThan(sweepSize(120, 500));
    expect(badLines(entries)).toEqual([]);
  },
  sweepSize(300_000, 900_000),
);

/** Relative points make arithmetic substitutions exercise fractional inputs. */
describe('over a grid of figures with a ratio point of denominator 3', () => {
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
    // A regular hexagonal base exercises non-rectangular face geometry.
    world('prism', { n: '6', a: '2', h: '3', origin: 'vertex' }, [
      { name: 'M', a: 'A', b: 'B' },
      { name: 'T', a: 'A', b: 'D1', m: '1', n: '2' },
    ]),
    // A section of this prism by the school-proof search (the synthetic and the volume method share it) takes one to two
    // minutes per plane (exact radical coordinates of a regular 12-gon), so the default tier leaves those cells to the
    // deep tier and still solves its sections by the coordinate method; the other worlds cover the search.
    {
      ...world('prism', { n: '12', a: '2', h: '5', origin: 'vertex' }, [
        { name: 'M', a: 'A', b: 'C' },
        { name: 'T', a: 'A', b: 'G1', m: '1', n: '2' },
      ]),
      slowSections: true,
    },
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

  /**
   * How many cases of each kind a figure contributes. The deep tier takes the first `full` cases of every
   * enumeration; the default tier takes `reduced` of those spread evenly over the same enumeration, so every
   * kind, method and figure stays represented and the cases still range over the enumerated points and lines.
   * The search methods cost a second or more per case on the sections and the angles, the rest are cheap.
   */
  const spread = <T>(list: readonly T[], reduced: number, full: number): T[] => {
    const head = list.slice(0, full);
    const count = Math.min(head.length, sweepSize(reduced, full));
    return Array.from({ length: count }, (_, i) => head[Math.floor((i * head.length) / count)]);
  };

  const entries: { label: string; line: string }[] = [];
  beforeAll(
    async () => {
      for (const { points, input, ...world } of WORLDS) {
        const names = points.map((point) => point.name);
        const pairs = combos(names, 2);
        const triples = combos(names, 3).slice(0, 40);
        const byName = (list: readonly string[]) => list.map((name) => points.find((point) => point.name === name)!);
        const cases: [TaskKind, Record<string, Pt[]>][] = [
          ...spread(combos(pairs, 2), 10, 60).map(([l1, l2]): [TaskKind, Record<string, Pt[]>] => [
            'angle-lines',
            { l1: byName(l1), l2: byName(l2) },
          ]),
          ...spread(pairs, 3, 10).flatMap((line) =>
            spread(triples, 3, 8).map((plane): [TaskKind, Record<string, Pt[]>] => [
              'angle-line-plane',
              { line: byName(line), plane: byName(plane) },
            ]),
          ),
          ...spread(combos(triples.slice(0, 8), 2), 5, 20).map(([p1, p2]): [TaskKind, Record<string, Pt[]>] => [
            'angle-planes',
            { plane1: byName(p1), plane2: byName(p2) },
          ]),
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
                .map((plane): [TaskKind, Record<string, Pt[]>] => [
                  'distance-point-plane',
                  { point: byName([point]), plane: byName(plane) },
                ]),
            ),
          ...names
            .slice(0, 5)
            .flatMap((point) =>
              spread(pairs, 3, 10).map((line): [TaskKind, Record<string, Pt[]>] => [
                'distance-point-line',
                { point: byName([point]), line: byName(line) },
              ]),
            ),
          ...spread(combos(pairs, 2), 8, 60).map(([l1, l2]): [TaskKind, Record<string, Pt[]>] => [
            'distance-skew-lines',
            { l1: byName(l1), l2: byName(l2) },
          ]),
          ...combos(names, 4)
            .slice(0, 30)
            .map((tetra): [TaskKind, Record<string, Pt[]>] => ['tetrahedron-volume', { tetra: byName(tetra) }]),
          ...spread(triples, 3, 30).map((plane): [TaskKind, Record<string, Pt[]>] => ['section', { plane: byName(plane) }]),
        ];

        for (const [kind, slots] of cases) {
          for (const method of METHODS) {
            if (sweepSize(true, false) && 'slowSections' in world && kind === 'section' && method !== 'coordinate') continue;
            await yieldSweep();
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
    },
    sweepSize(600_000, 7_200_000),
  );

  it('reaches enough solutions for the property to mean something', () => {
    // Not the property itself — a guard that the grid actually exercised the solvers,
    // the same guard `substitutedSteps.test.ts` keeps beside its own grid sweep.
    expect(entries.length, `lines ${entries.length}`).toBeGreaterThan(sweepSize(0, 2000));
    expect(entries.some(({ line }) => line.includes('\\dfrac{16}{3}') || line.includes('\\dfrac{32}{3}'))).toBe(true);
  });

  it('stacks no `\\dfrac` inside another, and throws nothing', () => {
    expect(entries.filter(({ label }) => label.includes('THROWN'))).toEqual([]);
    expect(badLines(entries).slice(0, 10)).toEqual([]);
  });
});
