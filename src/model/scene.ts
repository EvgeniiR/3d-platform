/** Сцена: точки, отрезки, грани. Здесь же — вычисление координат производных точек. */

import { displayName, radToPlain } from '../math/format';
import { cosDeg, ExprError, parseExact, tryParseExact } from '../math/parse';
import { radDiv, radFromRat, radMul, radSub } from '../math/rad';
import { bigGcd, rat, ratAdd, ratEq, ratIsZero, ratMul, ratSign, ratToNumber, type Rat } from '../math/rational';
import { type V3, vAdd, vCentroid, vCross, vDivide, vDot, vEq, vIsZero, vMid, vScale, vSub } from '../math/vec3';
import { crossFailureText, crossLines, crossPlane } from '../geometry/cross';
import { footOnLine, footOnPlane, planeSweep, shiftPlane, type Plane } from '../geometry/section';
import { faceCircumcircle, faceIncircle } from './faceCircles';
import { type BuildContext, getTemplate } from './templates';
import { type BodyGeometry, bodyRefs, mapBodyRefs, resolveBodyGeometry } from './bodies';
import { circleGeometry } from './circles';
import { intersectLineCircle } from './circleIntersection';
import { circlePointFrame, pointOnCircle } from './onCircle';
import { bodySurfacePoint } from './bodySurface';
import { recognizePolyhedronCenter } from './polyhedronCenter';
import { emptySketch } from './sketch';
import { formatPlane, planeRefKey, readPlaneRef, resolvePlaneDef, samePlaneRef, type PlaneDef, type PlaneForm, type PlaneNames, type PlaneRef } from './planeRef';
import type { BodyRadius, EdgeStyleOverride, NewBody, PointDef, ResolvedPoint, ResolvedScene, Scene, SceneBody, SceneCircle, ScenePoint, ScenePolyhedron, SceneSection, Segment } from './types';

/**
 * Идентификаторы точек читаемы и выводятся из имени: точка A получает id `A`,
 * вершина B₁ — `B1`, вспомогательная M — `M`.
 *
 * Так документ можно написать и прочитать руками: `slots: { l1: ["A","C1"] }` вместо
 * таблицы соответствий непрозрачных ключей. Прежний сквозной счётчик сеанса этого не
 * умел и вдобавок сталкивался: после открытия документа, где точек больше, чем успел
 * выдать счётчик, следующая точка получала уже занятый id.
 *
 * Id остаётся у точки навсегда: переименование меняет имя, но не id — иначе всё, что
 * на точку ссылается, пришлось бы переписывать. Поэтому id — это «имя при рождении»,
 * а не текущее имя, и полагаться на их совпадение нельзя.
 *
 * Освободившийся id может быть выдан заново: удалили M, создали новую M — id тот же.
 * Ссылки на удалённую точку к этому моменту либо удалены вместе с ней, либо уже
 * помечены сломанными, и попадание в одноимённую новую точку — то, чего человек и ждёт.
 */
const ID_ALLOWED = /[^\p{L}\p{N}_.-]/gu;

export function idFromName(name: string): string {
  const cleaned = name.normalize('NFC').replace(ID_ALLOWED, '');
  return cleaned === '' ? 'p' : cleaned;
}

/** Свободный id на основе имени: занятое имя получает суффикс `_2`, `_3`, … */
export function allocateId(name: string, used: ReadonlySet<string>): string {
  const root = idFromName(name);
  if (!used.has(root)) return root;
  for (let index = 2; ; index += 1) {
    const candidate = `${root}_${index}`;
    if (!used.has(candidate)) return candidate;
  }
}

export function pointIdSet(scene: Scene): Set<string> {
  return new Set(scene.points.map((point) => point.id));
}

/**
 * Id отрезка выводится из концов, а не хранится отдельно: отрезок между двумя точками
 * в сцене ровно один (`withSegment` не заводит второй), поэтому пара концов и есть его
 * имя. Порядок концов не важен — «обратить вектор» меняет направление, но не отрезок.
 */
export function segmentId(a: string, b: string): string {
  return `s:${canonicalEdgeKey(a, b)}`;
}

/**
 * Id окружности выводится из того, что она такое: какая из двух и по какой грани.
 * Одна грань несёт не больше одной вписанной и одной описанной, поэтому вторая такая
 * же — это та же самая, а порядок обхода вершин на её имя не влияет.
 */
export function circleId(kind: SceneCircle['kind'], refs: readonly string[]): string {
  const mark = kind === 'face-incircle' ? 'in' : 'out';
  return `c:${mark}:${[...refs].sort().join('|')}`;
}

export function withCircle(scene: Scene, kind: SceneCircle['kind'], refs: readonly string[]): Scene {
  const id = circleId(kind, refs);
  if (scene.circles.some((circle) => circle.id === id)) return scene;
  return { ...scene, circles: [...scene.circles, { id, kind, refs: [...refs] }] };
}

export function withoutCircle(scene: Scene, id: string): Scene {
  let next = { ...scene, circles: scene.circles.filter((circle) => circle.id !== id) };
  for (const point of scene.points) {
    if (definitionCircleId(point.def) === id) next = withoutPoint(next, point.id);
  }
  return next;
}

export function updateCircle(scene: Scene, id: string, patch: Partial<SceneCircle>): Scene {
  return { ...scene, circles: scene.circles.map((circle) => (circle.id === id ? { ...circle, ...patch } : circle)) };
}

/** Читаемое описание окружности — «вписанная окружность грани ABCD». */
export function describeCircle(
  scene: Scene,
  circle: Pick<SceneCircle, 'kind' | 'refs'>,
): string {
  const face = faceName(scene, circle.refs);
  return `${circle.kind === 'face-incircle' ? 'вписанная' : 'описанная'} окружность грани ${face}`;
}

/**
 * «многогранник MNKPQR»: the points in the order the teacher chose them. The plane of a
 * section is named the same way — identity forgets the order, the words keep it.
 */
export function describePolyhedron(scene: Scene, polyhedron: Pick<ScenePolyhedron, 'refs'>): string {
  return `многогранник ${polyhedron.refs.map((ref) => pointName(scene, ref)).join('')}`;
}

/**
 * A section's id comes from the whole of its definition: what is cut, and the plane.
 *
 * The plane enters by `planeRefKey`, which forgets what the construction does not mean — MNK
 * and NKM are one plane, «K, L ∥ SC» is «L, K ∥ CS» — so a section asked for twice comes out
 * the same object rather than a second one (D-039). The order is still stored: it is what
 * lets the object be called «сечение MNK». A plane given by parallelism adds its form code,
 * so it can never meet a key of three points; a plane through three points adds nothing,
 * and every id written before the forms existed stays the id it was.
 *
 * The target enters the name for the reason a radius enters a round solid's
 * (`bodyDefinitionKey`): one plane cuts a prism and the cylinder inscribed in it along two
 * different figures, and those are two objects. The polyhedron's spelling is unchanged — an
 * absent `target` gives the name it always gave, so no stored document notices.
 */
export function sectionId(plane: SectionPlaneInput, target?: string): string {
  const ref = asPlaneRef(plane);
  return `x:${target === undefined ? '' : `${target}:`}${ref.form ? `${ref.form}:` : ''}${planeRefKey(ref)}`;
}

/**
 * A plane as a caller may hand it to the section functions: a `PlaneRef`, or a bare list of
 * three point ids — the one spelling a plane through three points has everywhere it is
 * written as a list (a stored section, a task field), so it is not a second notation.
 */
export type SectionPlaneInput = PlaneRef | readonly string[];

function asPlaneRef(plane: SectionPlaneInput): PlaneRef {
  return Array.isArray(plane) ? { refs: plane } : plane as PlaneRef;
}

/** The plane a stored section stands on, in the one shape every plane reader takes. */
export function sectionPlaneRef(section: Pick<SceneSection, 'plane' | 'form'>): PlaneRef {
  return section.form === undefined ? { refs: section.plane } : { refs: section.plane, form: section.form };
}

/**
 * Can this plane be a section's plane at all — before any geometry?
 *
 * The structure `readPlaneRef` checks, with exactly three points when no form is given (a
 * section is never named by a whole face cycle), and every point present in the scene.
 * Whether the plane exists for these coordinates, and what it cuts, is `resolveSections`'
 * question.
 */
function sectionPlaneReadable(ref: PlaneRef): boolean {
  return typeof readPlaneRef(ref, { exactlyThree: ref.form === undefined }) !== 'string';
}

/**
 * The section standing on this plane — one answer for every surface that asks.
 *
 * The task panel asks it, so does the highlight a statement reference draws, and so does
 * the inspector: a task field holds a plane while the drawing may hold an object on it, and
 * the link between those two facts has to be a single one. The key is the pair «what is
 * cut, which plane», never the plane alone, or a task about a cylinder would recognise a
 * section of the polyhedron in its own three points.
 */
export function sectionOnPlane(
  scene: Scene,
  plane: SectionPlaneInput,
  target?: string,
): SceneSection | null {
  const ref = asPlaneRef(plane);
  if (!sectionPlaneReadable(ref)) return null;
  const id = sectionId(ref, target);
  return scene.sections.find((section) => section.id === id) ?? null;
}

/**
 * Годится ли эта плоскость в определение сечения — до всякой геометрии.
 *
 * Structurally whole (`readPlaneRef`: three different points, or a well-formed parallel
 * construction) and made of points the scene holds. «Лежат на одной прямой», «прямая лежит
 * в плоскости» — это уже про координаты, и отвечает на это `resolveSections`.
 */
export function validSectionPlaneRef(scene: Scene, plane: SectionPlaneInput): boolean {
  const ref = asPlaneRef(plane);
  if (!sectionPlaneReadable(ref)) return false;
  return ref.refs.every((id) => scene.points.some((point) => point.id === id));
}

export function withSection(
  scene: Scene,
  plane: SectionPlaneInput,
  target?: string,
): Scene {
  const ref = asPlaneRef(plane);
  const id = sectionId(ref, target);
  if (scene.sections.some((section) => section.id === id)) return scene;
  const section: SceneSection = {
    id,
    plane: [...ref.refs],
    ...(ref.form === undefined ? {} : { form: ref.form }),
    ...(target === undefined ? {} : { target }),
  };
  return { ...scene, sections: [...scene.sections, section] };
}

export function withoutSection(scene: Scene, id: string): Scene {
  return { ...scene, sections: scene.sections.filter((section) => section.id !== id) };
}

export function updateSection(scene: Scene, id: string, patch: Partial<SceneSection>): Scene {
  return {
    ...scene,
    sections: scene.sections.map((section) => (section.id === id ? { ...section, ...patch } : section)),
  };
}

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
 * A plane as words: «MNK», «(K, L ∥ SC)» in the `'field'` style of a task chip or of «с
 * плоскостью X», «через K и L ∥ SC» in the `'phrase'` a section's name is made of. The one
 * adapter from the scene to `formatPlane`; a record the parser would refuse is spelled by
 * its letters rather than hidden.
 */
