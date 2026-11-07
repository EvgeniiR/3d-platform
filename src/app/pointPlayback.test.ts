import { describe, expect, it } from 'vitest';
import { rat, ratEq } from '../math/rational';
import { radFromRat } from '../math/rad';
import { vAdd, vEq, vScale, vSub } from '../math/vec3';
import { playedScene, playbackPlan, PLAYBACK_STEPS, probeStop, sceneFailures } from '../model/pointPlayback';
import { resolveScene } from '../model/resolveScene';
import { createInitialState, type AppState } from './store';
import {
  openPlayback,
  playbackRefusal,
  playbackTick,
  stepPlayback,
  togglePlaying,
  toggleTrace,
  traceCues,
  type PlaybackSession,
} from './pointPlayback';
import { objectActions } from './objectActions';
import { facesOf } from '../test/scenes';
import { run } from '../test/storeHarness';

const idOf = (state: AppState, name: string): string => {
  const point = state.scene.points.find((candidate) => candidate.name === name);
  if (!point) throw new Error(`No point named ${name}`);
  return point.id;
};

/** The cube with a point P on the diagonal AC at t = 1/4, a point M = the midpoint of PB hanging on it, and the plane BDP. */
function lesson(): { state: AppState; p: string; m: string; section: string } {
  const cube = createInitialState();
  const [a, b, c, d] = ['A', 'B', 'C', 'D'].map((name) => idOf(cube, name));
  const withP = run(cube, { type: 'add-derived-point', def: { kind: 'on-line', a, b: c, t: '1/4' } });
  const p = withP.scene.points.at(-1)!.id;
  const withM = run(withP, { type: 'add-derived-point', def: { kind: 'midpoint', a: p, b } });
  const m = withM.scene.points.at(-1)!.id;
  const state = run(withM, { type: 'add-section', plane: { refs: [b, d, p] } });
  return { state, p, m, section: state.scene.sections[0].id };
}

const opened = (state: AppState, id: string): PlaybackSession => {
  const session = openPlayback(state.scene, id);
  if ('reason' in session) throw new Error(session.reason);
  return session;
};

describe('the stops of a played point', () => {
  it('are the multiples of 1/48 of the segment, the point standing between two of them', () => {
    const { state, p } = lesson();
    const plan = playbackPlan(state.scene, p);
    if ('reason' in plan) throw new Error(plan.reason);
    expect(plan.stops).toHaveLength(PLAYBACK_STEPS + 1);
    expect(ratEq(plan.stops[0], rat(0n))).toBe(true);
    expect(ratEq(plan.stops[48], rat(1n))).toBe(true);
    expect(ratEq(plan.stops[12], rat(1, 4))).toBe(true);
    expect(ratEq(plan.share, rat(1, 4))).toBe(true);
  });

  it('widen to hold a point past an end, and span both sides of the origin on a coordinate axis', () => {
    const { state, p } = lesson();
    const past = {
      ...state.scene,
      points: state.scene.points.map((point) =>
        point.id === p && point.def.kind === 'on-line' ? { ...point, def: { ...point.def, t: '3/2' } } : point,
      ),
    };
    const plan = playbackPlan(past, p);
    if ('reason' in plan) throw new Error(plan.reason);
    expect(ratEq(plan.stops[0], rat(0n))).toBe(true);
    expect(ratEq(plan.stops[48], rat(3, 2))).toBe(true);
    const axis = run(createInitialState(), { type: 'add-derived-point', def: { kind: 'on-line', axis: 'x', t: '2' } });
    const onAxis = playbackPlan(axis.scene, axis.scene.points.at(-1)!.id);
    if ('reason' in onAxis) throw new Error(onAxis.reason);
    expect([onAxis.stops[0], onAxis.stops[48]].map((stop) => stop.n / stop.d)).toEqual([-2n, 2n]);
  });

  it('refuse a point that is not on a line, and a position that is not a rational share', () => {
    const { state, m } = lesson();
    expect(playbackPlan(state.scene, m)).toHaveProperty('reason');
    const radical = run(createInitialState(), { type: 'add-derived-point', def: { kind: 'on-line', axis: 'x', t: '√2' } });
    expect(playbackPlan(radical.scene, radical.scene.points.at(-1)!.id)).toHaveProperty('reason');
  });
});

