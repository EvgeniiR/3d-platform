/**
 * The sentences the model writes about its objects and definitions (localized through `tr`):
 * descriptions of sections, bodies, circles, removals and point definitions.
 */

import { describePolygon } from './polygons';
import { tr } from '../i18n/messages';
import { displayName, radToPlain, valueInContextPlain } from '../math/format';
import { tryParseExact } from '../math/parse';
import { RAD_ONE, radDiv, radIsOne, radMul, radNeg, radSign, radSub } from '../math/rad';
import { bigGcd, rat, ratAdd, ratEq, ratMul, ratSign, ratToNumber, type Rat } from '../math/rational';
import { type V3, vAdd, vDot, vScale, vSub } from '../math/vec3';
import { polyhedronKindLabel, type PolyhedronKind } from '../geometry/polyhedronKind';
import { bodyRelation, figureKind, type BodyHost } from './bodyRelations';
import { getTemplate } from './templates';
import { sceneRemoval, type SceneRemoval } from './removal';
import { plural } from '../i18n/plural';
import { axisLabel, coordinatePlaneLabel } from './coordinateFrame';
import {
  COORDINATE_PLANE_FORMS,
  coordinatePlaneOf,
  formatPlane,
  readPlaneRef,
  type PlaneDef,
  samePlaneRef,
  type PointPlaneRef,
} from './planeRef';
import {
  type BodyRadius,
  type InscriptionKind,
  type OffsetLength,
  type TriangleSupportPlane,
  type PointDef,
  type Scene,
  type SceneBody,
  type CircleDefinition,
  type SceneMark,
  type ScenePolyhedron,
  type SceneSection,
} from './types';
import { SPACE_TARGET, type TriangleCentre } from './types';
import {
  canonicalTrianglePoint,
  definitionPlaneRef,
  parseRationalPart,
  parseRatioPart,
  parseRatioParts,
  planeShare,
  sameRefs,
  sameSet,
} from './definitions';
import { resolveScene } from './resolveScene';
import { edgeName, faceEdges, faceName, faceRefsForDisplay, lineNameForDisplay, planeNames, pointName } from './sceneNames';
import { canonicalEdgeKey, findPoint, sectionPlaneRef } from './sceneObjects';

export function describeCircle(scene: Scene, circle: CircleDefinition): string {
  if (circle.kind === 'three-point') {
    return tr('окружность через точки {{0}}', [circle.refs.map((id) => pointName(scene, id)).join(', ')]);
  }
  if (circle.kind === 'center-radius') {
    const plane = scene.sections.find((section) => section.id === circle.planeId);
    const center = pointName(scene, circle.center);
    return plane
      ? tr('окружность с центром {{0}} в плоскости {{1}}', [center, sectionPlaneName(scene, plane)])
      : tr('окружность с центром {{0}}', [center]);
  }
  const face = faceName(scene, circle.refs);
  return tr('{{0}} окружность грани {{1}}', [circle.kind === 'face-incircle' ? tr('вписанная') : tr('описанная'), face]);
}

/**
 * «многогранник MNKPQR»: the points in the order the teacher chose them. The plane of a
 * section is named the same way — identity forgets the order, the words keep it.
 */
export function describePolyhedron(scene: Scene, polyhedron: Pick<ScenePolyhedron, 'refs'>, kind: PolyhedronKind | null = null): string {
  const letters = polyhedron.refs.map((ref) => pointName(scene, ref)).join('');
  if (kind && kind.code !== 'polyhedron') return `${polyhedronKindLabel(kind)} ${letters}`;
  return tr('многогранник {{0}}', [letters]);
}

const FEMININE_KINDS: ReadonlySet<PolyhedronKind['code']> = new Set([
  'regular-triangular-pyramid',
  'regular-pyramid',
  'pyramid',
  'regular-prism',
  'right-prism',
  'prism',
]);

/** The grammatical gender of the name `describePolyhedron` gives, for the sentences built around it. */
export function polyhedronKindGender(kind: Pick<PolyhedronKind, 'code'> | null): 'masculine' | 'feminine' {
  return kind && FEMININE_KINDS.has(kind.code) ? 'feminine' : 'masculine';
}

/**
 * A plane as words: «MNK», «(K, L ∥ SC)» in the `'field'` style of a task chip or of «с
 * плоскостью X», «через K и L ∥ SC» in the `'phrase'` a section's name is made of. The one
 * adapter from the scene to `formatPlane`; a record the parser would refuse is spelled by
 * its letters rather than hidden.
 */
export function describePlane(scene: Scene, ref: PointPlaneRef, style: 'field' | 'phrase' | 'statement', parallel?: string): string {
  const def = readPlaneRef(ref);
  if (typeof def === 'string') return ref.refs.map((id) => pointName(scene, id)).join('');
  const tangent = style === 'phrase' ? tangentContact(scene, def) : null;
  if (tangent !== null) {
    const noun = tangent.body.kind === 'sphere' ? tr('шару') : tangent.body.kind === 'cylinder' ? tr('цилиндру') : tr('конусу');
    return tr('через {{0}} касательно к {{1}}', [pointName(scene, tangent.point), noun]);
  }
  return formatPlane(def, planeNames(scene), style, parallel);
}

/**
 * The solid a plane touches and the point where it does, when it is the tangent plane the point inspector builds: a
 * sphere's is stored as the perpendicular to its radius, a cylinder's and a cone's as `tangent-generator`, and the
 * words for the three are the same.
 */
