import { tr } from '../i18n/messages';
/**
 * The point where two selected lines meet — planned once, pressed once.
 *
 * Aiming a click at an intersection is a mouse skill, and at an interactive whiteboard it
 * is a finger skill nobody has. A teacher who has already named the two lines has said
 * everything the construction needs, so the pair of selected objects offers to build their
 * intersection outright. When the two meet only beyond what is drawn — the first move of
 * the school trace method — the same press continues the lines and builds the point, in
 * one history step.
 *
 * Nothing here is a second command model (D-072): the continuation is the very rule
 * “Extend the line” writes (`extendedSegment` / `extendedEdgeStyle`), the intersection is
 * the ordinary `cross-lines` definition a click produces, and a place that is already taken
 * is answered in the words `add-derived-point` answers it in (D-039). The panel and the
 * reducer both ask this module, so the availability, the wording and the refusals cannot
 * drift apart.
 */

import { type CrossFailure, crossFailureText, crossLines } from '../geometry/cross';
import { capitalize } from '../math/format';
import { radSign } from '../math/rad';
import { vDot, vEq, vSub, type V3 } from '../math/vec3';
import { findPointAt } from '../model/resolveScene';
import { pointName } from '../model/sceneNames';
import {
  addPoint,
  canonicalEdgeKey,
  extendedEdgeStyle,
  extendedSegment,
  findPointByDefinition,
  suggestAuxName,
} from '../model/sceneObjects';
import type { PointDef, ResolvedScene, Scene } from '../model/types';
import type { LineSelection } from './selection';

export type LineIntersectionPlan =
  | { ok: false; reason: string }
  | {
      ok: true;
      /** What the press leaves behind: the continuations it switches on and the point. */
      scene: Scene;
      /** The point the press ends at — newly built, restored, or already standing there. */
      pointId: string;
      /** The button's own words. They name the continuation whenever there is one. */
      label: string;
      /** The sentence the status line shows once the press is done. */
      message: string;
      /** Nothing is left to do: the point is built and both lines already reach it. */
      done: boolean;
    };

/** What the planner needs to know about one of the two lines. */
interface Line {
  a: string;
  b: string;
  /** A topology edge, whose continuation is stored against the canonical key. */
  edge: boolean;
  key: string;
  extend: boolean;
  from: V3;
  to: V3;
}

function lineFacts(scene: Scene, resolved: ResolvedScene, selection: LineSelection): Line | null {
  const [a, b] = selection.pointIds;
  const from = resolved.byId.get(a)?.position;
  const to = resolved.byId.get(b)?.position;
  if (!from || !to || vEq(from, to)) return null;
  if (selection.kind === 'segment') {
    const segment = scene.segments.find((candidate) => candidate.id === selection.id);
    if (!segment) return null;
    return { a, b, edge: false, key: selection.id, extend: Boolean(segment.extend), from, to };
  }
  const style = scene.edgeStyles.find((candidate) => candidate.key === selection.key);
  return { a, b, edge: true, key: selection.key, extend: Boolean(style?.extend), from, to };
}

/**
 * Does the meeting place lie outside what is drawn?
 *
 * Exactly, and without a division: the share is below zero when the step from the first
 * end towards the point runs against the line, and above one when the step from the second
 * end runs along it.
 */
function beyondEnds(line: Line, at: V3): boolean {
  const leg = vSub(line.to, line.from);
  return radSign(vDot(vSub(at, line.from), leg)) < 0 || radSign(vDot(vSub(at, line.to), leg)) > 0;
}

/** Continue this line past its ends, by the one rule “Extend the line” writes. */
function withLineExtended(scene: Scene, line: Line): Scene {
  if (line.edge) {
    const style = scene.edgeStyles.find((candidate) => candidate.key === line.key) ?? { key: line.key };
    return {
      ...scene,
      edgeStyles: [...scene.edgeStyles.filter((candidate) => candidate.key !== line.key), extendedEdgeStyle(style)],
    };
  }
  return {
    ...scene,
    segments: scene.segments.map((segment) => (segment.id === line.key ? extendedSegment(segment) : segment)),
  };
}

