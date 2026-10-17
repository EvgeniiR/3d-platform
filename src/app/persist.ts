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
 * There is exactly one deliberate exception: the presentation setup is repaired field by field.
 * A corrupted "grid" switch is no reason to lose a task.
 *
 * Some input fields are optional — point and segment ids, statement node ids, `documentId`,
 * `revision`, `provenance`, and, when a template is given, the vertices themselves. The
 * application always fills them in when it writes; they are optional for whoever writes the
 * document by hand or has a model generate it.
 */

import type { ProjectionBase } from '../geometry/project';
import { canonicalExpression, tryParseExact } from '../math/parse';
import type { MeasureScale } from '../math/dimension';
import { LENGTH_UNITS } from '../i18n/locale';
import { computeFigure, describeFacesMismatch } from '../model/figure';
import {
  bodyDefinitionKey,
  bodyId,
  circleId,
  definitionBodyId,
  definitionCircleId,
  definitionRefs,
  parseAnglePart,
  parseRationalPart,
  parseRatioPart,
  shareText,
} from '../model/definitions';
import { resolveScene } from '../model/resolveScene';
import { allocateId, canonicalEdgeKey, canonicalFaceKey, idFromName, sectionId, segmentId } from '../model/sceneObjects';
import { sceneFromTemplate } from '../model/sceneTemplate';
import { polyhedronId } from '../model/polyhedra';
import { bodyDefSurface, isBodySurfaceDef } from '../model/bodySurface';
import { PLANE_FORMS, readPlaneRef, type PlaneForm, type PlaneRef } from '../model/planeRef';
import {
  canonicalSketchAngleDefinition,
  canonicalSketchAreaBoundary,
  canonicalSketchLineDefinition,
  emptySketch,
  normalizeSketchLabelPlacement,
  sketchAreaIssue,
} from '../model/sketch';
import { activeParams, getTemplate, type ParamDef } from '../model/templates';
import type { RouteCode } from '../solve/routes';
import type {
  BodyRadius,
  EdgeStyleOverride,
  FaceStyleOverride,
  NewBody,
  PointDef,
  Scene,
  SceneBody,
  SceneCircle,
  ScenePoint,
  ScenePolyhedron,
  SceneSection,
  Segment,
  Sketch,
  SketchAngle,
  SketchArea,
  SketchBlob,
  SketchCircle,
  SketchLabel,
  SketchLabelPlacement,
  SketchLine,
  SketchPoint,
  SketchStroke,
} from '../model/types';
import { SCENE_CIRCLE_KINDS, SKETCH_AREA_STYLES, SKETCH_CIRCLE_STYLES, SKETCH_LINE_KINDS } from '../model/types';
import { isSegmentColor } from '../scene/palette';
import { LABEL_SCALES, PROJECTIONS, type ViewportFlags } from '../scene/view';
import {
  TASK_SPECS,
  getTaskSpec,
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
  CLASS_VARIANTS_LIMITS,
  DOCUMENT_VERSION,
  VARIANTS_COUNT,
  STEP_REVEALS,
  createDocumentId,
  envelopeDocument,
  type CenterView,
  type ClassVariantsSet,
  type DocumentEnvelope,
  type DocumentState,
  type PresentationState,
  type StatementNode,
  type StatementReference,
  type StatementState,
  type StoredStatementState,
} from './document';
import { compileStatementTemplate } from './statementSource';
import { findLibraryTask } from '../tasks/library';

// ───────────────────────────── validation findings ─────────────────────────────

export interface DocumentIssue {
  /** Where exactly: `scene.points[2].def.a`. */
  path: string;
  message: string;
}

export type ParseOutcome = { ok: true; document: DocumentState; warnings: DocumentIssue[] } | { ok: false; errors: DocumentIssue[] };

export class DocumentImportError extends Error {
  constructor(readonly issues: readonly DocumentIssue[]) {
    super(issues.length === 1 ? issues[0].message : tr('Ошибок в документе: {{0}}', [issues.length]));
    this.name = 'DocumentImportError';
  }
}

export function describeIssues(issues: readonly DocumentIssue[], limit = 5): string {
  const shown = issues.slice(0, limit).map((issue) => `${issue.path}: ${issue.message}`);
  const rest = issues.length - shown.length;
  return rest > 0 ? tr('{{0}} — и ещё {{1}}', [shown.join('; '), rest]) : shown.join('; ');
}

class Issues {
  readonly errors: DocumentIssue[] = [];
  readonly warnings: DocumentIssue[] = [];

  error(path: string, message: string): null {
    this.errors.push({ path, message });
    return null;
  }

  warn(path: string, message: string): void {
    this.warnings.push({ path, message });
  }

  get failed(): boolean {
    return this.errors.length > 0;
  }
}

// ───────────────────────────── small checks ─────────────────────────────

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** A value from a closed list of codes (the `as const` arrays in `model/types.ts`). */
function isOneOf<T extends string>(values: readonly T[], value: unknown): value is T {
  return values.includes(value as T);
}

function isString(value: unknown): value is string {
  return typeof value === 'string';
}

function optionalString(value: unknown): string | undefined {
  return isString(value) ? value : undefined;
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
  if (!isString(value)) return issues.error(path, tr('нужно выражение строкой'));
  const text = canonicalExpression(value);
  const parsed = tryParseExact(text);
  if (!parsed.ok) issues.warn(path, tr('«{{0}}» не вычисляется: {{1}}', [value, parsed.error]));
  return text;
}