describe('a played scene', () => {
  it('moves the point and what hangs on it by their definitions, and leaves the scene it was given alone', () => {
    const { state, p, m } = lesson();
    const before = JSON.stringify(state.scene);
    const moved = playedScene(state.scene, p, rat(3, 4));
    const at = resolveScene(moved);
    const a = resolveScene(state.scene).byId.get(idOf(state, 'A'))!.position!;
    const c = resolveScene(state.scene).byId.get(idOf(state, 'C'))!.position!;
    expect(at.byId.get(p)!.position).toBeTruthy();
    expect(at.byId.get(m)!.position).not.toEqual(resolveScene(state.scene).byId.get(m)!.position);
    expect(vEq(at.byId.get(p)!.position!, { x: a.x, y: a.y, z: a.z })).toBe(false);
    expect(c).toBeTruthy();
    expect(JSON.stringify(state.scene)).toBe(before);
  });

  it('is exact at every stop: the point stands at A + t(C − A) for the share, to the last digit', () => {
    const { state, p } = lesson();
    const plan = playbackPlan(state.scene, p);
    if ('reason' in plan) throw new Error(plan.reason);
    const baseline = sceneFailures(state.scene);
    const known = resolveScene(state.scene).byId;
    const a = known.get(idOf(state, 'A'))!.position!;
    const c = known.get(idOf(state, 'C'))!.position!;
    for (const stop of plan.stops) {
      const probe = probeStop(state.scene, p, stop, baseline);
      expect(vEq(probe.positions.get(p)!, vAdd(a, vScale(vSub(c, a), radFromRat(stop))))).toBe(true);
    }
  });
});

describe('a point dividing an edge in a ratio', () => {
  /** The cube with Q on the edge AB at 1 : 2 from A, and a section through Q hanging on it. */
  function onEdge(m = '1', n = '2'): { state: AppState; q: string } {
    const cube = createInitialState();
    const [a, b, c1] = ['A', 'B', 'C1'].map((name) => idOf(cube, name));
    // Added at 1 : 2 and rewritten, so that the ends 0 : 1 and 1 : 0 and a term that is not a share can be tried too.
    const withQ = run(cube, { type: 'add-derived-point', def: { kind: 'ratio', a, b, m: '1', n: '2' } });
    const q = withQ.scene.points.at(-1)!.id;
    const rewritten = {
      ...withQ,
      scene: {
        ...withQ.scene,
        points: withQ.scene.points.map((point) => (point.id === q ? { ...point, def: { kind: 'ratio' as const, a, b, m, n } } : point)),
      },
    };
    return { state: run(rewritten, { type: 'add-section', plane: { refs: [q, c1, idOf(cube, 'D')] } }), q };
  }

  it('is played over the whole segment, from A to B, starting at its share m / (m + n)', () => {
    const { state, q } = onEdge();
    const plan = playbackPlan(state.scene, q);
    if ('reason' in plan) throw new Error(plan.reason);
    expect(ratEq(plan.share, rat(1, 3))).toBe(true);
    expect(ratEq(plan.stops[0], rat(0n))).toBe(true);
    expect(ratEq(plan.stops[48], rat(1n))).toBe(true);
  });

  it('stands exactly at A + t(B − A) at every stop, whatever the ratio it started from', () => {
    for (const [m, n] of [
      ['1', '2'],
      ['3', '1'],
      ['0', '1'],
      ['1', '0'],
      ['2', '5'],
      ['1/2', '3/2'],
    ]) {
      const { state, q } = onEdge(m, n);
      const plan = playbackPlan(state.scene, q);
      if ('reason' in plan) throw new Error(plan.reason);
      const baseline = sceneFailures(state.scene);
      const known = resolveScene(state.scene).byId;
      const a = known.get(idOf(state, 'A'))!.position!;
      const b = known.get(idOf(state, 'B'))!.position!;
      for (const stop of plan.stops) {
        const probe = probeStop(state.scene, q, stop, baseline);
        expect(probe.problem, `${m}:${n} at ${stop.n}/${stop.d}`).toBeNull();
        expect(vEq(probe.positions.get(q)!, vAdd(a, vScale(vSub(b, a), radFromRat(stop)))), `${m}:${n} at ${stop.n}/${stop.d}`).toBe(true);
      }
    }
  });

  it('leaves the document alone and opens a session whose scene the point has left at its share', () => {
    const { state, q } = onEdge();
    const session = opened(state, q);
    expect(session.scene).toBe(state.scene);
    expect(session.movers[0].id).toBe(q);
  });

  it('refuses a ratio that is not a rational share, and a midpoint with the way to a movable point', () => {
    const { state, q } = onEdge('√2', '1');
    expect(playbackPlan(state.scene, q)).toHaveProperty('reason');
    const { state: mid, m } = (() => {
      const lessonState = lesson();
      return { state: lessonState.state, m: lessonState.m };
    })();
    const refusal = playbackPlan(mid.scene, m);
    expect('reason' in refusal && refusal.reason).toMatch(/Середина отрезка/);
  });
});