export function describePlane(scene: Scene, ref: PlaneRef, style: 'field' | 'phrase'): string {
  const def = readPlaneRef(ref);
  if (typeof def === 'string') return ref.refs.map((id) => pointName(scene, id)).join('');
  return formatPlane(def, planeNames(scene), style);
}

/**
 * The plane of a section as it follows «плоскостью»: the three letters in the order the
 * teacher named them, or the parallel construction in its field style — «плоскостью MNK»,
 * «плоскостью (K, L ∥ SC)».
 */
export function sectionPlaneName(scene: Scene, section: Pick<SceneSection, 'plane' | 'form'>): string {
  return section.form === undefined
    ? section.plane.map((id) => pointName(scene, id)).join('')
    : describePlane(scene, sectionPlaneRef(section), 'field');
}

/**
 * Читаемое описание сечения — «сечение MNK», «сечение цилиндра MNK», «сечение через K и L ∥ SC».
 *
 * Буквы идут в том порядке, в каком учитель назвал точки: плоскость от порядка не
 * зависит, а произносимое имя — зависит, и класс слышит ровно то, что было сказано.
 *
 * Тело называется, когда сечение его рассекает: одна плоскость через призму и через
 * вписанный в неё цилиндр — два объекта, и в списке они обязаны различаться. Без тела —
 * многогранник, и добавлять «многогранника» некуда: он в сцене один.
 */
export function describeSection(
  scene: Scene,
  section: Pick<SceneSection, 'plane'> & Partial<Pick<SceneSection, 'target' | 'shift' | 'form'>>,
  /**
   * The case the sentence around it needs. The head noun is the only word that declines —
   * the body stands in the genitive either way, and the letters do not decline at all — so
   * one parameter carries the whole difference between «выбрано сечение MNK» and «перейти
   * к сечению MNK», and no caller assembles the phrase for itself.
   */
  grammaticalCase: 'nominative' | 'dative' = 'nominative',
): string {
  const body = section.target === undefined
    ? null
    : scene.bodies.find((candidate) => candidate.id === section.target);
  const of = body ? `${bodyWordOf(body.kind)} ` : '';
  const head = grammaticalCase === 'dative' ? 'сечению' : 'сечение';
  // A moved plane no longer passes through the points it was given by, and «сечение MNK» or
  // «сечение через K и L ∥ SC» would assert that it does (D-013). The definition still says
  // which plane it stays parallel to — that is the object's identity (D-039) — and the sign
  // says the rest without a clause whose closing comma every sentence around the name would
  // have to supply. A parallel construction is then written in its bracketed field style,
  // so the two signs cannot be read as one: «сечение ∥ (K, L ∥ SC)».
  const moved = planeShare(section.shift)?.n !== 0n;
  if (section.form !== undefined) {
    const ref = sectionPlaneRef({ plane: section.plane, form: section.form });
    return moved
      ? `${head} ${of}∥ ${describePlane(scene, ref, 'field')}`
      : `${head} ${of}${describePlane(scene, ref, 'phrase')}`;
  }
  return `${head} ${of}${moved ? '∥ ' : ''}${section.plane.map((id) => pointName(scene, id)).join('')}`;
}

/**
 * Id круглого тела выводится из его определения целиком, а не из одних опорных точек:
 * вписанный и описанный цилиндры призмы стоят на одной оси и различаются только
 * радиусом. Поэтому радиус входит в имя, и повторное построение того же тела —
 * это то же тело, а не второе такое же.
 */
export function bodyDefinitionKey(body: NewBody): string {
  const anchors = body.kind === 'sphere'
    ? body.center
    : body.kind === 'cylinder'
      ? `${body.base}|${body.top}`
      : `${body.base}|${body.apex}`;
  return `b:${body.kind}:${anchors}:${radiusKey(body.radius)}`;
}

/**
 * Legacy documents used the definition key itself as the body identity. Keep the
 * function as the compatibility boundary, but never recompute an existing body's id
 * after its definition changes.
 */
export function bodyId(body: NewBody): string {
  return bodyDefinitionKey(body);
}

function radiusKey(radius: BodyRadius): string {
  switch (radius.kind) {
    case 'expr':
      return `expr(${radius.value})`;
    case 'to-point':
      return `to(${radius.from}|${radius.to})`;
    case 'face-incircle':
      return `in(${[...radius.refs].sort().join('|')})`;
    default:
      return `out(${[...radius.refs].sort().join('|')})`;
  }
}

export function withBody(scene: Scene, body: NewBody): Scene {
  const definition = bodyDefinitionKey(body);
  if (scene.bodies.some((item) => bodyDefinitionKey(item) === definition)) return scene;
  const used = new Set(scene.bodies.map((item) => item.id));
  let index = scene.bodies.length + 1;
  let id = `body-${index}`;
  while (used.has(id)) {
    index += 1;
    id = `body-${index}`;
  }
  return { ...scene, bodies: [...scene.bodies, { ...body, id } as SceneBody] };
}

export function withoutBody(scene: Scene, id: string): Scene {
  let after = {
    ...scene,
    bodies: scene.bodies.filter((body) => body.id !== id),
    // A section names what it cuts, so a cut of this solid is not a cut of anything once
    // the solid is gone. Its plane points often outlive it — the axis ends are ordinary
    // points — so without this the object would stay in the catalogue explaining that the
    // body it cut had been deleted. The loss is named before the press (`describeRemoval`).
    sections: scene.sections.filter((section) => section.target !== id),
  };
  for (const point of scene.points) {
    if (definitionBodyId(point.def) === id) after = withoutPoint(after, point.id);
  }
  return after;
}

export function updateBody(scene: Scene, id: string, patch: Partial<SceneBody>): Scene {
  return {
    ...scene,
    bodies: scene.bodies.map((body) => (body.id === id ? ({ ...body, ...patch } as SceneBody) : body)),
  };
}

const BODY_WORD: Record<SceneBody['kind'], string> = {
  cylinder: 'цилиндр',
  cone: 'конус',
  sphere: 'шар',
};


/** Читаемое описание тела — «конус с вершиной S и основанием в O, радиус r ABCD». */
export function describeBody(scene: Scene, body: SceneBody): string {
  const name = (id: string) => pointName(scene, id);
  const radius = describeRadius(scene, body.radius);
  if (body.kind === 'sphere') return `шар с центром ${name(body.center)}, радиус ${radius}`;
  if (body.kind === 'cylinder') {
    return `цилиндр с основаниями ${name(body.base)} и ${name(body.top)}, радиус ${radius}`;
  }
  return `конус с вершиной ${name(body.apex)} и основанием ${name(body.base)}, радиус ${radius}`;
}

/**
 * Короткое имя тела в родительном падеже — для описаний, где тело стоит внутри фразы.
 *
 * Полное описание — именительный падеж и назначение у него другое: это подпись объекта в
 * списке. Подставленное в предложение, оно давало «на окружности нижнего основания
 * цилиндр с основаниями O и O1, радиус 2», то есть текст, который никто не прочтёт вслух.
 */
export function bodyNameGenitive(scene: Scene, body: SceneBody): string {
  const name = (id: string) => pointName(scene, id);
  if (body.kind === 'sphere') return `шара с центром ${name(body.center)}`;
  if (body.kind === 'cylinder') return `цилиндра ${name(body.base)}${name(body.top)}`;
  return `конуса ${name(body.apex)}${name(body.base)}`;
}

/**
 * Точки, на которых держится тело: центры оснований, вершина конуса, центр шара.
 *
 * Нужны в обе стороны. Инспектор тела проводит по ним ось, а инспектор точки говорит,
 * какое тело на ней держится: центр шара стоит ровно посередине его очерка, и щелчок по
 * шару — самый естественный — достаётся точке, а не телу. Без обратной ссылки инспектор
 * тела оказывался недостижим оттуда, куда человек нажал.
 */
export function bodyAnchorIds(body: SceneBody | NewBody): string[] {
  if (body.kind === 'sphere') return [body.center];
  return body.kind === 'cylinder' ? [body.base, body.top] : [body.base, body.apex];
}

/** Тот же список в родительном падеже: «толщина цилиндра», «поверхность шара». */
const BODY_WORD_OF: Record<SceneBody['kind'], string> = {
  cylinder: 'цилиндра',
  cone: 'конуса',
  sphere: 'шара',
};

export function bodyWord(kind: SceneBody['kind']): string {
  return BODY_WORD[kind];
}

export function bodyWordOf(kind: SceneBody['kind']): string {
  return BODY_WORD_OF[kind];
}

function describeRadius(scene: Scene, radius: BodyRadius): string {
  const face = (refs: readonly string[]) => faceName(scene, refs);
  switch (radius.kind) {
    case 'expr':
      return radius.value;
    case 'to-point':
      return `${pointName(scene, radius.from)}${pointName(scene, radius.to)}`;
    case 'face-incircle':
      return `вписанной окружности грани ${face(radius.refs)}`;
    default:
      return `описанной окружности грани ${face(radius.refs)}`;
  }
}

/**
 * True when the document has no figure at all — no vertex, no round solid, nothing the 3D
 * stage could show. Reached through «Изменить → Заготовка фигуры → Пустая сцена», and
 * the ordinary state of a document a teacher starts on the «Набросок» page.
 *
 * Used to decide whether pairing a flat drawing with the figure is an offer worth making:
 * «фигура рядом» on the sketch page would otherwise hand half the stage to an empty stage
 * (`App.tsx`). The sketch itself has its own, separate `isSketchEmpty` — a document can
 * easily have one of the two and not the other, which is the whole point of the page.
 */
export function isSceneEmpty(scene: Scene): boolean {
  return scene.points.length === 0 && scene.bodies.length === 0 && scene.circles.length === 0;
}

/** Имена для вспомогательных точек: сначала обычные M, N, K…, потом с индексами. */
const AUX_NAMES = ['M', 'N', 'K', 'P', 'Q', 'R', 'T', 'F', 'G', 'H'];

export function suggestAuxName(scene: Scene): string {
  return nextAuxName(new Set(scene.points.map((p) => p.name)));
}

/**
 * The same choice asked of a set of names rather than of a scene.
 *
 * It exists for the one caller that has to name a point *before* building it: the fixed
 * introduction says «поставит точку N» while the request is still collecting, and the
 * letter in that sentence has to be the letter the drawing will then show.
 */
export function nextAuxName(used: ReadonlySet<string>): string {
  for (const name of AUX_NAMES) if (!used.has(name)) return name;
  for (let i = 1; i < 100; i += 1) {
    for (const name of AUX_NAMES) {
      const candidate = `${name}${i}`;
      if (!used.has(candidate)) return candidate;
    }
  }
  return `X${used.size + 1}`;
}