function ratioPart(value: unknown, path: string, issues: Issues): string | null {
  if (!isString(value)) return issues.error(path, tr('нужно выражение строкой'));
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
    issues.error(path, tr('перенос плоскости записывается рациональным числом строкой'));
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
  if (!isString(value)) return issues.error(path, tr('нужно выражение строкой'));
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
  if (!isOneOf(PLANE_FORMS, value)) {
    issues.error(path, tr('неизвестный способ задать плоскость'));
    return { ok: false };
  }
  return { ok: true, form: value };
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
  const form = planeFormPart(value.form, `${path}.form`, issues);
  if (!form.ok || form.form === undefined) return null;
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
    return issues.error(path, tr('нужен второй конец прямой или направление, но не оба'));
  }
  if (hasB) {
    return isString(value.b) ? { b: value.b } : issues.error(`${path}.b`, tr('нужен второй конец прямой'));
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
function definitionPlanePart(value: Record<string, unknown>, path: string, issues: Issues): { refs: string[]; form?: PlaneForm } | null {
  const form = planeFormPart(value.form, `${path}.form`, issues);
  const list = refsOf(value.refs, `${path}.refs`, 3, issues);
  if (!form.ok || !list) return null;
  if (form.form === undefined) return { refs: list };
  const read = readPlaneRef({ refs: list, form: form.form });
  if (typeof read === 'string') return issues.error(`${path}.refs`, planeStructureMessage(read));
  return { refs: list, form: form.form };
}

function parsePointDef(value: unknown, path: string, issues: Issues): PointDef | null {
  if (!isRecord(value)) return issues.error(path, tr('нужен объект с полем kind'));
  const refs = (raw: unknown, at: string, least: number) => refsOf(raw, at, least, issues);

  switch (value.kind) {
    case 'coords': {
      const x = expression(value.x, `${path}.x`, issues);
      const y = expression(value.y, `${path}.y`, issues);
      const z = expression(value.z, `${path}.z`, issues);
      return x !== null && y !== null && z !== null ? { kind: 'coords', x, y, z } : null;
    }
    case 'midpoint':
      if (!isString(value.a) || !isString(value.b)) return issues.error(path, tr('нужны концы отрезка a и b'));
      return { kind: 'midpoint', a: value.a, b: value.b };
    case 'ratio': {
      if (!isString(value.a) || !isString(value.b)) return issues.error(path, tr('нужны концы отрезка a и b'));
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
    case 'on-face': {
      const list = refs(value.refs, `${path}.refs`, 3);
      const u = expression(value.u, `${path}.u`, issues);
      const v = expression(value.v, `${path}.v`, issues);
      return list && u !== null && v !== null ? { kind: 'on-face', refs: list, u, v } : null;
    }
    case 'on-line': {
      if (!isString(value.a) || !isString(value.b)) return issues.error(path, tr('нужны концы прямой a и b'));
      const t = expression(value.t, `${path}.t`, issues);
      return t !== null ? { kind: 'on-line', a: value.a, b: value.b, t } : null;
    }
    case 'cross-circle': {
      if (!isString(value.circleId) || value.circleId === '') return issues.error(`${path}.circleId`, tr('нужно имя окружности'));
      if (!isString(value.a) || !isString(value.b)) return issues.error(path, tr('нужны две точки прямой a и b'));
      if (value.a === value.b) return issues.error(path, tr('для прямой нужны две различные точки'));
      if (value.branch !== 'first' && value.branch !== 'second') return issues.error(`${path}.branch`, tr('неизвестная точка пересечения'));
      return { kind: 'cross-circle', circleId: value.circleId, a: value.a, b: value.b, branch: value.branch };
    }
    case 'on-circle': {
      if (!isString(value.circleId) || value.circleId === '') return issues.error(`${path}.circleId`, tr('нужно имя окружности'));
      if (value.chart !== 'positive' && value.chart !== 'negative')
        return issues.error(`${path}.chart`, tr('неизвестная карта окружности'));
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
        return issues.error(`${path}.chart`, tr('неизвестная карта поверхности'));
      }
      const u = expression(value.u, `${path}.u`, issues);
      const v = expression(value.v, `${path}.v`, issues);
      const t = value.t === undefined ? undefined : expression(value.t, `${path}.t`, issues);
      if (u === null || v === null || t === null) return null;
      if ((value.surface === 'side' || value.surface === 'sphere') && value.chart === undefined) {
        return issues.error(`${path}.chart`, tr('для кривой поверхности нужна карта координат'));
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
    case 'cross-plane': {
      if (!isString(value.a)) return issues.error(path, tr('нужны концы прямой a и b'));
      const first = lineEndsPart(value, path, issues);
      if (!first) return null;
      const plane = definitionPlanePart(value, path, issues);
      const shift = sharePart(value.shift, `${path}.shift`, issues);
      if (!plane || !shift.ok) return null;
      return {
        kind: 'cross-plane',
        a: value.a,
        ...first,
        ...plane,
        ...(shift.value === undefined ? {} : { shift: shift.value }),
      };
    }
    case 'foot-plane':
    case 'reflect-plane': {
      if (!isString(value.point)) return issues.error(path, tr('нужна проецируемая точка'));
      const plane = definitionPlanePart(value, path, issues);
      return plane ? { kind: value.kind, point: value.point, ...plane } : null;
    }
    case 'foot-line': {
      if (!isString(value.point)) return issues.error(path, tr('нужна проецируемая точка'));
      if (!isString(value.a) || !isString(value.b)) return issues.error(path, tr('нужны концы прямой a и b'));
      return { kind: 'foot-line', point: value.point, a: value.a, b: value.b };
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
  issues.error(path, tr('скрытость записывается значением true либо не записывается вовсе'));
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
      issues.error(at, tr('нужен объект точки'));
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
      issues.error(`${at}.id`, tr('id «{{0}}» содержит недопустимые символы', [id]));
      continue;
    }
    if (id !== '' && usedIds.has(id)) {
      issues.error(`${at}.id`, tr('id «{{0}}» повторяется', [id]));
      continue;
    }
    if (id === '') id = allocateId(name, usedIds);

    const role = item.role === 'aux' || (item.role === undefined && def.kind !== 'coords') ? 'aux' : 'vertex';
    if (item.role !== undefined && item.role !== 'aux' && item.role !== 'vertex') {
      issues.error(`${at}.role`, tr('роль бывает только vertex или aux'));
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
    issues.error(path, tr('нужен объект { id, params }'));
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
      report(`${path}.params.${spec.key}`, tr('значение параметра должно быть строкой'));
      params[spec.key] = spec.default;
      return;
    }
    if (spec.kind === 'choice') {
      if (!spec.options.some((option) => option.value === value)) {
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
  const selectors = new Set(definition.params.flatMap((spec) => Object.keys(spec.when ?? {})));
  const readSelectors = new Set<string>();
  const readSelector = (key: string): void => {
    if (readSelectors.has(key)) return;
    readSelectors.add(key);
    const spec = definition.params.find((candidate) => candidate.key === key);
    if (!spec) return;
    for (const dependency of Object.keys(spec.when ?? {})) readSelector(dependency);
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
      issues.error(at, tr('нужен объект отрезка'));
      continue;
    }
    if (!isString(item.a) || !isString(item.b)) {
      issues.error(at, tr('нужны концы a и b'));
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
      issues.error(`${at}.kind`, tr('отрезок бывает только drawn'));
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
    seen.add(id);
    segments.push({
      id,
      a: item.a,
      b: item.b,
      kind: 'drawn',
      ...(item.extend === true ? { extend: true } : {}),
      ...(item.arrow === true ? { arrow: true } : {}),
      ...(item.bold === true ? { bold: true } : {}),
      ...(isSegmentColor(item.color) ? { color: item.color } : {}),
      ...(parseHidden(item.hidden, `${at}.hidden`, issues) ? { hidden: true as const } : {}),
    });
  }
  return segments;
}

function parseCircles(raw: unknown, path: string, ids: ReadonlySet<string>, issues: Issues): SceneCircle[] {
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
      issues.error(at, tr('нужен объект окружности'));
      continue;
    }
    if (!isOneOf(SCENE_CIRCLE_KINDS, item.kind)) {
      issues.error(`${at}.kind`, tr('неизвестный вид окружности «{{0}}»', [String(item.kind)]));
      continue;
    }
    const refs = refsOf(item.refs, `${at}.refs`, 3, issues);
    if (!refs) continue;
    for (const ref of refs) {
      if (!ids.has(ref)) issues.error(`${at}.refs`, tr('точка «{{0}}» в сцене не найдена', [ref]));
    }
    if (item.color !== undefined && !isSegmentColor(item.color)) {
      issues.error(`${at}.color`, tr('неизвестный цвет «{{0}}»', [String(item.color)]));
      continue;
    }
    const id = circleId(item.kind, refs);
    if (seen.has(id)) {
      issues.error(at, tr('такая окружность у этой грани уже есть'));
      continue;
    }
    seen.add(id);
    circles.push({
      id,
      kind: item.kind,
      refs,
      ...(item.bold === true ? { bold: true } : {}),
      ...(isSegmentColor(item.color) ? { color: item.color } : {}),
      ...(parseHidden(item.hidden, `${at}.hidden`, issues) ? { hidden: true as const } : {}),
    });
  }
  return circles;
}

/**
 * Polyhedra on chosen points. The points are stored in the order the teacher named them; the
 * faces, and whether the polyhedron can be built at all, are decided by `resolvePolyhedra` from
 * the current coordinates (D-030), so a document with a point that has moved inside the body
 * must still open. What is checked is what does not depend on coordinates: the points exist in
 * the scene and do not repeat, and the derived id matches the recorded one (D-039).
 */
function parsePolyhedra(raw: unknown, path: string, ids: ReadonlySet<string>, issues: Issues): ScenePolyhedron[] {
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
      issues.error(at, tr('нужен объект многогранника'));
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
      issues.error(at, tr('многогранник на этих точках уже есть'));
      continue;
    }
    seen.add(id);
    if (broken) continue;
    polyhedra.push({
      id,
      refs,
      ...(item.bold === true ? { bold: true } : {}),
      ...(isSegmentColor(item.color) ? { color: item.color } : {}),
      ...(parseHidden(item.hidden, `${at}.hidden`, issues) ? { hidden: true as const } : {}),
    });
  }
  return polyhedra;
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
      issues.error(at, tr('нужен объект { key, color }'));
      continue;
    }
    const corners = item.key.split('|');
    if (corners.length < 3 || corners.some((corner) => !ids.has(corner))) {
      issues.error(`${at}.key`, tr('ключ грани «{{0}}» не соответствует вершинам сцены', [item.key]));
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
      issues.error(`${at}.color`, tr('незакрашенная грань записывается отсутствием строки, а не цветом «обычный»'));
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
      issues.error(at, tr('нужен объект сечения'));
      continue;
    }
    const form = planeFormPart(item.form, `${at}.form`, issues);
    if (!form.ok) continue;
    if (!Array.isArray(item.plane) || !item.plane.every(isString) || (form.form === undefined && item.plane.length !== 3)) {
      issues.error(
        `${at}.plane`,
        form.form === undefined ? tr('нужны три точки секущей плоскости') : tr('нужен список точек секущей плоскости'),
      );
      continue;
    }
    const plane = [...item.plane] as string[];
    const ref: PlaneRef = form.form === undefined ? { refs: plane } : { refs: plane, form: form.form };
    let broken = false;
    for (const id of plane) {
      if (!ids.has(id)) {
        issues.error(`${at}.plane`, tr('точка «{{0}}» в сцене не найдена', [id]));
        broken = true;
      }
    }
    const structure = readPlaneRef(ref, { exactlyThree: form.form === undefined });
    if (typeof structure === 'string') {
      issues.error(
        `${at}.plane`,
        form.form === undefined ? tr('три точки плоскости должны быть различны') : planeStructureMessage(structure),
      );
      broken = true;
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
      if (!bodyIds.has(item.target)) {
        issues.error(`${at}.target`, tr('неизвестный объект сечения «{{0}}»', [item.target]));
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
      ...(form.form === undefined ? {} : { form: form.form }),
      ...(target === undefined ? {} : { target }),
      ...(shift.value === undefined ? {} : { shift: shift.value }),
      ...(item.bold === true ? { bold: true } : {}),
      ...(isSegmentColor(item.color) ? { color: item.color } : {}),
      ...(parseHidden(item.hidden, `${at}.hidden`, issues) ? { hidden: true as const } : {}),
    });
  }
  return sections;
}

