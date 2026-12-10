import { isSolidMeasureOptions } from '../solve/solidMeasureOptions';
import { migrateRetiredResearchProgress } from './solutionProgressMigration';
import { canonicalTaskSlots } from '../tasks/taskSlots';
import { encodeDocumentExport } from './documentPayload';
import { parseStoredClassVariants } from './classVariantsCodec';
import { tr } from '../i18n/messages';
/**
 * The document boundary: parsing, validation and writing.
 *
 * Validation is strict and specific. The earlier version silently dropped whatever it did not
 * understand — a segment on a nonexistent point, an extra point in a task field, an unknown
 * task type — and the document opened "looking right". For a file written by hand or generated,
 * that is the worst outcome: nobody will see the error. Now every finding goes into a list with
 * the path to its location, and the document either opens whole or does not open at all.
 *
 * Independent presentation and illustration can recover locally: preparation is repaired field
 * by field, and a corrupted sketch is cleared with a warning. Stale statement references
 * also warn, because the application can create them without invalidating solver input (D-012).
 *
 * Some input fields are optional — point and segment ids, statement node ids, `documentId`,
 * `revision`, `provenance`, and, when a template is given, the vertices themselves. The
 * application always fills them in when it writes; they are optional for whoever writes the
 * document by hand or has a model generate it.
 */

import type { ProjectionBase } from '../geometry/project';
import { canonicalExpression, tryParseExact } from '../math/parse';
import { radSign } from '../math/rad';
import type { MeasureScale } from '../math/dimension';
import { LENGTH_UNITS } from '../i18n/locale';
import { isFaceBoundaryEdge } from '../model/faceTrace';
import type { FaceTraceSource } from '../model/types';
import { computeFigure, describeFacesMismatch } from '../model/figure';
import {
  bodyDefinitionKey,
  bodyId,
  canonicalTrianglePoint,
  circleDefinitionId,
  circlePointRefs,
  definitionBodyId,
  definitionCircleId,
  definitionSectionId,
  definitionRefs,
  parseAnglePart,
  parseHomothetyFactor,
  parseRationalPart,
  parseRatioPart,
  shareText,
} from '../model/definitions';
import { resolveScene } from '../model/resolveScene';
import { newMarkId, type NewMark } from '../model/markDefinition';
import { allocateId, canonicalEdgeKey, canonicalFaceKey, idFromName, sectionId, segmentId } from '../model/sceneObjects';
import { sceneFromTemplate } from '../model/sceneTemplate';
import { MAX_POLYGON_NAME_LENGTH, MAX_POLYGON_VERTICES, polygonErrorText, polygonId } from '../model/polygons';
import { polyhedronId } from '../model/polyhedra';
import { bodyDefSurface, isBodySurfaceDef } from '../model/bodySurface';
import { bodyBodyRefs, bodyRefs } from '../model/bodies';
import type { PlaneEquation } from '../model/planeEquation';
import { COORDINATE_AXES, COORDINATE_PLANES, type CoordinateAxis, type CoordinatePlane } from '../model/coordinateFrame';
import {
  COORDINATE_PLANE_FORMS,
  EQUATION_PLANE_TASK,
  PLANE_FORMS,
  readPlaneRef,
  type PlaneForm,
  type PointPlaneForm,
  type PointPlaneRef,
} from '../model/planeRef';
import { activeChoiceOptions, activeParams, getTemplate, type ParamDef } from '../model/templates';
import type { RouteCode } from '../solve/routes';
import type {
  OffsetLength,
  TriangleSupportPlane,
  BodyRadius,
  CircleDefinition,
  EdgeStyleOverride,
  FaceStyleOverride,
  NewBody,
  PointDef,
  Scene,
  SceneBody,
  SceneCircle,
  ScenePoint,
  ScenePolyhedron,
  ScenePolygon,
  SceneMark,
  MarkCount,
  MarkLine,
  SceneSection,
  Segment,
} from '../model/types';
import { SCENE_CIRCLE_KINDS, SPACE_TARGET, TRIANGLE_CENTRES } from '../model/types';
import { isSegmentColor } from '../scene/palette';
import { LABEL_SCALES, PROJECTIONS, type ViewportFlags } from '../scene/view';
import {
  TASK_SPECS,
  getTaskSpec,
  planeFieldFormRefusal,
  targetObjectOf,
  targetTakes,
  threePointPlaneOnly,
  type PlaneSlotValue,
  type SlotSpec,
  type SlotValue,
  type SolutionMethod,
  type TaskKind,
} from '../solve/types';
import {
  DEFAULT_PRESENTATION,
  DOCUMENT_FORMAT,
  DOCUMENT_VERSION,
  STATEMENT_FIELD_WORDINGS,
  STATEMENT_POINT_WORDINGS,
  STEP_REVEALS,
  createDocumentId,
  envelopeDocument,
  type CenterView,
  type ClassVariantsSet,
  type DocumentEnvelope,
  type ReadDocumentEnvelope,
  type DocumentState,
  type PresentationState,
  type StatementNode,
  type StatementReference,
  type StatementState,
  type StoredStatementState,
} from './document';
import { compileStatementTemplate } from './statementSource';
import { findLibraryTask } from '../tasks/library';
import { parseSketch } from './sketchParser';
import { parseTeacherSolution } from './teacherSolutionParser';
import { parseStatementQuestionParts } from './statementQuestionParts';
import { withTeacherSolution } from '../model/teacherSolution';
import { parseSolutionProgress } from './solutionProgressCodec';
import { isOneOf, isRecord, isString, Issues, optionalString, type DocumentIssue } from './persistValidation';

export { describeIssues, type DocumentIssue } from './persistValidation';

// ───────────────────────────── validation findings ─────────────────────────────

export type ParseOutcome = { ok: true; document: DocumentState; warnings: DocumentIssue[] } | { ok: false; errors: DocumentIssue[] };

export class DocumentImportError extends Error {
  constructor(readonly issues: readonly DocumentIssue[]) {
    super(issues.length === 1 ? issues[0].message : tr('Ошибок в документе: {{0}}', [issues.length]));
    this.name = 'DocumentImportError';
  }
}

/**
 * The strictness boundary follows one rule: **what the platform can create itself, the document
 * does not reject**. Otherwise a teacher who typed «2+» into a coordinate field would lose the
 * draft on reload.
 *
 * An unfinished expression is exactly such a case: the field is highlighted in red, the
 * solution is blocked, and the user has already been told so in the interface. In the document it
 * stays a warning, not an error. A duplicate identifier or a reference to a nonexistent point is
 * the opposite: the platform does not create them, so they are the error of whoever wrote the
 * file.
 */
function expression(value: unknown, path: string, issues: Issues): string | null {
  if (!isString(value)) return issues.error(path, tr('нужно выражение, записанное текстом'));
  const text = canonicalExpression(value);
  const parsed = tryParseExact(text);
  if (!parsed.ok) issues.warn(path, tr('«{{0}}» не вычисляется: {{1}}', [value, parsed.error]));
  return text;
}

function ratioPart(value: unknown, path: string, issues: Issues): string | null {
  if (!isString(value)) return issues.error(path, tr('нужно выражение, записанное текстом'));
  const text = canonicalExpression(value);
  const parsed = parseRatioPart(text);
  if (!parsed.ok) issues.warn(path, `«${value}»: ${parsed.error}`);
  return text;
}

/**
 * The share a plane is moved by (`SceneSection.shift`, `cross-plane.shift`).
 *
 * An error rather than a remark, unlike a coordinate typed half-way: nobody types this
 * value — the slider writes only exact stops — so a share that is not a rational number is
 * the mistake of whoever wrote the file, and a section drawn on some other plane would be
 * mathematical content silently changed (D-075). It is returned in the one spelling the
 * platform writes (`shareText`): 0 is no field at all, and `2/4` is `1/2`.
 */
function sharePart(value: unknown, path: string, issues: Issues): { ok: true; value: string | undefined } | { ok: false } {
  if (value === undefined) return { ok: true, value: undefined };
  if (!isString(value)) {
    issues.error(path, tr('перенос плоскости записывается дробью в виде текста, например 1/3'));
    return { ok: false };
  }
  const parsed = parseRationalPart(canonicalExpression(value));
  if (!parsed.ok) {
    issues.error(path, tr('«{{0}}»: перенос плоскости должен быть рациональным числом', [value]));
    return { ok: false };
  }
  return { ok: true, value: shareText(parsed.value) };
}

/** A signed rational angle in degrees; southern latitudes are negative. */
function anglePart(value: unknown, path: string, issues: Issues): string | null {
  if (!isString(value)) return issues.error(path, tr('нужно выражение, записанное текстом'));
  const text = canonicalExpression(value);
  const parsed = parseAnglePart(text);
  if (!parsed.ok) issues.warn(path, `«${value}»: ${parsed.error}`);
  return text;
}

// ───────────────────────────── points and definitions ─────────────────────────────

/** A face's vertex list: point definitions and circles read it the same way. */
function refsOf(raw: unknown, path: string, least: number, issues: Issues): string[] | null {
  if (!Array.isArray(raw) || !raw.every(isString)) return issues.error(path, tr('нужен список имён точек'));
  if (raw.length < least) return issues.error(path, tr('нужно не менее {{0}} точек', [least]));
  return raw as string[];
}

/**
 * How a record fixes a plane (`form`, D-097): absent for through-points, otherwise one of the
 * known codes. An unknown code is an error, not a remark: read as three points, the same ids
 * would name another plane, and the mathematics would change silently (D-075).
 */
function planeFormPart(value: unknown, path: string, issues: Issues): { ok: true; form: PlaneForm | undefined } | { ok: false } {
  if (value === undefined) return { ok: true, form: undefined };
  if (isOneOf(COORDINATE_PLANE_FORMS, value)) {
    // The frame's planes are held by a plane in space and by the points that stand on a plane (D-102, D-103).
    issues.error(path, tr('плоскость системы координат задаётся только плоскостью в пространстве и построенными на ней точками'));
    return { ok: false };
  }
  if (value === 'equation') {
    issues.error(path, tr('Уравнение задаёт вспомогательную плоскость в пространстве.'));
    return { ok: false };
  }
  if (!isOneOf(PLANE_FORMS, value)) {
    issues.error(path, tr('неизвестный способ задать плоскость'));
    return { ok: false };
  }
  return { ok: true, form: value };
}

/** The same for the plane a point is projected onto, which may also be a frame plane (D-102). */
function pointPlaneFormPart(value: unknown, path: string, issues: Issues): { ok: true; form: PointPlaneForm | undefined } | { ok: false } {
  if (isOneOf(COORDINATE_PLANE_FORMS, value) || value === 'tangent-generator' || value === 'equation') return { ok: true, form: value };
  return planeFormPart(value, path, issues);
}

/** The coordinate axis a definition stands on: one of the codes, never a free text. */
function axisPart(value: unknown, path: string, issues: Issues): CoordinateAxis | null {
  return isOneOf(COORDINATE_AXES, value) ? value : issues.error(path, tr('неизвестная координатная ось'));
}

/**
 * A plane field's value written as `{ refs, form }` (D-097). It is accepted only where the
 * field says so (`SlotSpec.planeDefinitions`), carries a known form, is structurally whole
 * — a field is never left holding part of a construction — and names points of the scene.
 * A plane through three points is always a list, so an object without a form is refused.
 */
function parsePlaneSlot(
  value: Record<string, unknown>,
  path: string,
  spec: SlotSpec,
  ids: ReadonlySet<string>,
  issues: Issues,
): PlaneSlotValue | null {
  if (!spec.planeDefinitions) {
    return issues.error(path, spec.plane ? planeStructureMessage(threePointPlaneOnly(spec)) : tr('нужен список имён точек'));
  }
  if (value.form === undefined) return issues.error(`${path}.form`, tr('плоскость по трём точкам записывается списком'));
  if (value.form === 'equation') return issues.error(`${path}.form`, planeStructureMessage(EQUATION_PLANE_TASK));
  const form = planeFormPart(value.form, `${path}.form`, issues);
  if (!form.ok || form.form === undefined) return null;
  const refusal = planeFieldFormRefusal(spec, form.form);
  if (refusal) return issues.error(`${path}.form`, planeStructureMessage(refusal));
  if (!Array.isArray(value.refs) || !value.refs.every(isString)) {
    return issues.error(`${path}.refs`, tr('нужен список имён точек'));
  }
  const refs = [...value.refs] as string[];
  const read = readPlaneRef({ refs, form: form.form });
  if (typeof read === 'string') return issues.error(`${path}.refs`, planeStructureMessage(read));
  const missing = refs.filter((id) => !ids.has(id));
  if (missing.length > 0) return issues.error(`${path}.refs`, tr('в сцене нет точек: {{0}}', [missing.join(', ')]));
  return { refs, form: form.form };
}

/** A structural refusal of `readPlaneRef`, in the voice of the other parser messages. */
function planeStructureMessage(text: string): string {
  return text.charAt(0).toLowerCase() + text.slice(1);
}

/**
 * The first line of a `cross-lines` / `cross-plane` definition: its second end `b`, or the
 * direction `along` («through a, parallel to a line») — one of the two, never both. The ends
 * of `along` must be two distinct ids.
 */
function lineEndsPart(
  value: Record<string, unknown>,
  path: string,
  issues: Issues,
): { b: string; along?: undefined } | { b?: undefined; along: [string, string] } | null {
  const hasB = value.b !== undefined;
  const hasAlong = value.along !== undefined;
  if (hasB === hasAlong) {
    return issues.error(path, tr('нужна вторая точка прямой или её направление, но не то и другое сразу'));
  }
  if (hasB) {
    return isString(value.b) ? { b: value.b } : issues.error(`${path}.b`, tr('нужна вторая точка прямой'));
  }
  const along = value.along;
  if (!Array.isArray(along) || along.length !== 2 || !isString(along[0]) || !isString(along[1])) {
    return issues.error(`${path}.along`, tr('направление задают двумя точками'));
  }
  if (along[0] === along[1]) return issues.error(`${path}.along`, tr('точки направления должны различаться'));
  return { along: [along[0], along[1]] };
}

/**
 * The plane of a point definition: `refs`, read with `form`. Without a form the refs are a
 * face or three points — at least three, as always; with one, `readPlaneRef` checks the
 * layout of its roles. Whether the ids exist is checked with every other reference.
 */
type ParsedPlane<F extends PointPlaneForm = PointPlaneForm> = PointPlaneRef<F> & { refs: string[] };

function parsePlaneRef(
  refs: string[],
  form: PointPlaneForm | undefined,
  rawEquation: unknown,
  refsPath: string,
  equationPath: string,
  issues: Issues,
): ParsedPlane | null {
  let equation: PlaneEquation | undefined;
  if (form === 'equation') {
    if (!Array.isArray(rawEquation) || rawEquation.length !== 4 || !rawEquation.every(isString)) {
      return issues.error(equationPath, tr('Для уравнения плоскости нужны четыре коэффициента'));
    }
    equation = [rawEquation[0], rawEquation[1], rawEquation[2], rawEquation[3]];
  }
  const read = readPlaneRef({ refs, form, equation });
  if (typeof read === 'string') return issues.error(equation === undefined ? refsPath : equationPath, planeStructureMessage(read));
  return {
    refs,
    ...(form === undefined ? {} : { form }),
    ...(read.form === 'equation' ? { equation: read.equation } : {}),
  };
}

function definitionPlanePart(value: Record<string, unknown>, path: string, issues: Issues): ParsedPlane<PlaneForm> | null;
function definitionPlanePart(value: Record<string, unknown>, path: string, issues: Issues, options: { frame: true }): ParsedPlane | null;
function definitionPlanePart(value: Record<string, unknown>, path: string, issues: Issues, options?: { frame: true }): ParsedPlane | null {
  const form = options?.frame ? pointPlaneFormPart(value.form, `${path}.form`, issues) : planeFormPart(value.form, `${path}.form`, issues);
  if (!form.ok) return null;
  const refsPath = `${path}.refs`;
  const list = refsOf(value.refs, refsPath, form.form === undefined ? 3 : 0, issues);
  if (!list) return null;
  // Some existing face-based point definitions store the face's whole cycle as a traversal.
  if (form.form === undefined) return { refs: list };
  return parsePlaneRef(list, form.form, value.equation, refsPath, `${path}.equation`, issues);
}

function offsetLengthPart(
  value: unknown,
  path: string,
  issues: Issues,
  invalidLength = tr('Длина должна быть положительной'),
  minimumSign: 0 | 1 = 1,
): OffsetLength | null {
  if (!isRecord(value)) return issues.error(path, tr('нужна длина: значение или две точки'));
  if (value.kind === 'to-point') {
    if (!isString(value.from) || !isString(value.to))
      return issues.error(path, tr('нужны две точки, расстояние между которыми задаёт длину'));
    return { kind: 'to-point', from: value.from, to: value.to };
  }
  if (value.kind !== 'expr') return issues.error(`${path}.kind`, tr('длина задаётся значением или двумя точками'));
  if (!isString(value.value)) return issues.error(`${path}.value`, tr('нужно выражение, записанное текстом'));
  const text = canonicalExpression(value.value);
  const parsed = tryParseExact(text);
  if (!parsed.ok) return issues.error(`${path}.value`, tr('«{{0}}» не вычисляется: {{1}}', [value.value, parsed.error]));
  if (radSign(parsed.value) < minimumSign) return issues.error(`${path}.value`, invalidLength);
  return { kind: 'expr', value: text };
}