export function tangentContact(scene: Scene, def: PlaneDef): { body: SceneBody; point: string } | null {
  if (def.form === 'perpendicular-line') {
    const [from, to] = def.line;
    const sphere = scene.bodies.find((body) => body.kind === 'sphere' && body.center === from);
    return sphere && to === def.point ? { body: sphere, point: def.point } : null;
  }
  if (def.form !== 'tangent-generator') return null;
  // A cylinder's plane names its axis; a cone's names a generator from the apex and the centre of the base.
  const ends = new Set(def.along);
  const body = scene.bodies.find((candidate) =>
    candidate.kind === 'cylinder'
      ? ends.has(candidate.base) && ends.has(candidate.top)
      : candidate.kind === 'cone' && ends.has(candidate.apex) && def.toward === candidate.base,
  );
  return body ? { body, point: def.point } : null;
}

/**
 * The plane of a section as it follows «плоскостью»: the three letters in the order the
 * teacher named them, or the parallel construction in its field style — «плоскостью MNK»,
 * «плоскостью (K, L ∥ SC)».
 */
/**
 * What a plane in space is called on the drawing and in the lists: a coordinate plane by its textbook name
 * (Oxy, Oyz, Ozx) and any other plane by its letter. A display rule, the records hold codes (D-103); a
 * coordinate plane takes no letter, so the next free one is still α.
 */
export function spacePlaneLabel(section: Pick<SceneSection, 'plane' | 'form' | 'equation' | 'name'>): string | undefined {
  const frame = coordinatePlaneOf(sectionPlaneRef(section));
  return frame === null ? section.name : coordinatePlaneLabel(frame);
}

/** The name of the plane in space standing on this definition: a display rule, the records hold points (D-103). */
function spacePlaneLetter(scene: Scene, ref: PointPlaneRef, unshifted = false): string | null {
  const found = scene.sections.find(
    (section) =>
      section.target === SPACE_TARGET &&
      spacePlaneLabel(section) !== undefined &&
      (!unshifted || planeShare(section.shift)?.n === 0n) &&
      samePlaneRef(sectionPlaneRef(section), ref),
  );
  return found ? (spacePlaneLabel(found) ?? null) : null;
}

/** A plane by its letter when it has one, else by its construction. */
export function spacePlaneName(scene: Scene, ref: PointPlaneRef): string {
  return spacePlaneLetter(scene, ref) ?? describePlane(scene, ref, 'field');
}

export function sectionPlaneName(scene: Scene, section: Pick<SceneSection, 'plane' | 'form' | 'equation'>): string {
  const letter = spacePlaneLetter(scene, sectionPlaneRef(section));
  if (letter !== null) return letter;
  return section.form === undefined
    ? section.plane.map((id) => pointName(scene, id)).join('')
    : describePlane(scene, sectionPlaneRef(section), 'field');
}

/**
 * A readable description of a section — «сечение MNK», «сечение цилиндра MNK», «сечение через K и L ∥ SC».
 *
 * The letters go in the order in which the teacher named the points: the plane does not
 * depend on the order, but the spoken name does, and the class hears exactly what was said.
 *
 * The body is named when the section cuts it: one plane through a prism and through the
 * cylinder inscribed in it is two objects, and in the list they must differ. Without a body
 * it is the polyhedron, and there is nowhere to add "of the polyhedron": there is one in the scene.
 */
export function describeSection(
  scene: Scene,
  section: Pick<SceneSection, 'plane'> & Partial<Pick<SceneSection, 'target' | 'shift' | 'form' | 'equation' | 'name'>>,
  /**
   * The case the sentence around it needs. The head noun is the only word that declines —
   * the body stands in the genitive either way, and the letters do not decline at all — so
   * one parameter carries the whole difference between «выбрано сечение MNK» and «перейти
   * к сечению MNK», and no caller assembles the phrase for itself.
   */
  grammaticalCase: 'nominative' | 'dative' = 'nominative',
): string {
  if (section.target === SPACE_TARGET) {
    const head = grammaticalCase === 'dative' ? tr('плоскости') : tr('плоскость');
    return `${head} ${spacePlaneLabel(section) ?? sectionPlaneName(scene, section)}`;
  }
  const body = section.target === undefined ? null : scene.bodies.find((candidate) => candidate.id === section.target);
  const of = body ? `${sectionBodyOf(body.kind)} ` : '';
  const head = grammaticalCase === 'dative' ? tr('сечению') : tr('сечение');
  // A moved plane no longer passes through the points it was given by, and «сечение MNK» or
  // «сечение через K и L ∥ SC» would assert that it does (D-013). The definition still says
  // which plane it stays parallel to — that is the object's identity (D-039) — and the sign
  // says the rest without a clause whose closing comma every sentence around the name would
  // have to supply. A parallel construction is then written in its bracketed field style,
  // so the two signs cannot be read as one: «сечение ∥ (K, L ∥ SC)».
  const moved = planeShare(section.shift)?.n !== 0n;
  if (section.form !== undefined) {
    const ref = sectionPlaneRef(section);
    return moved ? `${head} ${of}∥ ${describePlane(scene, ref, 'field')}` : `${head} ${of}${describePlane(scene, ref, 'phrase')}`;
  }
  return `${head} ${of}${moved ? '∥ ' : ''}${section.plane.map((id) => pointName(scene, id)).join('')}`;
}

const BODY_WORD: Record<SceneBody['kind'], string> = {
  cylinder: tr('цилиндр'),
  cone: tr('конус'),
  frustum: tr('усечённый конус'),
  sphere: tr('шар'),
};

