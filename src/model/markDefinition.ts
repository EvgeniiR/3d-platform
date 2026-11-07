/**
 * What a mark is made of, with no geometry and no wording: its identity and the points it rests on.
 * Kept apart from `marks.ts` (the truth) so the scene-editing modules can name them without pulling in
 * the measures and names that truth needs.
 */
import type { MarkCount, MarkLine, SceneMark } from './types';

export type MarkDefinition =
  | { kind: 'angle'; at: string; a: string; b: string }
  | { kind: 'right-angle'; at: string; a: string; b: string }
  | { kind: 'equal'; lines: readonly MarkLine[] }
  | { kind: 'parallel'; lines: readonly MarkLine[] };

/** A mark that is not stored yet: the claim without its identity. */
export type NewMark =
  | Omit<Extract<SceneMark, { kind: 'angle' }>, 'id'>
  | Omit<Extract<SceneMark, { kind: 'right-angle' }>, 'id'>
  | Omit<Extract<SceneMark, { kind: 'equal' }>, 'id'>
  | Omit<Extract<SceneMark, { kind: 'parallel' }>, 'id'>;

export const MARK_COUNTS: readonly MarkCount[] = [1, 2, 3];

export const lineKey = (line: readonly [string, string]): string => (line[0] < line[1] ? `${line[0]}|${line[1]}` : `${line[1]}|${line[0]}`);

/**
 * Derived from the definition, like `sectionId`: the same claim made twice is one mark (D-039).
 * The ends of an angle's arms and the order of the lines do not matter; the count of arcs, ticks or arrows
 * is a property of the mark, not a second claim.
 */
export function markId(definition: MarkDefinition): string {
  switch (definition.kind) {
    case 'angle':
    case 'right-angle': {
      const [first, second] = [definition.a, definition.b].sort();
      return `m:${definition.kind}:${definition.at}|${first}|${second}`;
    }
    case 'equal':
    case 'parallel':
      return `m:${definition.kind}:${definition.lines.map(lineKey).sort().join(',')}`;
  }
}

export function newMarkId(mark: NewMark): string {
  return markId(mark);
}

/** The points a mark rests on: it goes with any one of them (D-047). */
export function markPoints(mark: SceneMark | NewMark): string[] {
  return mark.kind === 'angle' || mark.kind === 'right-angle' ? [mark.at, mark.a, mark.b] : mark.lines.flat();
}

/** How many arcs, ticks or arrows the mark carries; a right angle has no count. */
export function markCount(mark: SceneMark | NewMark): MarkCount | null {
  return mark.kind === 'angle' ? mark.arcs : mark.kind === 'equal' ? mark.ticks : mark.kind === 'parallel' ? mark.arrows : null;
}

/** The marks of a scene; the field is absent while there are none. */
export const sceneMarks = (scene: { marks?: SceneMark[] }): readonly SceneMark[] => scene.marks ?? [];

/** The scene with this list of marks: the field is dropped when the list is empty. */
export function withMarkList<S extends { marks?: SceneMark[] }>(scene: S, marks: SceneMark[]): S {
  const { marks: _previous, ...rest } = scene;
  return (marks.length > 0 ? { ...rest, marks } : rest) as S;
}
