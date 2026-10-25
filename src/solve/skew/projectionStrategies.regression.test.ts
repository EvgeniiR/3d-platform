/**
 * Skew distances read through the parallel-plane projection: every proof the public path accepts is compared with an independent
 * floating-point line-line distance from the resolved scene, never from the proof itself.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { radToNumber } from '../../math/rad';
import { resolveScene } from '../../model/resolveScene';
import { DEEP, localesFor } from '../../test/deep.testSupport';
import { yieldSweep } from '../../test/sweep';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { loadLibraryTask, type LibraryTask } from '../../tasks/library';
import { lineLineDistance, lineLineRelation, sub, dot, cross, norm, texValue, type Vec } from '../bench/atlasOracle';
import { solve } from '../solvers';
import { NOTE_BUDGET } from '../types';
import { prepareSkew } from './prepare';
import { solveSkew } from './solve';
import { SKEW_RULES } from './registry';

/** The default tier renders the first use in both languages and each later one in one, alternating (`localesFor`); `DEEP=1` renders both everywhere. */
let localeTurn = 0;

interface Case {
  readonly name: string;
  readonly template: { id: string; params: Record<string, string> };
  readonly extras?: LibraryTask['extras'];
  readonly l1: readonly string[];
  readonly l2: readonly string[];
  /** The goal-directed proof of the tetrahedron answers the share 1:2 only; the projection reduction has no frame there. */
  readonly onlyThird?: true;
}
const ratio = (name: string, a: string, b: string, m = '1', n = '2') => ({ name, def: { kind: 'ratio' as const, a, b, m, n } });
const prism = (params: Record<string, string>) => ({ id: 'prism', params: { origin: 'vertex', ...params } });

/** Vertex lines and lines through a point authored on an edge, for each figure the reduction serves. */
const CASES: readonly Case[] = [
  { name: 'box AD-BD1', template: { id: 'box', params: { a: '3', b: '4', c: '5' } }, l1: ['A', 'D'], l2: ['B', 'D1'] },
  { name: 'prism-3 AA1-BC1', template: prism({ n: '3', a: '3', h: '5' }), l1: ['A', 'A1'], l2: ['B', 'C1'] },
  { name: 'prism-3 AB-A1C1', template: prism({ n: '3', a: '3', h: '5' }), l1: ['A', 'B'], l2: ['A1', 'C1'] },
  { name: 'prism-3 AB-CA1', template: prism({ n: '3', a: '3', h: '5' }), l1: ['A', 'B'], l2: ['C', 'A1'] },
  {
    name: 'prism-3 AM-A1C1',
    template: prism({ n: '3', a: '3', h: '5' }),
    extras: [ratio('M', 'A', 'B')],
    l1: ['A', 'M'],
    l2: ['A1', 'C1'],
  },
  {
    name: 'prism-3 BC1-A1K',
    template: prism({ n: '3', a: '3', h: '5' }),
    extras: [ratio('K', 'A', 'A1')],
    l1: ['B', 'C1'],
    l2: ['A1', 'K'],
  },
  { name: 'cube AM-CB1', template: { id: 'cube', params: { a: '3' } }, extras: [ratio('M', 'A', 'B')], l1: ['A', 'M'], l2: ['C', 'B1'] },
  {
    name: 'pyramid-4 AM-CS',
    template: { id: 'pyramid', params: { n: '4', a: '3', h: '5' } },
    extras: [ratio('M', 'A', 'B')],
    l1: ['A', 'M'],
    l2: ['C', 'S'],
  },
  {
    name: 'tetrahedron AB-NK',
    template: { id: 'tetrahedron', params: { a: '2' } },
    extras: [ratio('N', 'A', 'C'), ratio('K', 'A', 'D')],
    l1: ['A', 'B'],
    l2: ['N', 'K'],
    onlyThird: true,
  },
  {
    name: 'tetrahedron AM-CK',
    template: { id: 'tetrahedron', params: { a: '2' } },
    extras: [ratio('M', 'A', 'B'), ratio('K', 'A', 'D')],
    l1: ['A', 'M'],
    l2: ['C', 'K'],
    onlyThird: true,
  },
  {
    name: 'tetrahedron BM-CK',
    template: { id: 'tetrahedron', params: { a: '2' } },
    extras: [ratio('M', 'A', 'B'), ratio('K', 'A', 'D')],
    l1: ['B', 'M'],
    l2: ['C', 'K'],
    onlyThird: true,
  },
];
/** Dimension variants of one case: the shared scale, a rational and an irrational scale of every length parameter. */
const SCALES: readonly ((params: Record<string, string>) => Record<string, string>)[] = [
  (params) => params,
  (params) =>
    Object.fromEntries(
      Object.entries(params).map(([key, value]) => [key, /^[a-z]$/.test(key) && key !== 'n' && /^\d+$/.test(value) ? `${value}/7` : value]),
    ),
  (params) =>
    Object.fromEntries(
      Object.entries(params).map(([key, value]) => [
        key,
        /^[a-z]$/.test(key) && key !== 'n' && /^\d+$/.test(value) ? `sqrt(2)*${value}` : value,
      ]),
    ),
];