/**
 * A body's radius: an expression, the distance between two points, or the radius of a face's
 * circle.
 */
function parseBodyRadius(raw: unknown, path: string, ids: ReadonlySet<string>, issues: Issues): BodyRadius | null {
  if (!isRecord(raw)) return issues.error(path, tr('нужен объект радиуса'));
  switch (raw.kind) {
    case 'expr': {
      const value = expression(raw.value, `${path}.value`, issues);
      return value === null ? null : { kind: 'expr', value };
    }
    case 'to-point': {
      if (!isString(raw.from) || !isString(raw.to)) return issues.error(path, tr('нужны точки from и to'));
      for (const ref of [raw.from, raw.to]) {
        if (!ids.has(ref)) issues.error(path, tr('точка «{{0}}» в сцене не найдена', [ref]));
      }
      return { kind: 'to-point', from: raw.from, to: raw.to };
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

function parseBodies(raw: unknown, path: string, ids: ReadonlySet<string>, issues: Issues): SceneBody[] {
  if (raw === undefined) return [];
  if (!Array.isArray(raw)) {
    issues.error(path, tr('нужен список круглых тел'));
    return [];
  }
  const bodies: SceneBody[] = [];
  const seenIds = new Set<string>();
  const seenDefinitions = new Set<string>();
  for (const [index, item] of raw.entries()) {
    const at = `${path}[${index}]`;
    if (!isRecord(item)) {
      issues.error(at, tr('нужен объект тела'));
      continue;
    }
    if (item.kind !== 'cylinder' && item.kind !== 'cone' && item.kind !== 'sphere') {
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
      if (!isString(value)) return issues.error(`${at}.${key}`, tr('нужен идентификатор точки'));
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
    } else {
      const base = anchor('base');
      const apex = anchor('apex');
      if (base && apex) body = { kind: 'cone', base, apex, radius, ...style };
    }
    if (!body) continue;

    const id = optionalString(item.id)?.trim() || bodyId(body);
    if (seenIds.has(id)) {
      issues.error(`${at}.id`, tr('id «{{0}}» повторяется', [id]));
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
  }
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
      issues.error(at, tr('нужен объект { key, … }'));
      continue;
    }
    const ends = item.key.split('|');
    if (ends.length !== 2 || ends.some((end) => !ids.has(end))) {
      issues.error(`${at}.key`, tr('ключ ребра «{{0}}» не соответствует двум точкам сцены', [item.key]));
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

// ───────────────────────────── sketch ─────────────────────────────

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function coord(value: unknown, path: string, issues: Issues): number | null {
  if (!isFiniteNumber(value)) return issues.error(path, tr('нужно конечное число'));
  return value;
}

/**
 * Reserves every authored id before allocating ids omitted by a handwritten document.
 * This is deliberately a two-pass operation: a missing id early in the list must not
 * claim (and thereby invalidate) an authoritative explicit id written later in it.
 * Explicit duplicates remain corruption because references cannot identify which object
 * the shared spelling was meant to name.
 */
function reserveSketchItemIds(items: readonly unknown[], path: string, prefix: string, issues: Issues): readonly (string | null)[] {
  const ids: (string | null | undefined)[] = new Array(items.length);
  const used = new Set<string>();

  for (const [index, item] of items.entries()) {
    if (!isRecord(item) || item.id === undefined) continue;
    const at = `${path}[${index}].id`;
    if (!isString(item.id) || item.id.trim() === '') {
      ids[index] = issues.error(at, tr('нужен непустой id строкой'));
      continue;
    }
    const id = item.id.trim();
    if (used.has(id)) {
      ids[index] = issues.error(at, tr('id «{{0}}» уже занят другим объектом этого типа', [id]));
      continue;
    }
    used.add(id);
    ids[index] = id;
  }

  for (const index of items.keys()) {
    if (ids[index] !== undefined) continue;
    let id = `${prefix}-${index + 1}`;
    while (used.has(id)) id += '_';
    used.add(id);
    ids[index] = id;
  }
  return ids as readonly (string | null)[];
}

function parseSketchPoints(raw: unknown, path: string, issues: Issues): SketchPoint[] {
  if (raw === undefined) return [];
  if (!Array.isArray(raw)) {
    issues.error(path, tr('нужен список точек наброска'));
    return [];
  }
  const points: SketchPoint[] = [];
  const ids = reserveSketchItemIds(raw, path, 'sk-p', issues);
  const usedNames = new Set<string>();
  for (const [index, item] of raw.entries()) {
    const at = `${path}[${index}]`;
    if (!isRecord(item)) {
      issues.error(at, tr('нужен объект точки наброска'));
      continue;
    }
    const name = optionalString(item.name)?.trim();
    if (!name) {
      issues.error(`${at}.name`, tr('у точки наброска должно быть имя'));
      continue;
    }
    if (usedNames.has(name)) {
      issues.error(`${at}.name`, tr('имя «{{0}}» уже занято другой точкой наброска', [name]));
      continue;
    }
    const x = coord(item.x, `${at}.x`, issues);
    const y = coord(item.y, `${at}.y`, issues);
    const labelPlacement = parseSketchLabelPlacement(item.labelPlacement, `${at}.labelPlacement`, issues);
    if (x === null || y === null || labelPlacement === null) continue;
    const id = ids[index];
    if (!id) continue;
    usedNames.add(name);
    points.push({
      id,
      name,
      x,
      y,
      // Same read as `ScenePoint.origin` above (~line 374): only the exact tag counts,
      // anything else — including an absent field, true of every document written
      // before this — reads as a point the teacher placed on purpose.
      ...(item.origin === 'line' ? { origin: 'line' as const } : {}),
      ...(labelPlacement ? { labelPlacement } : {}),
      ...accentFlag(item.accent),
    });
  }
  return points;
}

/**
 * The accent flag, read the same way `SketchPoint.origin` is: only a literal `true`
 * counts, and anything else — an absent field, true of every document written before the
 * flag existed — reads as "not accented". A malformed value is never worth failing a
 * whole sketch over: unlike a dangling endpoint, the worst it can do is draw one object
 * in the ordinary colour.
 */
function accentFlag(value: unknown): { accent: true } | Record<string, never> {
  return value === true ? { accent: true as const } : {};
}

/** Strict v15 decoder for text that is anchored to another sketch object. */
function parseSketchLabelPlacement(value: unknown, path: string, issues: Issues): SketchLabelPlacement | undefined | null {
  if (value === undefined) return undefined;
  if (!isRecord(value)) return issues.error(path, tr('нужен объект размещения подписи'));
  let offset: [number, number] | undefined;
  if (value.offset !== undefined) {
    if (!Array.isArray(value.offset) || value.offset.length !== 2 || !isFiniteNumber(value.offset[0]) || !isFiniteNumber(value.offset[1])) {
      return issues.error(`${path}.offset`, tr('нужна пара конечных чисел [x, y]'));
    }
    offset = [value.offset[0], value.offset[1]];
  }
  if (value.hidden !== undefined && value.hidden !== true) {
    return issues.error(`${path}.hidden`, tr('допустимо только true; видимая подпись не хранит поле hidden'));
  }
  return normalizeSketchLabelPlacement({
    ...(offset ? { offset } : {}),
    ...(value.hidden === true ? { hidden: true as const } : {}),
  });
}

function markCount(value: unknown, path: string, max: number, issues: Issues): number | null {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0 || value > max) {
    return issues.error(path, tr('нужно целое число от 0 до {{0}}', [max]));
  }
  return value;
}

function parseSketchLines(
  raw: unknown,
  path: string,
  pointIds: ReadonlySet<string>,
  blobIds: ReadonlySet<string>,
  issues: Issues,
): SketchLine[] {
  if (raw === undefined) return [];
  if (!Array.isArray(raw)) {
    issues.error(path, tr('нужен список линий наброска'));
    return [];
  }
  const lines: SketchLine[] = [];
  const ids = reserveSketchItemIds(raw, path, 'sk-l', issues);
  const usedDefinitions = new Set<string>();
  for (const [index, item] of raw.entries()) {
    const at = `${path}[${index}]`;
    if (!isRecord(item)) {
      issues.error(at, tr('нужен объект линии наброска'));
      continue;
    }
    if (!isString(item.a) || !isString(item.b)) {
      issues.error(at, tr('нужны концы a и b'));
      continue;
    }
    if (item.a === item.b) {
      issues.error(at, tr('концы линии совпадают'));
      continue;
    }
    if (!pointIds.has(item.a) || !pointIds.has(item.b)) {
      issues.error(at, tr('линия ссылается на точку, которой нет в наброске'));
      continue;
    }
    if (typeof item.dashed !== 'boolean') {
      issues.error(`${at}.dashed`, tr('нужно true или false'));
      continue;
    }
    const equalMarks = markCount(item.equalMarks, `${at}.equalMarks`, 3, issues);
    const parallelMarks = markCount(item.parallelMarks, `${at}.parallelMarks`, 2, issues);
    if (equalMarks === null || parallelMarks === null) continue;
    if (item.kind !== undefined && !isOneOf(SKETCH_LINE_KINDS, item.kind)) {
      issues.error(`${at}.kind`, tr('нужно segment, ray, line или vector'));
      continue;
    }
    let occludedBy: string[] = [];
    if (item.occludedBy !== undefined) {
      if (!Array.isArray(item.occludedBy) || !item.occludedBy.every(isString)) {
        issues.error(`${at}.occludedBy`, tr('нужен список id плоскостей'));
        continue;
      }
      occludedBy = [...new Set(item.occludedBy)];
      if (occludedBy.some((blobId) => !blobIds.has(blobId))) {
        issues.error(`${at}.occludedBy`, tr('линия ссылается на плоскость, которой нет в наброске'));
        continue;
      }
    }
    let perpendicularTo: SketchLine['perpendicularTo'];
    if (item.perpendicularTo !== undefined) {
      if (
        !isRecord(item.perpendicularTo) ||
        !isString(item.perpendicularTo.blobId) ||
        (item.perpendicularTo.at !== 'a' && item.perpendicularTo.at !== 'b')
      ) {
        issues.error(`${at}.perpendicularTo`, tr('нужны blobId и конец a или b'));
        continue;
      }
      if (!blobIds.has(item.perpendicularTo.blobId)) {
        issues.error(`${at}.perpendicularTo.blobId`, tr('линия ссылается на плоскость, которой нет в наброске'));
        continue;
      }
      perpendicularTo = { blobId: item.perpendicularTo.blobId, at: item.perpendicularTo.at };
    }
    const caption = optionalString(item.caption)?.trim() ?? '';
    const labelPlacement = parseSketchLabelPlacement(item.labelPlacement, `${at}.labelPlacement`, issues);
    if (labelPlacement === null) continue;
    const kind = (item.kind ?? 'segment') as NonNullable<SketchLine['kind']>;
    const definition = canonicalSketchLineDefinition(item.a, item.b, kind);
    if (usedDefinitions.has(definition)) {
      issues.error(at, tr('такая линия с тем же типом и направлением уже есть в наброске'));
      continue;
    }
    const normalizedEqualMarks = kind === 'ray' || kind === 'line' ? 0 : equalMarks;
    if (normalizedEqualMarks !== equalMarks) {
      issues.warn(`${at}.equalMarks`, tr('засечки равенства убраны: они относятся только к отрезку или вектору'));
    }
    const id = ids[index];
    if (!id) continue;
    usedDefinitions.add(definition);
    lines.push({
      id,
      a: item.a,
      b: item.b,
      dashed: item.dashed,
      equalMarks: normalizedEqualMarks as 0 | 1 | 2 | 3,
      parallelMarks: parallelMarks as 0 | 1 | 2,
      ...(item.kind && item.kind !== 'segment' ? { kind: item.kind as NonNullable<SketchLine['kind']> } : {}),
      ...(occludedBy.length > 0 ? { occludedBy } : {}),
      ...(perpendicularTo ? { perpendicularTo } : {}),
      ...(caption ? { caption } : {}),
      ...(labelPlacement ? { labelPlacement } : {}),
      ...accentFlag(item.accent),
    });
  }
  return lines;
}

function parseSketchBlobs(raw: unknown, path: string, issues: Issues): SketchBlob[] {
  if (raw === undefined) return [];
  if (!Array.isArray(raw)) {
    issues.error(path, tr('нужен список облаков наброска'));
    return [];
  }
  const blobs: SketchBlob[] = [];
  const ids = reserveSketchItemIds(raw, path, 'sk-b', issues);
  for (const [index, item] of raw.entries()) {
    const at = `${path}[${index}]`;
    if (!isRecord(item)) {
      issues.error(at, tr('нужен объект облака наброска'));
      continue;
    }
    if (!isString(item.label)) {
      issues.error(`${at}.label`, tr('нужна подпись строкой'));
      continue;
    }
    const rotation = item.rotation === undefined ? 0 : coord(item.rotation, `${at}.rotation`, issues);
    const labelPlacement = parseSketchLabelPlacement(item.labelPlacement, `${at}.labelPlacement`, issues);
    if (rotation === null || labelPlacement === null) continue;
    const path2 = parsePath(item.path, `${at}.path`, 3, issues);
    if (!path2) continue;
    const id = ids[index];
    if (!id) continue;
    blobs.push({
      id,
      label: item.label,
      path: path2,
      ...(Math.abs(rotation) > 1e-9 ? { rotation } : {}),
      ...(labelPlacement ? { labelPlacement } : {}),
      ...accentFlag(item.accent),
    });
  }
  return blobs;
}

function parseSketchLabels(raw: unknown, path: string, issues: Issues): SketchLabel[] {
  if (raw === undefined) return [];
  if (!Array.isArray(raw)) {
    issues.error(path, tr('нужен список надписей наброска'));
    return [];
  }
  const labels: SketchLabel[] = [];
  const ids = reserveSketchItemIds(raw, path, 'sk-t', issues);
  for (const [index, item] of raw.entries()) {
    const at = `${path}[${index}]`;
    if (!isRecord(item)) {
      issues.error(at, tr('нужен объект надписи наброска'));
      continue;
    }
    if (!isString(item.text)) {
      issues.error(`${at}.text`, tr('нужен текст строкой'));
      continue;
    }
    const x = coord(item.x, `${at}.x`, issues);
    const y = coord(item.y, `${at}.y`, issues);
    if (x === null || y === null) continue;
    const id = ids[index];
    if (!id) continue;
    labels.push({ id, x, y, text: item.text, ...accentFlag(item.accent) });
  }
  return labels;
}

/** A `[[x, y], …]` path of at least `least` points, or `null` once anything in it is malformed. */
function parsePath(raw: unknown, path: string, least: number, issues: Issues): [number, number][] | null {
  if (!Array.isArray(raw) || raw.length < least) {
    issues.error(path, tr('нужен путь не менее чем из {{0}} точек', [least]));
    return null;
  }
  const points: [number, number][] = [];
  for (const [index, point] of raw.entries()) {
    if (!Array.isArray(point) || point.length !== 2 || !isFiniteNumber(point[0]) || !isFiniteNumber(point[1])) {
      issues.error(`${path}[${index}]`, tr('нужна пара конечных чисел'));
      return null;
    }
    points.push([point[0], point[1]]);
  }
  return points;
}

function parseSketchStrokes(raw: unknown, path: string, issues: Issues): SketchStroke[] {
  if (raw === undefined) return [];
  if (!Array.isArray(raw)) {
    issues.error(path, tr('нужен список карандашных штрихов наброска'));
    return [];
  }
  const strokes: SketchStroke[] = [];
  const ids = reserveSketchItemIds(raw, path, 'sk-s', issues);
  for (const [index, item] of raw.entries()) {
    const at = `${path}[${index}]`;
    if (!isRecord(item)) {
      issues.error(at, tr('нужен объект карандашного штриха'));
      continue;
    }
    if (typeof item.dashed !== 'boolean') {
      issues.error(`${at}.dashed`, tr('нужно true или false'));
      continue;
    }
    if (item.arrow !== undefined && typeof item.arrow !== 'boolean') {
      issues.error(`${at}.arrow`, tr('нужно true или false'));
      continue;
    }
    const traced = parsePath(item.path, `${at}.path`, 2, issues);
    if (!traced) continue;
    const id = ids[index];
    if (!id) continue;
    strokes.push({ id, path: traced, dashed: item.dashed, ...(item.arrow ? { arrow: true } : {}), ...accentFlag(item.accent) });
  }
  return strokes;
}

function parseSketchCircles(raw: unknown, path: string, issues: Issues): SketchCircle[] {
  if (raw === undefined) return [];
  if (!Array.isArray(raw)) {
    issues.error(path, tr('нужен список окружностей наброска'));
    return [];
  }
  const circles: SketchCircle[] = [];
  const ids = reserveSketchItemIds(raw, path, 'sk-c', issues);
  for (const [index, item] of raw.entries()) {
    const at = `${path}[${index}]`;
    if (!isRecord(item)) {
      issues.error(at, tr('нужен объект окружности наброска'));
      continue;
    }
    const cx = coord(item.cx, `${at}.cx`, issues);
    const cy = coord(item.cy, `${at}.cy`, issues);
    const rx = coord(item.rx, `${at}.rx`, issues);
    const ry = coord(item.ry, `${at}.ry`, issues);
    const rotation = item.rotation === undefined ? 0 : coord(item.rotation, `${at}.rotation`, issues);
    if (cx === null || cy === null || rx === null || ry === null || rotation === null) continue;
    if (rx <= 0 || ry <= 0) {
      issues.error(at, tr('полуоси окружности должны быть положительными'));
      continue;
    }
    if (!isOneOf(SKETCH_CIRCLE_STYLES, item.style)) {
      issues.error(`${at}.style`, tr('нужно solid, dashed или far-dashed'));
      continue;
    }
    const id = ids[index];
    if (!id) continue;
    circles.push({
      id,
      cx,
      cy,
      rx,
      ry,
      style: item.style as SketchCircle['style'],
      ...(Math.abs(rotation) > 1e-9 ? { rotation } : {}),
      ...accentFlag(item.accent),
    });
  }
  return circles;
}

function parseSketchAngles(raw: unknown, path: string, pointIds: ReadonlySet<string>, issues: Issues): SketchAngle[] {
  if (raw === undefined) return [];
  if (!Array.isArray(raw)) {
    issues.error(path, tr('нужен список пометок углов наброска'));
    return [];
  }
  const angles: SketchAngle[] = [];
  const ids = reserveSketchItemIds(raw, path, 'sk-a', issues);
  const usedDefinitions = new Set<string>();
  for (const [index, item] of raw.entries()) {
    const at = `${path}[${index}]`;
    if (!isRecord(item)) {
      issues.error(at, tr('нужен объект пометки угла'));
      continue;
    }
    if (!isString(item.vertex) || !isString(item.a) || !isString(item.b)) {
      issues.error(at, tr('нужны вершина vertex и точки сторон a и b'));
      continue;
    }
    if (item.vertex === item.a || item.vertex === item.b || item.a === item.b) {
      issues.error(at, tr('вершина и стороны угла должны быть тремя разными точками'));
      continue;
    }
    if (!pointIds.has(item.vertex) || !pointIds.has(item.a) || !pointIds.has(item.b)) {
      issues.error(at, tr('пометка угла ссылается на точку, которой нет в наброске'));
      continue;
    }
    if (typeof item.square !== 'boolean') {
      issues.error(`${at}.square`, tr('нужно true или false'));
      continue;
    }
    const arcs = markCount(item.arcs, `${at}.arcs`, 3, issues);
    if (arcs === null) continue;
    if (arcs < 1) {
      issues.error(`${at}.arcs`, tr('нужно целое число от 1 до 3'));
      continue;
    }
    const labelPlacement = parseSketchLabelPlacement(item.labelPlacement, `${at}.labelPlacement`, issues);
    if (labelPlacement === null) continue;
    const definition = canonicalSketchAngleDefinition(item.vertex, item.a, item.b);
    if (usedDefinitions.has(definition)) {
      issues.error(at, tr('такая пометка того же угла уже есть в наброске'));
      continue;
    }
    const id = ids[index];
    if (!id) continue;
    usedDefinitions.add(definition);
    angles.push({
      id,
      vertex: item.vertex,
      a: item.a,
      b: item.b,
      label: optionalString(item.label) ?? '',
      square: item.square,
      arcs: arcs as 1 | 2 | 3,
      ...(labelPlacement ? { labelPlacement } : {}),
      ...accentFlag(item.accent),
    });
  }
  return angles;
}

function parseSketchAreas(raw: unknown, path: string, points: readonly SketchPoint[], issues: Issues): SketchArea[] {
  if (raw === undefined) return [];
  if (!Array.isArray(raw)) {
    issues.error(path, tr('нужен список замкнутых областей наброска'));
    return [];
  }
  const areas: SketchArea[] = [];
  const ids = reserveSketchItemIds(raw, path, 'sk-r', issues);
  const pointIds = new Set(points.map((point) => point.id));
  const usedBoundaries = new Set<string>();
  for (const [index, item] of raw.entries()) {
    const at = `${path}[${index}]`;
    if (!isRecord(item) || !Array.isArray(item.points) || !item.points.every(isString)) {
      issues.error(at, tr('область задаётся списком точек'));
      continue;
    }
    if (item.points.length < 3 || new Set(item.points).size !== item.points.length) {
      issues.error(`${at}.points`, tr('нужны не менее трёх разных точек'));
      continue;
    }
    if (item.points.some((id) => !pointIds.has(id))) {
      issues.error(`${at}.points`, tr('область ссылается на точку, которой нет в наброске'));
      continue;
    }
    if (!isOneOf(SKETCH_AREA_STYLES, item.style)) {
      issues.error(`${at}.style`, tr('нужно fill или hatch'));
      continue;
    }
    const geometryIssue = sketchAreaIssue({ ...emptySketch(), points: [...points] }, item.points);
    if (geometryIssue === 'self-intersection') {
      issues.error(`${at}.points`, tr('точки должны идти подряд по границе области; сейчас граница пересекает сама себя'));
      continue;
    }
    if (geometryIssue === 'degenerate') {
      issues.error(`${at}.points`, tr('область имеет почти нулевую площадь'));
      continue;
    }
    const boundary = canonicalSketchAreaBoundary(item.points);
    if (usedBoundaries.has(boundary)) {
      issues.error(at, tr('такая область уже есть в наброске (начальная точка и направление обхода не меняют область)'));
      continue;
    }
    const id = ids[index];
    if (!id) continue;
    usedBoundaries.add(boundary);
    areas.push({ id, points: [...item.points], style: item.style, ...accentFlag(item.accent) });
  }
  return areas;
}

/**
 * The strict, all-or-nothing reading every other field of the scene gets: `raw.sketch`
 * decoded field by field, every malformed item logged against `issues`. Kept apart from
 * `parseSketch` below so that function can run this against a private `Issues` of its own
 * and decide, once, what a failure here should cost — see its doc comment.
 */
function parseSketchFields(raw: unknown, path: string, issues: Issues): Sketch {
  if (!isRecord(raw)) {
    issues.error(path, tr('нужен объект наброска'));
    return emptySketch();
  }
  const points = parseSketchPoints(raw.points, `${path}.points`, issues);
  const pointIds = new Set(points.map((point) => point.id));
  const blobs = parseSketchBlobs(raw.blobs, `${path}.blobs`, issues);
  const blobIds = new Set(blobs.map((blob) => blob.id));
  const lines = parseSketchLines(raw.lines, `${path}.lines`, pointIds, blobIds, issues);
  const labels = parseSketchLabels(raw.labels, `${path}.labels`, issues);
  const strokes = parseSketchStrokes(raw.strokes, `${path}.strokes`, issues);
  const circles = parseSketchCircles(raw.circles, `${path}.circles`, issues);
  const angles = parseSketchAngles(raw.angles, `${path}.angles`, pointIds, issues);
  const areas = parseSketchAreas(raw.areas, `${path}.areas`, points, issues);
  return { points, lines, blobs, labels, strokes, circles, angles, areas };
}

/**
 * The sketch is illustration, not model data: `model/sketch.ts`'s import boundary keeps
 * it off every solver, `StatementReference`, and coordinate export, so nothing else in
 * the document can be wrong as a consequence of the sketch being wrong. That is exactly
 * the line the rest of this file draws around the whole-document refusal (see the file's
 * opening comment and D-012's stale-reference `warn` above): the all-or-nothing rule is
 * for data other parts of the document depend on — a dangling segment endpoint, a
 * duplicate id — where reading half of it and pretending the rest is fine would produce a
 * scene that quietly doesn't mean what it says. A malformed sketch item can't do that to
 * anything outside itself, so it does not get to fail a lesson that otherwise opens clean:
 * it drops to an empty sketch, and the drop is reported as one `warn`, not an `error` —
 * the teacher keeps the figure, the task and the statement, and redraws the schematic.
 */
function parseSketch(raw: unknown, path: string, issues: Issues): Sketch {
  if (raw === undefined) return emptySketch();
  const local = new Issues();
  const sketch = parseSketchFields(raw, path, local);
  for (const warning of local.warnings) issues.warn(warning.path, warning.message);
  if (local.failed) {
    issues.warn(path, tr('набросок повреждён и был очищен — {{0}}', [describeIssues(local.errors)]));
    return emptySketch();
  }
  return sketch;
}

function parseScene(raw: unknown, path: string, issues: Issues): Scene | null {
  if (!isRecord(raw)) return issues.error(path, tr('нужен объект сцены'));

  const listed = raw.points;
  const extra = raw.extraPoints;
  if (listed !== undefined && extra !== undefined) {
    return issues.error(`${path}.extraPoints`, tr('вместе с полным списком points дополнительные точки не задаются'));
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
          issues.error(`${path}.extraPoints`, tr('id «{{0}}» уже занят вершиной заготовки', [point.id]));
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
  const circles = parseCircles(raw.circles, `${path}.circles`, ids, issues);
  const polyhedra = parsePolyhedra(raw.polyhedra, `${path}.polyhedra`, ids, issues);
  const bodies = parseBodies(raw.bodies, `${path}.bodies`, ids, issues);
  const circleIds = new Set(circles.map((circle) => circle.id));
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
  const sections = parseSections(raw.sections, `${path}.sections`, ids, new Set(bodies.map((body) => body.id)), issues);
  const sketch = parseSketch(raw.sketch, `${path}.sketch`, issues);

  if (raw.title !== undefined && !isString(raw.title)) issues.error(`${path}.title`, tr('название должно быть строкой'));

  if (issues.failed) return null;
  return {
    title: (optionalString(raw.title) ?? '').trim(),
    template,
    points,
    segments,
    circles,
    polyhedra,
    sections,
    bodies,
    edgeStyles,
    faceStyles,
    sketch,
  };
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
  if (!isRecord(value)) return issues.error(path, tr('нужен объект ссылки'));
  if (value.clause !== undefined) {
    if (value.kind !== 'parameter') {
      return issues.error(`${path}.clause`, tr('Полная запись исходных данных доступна только для ссылки на параметр.'));
    }
    if (typeof value.clause !== 'boolean') return issues.error(`${path}.clause`, tr('нужно true или false'));
  }
  if (value.definition !== undefined) {
    if (value.kind !== 'figure' && value.kind !== 'point') {
      return issues.error(`${path}.definition`, tr('Определение можно включить только в ссылку на фигуру или точку.'));
    }
    if (typeof value.definition !== 'boolean') return issues.error(`${path}.definition`, tr('нужно true или false'));
  }
  const definition = value.definition === true ? { definition: true as const } : {};
  const known = (id: string, at: string): boolean => {
    if (!ids.has(id)) issues.warn(at, tr('ссылка на точку «{{0}}», которой нет в сцене — её нужно заменить или удалить', [id]));
    return true;
  };
  switch (value.kind) {
    case 'figure':
      return { kind: 'figure', ...definition };
    case 'point':
      if (!isString(value.pointId) || value.pointId === '') return issues.error(path, tr('нужен pointId'));
      return known(value.pointId, path) ? { kind: 'point', pointId: value.pointId, ...definition } : null;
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
      if (!isString(value.bodyId) || value.bodyId === '') return issues.error(path, tr('нужен bodyId'));
      // As with a point: a vanished body is a state the platform creates itself, so it is a
      // warning, not a refusal to open the document (D-012).
      if (!bodies.has(value.bodyId)) {
        issues.warn(path, tr('ссылка на тело «{{0}}», которого нет в сцене — его нужно заменить или удалить', [value.bodyId]));
      }
      return { kind: 'body', bodyId: value.bodyId };
    case 'polyhedron':
      if (!isString(value.polyhedronId) || value.polyhedronId === '') return issues.error(path, tr('нужен polyhedronId'));
      // Like a body: a vanished polyhedron is a state the platform makes itself.
      if (!polyhedra.has(value.polyhedronId)) {
        issues.warn(
          path,
          tr('ссылка на многогранник «{{0}}», которого нет в сцене — его нужно заменить или удалить', [value.polyhedronId]),
        );
      }
      return { kind: 'polyhedron', polyhedronId: value.polyhedronId };
    case 'parameter':
      if (!isString(value.key) || value.key === '') return issues.error(path, tr('нужен ключ параметра'));
      return value.clause === true ? { kind: 'parameter', key: value.key, clause: true } : { kind: 'parameter', key: value.key };
    case 'taskField':
      if (!isString(value.key) || value.key === '') return issues.error(path, tr('нужен ключ поля задачи'));
      return { kind: 'taskField', key: value.key };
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
  if (!Array.isArray(raw)) return issues.error(path, tr('нужен список узлов условия'));
  const nodes: StatementNode[] = [];
  const used = new Set<string>();
  for (const [index, item] of raw.entries()) {
    const at = `${path}[${index}]`;
    if (!isRecord(item)) {
      issues.error(at, tr('нужен объект узла'));
      continue;
    }
    // A node's id is needed only for stability while editing — if it is missing, one is issued.
    let id = optionalString(item.id) ?? '';
    if (id !== '' && used.has(id)) {
      issues.error(`${at}.id`, tr('id «{{0}}» повторяется', [id]));
      continue;
    }
    if (id === '') {
      id = `statement-${index}`;
      while (used.has(id)) id += '_';
    }
    used.add(id);
    if (item.kind === 'text') {
      if (!isString(item.text)) {
        issues.error(`${at}.text`, tr('текст должен быть строкой'));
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
    issues.error(`${at}.kind`, tr('узел бывает text или reference'));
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

function parseStatement(raw: unknown, path: string, scene: Scene, issues: Issues): StoredStatementState | null {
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

  if (!isRecord(raw)) return issues.error(path, tr('нужно условие: строка с плейсхолдерами или объект'));
  if (raw.mode === 'generated') {
    if (!isRecord(raw.generator)) return issues.error(`${path}.generator`, tr('Не указан источник автоматического условия.'));
    if (raw.generator.kind === 'scene') return { mode: 'generated', generator: { kind: 'scene' } };
    if (raw.generator.kind === 'library' && isString(raw.generator.taskId) && findLibraryTask(raw.generator.taskId)) {
      return { mode: 'generated', generator: { kind: 'library', taskId: raw.generator.taskId } };
    }
    return issues.error(`${path}.generator`, tr('Источник автоматического условия не поддерживается.'));
  }
  const edited = raw.edited === true;
  if (raw.mode === 'plain') {
    if (!isString(raw.text)) return issues.error(`${path}.text`, tr('текст условия должен быть строкой'));
    return { mode: 'plain', text: raw.text, edited };
  }
  if (raw.mode === 'scene') {
    const nodes = parseStatementNodes(raw.nodes, `${path}.nodes`, ids, bodies, polyhedra, issues);
    return nodes ? { mode: 'scene', nodes, edited } : null;
  }
  return issues.error(`${path}.mode`, tr('условие бывает plain или scene'));
}

// ───────────────────────────── quantity and task fields ─────────────────────────────

function parseScale(raw: unknown, path: string, issues: Issues): MeasureScale | null {
  if (raw === undefined || raw === null) return { kind: 'plain' };
  if (!isRecord(raw)) return issues.error(path, tr('нужен объект величины'));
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
  return issues.error(`${path}.kind`, tr('величина бывает plain, symbol или unit'));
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
  const slots: Record<string, SlotValue> = {};
  for (const spec of specs) slots[spec.key] = [];
  if (raw === undefined || raw === null) return slots;
  if (!isRecord(raw)) return issues.error(path, tr('нужен объект полей задачи'));

  for (const [key, value] of Object.entries(raw)) {
    const spec = specs.find((candidate) => candidate.key === key);
    if (!spec) {
      issues.error(`${path}.${key}`, tr('у задачи «{{0}}» нет такого поля', [getTaskSpec(kind).title]));
      continue;
    }
    // A plane given by parallelism is an object; only a field that accepts it may hold one,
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
        issues.error(`${path}.${key}`, tr('в поле «{{0}}» нужно {{1}} тело, указано {{2}}', [spec.label, spec.count, list.length]));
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
      issues.error(`${path}.${key}`, tr('в поле «{{0}}» нужно {{1}} точек, указано {{2}}', [spec.label, spec.count, list.length]));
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
      issues.warn(`${path}.flags.${key}`, tr('нужно true или false — взято значение по умолчанию'));
      return DEFAULT_PRESENTATION.flags[key];
    }
    return given;
  };
  const boolean = (key: keyof PresentationState, fallback: boolean): boolean => {
    const given = value[key];
    if (given === undefined) return fallback;
    if (typeof given !== 'boolean') {
      issues.warn(`${path}.${key}`, tr('нужно true или false — взято значение по умолчанию'));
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
    },
    sceneMeasures: boolean('sceneMeasures', DEFAULT_PRESENTATION.sceneMeasures),
    netLengths: boolean('netLengths', DEFAULT_PRESENTATION.netLengths),
    projectionLengths: boolean('projectionLengths', DEFAULT_PRESENTATION.projectionLengths),
    projectionHeights: boolean('projectionHeights', DEFAULT_PRESENTATION.projectionHeights),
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
  if (!isRecord(input)) return { ok: false, errors: [{ path: '', message: tr('нужен объект документа') }] };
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
      : parseStatement(raw.statement, 'statement', scene, issues);
  const scale = parseScale(raw.scale, 'scale', issues);

  let documentId = optionalString(raw.documentId)?.trim() ?? '';
  if (raw.documentId !== undefined && documentId === '') issues.error('documentId', tr('идентификатор не может быть пустым'));
  if (documentId === '') documentId = createDocumentId();

  let revision = 1;
  if (raw.revision !== undefined) {
    if (typeof raw.revision !== 'number' || !Number.isInteger(raw.revision) || raw.revision < 1) {
      issues.error('revision', tr('ревизия — целое число не меньше 1'));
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
    issues.error('figureEdited', tr('нужно true или false'));
  }
  const presentation = parsePresentation(raw.presentation, 'presentation', issues);
  const classVariants = parseClassVariants(raw.classVariants, 'classVariants', issues);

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
      solutionMethod: solutionMethod as SolutionMethod,
      ...(solutionRoute ? { solutionRoute } : {}),
      slots,
      statement,
      scale,
      provenance,
      figureEdited: raw.figureEdited === true,
      presentation,
      ...(classVariants ? { classVariants } : {}),
    },
  };
}

/**
 * The set of problem variants. Everything in it can be made again by the search except the numbers a teacher typed,
 * so a field that does not read is dropped with a warning instead of making the whole lesson unopenable: the
 * lesson is the task, and the set only a printing of it. Absent and `null` both mean none.
 */
function parseClassVariants(value: unknown, path: string, issues: Issues): ClassVariantsSet | undefined {
  if (value === undefined || value === null) return undefined;
  const dropped = (message: string): undefined => {
    issues.warn(path, tr('набор вариантов задачи не прочитан и не сохранён: {{0}}', [message]));
    return undefined;
  };
  if (!isRecord(value)) return dropped(tr('нужен объект'));
  const limits = CLASS_VARIANTS_LIMITS;
  const paramsOf = (item: unknown): Record<string, string> | null => {
    if (!isRecord(item)) return null;
    const entries = Object.entries(item);
    if (entries.length > limits.params) return null;
    const params: Record<string, string> = {};
    for (const [key, text] of entries) {
      if (
        !/^[A-Za-z0-9_]+$/.test(key) ||
        key.length > limits.keyLength ||
        !isString(text) ||
        text.length < 1 ||
        text.length > limits.valueLength ||
        /[\u0000-\u001f\u007f]/.test(text)
      )
        return null;
      params[key] = text;
    }
    return params;
  };
  const { basis, count, perPage, drawing, repeat, print, variants, excluded } = value;
  // A set stored without an explicit name-line preference keeps the line.
  const nameLine = value.nameLine ?? true;
  if (!isString(basis) || basis.length < 1 || basis.length > 100) return dropped(tr('не распознана основа набора'));
  if (typeof count !== 'number' || !Number.isInteger(count) || count < VARIANTS_COUNT.min || count > VARIANTS_COUNT.max)
    return dropped(tr('число вариантов вне допустимых пределов'));
  if (perPage !== 2 && perPage !== 4) return dropped(tr('карточек на листе может быть 2 или 4'));
  if (typeof drawing !== 'boolean' || typeof repeat !== 'boolean' || typeof nameLine !== 'boolean')
    return dropped(tr('нужно true или false'));
  if (print !== 'both' && print !== 'cards' && print !== 'answers') return dropped(tr('не распознано, что печатать'));
  if (!Array.isArray(variants) || variants.length > limits.variants) return dropped(tr('слишком много вариантов или список повреждён'));
  if (!Array.isArray(excluded) || excluded.length > limits.excluded)
    return dropped(tr('слишком много исключённых вариантов или список повреждён'));
  const stored: ClassVariantsSet['variants'] = [];
  for (const item of variants) {
    const params = isRecord(item) ? paramsOf(item.params) : null;
    if (!params || !isRecord(item) || (item.source !== 'generated' && item.source !== 'teacher'))
      return dropped(tr('вариант записан неверно'));
    stored.push({ params, source: item.source });
  }
  const left: ClassVariantsSet['excluded'] = [];
  for (const item of excluded) {
    const params = paramsOf(item);
    if (!params) return dropped(tr('исключённый вариант записан неверно'));
    left.push(params);
  }
  // Every variant of the list is printed, so the count is never below their number.
  return { basis, count: Math.max(count, stored.length), perPage, drawing, nameLine, repeat, print, variants: stored, excluded: left };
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
    issues.error(path, tr('ход решения записывается объектом'));
    return undefined;
  }
  const idList = (item: unknown, at: string, least: number, exactly?: number): string[] | undefined => {
    if (!Array.isArray(item) || !item.every(isString) || (exactly !== undefined ? item.length !== exactly : item.length < least)) {
      issues.error(at, exactly !== undefined ? tr('нужны ровно {{0}} точки', [exactly]) : tr('нужно не меньше {{0}} точек', [least]));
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
  const point = (item: ScenePoint): ScenePoint => {
    const def = item.def;
    switch (def.kind) {
      case 'coords':
        return { ...item, def: { ...def, x: canonicalExpression(def.x), y: canonicalExpression(def.y), z: canonicalExpression(def.z) } };
      case 'ratio':
        return { ...item, def: { ...def, m: canonicalExpression(def.m), n: canonicalExpression(def.n) } };
      case 'on-face':
        return { ...item, def: { ...def, u: canonicalExpression(def.u), v: canonicalExpression(def.v) } };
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
      case 'cross-circle':
      case 'midpoint':
      case 'polyhedron-center':
      case 'face-center':
      case 'face-incenter':
      case 'face-common-circle-center':
      case 'face-circumcenter':
      case 'cross-lines':
      case 'cross-plane':
      case 'foot-plane':
      case 'foot-line':
      case 'reflect-point':
      case 'reflect-plane':
        return item;
    }
  };
  const template = document.scene.template;
  const definition = template ? getTemplate(template.id) : undefined;
  return {
    ...document,
    scene: {
      ...document.scene,
      title: document.scene.title.trim(),
      points: document.scene.points.map(point),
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
    },
  };
}

// ─────────────────────────────── file ───────────────────────────────

export interface DocumentArchive {
  format: 'stereometry-archive';
  version: 1;
  exportedAt: string;
  draft: DocumentEnvelope | null;
  scenes: DocumentEnvelope[];
}

export function downloadJson(value: DocumentState | DocumentArchive, filename: string): void {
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
  | { kind: 'archive'; archive: DocumentArchive; warnings: DocumentIssue[] };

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
    throw new DocumentImportError([{ path: '', message: tr('файл не является корректным JSON') }]);
  }
  if (isRecord(raw) && raw.format === 'stereometry-archive') {
    const archive = parseArchive(raw);
    if (!archive.ok) throw new DocumentImportError(archive.errors);
    return { kind: 'archive', archive: archive.archive, warnings: archive.warnings };
  }
  const parsed = parseDocument(raw);
  if (!parsed.ok) throw new DocumentImportError(parsed.errors);
  return {
    kind: 'document',
    document: parsed.document,
    warnings: [...parsed.warnings, ...facesWarnings(raw, parsed.document)],
  };
}

function parseEnvelope(raw: unknown, path: string, issues: Issues): DocumentEnvelope | null {
  if (!isRecord(raw) || raw.envelope !== 'stereometry-envelope' || raw.version !== 1) {
    return issues.error(path, tr('нужна оболочка stereometry-envelope версии 1'));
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

export type ArchiveOutcome = { ok: true; archive: DocumentArchive; warnings: DocumentIssue[] } | { ok: false; errors: DocumentIssue[] };

export function parseArchive(raw: unknown): ArchiveOutcome {
  const issues = new Issues();
  if (!isRecord(raw) || raw.format !== 'stereometry-archive' || raw.version !== 1) {
    return { ok: false, errors: [{ path: 'format', message: tr('нужен архив stereometry-archive версии 1') }] };
  }
  if (!Array.isArray(raw.scenes)) return { ok: false, errors: [{ path: 'scenes', message: tr('нужен список задач') }] };
  const scenes: DocumentEnvelope[] = [];
  for (const [index, item] of raw.scenes.entries()) {
    const envelope = parseEnvelope(item, `scenes[${index}]`, issues);
    if (envelope) scenes.push(envelope);
  }
  // The archive may have no draft at all — that is no reason to reject the whole file.
  const draft = raw.draft === undefined || raw.draft === null ? null : parseEnvelope(raw.draft, 'draft', issues);
  if (issues.failed) return { ok: false, errors: issues.errors };
  return {
    ok: true,
    warnings: issues.warnings,
    archive: {
      format: 'stereometry-archive',
      version: 1,
      exportedAt: optionalString(raw.exportedAt) ?? new Date().toISOString(),
      draft,
      scenes,
    },
  };
}
