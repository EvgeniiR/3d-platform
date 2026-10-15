import { describe, expect, it } from 'vitest';
import { libraryInput } from '../tasks/libraryCorpus.testSupport';
import { BOOK } from '../tasks/libraryTier.testSupport';
import { KIND_SOLVERS, solveSchoolTraced } from './school';

import type { SchoolMethod } from './schoolChoose';
import { world, type Extra, type World } from './worlds.testSupport';
import type { TaskKind, SolveInput } from './types';

/**
 * Every route a plan lists must win somewhere. A route that never wins is dead code or a gap: the
 * skew route that a control-flow early return kept from ever running looked exactly like a route that
 * simply lost to a shorter one, and only a record of which route answered which task shows the
 * difference. Each route has a witness here, a task of a small fixed grid on which it is printed;
 * the task book is walked as well, and a route it prints is just as good a proof.
 */

const CUBE_EXTRAS: Extra[] = [
  { name: 'M', a: 'A', b: 'B' },
  { name: 'N', a: 'C', b: 'C1' },
  { name: 'T', a: 'A', b: 'C1', m: '1', n: '3' },
];
const PYRAMID_EXTRAS: Extra[] = [
  { name: 'M', a: 'S', b: 'C' },
  { name: 'O', a: 'A', b: 'C' },
];
const WORLDS = {
  cube: world('cube', { a: '4' }, CUBE_EXTRAS),
  box: world('box', { a: '3', b: '4', c: '12' }, []),
  // The faces of a pyramid are inclined to its base at an angle the condition gives.
  pyramidFace: world(
    'pyramid',
    { n: '4', baseMeasure: 'inradius', baseInradius: '3', heightMode: 'face-inclination', faceInclination: '45', origin: 'center' },
    PYRAMID_EXTRAS,
  ),
  pyramidEdge: world(
    'pyramid',
    { n: '4', baseMeasure: 'side', a: '6', heightMode: 'edge-inclination', edgeInclination: '60', origin: 'vertex' },
    PYRAMID_EXTRAS,
  ),
} satisfies Record<string, World>;

interface Witness {
  route: string;
  world: keyof typeof WORLDS;
  kind: TaskKind;
  slots: Record<string, string[]>;
  method: SchoolMethod;
}
const on = (
  route: string,
  kind: TaskKind,
  slots: Record<string, string[]>,
  method: SchoolMethod = 'synthetic',
  figure: keyof typeof WORLDS = 'cube',
): Witness => ({ route, world: figure, kind, slots, method });

