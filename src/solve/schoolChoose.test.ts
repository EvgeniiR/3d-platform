/**
 * The chooser of the school method: how a plan runs its routes, which refusal it reports, and what the trace
 * says about each route. The proof is only the carrier of the price of a candidate (`printedShape`).
 */
import { describe, expect, it } from 'vitest';
import { computeFigure, toSolvePoints } from '../model/figure';
import { assembleSolveInput } from '../tasks/taskSolveInput';
import { resolveScene } from '../model/resolveScene';
import { sceneFromTemplate } from '../model/sceneTemplate';
import { type Argument, Candidates, type Ctx, type Plan, type RouteEvent, type RouteSpec, runPlan, tryOnFork } from './schoolChoose';
import { SchoolProof } from './schoolProof';
import { SchoolProofError } from './schoolProofError';
import { displayName } from '../math/format';
import { v3int } from '../math/vec3';
import { solveSchoolTraced } from './school';
import type { SolutionStep } from './types';

const built = sceneFromTemplate('cube', { a: '4' });
if (!built.ok) throw new Error(built.error);
const figure = computeFigure(built.scene, resolveScene(built.scene));
const points = toSolvePoints(figure);
const proof = () => new SchoolProof(built.scene, points);

let serial = 0;
/** A step that no pass drops: its own title and line. */
const step = (): SolutionStep =>
  ({
    id: `t${(serial += 1)}`,
    title: `Step ${serial}`,
    lines: [`x_{${serial}}=${serial}`],
    cues: [{ kind: 'point', at: [0, 0, 0] as never, color: 'aux' }],
  }) as unknown as SolutionStep;
const argument = (steps: number): Argument => ({ steps: Array.from({ length: steps }, step), answer: `${steps}`, cues: [] });
const route = (id: string, make: () => Argument | null, extra: Partial<RouteSpec<void>> = {}): RouteSpec<void> => ({
  id,
  build: make,
  ...extra,
});
function run(plan: Plan<void>, ctx: Partial<Ctx> = {}): { result?: Argument; error?: unknown; events: RouteEvent[] } {
  const events: RouteEvent[] = [];
  try {
    return {
      result: runPlan(plan, undefined, proof(), { method: 'synthetic', trace: { record: (event) => events.push(event) }, ...ctx }),
      events,
    };
  } catch (error) {
    return { error, events };
  }
}

describe('a plan of the cheapest routes', () => {
  it('builds every route, prints the shortest and says what each did', () => {
    const long = argument(4),
      short = argument(2);
    const { result, events } = run({
      cheapest: [
        route('a.long', () => long),
        route('a.none', () => null),
        route('a.short', () => short),
        route('a.skipped', () => long, { applies: () => false }),
      ],
    });
    expect(result).toBe(short);
    expect(events).toEqual([
      { route: 'a.none', outcome: 'null' },
      { route: 'a.skipped', outcome: 'skipped' },
      { route: 'a.long', outcome: 'built', printed: 4, constructed: 0 },
      { route: 'a.short', outcome: 'won', printed: 2, constructed: 0 },
    ]);
  });
  it('lets a tie go to the route listed first', () => {
    const first = argument(3),
      second = argument(3);
    expect(run({ cheapest: [route('t.first', () => first), route('t.second', () => second)] }).result).toBe(first);
    expect(run({ cheapest: [route('t.second', () => second), route('t.first', () => first)] }).result).toBe(second);
  });
  it('survives a refusal while another route builds, and reports the first refusal when none does', () => {
    const refusing = (message: string) =>
      route('r.' + message, () => {
        throw new SchoolProofError(message);
      });
    const ok = argument(1);
    const survived = run({ cheapest: [refusing('one'), route('r.ok', () => ok)] });
    expect(survived.result).toBe(ok);
    expect(survived.events).toEqual([
      { route: 'r.one', outcome: 'refused' },
      { route: 'r.ok', outcome: 'won', printed: 1, constructed: 0 },
    ]);
    const failed = run({ cheapest: [refusing('one'), refusing('two'), route('r.null', () => null)] });
    expect((failed.error as Error).message).toBe('one');
  });
  it('rethrows what is not a refusal', () => {
    expect(
      (
        run({
          cheapest: [
            route('x', () => {
              throw new RangeError('bug');
            }),
          ],
        }).error as Error
      ).name,
    ).toBe('RangeError');
  });
  it('skips a route of another method', () => {
    const plan: Plan<void> = {
      cheapest: [route('m.volume', () => argument(1), { methods: ['volume'] }), route('m.any', () => argument(5))],
    };
    expect(run(plan, { method: 'synthetic' }).events.map((event) => `${event.route}:${event.outcome}`)).toEqual([
      'm.volume:skipped',
      'm.any:won',
    ]);
    expect(run(plan, { method: 'volume' }).events.map((event) => `${event.route}:${event.outcome}`)).toEqual([
      'm.volume:won',
      'm.any:built',
    ]);
  });
  it('competes a nested plan as one route', () => {
    const inner = argument(2);
    const { result } = run({
      cheapest: [route('n.long', () => argument(6)), { first: [route('n.null', () => null), route('n.inner', () => inner)] }],
    });
    expect(result).toBe(inner);
  });
});

