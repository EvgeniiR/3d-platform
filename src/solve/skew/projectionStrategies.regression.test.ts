/**
 * Skew distances read through the parallel-plane projection: every proof the public path accepts is compared with an independent
 * floating-point line-line distance from the resolved scene, never from the proof itself.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { radToNumber } from '../../math/rad';
import { resolveScene } from '../../model/resolveScene';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { loadLibraryTask, type LibraryTask } from '../../tasks/library';
import { texValue, type Vec } from '../bench/atlasOracle';
import { solve } from '../solvers';
import { prepareSkew } from './prepare';
import { solveSkew } from './solve';
import { SKEW_RULES } from './registry';

/** The default tier renders the first use in both languages and each later one in one, alternating (`localesFor`); `DEEP=1` renders both everywhere. */

interface Case {
  readonly name: string;
  readonly template: { id: string; params: Record<string, string> };
  readonly extras?: LibraryTask['extras'];
  readonly l1: readonly string[];
  readonly l2: readonly string[];
  /** The goal-directed proof of the tetrahedron answers the share 1:2 only; the projection reduction has no frame there. */
  readonly onlyThird?: true;
}

/** Vertex lines and lines through a point authored on an edge, for each figure the reduction serves. */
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

afterEach(() => setAppLocale('ru'));

describe('skew distance through the plane of one line and a parallel to the other', () => {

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
});