function trianglePlanePart(value: unknown, path: string, issues: Issues): TriangleSupportPlane | null {
  if (!isRecord(value)) return issues.error(path, tr('нужна плоскость треугольника'));
  if (value.kind === 'face') {
    const refs = refsOf(value.refs, `${path}.refs`, 3, issues);
    if (refs === null) return null;
    if (new Set(refs).size !== refs.length) return issues.error(`${path}.refs`, tr('точки плоскости должны быть различны'));
    return { kind: 'face', refs };
  }
  if (value.kind === 'section' && isString(value.id)) return { kind: 'section', id: value.id };
  if (value.kind === 'coordinate' && COORDINATE_PLANES.includes(value.plane as CoordinatePlane)) {
    return { kind: 'coordinate', plane: value.plane as CoordinatePlane };
  }
  return issues.error(path, tr('нужна плоскость треугольника'));
}

function faceTraceSource(value: unknown, path: string, issues: Issues): FaceTraceSource | null {
  if (
    !isRecord(value) ||
    !Array.isArray(value.refs) ||
    value.refs.length < 3 ||
    value.refs.length > 40 ||
    !value.refs.every(isString) ||
    new Set(value.refs).size !== value.refs.length ||
    (value.owner !== undefined && !isString(value.owner))
  )
    return issues.error(path, tr('Нужно указать вершины выбранной грани'));
  return { refs: value.refs, ...(isString(value.owner) ? { owner: value.owner } : {}) };
}

function parsePointDef(value: unknown, path: string, issues: Issues): PointDef | null {
  if (!isRecord(value)) return issues.error(path, tr('не указано, как задана точка'));
  const refs = (raw: unknown, at: string, least: number) => refsOf(raw, at, least, issues);

  switch (value.kind) {
    case 'origin':
      return { kind: 'origin' };
    case 'on-plane': {
      const list = refs(value.refs, `${path}.refs`, 0);
      const form = pointPlaneFormPart(value.form, `${path}.form`, issues);
      if (list === null || !form.ok) return null;
      const plane = parsePlaneRef(list, form.form, value.equation, `${path}.refs`, `${path}.equation`, issues);
      const solve = axisPart(value.solve, `${path}.solve`, issues);
      const first = expression(value.first, `${path}.first`, issues);
      const second = expression(value.second, `${path}.second`, issues);
      if (!plane || solve === null || first === null || second === null) return null;
      return { kind: 'on-plane', ...plane, solve, first, second };
    }
    case 'translate': {
      if (!isString(value.point) || !isString(value.a) || !isString(value.b))
        return issues.error(path, tr('нужны точка и две точки вектора'));
      if (value.a === value.b) return issues.error(path, tr('для вектора нужны две различные точки'));
      return { kind: 'translate', point: value.point, a: value.a, b: value.b };
    }
    case 'ray-length': {
      if (!isString(value.a) || !isString(value.b)) return issues.error(path, tr('нужны начало луча и точка его направления'));
      const length = offsetLengthPart(value.length, `${path}.length`, issues, tr('Длина не может быть отрицательной'), 0);
      return length ? { kind: 'ray-length', a: value.a, b: value.b, length } : null;
    }
    case 'sss-point': {
      if (!isString(value.a) || !isString(value.b)) return issues.error(path, tr('нужны обе точки основания треугольника'));
      if (value.side !== 1 && value.side !== -1) return issues.error(`${path}.side`, tr('нужно выбрать сторону от основания'));
      const plane = trianglePlanePart(value.plane, `${path}.plane`, issues);
      const fromA = offsetLengthPart(value.fromA, `${path}.fromA`, issues);
      const fromB = offsetLengthPart(value.fromB, `${path}.fromB`, issues);
      return plane && fromA && fromB
        ? canonicalTrianglePoint({ kind: 'sss-point', a: value.a, b: value.b, plane, fromA, fromB, side: value.side })
        : null;
    }
    case 'tetrahedron-box': {
      const plus = refs(value.plus, `${path}.plus`, 3);
      if (plus === null || plus.length !== 3 || !isString(value.minus))
        return issues.error(path, tr('нужны три вершины тетраэдра со знаком плюс и одна со знаком минус'));
      if (new Set([...plus, value.minus]).size !== 4) return issues.error(path, tr('вершины тетраэдра должны быть различными'));
      return { kind: 'tetrahedron-box', plus: [plus[0], plus[1], plus[2]], minus: value.minus };
    }
    case 'coords': {
      const x = expression(value.x, `${path}.x`, issues);
      const y = expression(value.y, `${path}.y`, issues);
      const z = expression(value.z, `${path}.z`, issues);
      return x !== null && y !== null && z !== null ? { kind: 'coords', x, y, z } : null;
    }
    case 'midpoint':
      if (!isString(value.a) || !isString(value.b)) return issues.error(path, tr('нужны оба конца отрезка (a и b)'));
      return { kind: 'midpoint', a: value.a, b: value.b };
    case 'ratio': {
      if (!isString(value.a) || !isString(value.b)) return issues.error(path, tr('нужны оба конца отрезка (a и b)'));
      const m = ratioPart(value.m, `${path}.m`, issues);
      const n = ratioPart(value.n, `${path}.n`, issues);
      return m !== null && n !== null ? { kind: 'ratio', a: value.a, b: value.b, m, n } : null;
    }
    case 'polyhedron-center': {
      const list = refs(value.refs, `${path}.refs`, 4);
      if (value.definition !== 'center-of-symmetry' && value.definition !== 'regular-tetrahedron-center')
        return issues.error(`${path}.definition`, tr('неизвестный способ построения центра многогранника'));
      return list ? { kind: 'polyhedron-center', refs: list, definition: value.definition } : null;
    }
    case 'polyhedron-sphere-center': {
      const list = refs(value.refs, `${path}.refs`, 4);
      if (value.sphere !== 'inscribed' && value.sphere !== 'circumscribed')
        return issues.error(`${path}.sphere`, tr('неизвестный вид шара'));
      return list ? { kind: 'polyhedron-sphere-center', sphere: value.sphere, refs: list } : null;
    }
    case 'cone-sphere-center':
      if (value.sphere !== 'inscribed' && value.sphere !== 'circumscribed')
        return issues.error(`${path}.sphere`, tr('неизвестный вид шара'));
      if (!isString(value.bodyId)) return issues.error(`${path}.bodyId`, tr('не указан конус'));
      return { kind: 'cone-sphere-center', sphere: value.sphere, bodyId: value.bodyId };
    case 'face-center': {
      const list = refs(value.refs, `${path}.refs`, 3);
      if (
        value.definition !== 'triangle-medians' &&
        value.definition !== 'parallelogram-diagonals' &&
        value.definition !== 'regular-polygon-symmetry'
      ) {
        return issues.error(`${path}.definition`, tr('неизвестный способ построения центра грани'));
      }
      return list ? { kind: 'face-center', refs: list, definition: value.definition } : null;
    }
    case 'face-incenter':
    case 'face-common-circle-center':
    case 'face-circumcenter': {
      const list = refs(value.refs, `${path}.refs`, 3);
      return list ? { kind: value.kind, refs: list } : null;
    }
    case 'triangle-point': {
      const list = refs(value.refs, `${path}.refs`, 3);
      if (!isOneOf(TRIANGLE_CENTRES, value.centre))
        return issues.error(`${path}.centre`, tr('неизвестная замечательная точка треугольника'));
      if (list === null) return null;
      if (list.length !== 3) return issues.error(`${path}.refs`, tr('для треугольника нужны ровно три точки'));
      return { kind: 'triangle-point', centre: value.centre, refs: [list[0], list[1], list[2]] };
    }
    case 'bisector-foot':
      if (!isString(value.at) || !isString(value.a) || !isString(value.b))
        return issues.error(path, tr('нужны вершина угла и две точки его сторон'));
      return { kind: 'bisector-foot', at: value.at, a: value.a, b: value.b };
    case 'dihedral-arm': {
      const edge = refs(value.edge, `${path}.edge`, 2);
      if (edge === null) return null;
      if (edge.length !== 2 || edge[0] === edge[1]) return issues.error(`${path}.edge`, tr('нужны две различные точки ребра'));
      if (!isString(value.at) || !isString(value.witness))
        return issues.error(path, tr('нужны вершина линейного угла и точка полуплоскости'));
      const divisor = value.divisor;
      if (typeof divisor !== 'number' || !Number.isSafeInteger(divisor) || divisor < 2)
        return issues.error(`${path}.divisor`, tr('нужно целое число не меньше двух'));
      return { kind: 'dihedral-arm', edge: [edge[0], edge[1]], at: value.at, witness: value.witness, divisor };
    }
    case 'common-perpendicular': {
      const on = refs(value.on, `${path}.on`, 2);
      const other = refs(value.other, `${path}.other`, 2);
      if (on === null || other === null) return null;
      if (on.length !== 2 || other.length !== 2) return issues.error(path, tr('каждая прямая задаётся двумя точками'));
      return { kind: 'common-perpendicular', on: [on[0], on[1]], other: [other[0], other[1]] };
    }
    case 'surface-route-crossing': {
      const first = refs(value.firstFace, `${path}.firstFace`, 4);
      const second = refs(value.secondFace, `${path}.secondFace`, 4);
      if (first === null || second === null) return null;
      if (first.length !== 4 || new Set(first).size !== 4 || second.length !== 4 || new Set(second).size !== 4) {
        return issues.error(path, tr('Каждая грань маршрута задаётся четырьмя различными вершинами'));
      }
      if (!isString(value.from) || !isString(value.to)) return issues.error(path, tr('Нужны два конца маршрута'));
      return { kind: 'surface-route-crossing', firstFace: first, secondFace: second, from: value.from, to: value.to };
    }
    case 'on-face': {
      const list = refs(value.refs, `${path}.refs`, 3);
      const u = expression(value.u, `${path}.u`, issues);
      const v = expression(value.v, `${path}.v`, issues);
      return list && u !== null && v !== null ? { kind: 'on-face', refs: list, u, v } : null;
    }
    case 'on-line': {
      // A line through two points, or a coordinate axis: exactly one of the two (D-102).
      if (value.axis !== undefined) {
        if (value.a !== undefined || value.b !== undefined)
          return issues.error(path, tr('прямая задаётся либо двумя точками (a и b), либо осью, но не тем и другим сразу'));
        const axis = axisPart(value.axis, `${path}.axis`, issues);
        const t = expression(value.t, `${path}.t`, issues);
        return axis !== null && t !== null ? { kind: 'on-line', axis, t } : null;
      }
      if (!isString(value.a) || !isString(value.b)) return issues.error(path, tr('нужны две точки прямой (a и b)'));
      const t = expression(value.t, `${path}.t`, issues);
      return t !== null ? { kind: 'on-line', a: value.a, b: value.b, t } : null;
    }
    case 'cross-circle': {
      if (!isString(value.circleId) || value.circleId === '') return issues.error(`${path}.circleId`, tr('нужно имя окружности'));
      if (!isString(value.a) || !isString(value.b)) return issues.error(path, tr('нужны две точки прямой (a и b)'));
      if (value.a === value.b) return issues.error(path, tr('для прямой нужны две различные точки'));
      if (value.branch !== 'first' && value.branch !== 'second') return issues.error(`${path}.branch`, tr('неизвестная точка пересечения'));
      return { kind: 'cross-circle', circleId: value.circleId, a: value.a, b: value.b, branch: value.branch };
    }
    case 'cross-sphere': {
      if (!isString(value.bodyId) || value.bodyId === '') return issues.error(`${path}.bodyId`, tr('нужно имя круглого тела'));
      if (!isString(value.a) || !isString(value.b)) return issues.error(path, tr('нужны две точки прямой (a и b)'));
      if (value.a === value.b) return issues.error(path, tr('для прямой нужны две различные точки'));
      if (value.branch !== 'first' && value.branch !== 'second') return issues.error(`${path}.branch`, tr('неизвестная точка пересечения'));
      return { kind: 'cross-sphere', bodyId: value.bodyId, a: value.a, b: value.b, branch: value.branch };
    }
    case 'on-circle': {
      if (!isString(value.circleId) || value.circleId === '') return issues.error(`${path}.circleId`, tr('нужно имя окружности'));
      if (value.chart !== 'positive' && value.chart !== 'negative')
        return issues.error(`${path}.chart`, tr('положение точки на окружности записано неизвестным способом'));
      const u = expression(value.u, `${path}.u`, issues);
      if (u === null) return null;
      const rational = parseRationalPart(u);
      if (!rational.ok) return issues.error(`${path}.u`, rational.error);
      return { kind: 'on-circle', circleId: value.circleId, chart: value.chart, u };
    }
    case 'on-body': {
      if (!isString(value.bodyId)) return issues.error(path, tr('нужно имя круглого тела'));
      if (value.surface !== 'base' && value.surface !== 'top' && value.surface !== 'side' && value.surface !== 'sphere') {
        return issues.error(`${path}.surface`, tr('неизвестная поверхность круглого тела'));
      }
      if (value.chart !== undefined && value.chart !== 'positive' && value.chart !== 'negative') {
        return issues.error(`${path}.chart`, tr('положение точки на поверхности записано неизвестным способом'));
      }
      const u = expression(value.u, `${path}.u`, issues);
      const v = expression(value.v, `${path}.v`, issues);
      const t = value.t === undefined ? undefined : expression(value.t, `${path}.t`, issues);
      if (u === null || v === null || t === null) return null;
      if ((value.surface === 'side' || value.surface === 'sphere') && value.chart === undefined) {
        return issues.error(`${path}.chart`, tr('не записано, как точка расположена на кривой поверхности'));
      }
      if (value.surface === 'side' && t === undefined) {
        return issues.error(`${path}.t`, tr('для боковой поверхности нужен параметр высоты'));
      }
      return { kind: 'on-body', bodyId: value.bodyId, surface: value.surface, chart: value.chart, u, v, t };
    }
    case 'cross-lines': {
      if (!isString(value.a) || !isString(value.c) || !isString(value.d)) {
        return issues.error(path, tr('нужны четыре точки двух прямых'));
      }
      const first = lineEndsPart(value, path, issues);
      if (!first) return null;
      return { kind: 'cross-lines', a: value.a, ...first, c: value.c, d: value.d };
    }
    case 'cross-axis-plane': {
      const axis = axisPart(value.axis, `${path}.axis`, issues);
      if (!isRecord(value.plane)) return issues.error(`${path}.plane`, tr('Нужна плоскость'));
      const plane = definitionPlanePart(value.plane, `${path}.plane`, issues, { frame: true });
      return axis === null || !plane ? null : { kind: 'cross-axis-plane', axis, plane };
    }
    case 'cross-planes': {
      if (!Array.isArray(value.planes) || value.planes.length !== 2 || !isRecord(value.planes[0]) || !isRecord(value.planes[1])) {
        return issues.error(`${path}.planes`, tr('Нужны две плоскости'));
      }
      if (typeof value.offset !== 'number' || !Number.isSafeInteger(value.offset) || value.offset < 0) {
        return issues.error(`${path}.offset`, tr('Положение точки на общей прямой должно быть целым неотрицательным числом'));
      }
      const first = definitionPlanePart(value.planes[0], `${path}.planes[0]`, issues, { frame: true });
      const second = definitionPlanePart(value.planes[1], `${path}.planes[1]`, issues, { frame: true });
      return first && second ? { kind: 'cross-planes', planes: [first, second], offset: value.offset } : null;
    }
    case 'cross-plane': {
      if (!isString(value.a)) return issues.error(path, tr('нужны две точки прямой (a и b)'));
      const first = lineEndsPart(value, path, issues);
      if (!first) return null;
      const plane = definitionPlanePart(value, path, issues, { frame: true });
      const shift = sharePart(value.shift, `${path}.shift`, issues);
      if (!plane || !shift.ok) return null;
      if (value.bounds !== undefined) {
        const bounds = value.bounds;
        const source = faceTraceSource(bounds, `${path}.bounds`, issues);
        if (!source || !isRecord(bounds)) return null;
        if (
          first.b === undefined ||
          shift.value !== undefined ||
          !isFaceBoundaryEdge(source.refs, value.a, first.b) ||
          (bounds.tip !== undefined && bounds.tip !== value.a && bounds.tip !== first.b)
        ) {
          return issues.error(`${path}.bounds`, tr('Нужно ребро на границе выбранной грани'));
        }
        return {
          kind: 'cross-plane',
          a: value.a,
          b: first.b,
          ...plane,
          bounds: { ...source, ...(isString(bounds.tip) ? { tip: bounds.tip } : {}) },
        };
      }
      return {
        kind: 'cross-plane',
        a: value.a,
        ...first,
        ...plane,
        ...(shift.value === undefined ? {} : { shift: shift.value }),
      };
    }
    case 'foot-plane': {
      if (!isString(value.point)) return issues.error(path, tr('нужна проецируемая точка'));
      const plane = definitionPlanePart(value, path, issues, { frame: true });
      return plane ? { kind: 'foot-plane', point: value.point, ...plane } : null;
    }
    case 'reflect-plane': {
      if (!isString(value.point)) return issues.error(path, tr('нужна проецируемая точка'));
      const plane = definitionPlanePart(value, path, issues);
      return plane ? { kind: 'reflect-plane', point: value.point, ...plane } : null;
    }
    case 'normal-offset': {
      if (!isString(value.point) || !isString(value.toward)) {
        return issues.error(path, tr('нужны точка, плоскость, длина и сторона перпендикуляра'));
      }
      const plane = definitionPlanePart(value, path, issues);
      if (!plane) return null;
      const length = offsetLengthPart(value.length, `${path}.length`, issues, tr('Длина перпендикуляра должна быть положительной'));
      if (!length) return null;
      return {
        kind: 'normal-offset',
        point: value.point,
        ...plane,
        length,
        toward: value.toward,
        ...(value.opposite === true ? { opposite: true as const } : {}),
      };
    }
    case 'foot-line': {
      if (!isString(value.point)) return issues.error(path, tr('нужна проецируемая точка'));
      if (value.axis !== undefined) {
        if (value.a !== undefined || value.b !== undefined)
          return issues.error(path, tr('прямая задаётся либо двумя точками (a и b), либо осью, но не тем и другим сразу'));
        const axis = axisPart(value.axis, `${path}.axis`, issues);
        return axis !== null ? { kind: 'foot-line', point: value.point, axis } : null;
      }
      if (!isString(value.a) || !isString(value.b)) return issues.error(path, tr('нужны две точки прямой (a и b)'));
      return { kind: 'foot-line', point: value.point, a: value.a, b: value.b };
    }
    case 'homothety': {
      if (!isString(value.point) || !isString(value.center)) return issues.error(path, tr('нужны точка и центр гомотетии'));
      if (!isString(value.factor)) return issues.error(`${path}.factor`, tr('нужно выражение, записанное текстом'));
      const factor = canonicalExpression(value.factor);
      const parsed = parseHomothetyFactor(factor);
      return parsed.ok
        ? { kind: 'homothety', point: value.point, center: value.center, factor }
        : issues.error(`${path}.factor`, parsed.error);
    }
    case 'reflect-point': {
      if (!isString(value.point) || !isString(value.center)) {
        return issues.error(path, tr('нужны точка и центр симметрии'));
      }
      return { kind: 'reflect-point', point: value.point, center: value.center };
    }
    case 'rim-angle': {
      if (!isString(value.bodyId)) return issues.error(path, tr('нужно имя круглого тела'));
      if (value.cap !== 'base' && value.cap !== 'top') {
        return issues.error(`${path}.cap`, tr('основание бывает нижним или верхним'));
      }
      const angle = anglePart(value.angle, `${path}.angle`, issues);
      return angle !== null ? { kind: 'rim-angle', bodyId: value.bodyId, cap: value.cap, angle } : null;
    }
    case 'sphere-angle': {
      if (!isString(value.bodyId)) return issues.error(path, tr('нужно имя круглого тела'));
      const latitude = anglePart(value.latitude, `${path}.latitude`, issues);
      const longitude = anglePart(value.longitude, `${path}.longitude`, issues);
      return latitude !== null && longitude !== null ? { kind: 'sphere-angle', bodyId: value.bodyId, latitude, longitude } : null;
    }
    case 'side-angle': {
      if (!isString(value.bodyId)) return issues.error(path, tr('нужно имя круглого тела'));
      const angle = anglePart(value.angle, `${path}.angle`, issues);
      const t = ratioPart(value.t, `${path}.t`, issues);
      return angle !== null && t !== null ? { kind: 'side-angle', bodyId: value.bodyId, angle, t } : null;
    }
    default:
      return issues.error(`${path}.kind`, tr('неизвестный способ задания точки «{{0}}»', [String(value.kind)]));
  }
}

