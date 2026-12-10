import { describePolygon, scenePolygons } from '../model/polygons';
import { tr } from '../i18n/messages';
import { faceName, pointName } from '../model/sceneNames';
import { describeBody, describeCircle, describePolyhedron, describeSection } from '../model/sceneWording';
import type { Scene, ScenePoint } from '../model/types';
import { storedStatement } from './document';
import type { DraftSnapshot } from './history';
import { definitionShape } from './questionScene';
import { lineLabel } from './segmentNames';

/**
 * What differs between the drawing the walkthrough began with and the drawing now, in the
 * words the card and the exit offer say it with (D-099). Names, never ids; each is a short
 * noun phrase — «точка M», «отрезок AC».
 */
export interface LessonChanges {
  added: string[];
  removed: string[];
  /** A point carried along what it is attached to, or a section's plane moved: the same object, elsewhere. */
  moved: string[];
  /** The same object defined otherwise, or another figure, or the sketch. */
  changed: string[];
  /** Colour, weight, arrowheads, extension, visibility. */
  restyled: string[];
  /** The task, its data, the statement, the unit of length. */
  problem: string[];
}

const same = (one: unknown, two: unknown): boolean => one === two || JSON.stringify(one) === JSON.stringify(two);

const statementOf = (snapshot: DraftSnapshot): unknown => storedStatement(snapshot.statement);

/** The part of a scene a lesson is made of: everything but the title the teacher gave it. */
function sceneBody(scene: Scene): Omit<Scene, 'title'> {
  const { title: _title, ...rest } = scene;
  void _title;
  return rest;
}

/**
 * Whether two drawings are one lesson: the scene without its title, the task and its data,
 * the statement, the unit of length, whether the figure was edited by hand. The title is
 * a label the teacher may change at the board without changing the lesson, and the set of
 * class variants belongs to preparing the printing, not to the drawing.
 */
export function sameLessonDocument(a: DraftSnapshot, b: DraftSnapshot): boolean {
  if (a === b) return true;
  return (
    a.taskKind === b.taskKind &&
    a.figureEdited === b.figureEdited &&
    same(a.scale, b.scale) &&
    same(a.slots, b.slots) &&
    same(a.solidMeasure, b.solidMeasure) &&
    same(statementOf(a), statementOf(b)) &&
    (a.scene === b.scene || same(sceneBody(a.scene), sceneBody(b.scene)))
  );
}

const pointNoun = (scene: Scene, point: ScenePoint): string =>
  point.role === 'vertex' ? tr('вершина {{0}}', [pointName(scene, point.id)]) : tr('точка {{0}}', [pointName(scene, point.id)]);

/** Objects of one kind, by id and in scene order: what appeared, what is gone, what stayed. */
function compare<T extends { id: string }>(
  before: readonly T[],
  after: readonly T[],
  each: {
    added(item: T): void;
    removed(item: T): void;
    kept(was: T, now: T): void;
  },
): void {
  const had = new Map(before.map((item) => [item.id, item]));
  const has = new Set(after.map((item) => item.id));
  for (const item of after) {
    const was = had.get(item.id);
    if (was) each.kept(was, item);
    else each.added(item);
  }
  for (const item of before) if (!has.has(item.id)) each.removed(item);
}

/** The fields of an object that are looks and nothing else. */
function styleOf(item: object): string {
  const { color, bold, hidden, arrow, extend, dashed } = item as Record<string, unknown>;
  return JSON.stringify([color, bold, hidden, arrow, extend, dashed]);
}

/**
 * The differences between two drawings of one lesson, or `null` when they are the same lesson
 * (`sameLessonDocument`). A difference no category names is still a difference, and is
 * reported as «чертёж» so that `null` and "nothing to return" always agree.
 */
