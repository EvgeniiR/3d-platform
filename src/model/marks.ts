import { tr } from '../i18n/messages';
/**
 * The truth of a teacher's marks on the figure.
 *
 * A mark is a claim (class 2 of the manual-solving model): "this angle is right", "these segments are
 * equal", "these lines are parallel". The claim is stored by the points it names, and the exact model
 * checks it against the current coordinates, so a mark follows the figure when it is resized and is
 * never a picture that lies. A claim that is false is refused when it is made; one that an edit makes
 * false stays in the document with its reason and is not drawn (the pattern of D-092).
 *
 * Every test is exact: perpendicular by the dot product, equal lengths by squared lengths, parallel by
 * the cross product, equal angles by comparing the cosine through its square together with its sign.
 * A sign the exact field cannot certify is neither true nor false: the mark is unresolved, and an
 * unresolved mark is treated as not drawn, with that reason.
 */

import { radIsZero, radMul, radSign, radSub, type Rad } from '../math/rad';
import { vCross, vDot, vIsZero, vLenSq, vSub, type V3 } from '../math/vec3';
import { pointName } from './sceneNames';
import { lineKey, markId, sceneMarks, type NewMark } from './markDefinition';
import type { MarkLine, ResolvedScene, Scene, SceneMark } from './types';

export type MarkTruth = { state: 'true' } | { state: 'false'; reason: string } | { state: 'unresolved'; reason: string };

const TRUE: MarkTruth = { state: 'true' };
const untrue = (reason: string): MarkTruth => ({ state: 'false', reason });

/** A sign the exact field cannot certify: the claim is neither confirmed nor refuted. */
function unresolved(error: unknown): MarkTruth {
  return { state: 'unresolved', reason: error instanceof Error ? error.message : tr('Не удалось определить знак точного числа') };
}

class Missing extends Error {}

function positionIn(scene: Scene, resolved: ResolvedScene, id: string): V3 {
  const position = resolved.byId.get(id)?.position;
  if (!position) throw new Missing(tr('Точка {{0}} не вычислена', [pointName(scene, id)]));
  return position;
}

const lineName = (scene: Scene, line: readonly [string, string]): string => `${pointName(scene, line[0])}${pointName(scene, line[1])}`;

const angleName = (scene: Scene, mark: { at: string; a: string; b: string }): string =>
  `∠${pointName(scene, mark.a)}${pointName(scene, mark.at)}${pointName(scene, mark.b)}`;

/** The two arms of an angle, or the reason there is no angle. */
function arms(scene: Scene, resolved: ResolvedScene, mark: { at: string; a: string; b: string }): { u: V3; v: V3 } | string {
  const at = positionIn(scene, resolved, mark.at);
  const u = vSub(positionIn(scene, resolved, mark.a), at);
  const v = vSub(positionIn(scene, resolved, mark.b), at);
  if (vIsZero(u) || vIsZero(v)) return tr('У угла {{0}} совпадают точки', [angleName(scene, mark)]);
  if (vIsZero(vCross(u, v)) && mark.a !== mark.b) return tr('Стороны угла {{0}} лежат на одной прямой', [angleName(scene, mark)]);
  return { u, v };
}

/** The squared length of a segment, or the reason it has none. */
function segmentSq(scene: Scene, resolved: ResolvedScene, line: MarkLine): Rad | string {
  const direction = vSub(positionIn(scene, resolved, line[1]), positionIn(scene, resolved, line[0]));
  return vIsZero(direction) ? tr('Концы отрезка {{0}} совпадают', [lineName(scene, line)]) : vLenSq(direction);
}

function direction(scene: Scene, resolved: ResolvedScene, line: MarkLine): V3 | string {
  const d = vSub(positionIn(scene, resolved, line[1]), positionIn(scene, resolved, line[0]));
  return vIsZero(d) ? tr('Две точки прямой {{0}} совпадают', [lineName(scene, line)]) : d;
}

/**
 * The truth of one mark taken alone: everything but the comparison of angles, which needs the
 * marks with the same arcs (`markTruths`).
 */