describe('stepping', () => {
  it('goes to the next stop past the point, then on; a manual step never wraps', () => {
    const { state, p } = lesson();
    let session = opened(state, p);
    session = stepPlayback(session, 1).session;
    expect(ratEq(session.share, rat(13, 48))).toBe(true);
    session = stepPlayback(session, -1).session;
    expect(ratEq(session.share, rat(12, 48))).toBe(true);
    for (let step = 0; step < 60; step += 1) session = stepPlayback(session, -1).session;
    expect(ratEq(session.share, rat(0n))).toBe(true);
    expect(stepPlayback(session, -1).atEnd).toBe(true);
  });

  it('passes over a stop where a dependant fails to resolve, and says why', () => {
    const { state, p, section } = lesson();
    // The point on the diagonal AC reaches the line BD at the middle of the cube's base: the plane BDP is not a plane there.
    let session = opened(state, p);
    for (let step = 0; step < 11; step += 1) session = stepPlayback(session, 1).session;
    expect(ratEq(session.share, rat(23, 48))).toBe(true);
    const over = stepPlayback(session, 1);
    expect(ratEq(over.session.share, rat(25, 48))).toBe(true);
    expect(over.skipped?.shares.map((share) => `${share.n}/${share.d}`)).toEqual(['1/2']);
    expect(over.skipped?.reason).toBeTruthy();
    expect(sceneFailures(playedScene(state.scene, p, rat(1, 2))).has(`section:${section}`)).toBe(true);
  });

  it('turns round at an end when it loops and pauses when it does not', () => {
    const { state, p } = lesson();
    const atEnd = (loop: boolean): PlaybackSession => {
      let session: PlaybackSession = { ...opened(state, p), loop, playing: true };
      for (let step = 0; step < 60; step += 1) session = stepPlayback(session, 1).session;
      return { ...session, playing: true };
    };
    const turned = playbackTick(atEnd(true)).session;
    expect(turned.direction).toBe(-1);
    expect(turned.playing).toBe(true);
    expect(ratEq(turned.share, rat(47, 48))).toBe(true);
    expect(playbackTick(atEnd(false)).session.playing).toBe(false);
  });

  it('starts over the other way when played from the end', () => {
    const { state, p } = lesson();
    let session = opened(state, p);
    for (let step = 0; step < 60; step += 1) session = stepPlayback(session, 1).session;
    expect(togglePlaying(session)).toMatchObject({ playing: true, direction: -1 });
    expect(togglePlaying({ ...session, playing: true }).playing).toBe(false);
  });
});