function sphereCenterText(scene: Scene, sphere: InscriptionKind, host: BodyHost): string {
  return sphere === 'inscribed'
    ? tr('центр шара, вписанного в {{0}}', [relationHostName(scene, host, 'accusative')])
    : tr('центр шара, описанного около {{0}}', [relationHostName(scene, host, 'genitive')]);
}

/** A readable description of a body — «конус с вершиной S и основанием в O, радиус r ABCD». */
export function describeBody(scene: Scene, body: SceneBody): string {
  if (body.color === 'water') return tr('жидкость');
  const related = describeRelatedBody(scene, body);
  if (related !== null) return related;
  const name = (id: string) => pointName(scene, id);
  const radius = describeRadius(scene, body.radius);
  if (body.kind === 'sphere') return tr('шар с центром {{0}}, радиус {{1}}', [name(body.center), radius]);
  if (body.kind === 'cylinder') {
    return tr('цилиндр с центрами оснований {{0}} и {{1}}, радиус {{2}}', [name(body.base), name(body.top), radius]);
  }
  if (body.kind === 'frustum') {
    return tr('усечённый конус с центрами оснований {{0}} и {{1}}, радиусы {{2}} и {{3}}', [
      name(body.base),
      name(body.top),
      radius,
      describeRadius(scene, body.topRadius),
    ]);
  }
  return tr('конус с вершиной {{0}} и центром основания {{1}}, радиус {{2}}', [name(body.apex), name(body.base), radius]);
}

/**
 * «шар с центром M, вписанный в куб ABCDA₁B₁C₁D₁»: the body named by its relation to its host, or
 * null when the geometry gives it none. The relation is read from the geometry each time
 * (`bodyRelation`), so the words are dropped the moment an edit makes them false.
 */
export function describeRelatedBody(scene: Scene, body: SceneBody): string | null {
  const found = bodyRelation(scene, body.id);
  if (found === null) return null;
  const name = (id: string) => pointName(scene, id);
  const relation =
    found.relation === 'inscribed'
      ? tr('вписанный в {{0}}', [relationHostName(scene, found.host, 'accusative')])
      : tr('описанный около {{0}}', [relationHostName(scene, found.host, 'genitive')]);
  if (body.kind === 'sphere') return tr('шар с центром {{0}}, {{1}}', [name(body.center), relation]);
  if (body.kind === 'cylinder') return tr('цилиндр {{0}}{{1}}, {{2}}', [name(body.base), name(body.top), relation]);
  if (body.kind === 'frustum') return tr('усечённый конус {{0}}{{1}}, {{2}}', [name(body.base), name(body.top), relation]);
  return tr('конус с вершиной {{0}}, {{1}}', [name(body.apex), relation]);
}

/**
 * A short name of the body in the genitive case — for descriptions where the body stands
 * inside a phrase.
 *
 * The full description is in the nominative and serves another purpose: it is the label of
 * an object in the list. Substituted into a sentence, it gave "on the circle of the lower
 * base цилиндр с основаниями O и O1, радиус 2", a text nobody would read aloud.
 */
function bodyNameGenitive(scene: Scene, body: SceneBody): string {
  const name = (id: string) => pointName(scene, id);
  if (body.kind === 'sphere') return tr('шара с центром {{0}}', [name(body.center)]);
  if (body.kind === 'cylinder') return tr('цилиндра {{0}}{{1}}', [name(body.base), name(body.top)]);
  if (body.kind === 'frustum') return tr('усечённого конуса {{0}}{{1}}', [name(body.base), name(body.top)]);
  return tr('конуса {{0}}{{1}}', [name(body.apex), name(body.base)]);
}

type HostCase = 'accusative' | 'genitive';

/**
 * How a host of an inscribed or circumscribed body is named in a sentence: «куб ABCDA₁B₁C₁D₁»
 * after «вписанный в», «правильной пирамиды ABCDS» after «описанный около». The figure is named by
 * its school kind and the letters of its vertices in scene order; a polyhedron on points by the
 * neutral word, never by its kind (a task of a kind may ask for it, D-012); a round body as the
 * list of bodies names it.
 */
function relationHostName(scene: Scene, host: BodyHost, hostCase: HostCase): string {
  const genitive = hostCase === 'genitive';
  const letters = (ids: readonly string[]) => ids.map((id) => pointName(scene, id)).join('');
  const polyhedron = (ids: readonly string[]) =>
    genitive ? tr('многогранника {{0}}', [letters(ids)]) : tr('многогранник {{0}}', [letters(ids)]);

  if (host.kind === 'polyhedron') {
    const found = scene.polyhedra.find((item) => item.id === host.id);
    return polyhedron(found?.refs ?? []);
  }
  if (host.kind === 'figure') {
    const vertices = scene.points.filter((point) => point.role === 'vertex').map((point) => point.id);
    const kind = figureKind(scene);
    return kind && kind.code !== 'polyhedron' ? `${polyhedronKindLabel(kind, hostCase)} ${letters(vertices)}` : polyhedron(vertices);
  }
  const body = scene.bodies.find((item) => item.id === host.id);
  if (!body) return genitive ? tr('удалённого тела') : tr('удалённое тело');
  if (genitive) return bodyNameGenitive(scene, body);
  const name = (id: string) => pointName(scene, id);
  if (body.kind === 'sphere') return tr('шар с центром {{0}}', [name(body.center)]);
  if (body.kind === 'cylinder') return tr('цилиндр {{0}}{{1}}', [name(body.base), name(body.top)]);
  if (body.kind === 'frustum') return tr('усечённый конус {{0}}{{1}}', [name(body.base), name(body.top)]);
  return tr('конус {{0}}{{1}}', [name(body.apex), name(body.base)]);
}

