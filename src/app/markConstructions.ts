import { tr } from '../i18n/messages';
/**
 * Planning a teacher's mark before it is made: which claim the chosen objects state, how many arcs, ticks or arrows
 * it takes, and whether the exact model bears it out (`src/model/marks.ts`). The table of actions
 * (`multiObjectActions`) asks here and plans nothing itself (D-072).
 */

import { markCount, markId, sceneMarks, type NewMark } from '../model/markDefinition';
import { markRefusal, sameSegmentLength } from '../model/marks';
import { pointName } from '../model/sceneNames';
import type { MarkCount, MarkLine, ResolvedScene, Scene } from '../model/types';

export type MarkPlan = { ok: true; mark: NewMark; existing: boolean } | { ok: false; reason: string };

const COUNTS: readonly MarkCount[] = [1, 2, 3];

/** What the mark says, in words: the reason a pair of lines cannot be marked as an angle starts here. */
export const LINES_WITHOUT_VERTEX = tr('У этих прямых нет общей точки: угол отмечают между прямыми, которые выходят из одной точки.');
export const LINES_ARE_ONE = tr('Это одна и та же прямая.');

/** The vertex two lines share and the other end of each, or null when they share no end or are the same line. */
export function anglePointsOf(first: MarkLine, second: MarkLine): { at: string; a: string; b: string } | 'one-line' | null {
  const same = (one: MarkLine, other: MarkLine) =>
    (one[0] === other[0] && one[1] === other[1]) || (one[0] === other[1] && one[1] === other[0]);
  if (same(first, second)) return 'one-line';
  for (const at of first) {
    if (!second.includes(at)) continue;
    const a = first[0] === at ? first[1] : first[0];
    const b = second[0] === at ? second[1] : second[0];
    return { at, a, b };
  }
  return null;
}

/** The claim already stored under the same definition, if any. */
function stored(scene: Scene, mark: NewMark) {
  const id = markId(mark);
  return sceneMarks(scene).find((item) => item.id === id);
}

/** The first number of arcs under which the angle does not contradict the angles already marked so. */
function arcsFor(scene: Scene, resolved: ResolvedScene, base: { at: string; a: string; b: string }): MarkPlan {
  const known = stored(scene, { kind: 'angle', ...base, arcs: 1 });
  if (known && known.kind === 'angle') return { ok: true, mark: { ...known }, existing: true };
  let reason = '';
  for (const arcs of COUNTS) {
    const mark: NewMark = { kind: 'angle', ...base, arcs };
    const refusal = markRefusal(scene, resolved, mark);
    if (refusal === null) return { ok: true, mark, existing: false };
    reason = refusal;
  }
  return { ok: false, reason };
}

/** An angle at `at` between the rays to `a` and `b`: marked with arcs, or with a square corner when it is right. */
export function planAngleMark(
  scene: Scene,
  resolved: ResolvedScene,
  kind: 'angle' | 'right-angle',
  points: { at: string; a: string; b: string },
): MarkPlan {
  if (kind === 'angle') return arcsFor(scene, resolved, points);
  const mark: NewMark = { kind: 'right-angle', ...points };
  const refusal = markRefusal(scene, resolved, mark);
  return refusal === null ? { ok: true, mark, existing: stored(scene, mark) !== undefined } : { ok: false, reason: refusal };
}

/** Segments marked equal, or lines marked parallel: the count that does not repeat one already used by another such mark. */
export function planLinesMark(scene: Scene, resolved: ResolvedScene, kind: 'equal' | 'parallel', lines: MarkLine[]): MarkPlan {
  const probe: NewMark = kind === 'equal' ? { kind, lines, ticks: 1 } : { kind, lines, arrows: 1 };
  const known = stored(scene, probe);
  if (known && (known.kind === 'equal' || known.kind === 'parallel')) return { ok: true, mark: { ...known }, existing: true };
  const refusal = markRefusal(scene, resolved, probe);
  if (refusal !== null) return { ok: false, reason: refusal };
  // Segments of the same length wear the same ticks wherever they stand (the sides of a rhombus, marked in pairs);
  // only a different length takes the next count.
  const sameLength =
    kind === 'equal'
      ? sceneMarks(scene).find(
          (item) => item.kind === 'equal' && item.lines.some((line) => sameSegmentLength(scene, resolved, line, lines[0])),
        )
      : undefined;
  const used = new Set(
    sceneMarks(scene)
      .filter((item) => item.kind === kind)
      .map((item) => markCount(item)),
  );
  const count = (sameLength ? markCount(sameLength) : null) ?? COUNTS.find((candidate) => !used.has(candidate)) ?? 1;
  return { ok: true, mark: kind === 'equal' ? { kind, lines, ticks: count } : { kind, lines, arrows: count }, existing: false };
}

/** The wording of the finished action, naming what is marked. */
export function markLabel(scene: Scene, mark: NewMark): string {
  const name = (id: string) => pointName(scene, id);
  const lines = (mark as { lines?: MarkLine[] }).lines?.map(([a, b]) => `${name(a)}${name(b)}`).join(', ') ?? '';
  switch (mark.kind) {
    case 'angle':
      return tr('Отметить угол {{0}}', [`${name(mark.a)}${name(mark.at)}${name(mark.b)}`]);
    case 'right-angle':
      return tr('Отметить прямой угол {{0}}', [`${name(mark.a)}${name(mark.at)}${name(mark.b)}`]);
    case 'equal':
      return tr('Отметить равными отрезки {{0}}', [lines]);
    case 'parallel':
      return tr('Отметить параллельными прямые {{0}}', [lines]);
  }
}