/**
 * Whether a point definition is well-formed the way the document reads it: closed codes, the
 * least number of references, parseable expressions. The reducer asks this instead of keeping
 * a second copy of the rules; whether the ids it names exist in a scene is its own business.
 */
export function isWellFormedPointDef(def: PointDef): boolean {
  return parsePointDef(def, 'def', new Issues()) !== null;
}

/**
 * Hiddenness of a construction (D-055). In the document it is either `true` or not written at
 * all: an absent field means "the object is visible", so earlier works open as they were.
 */
function parseHidden(value: unknown, path: string, issues: Issues): boolean {
  if (value === undefined) return false;
  if (value === true) return true;
  issues.error(path, tr('скрытый объект отмечается значением true или не отмечается вовсе'));
  return false;
}

function parseDashed(value: unknown, path: string, issues: Issues): boolean {
  if (value === undefined) return false;
  if (value === true) return true;
  issues.error(path, tr('штриховая линия отмечается значением true или не отмечается вовсе'));
  return false;
}

function parsePoints(raw: unknown, path: string, issues: Issues): ScenePoint[] | null {
  if (!Array.isArray(raw)) return issues.error(path, tr('нужен список точек'));
  const points: ScenePoint[] = [];
  const usedIds = new Set<string>();
  const usedNames = new Set<string>();

  for (const [index, item] of raw.entries()) {
    const at = `${path}[${index}]`;
    if (!isRecord(item)) {
      issues.error(at, tr('запись точки отсутствует или повреждена'));
      continue;
    }
    const name = optionalString(item.name)?.trim();
    if (!name) {
      issues.error(`${at}.name`, tr('у точки должно быть имя'));
      continue;
    }
    if (usedNames.has(name)) {
      issues.error(`${at}.name`, tr('имя «{{0}}» уже занято другой точкой', [name]));
      continue;
    }
    const def = parsePointDef(item.def, `${at}.def`, issues);
    if (!def) continue;

    // An explicit id is respected; otherwise it is derived from the name, so a document can be
    // written by hand.
    let id = optionalString(item.id)?.trim() ?? '';
    if (id !== '' && idFromName(id) !== id) {
      issues.error(`${at}.id`, tr('идентификатор «{{0}}» содержит недопустимые символы', [id]));
      continue;
    }
    if (id !== '' && usedIds.has(id)) {
      issues.error(`${at}.id`, tr('идентификатор «{{0}}» повторяется', [id]));
      continue;
    }
    if (id === '') id = allocateId(name, usedIds);

    const role = item.role === 'aux' || (item.role === undefined && def.kind !== 'coords') ? 'aux' : 'vertex';
    if (item.role !== undefined && item.role !== 'aux' && item.role !== 'vertex') {
      issues.error(`${at}.role`, tr('точка должна быть вершиной фигуры или дополнительной точкой (vertex или aux)'));
      continue;
    }
    if (role === 'vertex' && def.kind === 'surface-route-crossing') {
      issues.error(`${at}.role`, tr('Точка маршрута является дополнительной точкой'));
      continue;
    }
    const hidden = parseHidden(item.hidden, `${at}.hidden`, issues);
    // Only constructions are hidden: a polyhedron is given by its vertices, and a "hidden
    // vertex" would mean a different figure.
    if (hidden && role === 'vertex') {
      issues.error(`${at}.hidden`, tr('вершину многогранника скрыть нельзя'));
      continue;
    }
    usedIds.add(id);
    usedNames.add(name);
    points.push({
      id,
      name,
      role,
      def,
      ...(role === 'aux' && item.origin === 'segment' ? { origin: 'segment' as const } : {}),
      ...(hidden ? { hidden: true as const } : {}),
    });
  }

  return issues.failed ? null : points;
}

// ───────────────────────────── scene ─────────────────────────────

function parseTemplate(raw: unknown, path: string, issues: Issues, { strictParams }: { strictParams: boolean }): Scene['template'] {
  if (raw === undefined || raw === null) return null;
  if (!isRecord(raw) || !isString(raw.id)) {
    issues.error(path, tr('запись заготовки фигуры отсутствует или повреждена'));
    return null;
  }
  const definition = getTemplate(raw.id);
  const report = (at: string, message: string) => {
    if (strictParams) issues.error(at, message);
    else issues.warn(at, tr('{{0}}; пересборка по заготовке будет недоступна', [message]));
  };
  if (!definition) {
    report(`${path}.id`, tr('неизвестная заготовка «{{0}}»', [raw.id]));
    return strictParams ? null : { id: raw.id, params: {} };
  }

  const params: Record<string, string> = {};
  const given = isRecord(raw.params) ? raw.params : {};
  const read = (spec: ParamDef): void => {
    const value = given[spec.key];
    if (value === undefined) {
      // New selectors have legacy defaults. Keeping an omitted selector omitted also
      // preserves older canonical documents without inventing additional givens.
      if (spec.kind !== 'choice' || spec.role !== 'givens') params[spec.key] = spec.default;
      return;
    }
    if (!isString(value)) {
      report(`${path}.params.${spec.key}`, tr('значение параметра должно быть записано текстом'));
      params[spec.key] = spec.default;
      return;
    }
    if (spec.kind === 'choice') {
      if (!activeChoiceOptions(definition, spec, params).some((option) => option.value === value)) {
        report(`${path}.params.${spec.key}`, tr('недопустимое значение «{{0}}»', [value]));
        params[spec.key] = spec.default;
        return;
      }
      params[spec.key] = value;
      return;
    }
    const text = canonicalExpression(value);
    const parsed = tryParseExact(text);
    if (!parsed.ok) {
      report(`${path}.params.${spec.key}`, tr('«{{0}}» не разбирается: {{1}}', [value, parsed.error]));
      params[spec.key] = spec.default;
      return;
    }
    params[spec.key] = text;
  };
  // Resolve discriminators before choosing a branch. Inactive numeric drafts must
  // neither reject a valid figure nor quietly become extra mathematical givens.
  const dependsOn = (spec: ParamDef) => [
    ...Object.keys(spec.when ?? {}),
    ...(spec.kind === 'choice' ? spec.options.flatMap((option) => Object.keys(option.when ?? {})) : []),
  ];
  const selectors = new Set(definition.params.flatMap(dependsOn));
  const readSelectors = new Set<string>();
  const readSelector = (key: string): void => {
    if (readSelectors.has(key)) return;
    readSelectors.add(key);
    const spec = definition.params.find((candidate) => candidate.key === key);
    if (!spec) return;
    for (const dependency of dependsOn(spec)) readSelector(dependency);
    if (activeParams(definition, params).includes(spec)) read(spec);
  };
  for (const key of selectors) readSelector(key);
  const active = activeParams(definition, params);
  const activeKeys = new Set(active.map((spec) => spec.key));
  for (const spec of active) if (!selectors.has(spec.key)) read(spec);
  for (const key of selectors) if (!activeKeys.has(key)) delete params[key];
  for (const key of Object.keys(given)) {
    if (!definition.params.some((spec) => spec.key === key)) {
      issues.warn(`${path}.params.${key}`, tr('заготовка не знает такого параметра — значение отброшено'));
    } else if (!activeKeys.has(key)) {
      issues.warn(`${path}.params.${key}`, tr('параметр не используется при выбранных исходных данных — значение отброшено'));
    }
  }
  return { id: raw.id, params };
}

function parseSegments(raw: unknown, path: string, ids: ReadonlySet<string>, issues: Issues): Segment[] {
  if (raw === undefined) return [];
  if (!Array.isArray(raw)) {
    issues.error(path, tr('нужен список отрезков'));
    return [];
  }
  const segments: Segment[] = [];
  const seen = new Set<string>();
  for (const [index, item] of raw.entries()) {
    const at = `${path}[${index}]`;
    if (!isRecord(item)) {
      issues.error(at, tr('запись отрезка отсутствует или повреждена'));
      continue;
    }
    if (!isString(item.a) || !isString(item.b)) {
      issues.error(at, tr('нужны оба конца (a и b)'));
      continue;
    }
    if (item.a === item.b) {
      issues.error(at, tr('концы отрезка совпадают'));
      continue;
    }
    for (const end of [item.a, item.b]) {
      if (!ids.has(end)) issues.error(at, tr('точка «{{0}}» в сцене не найдена', [end]));
    }
    if (item.kind === 'edge') {
      issues.error(`${at}.kind`, tr('рёбра многогранника задаются гранями, а не отрезками'));
      continue;
    }
    if (item.kind !== undefined && item.kind !== 'drawn') {
      issues.error(`${at}.kind`, tr('отрезок записан неизвестным способом (ожидается drawn)'));
      continue;
    }
    const id = segmentId(item.a, item.b);
    if (seen.has(id)) {
      issues.error(at, tr('такой отрезок уже проведён'));
      continue;
    }
    if (item.color !== undefined && !isSegmentColor(item.color)) {
      issues.error(`${at}.color`, tr('неизвестный цвет «{{0}}»', [String(item.color)]));
      continue;
    }
    if (item.extend === true && item.arrow === true) {
      issues.error(at, tr('вектор не продолжается за конец: выберите стрелку или продолжение'));
      continue;
    }
    const trace = item.faceTrace === undefined ? null : faceTraceSource(item.faceTrace, `${at}.faceTrace`, issues);
    for (const ref of trace?.refs ?? []) {
      if (!ids.has(ref)) issues.error(`${at}.faceTrace`, tr('точка «{{0}}» в сцене не найдена', [ref]));
    }
    seen.add(id);
    segments.push({
      id,
      a: item.a,
      b: item.b,
      kind: 'drawn',
      ...(trace ? { faceTrace: trace } : {}),
      ...(item.extend === true ? { extend: true } : {}),
      ...(item.arrow === true ? { arrow: true } : {}),
      ...(item.bold === true ? { bold: true } : {}),
      ...(isSegmentColor(item.color) ? { color: item.color } : {}),
      ...(parseHidden(item.hidden, `${at}.hidden`, issues) ? { hidden: true as const } : {}),
      ...(parseDashed(item.dashed, `${at}.dashed`, issues) ? { dashed: true as const } : {}),
    });
  }
  return segments;
}

function parseCircles(raw: unknown, path: string, ids: ReadonlySet<string>, planeIds: ReadonlySet<string>, issues: Issues): SceneCircle[] {
  if (raw === undefined) return [];
  if (!Array.isArray(raw)) {
    issues.error(path, tr('нужен список окружностей'));
    return [];
  }
  const circles: SceneCircle[] = [];
  const seen = new Set<string>();
  for (const [index, item] of raw.entries()) {
    const at = `${path}[${index}]`;
    if (!isRecord(item)) {
      issues.error(at, tr('запись окружности отсутствует или повреждена'));
      continue;
    }
    if (!isOneOf(SCENE_CIRCLE_KINDS, item.kind)) {
      issues.error(`${at}.kind`, tr('неизвестный вид окружности «{{0}}»', [String(item.kind)]));
      continue;
    }
    let definition: CircleDefinition;
    if (item.kind === 'center-radius') {
      if (!isString(item.center) || !ids.has(item.center)) {
        issues.error(`${at}.center`, tr('Центр окружности не найден'));
        continue;
      }
      if (!isString(item.planeId) || !planeIds.has(item.planeId)) {
        issues.error(`${at}.planeId`, tr('Выбранная плоскость удалена'));
        continue;
      }
      const radius = parseBodyRadius(item.radius, `${at}.radius`, ids, issues);
      if (radius === null) continue;
      if (radius.kind !== 'expr' && radius.kind !== 'to-point') {
        issues.error(`${at}.radius`, tr('Укажите значение радиуса или расстояние между двумя точками'));
        continue;
      }
      definition = { kind: item.kind, center: item.center, planeId: item.planeId, radius };
    } else {
      const refs = refsOf(item.refs, `${at}.refs`, 3, issues);
      if (!refs) continue;
      for (const ref of refs) {
        if (!ids.has(ref)) issues.error(`${at}.refs`, tr('точка «{{0}}» в сцене не найдена', [ref]));
      }
      if (item.kind === 'three-point') {
        if (refs.length !== 3 || new Set(refs).size !== 3) {
          issues.error(`${at}.refs`, tr('Выберите три разные точки окружности'));
          continue;
        }
        definition = { kind: item.kind, refs: [refs[0], refs[1], refs[2]] };
      } else {
        definition = { kind: item.kind, refs };
      }
    }
    if (item.color !== undefined && !isSegmentColor(item.color)) {
      issues.error(`${at}.color`, tr('неизвестный цвет «{{0}}»', [String(item.color)]));
      continue;
    }
    const id = circleDefinitionId(definition);
    if (seen.has(id)) {
      const face = definition.kind === 'face-incircle' || definition.kind === 'face-circumcircle';
      issues.error(at, face ? tr('такая окружность у этой грани уже есть') : tr('Эта окружность уже построена'));
      continue;
    }
    seen.add(id);
    circles.push({
      ...definition,
      id,
      ...(item.bold === true ? { bold: true } : {}),
      ...(isSegmentColor(item.color) ? { color: item.color } : {}),
      ...(parseHidden(item.hidden, `${at}.hidden`, issues) ? { hidden: true as const } : {}),
    });
  }
  return circles;
}