export function describeLessonChanges(start: DraftSnapshot, now: DraftSnapshot): LessonChanges | null {
  if (sameLessonDocument(start, now)) return null;
  const result: LessonChanges = { added: [], removed: [], moved: [], changed: [], restyled: [], problem: [] };
  const was = start.scene;
  const is = now.scene;

  // The figure itself. A new template, a new dimension or a hand-edited figure move every
  // vertex at once; naming each of them would bury the one fact.
  const figureChanged = was.template?.id !== is.template?.id;
  const sized = !figureChanged && (!same(was.template?.params, is.template?.params) || start.figureEdited !== now.figureEdited);
  if (figureChanged) result.changed.push(tr('фигура'));
  else if (sized) result.changed.push(tr('размеры фигуры'));
  const figureWhole = figureChanged || sized;

  compare(was.points, is.points, {
    added: (point) => result.added.push(pointNoun(is, point)),
    removed: (point) => result.removed.push(pointNoun(was, point)),
    kept: (before, after) => {
      if (before.role === 'vertex' && figureWhole) return;
      // Moved: the same definition with other values — the point still stands where it was attached.
      if (before.name !== after.name) result.changed.push(pointNoun(is, after));
      else if (!same(before.def, after.def)) {
        (same(definitionShape(before.def), definitionShape(after.def)) ? result.moved : result.changed).push(pointNoun(is, after));
      }
      if (styleOf(before) !== styleOf(after)) result.restyled.push(pointNoun(is, after));
    },
  });

  const lineOf = (scene: Scene, segment: { a: string; b: string; arrow?: boolean; extend?: boolean }) =>
    lineLabel(scene, { a: segment.a, b: segment.b, arrow: segment.arrow, extend: segment.extend });
  const drawn = (scene: Scene) => scene.segments.filter((segment) => segment.kind === 'drawn');
  compare(drawn(was), drawn(is), {
    added: (segment) => result.added.push(lineOf(is, segment)),
    removed: (segment) => result.removed.push(lineOf(was, segment)),
    kept: (before, after) => {
      if (styleOf(before) !== styleOf(after)) result.restyled.push(lineOf(is, after));
    },
  });

  compare(was.circles, is.circles, {
    added: (circle) => result.added.push(describeCircle(is, circle)),
    removed: (circle) => result.removed.push(describeCircle(was, circle)),
    kept: (before, after) => {
      if (styleOf(before) !== styleOf(after)) result.restyled.push(describeCircle(is, after));
    },
  });

  compare(was.polyhedra, is.polyhedra, {
    added: (polyhedron) => result.added.push(describePolyhedron(is, polyhedron)),
    removed: (polyhedron) => result.removed.push(describePolyhedron(was, polyhedron)),
    kept: (before, after) => {
      if (styleOf(before) !== styleOf(after)) result.restyled.push(describePolyhedron(is, after));
    },
  });

  compare(scenePolygons(was), scenePolygons(is), {
    added: (polygon) => result.added.push(describePolygon(is, polygon)),
    removed: (polygon) => result.removed.push(describePolygon(was, polygon)),
    kept: (before, after) => {
      if (before.name !== after.name) result.changed.push(describePolygon(is, after));
      if (styleOf(before) !== styleOf(after)) result.restyled.push(describePolygon(is, after));
    },
  });

  compare(was.sections, is.sections, {
    added: (section) => result.added.push(describeSection(is, section)),
    removed: (section) => result.removed.push(describeSection(was, section)),
    kept: (before, after) => {
      // The plane's identity is its construction, so only its place along the body can differ.
      if (!same(before.shift, after.shift)) result.moved.push(describeSection(is, after));
      if (styleOf(before) !== styleOf(after)) result.restyled.push(describeSection(is, after));
    },
  });

  compare(was.bodies, is.bodies, {
    added: (body) => result.added.push(describeBody(is, body)),
    removed: (body) => result.removed.push(describeBody(was, body)),
    kept: (before, after) => {
      const { color, bold, hidden, ...definition } = before as unknown as Record<string, unknown>;
      const { color: c2, bold: b2, hidden: h2, ...definition2 } = after as unknown as Record<string, unknown>;
      void color;
      void bold;
      void hidden;
      void c2;
      void b2;
      void h2;
      if (!same(definition, definition2)) result.changed.push(describeBody(is, after));
      if (styleOf(before) !== styleOf(after)) result.restyled.push(describeBody(is, after));
    },
  });

  // Edges and faces of the figure are dressed by key; the key names the corners.
  const styled = <T extends { key: string }>(
    before: readonly T[],
    after: readonly T[],
    name: (scene: Scene, key: string) => string,
  ): void => {
    const keys = new Set([...before, ...after].map((style) => style.key));
    for (const key of keys) {
      const one = before.find((style) => style.key === key);
      const two = after.find((style) => style.key === key);
      if (!same(one, two)) result.restyled.push(name(two ? is : was, key));
    }
  };
  styled(was.edgeStyles, is.edgeStyles, (scene, key) => {
    const [a, b] = key.split('|');
    return lineLabel(scene, { a, b, edge: true });
  });
  styled(was.faceStyles, is.faceStyles, (scene, key) => tr('грань {{0}}', [faceName(scene, key.split('|'))]));

  if (!same(was.sketch, is.sketch)) result.changed.push(tr('набросок'));
  if (!same(was.teacherSolution, is.teacherSolution)) result.changed.push(tr('решение учителя'));

  if (start.taskKind !== now.taskKind || !same(start.slots, now.slots) || !same(start.solidMeasure, now.solidMeasure))
    result.problem.push(tr('данные задачи'));
  if (!same(statementOf(start), statementOf(now))) result.problem.push(tr('условие'));
  if (!same(start.scale, now.scale)) result.problem.push(tr('единица длины'));

  const named = Object.values(result).some((names) => names.length > 0);
  if (!named) result.changed.push(tr('чертёж'));
  return result;
}

