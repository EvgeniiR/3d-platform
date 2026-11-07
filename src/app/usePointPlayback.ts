import { tr } from '../i18n/messages';
/**
 * The workspace's playback of a point along its line.
 *
 * The session lives in this component's state, not in the store: it has no place in the document, the
 * history or the autosave. What the drawings read is the scene with the point moved (`scene`); the
 * scene the document holds (`documentScene`) is what the solver and every edit read. A session ends the
 * moment the document's scene is no longer the one it was opened over, and when a construction starts
 * or a solution comes up; a drawing that leaves the screen pauses it (`pause`).
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ratEq } from '../math/rational';
import { playedScene } from '../model/pointPlayback';
import type { Scene } from '../model/types';
import {
  openPlayback,
  PLAYBACK_INTERVALS_MS,
  playbackTick,
  shareText,
  stepPlayback,
  toggleTrace,
  togglePlaying,
  traceCues,
  type PlaybackSession,
  type PlaybackSpeed,
  type StepOutcome,
} from './pointPlayback';
import type { Action } from './store';
import type { Cue } from '../solve/types';

export interface PointPlayback {
  /** The session over the document's present scene; `null` when no point is being played. */
  session: PlaybackSession | null;
  /** The scene the drawings read: the document's, with the played point moved. The document's own when none is played. */
  scene: Scene;
  /** The traces, as marks of the 3D scene. */
  cues: readonly Cue[];
  start: (pointId: string) => void;
  close: () => void;
  /** Stop the clock and keep the point where it stands: the drawing left the screen. */
  pause: () => void;
  togglePlay: () => void;
  step: (direction: 1 | -1) => void;
  setSpeed: (speed: PlaybackSpeed) => void;
  toggleLoop: () => void;
  toggleTraceOf: (pointId: string) => void;
}

const NO_CUES: readonly Cue[] = [];

export function usePointPlayback(input: {
  /** The scene the document holds. */
  documentScene: Scene;
  /** Why a point cannot be played now (a solution is on the screen); `null` when it can. */
  refusal: string | null;
  /** A construction is under way: a tool that places things, an action collecting objects. */
  constructing: boolean;
  /**
   * Let go of the construction under way (the tool, an armed action) as the walk opens: a point is walked by
   * a press of its own, and a tool left on would end the walk at once, with nothing said.
   */
  release: () => void;
  dispatch: (action: Action) => void;
}): PointPlayback {
  const { documentScene, refusal, constructing, release, dispatch } = input;
  const [held, setHeld] = useState<PlaybackSession | null>(null);
  // A session over another scene is a stale one: it is not read, and the effect below lets go of it.
  const session = held && held.scene === documentScene ? held : null;
  const current = useRef(session);
  current.current = session;
  const say = useCallback((message: string) => dispatch({ type: 'set-message', message }), [dispatch]);

  const commit = useCallback(
    (outcome: StepOutcome) => {
      current.current = outcome.session;
      setHeld(outcome.session);
      if (outcome.skipped) {
        const { shares, reason } = outcome.skipped;
        say(tr('Положения {{0}} пропущены: {{1}}', [shares.map(shareText).join(', '), reason]));
      }
    },
    [say],
  );

  useEffect(() => {
    if (held && !session) setHeld(null);
  }, [held, session]);
  useEffect(() => {
    if (session && (constructing || refusal !== null)) setHeld(null);
  }, [session, constructing, refusal]);
  const sceneRef = useRef(documentScene);
  sceneRef.current = documentScene;
  const start = useCallback(
    (pointId: string) => {
      if (refusal !== null) return say(refusal);
      if (current.current?.plan.pointId === pointId) return;
      const opened = openPlayback(sceneRef.current, pointId);
      if ('reason' in opened) return say(opened.reason);
      release();
      current.current = opened;
      setHeld(opened);
    },
    [refusal, say, release],
  );

  // The clock: one animation frame at a time, so a stop is shown for as long as the speed says and a hidden
  // page, which is not given frames, does not run ahead of what anyone has seen.
  const playing = session?.playing === true;
  const speed = session?.speed ?? 1;
  useEffect(() => {
    if (!playing) return undefined;
    let handle = 0;
    let last = performance.now();
    let elapsed = 0;
    const frame = (now: number): void => {
      handle = requestAnimationFrame(frame);
      elapsed += now - last;
      last = now;
      if (elapsed < PLAYBACK_INTERVALS_MS[speed]) return;
      elapsed = 0;
      const live = current.current;
      if (live?.playing) commit(playbackTick(live));
    };
    handle = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(handle);
  }, [playing, speed, commit]);

  const change = useCallback((next: (live: PlaybackSession) => PlaybackSession) => {
    const live = current.current;
    if (!live) return;
    const changed = next(live);
    current.current = changed;
    setHeld(changed);
  }, []);

  const scene = useMemo(
    () => (session ? playedScene(documentScene, session.plan.pointId, session.share) : documentScene),
    // The share is replaced only by a step that moved, so its identity is what the drawings are keyed on.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [documentScene, session?.plan.pointId, session?.share],
  );
  const cues = useMemo(() => (session && session.traced.length > 0 ? traceCues(session) : NO_CUES), [session?.traced, session?.visited]);

  return {
    session,
    scene,
    cues,
    start,
    close: useCallback(() => setHeld(null), []),
    pause: useCallback(() => change((live) => (live.playing ? { ...live, playing: false } : live)), [change]),
    togglePlay: useCallback(() => change(togglePlaying), [change]),
    step: useCallback(
      (direction) => {
        const live = current.current;
        if (!live) return;
        const outcome = stepPlayback({ ...live, playing: false }, direction);
        if (!ratEq(outcome.session.share, live.share) || outcome.skipped) commit(outcome);
        else change((now) => ({ ...now, playing: false }));
      },
      [change, commit],
    ),
    setSpeed: useCallback((value) => change((live) => ({ ...live, speed: value })), [change]),
    toggleLoop: useCallback(() => change((live) => ({ ...live, loop: !live.loop })), [change]),
    toggleTraceOf: useCallback((pointId) => change((live) => toggleTrace(live, pointId)), [change]),
  };
}