/** Circumferences and supporting planes must be independent of the points they define. */
function validateConstructionDependencies(
  points: readonly ScenePoint[],
  circles: readonly SceneCircle[],
  sections: readonly SceneSection[],
  bodies: readonly SceneBody[],
  path: string,
  issues: Issues,
): void {
  const newCircles = circles.filter((circle) => circle.kind === 'three-point' || circle.kind === 'center-radius');
  const roundSectionIds = new Set(
    sections.filter((section) => section.target !== undefined && section.target !== SPACE_TARGET).map((section) => section.id),
  );
  const usedSections = points.map((point) => definitionCircleId(point.def)).filter((id) => id !== null && roundSectionIds.has(id));
  const supportingPlanes = points.flatMap((point) => {
    const section = definitionSectionId(point.def);
    return section === null ? [] : [section];
  });
  if (newCircles.length === 0 && usedSections.length === 0 && supportingPlanes.length === 0) return;

  const graph = new Map<string, string[]>();
  const pointKeys = (ids: readonly string[]) => ids.map((id) => `point:${id}`);
  for (const point of points) {
    const refs = pointKeys(definitionRefs(point.def));
    const circle = definitionCircleId(point.def);
    const body = definitionBodyId(point.def);
    const section = definitionSectionId(point.def);
    if (section !== null) refs.push(`section:${section}`);
    if (circle !== null) refs.push(roundSectionIds.has(circle) ? `section:${circle}` : `circle:${circle}`);
    if (body !== null) refs.push(`body:${body}`);
    graph.set(`point:${point.id}`, refs);
  }
  for (const circle of circles) {
    const refs = pointKeys(circlePointRefs(circle));
    if (circle.kind === 'center-radius') refs.push(`section:${circle.planeId}`);
    graph.set(`circle:${circle.id}`, refs);
  }
  for (const section of sections) {
    const refs = pointKeys(section.plane);
    if (section.target !== undefined && section.target !== SPACE_TARGET) refs.push(`body:${section.target}`);
    graph.set(`section:${section.id}`, refs);
  }
  for (const body of bodies) {
    graph.set(`body:${body.id}`, [...pointKeys(bodyRefs(body)), ...bodyBodyRefs(body).map((id) => `body:${id}`)]);
  }

  const checked = new Set<string>();
  const circumferenceRoots = [...newCircles.map((circle) => `circle:${circle.id}`), ...usedSections.map((id) => `section:${id}`)];
  for (const id of [...circumferenceRoots, ...supportingPlanes.map((id) => `section:${id}`)]) {
    const active = new Set<string>();
    const stack = [{ key: id, children: 0 }];
    while (stack.length > 0) {
      const current = stack[stack.length - 1];
      if (checked.has(current.key)) {
        stack.pop();
        continue;
      }
      active.add(current.key);
      const next = graph.get(current.key)?.[current.children++];
      if (next === undefined) {
        stack.pop();
        active.delete(current.key);
        checked.add(current.key);
      } else if (active.has(next)) {
        issues.error(
          path,
          circumferenceRoots.includes(id)
            ? tr('Окружность и её опорные построения ссылаются друг на друга по кругу')
            : tr('Плоскость и построенные на ней точки ссылаются друг на друга по кругу'),
        );
        return;
      } else {
        stack.push({ key: next, children: 0 });
      }
    }
  }
}

/**
 * Polyhedra on chosen points. The points are stored in the order the teacher named them; the
 * faces, and whether the polyhedron can be built at all, are decided by `resolvePolyhedra` from
 * the current coordinates (D-030), so a document with a point that has moved inside the body
 * must still open. What is checked is what does not depend on coordinates: the points exist in
 * the scene and do not repeat, and the derived id matches the recorded one (D-039).
 */
function parsePolyhedra(
  raw: unknown,
  path: string,
  ids: ReadonlySet<string>,
  sections: readonly SceneSection[],
  polygons: readonly ScenePolygon[],
  issues: Issues,
): ScenePolyhedron[] {
  if (raw === undefined) return [];
  if (!Array.isArray(raw)) {
    issues.error(path, tr('нужен список многогранников'));
    return [];
  }
  const polyhedra: ScenePolyhedron[] = [];
  const seen = new Set<string>();
  for (const [index, item] of raw.entries()) {
    const at = `${path}[${index}]`;
    if (!isRecord(item)) {
      issues.error(at, tr('запись многогранника отсутствует или повреждена'));
      continue;
    }
    const refs = refsOf(item.refs, `${at}.refs`, 4, issues);
    if (!refs) continue;
    let broken = false;
    for (const ref of refs) {
      if (!ids.has(ref)) {
        issues.error(`${at}.refs`, tr('точка «{{0}}» в сцене не найдена', [ref]));
        broken = true;
      }
    }
    if (new Set(refs).size !== refs.length) {
      issues.error(`${at}.refs`, tr('точки многогранника не должны повторяться'));
      broken = true;
    }
    if (item.color !== undefined && !isSegmentColor(item.color)) {
      issues.error(`${at}.color`, tr('неизвестный цвет «{{0}}»', [String(item.color)]));
      continue;
    }
    const id = polyhedronId(refs);
    if (item.id !== undefined && item.id !== id) {
      issues.error(`${at}.id`, tr('имя многогранника не совпадает с его точками'));
      continue;
    }
    if (seen.has(id)) {
      issues.error(at, tr('многогранник с этими вершинами уже есть'));
      continue;
    }
    seen.add(id);
    if (broken) continue;
    let pyramidBase: ScenePolyhedron['pyramidBase'];
    if (item.pyramidBase !== undefined) {
      const base = item.pyramidBase;
      const pyramidPath = `${at}.pyramidBase`;
      if (
        !isRecord(base) ||
        (base.kind !== 'section' && base.kind !== 'polygon') ||
        !isString(base.id) ||
        !isString(base.apex) ||
        !refs.includes(base.apex)
      ) {
        issues.error(pyramidPath, tr('Укажите многоугольное основание и вершину многогранника'));
        continue;
      }
      const exists =
        base.kind === 'section'
          ? sections.some((section) => section.id === base.id && section.target !== SPACE_TARGET)
          : polygons.some((polygon) => polygon.id === base.id);
      if (!exists) {
        issues.error(`${pyramidPath}.id`, tr('Основание пирамиды не найдено'));
        continue;
      }
      pyramidBase = { kind: base.kind, id: base.id, apex: base.apex };
    }
    polyhedra.push({
      id,
      refs,
      ...(pyramidBase ? { pyramidBase } : {}),
      ...(item.bold === true ? { bold: true } : {}),
      ...(isSegmentColor(item.color) ? { color: item.color } : {}),
      ...(parseHidden(item.hidden, `${at}.hidden`, issues) ? { hidden: true as const } : {}),
    });
  }
  return polyhedra;
}

/** Like other dependent constructions, a polygon that degenerates after an edit still opens. */
function parsePolygons(raw: unknown, path: string, ids: ReadonlySet<string>, issues: Issues): ScenePolygon[] {
  if (raw === undefined) return [];
  if (!Array.isArray(raw)) {
    issues.error(path, tr('нужен список многоугольников'));
    return [];
  }
  const polygons: ScenePolygon[] = [];
  const seen = new Set<string>();
  for (const [index, item] of raw.entries()) {
    const at = `${path}[${index}]`;
    if (!isRecord(item)) {
      issues.error(at, tr('запись отсутствует или повреждена'));
      continue;
    }
    const refs = refsOf(item.refs, `${at}.refs`, 3, issues);
    if (!refs) continue;
    if (refs.length > MAX_POLYGON_VERTICES) {
      issues.error(`${at}.refs`, polygonErrorText('vertex-count'));
      continue;
    }
    if (new Set(refs).size !== refs.length) {
      issues.error(`${at}.refs`, polygonErrorText('duplicate'));
      continue;
    }
    for (const ref of refs) {
      if (!ids.has(ref)) issues.error(`${at}.refs`, tr('точка «{{0}}» в сцене не найдена', [ref]));
    }
    if (item.name !== undefined && (!isString(item.name) || item.name.length > MAX_POLYGON_NAME_LENGTH)) {
      issues.error(`${at}.name`, isString(item.name) ? polygonErrorText('name') : tr('нужен текст'));
    }
    if (item.color !== undefined && !isSegmentColor(item.color)) {
      issues.error(`${at}.color`, tr('неизвестный цвет «{{0}}»', [String(item.color)]));
    }
    const id = polygonId(refs);
    if (item.id !== undefined && item.id !== id) {
      issues.error(`${at}.id`, tr('идентификатор многоугольника не совпадает с порядком его вершин'));
      continue;
    }
    if (seen.has(id)) {
      issues.error(at, tr('многоугольник с таким контуром уже есть'));
      continue;
    }
    seen.add(id);
    polygons.push({
      id,
      refs,
      ...(isString(item.name) && item.name.trim() ? { name: item.name } : {}),
      ...(item.bold === true ? { bold: true } : {}),
      ...(isSegmentColor(item.color) ? { color: item.color } : {}),
      ...(parseHidden(item.hidden, `${at}.hidden`, issues) ? { hidden: true as const } : {}),
    });
  }
  return polygons;
}

/**
 * Styling of faces: the colour the teacher painted a face with.
 *
 * The face itself is not stored — it comes from the hull (D-030) — so only the key is checked:
 * scene vertices, ascending, at least three. Whether that set matches a real face is not asked
 * here, just as it is not asked for an edge: a face can appear and disappear as the figure
 * changes, and a stale record simply stops painting anything.
 */
function parseFaceStyles(raw: unknown, path: string, ids: ReadonlySet<string>, issues: Issues): FaceStyleOverride[] {
  if (raw === undefined) return [];
  if (!Array.isArray(raw)) {
    issues.error(path, tr('нужен список оформления граней'));
    return [];
  }
  const styles: FaceStyleOverride[] = [];
  const seen = new Set<string>();
  for (const [index, item] of raw.entries()) {
    const at = `${path}[${index}]`;
    if (!isRecord(item) || !isString(item.key)) {
      issues.error(at, tr('запись цвета грани отсутствует или повреждена'));
      continue;
    }
    const corners = item.key.split('|');
    if (corners.length < 3 || corners.some((corner) => !ids.has(corner))) {
      issues.error(`${at}.key`, tr('грань «{{0}}» не соответствует вершинам сцены', [item.key]));
      continue;
    }
    if (canonicalFaceKey(corners) !== item.key) {
      issues.error(`${at}.key`, tr('вершины грани должны идти в алфавитном порядке'));
      continue;
    }
    if (!isSegmentColor(item.color)) {
      issues.error(`${at}.color`, tr('неизвестный цвет «{{0}}»', [String(item.color)]));
      continue;
    }
    // "default" is the absence of paint, and it is expressed by the absence of a record. Two
    // records for one and the same state would split "not painted" into two spellings.
    if (item.color === 'default') {
      issues.error(`${at}.color`, tr('у незакрашенной грани цвет не записывается вовсе, даже «обычный»'));
      continue;
    }
    if (seen.has(item.key)) {
      issues.error(at, tr('у этой грани уже задан цвет'));
      continue;
    }
    seen.add(item.key);
    styles.push({ key: item.key, color: item.color });
  }
  return styles;
}

/**
 * Sections by a plane. The definition is stored — the plane as it was given (three points, or
 * points with lines or a plane it is parallel to, D-097) — and the same is what is checked:
 * whether the plane exists and really cuts the figure is decided afterwards by
 * `resolveSections` from the current coordinates, and a document with a failed section must
 * still open, together with the reason.
 */
function parseSections(raw: unknown, path: string, ids: ReadonlySet<string>, bodyIds: ReadonlySet<string>, issues: Issues): SceneSection[] {
  if (raw === undefined) return [];
  if (!Array.isArray(raw)) {
    issues.error(path, tr('нужен список сечений'));
    return [];
  }
  const sections: SceneSection[] = [];
  const seen = new Set<string>();
  for (const [index, item] of raw.entries()) {
    const at = `${path}[${index}]`;
    if (!isRecord(item)) {
      issues.error(at, tr('запись сечения отсутствует или повреждена'));
      continue;
    }
    // A plane of the coordinate frame is held only by a plane in space (D-103).
    const form =
      item.target === SPACE_TARGET ? pointPlaneFormPart(item.form, `${at}.form`, issues) : planeFormPart(item.form, `${at}.form`, issues);
    if (!form.ok) continue;
    if (!Array.isArray(item.plane) || !item.plane.every(isString) || (form.form === undefined && item.plane.length !== 3)) {
      issues.error(
        `${at}.plane`,
        form.form === undefined ? tr('нужны три точки секущей плоскости') : tr('нужен список точек секущей плоскости'),
      );
      continue;
    }
    const plane = [...item.plane] as string[];
    const ref = parsePlaneRef(plane, form.form, item.equation, `${at}.plane`, `${at}.equation`, issues);
    if (!ref) continue;
    let broken = false;
    for (const id of plane) {
      if (!ids.has(id)) {
        issues.error(`${at}.plane`, tr('точка «{{0}}» в сцене не найдена', [id]));
        broken = true;
      }
    }
    // What is cut. An absent field means the polyhedron — exactly like an empty task field —
    // and the name of a round body means that body. There can be no third option: an unknown
    // name is not "ignored", it is reported (D-075).
    let target: string | undefined;
    if (item.target !== undefined) {
      if (!isString(item.target)) {
        issues.error(`${at}.target`, tr('нужно имя того, что рассекается'));
        continue;
      }
      if (item.target !== SPACE_TARGET && !bodyIds.has(item.target)) {
        issues.error(`${at}.target`, tr('неизвестно, что рассекает сечение: «{{0}}»', [item.target]));
        continue;
      }
      target = item.target;
    }
    if (item.color !== undefined && !isSegmentColor(item.color)) {
      issues.error(`${at}.color`, tr('неизвестный цвет «{{0}}»', [String(item.color)]));
      continue;
    }
    // «Параллельный перенос»: the same error policy as `target` beside it, because the
    // share decides which plane is cut — see `sharePart`.
    const shift = sharePart(item.shift, `${at}.shift`, issues);
    if (!shift.ok) continue;
    const id = sectionId(ref, target);
    if (seen.has(id)) {
      issues.error(at, tr('сечение этой плоскостью уже есть'));
      continue;
    }
    seen.add(id);
    if (broken) continue;
    sections.push({
      id,
      plane,
      ...(ref.form === undefined ? {} : { form: ref.form }),
      ...(ref.equation === undefined ? {} : { equation: ref.equation }),
      ...(target === undefined ? {} : { target }),
      ...(target === SPACE_TARGET && isString(item.name) && item.name !== '' ? { name: item.name } : {}),
      ...(shift.value === undefined ? {} : { shift: shift.value }),
      ...(item.bold === true ? { bold: true } : {}),
      ...(isSegmentColor(item.color) ? { color: item.color } : {}),
      ...(parseHidden(item.hidden, `${at}.hidden`, issues) ? { hidden: true as const } : {}),
    });
  }
  return sections;
}

/**
 * The marks of a scene. Structure is checked here (known kind, point ids that exist, a count of 1..3,
 * at least two lines); whether a claim is true is not: a document whose mark an edit made false must still
 * open, with the reason, so truth is decided from the coordinates (`marksTruth`).
 */
function parseMarks(raw: unknown, path: string, ids: ReadonlySet<string>, issues: Issues): SceneMark[] {
  if (raw === undefined) return [];
  if (!Array.isArray(raw)) {
    issues.error(path, tr('нужен список отметок'));
    return [];
  }
  const marks: SceneMark[] = [];
  const seen = new Set<string>();
  const pointIdAt = (value: unknown, at: string): string | null => {
    if (!isString(value)) {
      issues.error(at, tr('не указана точка'));
      return null;
    }
    if (!ids.has(value)) {
      issues.error(at, tr('точка «{{0}}» в сцене не найдена', [value]));
      return null;
    }
    return value;
  };
  const countAt = (value: unknown, at: string): MarkCount | null => {
    if (value === 1 || value === 2 || value === 3) return value;
    issues.error(at, tr('число штрихов — 1, 2 или 3'));
    return null;
  };
  for (const [index, item] of raw.entries()) {
    const at = `${path}[${index}]`;
    if (!isRecord(item)) {
      issues.error(at, tr('запись отметки отсутствует или повреждена'));
      continue;
    }
    if (item.color !== undefined && !isSegmentColor(item.color)) {
      issues.error(`${at}.color`, tr('неизвестный цвет «{{0}}»', [String(item.color)]));
      continue;
    }
    const common = {
      ...(isSegmentColor(item.color) ? { color: item.color } : {}),
      ...(parseHidden(item.hidden, `${at}.hidden`, issues) ? { hidden: true as const } : {}),
    };
    let mark: NewMark | null = null;
    if (item.kind === 'angle' || item.kind === 'right-angle') {
      const apex = pointIdAt(item.at, `${at}.at`);
      const first = pointIdAt(item.a, `${at}.a`);
      const second = pointIdAt(item.b, `${at}.b`);
      const arcs = item.kind === 'angle' ? countAt(item.arcs, `${at}.arcs`) : 1;
      if (apex && first && second && arcs) {
        mark =
          item.kind === 'angle'
            ? { kind: 'angle', at: apex, a: first, b: second, arcs, ...common }
            : { kind: 'right-angle', at: apex, a: first, b: second, ...common };
      }
    } else if (item.kind === 'equal' || item.kind === 'parallel') {
      const lines: MarkLine[] = [];
      let sound = Array.isArray(item.lines) && item.lines.length >= 2;
      if (!sound) issues.error(`${at}.lines`, tr('нужно не меньше двух прямых'));
      else {
        for (const [lineIndex, line] of (item.lines as unknown[]).entries()) {
          const ends =
            Array.isArray(line) && line.length === 2
              ? line.map((end, endIndex) => pointIdAt(end, `${at}.lines[${lineIndex}][${endIndex}]`))
              : null;
          if (!ends) issues.error(`${at}.lines[${lineIndex}]`, tr('прямая задаётся двумя точками'));
          if (!ends || !ends[0] || !ends[1]) sound = false;
          else lines.push([ends[0], ends[1]]);
        }
      }
      const count = sound
        ? countAt(item.kind === 'equal' ? item.ticks : item.arrows, `${at}.${item.kind === 'equal' ? 'ticks' : 'arrows'}`)
        : null;
      if (sound && count) {
        mark =
          item.kind === 'equal' ? { kind: 'equal', lines, ticks: count, ...common } : { kind: 'parallel', lines, arrows: count, ...common };
      }
    } else issues.error(`${at}.kind`, tr('неизвестный вид отметки «{{0}}»', [String(item.kind)]));
    if (!mark) continue;
    const id = newMarkId(mark);
    if (seen.has(id)) {
      issues.error(at, tr('такая отметка уже есть'));
      continue;
    }
    seen.add(id);
    marks.push({ ...mark, id } as SceneMark);
  }
  return marks;
}