export function suggestVertexName(scene: Scene): string {
  const used = new Set(scene.points.map((p) => p.name));
  const letters = 'ABCDEFGHKLMNPQRSTUVWXYZ'.split('');
  for (const letter of letters) if (!used.has(letter)) return letter;
  for (let i = 1; i < 100; i += 1) {
    for (const letter of letters) {
      const candidate = `${letter}${i}`;
      if (!used.has(candidate)) return candidate;
    }
  }
  return `V${scene.points.length + 1}`;
}

/**
 * Название пустое, пока его не ввёл человек.
 *
 * Автоматическое название — это подпись, а не данные: положить в документ строку
 * «Куб» значило бы навсегда прибить сцену к русскому языку. В документе остаётся
 * `template.id`, а видимое название собирает `sceneDisplayTitle` при выводе.
 */
export function emptyScene(title = ''): Scene {
  return { title, template: null, points: [], segments: [], circles: [], polyhedra: [], sections: [], bodies: [], edgeStyles: [], faceStyles: [], sketch: emptySketch() };
}

/** Что показать вместо названия, пока учитель его не ввёл. */
export function sceneDisplayTitle(scene: Scene): string {
  if (scene.title.trim() !== '') return scene.title;
  const template = scene.template ? getTemplate(scene.template.id) : undefined;
  return template?.title ?? 'Своя фигура';
}

export function canonicalEdgeKey(a: string, b: string): string {
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}

/**
 * The key a face's presentation is stored under.
 *
 * Sorted ids, for the same reason an edge's key is sorted: face identity is cyclic and
 * orientation-free, so ABCD, BCDA and ADCB are one face and must be one key. What the face
 * is *called* is a separate question, answered at display time by `faceRefsForDisplay`.
 */
export function canonicalFaceKey(ids: readonly string[]): string {
  return [...ids].sort().join('|');
}

/** Построение сцены по шаблону: координаты сразу приводятся к точной текстовой записи. */
export function sceneFromTemplate(
  templateId: string,
  params: Record<string, string>,
): { ok: true; scene: Scene } | { ok: false; error: string } {
  const template = getTemplate(templateId);
  if (!template) return { ok: false, error: `Неизвестный шаблон «${templateId}»` };

  const context: BuildContext = {
    value: (key) => {
      const raw = params[key] ?? '';
      const label = template.params.find((p) => p.key === key)?.label ?? key;
      try {
        return parseExact(raw);
      } catch (error) {
        throw new ExprError(`${label}: ${error instanceof Error ? error.message : 'ошибка'}`);
      }
    },
    choice: (key) => params[key] ?? (template.params.find((p) => p.key === key)?.default ?? ''),
  };

  let built;
  try {
    built = template.build(context);
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : 'Не удалось построить фигуру' };
  }

  const used = new Set<string>();
  const byName = new Map<string, string>();
  const points: ScenePoint[] = built.points.map((point) => {
    const id = allocateId(point.name, used);
    used.add(id);
    byName.set(point.name, id);
    return {
      id,
      name: point.name,
      role: point.role,
      def: {
        kind: 'coords' as const,
        x: radToPlain(point.position.x),
        y: radToPlain(point.position.y),
        z: radToPlain(point.position.z),
      },
    };
  });

  // Заготовка называет точки тела именами; идентификаторы им раздали только что.
  const bodies = (built.bodies ?? []).map((body, index) => {
    const named = mapBodyRefs(body, (ref) => byName.get(ref) ?? ref);
    return { ...named, id: `body-${index + 1}` } as SceneBody;
  });

  return {
    ok: true,
    // Название остаётся пустым: подпись «Куб» соберёт `sceneDisplayTitle` при выводе.
    scene: { title: '', template: { id: templateId, params: { ...params } }, points, segments: [], circles: [], polyhedra: [], sections: [], bodies, edgeStyles: [], faceStyles: [], sketch: emptySketch() },
  };
}

export interface Rebuilt {
  scene: Scene;
  /** Сколько пришлось выбросить — об этом говорится в сообщении. */
  dropped: { points: number; segments: number };
  /**
   * Осталась ли фигура той же самой — то есть переехали ли вершины со своими
   * идентификаторами. Если нет, это другая фигура, и всё, что ссылалось на точки
   * (условие задачи, поля), относится уже не к ней.
   *
   * Признак нужен явно: с тех пор как id выводится из имени, вершина «A» новой
   * заготовки случайно совпадает с «A» прежней, и по одному лишь совпадению
   * идентификаторов отличить переезд от подмены больше нельзя.
   */
  keptIdentity: boolean;
}

/**
 * Пересборка фигуры по заготовке с сохранением работы.
 *
 * Дополнительная точка задана не координатами, а относительно вершин: «середина AB»,
 * «на грани ABCD», «пересечение AB и CD». Поэтому достаточно сохранить вершинам их
 * идентификаторы — и всё, что на них держится, переедет само, а новые координаты
 * посчитает resolveScene. Раньше пересборка раздавала вершинам новые идентификаторы,
 * и вместе со связью пропадала вся работа поверх фигуры.
 *
 * Вершины сопоставляются по порядку и только если заготовка та же и число вершин
 * совпало. Другая заготовка или другое число сторон основания — это уже другая фигура,
 * и работа начинается с чистого листа.
 */
export function rebuildFromTemplate(
  scene: Scene,
  templateId: string,
  params: Record<string, string>,
  options: { keepWork: boolean },
): { ok: true; rebuilt: Rebuilt } | { ok: false; error: string } {
  const built = sceneFromTemplate(templateId, params);
  if (!built.ok) return built;

  const previousTemplate = scene.template
    ? sceneFromTemplate(scene.template.id, scene.template.params)
    : null;
  const previousTemplatePoints = previousTemplate?.ok ? previousTemplate.scene.points.length : 0;
  const previousTemplateBodies = previousTemplate?.ok ? previousTemplate.scene.bodies.length : 0;
  const oldAnchors = scene.points.slice(0, previousTemplatePoints);
  const oldExtras = scene.points.slice(previousTemplatePoints);
  const oldDrawn = scene.segments.filter((s) => s.kind === 'drawn');

  const fresh = built.scene;
  const sameFigure =
    options.keepWork
    && scene.template?.id === templateId
    && oldAnchors.length === fresh.points.length;

  if (!sameFigure) {
    return {
      ok: true,
      rebuilt: {
        // The sketch names no scene point, so a different figure never makes it stale —
        // it survives whenever the caller asked to keep work at all. `keepWork: false`
        // means «Новая задача»: the whole document restarts, sketch included.
        scene: options.keepWork ? { ...fresh, sketch: scene.sketch } : fresh,
        dropped: { points: oldExtras.length, segments: oldDrawn.length },
        keptIdentity: false,
      },
    };
  }

  // Template anchors include both hull vertices and semantic points such as O, O1 and S
  // of a round solid. They keep identity and an edited name while their coordinates come
  // from the new parameters.
  const anchorId = new Map<string, string>();
  const anchors: ScenePoint[] = fresh.points.map((point, index) => {
    const previous = oldAnchors[index];
    anchorId.set(point.id, previous.id);
    return {
      ...point,
      id: previous.id,
      name: previous.name,
      ...(previous.hidden === true ? { hidden: true as const } : {}),
    };
  });

  const templateBodies = fresh.bodies.map((body, index) => {
    const mapped = mapBodyRefs(body, (ref) => anchorId.get(ref) ?? ref);
    const previous = scene.bodies[index];
    return previous && index < previousTemplateBodies && previous.kind === mapped.kind
      ? ({
          ...mapped,
          id: previous.id,
          ...(previous.color ? { color: previous.color } : {}),
          ...(previous.bold === true ? { bold: true as const } : {}),
          ...(previous.hidden === true ? { hidden: true as const } : {}),
        } as SceneBody)
      : mapped;
  });
  const bodyCandidates = [...templateBodies, ...scene.bodies.slice(previousTemplateBodies)];

  // Points, circles and bodies form one dependency graph. Iteration keeps every acyclic chain,
  // including a body based on a surface point of another body, while a circular
  // body -> point -> same body definition is dropped instead of becoming stale.
  const alive = new Set(anchors.map((p) => p.id));
  const aliveBodies = new Set<string>();
  const aliveCircles = new Set<string>();
  const extras: ScenePoint[] = [];
  let grown = true;
  while (grown) {
    grown = false;
    for (const body of bodyCandidates) {
      if (aliveBodies.has(body.id)) continue;
      if (bodyRefs(body).every((ref) => alive.has(ref))) {
        aliveBodies.add(body.id);
        grown = true;
      }
    }
    for (const circle of scene.circles) {
      if (!aliveCircles.has(circle.id) && circle.refs.every((ref) => alive.has(ref))) {
        aliveCircles.add(circle.id);
        grown = true;
      }
    }
    for (const point of oldExtras) {
      if (alive.has(point.id)) continue;
      const standsOn = definitionBodyId(point.def);
      const onCircle = definitionCircleId(point.def);
      const ready = (onCircle === null || aliveCircles.has(onCircle))
        && (standsOn === null || aliveBodies.has(standsOn))
        && definitionRefs(point.def).every((ref) => alive.has(ref));
      if (ready) {
        alive.add(point.id);
        extras.push(point);
        grown = true;
      }
    }
  }

  const drawn = oldDrawn.filter((s) => alive.has(s.a) && alive.has(s.b));
  const extraBodies = scene.bodies.slice(previousTemplateBodies).filter((body) => aliveBodies.has(body.id));

  return {
    ok: true,
    rebuilt: {
      scene: {
        ...fresh,
        // Название сцены учитель мог поправить под свою задачу — это тоже работа.
        title: scene.title,
        points: [...anchors, ...extras],
        segments: drawn,
        circles: scene.circles.filter((circle) => circle.refs.every((ref) => alive.has(ref))),
        polyhedra: scene.polyhedra.filter((polyhedron) => polyhedron.refs.every((ref) => alive.has(ref))),
        bodies: [...templateBodies, ...extraBodies],
        edgeStyles: scene.edgeStyles.filter((style) => {
          const [a, b] = style.key.split('|');
          return alive.has(a) && alive.has(b);
        }),
        // The sketch names no scene point, so resizing or restoring the same figure
        // never touches it — this branch is only reached with `keepWork: true`.
        sketch: scene.sketch,
      },
      dropped: {
        points: oldExtras.length - extras.length,
        segments: oldDrawn.length - drawn.length,
      },
      keptIdentity: true,
    },
  };
}

/**
 * Одна часть отношения деления отрезка: точное число, не радикал, и не отрицательное.
 * Общая для резолвера точки и для проверки формы до создания точки — правило должно
 * быть ровно одно, а не сверяться по памяти в двух местах.
 */
export function parseRatioPart(text: string): { ok: true; value: Rat } | { ok: false; error: string } {
  const parsed = parseRationalPart(text);
  if (!parsed.ok) return parsed;
  if (ratSign(parsed.value) < 0) return { ok: false, error: 'Часть отношения не может быть отрицательной' };
  return parsed;
}

