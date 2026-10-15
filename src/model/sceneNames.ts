/**
 * The plain names of a scene's points, edges and faces, and the display traversal they are spelled
 * in; no sentences, so resolving a scene may use them.
 */

import { displayName } from '../math/format';
import { type PlaneNames } from './planeRef';
import { type Scene } from './types';
import { findPoint } from './sceneObjects';

/**
 * The names a plane is spoken with in this scene: points as the board writes them, a plane
 * by its face traversal (`faceName`) — and a line in the order the teacher gave its ends,
 * not by the figure's traversal (`lineNameForDisplay`). Inside a plane's definition the
 * line is part of what was typed, just as a section keeps the teacher's point order
 * («сечение MNK»): «через K и L ∥ SC» is the plane given by A = S, B = C. Identity stays
 * order-insensitive (`planeRefKey`); only the words follow the refs.
 */
export function planeNames(scene: Scene): PlaneNames {
  return {
    point: (id) => pointName(scene, id),
    line: (a, b) => edgeName(scene, a, b),
    plane: (refs) => faceName(scene, refs),
  };
}

/**
 * The name of a point as a person reads it: `A1` is shown as `A₁`.
 *
 * Every Russian phrase the platform builds about a point goes through here, so the index
 * is written the way a teacher writes it on the board and no surface has to remember the
 * rule for itself. The stored name stays ASCII; whoever needs it — parsing, comparison,
 * the name field of the figure editor — asks `storedPointName`.
 */
export function pointName(scene: Scene, id: string): string {
  return displayName(storedPointName(scene, id));
}

/** The name as the document holds it, for comparison and ordering rather than for reading. */
export function storedPointName(scene: Scene, id: string): string {
  return findPoint(scene, id)?.name ?? '?';
}

export function edgeName(scene: Scene, a: string, b: string): string {
  return `${pointName(scene, a)}${pointName(scene, b)}`;
}

/**
 * The two basis edges of a face: along which segments u and v are measured.
 * The first goes from the first vertex to the second, the second from the first to the last;
 * exactly the same basis that the point computation and the mouse-click parsing use.
 */
export function faceEdges(scene: Scene, refs: readonly string[]): { along: string; across: string } {
  return {
    along: edgeName(scene, refs[0], refs[1]),
    across: edgeName(scene, refs[0], refs[refs.length - 1]),
  };
}

const FACE_NAME_COLLATOR = new Intl.Collator('ru-RU', { numeric: true, sensitivity: 'base' });

/**
 * Choose one display traversal without changing topology stored in the document.
 * Every rotation and both directions describe the same face; the lexicographically
 * smallest point-name sequence gives familiar labels such as ABCD instead of ADCB.
 */
export function faceRefsForDisplay(scene: Scene, refs: readonly string[]): string[] {
  // Ordering is over the stored name: the collator sorts «A₁» by rules of its own, and the
  // traversal a face is named by must not depend on how the name is drawn.
  return traversalForDisplay(refs, (id) => [storedPointName(scene, id), id]);
}

/**
 * The display traversal of any cyclic or two-ended list, from each item's stored name and its
 * identity. It is `faceRefsForDisplay` without a scene, for a surface that holds names and no
 * document — a task-book card previews a statement from the template's own names, and must read
 * «CK : DK» where the opened statement does, not «CK : KD» as the entry happens to be written.
 */
export function traversalForDisplay<T>(items: readonly T[], token: (item: T) => readonly [string, string]): T[] {
  if (items.length < 2) return [...items];
  const compare = (left: readonly T[], right: readonly T[]): number => {
    for (let index = 0; index < left.length; index += 1) {
      const [leftName, leftId] = token(left[index]);
      const [rightName, rightId] = token(right[index]);
      const byName = FACE_NAME_COLLATOR.compare(leftName, rightName);
      if (byName !== 0) return byName;
      const byId = leftId.localeCompare(rightId);
      if (byId !== 0) return byId;
    }
    return 0;
  };
  const candidates: T[][] = [];
  for (const direction of [[...items], [...items].reverse()]) {
    for (let start = 0; start < direction.length; start += 1) {
      candidates.push([...direction.slice(start), ...direction.slice(0, start)]);
    }
  }
  candidates.sort(compare);
  return candidates[0];
}

export function faceName(scene: Scene, refs: readonly string[]): string {
  return faceRefsForDisplay(scene, refs)
    .map((ref) => pointName(scene, ref))
    .join('');
}

/**
 * The two ends of a line in the order the figure itself names them.
 *
 * A pair of point ids arrives in the order the click reached the line, which says how the
 * ray met the drawing and nothing about what the line is called: the same edge of a cube
 * answers A,B through one face and B,A through the other. The status strip under the
 * drawing has always named it by the figure — `objectActions` runs a selected edge through
 * `faceRefsForDisplay`, the very traversal that names faces — while the statement token
 * spelled out the click, so one click on one edge produced «Выбрано ребро AB» under a
 * statement reading «между прямыми BA и C₁B₁». The name is taken from the object here too:
 * for a pair of points that traversal is their order by stored name, which is what a
 * teacher reading the statement aloud expects and what no later click can flip.
 *
 * The order is a name, not a direction. Every field that stands for a line asks for an
 * undirected прямая (`twoPointLine`, `src/solve/types.ts`) and no task field stands for a
 * vector, so nothing of the question is lost by fixing it; a solver still derives its
 * direction vector from these two ends and still draws it as an arrow, now always the
 * same arrow for the same edge.
 */
export function lineEndsForDisplay(scene: Scene, a: string, b: string): [string, string] {
  const [first, second] = faceRefsForDisplay(scene, [a, b]);
  return [first, second];
}

/**
 * The one word every surface writes a line down as — «AC».
 *
 * A pair of ends reaches a surface in whatever order that surface happens to hold it: the
 * winding of the face the catalogue walked, the order the pencil went for a drawn segment,
 * the side of the figure the ray came from for a click. None of those is the name, and each
 * surface that spelled its own order out gave the teacher a second name for one object —
 * «отрезок CA» in the strip under «прямыми AC» in the sentence, «DA» in the list of edges
 * beside «ребро AD» in the heading above it.
 *
 * So the name is not each surface's own business: the strip, the object menu, the inspector
 * and its «Вектор» switch, the rows of «Все объекты», the messages about hiding and deleting,
 * the token of the statement and the sentence a point's definition is written as all ask
 * here. `edgeName` stays the raw spelling of a given pair, for the few places that mean a
 * specific order — the ends of a vector, the direction a ratio is measured from — and
 * everything that means «the line through these two points» takes this.
 *
 * The rule lives in the model, beside the traversal it is built on, because the sentence
 * `describeDefinition` writes a point's definition as needs it too, and the model may not
 * reach up into `src/tasks` to borrow it. Everything above the model — the statement, the
 * store, the panels — is a consumer of this one function; there is no second copy.
 */
export function lineNameForDisplay(scene: Scene, a: string, b: string): string {
  const [first, second] = lineEndsForDisplay(scene, a, b);
  return edgeName(scene, first, second);
}