/**
 * A body's radius: an expression, the distance between two points, or the radius of a face's
 * circle.
 */
function parseBodyRadius(raw: unknown, path: string, ids: ReadonlySet<string>, issues: Issues): BodyRadius | null {
  if (!isRecord(raw)) return issues.error(path, tr('запись радиуса отсутствует или повреждена'));
  switch (raw.kind) {
    case 'expr': {
      const value = expression(raw.value, `${path}.value`, issues);
      return value === null ? null : { kind: 'expr', value };
    }
    case 'to-point': {
      if (!isString(raw.from) || !isString(raw.to)) return issues.error(path, tr('нужны обе точки радиуса (from и to)'));
      for (const ref of [raw.from, raw.to]) {
        if (!ids.has(ref)) issues.error(path, tr('точка «{{0}}» в сцене не найдена', [ref]));
      }
      return { kind: 'to-point', from: raw.from, to: raw.to };
    }
    case 'to-plane': {
      if (!isString(raw.from)) return issues.error(`${path}.from`, tr('не указана начальная точка (from)'));
      if (!ids.has(raw.from)) issues.error(`${path}.from`, tr('точка «{{0}}» в сцене не найдена', [raw.from]));
      const refs = refsOf(raw.refs, `${path}.refs`, 3, issues);
      if (!refs) return null;
      for (const ref of refs) {
        if (!ids.has(ref)) issues.error(`${path}.refs`, tr('точка «{{0}}» в сцене не найдена', [ref]));
      }
      return { kind: 'to-plane', from: raw.from, refs };
    }
    case 'body-radius': {
      if (!isString(raw.bodyId)) return issues.error(`${path}.bodyId`, tr('не указано тело'));
      if (raw.factor === undefined) return { kind: 'body-radius', bodyId: raw.bodyId };
      const factor = expression(raw.factor, `${path}.factor`, issues);
      if (factor === null) return null;
      const parsed = tryParseExact(factor);
      if (parsed.ok && radSign(parsed.value) <= 0) return issues.error(`${path}.factor`, tr('множитель радиуса должен быть положительным'));
      return { kind: 'body-radius', bodyId: raw.bodyId, factor };
    }
    case 'face-incircle':
    case 'face-circumcircle': {
      const refs = refsOf(raw.refs, `${path}.refs`, 3, issues);
      if (!refs) return null;
      for (const ref of refs) {
        if (!ids.has(ref)) issues.error(`${path}.refs`, tr('точка «{{0}}» в сцене не найдена', [ref]));
      }
      return { kind: raw.kind, refs };
    }
    default:
      return issues.error(`${path}.kind`, tr('неизвестный способ задания радиуса «{{0}}»', [String(raw.kind)]));
  }
}

/**
 * A radius taken from another body needs that body to exist, to be another one, and not to lead
 * back. Each body names at most one other, so a chain is walked from every body and a cycle is
 * a walk that returns.
 */
function checkBodyRadii(bodies: readonly SceneBody[], rawIndex: ReadonlyMap<string, number>, path: string, issues: Issues): void {
  const byId = new Map(bodies.map((body) => [body.id, body]));
  const reaches = (from: string, goal: string): boolean => {
    const seen = new Set<string>();
    const stack = [from];
    while (stack.length > 0) {
      const id = stack.pop() as string;
      if (id === goal) return true;
      if (seen.has(id)) continue;
      seen.add(id);
      const body = byId.get(id);
      if (body) stack.push(...bodyBodyRefs(body));
    }
    return false;
  };
  for (const body of bodies) {
    const at = `${path}[${rawIndex.get(body.id)}].radius.bodyId`;
    for (const next of bodyBodyRefs(body)) {
      if (next === body.id) {
        issues.error(at, tr('тело не может брать радиус у самого себя'));
      } else if (!byId.has(next)) {
        issues.error(at, tr('тело «{{0}}», радиус которого взят, в сцене не найдено', [next]));
      } else if (reaches(next, body.id)) {
        issues.error(at, tr('радиусы тел ссылаются друг на друга по кругу'));
      }
    }
  }
}

function parseBodies(raw: unknown, path: string, ids: ReadonlySet<string>, issues: Issues): SceneBody[] {
  if (raw === undefined) return [];
  if (!Array.isArray(raw)) {
    issues.error(path, tr('нужен список круглых тел'));
    return [];
  }
  const bodies: SceneBody[] = [];
  const seenIds = new Set<string>();
  const seenDefinitions = new Set<string>();
  const rawIndex = new Map<string, number>();
  for (const [index, item] of raw.entries()) {
    const at = `${path}[${index}]`;
    if (!isRecord(item)) {
      issues.error(at, tr('запись тела отсутствует или повреждена'));
      continue;
    }
    if (item.kind !== 'cylinder' && item.kind !== 'cone' && item.kind !== 'frustum' && item.kind !== 'sphere') {
      issues.error(`${at}.kind`, tr('неизвестное круглое тело «{{0}}»', [String(item.kind)]));
      continue;
    }
    if (item.color !== undefined && !isSegmentColor(item.color)) {
      issues.error(`${at}.color`, tr('неизвестный цвет «{{0}}»', [String(item.color)]));
      continue;
    }
    const radius = parseBodyRadius(item.radius, `${at}.radius`, ids, issues);
    if (!radius) continue;

    const anchor = (key: string): string | null => {
      const value = item[key];
      if (!isString(value)) return issues.error(`${at}.${key}`, tr('не указана точка'));
      if (!ids.has(value)) issues.error(`${at}.${key}`, tr('точка «{{0}}» в сцене не найдена', [value]));
      return value;
    };

    const style = {
      ...(item.bold === true ? { bold: true as const } : {}),
      ...(isSegmentColor(item.color) ? { color: item.color } : {}),
      ...(parseHidden(item.hidden, `${at}.hidden`, issues) ? { hidden: true as const } : {}),
    };

    let body: NewBody | null = null;
    if (item.kind === 'sphere') {
      const center = anchor('center');
      if (center) body = { kind: 'sphere', center, radius, ...style };
    } else if (item.kind === 'cylinder') {
      const base = anchor('base');
      const top = anchor('top');
      if (base && top) body = { kind: 'cylinder', base, top, radius, ...style };
    } else if (item.kind === 'frustum') {
      const base = anchor('base');
      const top = anchor('top');
      const topRadius = parseBodyRadius(item.topRadius, `${at}.topRadius`, ids, issues);
      if (base && top && topRadius) body = { kind: 'frustum', base, top, radius, topRadius, ...style };
    } else {
      const base = anchor('base');
      const apex = anchor('apex');
      if (base && apex) body = { kind: 'cone', base, apex, radius, ...style };
    }
    if (!body) continue;

    const id = optionalString(item.id)?.trim() || bodyId(body);
    if (seenIds.has(id)) {
      issues.error(`${at}.id`, tr('идентификатор «{{0}}» повторяется', [id]));
      continue;
    }
    const definition = bodyDefinitionKey(body);
    if (seenDefinitions.has(definition)) {
      issues.error(at, tr('такое тело в сцене уже есть'));
      continue;
    }
    seenIds.add(id);
    seenDefinitions.add(definition);
    bodies.push({ ...body, id } as SceneBody);
    rawIndex.set(id, index);
  }
  checkBodyRadii(bodies, rawIndex, path, issues);
  return bodies;
}

function parseFaces(raw: unknown, path: string, ids: ReadonlySet<string>, issues: Issues): string[][] | null {
  if (raw === undefined || raw === null) return null;
  if (!Array.isArray(raw)) {
    issues.error(path, tr('нужен список граней'));
    return null;
  }
  const faces: string[][] = [];
  for (const [index, face] of raw.entries()) {
    const at = `${path}[${index}]`;
    if (!Array.isArray(face) || !face.every(isString)) {
      issues.error(at, tr('грань — список имён точек по кругу'));
      continue;
    }
    const list = face as string[];
    if (list.length < 3) {
      issues.error(at, tr('в грани должно быть не менее трёх точек'));
      continue;
    }
    if (new Set(list).size !== list.length) {
      issues.error(at, tr('точка входит в грань дважды'));
      continue;
    }
    const missing = list.filter((id) => !ids.has(id));
    if (missing.length > 0) {
      issues.error(at, tr('в сцене нет точек: {{0}}', [missing.join(', ')]));
      continue;
    }
    faces.push([...list]);
  }
  return faces.length > 0 ? faces : null;
}

function parseEdgeStyles(raw: unknown, path: string, ids: ReadonlySet<string>, issues: Issues): EdgeStyleOverride[] {
  if (raw === undefined) return [];
  if (!Array.isArray(raw)) {
    issues.error(path, tr('нужен список оформления рёбер'));
    return [];
  }
  const styles: EdgeStyleOverride[] = [];
  for (const [index, item] of raw.entries()) {
    const at = `${path}[${index}]`;
    if (!isRecord(item) || !isString(item.key)) {
      issues.error(at, tr('запись оформления ребра отсутствует или повреждена'));
      continue;
    }
    const ends = item.key.split('|');
    if (ends.length !== 2 || ends.some((end) => !ids.has(end))) {
      issues.error(`${at}.key`, tr('ребро «{{0}}» не соответствует двум точкам сцены', [item.key]));
      continue;
    }
    if (canonicalEdgeKey(ends[0], ends[1]) !== item.key) {
      issues.error(`${at}.key`, tr('концы ребра должны идти в алфавитном порядке'));
      continue;
    }
    if (item.color !== undefined && !isSegmentColor(item.color)) {
      issues.error(`${at}.color`, tr('неизвестный цвет «{{0}}»', [String(item.color)]));
      continue;
    }
    // The key is sorted by id and says nothing about direction, so the arrow names its own
    // end. Any other id would describe a vector along some other line entirely.
    if (item.arrowTo !== undefined && !(isString(item.arrowTo) && ends.includes(item.arrowTo))) {
      issues.error(`${at}.arrowTo`, tr('стрелка «{{0}}» не на конце ребра «{{1}}»', [String(item.arrowTo), item.key]));
      continue;
    }
    // The same refusal a drawn line gets for the same contradiction: a vector ends at its
    // arrowhead and goes no further.
    if (item.extend === true && item.arrowTo !== undefined) {
      issues.error(at, tr('вектор не продолжается за конец: выберите стрелку или продолжение'));
      continue;
    }
    styles.push({
      key: item.key,
      ...(isSegmentColor(item.color) ? { color: item.color } : {}),
      ...(item.bold === true ? { bold: true } : {}),
      ...(item.extend === true ? { extend: true as const } : {}),
      ...(isString(item.arrowTo) ? { arrowTo: item.arrowTo } : {}),
    });
  }
  return styles;
}

function parseScene(raw: unknown, path: string, issues: Issues): Scene | null {
  if (!isRecord(raw)) return issues.error(path, tr('запись чертежа отсутствует или повреждена'));

  const listed = raw.points;
  const extra = raw.extraPoints;
  if (listed !== undefined && extra !== undefined) {
    return issues.error(`${path}.extraPoints`, tr('при полном списке точек фигуры дополнительные точки отдельно не задаются'));
  }
  const fromTemplate = listed === undefined;
  const template = parseTemplate(raw.template, `${path}.template`, issues, { strictParams: fromTemplate });
  if (fromTemplate && !template) {
    return issues.error(`${path}.points`, tr('нужен список точек либо заготовка, по которой их построить'));
  }

  let points: ScenePoint[] = [];
  if (fromTemplate && template) {
    const built = sceneFromTemplate(template.id, template.params);
    if (!built.ok) return issues.error(`${path}.template`, built.error);
    points = built.scene.points;
    if (extra !== undefined) {
      const added = parsePoints(extra, `${path}.extraPoints`, issues);
      if (!added) return null;
      const used = new Set(points.map((point) => point.id));
      const names = new Set(points.map((point) => point.name));
      for (const point of added) {
        if (names.has(point.name)) {
          issues.error(`${path}.extraPoints`, tr('имя «{{0}}» уже занято вершиной заготовки', [point.name]));
          continue;
        }
        if (used.has(point.id)) {
          issues.error(`${path}.extraPoints`, tr('идентификатор «{{0}}» уже занят вершиной заготовки', [point.id]));
          continue;
        }
        used.add(point.id);
        names.add(point.name);
        points.push(point);
      }
    }
  } else {
    const parsed = parsePoints(listed, `${path}.points`, issues);
    if (!parsed) return null;
    points = parsed;
  }

  const ids = new Set(points.map((point) => point.id));
  for (const point of points) {
    for (const ref of definitionRefs(point.def)) {
      if (!ids.has(ref)) issues.error(`${path} → ${point.name}`, tr('определение ссылается на несуществующую точку «{{0}}»', [ref]));
    }
  }

  const segments = parseSegments(raw.segments, `${path}.segments`, ids, issues);
  // The document's faces no longer define anything, but they must still be parsed: a face of
  // two points or a reference to a nonexistent vertex is the error of whoever wrote the file.
  // Reconciling with the hull costs more and lives on file import (`readDocumentFile`).
  parseFaces(raw.faces, `${path}.faces`, ids, issues);
  const polygons = parsePolygons(raw.polygons, `${path}.polygons`, ids, issues);
  const bodies = parseBodies(raw.bodies, `${path}.bodies`, ids, issues);
  const sections = parseSections(raw.sections, `${path}.sections`, ids, new Set(bodies.map((body) => body.id)), issues);
  const planeIds = new Set(sections.filter((section) => section.target === SPACE_TARGET).map((section) => section.id));
  const circles = parseCircles(raw.circles, `${path}.circles`, ids, planeIds, issues);
  const circleIds = new Set([
    ...circles.map((circle) => circle.id),
    ...sections.filter((section) => section.target !== undefined && section.target !== SPACE_TARGET).map((section) => section.id),
  ]);
  for (const point of points) {
    const supportingCircleId = definitionCircleId(point.def);
    if (supportingCircleId !== null && !circleIds.has(supportingCircleId)) {
      issues.error(`${path} → ${point.name}`, tr('определение ссылается на несуществующую окружность «{{0}}»', [supportingCircleId]));
    }
  }
  const bodiesById = new Map(bodies.map((body) => [body.id, body]));
  // Surface definitions depend on a solid rather than on point ids. The solid must exist
  // and provide that surface: a sphere has no cap and a cone has no top cap.
  for (const point of points) {
    const supportingBodyId = definitionBodyId(point.def);
    if (supportingBodyId === null) continue;
    const body = bodiesById.get(supportingBodyId);
    if (!body) {
      issues.error(`${path} → ${point.name}`, tr('определение ссылается на несуществующее тело «{{0}}»', [supportingBodyId]));
      continue;
    }
    if (point.def.kind === 'cone-sphere-center' && body.kind !== 'cone') {
      issues.error(`${path} → ${point.name}`, tr('центр шара конуса ссылается не на конус'));
    }
    if (point.def.kind === 'cross-sphere' && body.kind !== 'sphere') {
      issues.error(`${path} → ${point.name}`, tr('точка пересечения со сферой ссылается на другое круглое тело'));
    }
    // `definitionBodyId` and this guard are both exhaustive; the latter narrows the union
    // for surface compatibility without duplicating the list of body-dependent kinds.
    if (!isBodySurfaceDef(point.def)) continue;
    const surface = bodyDefSurface(point.def);
    if (body.kind === 'sphere' ? surface !== 'sphere' : surface === 'sphere') {
      issues.error(`${path} → ${point.name}`, tr('вид поверхности не соответствует круглому телу'));
    }
    if (body.kind === 'cone' && surface === 'top') {
      issues.error(`${path} → ${point.name}`, tr('у конуса нет верхнего основания'));
    }
  }
  const edgeStyles = parseEdgeStyles(raw.edgeStyles, `${path}.edgeStyles`, ids, issues);
  const faceStyles = parseFaceStyles(raw.faceStyles, `${path}.faceStyles`, ids, issues);
  const sectionsById = new Set(sections.map((section) => section.id));
  for (const point of points) {
    const sectionId = definitionSectionId(point.def);
    if (sectionId !== null && !sectionsById.has(sectionId)) {
      issues.error(`${path} → ${point.name}`, tr('определение ссылается на несуществующую плоскость «{{0}}»', [sectionId]));
    }
  }
  const polyhedra = parsePolyhedra(raw.polyhedra, `${path}.polyhedra`, ids, sections, polygons, issues);
  if (!issues.failed) validateConstructionDependencies(points, circles, sections, bodies, path, issues);
  const marks = parseMarks(raw.marks, `${path}.marks`, ids, issues);
  const teacherSolution = parseTeacherSolution(raw.teacherSolution, `${path}.teacherSolution`, issues);
  const sketch = parseSketch(raw.sketch, `${path}.sketch`, issues);

  if (raw.title !== undefined && !isString(raw.title)) issues.error(`${path}.title`, tr('название должно быть записано текстом'));

  if (issues.failed) return null;
  return withTeacherSolution<Scene>(
    {
      title: (optionalString(raw.title) ?? '').trim(),
      template,
      points,
      segments,
      circles,
      polyhedra,
      ...(polygons.length > 0 ? { polygons } : {}),
      sections,
      bodies,
      ...(marks.length > 0 ? { marks } : {}),
      edgeStyles,
      faceStyles,
      sketch,
    },
    teacherSolution ?? null,
  );
}