/** A signed rational coordinate, used by body charts and angles rather than segment ratios. */
export function parseRationalPart(text: string): { ok: true; value: Rat } | { ok: false; error: string } {
  const parsed = tryParseExact(text);
  if (!parsed.ok) return { ok: false, error: parsed.error };
  const terms = parsed.value.terms;
  const asRat = terms.length === 0 ? rat(0n) : terms.length === 1 && terms[0].r === 1n ? terms[0].c : null;
  if (!asRat) return { ok: false, error: 'Значение должно быть рациональным числом' };
  return { ok: true, value: asRat };
}

/**
 * The share a plane is moved by (`SceneSection.shift`, `cross-plane.shift`), exactly.
 *
 * Absent is 0: the plane through its three points. `null` for text that is not a rational
 * number — the document parser refuses such a value, so it reaches here only from a caller
 * that skipped it, and the plane then refuses to resolve rather than guessing.
 */
export function planeShare(text: string | undefined): Rat | null {
  if (text === undefined) return rat(0n);
  const parsed = parseRationalPart(text);
  return parsed.ok ? parsed.value : null;
}

/**
 * The one spelling a share is stored in: `5/24`, `-1/8`, and no field at all for 0.
 *
 * Two spellings of one plane would be two records of one state; comparing them would then
 * take arithmetic every reader of the document had to remember to do.
 */
export function shareText(value: Rat): string | undefined {
  if (ratIsZero(value)) return undefined;
  return value.d === 1n ? String(value.n) : `${value.n}/${value.d}`;
}

/** Do two stored shares name the same plane? Compared as numbers, so `2/4` meets `1/2`. */
export function sameShare(a: string | undefined, b: string | undefined): boolean {
  if (a === b) return true;
  const one = planeShare(a);
  const two = planeShare(b);
  return one !== null && two !== null && ratEq(one, two);
}

/** A rational degree value whose sine and cosine are exact in the supported field. */
export function parseAnglePart(text: string): { ok: true; value: Rat } | { ok: false; error: string } {
  const parsed = parseRationalPart(text);
  if (!parsed.ok) return parsed;
  try {
    cosDeg(parsed.value);
    return parsed;
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : 'Угол должен быть кратен 15°',
    };
  }
}

/** The plane a point definition writes, in the one shape every plane reader takes (D-097). */
export function definitionPlaneRef(def: { refs: readonly string[]; form?: PlaneForm }): PlaneRef {
  return def.form === undefined ? { refs: def.refs } : { refs: def.refs, form: def.form };
}

/**
 * A definition's plane read into its roles, or why it cannot be read.
 *
 * Without a form the refs are a face cycle or three points, and only the first three fix the
 * plane — read as they always were, so a record written before the forms resolves to the
 * very plane it did. A form is read by `readPlaneRef`, structure first.
 */
function definitionPlane(def: { refs: readonly string[]; form?: PlaneForm }): PlaneDef | string {
  if (def.form === undefined) {
    return def.refs.length < 3 ? 'Для плоскости нужны три точки' : { form: 'points', points: def.refs };
  }
  return readPlaneRef(definitionPlaneRef(def));
}

/** Вычисление координат всех точек с учётом зависимостей (середина середины и т. п.). */
export function resolveScene(scene: Scene): ResolvedScene {
  const byId = new Map<string, ScenePoint>();
  for (const p of scene.points) byId.set(p.id, p);

  const cache = new Map<string, { position: V3 | null; error: string | null }>();
  const visiting = new Set<string>();

  const nameOf = (id: string) => displayName(byId.get(id)?.name ?? '?');

  function resolve(id: string): { position: V3 | null; error: string | null } {
    const cached = cache.get(id);
    if (cached) return cached;
    if (visiting.has(id)) {
      const result = { position: null, error: 'Циклическая зависимость точек' };
      cache.set(id, result);
      return result;
    }
    const point = byId.get(id);
    if (!point) return { position: null, error: 'Точка не найдена' };

    visiting.add(id);
    const result = computePoint(point.def);
    visiting.delete(id);
    cache.set(id, result);
    return result;
  }

  function dependency(refId: string): { position: V3 } | { error: string } {
    if (!byId.has(refId)) return { error: 'ссылка на удалённую точку' };
    const r = resolve(refId);
    if (!r.position) return { error: `точка ${nameOf(refId)} задана неверно` };
    return { position: r.position };
  }

  /**
   * The plane of a moved section, as `resolveSections` moves it: by a share of the
   * polyhedron's extent across the plane, measured over the vertices of the figure.
   *
   * The polyhedron is its vertices (D-030), and the least and greatest n·v over a convex
   * body are reached at vertices, so this is the same sweep the section takes over the
   * faces of the hull. A vertex that does not resolve makes the whole figure unresolved,
   * and the point then says which vertex it waits for.
   */
  function movedPlane(plane: Plane, shift: string): Plane | string {
    const share = planeShare(shift);
    if (share === null) return 'Перенос плоскости записан неверно';
    const vertices: V3[] = [];
    for (const point of scene.points) {
      if (point.role !== 'vertex') continue;
      const found = dependency(point.id);
      if ('error' in found) return found.error;
      vertices.push(found.position);
    }
    const sweep = planeSweep(plane.normal, vertices);
    if (!sweep) return 'В сцене нет многогранника, поперёк которого переносится плоскость';
    return shiftPlane(plane, radFromRat(share), sweep) ?? 'Перенесённая плоскость не выражается точно';
  }

  /** Resolve the supporting solid once for every surface-point definition. */
  function bodyGeometryOf(bodyId: string): BodyGeometry | string {
    const body = scene.bodies.find((item) => item.id === bodyId);
    if (!body) return 'Тело, на котором стояла точка, удалено';
    return resolveBodyGeometry(body, (id) => {
      const result = dependency(id);
      return 'error' in result ? result.error : result.position;
    });
  }

  function computePoint(def: PointDef): { position: V3 | null; error: string | null } {
    try {
      switch (def.kind) {
        case 'coords': {
          const x = parseExact(def.x);
          const y = parseExact(def.y);
          const z = parseExact(def.z);
          return { position: { x, y, z }, error: null };
        }
        case 'midpoint': {
          const a = dependency(def.a);
          const b = dependency(def.b);
          if ('error' in a) return { position: null, error: a.error };
          if ('error' in b) return { position: null, error: b.error };
          return { position: vMid(a.position, b.position), error: null };
        }
        case 'ratio': {
          const a = dependency(def.a);
          const b = dependency(def.b);
          if ('error' in a) return { position: null, error: a.error };
          if ('error' in b) return { position: null, error: b.error };
          const m = parseRatioPart(def.m);
          const n = parseRatioPart(def.n);
          if (!m.ok) return { position: null, error: m.error };
          if (!n.ok) return { position: null, error: n.error };
          if (ratSign(m.value) === 0 && ratSign(n.value) === 0) {
            return { position: null, error: 'Отношение задано неверно' };
          }
          return { position: vDivide(a.position, b.position, m.value, n.value), error: null };
        }
        case 'polyhedron-center': {
          const positions: V3[] = [];
          for (const refId of def.refs) {
            const point = dependency(refId);
            if ('error' in point) return { position: null, error: point.error };
            positions.push(point.position);
          }
          const support = recognizePolyhedronCenter(positions);
          if (!support.supported || support.definition !== def.definition) {
            return {
              position: null,
              error: support.supported
                ? 'Фигура изменилась и теперь имеет другой математический центр'
                : support.reason,
            };
          }
          return { position: support.position, error: null };
        }
        case 'face-center': {
          const positions: V3[] = [];
          for (const refId of def.refs) {
            const r = dependency(refId);
            if ('error' in r) return { position: null, error: r.error };
            positions.push(r.position);
          }
          if (positions.length === 0) return { position: null, error: 'Не выбраны точки' };
          return { position: vCentroid(positions), error: null };
        }
        case 'face-incenter':
        case 'face-common-circle-center':
        case 'face-circumcenter': {
          const positions: V3[] = [];
          for (const refId of def.refs) {
            const r = dependency(refId);
            if ('error' in r) return { position: null, error: r.error };
            positions.push(r.position);
          }
          if (def.kind === 'face-common-circle-center') {
            const inside = faceIncircle(positions);
            const around = faceCircumcircle(positions);
            if (!inside.ok) return { position: null, error: `Вписанная окружность не построена: ${inside.reason}` };
            if (!around.ok) return { position: null, error: `Описанная окружность не построена: ${around.reason}` };
            if (!vEq(inside.circle.center, around.circle.center)) {
              return { position: null, error: 'Центры вписанной и описанной окружностей грани больше не совпадают' };
            }
            return { position: inside.circle.center, error: null };
          }
          const inscribed = def.kind === 'face-incenter';
          const outcome = inscribed ? faceIncircle(positions) : faceCircumcircle(positions);
          // The reason is the whole point of these definitions: a face without such a
          // circle must say so, not receive a point that merely looks like the answer.
          if (outcome.ok) return { position: outcome.circle.center, error: null };
          const circle = inscribed ? 'Вписанная' : 'Описанная';
          return { position: null, error: `${circle} окружность не построена: ${outcome.reason}` };
        }
        case 'cross-circle': {
          const circle = scene.circles.find((item) => item.id === def.circleId);
          if (!circle) return { position: null, error: 'Окружность, на которой стояла точка, удалена' };
          const corners: V3[] = [];
          for (const ref of circle.refs) {
            const found = dependency(ref);
            if ('error' in found) return { position: null, error: found.error };
            corners.push(found.position);
          }
          const a = dependency(def.a);
          const b = dependency(def.b);
          if ('error' in a) return { position: null, error: a.error };
          if ('error' in b) return { position: null, error: b.error };
          const geometry = circleGeometry(circle, corners);
          if (typeof geometry === 'string') return { position: null, error: geometry };
          const outcome = intersectLineCircle(geometry, a.position, b.position);
          if (!outcome.ok) return { position: null, error: outcome.reason };
          const intersection = outcome.intersections.find((item) => item.branch === def.branch);
          return intersection ? { position: intersection.position, error: null }
            : { position: null, error: def.branch === 'second' ? 'Второй точки пересечения прямой с окружностью нет' : 'Прямая не пересекает окружность' };
        }
        case 'on-circle': {
          const circle = scene.circles.find((item) => item.id === def.circleId);
          if (!circle) return { position: null, error: 'Окружность, на которой стояла точка, удалена' };
          const corners: V3[] = [];
          for (const ref of circle.refs) {
            const found = dependency(ref);
            if ('error' in found) return { position: null, error: found.error };
            corners.push(found.position);
          }
          const frame = circlePointFrame(circle, corners);
          if (typeof frame === 'string') return { position: null, error: frame };
          const position = pointOnCircle(frame, def);
          return typeof position === 'string' ? { position: null, error: position } : { position, error: null };
        }
        case 'on-face': {
          if (def.refs.length < 3) return { position: null, error: 'Для точки на грани нужны три вершины' };
          // Базис — два ребра, выходящие из первой вершины грани; ровно так же
          // раскладывает щелчок мышью faceParameters в model/onFace.ts.
          const base: V3[] = [];
          for (const refId of [def.refs[0], def.refs[1], def.refs[def.refs.length - 1]]) {
            const r = dependency(refId);
            if ('error' in r) return { position: null, error: r.error };
            base.push(r.position);
          }
          const [p0, p1, p2] = base;
          const legA = vSub(p1, p0);
          const legB = vSub(p2, p0);
          if (vIsZero(vCross(legA, legB))) {
            return { position: null, error: 'Грань вырождена: рёбра базиса лежат на одной прямой' };
          }
          const u = parseExact(def.u);
          const v = parseExact(def.v);
          return { position: vAdd(p0, vAdd(vScale(legA, u), vScale(legB, v))), error: null };
        }
        case 'on-line': {
          const a = dependency(def.a);
          const b = dependency(def.b);
          if ('error' in a) return { position: null, error: a.error };
          if ('error' in b) return { position: null, error: b.error };
          const direction = vSub(b.position, a.position);
          if (vIsZero(direction)) return { position: null, error: 'Концы прямой совпадают' };
          const t = parseExact(def.t);
          return { position: vAdd(a.position, vScale(direction, t)), error: null };
        }
        case 'on-body':
        case 'rim-angle':
        case 'sphere-angle':
        case 'side-angle': {
          const geometry = bodyGeometryOf(def.bodyId);
          if (typeof geometry === 'string') return { position: null, error: geometry };
          const position = bodySurfacePoint(geometry, def);
          return typeof position === 'string'
            ? { position: null, error: position }
            : { position, error: null };
        }
        case 'cross-lines': {
          const ends = [def.a, ...(def.b === undefined ? def.along : [def.b]), def.c, def.d].map(dependency);
          for (const end of ends) if ('error' in end) return { position: null, error: end.error };
          const positions = ends.map((end) => (end as { position: V3 }).position);
          const [p1, p3, p4] = [positions[0], positions[positions.length - 2], positions[positions.length - 1]];
          const first = lineThrough(def, positions, nameOf);
          if (typeof first === 'string') return { position: null, error: first };
          const result = crossLines(p1, first, p3, vSub(p4, p3));
          if (!result.ok) {
            return { position: null, error: `Пересечения нет: ${crossFailureText(result.why)}` };
          }
          return { position: result.at, error: null };
        }
        case 'cross-plane': {
          const read = definitionPlane(def);
          if (typeof read === 'string') return { position: null, error: read };
          const line = [def.a, ...(def.b === undefined ? def.along : [def.b])].map(dependency);
          for (const end of line) if ('error' in end) return { position: null, error: end.error };
          const linePositions = line.map((end) => (end as { position: V3 }).position);
          const p1 = linePositions[0];
          const direction = lineThrough(def, linePositions, nameOf);
          if (typeof direction === 'string') return { position: null, error: direction };

          const resolvedPlane = resolvePlaneDef(read, dependency, nameOf, planeNames(scene));
          if (!resolvedPlane.ok) return { position: null, error: resolvedPlane.reason };
          const through = resolvedPlane.plane;
          const plane = def.shift === undefined ? through : movedPlane(through, def.shift);
          if (typeof plane === 'string') return { position: null, error: plane };

          const result = crossPlane(p1, direction, plane);
          if (!result.ok) {
            return { position: null, error: `Пересечения нет: ${crossFailureText(result.why)}` };
          }
          return { position: result.at, error: null };
        }
        case 'foot-plane':
        case 'reflect-plane': {
          const from = dependency(def.point);
          if ('error' in from) return { position: null, error: from.error };
          const read = definitionPlane(def);
          if (typeof read === 'string') return { position: null, error: read };
          const resolvedPlane = resolvePlaneDef(read, dependency, nameOf, planeNames(scene));
          if (!resolvedPlane.ok) return { position: null, error: resolvedPlane.reason };
          const plane = resolvedPlane.plane;
          const foot = footOnPlane(from.position, plane);
          if (!foot) return { position: null, error: 'Точное значение проекции не выражается' };
          // Симметрия — та же проекция, продолженная на столько же за плоскость.
          const position = def.kind === 'foot-plane'
            ? foot
            : vSub(vAdd(foot, foot), from.position);
          return { position, error: null };
        }
        case 'foot-line': {
          const from = dependency(def.point);
          const a = dependency(def.a);
          const b = dependency(def.b);
          if ('error' in from) return { position: null, error: from.error };
          if ('error' in a) return { position: null, error: a.error };
          if ('error' in b) return { position: null, error: b.error };
          const foot = footOnLine(from.position, a.position, b.position);
          if (!foot) {
            return { position: null, error: 'Проекции нет: прямая вырождена или значение не выражается' };
          }
          return { position: foot, error: null };
        }
        case 'reflect-point': {
          const from = dependency(def.point);
          const center = dependency(def.center);
          if ('error' in from) return { position: null, error: from.error };
          if ('error' in center) return { position: null, error: center.error };
          return {
            position: vSub(vAdd(center.position, center.position), from.position),
            error: null,
          };
        }
      }
    } catch (error) {
      return { position: null, error: error instanceof Error ? error.message : 'Ошибка вычисления' };
    }
  }

  const points: ResolvedPoint[] = scene.points.map((p) => {
    const r = resolve(p.id);
    return { id: p.id, name: p.name, role: p.role, position: r.position, error: r.error };
  });

  const resolvedById = new Map(points.map((p) => [p.id, p]));
  const valid = points.filter((p): p is ResolvedPoint & { position: V3 } => p.position !== null);
  const errors = points
    .filter((p) => p.error !== null)
    .map((p) => ({ pointId: p.id, name: p.name, message: p.error as string }));

  return { points, byId: resolvedById, valid, errors };
}