const WITNESSES: Witness[] = [
  on('angle-lines.general', 'angle-lines', { l1: ['D', 'D1'], l2: ['B1', 'N'] }),
  on('angle-lines.diagonals', 'angle-lines', { l1: ['C', 'A1'], l2: ['D', 'B1'] }),
  on('line-plane.right-triangle', 'angle-line-plane', { line: ['A', 'D'], plane: ['M', 'N', 'T'] }),
  on('line-plane.parallel', 'angle-line-plane', { line: ['A', 'D'], plane: ['C', 'B1', 'C1'] }),
  on('line-plane.normal', 'angle-line-plane', { line: ['A1', 'B1'], plane: ['A', 'D', 'C1'] }),
  on('line-plane.perpendicular-plane', 'angle-line-plane', { line: ['C', 'C1'], plane: ['A', 'C', 'B1'] }),
  on('line-plane.given-by-figure', 'angle-line-plane', { line: ['A', 'S'], plane: ['A', 'C', 'D'] }, 'synthetic', 'pyramidEdge'),
  on('line-plane.volume', 'angle-line-plane', { line: ['A1', 'B1'], plane: ['A', 'D', 'C1'] }, 'volume'),
  on('line-plane.volume-carried', 'angle-line-plane', { line: ['A1', 'B1'], plane: ['A', 'D', 'C1'] }, 'volume'),
  on('line-plane.volume-in-plane', 'angle-line-plane', { line: ['A1', 'T'], plane: ['B', 'D', 'T'] }, 'volume'),
  on('dihedral.feet', 'angle-planes', { plane1: ['A', 'B', 'B1'], plane2: ['A', 'A1', 'T'] }),
  on('dihedral.by-figure', 'angle-planes', { plane1: ['A', 'B', 'C'], plane2: ['A', 'D', 'D1'] }),
  on('dihedral.given-by-figure', 'angle-planes', { plane1: ['A', 'B', 'S'], plane2: ['B', 'C', 'D'] }, 'synthetic', 'pyramidFace'),
  on('point-plane.height-share', 'distance-point-plane', { point: ['M'], plane: ['A', 'B1', 'D1'] }),
  on('point-plane.projection', 'distance-point-plane', { point: ['B1'], plane: ['C', 'D', 'C1'] }),
  on('point-plane.edge-plane', 'distance-point-plane', { point: ['B'], plane: ['D', 'A1', 'B1'] }),
  on('point-plane.figure-perpendicular', 'distance-point-plane', { point: ['M'], plane: ['C', 'B1', 'N'] }),
  on('point-plane.perpendicular', 'distance-point-plane', { point: ['B'], plane: ['D', 'A1', 'B1'] }),
  on('point-plane.volume-box', 'distance-point-plane', { point: ['B1'], plane: ['A', 'C', 'D1'] }),
  on('point-plane.volume', 'distance-point-plane', { point: ['B'], plane: ['D', 'A1', 'B1'] }, 'volume'),
  // The foot of a perpendicular prints fewer steps here but constructs more points, so it costs more.
  on('point-line.three-perpendiculars', 'distance-point-line', { point: ['A1'], line: ['B', 'D'] }, 'synthetic', 'box'),
  on('point-line.foot', 'distance-point-line', { point: ['M'], line: ['D', 'T'] }),
  on('skew.parallel', 'distance-skew-lines', { l1: ['D', 'D1'], l2: ['C1', 'N'] }),
  on('skew.coplanar', 'distance-skew-lines', { l1: ['C', 'T'], l2: ['A1', 'T'] }),
  on('skew.volume-identity', 'distance-skew-lines', { l1: ['B', 'N'], l2: ['B1', 'M'] }, 'volume'),
  on('skew.common-perpendicular', 'distance-skew-lines', { l1: ['B', 'D'], l2: ['C1', 'T'] }),
  on('skew.common-perpendicular-reversed', 'distance-skew-lines', { l1: ['A', 'N'], l2: ['B1', 'D1'] }),
  on('skew.parallel-plane', 'distance-skew-lines', { l1: ['D', 'D1'], l2: ['M', 'T'] }),
  on('skew.segment-parallel', 'distance-skew-lines', { l1: ['D', 'T'], l2: ['A1', 'D1'] }),
  on('skew.perpendicular-plane', 'distance-skew-lines', { l1: ['B', 'N'], l2: ['B1', 'M'] }),
];

/** What a witness answered: the routes that were printed. */
function winners(witness: Witness): { ok: boolean; won: string[]; seen: string[] } {
  const figure = WORLDS[witness.world];
  const slots = Object.fromEntries(
    Object.entries(witness.slots).map(([key, names]) => [key, names.map((name) => figure.points.find((point) => point.name === name)!)]),
  );
  const input: SolveInput = { ...figure.input, slots, targets: {}, method: witness.method, scale: null };
  const { outcome, events } = solveSchoolTraced(witness.kind, input, witness.method);
  return {
    ok: outcome.ok,
    won: events.filter((event) => event.outcome === 'won').map((event) => event.route),
    seen: events.map((event) => event.route),
  };
}

const declared = (): string[] => [...new Set(KIND_SOLVERS.flatMap((solver) => solver.routes ?? []))];

describe('the routes of the plans of the school method', () => {
  const answered = WITNESSES.map((witness) => ({ witness, ...winners(witness) }));

  it('are listed once each, by the plan of the kind that owns them', () => {
    const all = KIND_SOLVERS.flatMap((solver) => solver.routes ?? []);
    expect(new Set(all).size).toBe(all.length);
    expect(declared().length).toBeGreaterThanOrEqual(30);
  });

  it('are printed by the task each witness names', () => {
    for (const { witness, ok, won } of answered) {
      expect(ok, `${witness.route}: refused`).toBe(true);
      expect(won, `${witness.route} on ${witness.kind} ${JSON.stringify(witness.slots)}`).toContain(witness.route);
    }
  });

  it('are each printed on the grid of witnesses or on the task book, and no route is listed without being reachable', () => {
    const printed = new Set(answered.flatMap(({ won }) => won));
    for (const task of BOOK) {
      for (const method of ['synthetic', 'volume'] as const) {
        if (!(task.methods ?? []).includes(method)) continue;
        const { events } = solveSchoolTraced(task.kind, { ...libraryInput(task).input, method }, method);
        events.filter((event) => event.outcome === 'won').forEach((event) => printed.add(event.route));
      }
    }
    expect(
      declared().filter((route) => !printed.has(route)),
      'routes that never win: dead code or a gap',
    ).toEqual([]);
  });

  it('are all listed: a route that runs is a route of some plan', () => {
    const known = new Set(declared());
    const unknown = answered.flatMap(({ seen }) => seen).filter((route) => !known.has(route));
    expect([...new Set(unknown)]).toEqual([]);
  });
});