// ───────────────────────────── statement ─────────────────────────────

/**
 * A reference to a vanished point is not a file error but a state the platform creates
 * itself: the point the statement mentioned was deleted. Such a document must stay readable,
 * or a saved work would stop opening. The reference remains a visible error in the statement
 * editor — that is where it is fixed (D-012).
 */
function parseStatementReference(
  value: unknown,
  path: string,
  ids: ReadonlySet<string>,
  bodies: ReadonlySet<string>,
  polyhedra: ReadonlySet<string>,
  issues: Issues,
): StatementReference | null {
  if (!isRecord(value)) return issues.error(path, tr('запись ссылки в условии отсутствует или повреждена'));
  if (value.clause !== undefined) {
    if (value.kind !== 'parameter') {
      return issues.error(`${path}.clause`, tr('Полная запись исходных данных доступна только для ссылки на параметр.'));
    }
    if (typeof value.clause !== 'boolean') return issues.error(`${path}.clause`, tr('нужно значение «да» или «нет» (true или false)'));
  }
  if (value.definition !== undefined) {
    if (value.kind !== 'figure' && value.kind !== 'point') {
      return issues.error(`${path}.definition`, tr('Определение можно включить только в ссылку на фигуру или точку.'));
    }
    if (typeof value.definition !== 'boolean')
      return issues.error(`${path}.definition`, tr('нужно значение «да» или «нет» (true или false)'));
  }
  const wording = value.wording;
  const invalidWording = () => issues.error(`${path}.wording`, tr('Неизвестная форма записи ссылки в условии.'));
  if (wording !== undefined && value.kind !== 'point' && value.kind !== 'taskField') return invalidWording();
  const definition = value.definition === true ? { definition: true as const } : {};
  const known = (id: string, at: string): boolean => {
    if (!ids.has(id)) issues.warn(at, tr('ссылка на точку «{{0}}», которой нет в сцене — её нужно заменить или удалить', [id]));
    return true;
  };
  switch (value.kind) {
    case 'figure':
      return { kind: 'figure', ...definition };
    case 'point':
      if (!isString(value.pointId) || value.pointId === '') return issues.error(path, tr('в ссылке не указана точка'));
      if (wording !== undefined && (value.definition !== true || !isOneOf(STATEMENT_POINT_WORDINGS, wording))) return invalidWording();
      return known(value.pointId, path)
        ? { kind: 'point', pointId: value.pointId, ...definition, ...(wording === undefined ? {} : { wording }) }
        : null;
    case 'line':
      if (!isString(value.a) || !isString(value.b) || value.a === value.b) return issues.error(path, tr('нужны две разные точки прямой'));
      return known(value.a, path) && known(value.b, path) ? { kind: 'line', a: value.a, b: value.b } : null;
    case 'face': {
      if (!Array.isArray(value.refs) || !value.refs.every(isString) || value.refs.length < 3) {
        return issues.error(path, tr('грань задаётся не менее чем тремя точками'));
      }
      const refs = value.refs as string[];
      if (new Set(refs).size !== refs.length) return issues.error(path, tr('точка входит в грань дважды'));
      return refs.every((id) => known(id, path)) ? { kind: 'face', refs: [...refs] } : null;
    }
    case 'body':
      if (!isString(value.bodyId) || value.bodyId === '') return issues.error(path, tr('в ссылке не указано тело'));
      // As with a point: a vanished body is a state the platform creates itself, so it is a
      // warning, not a refusal to open the document (D-012).
      if (!bodies.has(value.bodyId)) {
        issues.warn(path, tr('ссылка на тело «{{0}}», которого нет в сцене — его нужно заменить или удалить', [value.bodyId]));
      }
      return { kind: 'body', bodyId: value.bodyId };
    case 'polyhedron':
      if (!isString(value.polyhedronId) || value.polyhedronId === '') return issues.error(path, tr('в ссылке не указан многогранник'));
      // Like a body: a vanished polyhedron is a state the platform makes itself.
      if (!polyhedra.has(value.polyhedronId)) {
        issues.warn(
          path,
          tr('ссылка на многогранник «{{0}}», которого нет в сцене — его нужно заменить или удалить', [value.polyhedronId]),
        );
      }
      return { kind: 'polyhedron', polyhedronId: value.polyhedronId };
    case 'parameter':
      if (!isString(value.key) || value.key === '') return issues.error(path, tr('не указан параметр'));
      return value.clause === true ? { kind: 'parameter', key: value.key, clause: true } : { kind: 'parameter', key: value.key };
    case 'taskField':
      if (!isString(value.key) || value.key === '') return issues.error(path, tr('не указано поле задачи'));
      if (wording !== undefined && !isOneOf(STATEMENT_FIELD_WORDINGS, wording)) return invalidWording();
      return { kind: 'taskField', key: value.key, ...(wording === undefined ? {} : { wording }) };
    default:
      return issues.error(`${path}.kind`, tr('неизвестный вид ссылки «{{0}}»', [String(value.kind)]));
  }
}

function parseStatementNodes(
  raw: unknown,
  path: string,
  ids: ReadonlySet<string>,
  bodies: ReadonlySet<string>,
  polyhedra: ReadonlySet<string>,
  issues: Issues,
): StatementNode[] | null {
  if (!Array.isArray(raw)) return issues.error(path, tr('текст условия отсутствует или повреждён'));
  const nodes: StatementNode[] = [];
  const used = new Set<string>();
  for (const [index, item] of raw.entries()) {
    const at = `${path}[${index}]`;
    if (!isRecord(item)) {
      issues.error(at, tr('часть текста условия повреждена'));
      continue;
    }
    // A node's id is needed only for stability while editing — if it is missing, one is issued.
    let id = optionalString(item.id) ?? '';
    if (id !== '' && used.has(id)) {
      issues.error(`${at}.id`, tr('идентификатор «{{0}}» повторяется', [id]));
      continue;
    }
    if (id === '') {
      id = `statement-${index}`;
      while (used.has(id)) id += '_';
    }
    used.add(id);
    if (item.kind === 'text') {
      if (!isString(item.text)) {
        issues.error(`${at}.text`, tr('текст повреждён'));
        continue;
      }
      nodes.push({ id, kind: 'text', text: item.text });
      continue;
    }
    if (item.kind === 'reference') {
      const reference = parseStatementReference(item.reference, `${at}.reference`, ids, bodies, polyhedra, issues);
      if (reference) nodes.push({ id, kind: 'reference', reference });
      continue;
    }
    issues.error(`${at}.kind`, tr('часть условия должна быть текстом или ссылкой (text или reference)'));
  }
  if (nodes.length === 0) issues.error(path, tr('условие не может быть пустым'));
  return issues.failed ? null : nodes;
}

/**
 * Whether statement nodes read as the document reads them. A reference to a vanished point is
 * only a remark there (D-012), so it passes here as well.
 */
export function isWellFormedStatementNodes(nodes: readonly StatementNode[]): boolean {
  const none = new Set<string>();
  return parseStatementNodes(nodes, 'nodes', none, none, none, new Issues()) !== null;
}

/** The same for one reference, as `replace-statement-reference` carries it. */
export function isWellFormedStatementReference(reference: StatementReference): boolean {
  const none = new Set<string>();
  return parseStatementReference(reference, 'reference', none, none, none, new Issues()) !== null;
}

function parseStatement(raw: unknown, path: string, scene: Scene, issues: Issues, taskKind: TaskKind): StoredStatementState | null {
  const ids = new Set(scene.points.map((point) => point.id));
  const bodies = new Set(scene.bodies.map((body) => body.id));
  const polyhedra = new Set(scene.polyhedra.map((polyhedron) => polyhedron.id));

  // Short form: a string with placeholders — the same one as in the taskbook.
  if (isString(raw)) {
    const byName = new Map(scene.points.map((point) => [point.name, point.id]));
    const compiled = compileStatementTemplate(raw, (name) => byName.get(name) ?? null);
    if (!compiled.ok) return issues.error(path, compiled.error);
    return { mode: 'scene', nodes: compiled.nodes, edited: false };
  }

  if (!isRecord(raw)) return issues.error(path, tr('условие отсутствует или повреждено'));
  const parts = raw.parts === undefined ? undefined : parseStatementQuestionParts(raw.parts, `${path}.parts`, taskKind, ids, issues);
  if (parts === null) return null;
  const extra = parts ? { parts } : {};
  if (raw.mode === 'generated') {
    if (!isRecord(raw.generator)) return issues.error(`${path}.generator`, tr('Не указан источник автоматического условия.'));
    if (raw.generator.kind === 'scene') {
      const commonGivens = raw.generator.commonGivens;
      if (commonGivens !== undefined && !isString(commonGivens))
        return issues.error(`${path}.generator.commonGivens`, tr('Исходные данные должны быть записаны текстом.'));
      return { mode: 'generated', generator: { kind: 'scene', ...(commonGivens === undefined ? {} : { commonGivens }) }, ...extra };
    }
    if (raw.generator.kind === 'library' && isString(raw.generator.taskId) && findLibraryTask(raw.generator.taskId)) {
      if (parts) return issues.error(`${path}.parts`, tr('Подпункты требуют собственного условия.'));
      return { mode: 'generated', generator: { kind: 'library', taskId: raw.generator.taskId } };
    }
    return issues.error(`${path}.generator`, tr('Источник автоматического условия не поддерживается.'));
  }
  const edited = raw.edited === true;
  if (raw.mode === 'plain') {
    if (!isString(raw.text)) return issues.error(`${path}.text`, tr('текст условия должен быть записан текстом'));
    return { mode: 'plain', text: raw.text, edited, ...extra };
  }
  if (raw.mode === 'scene') {
    const nodes = parseStatementNodes(raw.nodes, `${path}.nodes`, ids, bodies, polyhedra, issues);
    return nodes ? { mode: 'scene', nodes, edited, ...extra } : null;
  }
  return issues.error(`${path}.mode`, tr('условие записано неизвестным способом (ожидается plain или scene)'));
}

// ───────────────────────────── quantity and task fields ─────────────────────────────

function parseScale(raw: unknown, path: string, issues: Issues): MeasureScale | null {
  if (raw === undefined || raw === null) return { kind: 'plain' };
  if (!isRecord(raw)) return issues.error(path, tr('запись величины отсутствует или повреждена'));
  if (raw.kind === 'plain') return { kind: 'plain' };
  if (raw.kind === 'symbol') {
    if (raw.symbol !== undefined && raw.symbol !== 'a') return issues.error(`${path}.symbol`, tr('поддерживается один масштаб a'));
    return { kind: 'symbol', symbol: 'a' };
  }
  if (raw.kind === 'unit') {
    if (!isOneOf(LENGTH_UNITS, raw.unit)) {
      return issues.error(`${path}.unit`, tr('единица длины бывает {{0}}', [LENGTH_UNITS.join(', ')]));
    }
    return { kind: 'unit', unit: raw.unit };
  }
  return issues.error(`${path}.kind`, tr('величина должна быть числом, выражением через a или длиной с единицей (plain, symbol или unit)'));
}

function parseSlots(
  raw: unknown,
  path: string,
  kind: TaskKind,
  ids: ReadonlySet<string>,
  bodyIds: ReadonlySet<string>,
  polyhedronIds: ReadonlySet<string>,
  issues: Issues,
): Record<string, SlotValue> | null {
  const specs = getTaskSpec(kind).slots;
  const slots = canonicalTaskSlots(kind, {});
  if (raw === undefined || raw === null) return slots;
  if (!isRecord(raw)) return issues.error(path, tr('поля задачи отсутствуют или повреждены'));

  for (const [key, value] of Object.entries(raw)) {
    const spec = specs.find((candidate) => candidate.key === key);
    if (!spec) {
      issues.error(`${path}.${key}`, tr('у задачи «{{0}}» нет такого поля', [getTaskSpec(kind).title]));
      continue;
    }
    // A constructed plane is an object. Only a field that accepts its form may hold one,
    // and every other field refuses it rather than reading its ids as three points (D-075).
    if (isRecord(value)) {
      const plane = parsePlaneSlot(value, `${path}.${key}`, spec, ids, issues);
      if (plane) slots[key] = plane;
      continue;
    }
    if (!Array.isArray(value) || !value.every(isString)) {
      issues.error(`${path}.${key}`, tr('нужен список имён точек'));
      continue;
    }
    const list = value as string[];
    // A body field holds no points: `figure`, a round body's id or a polyhedron's id, as its spec allows.
    if (spec.target) {
      if (list.length > spec.count) {
        issues.error(`${path}.${key}`, tr('в поле «{{0}}» лишние тела: можно {{1}}, указано {{2}}', [spec.label, spec.count, list.length]));
        continue;
      }
      const wrong = list.filter((value) => {
        const object = targetObjectOf(value);
        return (
          !targetTakes(spec.target, object) ||
          (object === 'body' && !bodyIds.has(value)) ||
          (object === 'polyhedron' && !polyhedronIds.has(value))
        );
      });
      if (wrong.length > 0) {
        issues.error(
          `${path}.${key}`,
          tr('в поле «{{0}}» нельзя выбрать: {{1}} (такого объекта нет в сцене или поле его не принимает)', [spec.label, wrong.join(', ')]),
        );
        continue;
      }
      slots[key] = [...list];
      continue;
    }
    if (list.length > spec.count) {
      issues.error(`${path}.${key}`, tr('в поле «{{0}}» лишние точки: можно {{1}}, указано {{2}}', [spec.label, spec.count, list.length]));
      continue;
    }
    const missing = list.filter((id) => !ids.has(id));
    if (missing.length > 0) {
      issues.error(`${path}.${key}`, tr('в сцене нет точек: {{0}}', [missing.join(', ')]));
      continue;
    }
    slots[key] = [...list];
  }
  return issues.failed ? null : slots;
}

/**
 * The presentation setup is checked field by field, and each one is spoiled separately.
 *
 * Here that is more fitting than rejecting the whole document: a corrupted "grid" switch is no
 * reason to lose a task, and the absence of the whole block is normal for a hand-written file.
 */
const CENTER_VIEWS: readonly CenterView[] = ['figure', 'net', 'projection', 'sketch'];

function parsePresentation(value: unknown, path: string, issues: Issues): PresentationState {
  if (value === undefined || value === null) return DEFAULT_PRESENTATION;
  if (!isRecord(value)) {
    issues.warn(path, tr('подготовка показа не прочитана — взяты значения по умолчанию'));
    return DEFAULT_PRESENTATION;
  }
  const rawFlags = isRecord(value.flags) ? value.flags : {};
  const flag = (key: keyof ViewportFlags): boolean => {
    const given = rawFlags[key];
    if (given === undefined) return DEFAULT_PRESENTATION.flags[key];
    if (typeof given !== 'boolean') {
      issues.warn(`${path}.flags.${key}`, tr('нужно значение «да» или «нет» (true или false) — взято значение по умолчанию'));
      return DEFAULT_PRESENTATION.flags[key];
    }
    return given;
  };
  const boolean = (key: keyof PresentationState, fallback: boolean): boolean => {
    const given = value[key];
    if (given === undefined) return fallback;
    if (typeof given !== 'boolean') {
      issues.warn(`${path}.${key}`, tr('нужно значение «да» или «нет» (true или false) — взято значение по умолчанию'));
      return fallback;
    }
    return given;
  };

  // The enumerated fields read alike: absence means the default, a foreign code is a warning
  // with a path, and the lesson still opens.
  const choice = <K extends 'centerView' | 'labelScale' | 'projection' | 'stepReveal'>(
    key: K,
    values: readonly PresentationState[K][],
    message: string,
  ): PresentationState[K] => {
    const given = value[key];
    if (given === undefined) return DEFAULT_PRESENTATION[key];
    if (isOneOf(values, given)) return given;
    issues.warn(`${path}.${key}`, message);
    return DEFAULT_PRESENTATION[key];
  };

  return {
    centerView: choice('centerView', CENTER_VIEWS, tr('неизвестный чертёж — открыта фигура')),
    withFigure: boolean('withFigure', DEFAULT_PRESENTATION.withFigure),
    projectionBase: parseProjectionBase(value.projectionBase, `${path}.projectionBase`, issues),
    flags: {
      labels: flag('labels'),
      axes: flag('axes'),
      grid: flag('grid'),
      faces: flag('faces'),
      coords: flag('coords'),
      dashed: flag('dashed'),
      unitVectors: flag('unitVectors'),
      axisNumbers: flag('axisNumbers'),
    },
    sceneMeasures: boolean('sceneMeasures', DEFAULT_PRESENTATION.sceneMeasures),
    netLengths: boolean('netLengths', DEFAULT_PRESENTATION.netLengths),
    projectionLengths: boolean('projectionLengths', DEFAULT_PRESENTATION.projectionLengths),
    projectionHeights: boolean('projectionHeights', DEFAULT_PRESENTATION.projectionHeights),
    trueShapeLengths: boolean('trueShapeLengths', DEFAULT_PRESENTATION.trueShapeLengths),
    trueShapeHeights: boolean('trueShapeHeights', DEFAULT_PRESENTATION.trueShapeHeights),
    projectionAxes: boolean('projectionAxes', DEFAULT_PRESENTATION.projectionAxes),
    labelScale: choice('labelScale', LABEL_SCALES, tr('неизвестный размер чертежа — взят обычный')),
    projection: choice('projection', PROJECTIONS, tr('неизвестное изображение фигуры — взята перспектива')),
    stepReveal: choice('stepReveal', STEP_REVEALS, tr('неизвестный способ открывать шаги — шаги открываются целиком')),
  };
}