function task(item: Case, scale: number, reverse: boolean, thirds = 0): LibraryTask {
  const params = SCALES[scale](item.template.params);
  const extras = item.extras?.map((extra) =>
    extra.def.kind === 'ratio' ? { ...extra, def: { ...extra.def, m: String(1 + thirds), n: String(2 + thirds) } } : extra,
  );
  const order = (line: readonly string[]) => (reverse ? [...line].reverse() : [...line]);
  return {
    id: `p08/${item.name}`,
    title: item.name,
    statement: 'Skew distance.',
    template: { id: item.template.id, params },
    ...(extras ? { extras } : {}),
    kind: 'distance-skew-lines',
    slots: { l1: order(item.l1), l2: order(item.l2) },
    methods: ['synthetic', 'coordinate'],
  } as LibraryTask;
}
function load(item: LibraryTask) {
  const loaded = loadLibraryTask(item);
  if (!loaded.ok) throw new Error(loaded.error);
  const { scene, slots } = loaded.loaded;
  const resolved = resolveScene(scene);
  const position = (id: string): Vec => {
    const point = resolved.byId.get(id)?.position;
    if (!point) throw new Error(`unresolved ${id}`);
    return [radToNumber(point.x), radToNumber(point.y), radToNumber(point.z)];
  };
  const lines = [slots.l1, slots.l2].map((slot) => (slot as unknown as string[]).map(position));
  return { scene, slots, lines };
}
/** Distance read from a printed exact answer, or null when the solver proved nothing. */
function proved(result: ReturnType<typeof solve>): number | null {
  if (!result.ok || result.diagnostics?.kind !== 'semantic-proof') return null;
  return texValue(result.solution.answerTex)?.value ?? null;
}
function run(item: LibraryTask, method: 'synthetic' | 'coordinate' = 'synthetic') {
  const { scene, slots } = load(item);
  return solve('distance-skew-lines', { ...assembleSolveInput({ scene, taskKind: 'distance-skew-lines', slots }), method });
}
const expected = (item: LibraryTask) => {
  const [first, second] = load(item).lines;
  return lineLineDistance(first[0], first[1], second[0], second[1]);
};

afterEach(() => setAppLocale('ru'));