export function findPoint(scene: Scene, id: string): ScenePoint | undefined {
  return scene.points.find((p) => p.id === id);
}

/**
 * Точка сцены, стоящая ровно там же, куда встало бы это определение.
 *
 * Сравниваются положения, а не записи: «центр ABCD», «на грани ABCD, u = v = 1/2»
 * и «координаты (2; 2; 0)» — три разные записи одного места, и без такой проверки
 * они сосуществовали бы тремя точками в одной точке. Сравнение точное (vEq),
 * приближение здесь ни при чём.
 *
 * Определение вычисляется как временная точка сцены, то есть тем же кодом, что и
 * всё остальное, — иначе появился бы второй способ считать координаты.
 */
export function findPointAt(scene: Scene, def: PointDef): ScenePoint | null {
  // Решётка не проходит через `idFromName`, поэтому такой id не может принадлежать точке сцены.
  const probeId = '#probe';
  const probe: ScenePoint = { id: probeId, name: '?', role: 'aux', def };
  const resolved = resolveScene({ ...scene, points: [...scene.points, probe] });

  const target = resolved.byId.get(probeId)?.position;
  if (!target) return null;
  for (const point of scene.points) {
    const at = resolved.byId.get(point.id)?.position;
    if (at && vEq(at, target)) return point;
  }
  return null;
}

/**
 * Точка, построенная именно этим определением.
 *
 * Кнопка построения спрашивает об этом, чтобы не плодить дубликат, а предложить
 * убрать уже построенное — как и кнопка окружности грани. Совпадение по месту здесь не
 * годится: точка на грани может случайно встать в центр, но центром грани от этого не
 * станет, и убирать её кнопкой центра было бы подлогом. Для места есть `findPointAt`.
 */
