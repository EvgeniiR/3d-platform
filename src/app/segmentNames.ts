import { tr } from '../i18n/messages';
/**
 * What a line on the drawing is called: the noun for what it is, and the letters that
 * follow it.
 *
 * The rule is two-part, and the second part is the one that carries mathematics.
 *
 * The noun follows the object. A plain drawn line is “segment” and a plain topology edge
 * is “edge”; either of them continued past both ends is “line”; either of them
 * carrying an arrow is “vector”. The drawing already said all four — the dashes past the
 * ends, the arrowhead at the far end — while the vocabulary said “segment” or “edge” to
 * all of them, so the inspector could offer “Reverse vector” over a heading that called
 * the same object a segment.
 *
 * An edge is here for the same reason a segment is, and for no stronger one: what the two
 * share is a *presentation*, and continuing an edge does not make it a construction
 * (D-030). “Edge” is the plain word; the moment the line runs past its vertices or takes
 * an arrow, the word for what is on the drawing is the same word a drawn line would get,
 * because what is on the drawing is the same thing.
 *
 * The letters follow the noun. “segment” and “line” are undirected words and take the
 * undirected name (`lineNameForDisplay`): the line through A and C is AC however the pencil
 * went. “vector” is a directed word and may not: a vector drawn from C to A *is* CA, the
 * very pair the inspector's “Vector C → A” switch and the “Reverse vector” action already
 * spell out. Writing the canonical AC under the word “vector” would make the interface
 * assert something false about the object, so the arrow decides the order of the ends here
 * exactly as it decides the picture.
 *
 * A consequence worth stating: “Reverse vector” renames the object — in the strip, in the
 * menu, in the inspector heading and in the catalogue — because the reversed arrow is a
 * different vector. A segment's name still depends on nothing at all.
 *
 * Where this rule does *not* reach: the task statement. Its fields stand for an undirected
 * “line” (`twoPointLine`, `src/solve/types.ts`) and no field means a vector, so the
 * statement token, the plain-text export and the object list of the statement editor keep
 * the canonical name and never say “vector” — a vector put into a field is the line it lies
 * on. Nor does it reach the document: what is stored is the ends the teacher drew.
 *
 * The module sits between the model and the store because both the store and the panels
 * need it while the model may not learn about either; `src/app/objectActions.ts` would have
 * been the natural home but the store cannot import from it without a cycle.
 */

import { capitalize } from '../math/format';
import { edgeName, lineEndsForDisplay, lineNameForDisplay } from '../model/scene';
import type { EdgeStyleOverride, Scene } from '../model/types';

/**
 * A line as the vocabulary sees it: its two ends and the presentation that decides the
 * noun. A `Segment` satisfies this shape already; an edge is put into it by `edgeLine`.
 */
export interface LineFacts {
  a: string;
  b: string;
  extend?: boolean;
  /** An arrowhead at `b`. Which end that is, is the caller's business — see `edgeLine`. */
  arrow?: boolean;
  /** A topology edge of the hull rather than a drawn construction. */
  edge?: boolean;
}

/**
 * The edge under this key, as the vocabulary sees it.
 *
 * The stored key is sorted by id and carries no direction, so the arrow's own end becomes
 * `b` here: from that point on an edge vector and a drawn vector are named by one and the
 * same rule, and neither can be written down in an order its arrowhead contradicts.
 */
export function edgeLine(
  pointIds: readonly [string, string],
  style?: Pick<EdgeStyleOverride, 'extend' | 'arrowTo'>,
): LineFacts {
  const [first, second] = pointIds;
  const to = style?.arrowTo;
  if (to === first || to === second) {
    return { a: to === first ? second : first, b: to, arrow: true, edge: true };
  }
  return { a: first, b: second, extend: style?.extend, edge: true };
}

/**
 * The end an edge's arrow takes when a teacher first asks for one.
 *
 * The second of the two the figure itself names, so the switch offering the arrow reads
 * “Vector A → B” in the order the edge is spelled everywhere else, and “Reverse vector”
 * is what asks for the other direction.
 */
export function defaultEdgeArrowEnd(scene: Scene, pointIds: readonly [string, string]): string {
  return lineEndsForDisplay(scene, pointIds[0], pointIds[1])[1];
}

/**
 * One noun in the forms the interface actually writes it in.
 *
 * Russian agreement is data, not logic: «прямая» is feminine and drags «прямую», «жирная»
 * and «скрыта» along with it. Every form is spelled out here so that no surface has to
 * derive one and get it wrong.
 */