function refusalText(why: CrossFailure): string {
  // “The intersection point could not be expressed exactly” is not a statement about the lines, so
  // it may not be read as one: a platform that cannot compute has not proved anything
  // about the drawing (D-069).
  return why === 'inexpressible' ? capitalize(crossFailureText(why)) : tr('Пересечения нет: {{0}}', [crossFailureText(why)]);
}

/**
 * What one press over this pair of lines would do, and why it cannot.
 *
 * The result carries the whole scene the press leaves behind, so the reducer applies it as
 * one history step and the panel asks the very same question to decide what the button says
 * and whether it is available.
 */
export function planLineIntersection(
  scene: Scene,
  resolved: ResolvedScene,
  selections: readonly [LineSelection, LineSelection],
): LineIntersectionPlan {
  const lines = selections.map((selection) => lineFacts(scene, resolved, selection));
  const [first, second] = lines;
  if (!first || !second) return { ok: false, reason: tr('У одной из точек, задающих прямую, нет координат') };
  if (canonicalEdgeKey(first.a, first.b) === canonicalEdgeKey(second.a, second.b)) {
    return { ok: false, reason: tr('Выберите две разные прямые') };
  }

  const outcome = crossLines(first.from, vSub(first.to, first.from), second.from, vSub(second.to, second.from));
  if (!outcome.ok) return { ok: false, reason: refusalText(outcome.why) };

  const continued = [first, second].filter((line) => !line.extend && beyondEnds(line, outcome.at));
  const def: PointDef = { kind: 'cross-lines', a: first.a, b: first.b, c: second.a, d: second.b };
  const built = findPointByDefinition(scene, def);
  // A point that merely happens to occupy the place is not this construction (D-039), and
  // a second point at the same spot would hide the conflict rather than show it. Nothing is
  // refused a place here, though: the lines do meet, and the meeting place is a point the
  // drawing already has — which is what the teacher was asking. So the sentence states that,
  // and calls the point what the rest of the interface calls it (`selectionDescription`):
  // a vertex of the figure is “vertex”, a construction of the teacher's is “point”.
  const occupant = built ?? findPointAt(scene, def);
  if (occupant && !built) {
    const where = occupant.role === 'vertex' ? tr('вершине') : tr('точке');
    return { ok: false, reason: tr('Прямые пересекаются в {{0}} {{1}}', [where, pointName(scene, occupant.id)]) };
  }

  let next = scene;
  for (const line of continued) next = withLineExtended(next, line);

  let pointId: string;
  let placed: 'built' | 'restored' | 'standing';
  if (built) {
    pointId = built.id;
    placed = built.hidden ? 'restored' : 'standing';
    if (built.hidden) {
      next = { ...next, points: next.points.map((point) => (point.id === built.id ? { ...point, hidden: undefined } : point)) };
    }
  } else {
    const added = addPoint(next, { name: suggestAuxName(next), role: 'aux', def });
    next = added.scene;
    pointId = added.id;
    placed = 'built';
  }

  const name = pointName(next, pointId);
  const many = continued.length > 1;
  const label =
    continued.length === 0
      ? tr('Построить точку пересечения')
      : placed === 'built'
        ? tr('Продолжить {{0}} и построить точку пересечения', [many ? tr('прямые') : tr('прямую')])
        : tr('Продолжить {{0}} до точки пересечения', [many ? tr('прямые') : tr('прямую')]);
  const continuedText = many ? tr('Прямые продолжены') : tr('Прямая продолжена');
  const message =
    placed === 'standing' && continued.length === 0
      ? tr('Эта точка уже построена: {{0}}', [name])
      : continued.length === 0
        ? placed === 'restored'
          ? tr('Точка пересечения {{0}} снова на чертеже', [name])
          : tr('Точка пересечения: {{0}}', [name])
        : tr('{{0}}; точка пересечения: {{1}}', [continuedText, name]);

  return { ok: true, scene: next, pointId, label, message, done: next === scene };
}