export function findPointByDefinition(scene: Scene, def: PointDef): ScenePoint | null {
  return scene.points.find((point) => sameDefinition(point.def, def)) ?? null;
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

/**
 * Добавление отрезка без дублей (порядок концов не важен).
 *
 * Рёбра многогранника приходят снаружи: сцена сама их не знает, они выводятся из
 * вершин. Провести отрезок по ребру нельзя — он уже нарисован как ребро.
 */
export function withSegment(
  scene: Scene,
  edges: ReadonlySet<string>,
  a: string,
  b: string,
  kind: Segment['kind'] = 'drawn',
  /**
   * The look a newly drawn line is born with.
   *
   * Only a new line takes it: a line that already stands keeps what the teacher gave it,
   * for the same reason its origin is fixed above. Today one caller uses it — the sides
   * of a section are born in the section's own colour, so that one object is one colour
   * on the drawing (D-092).
   */
  style?: Pick<Segment, 'color' | 'bold'>,
): Scene {
  if (a === b) return scene;
  if (edges.has(canonicalEdgeKey(a, b))) return scene;
  const exists = scene.segments.find((s) => (s.a === a && s.b === b) || (s.a === b && s.b === a));
  // Происхождение существующей линии неизменно: повторное проведение ребра не
  // превращает его в пользовательское построение и наоборот.
  if (exists) return scene;
  const segment: Segment = {
    id: segmentId(a, b),
    a,
    b,
    kind,
    ...(style?.color === undefined ? {} : { color: style.color }),
    ...(style?.bold === true ? { bold: true } : {}),
  };
  return { ...scene, segments: [...scene.segments, segment] };
}

/**
 * Continuing a line past its ends, as the drawn line stores it.
 *
 * A vector ends at its arrowhead and goes no further, so switching the continuation on
 * takes the arrow off. The rule is written once and is read by the «Продолжить прямую»
 * action and by the construction that continues both lines to build their intersection —
 * two surfaces of one operation, not two operations (D-072).
 */
export function extendedSegment(segment: Segment): Segment {
  return { ...segment, extend: true, arrow: false };
}

/** The same rule for the hull's own line, whose arrow is stored as the end it stands on. */
export function extendedEdgeStyle(style: EdgeStyleOverride): EdgeStyleOverride {
  const { arrowTo: _arrowTo, ...rest } = style;
  return { ...rest, extend: true };
}

/** Удаление точки вместе с отрезками и производными точками, которые на неё ссылались. */
export function withoutPoint(scene: Scene, id: string): Scene {
  const dependants = new Set<string>([id]);
  const removedBodies = new Set<string>();
  const removedCircles = new Set<string>();
  let grown = true;
  while (grown) {
    grown = false;
    for (const body of scene.bodies) {
      if (removedBodies.has(body.id)) continue;
      if (bodyRefs(body).some((ref) => dependants.has(ref))) {
        removedBodies.add(body.id);
        grown = true;
      }
    }
    for (const circle of scene.circles) {
      if (!removedCircles.has(circle.id) && circle.refs.some((ref) => dependants.has(ref))) {
        removedCircles.add(circle.id);
        grown = true;
      }
    }
    for (const p of scene.points) {
      if (dependants.has(p.id)) continue;
      const refs = definitionRefs(p.def);
      const standsOn = definitionBodyId(p.def);
      const onCircle = definitionCircleId(p.def);
      if ((onCircle !== null && removedCircles.has(onCircle)) || refs.some((ref) => dependants.has(ref)) ||
        (standsOn !== null && removedBodies.has(standsOn))) {
        dependants.add(p.id);
        grown = true;
      }
    }
  }
  return {
    ...scene,
    points: scene.points.filter((p) => !dependants.has(p.id)),
    segments: scene.segments.filter((s) => !dependants.has(s.a) && !dependants.has(s.b)),
    circles: scene.circles.filter((circle) => circle.refs.every((ref) => !dependants.has(ref))),
    // A polyhedron on chosen points is those points: without one of them it is another set,
    // not the same object with a corner missing (D-039), so it goes with the point.
    polyhedra: scene.polyhedra.filter((polyhedron) => polyhedron.refs.every((ref) => !dependants.has(ref))),
    // A section is its cutting plane, and the plane is its construction: take one of its
    // points away and there is no plane left to recompute the polygon from (D-092).
    sections: scene.sections.filter((section) => section.plane.every((ref) => !dependants.has(ref))),
    bodies: scene.bodies.filter((body) => !removedBodies.has(body.id)),
    edgeStyles: scene.edgeStyles.filter((style) => style.key.split('|').every((endpoint) => !dependants.has(endpoint))),
    faceStyles: scene.faceStyles.filter((style) => style.key.split('|').every((corner) => !dependants.has(corner))),
  };
}

/**
 * The direction of the first line of a `cross-lines` / `cross-plane` definition, given the
 * positions of its point ids in `definitionRefs` order: `b − a`, or `along[1] − along[0]` for
 * a line «through a, parallel to `along`», which refuses when the two ends coincide.
 */
function lineThrough(
  def: { a: string; b?: string; along?: [string, string] },
  positions: readonly V3[],
  nameOf: (id: string) => string,
): V3 | string {
  const [from, second, third] = positions;
  if (def.b !== undefined) return vSub(second, from);
  const direction = vSub(third, second);
  return vIsZero(direction)
    ? `Точки ${nameOf(def.along?.[0] ?? '')} и ${nameOf(def.along?.[1] ?? '')} совпадают: направление не задано`
    : direction;
}

/**
 * Что исчезнет вместе с этим объектом, словами.
 *
 * Удаление тянет за собой то, что на нём держалось: середина исчезает вслед за концом
 * отрезка, окружность — вслед за вершиной грани, точка на поверхности — вслед за телом.
 * Молча этого делать нельзя: пропажу легко не заметить, а заметив — не понять, что
 * случилось. Считается тем же кодом, который потом и удаляет, поэтому список не может
 * разойтись с делом.
 */
export function describeRemoval(scene: Scene, after: Scene, removedId: string): string | null {
  const gonePoints = scene.points
    .filter((point) => point.id !== removedId && !after.points.some((kept) => kept.id === point.id))
    .map((point) => displayName(point.name));
  const parts: string[] = [];
  if (gonePoints.length > 0) {
    parts.push(`${gonePoints.length === 1 ? 'точка' : 'точки'} ${gonePoints.join(', ')}`);
  }
  const segments = scene.segments.length - after.segments.length;
  if (segments > 0) parts.push(`${segments} ${segments === 1 ? 'отрезок' : 'отрезка/ов'}`);
  const circles = scene.circles.filter((circle) => circle.id !== removedId
    && !after.circles.some((kept) => kept.id === circle.id)).length;
  if (circles > 0) parts.push(`${circles === 1 ? 'окружность' : `окружностей: ${circles}`}`);
  // A section is named rather than counted: «сечение MNK» is the only way the teacher
  // can tell which of two cuts is about to go.
  for (const section of scene.sections) {
    if (section.id === removedId || after.sections.some((kept) => kept.id === section.id)) continue;
    parts.push(describeSection(scene, section));
  }
  // A polyhedron on points is named for the same reason: «многогранник MNKPQR» tells which
  // of two is about to go, a count would not.
  for (const polyhedron of scene.polyhedra) {
    if (polyhedron.id === removedId || after.polyhedra.some((kept) => kept.id === polyhedron.id)) continue;
    parts.push(describePolyhedron(scene, polyhedron));
  }
  const bodies = scene.bodies.filter((body) => !after.bodies.some((kept) => kept.id === body.id));
  for (const body of bodies) parts.push(bodyWord(body.kind));
  return parts.length > 0 ? parts.join(', ') : null;
}

export function definitionRefs(def: PointDef): string[] {
  switch (def.kind) {
    case 'coords':
      return [];
    case 'midpoint':
      return [def.a, def.b];
    case 'ratio':
      return [def.a, def.b];
    case 'polyhedron-center':
      return def.refs;
    case 'face-center':
    case 'face-incenter':
    case 'face-common-circle-center':
    case 'face-circumcenter':
      return def.refs;
    case 'on-face':
      return def.refs;
    case 'on-line':
      return [def.a, def.b];
    case 'on-circle':
    case 'on-body':
      return [];
    case 'cross-circle':
      return [def.a, def.b];
    case 'cross-lines':
      return [def.a, ...(def.b === undefined ? def.along : [def.b]), def.c, def.d];
    case 'cross-plane':
      return [def.a, ...(def.b === undefined ? def.along : [def.b]), ...def.refs];
    case 'foot-plane':
    case 'reflect-plane':
      return [def.point, ...def.refs];
    case 'foot-line':
      return [def.point, def.a, def.b];
    case 'reflect-point':
      return [def.point, def.center];
    case 'rim-angle':
    case 'sphere-angle':
    case 'side-angle':
      // A surface point depends on the solid itself; see `definitionBodyId`.
      return [];
  }
}

/**
 * The same definition with every point reference passed through `map`.
 *
 * Body and circle ids are not point references and stay as written. The `never` default
 * makes a new definition kind fail to compile until it says which of its fields are points.
 */
export function mapDefinitionRefs(def: PointDef, map: (ref: string) => string): PointDef {
  switch (def.kind) {
    case 'coords':
    case 'on-circle':
    case 'on-body':
    case 'rim-angle':
    case 'sphere-angle':
    case 'side-angle':
      return def;
    case 'midpoint':
    case 'ratio':
    case 'on-line':
      return { ...def, a: map(def.a), b: map(def.b) };
    case 'polyhedron-center':
    case 'face-center':
    case 'face-incenter':
    case 'face-common-circle-center':
    case 'face-circumcenter':
    case 'on-face':
      return { ...def, refs: def.refs.map(map) };
    case 'cross-circle':
      return { ...def, a: map(def.a), b: map(def.b) };
    case 'cross-lines':
      return def.b === undefined
        ? { ...def, a: map(def.a), along: [map(def.along[0]), map(def.along[1])], c: map(def.c), d: map(def.d) }
        : { ...def, a: map(def.a), b: map(def.b), c: map(def.c), d: map(def.d) };
    case 'cross-plane':
      return def.b === undefined
        ? { ...def, a: map(def.a), along: [map(def.along[0]), map(def.along[1])], refs: def.refs.map(map) }
        : { ...def, a: map(def.a), b: map(def.b), refs: def.refs.map(map) };
    case 'foot-plane':
    case 'reflect-plane':
      return { ...def, point: map(def.point), refs: def.refs.map(map) };
    case 'foot-line':
      return { ...def, point: map(def.point), a: map(def.a), b: map(def.b) };
    case 'reflect-point':
      return { ...def, point: map(def.point), center: map(def.center) };
    default: {
      const unhandled: never = def;
      return unhandled;
    }
  }
}

/** The authored face circle without which this point does not exist. */
export function definitionCircleId(def: PointDef): string | null {
  return def.kind === 'on-circle' || def.kind === 'cross-circle' ? def.circleId : null;
}

/**
 * The round solid without which this point does not exist.
 *
 * A surface point has no point reference to expose through `definitionRefs`; its
 * dependency is the stable `bodyId`. Keeping that rule here lets template rebuilding,
 * deletion, persistence, and dependency previews cover every surface definition. The
 * former hand-written `on-body` check left a `rim-angle` point orphaned.
 */
export function definitionBodyId(def: PointDef): string | null {
  switch (def.kind) {
    case 'on-body':
    case 'rim-angle':
    case 'sphere-angle':
    case 'side-angle':
      return def.bodyId;
    case 'cross-circle':
    case 'on-circle':
    case 'coords':
    case 'midpoint':
    case 'ratio':
    case 'polyhedron-center':
    case 'face-center':
    case 'face-incenter':
    case 'face-common-circle-center':
    case 'face-circumcenter':
    case 'on-face':
    case 'on-line':
    case 'cross-lines':
    case 'cross-plane':
    case 'foot-plane':
    case 'foot-line':
    case 'reflect-point':
    case 'reflect-plane':
      return null;
  }
}

/**
 * Одно ли это построение — чтобы у одного объекта не заводилось двух записей.
 *
 * The question is identity, not position: `findPointAt` answers «is that place taken», and
 * these two are deliberately different — a point on a face may happen to stand in the centre
 * without being the centre of the face. So this compares what the definitions say, and it
 * has to see through the one thing a definition writes down that its object does not have:
 * an order.
 *
 * A line has no direction here — the projection onto CA is the projection onto AC — and a
 * face has no starting corner. Wherever a reference order carries no meaning it is compared
 * as the object it stands for: an unordered pair (`samePair`), an unordered pair of pairs
 * for two crossing lines, a traversal of the same cycle for a face or a plane (`sameCycle`).
 * Where the order does mean something it is kept: a ratio is counted from an end and turns
 * over only as a whole, a point on a line is a vector equation along one, a face point
 * measures u and v along the two edges leaving the first corner, and a reflection is of one
 * point about another and not the other way round.
 *
 * Numbers stay text, compared as text: `1/2` and `0.5` are two records here, as they are
 * everywhere else in the document. So a ratio counted the other way round is recognized —
 * «AC, 1 : 2» is «CA, 2 : 1», the same two words swapped — while a point on a line written
 * with `1 − t` is not, because that would take arithmetic this predicate deliberately avoids.
 */
export function sameDefinition(a: PointDef, b: PointDef): boolean {
  switch (a.kind) {
    case 'coords':
      return b.kind === 'coords' && a.x === b.x && a.y === b.y && a.z === b.z;
    case 'midpoint':
      return b.kind === 'midpoint' && samePair(a.a, a.b, b.a, b.b);
    case 'ratio':
      // Directed, and the direction survives the swap: the ends and the two parts of the
      // ratio turn over together, so «AC, 1 : 2» meets «CA, 2 : 1» and never «CA, 1 : 2».
      return b.kind === 'ratio'
        && ((a.a === b.a && a.b === b.b && a.m === b.m && a.n === b.n)
          || (a.a === b.b && a.b === b.a && a.m === b.n && a.n === b.m));
    case 'polyhedron-center':
      // Its refs are the vertices of the whole body, not a traversal of anything: the centre
      // is read off their positions, so the same vertices in any order name the same centre.
      return b.kind === 'polyhedron-center' && a.definition === b.definition && sameSet(a.refs, b.refs);
    case 'face-center':
      return b.kind === 'face-center' && a.definition === b.definition && sameCycle(a.refs, b.refs);
    case 'face-incenter':
    case 'face-common-circle-center':
    case 'face-circumcenter':
      return b.kind === a.kind && sameCycle(a.refs, b.refs);
    case 'on-face':
      // The one definition whose face keeps its traversal: u runs along the edge from the
      // first corner to the second and v to the last, so a rotated face is a different pair
      // of edges and the same u and v then mean another place.
      return b.kind === 'on-face' && a.u === b.u && a.v === b.v && sameRefs(a.refs, b.refs);
    case 'on-line':
      return b.kind === 'on-line' && a.a === b.a && a.b === b.b && a.t === b.t;
    case 'cross-circle':
      return b.kind === 'cross-circle' && a.circleId === b.circleId && a.a === b.a && a.b === b.b && a.branch === b.branch;
    case 'on-circle':
      return b.kind === 'on-circle' && a.circleId === b.circleId && a.chart === b.chart && a.u === b.u;
    case 'on-body':
      return b.kind === 'on-body' && a.bodyId === b.bodyId && a.surface === b.surface &&
        a.chart === b.chart && a.u === b.u && a.v === b.v && a.t === b.t;
    case 'cross-lines':
      // Neither line is directed and neither of them is the first: AB×CD, BA×CD and CD×AB
      // are one and the same crossing, and two lines meet in at most one point anyway.
      if (a.b === undefined) {
        // Through A parallel to `along`: the first line is not the line A alone, so the
        // crossing is the same only with the same A, the same direction and the same second line.
        return b.kind === 'cross-lines' && b.b === undefined && a.a === b.a
          && samePair(a.along[0], a.along[1], b.along[0], b.along[1]) && samePair(a.c, a.d, b.c, b.d);
      }
      return b.kind === 'cross-lines' && b.b !== undefined
        && ((samePair(a.a, a.b, b.a, b.b) && samePair(a.c, a.d, b.c, b.d))
          || (samePair(a.a, a.b, b.c, b.d) && samePair(a.c, a.d, b.a, b.b)));
    case 'cross-plane':
      // A moved plane is another plane: the same edge against it is another point.
      if (b.kind !== 'cross-plane' || !samePlaneOf(a, b) || !sameShare(a.shift, b.shift)) return false;
      return a.b === undefined
        ? b.b === undefined && a.a === b.a && samePair(a.along[0], a.along[1], b.along[0], b.along[1])
        : b.b !== undefined && samePair(a.a, a.b, b.a, b.b);
    case 'foot-plane':
    case 'reflect-plane':
      return b.kind === a.kind && a.point === b.point && samePlaneOf(a, b);
    case 'foot-line':
      return b.kind === 'foot-line' && a.point === b.point && samePair(a.a, a.b, b.a, b.b);
    case 'reflect-point':
      // Directed and not symmetric at all: the mirror image of P about C is not the mirror
      // image of C about P, and swapping the two names another point entirely.
      return b.kind === 'reflect-point' && a.point === b.point && a.center === b.center;
    case 'rim-angle':
      return b.kind === 'rim-angle' && a.bodyId === b.bodyId && a.cap === b.cap && a.angle === b.angle;
    case 'sphere-angle':
      return b.kind === 'sphere-angle' && a.bodyId === b.bodyId
        && a.latitude === b.latitude && a.longitude === b.longitude;
    case 'side-angle':
      return b.kind === 'side-angle' && a.bodyId === b.bodyId && a.angle === b.angle && a.t === b.t;
  }
}

/**
 * The same plane in two definitions: a face cycle walked any way (`sameCycle`) when neither
 * carries a form, the plane's own identity (`samePlaneRef`) when both carry the same one, and
 * never a plane given by points against one given by parallelism — those are two assertions
 * even where they happen to fix one plane (D-097).
 */
function samePlaneOf(a: { refs: readonly string[]; form?: PlaneForm }, b: { refs: readonly string[]; form?: PlaneForm }): boolean {
  if (a.form !== b.form) return false;
  return a.form === undefined ? sameCycle(a.refs, b.refs) : samePlaneRef(definitionPlaneRef(a), definitionPlaneRef(b));
}

/** A stored centre assertion that guarantees this circle's centre whenever it resolves. */
export function faceCircleCenterDefSupports(def: PointDef, circle: SceneCircle): boolean {
  if (def.kind !== 'face-incenter' && def.kind !== 'face-circumcenter' && def.kind !== 'face-common-circle-center') return false;
  return sameCycle(def.refs, circle.refs) && (def.kind === 'face-common-circle-center'
    || (circle.kind === 'face-incircle' ? def.kind === 'face-incenter' : def.kind === 'face-circumcenter'));
}

function sameRefs(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((ref, index) => ref === b[index]);
}

/** The same two ends, whichever way round a definition happened to store them. */
function samePair(a: string, b: string, c: string, d: string): boolean {
  return (a === c && b === d) || (a === d && b === c);
}

/** The same vertices, in whatever order they were collected. */
function sameSet(a: readonly string[], b: readonly string[]): boolean {
  if (a.length !== b.length) return false;
  const seen = new Set(b);
  return a.every((ref) => seen.has(ref));
}

/**
 * The same face walked from any corner, in either direction.
 *
 * A face reaches a definition in the winding of whoever found it, and that winding is not
 * part of the object: ABCD, BCDA and DCBA are one face, one plane and one centre. This is
 * the structural half of what `faceRefsForDisplay` does for names — the same cycle, without
 * asking the scene which of its traversals is the one to read aloud.
 */
function sameCycle(a: readonly string[], b: readonly string[]): boolean {
  if (a.length !== b.length) return false;
  if (a.length === 0) return true;
  for (const direction of [b, [...b].reverse()]) {
    for (let start = 0; start < direction.length; start += 1) {
      if (a.every((ref, index) => ref === direction[(start + index) % direction.length])) return true;
    }
  }
  return false;
}

export function edgeName(scene: Scene, a: string, b: string): string {
  return `${pointName(scene, a)}${pointName(scene, b)}`;
}

/**
 * «ребре» или «отрезке» — ребром называем только то, что и правда ребро многогранника.
 * Диагональ грани, диагональ куба и любой проведённый отрезок ребром звать нельзя.
 * Список рёбер приходит снаружи: его знает геометрия фигуры, а не сцена.
 */
export function lineWord(scene: Scene, edges: ReadonlySet<string>, a: string, b: string): string {
  if (edges.has(canonicalEdgeKey(a, b))) return 'ребре';
  const segment = scene.segments.find(
    (s) => (s.a === a && s.b === b) || (s.a === b && s.b === a),
  );
  return segment?.kind === 'edge' ? 'ребре' : 'отрезке';
}

/**
 * Два ребра базиса грани: вдоль каких именно отрезков отсчитываются u и v.
 * Первое — от первой вершины ко второй, второе — от первой к последней; ровно тот же
 * базис, что берёт вычисление точки и разбор щелчка мышью.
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
  if (refs.length < 2) return [...refs];
  // Ordering is over the stored name: the collator sorts «A₁» by rules of its own, and the
  // traversal a face is named by must not depend on how the name is drawn.
  const token = (id: string) => [storedPointName(scene, id), id] as const;
  const compare = (left: readonly string[], right: readonly string[]): number => {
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
  const candidates: string[][] = [];
  for (const direction of [[...refs], [...refs].reverse()]) {
    for (let start = 0; start < direction.length; start += 1) {
      candidates.push([...direction.slice(start), ...direction.slice(0, start)]);
    }
  }
  candidates.sort(compare);
  return candidates[0];
}

export function faceName(scene: Scene, refs: readonly string[]): string {
  return faceRefsForDisplay(scene, refs).map((ref) => pointName(scene, ref)).join('');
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

/** Re-express a stored face point in the two canonical display edges exactly. */
function onFaceForDisplay(
  scene: Scene,
  def: Extract<PointDef, { kind: 'on-face' }>,
): { refs: string[]; u: string | null; v: string | null } {
  const refs = faceRefsForDisplay(scene, def.refs);
  if (sameRefs(refs, def.refs)) return { refs, u: def.u, v: def.v };
  const resolved = resolveScene(scene);
  const source = def.refs.map((id) => resolved.byId.get(id)?.position ?? null);
  const target = refs.map((id) => resolved.byId.get(id)?.position ?? null);
  const u = tryParseExact(def.u);
  const v = tryParseExact(def.v);
  if (source.some((at) => at === null) || target.some((at) => at === null) || !u.ok || !v.ok) {
    return { refs, u: null, v: null };
  }
  const sourcePoints = source as V3[];
  const targetPoints = target as V3[];
  const at = vAdd(
    sourcePoints[0],
    vAdd(
      vScale(vSub(sourcePoints[1], sourcePoints[0]), u.value),
      vScale(vSub(sourcePoints[sourcePoints.length - 1], sourcePoints[0]), v.value),
    ),
  );
  const first = vSub(targetPoints[1], targetPoints[0]);
  const second = vSub(targetPoints[targetPoints.length - 1], targetPoints[0]);
  const offset = vSub(at, targetPoints[0]);
  const aa = vDot(first, first);
  const ab = vDot(first, second);
  const bb = vDot(second, second);
  const ta = vDot(offset, first);
  const tb = vDot(offset, second);
  const determinant = radSub(radMul(aa, bb), radMul(ab, ab));
  const shownU = radDiv(radSub(radMul(ta, bb), radMul(tb, ab)), determinant);
  const shownV = radDiv(radSub(radMul(aa, tb), radMul(ta, ab)), determinant);
  return {
    refs,
    u: shownU ? radToPlain(shownU) : null,
    v: shownV ? radToPlain(shownV) : null,
  };
}

/**
 * The plane of a point definition as it follows «плоскостью»: a face or three points by the
 * face traversal — «ABCD», as a statement and a solution name it — and a plane given by
 * parallelism in its bracketed field style, «(K, L ∥ CS)».
 */
function definitionPlaneName(scene: Scene, def: { refs: readonly string[]; form?: PlaneForm }): string {
  return def.form === undefined ? faceName(scene, def.refs) : describePlane(scene, definitionPlaneRef(def), 'field');
}

/**
 * The letters of the equation a point on a line is written as: «C», «Q» and «CA» of «CQ = 5/4·CA».
 *
 * The catalogue writes that equation inside a whole sentence, the inspector writes it around
 * a text field holding the coefficient, and the ghost under the cursor has no point to name
 * yet. All three read the letters here, so a row and the field one click away cannot end up
 * calling the same three things by different names.
 *
 * `subjectId` is the point the equation is about. Its name is the one thing the definition
 * itself does not carry, and writing a letter of our own there — the fixed `P` this used to
 * print — put a stranger into the sentence: the catalogue read «Q — на прямой AC, CP = 5/4·CA»
 * about the point it had just named Q. Nothing to name is answered with `null`, not with a
 * letter, and the sentence says where the point is without pretending to know what it is called.
 */
export function onLineEquationParts(
  scene: Scene,
  def: Extract<PointDef, { kind: 'on-line' }>,
  subjectId: string | null,
): { from: string; subject: string | null; vector: string } {
  const subject = subjectId === null ? null : findPoint(scene, subjectId);
  return {
    // The end the coefficient is counted from, and the vector it multiplies: both keep the
    // order the definition stores, because that order is the direction of the equation.
    from: pointName(scene, def.a),
    subject: subject ? displayName(subject.name) : null,
    vector: edgeName(scene, def.a, def.b),
  };
}

/**
 * A point's definition as one Russian sentence — the catalogue row, the inspector card and
 * the ghost label all read this one.
 *
 * `subjectId` is the point being described, for the one definition whose sentence has to
 * name it. It is optional because the ghost under the cursor describes a point that does not
 * exist yet; every surface that has a point passes its id, and none of them writes a letter
 * of its own.
 */
export function describeDefinition(
  scene: Scene,
  edges: ReadonlySet<string>,
  def: PointDef,
  subjectId: string | null = null,
): string {
  switch (def.kind) {
    case 'coords':
      return 'координаты';
    case 'midpoint':
      // A midpoint has no direction: the middle of CA is the middle of AC, so the line is
      // written the one way the figure names it.
      return `середина ${lineNameForDisplay(scene, def.a, def.b)}`;
    case 'ratio':
      // The line is named as the figure names it and the ratio keeps the end it is counted
      // from, spelled out as a word: «на отрезке AC, 1 : 2 от C» says the same as the stored
      // «CA, 1 : 2» and says it in the name the catalogue row above uses for the same line.
      return `на ${lineWord(scene, edges, def.a, def.b)} ${lineNameForDisplay(scene, def.a, def.b)}, ${def.m} : ${def.n} от ${pointName(scene, def.a)}`;
    case 'polyhedron-center':
      return def.definition === 'center-of-symmetry'
        ? 'центр симметрии многогранника'
        : 'общий центр правильного тетраэдра';
    case 'face-center':
      return `центр грани ${faceName(scene, def.refs)}`;
    case 'face-incenter':
      return `центр вписанной окружности грани ${faceName(scene, def.refs)}`;
    case 'face-common-circle-center':
      return `общий центр вписанной и описанной окружностей грани ${faceName(scene, def.refs)}`;
    case 'face-circumcenter':
      return `центр описанной окружности грани ${faceName(scene, def.refs)}`;
    case 'on-face': {
      const shown = onFaceForDisplay(scene, def);
      if (shown.u === null || shown.v === null) return `на грани ${faceName(scene, shown.refs)}`;
      const { along, across } = faceEdges(scene, shown.refs);
      return `на грани ${faceName(scene, shown.refs)}: ${shown.u} по ${along}, ${shown.v} по ${across}`;
    }
    case 'on-line': {
      // Which line the point is on is a name and takes the figure's; the equation after it
      // is a directed one — the point is measured from `def.a` along `def.a → def.b`, and t
      // may be negative — so the vector it multiplies keeps the ends in that order. «на
      // прямой AC, CQ = 1/3·CA» reads the line the way every other row does and still says
      // exactly where Q is; writing `·AC` there would put Q on the other side of C.
      const line = lineNameForDisplay(scene, def.a, def.b);
      const { from, subject, vector } = onLineEquationParts(scene, def, subjectId);
      // A ghost under the cursor has no name to put on the left of the equals sign, so the
      // same fact is stated the way the ratio row states it — the step, and the end it is
      // counted from — instead of borrowing a letter from a point that may well exist.
      return subject === null
        ? `на прямой ${line}, ${def.t}·${vector} от ${from}`
        : `на прямой ${line}, ${from}${subject} = ${def.t}·${vector}`;
    }
    case 'cross-circle': {
      const circle = scene.circles.find((item) => item.id === def.circleId);
      const which = circle ? `${circle.kind === 'face-incircle' ? 'вписанной' : 'описанной'} окружностью грани ${faceName(scene, circle.refs)}` : 'удалённой окружностью';
      return `пересечение прямой ${lineNameForDisplay(scene, def.a, def.b)} с ${which}`;
    }
    case 'on-circle': {
      const circle = scene.circles.find((item) => item.id === def.circleId);
      return circle ? `на ${circle.kind === 'face-incircle' ? 'вписанной' : 'описанной'} окружности грани ${faceName(scene, circle.refs)}` : 'на удалённой окружности';
    }
    case 'on-body': {
      const body = scene.bodies.find((item) => item.id === def.bodyId);
      const which = body ? bodyNameGenitive(scene, body) : 'удалённого тела';
      // Начало стереографической карты — это ровно полюс, и называть его «точкой на
      // сфере» значит скрыть от читателя решения то, что определение уже знает.
      if (def.surface === 'sphere' && def.u === '0' && def.v === '0') {
        return `${def.chart === 'negative' ? 'нижняя' : 'верхняя'} точка ${which}`;
      }
      // Точка круга, у которой u² + v² = 1, лежит не в основании, а на его окружности —
      // это разные вещи и в задаче, и в чертеже, и определение об этом уже знает.
      const onRim = (): boolean => {
        if (def.surface !== 'base' && def.surface !== 'top') return false;
        const u = parseRationalPart(def.u);
        const v = parseRationalPart(def.v);
        if (!u.ok || !v.ok) return false;
        return ratEq(ratAdd(ratMul(u.value, u.value), ratMul(v.value, v.value)), rat(1n));
      };
      const surface = def.surface === 'base'
        ? onRim() ? 'окружности нижнего основания' : 'нижнем основании'
        : def.surface === 'top'
          ? onRim() ? 'окружности верхнего основания' : 'верхнем основании'
          : def.surface === 'sphere'
            ? 'сфере'
            : 'боковой поверхности';
      return `на ${surface} ${which}`;
    }
    case 'cross-lines':
      return def.b === undefined
        ? `пересечение прямой через ${pointName(scene, def.a)} ∥ ${lineNameForDisplay(scene, ...def.along)} с прямой ${lineNameForDisplay(scene, def.c, def.d)}`
        : `пересечение ${lineNameForDisplay(scene, def.a, def.b)} и ${lineNameForDisplay(scene, def.c, def.d)}`;
    case 'cross-plane':
      // A corner of a moved section lies on a plane parallel to the one the letters name,
      // not on that plane: saying «с плоскостью MNK» of it would be false (D-013).
      if (def.b === undefined) {
        const along = lineNameForDisplay(scene, ...def.along);
        return planeShare(def.shift)?.n === 0n
          ? `проекция ${pointName(scene, def.a)} на плоскость ${definitionPlaneName(scene, def)} вдоль ${along}`
          : `проекция ${pointName(scene, def.a)} на плоскость, параллельную ${definitionPlaneName(scene, def)}, вдоль ${along}`;
      }
      return planeShare(def.shift)?.n === 0n
        ? `пересечение ${lineNameForDisplay(scene, def.a, def.b)} с плоскостью ${definitionPlaneName(scene, def)}`
        : `пересечение ${lineNameForDisplay(scene, def.a, def.b)} с плоскостью, параллельной ${definitionPlaneName(scene, def)}`;
    case 'foot-plane':
      return `проекция ${pointName(scene, def.point)} на плоскость ${definitionPlaneName(scene, def)}`;
    case 'reflect-plane':
      return `симметрична ${pointName(scene, def.point)} относительно плоскости ${definitionPlaneName(scene, def)}`;
    case 'foot-line':
      // The foot of a perpendicular is not tied to either end, so the line takes the
      // figure's name. It is «прямая» and not «ребро»: the foot is the one on the whole
      // line and can land outside the edge that was picked to fix it.
      return `проекция ${pointName(scene, def.point)} на прямую ${lineNameForDisplay(scene, def.a, def.b)}`;
    case 'reflect-point':
      return `симметрична ${pointName(scene, def.point)} относительно ${pointName(scene, def.center)}`;
    case 'rim-angle': {
      const body = scene.bodies.find((item) => item.id === def.bodyId);
      const cap = def.cap === 'top' ? 'верхнего' : 'нижнего';
      const which = body ? bodyNameGenitive(scene, body) : 'удалённого тела';
      return `на окружности ${cap} основания ${which}, угол ${def.angle}°`;
    }
    case 'sphere-angle': {
      const body = scene.bodies.find((item) => item.id === def.bodyId);
      const which = body ? bodyNameGenitive(scene, body) : 'удалённого тела';
      const latitude = parseRationalPart(def.latitude);
      if (!latitude.ok) return `на сфере ${which}`;
      // A pole is fixed by latitude alone; longitude has no value there.
      if (ratEq(latitude.value, rat(90n))) return `верхняя точка ${which}`;
      if (ratEq(latitude.value, rat(-90n))) return `нижняя точка ${which}`;
      const where = ratSign(latitude.value) === 0
        ? `на экваторе ${which}`
        : `на широте ${def.latitude}° ${which}`;
      return `${where}, ${longitudeWords(def.longitude)}`;
    }
    case 'side-angle': {
      const body = scene.bodies.find((item) => item.id === def.bodyId);
      const which = body ? bodyNameGenitive(scene, body) : 'удалённого тела';
      const share = parseRatioPart(def.t);
      const along = share.ok
        ? `, ${ratioWords(share.value)} по образующей от основания`
        : '';
      return `на боковой поверхности ${which}, угол ${def.angle}°${along}`;
    }
  }
}

/**
 * Longitude in a point description (D-083).
 *
 * The sphere has no distinguished meridian, so longitude is stated against the task's
 * coordinate frame. Four longitudes put the point in a coordinate plane; the others are
 * measured from the Ox axis.
 */
function longitudeWords(longitude: string): string {
  const parsed = parseRationalPart(longitude);
  if (!parsed.ok) return `долгота ${longitude}° от оси Ox`;
  const degrees = ((ratToNumber(parsed.value) % 360) + 360) % 360;
  if (degrees === 0 || degrees === 180) return 'в плоскости Oxz';
  if (degrees === 90 || degrees === 270) return 'в плоскости Oyz';
  return `долгота ${longitude}° от оси Ox`;
}

/**
 * Write a height share as the ratio a statement uses: `1 : 2`, not only `1/3`.
 * The ratio comes from the exact fraction, so a share of 1/7 remains 1 : 6.
 */
function ratioWords(t: Rat): string {
  const rest = t.d - t.n;
  const divisor = bigGcd(t.n, rest) || 1n;
  return `${t.n / divisor} : ${rest / divisor}`;
}

export function addPoint(scene: Scene, point: Omit<ScenePoint, 'id'>): { scene: Scene; id: string } {
  const id = allocateId(point.name, pointIdSet(scene));
  return { scene: { ...scene, points: [...scene.points, { ...point, id }] }, id };
}

export function updatePoint(scene: Scene, id: string, patch: Partial<ScenePoint>): Scene {
  return { ...scene, points: scene.points.map((p) => (p.id === id ? { ...p, ...patch } : p)) };
}

export function vertexIds(scene: Scene): string[] {
  return scene.points.filter((p) => p.role === 'vertex').map((p) => p.id);
}
