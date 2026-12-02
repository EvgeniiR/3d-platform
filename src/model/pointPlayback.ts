import { tr } from '../i18n/messages';
/**
 * Playing a point along its line: the exact stops, the scene with the point moved, and what the
 * stops do to everything that hangs on it.
 *
 * A playback is workspace state and never reaches the document: the point's `t` is replaced in a
 * copy of the scene, the copy is resolved, and the drawings read the copy. Every stop is an exact
 * rational share (D-003), so what stands on the screen at a stop is the position the model would
 * hold if the teacher had typed that share; the pieces between two stops are never computed.
 */

import { rat, ratAdd, ratCmp, ratMul, ratSub, type Rat } from '../math/rational';
import { vEq, type V3 } from '../math/vec3';
import { computeFigure } from './figure';
import { resolveCircles } from './circles';
import { parseRatioParts, planeShare } from './definitions';
import { resolvePolyhedra } from './polyhedra';
import { resolveScene } from './resolveScene';
import { resolveSections } from './sections';
import type { ResolvedScene, Scene } from './types';

/**
 * How many equal steps the whole span takes.
 *
 * Forty-eight, as the section slider does (`sectionShift.ts`): the thirds, quarters, sixths and
 * eighths a lesson talks about are stops rather than places between two of them.
 */
export const PLAYBACK_STEPS = 48;

/** What a point can be played along: its stops, and where it stands now. */
export interface PlaybackPlan {
  pointId: string;
  /** The share the document holds now, exactly: the position the playback starts from and returns to. */
  share: Rat;
  /** Increasing; `PLAYBACK_STEPS + 1` of them, the two ends included. */
  stops: Rat[];
}

/**
 * The share of the segment AB a point on the line or dividing the segment stands at: `t` for `A + t·(B − A)`,
 * `m / (m + n)` for the ratio `m : n` counted from A. Or why it is not a rational share.
 */
function definitionShare(point: Scene['points'][number]): Rat | { reason: string } {
  if (point.def.kind === 'on-line') {
    return (
      planeShare(point.def.t) ?? { reason: tr('Положение точки на прямой не выражается рациональной долей — шаги пришлось бы округлять') }
    );
  }
  if (point.def.kind === 'ratio') {
    const { m, n, bothZero } = parseRatioParts(point.def.m, point.def.n);
    if (!m.ok || !n.ok || bothZero) {
      return { reason: tr('Отношение, в котором точка делит отрезок, не выражается рациональной долей — шаги пришлось бы округлять') };
    }
    const total = ratAdd(m.value, n.value);
    return rat(m.value.n * total.d, m.value.d * total.n);
  }
  if (point.def.kind === 'midpoint') {
    return {
      reason: tr(
        'Середина отрезка стоит в одном месте. Чтобы двигать точку вдоль отрезка, поставьте на нём точку, делящую его в заданном отношении.',
      ),
    };
  }
  return { reason: tr('Двигать по прямой можно только точку, лежащую на прямой или на отрезке') };
}

/**
 * The stops of a point on a line or on a segment, or why it has none.
 *
 * The span of `A + t·(B − A)` is the segment AB, widened to hold `t` when the point stands past
 * an end; a point on a coordinate axis is played over the same distance on both sides of the
 * origin (at least one unit), so the span does not depend on where the point happens to stand.
 * A point that divides a segment in a ratio is played over the segment itself, from A to B. A coordinate
 * that is not a rational share (a radical) is refused rather than rounded to one.
 */
export function playbackPlan(scene: Scene, pointId: string): PlaybackPlan | { reason: string } {
  const point = scene.points.find((candidate) => candidate.id === pointId);
  if (!point) return { reason: tr('Точка не найдена') };
  const share = definitionShare(point);
  if ('reason' in share) return share;
  if (resolveScene(scene).byId.get(pointId)?.position == null) return { reason: tr('Точка не построена — её нечем двигать') };

  const zero = rat(0n);
  const one = rat(1n);
  const [low, high] =
    point.def.kind === 'on-line' && point.def.axis !== undefined
      ? axisSpan(share)
      : point.def.kind === 'ratio'
        ? [zero, one]
        : [ratCmp(share, zero) < 0 ? share : zero, ratCmp(share, one) > 0 ? share : one];
  const size = ratSub(high, low);
  const stops: Rat[] = [];
  for (let k = 0; k <= PLAYBACK_STEPS; k += 1) stops.push(ratAdd(low, ratMul(size, rat(BigInt(k), BigInt(PLAYBACK_STEPS)))));
  return { pointId, share, stops };
}