/** Names per category before the rest is counted: a row of the card must stay a row. */
const NAMES_SHOWN = 4;

function listed(names: readonly string[]): string {
  const shown = names.slice(0, NAMES_SHOWN).join(', ');
  const rest = names.length - NAMES_SHOWN;
  return rest > 0 ? `${shown} ${tr('и ещё {{0}}', [rest])}` : shown;
}

/**
 * One line in the teacher's words. The wording uses neutral participles, so that no phrase
 * has to agree in gender with the list it introduces.
 */
export function lessonChangesText(changes: LessonChanges): string {
  const parts: string[] = [];
  if (changes.added.length > 0) parts.push(tr('Добавлено: {{0}}', [listed(changes.added)]));
  if (changes.moved.length > 0) parts.push(tr('Сдвинуто: {{0}}', [listed(changes.moved)]));
  if (changes.changed.length > 0) parts.push(tr('Изменено: {{0}}', [listed(changes.changed)]));
  if (changes.restyled.length > 0) parts.push(tr('Изменено оформление: {{0}}', [listed(changes.restyled)]));
  if (changes.removed.length > 0) parts.push(tr('Удалено: {{0}}', [listed(changes.removed)]));
  if (changes.problem.length > 0) parts.push(tr('В задаче изменено: {{0}}', [listed(changes.problem)]));
  return parts.join('. ');
}

/**
 * The same changes as one clause that continues a sentence («… осталось на чертеже: …»), without
 * the capitalised labels of `lessonChangesText`. When the drawing only gained objects they are
 * listed as they are; otherwise each kind opens with its own lower-case participle and a dash,
 * which keeps every phrase neutral in gender, as in the card's row.
 */
export function lessonChangesInline(changes: LessonChanges): string {
  const onlyAdded =
    changes.added.length > 0 &&
    changes.moved.length === 0 &&
    changes.changed.length === 0 &&
    changes.restyled.length === 0 &&
    changes.removed.length === 0 &&
    changes.problem.length === 0;
  if (onlyAdded) return listed(changes.added);
  const parts: string[] = [];
  if (changes.added.length > 0) parts.push(`${tr('добавлено')} — ${listed(changes.added)}`);
  if (changes.moved.length > 0) parts.push(`${tr('сдвинуто')} — ${listed(changes.moved)}`);
  if (changes.changed.length > 0) parts.push(`${tr('изменено')} — ${listed(changes.changed)}`);
  if (changes.restyled.length > 0) parts.push(`${tr('изменено оформление')} — ${listed(changes.restyled)}`);
  if (changes.removed.length > 0) parts.push(`${tr('убрано')} — ${listed(changes.removed)}`);
  if (changes.problem.length > 0) parts.push(`${tr('в задаче изменено')} — ${listed(changes.problem)}`);
  return parts.join('; ');
}