describe('the trace', () => {
  it('joins the visited stops by straight dotted pieces, and draws nothing for a point that has not moved', () => {
    const { state, p, m } = lesson();
    let session = toggleTrace(opened(state, p), m);
    expect(traceCues(session)).toEqual([]);
    for (let step = 0; step < 5; step += 1) session = stepPlayback(session, 1).session;
    const cues = traceCues(session);
    expect(cues).toHaveLength(5);
    expect(cues.every((cue) => cue.kind === 'segment' && cue.dashed === true)).toBe(true);
    expect(cues.filter((cue) => cue.kind === 'segment' && cue.label !== undefined)).toHaveLength(1);
    expect(traceCues(toggleTrace(session, m))).toEqual([]);
  });

  it('breaks at a stop that was passed over instead of crossing it', () => {
    const { state, p } = lesson();
    let session = toggleTrace(opened(state, p), p);
    for (let step = 0; step < 14; step += 1) session = stepPlayback(session, 1).session;
    // Visited: 12/48 … 23/48, the passed-over 24/48, then 25/48 … 27/48: sixteen positions, fifteen joints, two of them at the gap.
    expect(traceCues(session)).toHaveLength(13);
  });

  it('offers the played point and what moves with it, and not the fixed ones', () => {
    const { state, p, m } = lesson();
    expect(opened(state, p).movers.map((mover) => mover.id)).toEqual([p, m]);
  });
});

describe('when playback is refused', () => {
  const idle = { walkthrough: null, walkthroughSource: 'solver', solved: false, hideAnswer: true } as const;
  it('refuses under a solution walkthrough or a shown answer, and allows a teacher walkthrough and a hidden answer', () => {
    const view = { kind: 'card' } as never;
    expect(playbackRefusal(idle)).toBeNull();
    expect(playbackRefusal({ ...idle, solved: true, hideAnswer: false })).toBeTruthy();
    expect(playbackRefusal({ ...idle, solved: true, hideAnswer: true })).toBeNull();
    expect(playbackRefusal({ ...idle, walkthrough: view })).toBeTruthy();
    expect(playbackRefusal({ ...idle, walkthrough: view, walkthroughSource: 'teacher' })).toBeNull();
    expect(playbackRefusal({ ...idle, walkthrough: view, walkthroughSource: 'teacher', solved: true, hideAnswer: false })).toBeNull();
  });
});

describe('the inspector action', () => {
  const offered = (state: AppState, id: string) =>
    objectActions({ state, faces: facesOf(state.scene) }, { kind: 'point', id }).find((action) => action.id === 'play-point');

  it('is offered on a point on a line or an edge, as a workspace command that carries no document change, and refused with a reason on a midpoint', () => {
    const { state, p, m } = lesson();
    expect(offered(state, p)).toMatchObject({
      label: 'Пройти по прямой',
      effect: { kind: 'command', command: 'play-point' },
      disabled: false,
    });
    const refused = offered(state, m);
    expect(refused?.disabled).toBe(true);
    expect(refused?.hint).toMatch(/Середина отрезка/);
    const [a, b] = ['A', 'B'].map((name) => idOf(state, name));
    const onEdge = run(state, { type: 'add-derived-point', def: { kind: 'ratio', a, b, m: '1', n: '2' } });
    expect(offered(onEdge, onEdge.scene.points.at(-1)!.id)).toMatchObject({ disabled: false });
    expect(offered(state, idOf(state, 'A'))).toBeUndefined();
  });

  it('says why it cannot run while an answer is shown', () => {
    const { state, p } = lesson();
    const shown = offered({ ...state, solved: true, hideAnswer: false }, p);
    expect(shown?.disabled).toBe(true);
    expect(shown?.hint).toBe(playbackRefusal({ ...state, solved: true, hideAnswer: false }));
  });
});