function parseProjectionBase(value: unknown, path: string, issues: Issues): ProjectionBase | null {
  if (value === undefined || value === null) return null;
  if (!isRecord(value)) {
    issues.warn(path, tr('база выносного чертежа не прочитана — взята первая грань'));
    return null;
  }
  if (value.kind === 'vertex' && isString(value.id) && value.id !== '') return { kind: 'vertex', id: value.id };
  if ((value.kind === 'body-axis' || value.kind === 'body-side') && isString(value.id) && value.id !== '') {
    return { kind: value.kind, id: value.id };
  }
  if (value.kind === 'coordinate-plane' && (value.plane === 'xy' || value.plane === 'yz' || value.plane === 'zx')) {
    return { kind: 'coordinate-plane', plane: value.plane };
  }
  if (
    (value.kind === 'plane' || value.kind === 'section' || value.kind === 'polygon' || value.kind === 'mark') &&
    isString(value.id) &&
    value.id !== ''
  ) {
    return { kind: value.kind, id: value.id };
  }
  if (value.kind === 'face') {
    const ids = Array.isArray(value.ids) ? value.ids.filter(isString) : [];
    if (ids.length >= 3 && new Set(ids).size === ids.length) return { kind: 'face', ids };
  }
  issues.warn(path, tr('база выносного чертежа не прочитана — взята первая грань'));
  return null;
}

// ───────────────────────────── the whole document ─────────────────────────────

/**
 * Documents of an older version, brought up to the current one before validation.
 *
 * There was no migration while no user document existed (D-019); one exists now, and a
 * saved lesson may not stop opening because the format grew a field. Each step is a
 * plain rewrite of the raw JSON — never of an already parsed document, which cannot
 * describe a shape the current types no longer have — and the chain runs until the
 * version is the current one or no step is known.
 */
const MIGRATIONS: Record<number, (raw: Record<string, unknown>) => Record<string, unknown>> = {
  // v7 gave the scene circles, v8 round solids. A document that predates either simply
  // has none, and their parsers read an absent list as empty — the steps only move the
  // number. They are still written out one by one: the next addition will not be free,
  // and the shape of the chain is what makes it cheap when it comes.
  6: (raw) => ({ ...raw, version: 7 }),
  7: (raw) => ({ ...raw, version: 8 }),
  // v9 makes a persisted body id authoritative. Existing v8 documents already wrote
  // that field, so advancing the version preserves every statement and task target.
  8: (raw) => ({ ...raw, version: 9 }),
  // v10 adds a semantic polyhedron-centre definition. Existing documents have no such
  // point, so their stored shape is unchanged.
  9: (raw) => ({ ...raw, version: 10 }),
  // v11 lets a construction be taken off the drawings. A document written before it has
  // no such flag anywhere, and an absent flag means "visible" — so the step only moves the
  // number, and every saved lesson opens exactly as it was assembled.
  10: (raw) => ({ ...raw, version: 11 }),
  // v12 names a point on a round surface by its angle: latitude and longitude on a sphere,
  // the angle around the axis and the share of the height on a lateral surface. The chart
  // definition stays legal and is what an older document holds, so the step only moves the
  // number and every saved lesson opens with its points exactly where they were.
  11: (raw) => ({ ...raw, version: 12 }),
  // v13 adds the flat «Набросок» page (`Scene.sketch`) beside the exact figure. A
  // document written before it has none, and `parseSketch` reads an absent field as an
  // empty sketch — so, like v7's circles and v8's round solids, the step only moves the
  // number and every saved lesson opens exactly as it was.
  12: (raw) => ({ ...raw, version: 13 }),
  // v14 extends sketch objects with directed line kinds, plane relations and ellipse
  // rotation. The fields are optional, so existing v13 sketches already have the same
  // meaning; the version boundary prevents an older v13 client from opening and then
  // silently dropping the new presentation data on save.
  13: (raw) => ({ ...raw, version: 14 }),
  // v15 persists offset/visibility for labels anchored to points, lines, angles and
  // planes. A v14 document has no adjustments, which is exactly the v15 default; the
  // identity step establishes a compatibility boundary so a v14 client refuses a v15
  // file instead of opening it and silently dropping authored placement on its next save.
  14: (raw) => ({ ...raw, version: 15 }),
  // v16 adds face-circle points, line intersections, and common centres; older definitions stay unchanged.
  15: (raw) => ({ ...raw, version: 16 }),
  // v17 saves the chosen explanation. Earlier lessons retain their coordinate method.
  // The version boundary prevents an older client from silently discarding that choice.
  16: (raw) => ({ ...raw, version: 17, solutionMethod: 'coordinate' }),
  // v18 is an identity rewrite: everything it adds has a backward-compatible default,
  // and a v17 document simply holds none of it. The boundary is what earns the step —
  // without it a v17 client would open a v18 lesson and erase the new fields on its
  // next save (D-076).
  //
  // What v18 carries so far:
  //   · `presentation.labelScale` — how large the readable parts of every drawing are.
  //   · `scene.edgeStyles[].extend` and `.arrowTo` — a topology edge continued past its
  //     vertices, or read as a vector towards one of them.
  //   · `scene.sections` — a plane section as an object of the scene, stored as the three
  //     points of its cutting plane (D-092).
  //   · `scene.faceStyles` — the colour a teacher painted a face of the hull with, keyed
  //     canonically like `edgeStyles` and, like it, storing presentation only (D-030).
  //   · `scene.sections[].shift` — the section's plane moved parallel to itself by a
  //     rational share of the body's extent, and `cross-plane.shift`, the same share on a
  //     corner built from such a section.
  //   · `presentation.stepReveal` — whether a solution step opens at once or its question
  //     first («Шаг в два касания»); absent means at once.
  //
  // A field added to this release joins that list. It does not add a second bump:
  // nothing ships between the additions, so one boundary covers them all, and a second
  // number would only ask teachers' files to cross a boundary that separates nothing.
  17: (raw) => ({ ...raw, version: 18 }),
  // v19 is an identity rewrite for the same reason: v18 has shipped, so what follows could
  // not join its list without a v18 client opening such a lesson and erasing it on its next
  // save (D-076). Every v18 document already is a v19 one — a three-point plane keeps its
  // shape and its ids.
  //
  // What v19 carries:
  //   · `scene.sections[].form` — a section's plane given by parallelism: through two points
  //     parallel to a line, through a point parallel to two lines or to a plane (D-097).
  //   · `form` on `cross-plane`, `foot-plane` and `reflect-plane` — the same plane in a point
  //     definition, so a corner of such a section is written against the construction.
  //   · `along` on `cross-plane` and `cross-lines` — the first line «through a, parallel to
  //     the line along[0]along[1]» in place of its second end `b`.
  //   · a plane task field holding `{ refs, form }` — the section task's cutting plane given
  //     by parallelism (`SlotSpec.planeDefinitions`); three points stay a list.
  //   · `scene.polyhedra` — a polyhedron on chosen points, stored as its point ids (D-030);
  //     absent in an older document means none.
  //   · a body task field or a statement reference holding a polyhedron's id (`polyhedron-…`),
  //     and the reference kind `polyhedron`.
  //   · `solutionRoute` — the route of the chosen school method (stage 7), a code over point
  //     ids: `plane` (a face or a diagonal section, with the sections it is reached through in
  //     `via`), `projection` (the plane and the direction line), `parallel-plane` (the premise
  //     line) or `traces` (the diagonal sections of a trace solution). Absent means the default
  //     route, which is every older document.
  //   · `presentation.projection` — perspective or the textbook's parallel projection of the
  //     3D scene; absent means perspective.
  //   · the optional `clause` flag of a statement's parameter reference — the reference stands for
  //     the whole sentence part of a `given: 'phrase'` choice; absent means the option's own
  //     label, as before.
  //   · the task kinds `segment-length`, `segment-ratio`, `lines-position`, `section-kind`,
  //     the five proof kinds `prove-lines-parallel`, `prove-line-plane-parallel`,
  //     `prove-planes-parallel`, `prove-lines-skew` and `prove-segments-concurrent`,
  //     `segment-plane-ratio`, `segment-plane-length`, `construct-section`,
  //     `construct-parallel-sections`, `construct-parallel-line`, `construct-projection` and
  //     `polyhedron-kind` — parsed by the generic task table like every kind; an older client
  //     refuses the document as an unknown kind.
  //
  // A field added to this release joins that list, as with v18.
  18: (raw) => ({ ...raw, version: 19 }),
  // Old authored/linked text is preserved verbatim; only new generated statements use codes.
  19: (raw) => ({ ...raw, version: 20 }),
  // v21 is an identity rewrite for the reason v19 was: v20 has shipped, and a v20 client reads a document
  // field by field, so it would open a v21 lesson and erase the field below on its next save (D-076).
  //
  // What v21 carries:
  //   · `classVariants` — the set of problem variants a teacher printed or edited: numbers and codes only.
  //     Absent means none, which is every older document.
  //
  // A field added to this release joins that list, as with v18.
  20: (raw) => ({ ...raw, version: 21 }),
  // v22 adds alternate figure givens under existing template ids. Older clients
  // would discard those input keys and rebuild a different figure on the next edit.
  // Legacy documents keep their original meanings through selector defaults; the
  // migration changes only the version, never coordinates or teacher-authored text.
  // Dynamic figure-kind and point-construction statement references also use this
  // boundary, so an older client cannot save them back as plain object names.
  21: (raw) => ({ ...raw, version: 22 }),
  // v23 protects the three perpendicularity proof task codes from older clients (D-076).
  // Existing tasks, authored fields and explicitly prepared methods keep their meanings.
  22: (raw) => ({ ...raw, version: 23 }),
  // v24 protects the ordered volume-ratio task code; existing lessons keep their fields and method (D-076).
  23: (raw) => ({ ...raw, version: 24 }),
  // v25 protects inverse volume givens under existing template ids from older readers (D-076).
  24: (raw) => ({ ...raw, version: 25 }),
  // v26 carries bounded solution intent and disclosure; older lessons have no saved progress.
  25: (raw) => ({ ...raw, version: 26 }),
  // v27 protects closed native exploration intent from older progress readers (D-076).
  26: (raw) => ({ ...raw, version: 27 }),
  27: (raw) => ({ ...raw, version: 28 }),
  // v29 protects generic checked-school-proof exploration intent from older progress readers (D-076).
  28: (raw) => ({ ...raw, version: 29 }),
  // v30 is an identity rewrite for the reason v19 and v21 were: a v29 client
  // reads a point definition by its kind, so it would refuse a lesson holding the kind below and
  // could not keep it (D-076). Every v29 document already is a v30 one.
  //
  // What v30 carries:
  //   · the point definition `normal-offset` — a point raised perpendicular to a plane (`refs` and
  //     `form` as in `foot-plane`) by a typed value or the distance of two points, on the side of
  //     another point: the top vertex of a cube or cuboid built on a rectangle of the scene.
  //
  // A field added to this release joins that list, as with v18.
  29: (raw) => ({ ...raw, version: 30 }),
  // v31 protects semantic school moves and local proof-replacement intent from older progress readers (D-076).
  // Existing printed-step histories retain their exact version-one vocabulary for explicit fresh restoration.
  30: (raw) => ({ ...raw, version: 31 }),
  // School exploration may retain a bounded selected acyclic argument for fresh reconstruction.
  31: (raw) => ({ ...raw, version: 32 }),
  // v33 protects the selected intent's exact sibling-argument alias from older progress readers (D-076).
  32: (raw) => ({ ...raw, version: 33 }),
  // v34 protects source-owned selected arguments across the ordinary family binding languages (D-076).
  33: (raw) => ({ ...raw, version: 34 }),
  // Variant printouts retain exact answers unless the teacher requests their marked approximations.
  34: (raw) => ({ ...raw, version: 35 }),
  // Retired research histories are never executed; complete selected arguments remain intent.
  35: (raw) => {
    const migrated = migrateRetiredResearchProgress(raw.solutionProgress);
    return { ...raw, version: 36, solutionProgress: migrated.progress, retiredResearchProgress: migrated.discarded };
  },
  // v37: sphere centres of a polyhedron and a cone, radii by distance to a plane and by another
  // body's radius; older readers refuse (D-076).
  36: (raw) => ({ ...raw, version: 37 }),
  // v38: the coordinate frame as a reference — the origin, projections onto an axis or a
  // coordinate plane, a point on an axis, dashed drawn segments, the coordinate-system template, the
  // coordinate vectors switch; older readers refuse (D-076).
  // A field added to this release joins that list.
  37: (raw) => ({ ...raw, version: 38 }),
  // v39 is an identity rewrite: an older client refuses a lesson holding a plane in space (`target: 'space'`,
  // `name`), the plane form `perpendicular-line`, or the point definitions `on-plane` and `translate` (D-076).
  38: (raw) => ({ ...raw, version: 39 }),
  // v40 adds `scene.marks`, the teacher's claims drawn on the figure. A v39 scene has none, which is exactly
  // the v40 default; the identity step makes a v39 client refuse a lesson holding marks instead of dropping them (D-076).
  39: (raw) => ({ ...raw, version: 40 }),
  // v41 adds the point definitions `triangle-point`, `bisector-foot` and `common-perpendicular`, `scene.teacherSolution`, the
  // teacher's own steps, and the frustum of a cone (`kind: 'frustum'` with `topRadius`). The identity step makes a v40 client
  // refuse such a lesson instead of reading a broken point or dropping them on the next save (D-076).
  40: (raw) => ({ ...raw, version: 41 }),
  // v42 is an identity rewrite: an older client refuses a lesson holding the point definition `tetrahedron-box`
  // (a vertex of the parallelepiped completed from a tetrahedron) instead of dropping the point (D-076).
  41: (raw) => ({ ...raw, version: 42 }),
  // v43 protects auxiliary figures, new exact construction definitions, live pyramid bases,
  // true-shape views, and the square pyramid's section-area given from older readers (D-076).
  42: (raw) => ({ ...raw, version: 43 }),
  // v44 preserves the wording of linked references when generated text is edited (D-076).
  43: (raw) => ({ ...raw, version: 44 }),
  // v45 preserves ordered statement parts, authored givens and the requested scope of a solid measure (D-076).
  44: (raw) => ({ ...raw, version: 45 }),
};

function migrate(raw: Record<string, unknown>): Record<string, unknown> | null {
  let current = raw;
  const seen = new Set<number>();
  while (current.version !== DOCUMENT_VERSION) {
    const version = current.version;
    if (typeof version !== 'number' || seen.has(version)) return null;
    seen.add(version);
    const step = MIGRATIONS[version];
    if (!step) return null;
    current = step(current);
  }
  return current;
}

