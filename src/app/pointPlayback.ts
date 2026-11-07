import { tr } from '../i18n/messages';
/**
 * The session of a point played along its line: where it stands, which way it goes, what it has
 * left behind, and the rules of a step.
 *
 * It is workspace state. Nothing here reaches the document, the history or the autosave: the session
 * holds the scene it was opened over, and `playedScene` (`model/pointPlayback.ts`) is the copy of that
 * scene the drawings read. The panel draws the controls and the clock presses a step, and both ask
 * this module, so a pressed step and a timed one cannot disagree (D-072).
 */

import { displayName } from '../math/format';
import { ratCmp, type Rat } from '../math/rational';
import type { V3 } from '../math/vec3';
import { movingPoints, playbackPlan, probeStop, sceneFailures, type PlaybackPlan, type SceneFailures } from '../model/pointPlayback';
import type { Scene } from '../model/types';
import type { Cue } from '../solve/types';
import { stepShift } from './sectionShift';
import type { AppState } from './store';

/** The three speeds, as the time one stop stays on the screen. */
export const PLAYBACK_INTERVALS_MS = [480, 240, 120] as const;
export type PlaybackSpeed = 0 | 1 | 2;

/** The most points offered for a trace: a buttons row, not a list. */
export const TRACE_CHOICES = 8;

interface Visit {
  share: Rat;
  /** Where every point stood; `null` for a stop that was skipped, which breaks a trace there. */
  positions: ReadonlyMap<string, V3> | null;
}

export interface PlaybackSession {
  /** The scene as the document holds it: the session ends when this is no longer the document's scene. */
  scene: Scene;
  plan: PlaybackPlan;
  baseline: SceneFailures;
  /** Where the point stands now, exactly; the document's own share until the first step. */
  share: Rat;
  playing: boolean;
  /** The way a timed step goes. */
  direction: 1 | -1;
  speed: PlaybackSpeed;
  /** At an end, turn round and go on, instead of stopping. */
  loop: boolean;
  /** The points that move while the played one does, the played one first, with their names: the choices of a trace. */
  movers: readonly { id: string; name: string }[];
  /** The points that leave a trace. */
  traced: readonly string[];
  /** Every position visited, by share: what a trace is drawn from. */
  visited: ReadonlyMap<string, Visit>;
}

/** Why the playback is not offered while a solution is on the screen; `null` when it is. */
export function playbackRefusal(
  state: Pick<AppState, 'walkthrough' | 'walkthroughSource' | 'solved' | 'hideAnswer'>,
): string | null {
  // A teacher's own walkthrough depends on no question: the point may move under it.
  if (state.walkthrough !== null && state.walkthroughSource === 'teacher') return null;
  if (state.walkthrough !== null || (state.solved && !state.hideAnswer)) {
    return tr('Пока на экране разбор или ответ задачи, точку по прямой не провести: решение относится к положению точки в условии. Скройте ответ и закройте разбор.');
  }
  return null;
}

const shareKey = (share: Rat): string => `${share.n}/${share.d}`;

function record(visited: ReadonlyMap<string, Visit>, share: Rat, positions: ReadonlyMap<string, V3> | null): ReadonlyMap<string, Visit> {
  const next = new Map(visited);
  next.set(shareKey(share), { share, positions });
  return next;
}

/** A session on the point, standing where the document has it; or the reason it cannot be played. */
export function openPlayback(scene: Scene, pointId: string): PlaybackSession | { reason: string } {
  const plan = playbackPlan(scene, pointId);
  if ('reason' in plan) return plan;
  const baseline = sceneFailures(scene);
  const start = probeStop(scene, pointId, plan.share, baseline);
  return {
    scene,
    plan,
    baseline,
    share: plan.share,
    playing: false,
    direction: 1,
    speed: 1,
    loop: true,
    movers: movingPoints(scene, pointId, plan.stops)
      .slice(0, TRACE_CHOICES)
      .map((id) => ({ id, name: displayName(scene.points.find((point) => point.id === id)?.name ?? '?') })),
    traced: [],
    visited: record(new Map(), plan.share, start.positions),
  };
}