/** The same list in the genitive case: «толщина цилиндра», «поверхность шара». */
const BODY_WORD_OF: Record<SceneBody['kind'], string> = {
  cylinder: tr('цилиндра'),
  cone: tr('конуса'),
  frustum: tr('усечённого конуса'),
  sphere: tr('шара'),
};

export function bodyWord(kind: SceneBody['kind']): string {
  return BODY_WORD[kind];
}

/** The solid a section belongs to, as a section's name carries it: «сечение цилиндра MNK», “section of the cylinder MNK”. */
export function sectionBodyOf(kind: SceneBody['kind']): string {
  return tr('{{0}}', [bodyWordOf(kind)], undefined, 'section.of');
}

export function bodyWordOf(kind: SceneBody['kind']): string {
  return BODY_WORD_OF[kind];
}

export function describeRadius(scene: Scene, radius: BodyRadius): string {
  const face = (refs: readonly string[]) => faceName(scene, refs);
  switch (radius.kind) {
    case 'expr':
      return radius.value;
    case 'to-point':
      return `${pointName(scene, radius.from)}${pointName(scene, radius.to)}`;
    case 'to-plane':
      return tr('равен расстоянию от {{0}} до плоскости {{1}}', [pointName(scene, radius.from), face(radius.refs)]);
    case 'body-radius': {
      const host = scene.bodies.find((candidate) => candidate.id === radius.bodyId);
      if (!host) return tr('равен радиусу удалённого тела');
      return radius.factor === undefined
        ? tr('равен радиусу {{0}}', [bodyNameGenitive(scene, host)])
        : tr('равен радиусу {{1}}, умноженному на {{0}}', [radius.factor, bodyNameGenitive(scene, host)]);
    }
    case 'face-incircle':
      return tr('вписанной окружности грани {{0}}', [face(radius.refs)]);
    case 'face-circumcircle':
      return tr('описанной окружности грани {{0}}', [face(radius.refs)]);
  }
}

/** What to show instead of the title until the teacher enters one. */
export function sceneDisplayTitle(scene: Scene): string {
  if (scene.title.trim() !== '') return scene.title;
  const template = scene.template ? getTemplate(scene.template.id) : undefined;
  return template?.title ?? tr('Своя фигура');
}

/**
 * What a removal takes, in words: the same list for the question before the press and the
 * line after it (`src/model/removal.ts`).
 *
 * A point is named, a segment counted, a section or a polyhedron named by its letters, a solid
 * by its kind. A section is named rather than counted because «сечение MNK» is the only way
 * the teacher can tell which of two cuts is about to go; a polyhedron on points for the same
 * reason. `before` is the scene the removal was read from: letters are those of its points.
 */
export function describeSceneRemoval(before: Scene, removal: SceneRemoval): string | null {
  const parts: string[] = [];
  if (removal.points.length > 0) {
    const names = removal.points.map((point) => displayName(point.name)).join(', ');
    parts.push(`${removal.points.length === 1 ? tr('точка') : tr('точки')} ${names}`);
  }
  const segments = removal.segments.length;
  if (segments > 0) parts.push(`${segments} ${plural(segments, tr('отрезок'), tr('отрезка'), tr('отрезков'))}`);
  const circles = removal.circles.length;
  if (circles > 0) parts.push(circles === 1 ? tr('окружность') : tr('окружностей: {{0}}', [circles]));
  for (const section of removal.sections) parts.push(describeSection(before, section));
  for (const polygon of removal.polygons) parts.push(describePolygon(before, polygon));
  for (const polyhedron of removal.polyhedra) parts.push(describePolyhedron(before, polyhedron));
  for (const body of removal.bodies) parts.push(bodyWord(body.kind));
  for (const mark of removal.marks) parts.push(describeMark(before, mark));
  return parts.length > 0 ? parts.join(', ') : null;
}

/** What kind of mark it is, with its count of arcs, ticks or arrows: the second line of its row. */
export function markKindWord(mark: SceneMark): string {
  switch (mark.kind) {
    case 'angle':
      return tr('угол, дуг: {{0}}', [mark.arcs]);
    case 'right-angle':
      return tr('прямой угол');
    case 'equal':
      return tr('равные отрезки, штрихов: {{0}}', [mark.ticks]);
    case 'parallel':
      return tr('параллельные прямые, стрелок: {{0}}', [mark.arrows]);
  }
}

/** A mark in words: what it claims and about which points. */
export function describeMark(scene: Scene, mark: SceneMark): string {
  const name = (id: string) => pointName(scene, id);
  const lines = (mark as { lines: [string, string][] }).lines?.map(([a, b]) => `${name(a)}${name(b)}`).join(', ') ?? '';
  switch (mark.kind) {
    case 'angle':
      return tr('отметка угла {{0}}', [`${name(mark.a)}${name(mark.at)}${name(mark.b)}`]);
    case 'right-angle':
      return tr('отметка прямого угла {{0}}', [`${name(mark.a)}${name(mark.at)}${name(mark.b)}`]);
    case 'equal':
      return tr('отметка равных отрезков {{0}}', [lines]);
    case 'parallel':
      return tr('отметка параллельных прямых {{0}}', [lines]);
  }
}

/**
 * What will disappear together with this object, in words — for a caller that has nothing but
 * the two scenes. The reducers and dialogs go through `describeSceneRemoval` with the task
 * data added (`src/app/removal.ts`).
 */
export function describeRemoval(scene: Scene, after: Scene, removedId: string): string | null {
  return describeSceneRemoval(scene, sceneRemoval(scene, after, { targets: [removedId] }));
}