export interface LineNoun {
  /** Nominative: «Выбран отрезок AC». */
  one: string;
  /** Genitive: «Обычная толщина отрезка». */
  of: string;
  /** Accusative: «Скрыть прямую», «Удалить вектор». */
  it: string;
  /** The accusative pronoun standing for it: «его можно оформить», «её можно оформить». */
  pronoun: string;
  gender: 'masculine' | 'feminine' | 'neuter';
  /** Nominative of «жирный», agreeing: the catalogue row's own word. */
  bold: string;
  /** Instrumental of «жирный», agreeing: «Сделать прямую жирной». */
  boldWith: string;
  /** «построенный»/«построенная» — the catalogue detail's adjective. */
  built: string;
  /** Short participle: «Отрезок AC скрыт», «Прямая AC скрыта». */
  hidden: string;
  /** Short participle: «Вектор CA удалён», «Прямая AC удалена». */
  removed: string;
}

const SEGMENT: LineNoun = {
  one: tr("отрезок"),
  of: tr("отрезка"),
  it: tr("отрезок"),
  pronoun: tr("его"),
  gender: 'masculine',
  bold: tr("жирный"),
  boldWith: tr("жирным"),
  built: tr("построенный"),
  hidden: tr("скрыт"),
  removed: tr("удалён"),
};

const VECTOR: LineNoun = {
  one: tr("вектор"),
  of: tr("вектора"),
  it: tr("вектор"),
  pronoun: tr("его"),
  gender: 'masculine',
  bold: tr("жирный"),
  boldWith: tr("жирным"),
  built: tr("построенный"),
  hidden: tr("скрыт"),
  removed: tr("удалён"),
};

const LINE: LineNoun = {
  one: tr("прямая"),
  of: tr("прямой"),
  it: tr("прямую"),
  pronoun: tr("её"),
  gender: 'feminine',
  bold: tr("жирная"),
  boldWith: tr("жирной"),
  built: tr("построенная"),
  hidden: tr("скрыта"),
  removed: tr("удалена"),
};

/**
 * The hull's own line, while it is drawn as one.
 *
 * `built`, `hidden` and `removed` are spelled correctly and are never written: an edge is
 * not built, cannot be hidden and cannot be deleted (D-055), so no surface asks an edge
 * for those forms. They are here because the word has them, not because anything uses
 * them.
 */
const EDGE: LineNoun = {
  one: tr("ребро"),
  of: tr("ребра"),
  it: tr("ребро"),
  pronoun: tr("его"),
  gender: 'neuter',
  bold: tr("жирное"),
  boldWith: tr("жирным"),
  built: tr("построенное"),
  hidden: tr("скрыто"),
  removed: tr("удалено"),
};

/** The word for a line that is gone from the scene, for a sentence that still needs one. */
export const MISSING_LINE_NOUN = SEGMENT;

/**
 * Which of the four this line is.
 *
 * The arrow and the continuation exclude each other already — a vector ends at its
 * arrowhead and goes no further, and the store turns each of them off as it turns the
 * other on — so the order of the two tests only decides what a hand-written document
 * carrying both would be called. The arrow wins there: of the two it is the one that
 * states a direction, which is what the noun and the letters would otherwise disagree
 * about.
 *
 * Being an edge decides only the plain case. A dressed edge is on the drawing exactly
 * what a dressed segment is, and is called by the same word.
 */
export function lineNoun(line: Pick<LineFacts, 'arrow' | 'extend' | 'edge'>): LineNoun {
  if (line.arrow) return VECTOR;
  if (line.extend) return LINE;
  return line.edge ? EDGE : SEGMENT;
}

/**
 * The letters: the arrow's ends for a vector, the canonical pair for everything else.
 *
 * `edgeName` is the raw spelling of a given pair, and a vector is exactly the place that
 * means a specific order — the same order the arrow is drawn in and “Reverse vector”
 * swaps.
 */
export function lineName(scene: Scene, line: LineFacts): string {
  return line.arrow
    ? edgeName(scene, line.a, line.b)
    : lineNameForDisplay(scene, line.a, line.b);
}

/** The noun and the letters together — the one thing every surface asks for. */
export function lineNaming(scene: Scene, line: LineFacts): { noun: LineNoun; name: string } {
  return { noun: lineNoun(line), name: lineName(scene, line) };
}

/** A lower-case noun phrase, ready to follow “Selected”: “vector CA”. */
export function lineLabel(scene: Scene, line: LineFacts): string {
  const { noun, name } = lineNaming(scene, line);
  return `${noun.one} ${name}`;
}

/** The same phrase capitalised, for a heading or the start of a sentence: «Вектор CA». */
export function lineHeading(scene: Scene, line: LineFacts): string {
  return capitalize(lineLabel(scene, line));
}