function ownTruth(scene: Scene, resolved: ResolvedScene, mark: SceneMark): MarkTruth {
  try {
    switch (mark.kind) {
      case 'angle': {
        const found = arms(scene, resolved, mark);
        return typeof found === 'string' ? untrue(found) : TRUE;
      }
      case 'right-angle': {
        const found = arms(scene, resolved, mark);
        if (typeof found === 'string') return untrue(found);
        return radIsZero(vDot(found.u, found.v)) ? TRUE : untrue(tr('Угол {{0}} не прямой', [angleName(scene, mark)]));
      }
      case 'equal': {
        const keys = new Set<string>();
        let first: Rad | null = null;
        let firstLine: MarkLine | null = null;
        for (const line of mark.lines) {
          const key = lineKey(line);
          if (keys.has(key)) return untrue(tr('Отрезок {{0}} назван дважды', [lineName(scene, line)]));
          keys.add(key);
          const squared = segmentSq(scene, resolved, line);
          if (typeof squared === 'string') return untrue(squared);
          if (first === null || firstLine === null) {
            first = squared;
            firstLine = line;
          } else if (!radIsZero(radSub(squared, first))) {
            return untrue(tr('Отрезки {{0}} и {{1}} не равны', [lineName(scene, firstLine), lineName(scene, line)]));
          }
        }
        return TRUE;
      }
      case 'parallel': {
        const base = mark.lines[0];
        const along = direction(scene, resolved, base);
        if (typeof along === 'string') return untrue(along);
        const origin = positionIn(scene, resolved, base[0]);
        for (const line of mark.lines.slice(1)) {
          const other = direction(scene, resolved, line);
          if (typeof other === 'string') return untrue(other);
          if (!vIsZero(vCross(along, other)))
            return untrue(tr('Прямые {{0}} и {{1}} не параллельны', [lineName(scene, base), lineName(scene, line)]));
          if (vIsZero(vCross(vSub(positionIn(scene, resolved, line[0]), origin), along))) {
            return untrue(tr('Прямые {{0}} и {{1}} совпадают', [lineName(scene, base), lineName(scene, line)]));
          }
        }
        return TRUE;
      }
    }
  } catch (error) {
    if (error instanceof Missing) return { state: 'unresolved', reason: error.message };
    return unresolved(error);
  }
}

/** Whether two segments have exactly the same length (a segment the figure cannot place is of no length at all). */
export function sameSegmentLength(scene: Scene, resolved: ResolvedScene, one: MarkLine, other: MarkLine): boolean {
  try {
    const first = segmentSq(scene, resolved, one);
    const second = segmentSq(scene, resolved, other);
    return typeof first !== 'string' && typeof second !== 'string' && radIsZero(radSub(first, second));
  } catch {
    return false;
  }
}

/**
 * Whether two angles are equal, exactly: cos = (u·v) / √(|u|²|v|²), so the cosines are equal when their signs agree and
 * (u·v)² · |u′|²|v′|² = (u′·v′)² · |u|²|v|². Squaring alone would equate an angle with its supplement.
 */
function equalAngles(one: { u: V3; v: V3 }, other: { u: V3; v: V3 }): boolean {
  const dotOne = vDot(one.u, one.v);
  const dotOther = vDot(other.u, other.v);
  if (radSign(dotOne) !== radSign(dotOther)) return false;
  const lengthsOne = radMul(vLenSq(one.u), vLenSq(one.v));
  const lengthsOther = radMul(vLenSq(other.u), vLenSq(other.v));
  return radIsZero(radSub(radMul(radMul(dotOne, dotOne), lengthsOther), radMul(radMul(dotOther, dotOther), lengthsOne)));
}

/**
 * The truth of every mark of a list, by id. Angle marks with the same arcs assert equal angles: the first of
 * them (in the order of the list) whose angle exists is the one the others are compared with.
 */
export function marksTruth(scene: Scene, resolved: ResolvedScene, marks: readonly SceneMark[] = sceneMarks(scene)): Map<string, MarkTruth> {
  const truth = new Map<string, MarkTruth>();
  for (const mark of marks) truth.set(mark.id, ownTruth(scene, resolved, mark));
  const reference = new Map<number, Extract<SceneMark, { kind: 'angle' }>>();
  for (const mark of marks) {
    if (mark.kind !== 'angle' || truth.get(mark.id)?.state !== 'true') continue;
    const first = reference.get(mark.arcs);
    if (!first) {
      reference.set(mark.arcs, mark);
      continue;
    }
    try {
      const one = arms(scene, resolved, first);
      const other = arms(scene, resolved, mark);
      if (typeof one === 'string' || typeof other === 'string') continue;
      if (!equalAngles(one, other)) {
        truth.set(
          mark.id,
          untrue(tr('Угол {{0}} не равен углу {{1}}, отмеченному такими же дугами', [angleName(scene, mark), angleName(scene, first)])),
        );
      }
    } catch (error) {
      truth.set(mark.id, error instanceof Missing ? { state: 'unresolved', reason: error.message } : unresolved(error));
    }
  }
  return truth;
}

/** The marks that stand: true and not hidden by the teacher. Only these are drawn and picked (D-073). */
export function drawnMarks(scene: Scene, resolved: ResolvedScene): SceneMark[] {
  const truth = marksTruth(scene, resolved);
  return sceneMarks(scene).filter((mark) => mark.hidden !== true && truth.get(mark.id)?.state === 'true');
}

/** The sentence that refuses a claim before it is made, or null when the claim is true. */
export function markRefusal(scene: Scene, resolved: ResolvedScene, mark: NewMark): string | null {
  const stored = { ...mark, id: markId(mark) } as SceneMark;
  const others = sceneMarks(scene).filter((other) => other.id !== stored.id);
  const verdict = marksTruth(scene, resolved, [...others, stored]).get(stored.id);
  return !verdict || verdict.state === 'true' ? null : verdict.reason;
}