/**
 * "edge" or "segment" — we call something an edge only if it really is an edge of the
 * polyhedron. A face diagonal, a cube diagonal and any drawn segment must not be called an edge.
 * The list of edges comes from outside: the figure's geometry knows it, not the scene.
 */
function lineWord(scene: Scene, edges: ReadonlySet<string>, a: string, b: string): string {
  if (edges.has(canonicalEdgeKey(a, b))) return tr('ребре');
  const segment = scene.segments.find((s) => (s.a === a && s.b === b) || (s.a === b && s.b === a));
  return segment?.kind === 'edge' ? tr('ребре') : tr('отрезке');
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
function definitionPlaneName(scene: Scene, def: PointPlaneRef, statement: boolean): string {
  const ref = definitionPlaneRef(def);
  const letter = spacePlaneLetter(scene, ref, statement);
  if (!statement && letter !== null) return letter;
  if (def.form === undefined) {
    // The points define the plane. Its current drawing label helps the reader find it.
    const name = faceName(scene, def.refs);
    return letter === null ? name : `${name} (${letter})`;
  }
  // A frame plane is spoken as a phrase: «Oxy», «через A параллельно Oxy» (D-102).
  const frame = COORDINATE_PLANE_FORMS.includes(def.form as (typeof COORDINATE_PLANE_FORMS)[number]) || def.form === 'tangent-generator';
  return describePlane(scene, ref, frame ? 'phrase' : 'field');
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
  def: Extract<PointDef, { kind: 'on-line'; axis?: undefined }>,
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

function lineExtensionText(
  scene: Scene,
  def: Extract<PointDef, { kind: 'on-line'; axis?: undefined }>,
  line: string,
  subject: string,
): string | null {
  const parsed = tryParseExact(def.t);
  if (!parsed.ok) return null;
  try {
    // In A + t·(B − A), the excess beyond A is −t and the excess beyond B is t − 1.
    const beforeStart = radSign(parsed.value) < 0;
    const excess = beforeStart ? radNeg(parsed.value) : radSub(parsed.value, RAD_ONE);
    if (radSign(excess) <= 0) return null;
    const end = pointName(scene, beforeStart ? def.a : def.b);
    const length = radIsOne(excess) ? line : `${valueInContextPlain(radToPlain(excess), 'factor')}·${line}`;
    return tr('на продолжении отрезка {{0}} за точкой {{1}}, причём {{1}}{{2}} = {{3}}', [line, end, subject, length]);
  } catch {
    // The vector formula still defines the point when the exact sign is undecidable.
    return null;
  }
}

function describeOffsetLength(scene: Scene, length: OffsetLength, typed?: string): string {
  return length.kind === 'expr' ? (typed ?? length.value) : lineNameForDisplay(scene, length.from, length.to);
}

function trianglePlaneName(scene: Scene, plane: TriangleSupportPlane): string {
  switch (plane.kind) {
    case 'coordinate':
      return coordinatePlaneLabel(plane.plane);
    case 'face':
      return faceName(scene, plane.refs);
    case 'section': {
      const section = scene.sections.find((candidate) => candidate.id === plane.id);
      if (!section) return tr('удалённая плоскость');
      const label =
        section.target === SPACE_TARGET ? (spacePlaneLabel(section) ?? sectionPlaneName(scene, section)) : sectionPlaneName(scene, section);
      return planeShare(section.shift)?.n ? `∥ ${label}` : label;
    }
  }
}

/**
 * A point's definition as one Russian sentence — the catalogue row, the inspector card and
 * the ghost label all read this one.
 *
 * `subjectId` is the point being described, for definitions whose sentences have to name it.
 * It is optional because the ghost under the cursor describes a point that does not
 * exist yet; every surface that has a point passes its id, and none of them writes a letter
 * of its own.
 */
export function describeDefinition(
  scene: Scene,
  edges: ReadonlySet<string>,
  def: PointDef,
  subjectId: string | null = null,
  { lengthText, statement = false }: { lengthText?: string; statement?: boolean } = {},
): string {
  const planeName = (ref: PointPlaneRef) => definitionPlaneName(scene, ref, statement);
  switch (def.kind) {
    case 'coords':
      return tr('координаты');
    case 'origin':
      return tr('начало координат');
    case 'on-plane':
      return tr('на плоскости {{0}}', [spacePlaneName(scene, definitionPlaneRef(def))]);
    case 'translate':
      return tr('образ {{0}} при переносе на вектор {{1}}{{2}}', [
        pointName(scene, def.point),
        pointName(scene, def.a),
        pointName(scene, def.b),
      ]);
    case 'tetrahedron-box':
      return tr('вершина параллелепипеда, до которого достроен тетраэдр, напротив {{0}}', [pointName(scene, def.minus)]);
    case 'midpoint':
      // A midpoint has no direction: the middle of CA is the middle of AC, so the line is
      // written the one way the figure names it.
      return tr('середина {{0}}', [lineNameForDisplay(scene, def.a, def.b)]);
    case 'ratio': {
      const noun = lineWord(scene, edges, def.a, def.b);
      const line = lineNameForDisplay(scene, def.a, def.b);
      if (subjectId === null) return tr('на {{0}} {{1}}, {{2}} : {{3}} от {{4}}', [noun, line, def.m, def.n, pointName(scene, def.a)]);
      const { m, n, bothZero } = parseRatioParts(def.m, def.n);
      if (m.ok && n.ok && !bothZero) {
        if (ratSign(m.value) === 0) return tr('совпадает с точкой {{0}}', [pointName(scene, def.a)]);
        if (ratSign(n.value) === 0) return tr('совпадает с точкой {{0}}', [pointName(scene, def.b)]);
      }
      // The whole segment keeps its display name, while the two parts follow the definition's order.
      return tr('на {{0}} {{1}}, {{2}} : {{3}} = {{4}} : {{5}}', [
        noun,
        line,
        edgeName(scene, def.a, subjectId),
        edgeName(scene, subjectId, def.b),
        def.m,
        def.n,
      ]);
    }
    case 'polyhedron-center':
      return def.definition === 'center-of-symmetry'
        ? tr('центр симметрии многогранника')
        : tr('центр правильного тетраэдра (центр вписанного и описанного шаров)');
    case 'polyhedron-sphere-center': {
      // The whole figure when the points are exactly its vertices, otherwise a polyhedron on those points.
      const vertices = scene.points.filter((point) => point.role === 'vertex').map((point) => point.id);
      const host: BodyHost = sameSet(def.refs, vertices)
        ? { kind: 'figure' }
        : { kind: 'polyhedron', id: scene.polyhedra.find((item) => sameSet(item.refs, def.refs))?.id ?? '' };
      return sphereCenterText(scene, def.sphere, host);
    }
    case 'cone-sphere-center':
      return sphereCenterText(scene, def.sphere, { kind: 'body', id: def.bodyId });
    case 'face-center':
      return tr('центр грани {{0}}', [faceName(scene, def.refs)]);
    case 'face-incenter':
      return tr('центр вписанной окружности грани {{0}}', [faceName(scene, def.refs)]);
    case 'face-common-circle-center':
      return tr('общий центр вписанной и описанной окружностей грани {{0}}', [faceName(scene, def.refs)]);
    case 'face-circumcenter':
      return tr('центр описанной окружности грани {{0}}', [faceName(scene, def.refs)]);
    case 'on-face': {
      const shown = onFaceForDisplay(scene, def);
      if (shown.u === null || shown.v === null) return tr('на грани {{0}}', [faceName(scene, shown.refs)]);
      const { along, across } = faceEdges(scene, shown.refs);
      return tr('на грани {{0}}: {{1}} по {{2}}, {{3}} по {{4}}', [faceName(scene, shown.refs), shown.u, along, shown.v, across]);
    }
    case 'on-line': {
      // A coordinate axis is named by its code; the coefficient is the coordinate itself.
      if (def.axis !== undefined) return tr('на оси {{0}}, {{1}} = {{2}}', [axisLabel(def.axis), def.axis, def.t]);
      // Which line the point is on is a name and takes the figure's; the equation after it
      // is a directed one — the point is measured from `def.a` along `def.a → def.b`, and t
      // may be negative — so the vector it multiplies keeps the ends in that order. «на
      // прямой AC, CQ = 1/3·CA» reads the line the way every other row does and still says
      // exactly where Q is; writing `·AC` there would put Q on the other side of C.
      const line = lineNameForDisplay(scene, def.a, def.b);
      const { from, subject, vector } = onLineEquationParts(scene, def, subjectId);
      if (statement && subject !== null) {
        return (
          lineExtensionText(scene, def, line, subject) ??
          tr('на прямой {{0}}, вектор {{1}}{{2}} = {{3}}·вектор {{4}}', [line, from, subject, valueInContextPlain(def.t, 'factor'), vector])
        );
      }
      // A ghost under the cursor has no name to put on the left of the equals sign, so the
      // same fact is stated the way the ratio row states it — the step, and the end it is
      // counted from — instead of borrowing a letter from a point that may well exist.
      return subject === null
        ? tr('на прямой {{0}}, {{1}}·{{2}} от {{3}}', [line, def.t, vector, from])
        : tr('на прямой {{0}}, {{1}}{{2}} = {{3}}·{{4}}', [line, from, subject, def.t, vector]);
    }
    case 'cross-sphere': {
      const body = scene.bodies.find((item) => item.id === def.bodyId);
      const line = lineNameForDisplay(scene, def.a, def.b);
      const center = body?.kind === 'sphere' ? pointName(scene, body.center) : null;
      if (center === null) return tr('пересечение прямой {{0}} с удалённой сферой', [line]);
      const direction = [pointName(scene, def.a), pointName(scene, def.b)];
      return def.branch === 'first'
        ? tr('первое пересечение прямой {{0}} со сферой с центром {{1}} в направлении от {{2}} к {{3}}', [line, center, ...direction])
        : tr('второе пересечение прямой {{0}} со сферой с центром {{1}} в направлении от {{2}} к {{3}}', [line, center, ...direction]);
    }
    case 'cross-circle':
    case 'on-circle': {
      const circle = scene.circles.find((item) => item.id === def.circleId);
      const section = scene.sections.find((item) => item.id === def.circleId);
      const line = def.kind === 'cross-circle' ? lineNameForDisplay(scene, def.a, def.b) : null;
      if (circle?.kind === 'face-incircle' || circle?.kind === 'face-circumcircle') {
        const face = faceName(scene, circle.refs);
        return line !== null
          ? tr('пересечение прямой {{0}} с {{1}}', [
              line,
              tr('{{0}} окружностью грани {{1}}', [circle.kind === 'face-incircle' ? tr('вписанной') : tr('описанной'), face]),
            ])
          : tr('на {{0}} окружности грани {{1}}', [circle.kind === 'face-incircle' ? tr('вписанной') : tr('описанной'), face]);
      }
      if (section) {
        const name = sectionPlaneName(scene, section);
        return line !== null
          ? tr('пересечение прямой {{0}} с окружностью сечения {{1}}', [line, name])
          : tr('на окружности сечения {{0}}', [name]);
      }
      if (circle) {
        return line !== null
          ? tr('пересечение прямой {{0}} и окружности ({{1}})', [line, describeCircle(scene, circle)])
          : tr('точка окружности ({{0}})', [describeCircle(scene, circle)]);
      }
      return line !== null ? tr('пересечение прямой {{0}} с {{1}}', [line, tr('удалённой окружностью')]) : tr('на удалённой окружности');
    }
    case 'on-body': {
      const body = scene.bodies.find((item) => item.id === def.bodyId);
      const which = body ? bodyNameGenitive(scene, body) : tr('удалённого тела');
      // The origin of the stereographic chart is exactly the pole, and calling it "a point on
      // the sphere" would hide from the reader of the solution what the definition already knows.
      if (def.surface === 'sphere' && def.u === '0' && def.v === '0') {
        return tr('{{0}} точка {{1}}', [def.chart === 'negative' ? tr('нижняя') : tr('верхняя'), which]);
      }
      // A disk point with u² + v² = 1 lies not in the base but on its circle — these are
      // different things in the problem and in the drawing, and the definition already knows it.
      const onRim = (): boolean => {
        if (def.surface !== 'base' && def.surface !== 'top') return false;
        const u = parseRationalPart(def.u);
        const v = parseRationalPart(def.v);
        if (!u.ok || !v.ok) return false;
        return ratEq(ratAdd(ratMul(u.value, u.value), ratMul(v.value, v.value)), rat(1n));
      };
      const surface =
        def.surface === 'base'
          ? onRim()
            ? tr('окружности нижнего основания')
            : tr('нижнем основании')
          : def.surface === 'top'
            ? onRim()
              ? tr('окружности верхнего основания')
              : tr('верхнем основании')
            : def.surface === 'sphere'
              ? tr('сфере')
              : tr('боковой поверхности');
      return tr('на {{0}} {{1}}', [surface, which]);
    }
    case 'cross-lines':
      return def.b === undefined
        ? tr('пересечение прямой через {{0}} ∥ {{1}} с прямой {{2}}', [
            pointName(scene, def.a),
            lineNameForDisplay(scene, ...def.along),
            lineNameForDisplay(scene, def.c, def.d),
          ])
        : tr('пересечение {{0}} и {{1}}', [lineNameForDisplay(scene, def.a, def.b), lineNameForDisplay(scene, def.c, def.d)]);
    case 'cross-axis-plane':
      return tr('пересечение оси {{0}} с плоскостью {{1}}', [axisLabel(def.axis), planeName(def.plane)]);
    case 'cross-planes':
      return tr('на общей прямой плоскостей {{0}} и {{1}}', [planeName(def.planes[0]), planeName(def.planes[1])]);
    case 'cross-plane': {
      if (def.b !== undefined && def.bounds) {
        return tr('пересечение ребра {{0}} с плоскостью {{1}}', [lineNameForDisplay(scene, def.a, def.b), planeName(def)]);
      }
      // A corner of a moved section lies on a plane parallel to the one the letters name,
      // not on that plane: saying «с плоскостью MNK» of it would be false (D-013).
      if (def.b === undefined) {
        const along = lineNameForDisplay(scene, ...def.along);
        return planeShare(def.shift)?.n === 0n
          ? tr('проекция {{0}} на плоскость {{1}} вдоль {{2}}', [pointName(scene, def.a), planeName(def), along])
          : tr('проекция {{0}} на плоскость, параллельную {{1}}, вдоль {{2}}', [pointName(scene, def.a), planeName(def), along]);
      }
      const line = lineNameForDisplay(scene, def.a, def.b);
      if (planeShare(def.shift)?.n !== 0n) {
        return tr('пересечение {{0}} с плоскостью, параллельной {{1}}', [line, planeName(def)]);
      }
      if (statement && def.form === 'parallel-line') {
        const plane = describePlane(scene, definitionPlaneRef(def), 'phrase', tr(' параллельно прямой '));
        return tr('пересечение прямой {{0}} с плоскостью, проходящей {{1}}', [line, plane]);
      }
      return tr('пересечение {{0}} с плоскостью {{1}}', [line, planeName(def)]);
    }
    case 'foot-plane': {
      const args = [pointName(scene, def.point), planeName(def)];
      return statement ? tr('ортогональная проекция {{0}} на плоскость {{1}}', args) : tr('проекция {{0}} на плоскость {{1}}', args);
    }
    case 'triangle-point':
      return triangleCentreWords(def.centre, faceName(scene, def.refs));
    case 'bisector-foot':
      return tr('основание биссектрисы угла {{0}}', [`${pointName(scene, def.a)}${pointName(scene, def.at)}${pointName(scene, def.b)}`]);
    case 'dihedral-arm':
      return tr(
        'на луче из {{0}}, перпендикулярном ребру {{1}}, в полуплоскости точки {{2}}, на расстоянии от {{0}}, равном {{3}} расстояния от {{2}} до прямой ребра',
        [pointName(scene, def.at), lineNameForDisplay(scene, ...def.edge), pointName(scene, def.witness), `1/${def.divisor}`],
      );
    case 'surface-route-crossing':
      return tr('точка маршрута {{0}}–{{1}} по граням {{2}} и {{3}}', [
        pointName(scene, def.from),
        pointName(scene, def.to),
        faceName(scene, def.firstFace),
        faceName(scene, def.secondFace),
      ]);
    case 'common-perpendicular':
      return tr('основание на прямой {{0}} общего перпендикуляра прямых {{0}} и {{1}}', [
        lineNameForDisplay(scene, def.on[0], def.on[1]),
        lineNameForDisplay(scene, def.other[0], def.other[1]),
      ]);
    case 'ray-length':
      return tr('на луче {{0}}{{1}} на расстоянии {{2}} от {{0}}', [
        pointName(scene, def.a),
        pointName(scene, def.b),
        describeOffsetLength(scene, def.length, lengthText),
      ]);
    case 'sss-point': {
      const vertex = canonicalTrianglePoint(def);
      return tr('в плоскости {{0}}, на стороне {{1}} от основания {{2}} → {{3}}, на расстоянии {{4}} от {{2}} и {{5}} от {{3}}', [
        trianglePlaneName(scene, vertex.plane),
        vertex.side === 1 ? 1 : 2,
        pointName(scene, vertex.a),
        pointName(scene, vertex.b),
        describeOffsetLength(scene, vertex.fromA),
        describeOffsetLength(scene, vertex.fromB),
      ]);
    }
    case 'normal-offset': {
      const length = describeOffsetLength(scene, def.length, lengthText);
      const args = [planeName(def), pointName(scene, def.point), length, pointName(scene, def.toward)];
      return def.opposite === true
        ? tr(
            'конец перпендикуляра к плоскости {{0}}, восставленного из {{1}}, длиной {{2}}, по другую сторону от плоскости, чем {{3}}',
            args,
          )
        : tr(
            'конец перпендикуляра к плоскости {{0}}, восставленного из {{1}}, длиной {{2}}, по ту же сторону от плоскости, что и {{3}}',
            args,
          );
    }
    case 'reflect-plane': {
      const args = [pointName(scene, def.point), planeName(def)];
      return statement
        ? tr('точка, симметричная точке {{0}} относительно плоскости {{1}}', args)
        : tr('симметрична {{0}} относительно плоскости {{1}}', args);
    }
    case 'foot-line':
      if (def.axis !== undefined) return tr('проекция {{0}} на ось {{1}}', [pointName(scene, def.point), axisLabel(def.axis)]);
      // The foot of a perpendicular is not tied to either end, so the line takes the
      // figure's name. It is «прямая» and not «ребро»: the foot is the one on the whole
      // line and can land outside the edge that was picked to fix it.
      return tr('проекция {{0}} на прямую {{1}}', [pointName(scene, def.point), lineNameForDisplay(scene, def.a, def.b)]);
    case 'reflect-point': {
      const args = [pointName(scene, def.point), pointName(scene, def.center)];
      return statement
        ? tr('точка, симметричная точке {{0}} относительно точки {{1}}', args)
        : tr('симметрична {{0}} относительно {{1}}', args);
    }
    case 'homothety': {
      const factor = tryParseExact(def.factor);
      return tr('образ {{0}} при гомотетии с центром {{1}} и коэффициентом {{2}}', [
        pointName(scene, def.point),
        pointName(scene, def.center),
        factor.ok ? radToPlain(factor.value) : def.factor,
      ]);
    }
    case 'rim-angle': {
      const body = scene.bodies.find((item) => item.id === def.bodyId);
      const cap = def.cap === 'top' ? tr('верхнего') : tr('нижнего');
      const which = body ? bodyNameGenitive(scene, body) : tr('удалённого тела');
      return tr('на окружности {{0}} основания {{1}}, угол {{2}}°', [cap, which, def.angle]);
    }
    case 'sphere-angle': {
      const body = scene.bodies.find((item) => item.id === def.bodyId);
      const which = body ? bodyNameGenitive(scene, body) : tr('удалённого тела');
      const latitude = parseRationalPart(def.latitude);
      if (!latitude.ok) return tr('на сфере {{0}}', [which]);
      // A pole is fixed by latitude alone; longitude has no value there.
      if (ratEq(latitude.value, rat(90n))) return tr('верхняя точка {{0}}', [which]);
      if (ratEq(latitude.value, rat(-90n))) return tr('нижняя точка {{0}}', [which]);
      const where = ratSign(latitude.value) === 0 ? tr('на экваторе {{0}}', [which]) : tr('на широте {{0}}° {{1}}', [def.latitude, which]);
      return `${where}, ${longitudeWords(def.longitude)}`;
    }
    case 'side-angle': {
      const body = scene.bodies.find((item) => item.id === def.bodyId);
      const which = body ? bodyNameGenitive(scene, body) : tr('удалённого тела');
      const share = parseRatioPart(def.t);
      const along = share.ok ? tr(', {{0}} по образующей от основания', [ratioWords(share.value)]) : '';
      return tr('на боковой поверхности {{0}}, угол {{1}}°{{2}}', [which, def.angle, along]);
    }
  }
}

/** What each centre of a triangle is called, with the triangle's letters. */
function triangleCentreWords(centre: TriangleCentre, letters: string): string {
  switch (centre) {
    case 'centroid':
      return tr('центр тяжести треугольника {{0}} (точка пересечения медиан)', [letters]);
    case 'incentre':
      return tr('центр вписанной окружности треугольника {{0}}', [letters]);
    case 'circumcentre':
      return tr('центр описанной окружности треугольника {{0}}', [letters]);
    case 'orthocentre':
      return tr('ортоцентр треугольника {{0}} (точка пересечения высот)', [letters]);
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
  if (!parsed.ok) return tr('долгота {{0}}° от оси Ox', [longitude]);
  const degrees = ((ratToNumber(parsed.value) % 360) + 360) % 360;
  if (degrees === 0 || degrees === 180) return tr('в плоскости Ozx');
  if (degrees === 90 || degrees === 270) return tr('в плоскости Oyz');
  return tr('долгота {{0}}° от оси Ox', [longitude]);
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
