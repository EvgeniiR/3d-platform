/**
 * What a drawn line is called: the noun for what it is, and the letters that follow it.
 *
 * The rule is two-part, and the second part is the one that carries mathematics.
 *
 * The noun follows the object. A plain segment is «отрезок»; one continued past both ends
 * is «прямая»; one carrying an arrow is «вектор». The drawing already said all three — the
 * dashes past the ends, the arrowhead at `b` — while the vocabulary said «отрезок» to all
 * of them, so the inspector could offer «Обратить вектор» over a heading that called the
 * same object a segment.
 *
 * The letters follow the noun. «отрезок» and «прямая» are undirected words and take the
 * undirected name (`lineNameForDisplay`): the line through A and C is AC however the pencil
 * went. «вектор» is a directed word and may not: a vector drawn from C to A *is* CA, the
 * very pair the inspector's «Вектор C → A» switch and the «Обратить вектор» action already
 * spell out. Writing the canonical AC under the word «вектор» would make the interface
 * assert something false about the object, so the arrow decides the order of the ends here
 * exactly as it decides the picture.
 *
 * A consequence worth stating: «Обратить вектор» renames the object — in the strip, in the
 * menu, in the inspector heading and in the catalogue — because the reversed arrow is a
 * different vector. A segment's name still depends on nothing at all.
 *
 * Where this rule does *not* reach: the task statement. Its fields stand for an undirected
 * прямая (`twoPointLine`, `src/solve/types.ts`) and no field means a vector, so the
 * statement token, the plain-text export and the object list of the statement editor keep
 * the canonical name and never say «вектор» — a vector put into a field is the line it lies
 * on. Nor does it reach the document: what is stored is the ends the teacher drew.
 *
 * The module sits between the model and the store because both the store and the panels
 * need it while the model may not learn about either; `src/app/objectActions.ts` would have
 * been the natural home but the store cannot import from it without a cycle.
 */

import { capitalize } from '../math/format';
import { edgeName, lineNameForDisplay } from '../model/scene';
import type { Scene, Segment } from '../model/types';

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
  gender: 'masculine' | 'feminine';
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
  one: 'отрезок',
  of: 'отрезка',
  it: 'отрезок',
  gender: 'masculine',
  bold: 'жирный',
  boldWith: 'жирным',
  built: 'построенный',
  hidden: 'скрыт',
  removed: 'удалён',
};

const VECTOR: LineNoun = {
  one: 'вектор',
  of: 'вектора',
  it: 'вектор',
  gender: 'masculine',
  bold: 'жирный',
  boldWith: 'жирным',
  built: 'построенный',
  hidden: 'скрыт',
  removed: 'удалён',
};

const LINE: LineNoun = {
  one: 'прямая',
  of: 'прямой',
  it: 'прямую',
  gender: 'feminine',
  bold: 'жирная',
  boldWith: 'жирной',
  built: 'построенная',
  hidden: 'скрыта',
  removed: 'удалена',
};

/** The word for a line that is gone from the scene, for a sentence that still needs one. */
export const MISSING_LINE_NOUN = SEGMENT;

/**
 * Which of the three this line is.
 *
 * The two flags exclude each other already — a vector ends at its arrowhead and goes no
 * further, and the store turns each of them off as it turns the other on — so the order of
 * the two tests only decides what a hand-written document carrying both would be called.
 * The arrow wins there: of the two it is the one that states a direction, which is what the
 * noun and the letters would otherwise disagree about.
 */
export function lineNoun(segment: Pick<Segment, 'arrow' | 'extend'>): LineNoun {
  if (segment.arrow) return VECTOR;
  if (segment.extend) return LINE;
  return SEGMENT;
}

/**
 * The letters: the arrow's ends for a vector, the canonical pair for everything else.
 *
 * `edgeName` is the raw spelling of a given pair, and a vector is exactly the place that
 * means a specific order — the same order the arrow is drawn in and «Обратить вектор»
 * swaps.
 */
export function lineName(scene: Scene, segment: Pick<Segment, 'a' | 'b' | 'arrow' | 'extend'>): string {
  return segment.arrow
    ? edgeName(scene, segment.a, segment.b)
    : lineNameForDisplay(scene, segment.a, segment.b);
}

/** The noun and the letters together — the one thing every surface asks for. */
export function lineNaming(
  scene: Scene,
  segment: Pick<Segment, 'a' | 'b' | 'arrow' | 'extend'>,
): { noun: LineNoun; name: string } {
  return { noun: lineNoun(segment), name: lineName(scene, segment) };
}

/** A lower-case noun phrase, ready to follow «Выбран»: «вектор CA». */
export function lineLabel(
  scene: Scene,
  segment: Pick<Segment, 'a' | 'b' | 'arrow' | 'extend'>,
): string {
  const { noun, name } = lineNaming(scene, segment);
  return `${noun.one} ${name}`;
}

/** The same phrase capitalised, for a heading or the start of a sentence: «Вектор CA». */
export function lineHeading(
  scene: Scene,
  segment: Pick<Segment, 'a' | 'b' | 'arrow' | 'extend'>,
): string {
  return capitalize(lineLabel(scene, segment));
}