export function parseDocument(input: unknown): ParseOutcome {
  const issues = new Issues();
  if (!isRecord(input)) return { ok: false, errors: [{ path: '', message: tr('файл не похож на задачу площадки') }] };
  if (input.format !== DOCUMENT_FORMAT) {
    return { ok: false, errors: [{ path: 'format', message: tr('нужен формат {{0}}', [DOCUMENT_FORMAT]) }] };
  }
  const raw = migrate(input);
  if (!raw) {
    return {
      ok: false,
      errors: [
        {
          path: 'version',
          message: tr('документ версии {{0}}; эта площадка открывает версию {{1}}', [String(input.version), DOCUMENT_VERSION]),
        },
      ],
    };
  }

  const scene = parseScene(raw.scene, 'scene', issues);
  if (!scene) return { ok: false, errors: issues.errors };
  const ids = new Set(scene.points.map((point) => point.id));

  const kinds = new Set<string>(TASK_SPECS.map((spec) => spec.kind));
  if (!isString(raw.taskKind) || !kinds.has(raw.taskKind)) {
    issues.error('taskKind', tr('неизвестный тип задачи «{{0}}»', [String(raw.taskKind)]));
    return { ok: false, errors: issues.errors };
  }
  const taskKind = raw.taskKind as TaskKind;
  const solidMeasure = isSolidMeasureOptions(taskKind, raw.solidMeasure) ? raw.solidMeasure : undefined;
  if (raw.solidMeasure !== undefined && !solidMeasure) {
    issues.error('solidMeasure', tr('Искомая величина не подходит для этого типа задачи.'));
  }
  const solutionMethod = raw.solutionMethod === undefined ? 'coordinate' : raw.solutionMethod;
  if (solutionMethod !== 'coordinate' && solutionMethod !== 'synthetic' && solutionMethod !== 'volume' && solutionMethod !== 'traces') {
    issues.error('solutionMethod', tr('неизвестный метод решения «{{0}}»', [String(solutionMethod)]));
  }

  const solutionRoute = raw.solutionRoute === undefined ? undefined : parseRoute(raw.solutionRoute, 'solutionRoute', ids, issues);

  const bodyIds = new Set(scene.bodies.map((body) => body.id));
  const slots = parseSlots(raw.slots, 'slots', taskKind, ids, bodyIds, new Set(scene.polyhedra.map((polyhedron) => polyhedron.id)), issues);
  const statement =
    raw.statement === undefined
      ? ({ mode: 'plain', text: '', edited: false } as StatementState)
      : parseStatement(raw.statement, 'statement', scene, issues, taskKind);
  const scale = parseScale(raw.scale, 'scale', issues);

  let documentId = optionalString(raw.documentId)?.trim() ?? '';
  if (raw.documentId !== undefined && documentId === '') issues.error('documentId', tr('идентификатор задачи не может быть пустым'));
  if (documentId === '') documentId = createDocumentId();

  let revision = 1;
  if (raw.revision !== undefined) {
    if (typeof raw.revision !== 'number' || !Number.isInteger(raw.revision) || raw.revision < 1) {
      issues.error('revision', tr('номер версии задачи повреждён (нужно целое число не меньше 1)'));
    } else revision = raw.revision;
  }

  const sources = new Set(['new', 'library', 'import', 'share', 'user', 'recovery']);
  let provenance: DocumentState['provenance'] = {
    source: 'import',
    templateId: scene.template?.id ?? null,
    libraryTaskId: null,
  };
  if (raw.provenance !== undefined) {
    if (!isRecord(raw.provenance) || !isString(raw.provenance.source) || !sources.has(raw.provenance.source)) {
      issues.error('provenance', tr('происхождение документа не распознано'));
    } else {
      provenance = {
        source: raw.provenance.source as DocumentState['provenance']['source'],
        templateId: optionalString(raw.provenance.templateId) ?? scene.template?.id ?? null,
        libraryTaskId: optionalString(raw.provenance.libraryTaskId) ?? null,
      };
    }
  }

  if (raw.figureEdited !== undefined && typeof raw.figureEdited !== 'boolean') {
    issues.error('figureEdited', tr('нужно значение «да» или «нет» (true или false)'));
  }
  const presentation = parsePresentation(raw.presentation, 'presentation', issues);
  const classVariants = parseClassVariants(raw.classVariants, 'classVariants', issues);
  if (raw.retiredResearchProgress === true)
    issues.warn('solutionProgress', tr('Пошаговое исследование больше не поддерживается. Сохранённые полные решения проверяются заново.'));
  const solutionProgress = parseSolutionProgress(raw.solutionProgress, 'solutionProgress', ids, issues);

  if (issues.failed || !slots || !statement || !scale) return { ok: false, errors: issues.errors };

  return {
    ok: true,
    warnings: issues.warnings,
    document: {
      format: DOCUMENT_FORMAT,
      version: DOCUMENT_VERSION,
      documentId,
      revision,
      scene,
      taskKind,
      ...(solidMeasure ? { solidMeasure } : {}),
      solutionMethod: solutionMethod as SolutionMethod,
      ...(solutionRoute ? { solutionRoute } : {}),
      slots,
      statement,
      scale,
      provenance,
      figureEdited: raw.figureEdited === true,
      presentation,
      ...(classVariants ? { classVariants } : {}),
      ...(solutionProgress ? { solutionProgress } : {}),
    },
  };
}

/**
 * The set of problem variants. Everything in it can be made again by the search except the numbers a teacher typed,
 * so a field that does not read is dropped with a warning instead of making the whole lesson unopenable: the
 * lesson is the task, and the set only a printing of it. Absent and `null` both mean none.
 */
function parseClassVariants(value: unknown, path: string, issues: Issues): ClassVariantsSet | undefined {
  const parsed = parseStoredClassVariants(value);
  if (parsed.status === 'ready') return parsed.set;
  if (parsed.status === 'invalid') {
    const message = tr('набор вариантов задачи не прочитан и не сохранён: {{0}}', [parsed.reason]);
    if (parsed.argumentBearing) issues.error(path, message);
    else issues.warn(path, message);
  }
  return undefined;
}

/**
 * A route code of a school solution, by point ids. Every id must be a point of the scene: a
 * code naming a point that is gone could never match a route the solver lists, and would only
 * show as a permanent fallback. The numbers of ids are fixed by the kind (a projection's line is
 * two points); the point lists of a plane are as long as the figure's faces and sections are,
 * so only a minimum of three is demanded here. Whether the route still *fits* the task is the
 * solver's business (`Solution.routeFallback`), not the document's.
 */
function parseRoute(value: unknown, path: string, ids: ReadonlySet<string>, issues: Issues): RouteCode | undefined {
  if (!isRecord(value)) {
    issues.error(path, tr('запись хода решения повреждена'));
    return undefined;
  }
  const idList = (item: unknown, at: string, least: number, exactly?: number): string[] | undefined => {
    if (!Array.isArray(item) || !item.every(isString) || (exactly !== undefined ? item.length !== exactly : item.length < least)) {
      issues.error(at, exactly !== undefined ? tr('нужно точек: ровно {{0}}', [exactly]) : tr('нужно не меньше {{0}} точек', [least]));
      return undefined;
    }
    const missing = item.find((id) => !ids.has(id));
    if (missing !== undefined) {
      issues.error(at, tr('в сцене нет точки «{{0}}»', [missing]));
      return undefined;
    }
    return [...item];
  };
  const idLists = (item: unknown, at: string): string[][] | undefined => {
    if (!Array.isArray(item)) {
      issues.error(at, tr('нужен список плоскостей'));
      return undefined;
    }
    const lists = item.map((entry, index) => idList(entry, `${at}[${index}]`, 3));
    return lists.every((list): list is string[] => list !== undefined) ? lists : undefined;
  };
  switch (value.kind) {
    case 'plane': {
      const points = idList(value.points, `${path}.points`, 3);
      const via = value.via === undefined ? undefined : idLists(value.via, `${path}.via`);
      return points && (value.via === undefined || via) ? { kind: 'plane', points, ...(via ? { via } : {}) } : undefined;
    }
    case 'projection': {
      const points = idList(value.points, `${path}.points`, 3);
      const along = idList(value.along, `${path}.along`, 2, 2);
      return points && along ? { kind: 'projection', points, along: [along[0], along[1]] } : undefined;
    }
    case 'parallel-plane': {
      const along = idList(value.along, `${path}.along`, 2, 2);
      return along ? { kind: 'parallel-plane', along: [along[0], along[1]] } : undefined;
    }
    case 'traces': {
      const sections = idLists(value.sections, `${path}.sections`);
      return sections ? { kind: 'traces', sections } : undefined;
    }
    default:
      issues.error(`${path}.kind`, tr('неизвестный вид хода решения «{{0}}»', [String(value.kind)]));
      return undefined;
  }
}

/** A short answer for places that only care whether a record is usable. */
export function validateDocumentState(value: unknown): DocumentState | null {
  const parsed = parseDocument(value);
  return parsed.ok ? parsed.document : null;
}

/**
 * Writes a document in a language-independent form.
 *
 * Expressions are reduced to the common form exactly here, not on input: while a teacher is
 * typing «2,5» they must see what they type — replacing the comma under their fingers is
 * unacceptable. At the document boundary the choice of input language no longer matters.
 */
export function canonicalDocument(document: DocumentState): DocumentState {
  return { ...document, slots: canonicalTaskSlots(document.taskKind, document.slots), scene: canonicalScene(document.scene) };
}

/** The exact same expression spelling serves document writing and durable question identity. */
export function canonicalScene(scene: Scene): Scene {
  const point = (item: ScenePoint): ScenePoint => {
    const def = item.def;
    switch (def.kind) {
      case 'coords':
        return { ...item, def: { ...def, x: canonicalExpression(def.x), y: canonicalExpression(def.y), z: canonicalExpression(def.z) } };
      case 'ratio':
        return { ...item, def: { ...def, m: canonicalExpression(def.m), n: canonicalExpression(def.n) } };
      case 'on-face':
        return { ...item, def: { ...def, u: canonicalExpression(def.u), v: canonicalExpression(def.v) } };
      case 'on-plane':
        return { ...item, def: { ...def, first: canonicalExpression(def.first), second: canonicalExpression(def.second) } };
      case 'on-line':
        return { ...item, def: { ...def, t: canonicalExpression(def.t) } };
      case 'on-circle':
        return { ...item, def: { ...def, u: canonicalExpression(def.u) } };
      case 'on-body':
        return {
          ...item,
          def: {
            ...def,
            u: canonicalExpression(def.u),
            v: canonicalExpression(def.v),
            t: def.t === undefined ? undefined : canonicalExpression(def.t),
          },
        };
      case 'sss-point': {
        const canonicalLength = (length: OffsetLength): OffsetLength =>
          length.kind === 'expr' ? { ...length, value: canonicalExpression(length.value) } : length;
        return { ...item, def: canonicalTrianglePoint({ ...def, fromA: canonicalLength(def.fromA), fromB: canonicalLength(def.fromB) }) };
      }
      case 'ray-length':
      case 'normal-offset':
        return def.length.kind === 'expr'
          ? { ...item, def: { ...def, length: { kind: 'expr', value: canonicalExpression(def.length.value) } } }
          : item;
      case 'homothety':
        return { ...item, def: { ...def, factor: canonicalExpression(def.factor) } };
      case 'rim-angle':
        return { ...item, def: { ...def, angle: canonicalExpression(def.angle) } };
      case 'sphere-angle':
        return {
          ...item,
          def: {
            ...def,
            latitude: canonicalExpression(def.latitude),
            longitude: canonicalExpression(def.longitude),
          },
        };
      case 'side-angle':
        return { ...item, def: { ...def, angle: canonicalExpression(def.angle), t: canonicalExpression(def.t) } };
      case 'origin':
      case 'translate':
      case 'tetrahedron-box':
      case 'cross-circle':
      case 'cross-sphere':
      case 'midpoint':
      case 'polyhedron-center':
      case 'polyhedron-sphere-center':
      case 'cone-sphere-center':
      case 'face-center':
      case 'face-incenter':
      case 'face-common-circle-center':
      case 'face-circumcenter':
      case 'cross-lines':
      case 'cross-plane':
      case 'cross-axis-plane':
      case 'cross-planes':
      case 'foot-plane':
      case 'foot-line':
      case 'reflect-point':
      case 'reflect-plane':
      case 'triangle-point':
      case 'bisector-foot':
      case 'common-perpendicular':
      case 'dihedral-arm':
      case 'surface-route-crossing':
        return item;
    }
  };
  const template = scene.template;
  const definition = template ? getTemplate(template.id) : undefined;
  return {
    ...scene,
    title: scene.title.trim(),
    points: scene.points.map(point),
    circles: scene.circles.map((circle) =>
      circle.kind === 'center-radius' && circle.radius.kind === 'expr'
        ? { ...circle, radius: { ...circle.radius, value: canonicalExpression(circle.radius.value) } }
        : circle,
    ),
    template:
      template && definition
        ? {
            id: template.id,
            params: Object.fromEntries(
              Object.entries(template.params).map(([key, value]) => [
                key,
                definition.params.find((spec) => spec.key === key)?.kind === 'expr' ? canonicalExpression(value) : value,
              ]),
            ),
          }
        : template,
  };
}

// ─────────────────────────────── file ───────────────────────────────

export interface DocumentArchive {
  format: 'stereometry-archive';
  version: 1;
  exportedAt: string;
  draft: ReadDocumentEnvelope | null;
  scenes: ReadDocumentEnvelope[];
}

interface ParsedDocumentArchive extends Omit<DocumentArchive, 'draft' | 'scenes'> {
  draft: DocumentEnvelope | null;
  scenes: DocumentEnvelope[];
  unreadable: ReadDocumentEnvelope[];
}

export function downloadJson(value: DocumentState | DocumentArchive, filename: string): void {
  downloadRawJson(encodeDocumentExport(value), filename);
}

/** Recovery exports carry opaque bytes/data; a current codec must not repair them on the way out. */
export function downloadRawJson(value: unknown, filename: string): void {
  const blob = new Blob([JSON.stringify(value, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename.endsWith('.json') ? filename : `${filename}.json`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

export type ImportedFile =
  | { kind: 'document'; document: DocumentState; warnings: DocumentIssue[] }
  | { kind: 'archive'; key: string; archive: ParsedDocumentArchive; warnings: DocumentIssue[] };

/**
 * Reconciling the file's faces with the hull — only here, on import.
 *
 * The figure is built from the vertices, while the face list is left over from the earlier
 * format: they can diverge, and a person opening someone else's file should be told (App shows
 * warnings as a message). Further down the same parse path come the server, local storage and
 * the cloud download — nobody reads a warning there, while the exact hull of forty vertices
 * costs hundreds of milliseconds on every parse. So the check stands on the one path where it
 * has an addressee. The archive is deliberately kept out of here: the platform writes it itself.
 */
function facesWarnings(raw: unknown, document: DocumentState): DocumentIssue[] {
  if (!isRecord(raw) || !isRecord(raw.scene) || !Array.isArray(raw.scene.faces)) return [];
  const declared = raw.scene.faces.filter((face): face is string[] => Array.isArray(face) && face.every(isString));
  if (declared.length === 0) return [];
  const geometry = computeFigure(document.scene, resolveScene(document.scene));
  const mismatch = describeFacesMismatch(declared, geometry.faces);
  return mismatch ? [{ path: 'scene.faces', message: mismatch }] : [];
}

export async function readDocumentFile(file: File): Promise<ImportedFile> {
  const text = await file.text();
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new DocumentImportError([{ path: '', message: tr('файл повреждён или не является файлом площадки (ошибка JSON)') }]);
  }
  if (isRecord(raw) && raw.format === 'stereometry-archive') {
    const archive = parseArchive(raw);
    if (!archive.ok) throw new DocumentImportError(archive.errors);
    const digest = await globalThis.crypto?.subtle?.digest('SHA-256', new TextEncoder().encode(text));
    const key = digest ? Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('') : text;
    return { kind: 'archive', key, archive: archive.archive, warnings: archive.warnings };
  }
  const payload = isRecord(raw) && raw.envelope === 'stereometry-envelope' && raw.version === 1 ? raw.payload : raw;
  const parsed = parseDocument(payload);
  if (!parsed.ok) throw new DocumentImportError(parsed.errors);
  return {
    kind: 'document',
    document: parsed.document,
    warnings: [...parsed.warnings, ...facesWarnings(payload, parsed.document)],
  };
}

function parseEnvelope(raw: unknown, path: string, issues: Issues): DocumentEnvelope | null {
  if (!isRecord(raw) || raw.envelope !== 'stereometry-envelope' || raw.version !== 1) {
    return issues.error(path, tr('файл не похож на задачу площадки (нет заголовка stereometry-envelope версии 1)'));
  }
  const parsed = parseDocument(raw.payload);
  if (!parsed.ok) {
    for (const issue of parsed.errors) issues.error(`${path}.payload.${issue.path}`, issue.message);
    return null;
  }
  for (const issue of parsed.warnings) issues.warn(`${path}.payload.${issue.path}`, issue.message);
  const createdAt = optionalString(raw.createdAt);
  const updatedAt = optionalString(raw.updatedAt);
  if (!createdAt || !updatedAt) return issues.error(path, tr('нужны даты создания и изменения'));
  return envelopeDocument(parsed.document, { createdAt }, updatedAt);
}

export type ArchiveOutcome =
  { ok: true; archive: ParsedDocumentArchive; warnings: DocumentIssue[] } | { ok: false; errors: DocumentIssue[] };

export function parseArchive(raw: unknown): ArchiveOutcome {
  const issues = new Issues();
  if (!isRecord(raw) || raw.format !== 'stereometry-archive' || raw.version !== 1) {
    return {
      ok: false,
      errors: [{ path: 'format', message: tr('файл не похож на архив задач площадки (нет заголовка stereometry-archive версии 1)') }],
    };
  }
  if (!Array.isArray(raw.scenes)) return { ok: false, errors: [{ path: 'scenes', message: tr('нужен список задач') }] };
  const scenes: DocumentEnvelope[] = [];
  const unreadable: ReadDocumentEnvelope[] = [];
  const read = (item: unknown, path: string) => {
    const entry = new Issues();
    const envelope = parseEnvelope(item, path, entry);
    issues.warnings.push(...entry.warnings, ...entry.errors);
    if (envelope) return envelope;
    const original = isRecord(item) ? item : {};
    const createdAt = optionalString(original.createdAt) ?? new Date().toISOString();
    unreadable.push({
      envelope: 'stereometry-envelope',
      version: 1,
      documentId: createDocumentId(),
      revision: typeof original.revision === 'number' ? original.revision : 1,
      createdAt,
      updatedAt: optionalString(original.updatedAt) ?? createdAt,
      title: optionalString(original.title) ?? '',
      source: 'import',
      payload: original.incompatible === true && original.envelope === 'stereometry-envelope' ? original.payload : item,
      incompatible: true,
    });
    return null;
  };
  for (const [index, item] of raw.scenes.entries()) {
    const envelope = read(item, `scenes[${index}]`);
    if (envelope) scenes.push(envelope);
  }
  const draft = raw.draft === undefined || raw.draft === null ? null : read(raw.draft, 'draft');
  return {
    ok: true,
    warnings: issues.warnings,
    archive: {
      format: 'stereometry-archive',
      version: 1,
      exportedAt: optionalString(raw.exportedAt) ?? new Date().toISOString(),
      draft,
      scenes,
      unreadable,
    },
  };
}
