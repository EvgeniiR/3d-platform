import { describe, expect, it } from 'vitest';
import { radEq } from '../../math/rad';
import { compete, type CompetitionRequest } from './competition';
import { createCompetitionSearchSession } from './competitionSession';
import { withCompetitionScope } from './competitionScope';
import { fixtureAuthority, fixed, GOAL, graphRule, q, R, source, world, X } from './core.testSupport';
import { factKey, freezeSnapshot } from './identity';
import { PILOT_PROOF_CONTEXT } from './policy';
import type { Claim } from './types';

function fixture() {
  const snapshot = world();
  const rules = [
    source(),
    graphRule({ kind: 'distance.perpendicular', point: 'D', foot: 'A', plane: 'base' }, [R], [GOAL], 3),
    graphRule({ kind: 'metric.pythagoras', at: 'A', a: 'B', b: 'C' }, [R], [X], 1),
    graphRule({ kind: 'distance.zero', point: 'D', plane: 'base' }, [X], [GOAL], 1),
  ];
  const goal = (claim: Claim) => factKey(claim) === factKey(GOAL);
  const request: CompetitionRequest<ReturnType<typeof q>> = {
    identity: 'fixture-distance',
    plans: [{ id: 'open', snapshot, rules, goal, goalPolicy: { id: 'fixture', accept: () => true }, language: 'goal-graph' }],
    context: PILOT_PROOF_CONTEXT,
    authority: fixtureAuthority,
    registry: rules,
    renderPolicy: { id: 'whole', split: (block) => [block.applications.map((app) => app.id)] },
    readValue: (_plan, claim) => (claim.kind === 'distance-sq' ? claim.value : null),
    equalValues: radEq,
  };
  return { request, rules };
}

describe('request-owned ordinary competition sessions', () => {
  it('matches independent complete enumeration and retains discovery/extraction between single dispatches', () => {
    const { request } = fixture();
    const ordinary = compete(request);
    expect(ordinary.status).toBe('proved');
    const session = createCompetitionSearchSession(1);
    let slices = 0;
    let result = ordinary;
    do {
      result = withCompetitionScope({ id: 'session', session }, () => compete(request));
      slices++;
    } while (session.pending && slices < 1000);
    expect(session.pending).toBe(false);
    expect(slices).toBeGreaterThan(3);
    expect(result.status).toBe('proved');
    if (ordinary.status !== 'proved' || result.status !== 'proved') throw Error('No complete proof');
    // The complete finite language has exactly two paths: R→GOAL (3), R→X→GOAL (1+1).
    // This oracle does not use the search's heuristic ordering or accumulated counters.
    expect(result.proof.cost).toBe(Math.min(3, 1 + 1));
    expect(result.proof.cost).toBe(ordinary.proof.cost);
    expect(result.stats).toEqual(ordinary.stats);
    expect(result.attempts[0].found.agenda?.rules).toEqual(ordinary.attempts[0].found.agenda?.rules);
    expect(result.attempts[0].found.agenda?.proposalWork).toEqual(ordinary.attempts[0].found.agenda?.proposalWork);
    expect(result.attempts[0].found.agenda?.combinationWork).toEqual(ordinary.attempts[0].found.agenda?.combinationWork);
    const before = session.dispatches;
    withCompetitionScope({ id: 'session', session }, () => compete(request));
    expect(session.dispatches).toBe(before);
  });

  it('resumes the same pending operation and explicitly refuses residency overflow', () => {
    const session = createCompetitionSearchSession(1, 1);
    let starts = 0,
      completed = 0;
    function* job() {
      starts++;
      yield;
      yield;
      completed++;
      return 7;
    }
    expect(session.advance('a', job)).toBeUndefined();
    expect(session.advance('b', job)).toBeUndefined();
    expect(session.capacityReached).toBe(true);
    expect(starts).toBe(1);
    expect(session.advance('a', job)).toBeUndefined();
    expect(session.advance('a', job)).toBe(7);
    expect(completed).toBe(1);
    expect(session.advance('a', job)).toBe(7);
    expect(session.dispatches).toBe(3);
  });
  it('shares one dispatch allowance fairly among pending plans', () => {
    const session = createCompetitionSearchSession(1);
    const started: string[] = [];
    function* job(id: string) {
      started.push(id);
      yield undefined;
      yield undefined;
      return id;
    }
    for (let slice = 0; slice < 3; slice++) {
      session.beginSlice();
      for (const id of ['a', 'b', 'c']) session.advance(id, () => job(id));
      expect(session.dispatches).toBe(slice + 1);
    }
    expect(started).toEqual(['a', 'b', 'c']);
  });

  it("does not spend a later plan's resident allowance on earlier cumulative work", () => {
    const { request } = fixture();
    const session = createCompetitionSearchSession(1);
    const input = { ...request, limits: { proposals: 16 }, plans: [request.plans[0], { ...request.plans[0], id: 'later' }] };
    let result = compete(input);
    for (let slice = 0; slice < 2000; slice++) {
      session.beginSlice();
      result = withCompetitionScope({ id: 'small-work-wallet', session }, () => compete(input));
      if (!session.pending) break;
    }
    expect(session.pending).toBe(false);
    expect(session.capacityReached).toBe(false);
    expect(result.status).toBe('proved');
    expect(result.attempts.map((attempt) => attempt.id).sort()).toEqual(['later', 'open']);
    expect(result.stats.proposals).toBeGreaterThan(16);
  });

  it('extends a stable competition inventory without restarting an old plan, and binds a changed source separately', () => {
    const { request } = fixture();
    const session = createCompetitionSearchSession(8);
    const run = (input: typeof request) => {
      let result = compete(input);
      for (let slice = 0; slice < 1000; slice++) {
        session.beginSlice();
        result = withCompetitionScope({ id: 'growing', session }, () => compete(input));
        if (!session.pending || session.capacityReached) return result;
      }
      throw Error('Pending competition');
    };
    const first = run(request);
    expect(first.status).toBe('proved');
    expect(session.jobs).toBe(1);
    const extended = run({ ...request, plans: [...request.plans, { ...request.plans[0], id: 'appended' }] });
    expect(session.jobs).toBe(2);
    expect(extended.status).toBe('proved');
    expect(extended.attempts.find((attempt) => attempt.id === 'open')?.found.stats).toEqual(first.attempts[0].found.stats);
    const snapshot = freezeSnapshot({ ...request.plans[0].snapshot, points: { ...request.plans[0].snapshot.points, B: fixed(2, 0, 0) } });
    const changed = run({ ...request, plans: [{ ...request.plans[0], snapshot }] });
    expect(session.jobs).toBe(3);
    expect(changed.status).not.toBe('proved');
  });
  it('keeps an individually memory-paused plan intact while later peers continue', () => {
    const session = createCompetitionSearchSession(1);
    const visited: string[] = [];
    function* blocked() {
      visited.push('blocked');
      session.pauseForCapacity();
      for (;;) yield undefined;
    }
    function* peer() {
      visited.push('peer');
      yield undefined;
      return 7;
    }
    let result: number | undefined;
    for (let slice = 0; slice < 4; slice++) {
      session.beginSlice();
      session.advance('blocked', blocked);
      result = session.advance('peer', peer);
    }
    expect(visited).toEqual(['blocked', 'peer']);
    expect(result).toBe(7);
    expect(session.paused).toBe(true);
    expect(session.runnable).toBe(false);
    expect(session.pending).toBe(true);
    expect(session.capacityReached).toBe(false);
  });
});