function axisSpan(share: Rat): [Rat, Rat] {
  const reach = share.n < 0n ? { n: -share.n, d: share.d } : share;
  const half = ratCmp(reach, rat(1n)) < 0 ? rat(1n) : reach;
  return [{ n: -half.n, d: half.d }, half];
}

/** The spelling a share is written in a definition: `5/24`, `-1/8`, `0`. */
function shareWriting(share: Rat): string {
  return share.d === 1n ? String(share.n) : `${share.n}/${share.d}`;
}

/**
 * A copy of the scene with the point standing at this share. The scene it is given is not touched,
 * and nothing in the copy says that it is a copy: every reader resolves it by the definitions.
 */
export function playedScene(scene: Scene, pointId: string, share: Rat): Scene {
  return {
    ...scene,
    points: scene.points.map((point) => {
      if (point.id !== pointId) return point;
      if (point.def.kind === 'on-line') return { ...point, def: { ...point.def, t: shareWriting(share) } };
      // The share p/q of a segment is the ratio p : (q − p), written exactly.
      if (point.def.kind === 'ratio') return { ...point, def: { ...point.def, m: String(share.n), n: String(share.d - share.n) } };
      return point;
    }),
  };
}

/** What is wrong in a scene, by object: the key says which object, the value says why. */
export type SceneFailures = ReadonlyMap<string, string>;

/**
 * Every object of the scene that does not resolve, keyed by kind and identity.
 *
 * Points, circles on faces, polyhedra on points, sections and the figure itself are asked; they
 * are the objects whose definitions read a point and have an error of their own to report.
 */
export function sceneFailures(scene: Scene, resolved: ResolvedScene = resolveScene(scene)): SceneFailures {
  const failures = new Map<string, string>();
  for (const error of resolved.errors) failures.set(`point:${error.pointId}`, error.message);
  const figure = computeFigure(scene, resolved);
  if (figure.analysis.status === 'invalid') {
    const issue = figure.analysis.issues.find((item) => item.severity === 'error') ?? figure.analysis.issues[0];
    failures.set('figure', issue?.message ?? tr('Фигура не строится'));
  }
  for (const circle of resolveCircles(scene, resolved)) if (circle.error) failures.set(`circle:${circle.id}`, circle.error);
  for (const body of resolvePolyhedra(scene, resolved)) if (body.error) failures.set(`polyhedron:${body.id}`, body.error);
  for (const section of resolveSections(scene, resolved, figure.faces))
    if (section.error) failures.set(`section:${section.id}`, section.error);
  return failures;
}

/** What one stop looks like: where every point stands, and the first thing that broke that stood before. */
export interface StopProbe {
  /** Every point that resolves at the stop. */
  positions: ReadonlyMap<string, V3>;
  /** The reason of the first object that resolved at the start and does not here; null when none broke. */
  problem: string | null;
}

/**
 * Resolve the scene with the point at this share. `baseline` is `sceneFailures` of the scene as the
 * document holds it: an object that was already broken there is not the playback's doing and does not
 * stop it.
 */
export function probeStop(scene: Scene, pointId: string, share: Rat, baseline: SceneFailures): StopProbe {
  const played = playedScene(scene, pointId, share);
  const resolved = resolveScene(played);
  const positions = new Map<string, V3>();
  for (const point of resolved.valid) positions.set(point.id, point.position);
  for (const [key, message] of sceneFailures(played, resolved)) {
    if (!baseline.has(key)) return { positions, problem: message };
  }
  return { positions, problem: null };
}

/**
 * The points that stand elsewhere at some stop than they do now, the played one first.
 *
 * Asked of the model rather than read off the definitions: a point leans on the played one through a
 * circle, a body, a plane or another point, and the resolver is the one place that knows every such way.
 * Five stops are enough to see a dependant move; a point that stands still at all of them is not one.
 */
export function movingPoints(scene: Scene, pointId: string, stops: readonly Rat[]): string[] {
  const here = new Map(resolveScene(scene).valid.map((point) => [point.id, point.position]));
  const moving = new Set<string>([pointId]);
  const probes = [0, 1, 2, 3, 4].map((k) => stops[Math.round((k * (stops.length - 1)) / 4)]);
  for (const share of probes) {
    for (const point of resolveScene(playedScene(scene, pointId, share)).valid) {
      const was = here.get(point.id);
      if (was && !vEq(was, point.position)) moving.add(point.id);
    }
  }
  return [pointId, ...scene.points.map((point) => point.id).filter((id) => id !== pointId && moving.has(id))];
}