describe('skew distance through the plane of one line and a parallel to the other', () => {
  it('proves every case in both orders of the lines and points, for each dimension scale and authored share', async () => {
    const failures: string[] = [];
    let index = 0;
    for (const item of CASES)
      for (const [scale, reverse, thirds] of [
        [0, false, 0],
        [1, true, 0],
        [2, false, 1],
        [0, true, 2],
      ] as const) {
        // The default tier samples the variants; DEEP=1 runs all of them.
        if (item.onlyThird && thirds) continue;
        if (!DEEP && index++ % 2 !== 0) continue;
        const variant = task(item, scale, reverse, thirds);
        const [first, second] = load(variant).lines;
        expect(lineLineRelation(first[0], first[1], second[0], second[1]), item.name).toBe('skew');
        const value = proved(run(variant));
        const label = `${item.name} scale ${scale} reverse ${reverse} share ${thirds}`;
        if (value === null) failures.push(`${label}: no proof`);
        else if (Math.abs(value - expected(variant)) / expected(variant) > 1e-9)
          failures.push(`${label}: ${value} instead of ${expected(variant)}`);
        await yieldSweep();
      }
    expect(failures).toEqual([]);
  }, 900000);

  it('answers the distance of the lines, also where the common perpendicular leaves both segments', () => {
    let outside = 0;
    for (const item of CASES) {
      const variant = task(item, 0, false);
      const [first, second] = load(variant).lines;
      const d1 = sub(first[1], first[0]),
        d2 = sub(second[1], second[0]),
        w = sub(first[0], second[0]);
      const a = dot(d1, d1),
        b = dot(d1, d2),
        c = dot(d2, d2),
        d = dot(d1, w),
        e = dot(d2, w);
      // Parameters of the closest points along each segment.
      const s = (b * e - c * d) / (a * c - b * b),
        t = (a * e - b * d) / (a * c - b * b);
      if (s >= 0 && s <= 1 && t >= 0 && t <= 1) continue;
      outside++;
      const value = proved(run(variant));
      expect(value, item.name).not.toBeNull();
      // The segment distance would be larger: the answer is the distance of the lines.
      expect(Math.abs(value! - Math.abs(dot(w, cross(d1, d2))) / norm(cross(d1, d2)))).toBeLessThan(1e-9);
    }
    expect(outside).toBeGreaterThan(0);
  });

  it('keeps the proof of a pair the native orbits already prove', () => {
    const item = task(
      { name: 'box AA1-CD1', template: { id: 'box', params: { a: '3', b: '4', c: '5' } }, l1: ['A', 'A1'], l2: ['C', 'D1'] },
      0,
      false,
    );
    const { scene, slots } = load(item);
    const input = { ...assembleSolveInput({ scene, taskKind: 'distance-skew-lines', slots }), method: 'synthetic' as const };
    const prepared = prepareSkew(input);
    expect(prepared.status).toBe('ready');
    const outcome = solveSkew(input, { rules: SKEW_RULES });
    expect(outcome.status).toBe('proved');
    expect('planId' in outcome && outcome.planId).not.toMatch(/projection/);
  });

  it('gives no proof for lines that meet or are parallel, and names the refusal', () => {
    const body = { id: 'prism', params: { origin: 'vertex', n: '3', a: '3', h: '5' } };
    for (const [l1, l2] of [
      [
        ['A', 'B'],
        ['A', 'C'],
      ],
      [
        ['A', 'B'],
        ['A1', 'B1'],
      ],
      [
        ['A', 'A1'],
        ['B', 'B1'],
      ],
    ]) {
      const variant = {
        id: 'p08/meet',
        title: 'meet',
        statement: '',
        template: body,
        kind: 'distance-skew-lines',
        slots: { l1, l2 },
      } as LibraryTask;
      const { scene, slots } = load(variant);
      expect(proved(run(variant)), `${l1}/${l2}`).toBeNull();
      const prepared = prepareSkew({ ...assembleSolveInput({ scene, taskKind: 'distance-skew-lines', slots }), method: 'synthetic' });
      expect(prepared).toMatchObject({ status: 'outside-framework', reason: 'configuration' });
    }
  });

  it('states the reduction in both locales within the note budget', () => {
    for (const locale of localesFor(localeTurn++))
      for (const name of ['box AD-BD1', 'prism-3 AA1-BC1', 'pyramid-4 AM-CS']) {
        setAppLocale(locale);
        const result = run(
          task(
            CASES.find((entry) => entry.name === name)!,
            0,
            false,
          ),
        );
        expect(proved(result), `${name} ${locale}`).not.toBeNull();
        if (!result.ok) continue;
        for (const step of result.solution.steps) {
          expect((step.note ?? '').length).toBeLessThanOrEqual(NOTE_BUDGET);
          if (locale === 'en') expect(`${step.title}${step.note ?? ''}`).not.toMatch(/[А-Яа-я]/);
        }
        expect(result.solution.steps.some((step) => /⟂|\\perp/.test(step.lines.join('') + (step.note ?? '')))).toBe(true);
      }
  });
});