describe('a plan of the first routes', () => {
  it('prints the first that builds without trying the rest', () => {
    const second = argument(2);
    const { result, events } = run({
      first: [
        route('f.null', () => null),
        route('f.second', () => second),
        route('f.never', () => {
          throw new Error('tried');
        }),
      ],
    });
    expect(result).toBe(second);
    expect(events.map((event) => `${event.route}:${event.outcome}`)).toEqual(['f.null:null', 'f.second:won']);
  });
  it('stops at a refusal and does not try what stands after it', () => {
    const { error, events } = run({
      first: [
        route('f.refuses', () => {
          throw new SchoolProofError('no');
        }),
        route('f.after', () => argument(1)),
      ],
    });
    expect((error as Error).message).toBe('no');
    expect(events).toEqual([{ route: 'f.refuses', outcome: 'refused' }]);
  });
});

describe('attempts on forks', () => {
  /** A route that builds a point on the proof it is given and prints `steps` steps. */
  const drawing = (id: string, steps: number): RouteSpec<void> => ({
    id,
    build: (_, given) => ({
      ...argument(steps),
      cues: [{ kind: 'point', at: given.addPoint(v3int(1, 2, 3)).position, label: 'x', color: 'aux' }],
    }),
  });
  const letters = (given: SchoolProof): string[] => given.points.filter((p) => given.isAuxiliary(p)).map((p) => displayName(p.name));

  it('keeps what the printed route wrote and nothing a rival wrote', () => {
    const given = proof();
    runPlan({ cheapest: [drawing('a.long', 5), drawing('a.short', 2), drawing('a.other', 4)] }, undefined, given, { method: 'synthetic' });
    expect(letters(given)).toEqual(['H']);
  });
  it('names the letters of the winner as it would alone, wherever it stands in the list', () => {
    for (const order of [
      [5, 2, 4],
      [2, 4, 5],
      [4, 5, 2],
    ]) {
      const given = proof();
      runPlan({ cheapest: order.map((steps) => drawing(`s.${steps}`, steps)) }, undefined, given, { method: 'synthetic' });
      expect(letters(given), order.join()).toEqual(['H']);
    }
  });
  it('leaves nothing of a route that builds nothing or refuses, and keeps the first that builds', () => {
    const given = proof();
    const writes: RouteSpec<void> = {
      id: 'f.writes',
      build: (_, p) => {
        p.addPoint(v3int(4, 5, 6));
        return null;
      },
    };
    const refuses: RouteSpec<void> = {
      id: 'f.refuses',
      build: (_, p) => {
        p.addPoint(v3int(7, 8, 9));
        throw new SchoolProofError('no');
      },
    };
    runPlan({ first: [writes, drawing('f.wins', 1)] }, undefined, given, { method: 'synthetic' });
    expect(letters(given)).toEqual(['H']);
    expect(() => runPlan({ first: [refuses] }, undefined, given, { method: 'synthetic' })).toThrow('no');
    expect(letters(given)).toEqual(['H']);
  });
  it('adopts the fork of the best candidate of a loop inside a route', () => {
    const given = proof();
    const candidates = new Candidates<Argument>(given);
    for (const steps of [3, 1, 2])
      candidates.attempt((fork) => {
        fork.addPoint(v3int(steps, 0, 0));
        return argument(steps);
      });
    candidates.attempt(() => {
      throw new SchoolProofError('skipped');
    });
    candidates.attempt(() => null);
    expect(candidates.values.map((value) => value.steps.length)).toEqual([3, 1, 2]);
    expect(letters(given)).toEqual([]);
    expect(candidates.best()?.steps.length).toBe(1);
    expect(given.points.filter((p) => given.isAuxiliary(p)).map((p) => p.position)).toEqual([v3int(1, 0, 0)]);
    expect(new Candidates<Argument>(given).best()).toBeNull();
  });
  it('keeps a fork only when the attempt builds something', () => {
    const given = proof();
    expect(
      tryOnFork(given, (fork) => {
        fork.addPoint(v3int(1, 1, 1));
        return null;
      }),
    ).toBeNull();
    expect(letters(given)).toEqual([]);
    expect(
      tryOnFork(given, (fork) => {
        fork.addPoint(v3int(1, 1, 1));
        return 1;
      }),
    ).toBe(1);
    expect(letters(given)).toEqual(['H']);
  });
});

describe('the trace of a whole solve', () => {
  it('records the routes of the plan that answered the task', () => {
    const data = assembleSolveInput({ scene: built.scene, slots: { l1: ['A', 'C1'], l2: ['B', 'D'] } });
    const { outcome, events } = solveSchoolTraced('angle-lines', data, 'synthetic');
    expect(outcome.ok).toBe(true);
    expect(events.filter((event) => event.outcome === 'won').map((event) => event.route)).toEqual(['angle-lines.general']);
    expect(events.map((event) => event.route)).toContain('angle-lines.diagonals');
  });
});