/** The share a step in this direction goes to, or `null` at the end of the span. */
export function nextStop(session: PlaybackSession, direction: 1 | -1): Rat | null {
  return stepShift(session.plan.stops, session.share, direction);
}

/** What a step skipped: the shares and the reason of the first of them. */
export interface SkippedStops {
  shares: Rat[];
  reason: string;
}

export interface StepOutcome {
  session: PlaybackSession;
  /** Stops passed over because something that stood before no longer resolves there. */
  skipped: SkippedStops | null;
  /** The span ended before any stop could be shown. */
  atEnd: boolean;
}

/**
 * One stop in a direction. A stop whose dependants fail to resolve is not drawn: it is passed over and
 * the next one is tried, and the outcome says which were passed and why.
 */
export function stepPlayback(session: PlaybackSession, direction: 1 | -1): StepOutcome {
  let visited = session.visited;
  let from = session;
  const passed: Rat[] = [];
  let reason: string | null = null;
  for (;;) {
    const share = nextStop(from, direction);
    if (share === null) return { session: { ...session, visited, playing: false }, skipped: skip(passed, reason), atEnd: true };
    const probe = probeStop(session.scene, session.plan.pointId, share, session.baseline);
    visited = record(visited, share, probe.problem === null ? probe.positions : null);
    if (probe.problem === null) {
      return { session: { ...session, share, visited }, skipped: skip(passed, reason), atEnd: false };
    }
    passed.push(share);
    reason ??= probe.problem;
    from = { ...from, share };
  }
}

function skip(shares: Rat[], reason: string | null): SkippedStops | null {
  return reason === null ? null : { shares, reason };
}

/**
 * The step the clock takes: on in the session's direction; at an end, turn round when looping and
 * pause when not. A turned-round session that cannot move either (a span of one stop) pauses.
 */
export function playbackTick(session: PlaybackSession): StepOutcome {
  const forward = stepPlayback(session, session.direction);
  if (!forward.atEnd) return forward;
  if (!session.loop) return { ...forward, session: { ...forward.session, playing: false } };
  const direction = session.direction === 1 ? -1 : 1;
  const back = stepPlayback({ ...forward.session, direction, playing: true }, direction);
  return back.atEnd ? { ...back, session: { ...back.session, playing: false } } : back;
}

/**
 * Play, or pause. Playing from the end of a span that does not loop starts it over the other way, so
 * the press never lands on a button that does nothing.
 */
export function togglePlaying(session: PlaybackSession): PlaybackSession {
  if (session.playing) return { ...session, playing: false };
  const direction = nextStop(session, session.direction) === null ? (session.direction === 1 ? -1 : 1) : session.direction;
  return { ...session, playing: true, direction };
}

export function toggleTrace(session: PlaybackSession, pointId: string): PlaybackSession {
  const traced = session.traced.includes(pointId) ? session.traced.filter((id) => id !== pointId) : [...session.traced, pointId];
  return { ...session, traced };
}

/**
 * The traces as marks of the 3D scene: the positions at the visited stops, each joined to the next
 * by a straight dotted piece. What lies between two stops is not computed and not drawn as a curve
 * (D-003); a skipped stop breaks the line.
 */
export function traceCues(session: PlaybackSession): Cue[] {
  const visits = [...session.visited.values()].sort((a, b) => ratCmp(a.share, b.share));
  const cues: Cue[] = [];
  for (const id of session.traced) {
    const name = displayName(session.scene.points.find((point) => point.id === id)?.name ?? '?');
    const pieces: Extract<Cue, { kind: 'segment' }>[] = [];
    for (let index = 1; index < visits.length; index += 1) {
      const from = visits[index - 1].positions?.get(id);
      const to = visits[index].positions?.get(id);
      if (!from || !to) continue;
      pieces.push({ kind: 'segment', from, to, color: 'aux', dashed: true });
    }
    if (pieces.length > 0) {
      const middle = Math.floor(pieces.length / 2);
      pieces[middle] = { ...pieces[middle], label: tr('след точки {{0}}', [name]) };
    }
    cues.push(...pieces);
  }
  return cues;
}

/** A share as it is read on the screen: `5/24`, `-1/8`, `0`. */
export function shareText(share: Rat): string {
  return share.d === 1n ? String(share.n) : `${share.n}/${share.d}`;
}
