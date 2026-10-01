/**
 * Граница документа: разбор, проверка и запись.
 *
 * Проверка строгая и говорящая. Прежняя версия молча выбрасывала непонятное — отрезок
 * на несуществующую точку, лишнюю точку в поле задачи, незнакомый тип задачи, — и
 * документ открывался «похожим на правильный». Для файла, написанного руками или
 * сгенерированного, это худший из исходов: ошибку никто не увидит. Теперь каждая
 * находка попадает в список с путём до места, и документ либо открывается целиком,
 * либо не открывается вовсе.
 *
 * Исключение одно и осознанное: подготовка показа чинится по полям. Испорченный
 * переключатель «сетка» не повод потерять задачу.
 *
 * Часть полей на входе необязательна — id точек и отрезков, id узлов условия,
 * `documentId`, `revision`, `provenance`, а при заданной заготовке и сами вершины.
 * Приложение при записи заполняет их всегда; необязательны они для того, кто пишет
 * документ руками или порождает его моделью.
 */

import type { ProjectionBase } from '../geometry/project';
import { canonicalExpression, tryParseExact } from '../math/parse';
import type { MeasureScale } from '../math/dimension';
import { LENGTH_UNITS, type LengthUnit } from '../i18n/locale';
import { computeFigure, describeFacesMismatch } from '../model/figure';
import { allocateId, bodyDefinitionKey, bodyId, canonicalEdgeKey, canonicalFaceKey, circleId, definitionBodyId, definitionCircleId, definitionRefs, idFromName, parseAnglePart, parseRationalPart, parseRatioPart, resolveScene, sceneFromTemplate, sectionId, segmentId, shareText } from '../model/scene';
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
import { getTemplate } from '../model/templates';
import type { RouteCode } from '../solve/routes';
import type { BodyRadius, EdgeStyleOverride, FaceStyleOverride, NewBody, PointDef, Scene, SceneBody, SceneCircle, ScenePoint, ScenePolyhedron, SceneSection, Segment, Sketch, SketchAngle, SketchArea, SketchBlob, SketchCircle, SketchLabel, SketchLabelPlacement, SketchLine, SketchPoint, SketchStroke } from '../model/types';
import { isSegmentColor } from '../scene/palette';
import { LABEL_SCALES, PROJECTIONS, type LabelScale, type Projection, type ViewportFlags } from '../scene/view';
import { TASK_SPECS, getTaskSpec, targetObjectOf, targetTakes, threePointPlaneOnly, type PlaneSlotValue, type SlotSpec, type SlotValue, type SolutionMethod, type TaskKind } from '../solve/types';
import {
  DEFAULT_PRESENTATION,
  DOCUMENT_FORMAT,
  DOCUMENT_VERSION,
  STEP_REVEALS,
  createDocumentId,
  envelopeDocument,
  type CenterView,
  type DocumentEnvelope,
  type DocumentState,
  type PresentationState,
  type StatementNode,
  type StatementReference,
  type StatementState,
  type StepReveal,
} from './document';
import { compileStatementTemplate } from './statementSource';

// ───────────────────────────── находки проверки ─────────────────────────────

export interface DocumentIssue {
  /** Где именно: `scene.points[2].def.a`. */
  path: string;
  message: string;
}

export type ParseOutcome =
  | { ok: true; document: DocumentState; warnings: DocumentIssue[] }
  | { ok: false; errors: DocumentIssue[] };

export class DocumentImportError extends Error {
  constructor(readonly issues: readonly DocumentIssue[]) {
    super(issues.length === 1 ? issues[0].message : `Ошибок в документе: ${issues.length}`);
    this.name = 'DocumentImportError';
  }
}

export function describeIssues(issues: readonly DocumentIssue[], limit = 5): string {
  const shown = issues.slice(0, limit).map((issue) => `${issue.path}: ${issue.message}`);
  const rest = issues.length - shown.length;
  return rest > 0 ? `${shown.join('; ')} — и ещё ${rest}` : shown.join('; ');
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

// ───────────────────────────── мелкие проверки ─────────────────────────────

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isString(value: unknown): value is string {
  return typeof value === 'string';
}

function optionalString(value: unknown): string | undefined {
  return isString(value) ? value : undefined;
}

/**
 * Граница строгости проходит по одному правилу: **то, что площадка способна создать
 * сама, документ не отвергает**. Иначе учитель, набравший в поле координаты «2+»,
 * потерял бы черновик при перезагрузке.
 *
 * Незаконченное выражение — как раз такой случай: поле подсвечено красным, решение
 * заблокировано, и это уже сказано пользователю в интерфейсе. В документе оно остаётся
 * замечанием, а не ошибкой. Дубль идентификатора или ссылка на несуществующую точку —
 * наоборот: площадка их не создаёт, значит, это ошибка написавшего файл.
 */
function expression(value: unknown, path: string, issues: Issues): string | null {
  if (!isString(value)) return issues.error(path, 'нужно выражение строкой');
  const text = canonicalExpression(value);
  const parsed = tryParseExact(text);
  if (!parsed.ok) issues.warn(path, `«${value}» не вычисляется: ${parsed.error}`);
  return text;
}

function ratioPart(value: unknown, path: string, issues: Issues): string | null {
  if (!isString(value)) return issues.error(path, 'нужно выражение строкой');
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
    issues.error(path, 'перенос плоскости записывается рациональным числом строкой');
    return { ok: false };
  }
  const parsed = parseRationalPart(canonicalExpression(value));
  if (!parsed.ok) {
    issues.error(path, `«${value}»: перенос плоскости должен быть рациональным числом`);
    return { ok: false };
  }
  return { ok: true, value: shareText(parsed.value) };
}

/** A signed rational angle in degrees; southern latitudes are negative. */
function anglePart(value: unknown, path: string, issues: Issues): string | null {
  if (!isString(value)) return issues.error(path, 'нужно выражение строкой');
  const text = canonicalExpression(value);
  const parsed = parseAnglePart(text);
  if (!parsed.ok) issues.warn(path, `«${value}»: ${parsed.error}`);
  return text;
}

// ───────────────────────────── точки и определения ─────────────────────────────

/** Список вершин грани: и определения точек, и окружности читают его одинаково. */
function refsOf(raw: unknown, path: string, least: number, issues: Issues): string[] | null {
  if (!Array.isArray(raw) || !raw.every(isString)) return issues.error(path, 'нужен список имён точек');
  if (raw.length < least) return issues.error(path, `нужно не менее ${least} точек`);
  return raw as string[];
}

/**
 * How a record fixes a plane (`form`, D-097): absent for through-points, otherwise one of the
 * known codes. An unknown code is an error, not a remark: read as three points, the same ids
 * would name another plane, and the mathematics would change silently (D-075).
 */
function planeFormPart(value: unknown, path: string, issues: Issues): { ok: true; form: PlaneForm | undefined } | { ok: false } {
  if (value === undefined) return { ok: true, form: undefined };
  if (!PLANE_FORMS.includes(value as PlaneForm)) {
    issues.error(path, 'неизвестный способ задать плоскость');
    return { ok: false };
  }
  return { ok: true, form: value as PlaneForm };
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
    return issues.error(path, spec.plane ? planeStructureMessage(threePointPlaneOnly(spec)) : 'нужен список имён точек');
  }
  if (value.form === undefined) return issues.error(`${path}.form`, 'плоскость по трём точкам записывается списком');
  const form = planeFormPart(value.form, `${path}.form`, issues);
  if (!form.ok || form.form === undefined) return null;
  if (!Array.isArray(value.refs) || !value.refs.every(isString)) {
    return issues.error(`${path}.refs`, 'нужен список имён точек');
  }
  const refs = [...value.refs] as string[];
  const read = readPlaneRef({ refs, form: form.form });
  if (typeof read === 'string') return issues.error(`${path}.refs`, planeStructureMessage(read));
  const missing = refs.filter((id) => !ids.has(id));
  if (missing.length > 0) return issues.error(`${path}.refs`, `в сцене нет точек: ${missing.join(', ')}`);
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
    return issues.error(path, 'нужен второй конец прямой или направление, но не оба');
  }
  if (hasB) {
    return isString(value.b) ? { b: value.b } : issues.error(`${path}.b`, 'нужен второй конец прямой');
  }
  const along = value.along;
  if (!Array.isArray(along) || along.length !== 2 || !isString(along[0]) || !isString(along[1])) {
    return issues.error(`${path}.along`, 'направление задают двумя точками');
  }
  if (along[0] === along[1]) return issues.error(`${path}.along`, 'точки направления должны различаться');
  return { along: [along[0], along[1]] };
}

/**
 * The plane of a point definition: `refs`, read with `form`. Without a form the refs are a
 * face or three points — at least three, as always; with one, `readPlaneRef` checks the
 * layout of its roles. Whether the ids exist is checked with every other reference.
 */
function definitionPlanePart(
  value: Record<string, unknown>,
  path: string,
  issues: Issues,
): { refs: string[]; form?: PlaneForm } | null {
  const form = planeFormPart(value.form, `${path}.form`, issues);
  const list = refsOf(value.refs, `${path}.refs`, 3, issues);
  if (!form.ok || !list) return null;
  if (form.form === undefined) return { refs: list };
  const read = readPlaneRef({ refs: list, form: form.form });
  if (typeof read === 'string') return issues.error(`${path}.refs`, planeStructureMessage(read));
  return { refs: list, form: form.form };
}

function parsePointDef(value: unknown, path: string, issues: Issues): PointDef | null {
  if (!isRecord(value)) return issues.error(path, 'нужен объект с полем kind');
  const refs = (raw: unknown, at: string, least: number) => refsOf(raw, at, least, issues);

  switch (value.kind) {
    case 'coords': {
      const x = expression(value.x, `${path}.x`, issues);
      const y = expression(value.y, `${path}.y`, issues);
      const z = expression(value.z, `${path}.z`, issues);
      return x !== null && y !== null && z !== null ? { kind: 'coords', x, y, z } : null;
    }
    case 'midpoint':
      if (!isString(value.a) || !isString(value.b)) return issues.error(path, 'нужны концы отрезка a и b');
      return { kind: 'midpoint', a: value.a, b: value.b };
    case 'ratio': {
      if (!isString(value.a) || !isString(value.b)) return issues.error(path, 'нужны концы отрезка a и b');
      const m = ratioPart(value.m, `${path}.m`, issues);
      const n = ratioPart(value.n, `${path}.n`, issues);
      return m !== null && n !== null ? { kind: 'ratio', a: value.a, b: value.b, m, n } : null;
    }
    case 'polyhedron-center': {
      const list = refs(value.refs, `${path}.refs`, 4);
      if (
        value.definition !== 'center-of-symmetry'
        && value.definition !== 'regular-tetrahedron-center'
      ) return issues.error(`${path}.definition`, 'неизвестный способ построения центра многогранника');
      return list ? { kind: 'polyhedron-center', refs: list, definition: value.definition } : null;
    }
    case 'face-center': {
      const list = refs(value.refs, `${path}.refs`, 3);
      if (
        value.definition !== 'triangle-medians' &&
        value.definition !== 'parallelogram-diagonals' &&
        value.definition !== 'regular-polygon-symmetry'
      ) {
        return issues.error(`${path}.definition`, 'неизвестный способ построения центра грани');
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
      if (!isString(value.a) || !isString(value.b)) return issues.error(path, 'нужны концы прямой a и b');
      const t = expression(value.t, `${path}.t`, issues);
      return t !== null ? { kind: 'on-line', a: value.a, b: value.b, t } : null;
    }
    case 'cross-circle': {
      if (!isString(value.circleId) || value.circleId === '') return issues.error(`${path}.circleId`, 'нужно имя окружности');
      if (!isString(value.a) || !isString(value.b)) return issues.error(path, 'нужны две точки прямой a и b');
      if (value.a === value.b) return issues.error(path, 'для прямой нужны две различные точки');
      if (value.branch !== 'first' && value.branch !== 'second') return issues.error(`${path}.branch`, 'неизвестная точка пересечения');
      return { kind: 'cross-circle', circleId: value.circleId, a: value.a, b: value.b, branch: value.branch };
    }
    case 'on-circle': {
      if (!isString(value.circleId) || value.circleId === '') return issues.error(`${path}.circleId`, 'нужно имя окружности');
      if (value.chart !== 'positive' && value.chart !== 'negative') return issues.error(`${path}.chart`, 'неизвестная карта окружности');
      const u = expression(value.u, `${path}.u`, issues);
      if (u === null) return null;
      const rational = parseRationalPart(u);
      if (!rational.ok) return issues.error(`${path}.u`, rational.error);
      return { kind: 'on-circle', circleId: value.circleId, chart: value.chart, u };
    }
    case 'on-body': {
      if (!isString(value.bodyId)) return issues.error(path, 'нужно имя круглого тела');
      if (value.surface !== 'base' && value.surface !== 'top' && value.surface !== 'side' && value.surface !== 'sphere') {
        return issues.error(`${path}.surface`, 'неизвестная поверхность круглого тела');
      }
      if (value.chart !== undefined && value.chart !== 'positive' && value.chart !== 'negative') {
        return issues.error(`${path}.chart`, 'неизвестная карта поверхности');
      }
      const u = expression(value.u, `${path}.u`, issues);
      const v = expression(value.v, `${path}.v`, issues);
      const t = value.t === undefined ? undefined : expression(value.t, `${path}.t`, issues);
      if (u === null || v === null || t === null) return null;
      if ((value.surface === 'side' || value.surface === 'sphere') && value.chart === undefined) {
        return issues.error(`${path}.chart`, 'для кривой поверхности нужна карта координат');
      }
      if (value.surface === 'side' && t === undefined) {
        return issues.error(`${path}.t`, 'для боковой поверхности нужен параметр высоты');
      }
      return { kind: 'on-body', bodyId: value.bodyId, surface: value.surface, chart: value.chart, u, v, t };
    }
    case 'cross-lines': {
      if (!isString(value.a) || !isString(value.c) || !isString(value.d)) {
        return issues.error(path, 'нужны четыре точки двух прямых');
      }
      const first = lineEndsPart(value, path, issues);
      if (!first) return null;
      return { kind: 'cross-lines', a: value.a, ...first, c: value.c, d: value.d };
    }
    case 'cross-plane': {
      if (!isString(value.a)) return issues.error(path, 'нужны концы прямой a и b');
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
      if (!isString(value.point)) return issues.error(path, 'нужна проецируемая точка');
      const plane = definitionPlanePart(value, path, issues);
      return plane ? { kind: value.kind, point: value.point, ...plane } : null;
    }
    case 'foot-line': {
      if (!isString(value.point)) return issues.error(path, 'нужна проецируемая точка');
      if (!isString(value.a) || !isString(value.b)) return issues.error(path, 'нужны концы прямой a и b');
      return { kind: 'foot-line', point: value.point, a: value.a, b: value.b };
    }
    case 'reflect-point': {
      if (!isString(value.point) || !isString(value.center)) {
        return issues.error(path, 'нужны точка и центр симметрии');
      }
      return { kind: 'reflect-point', point: value.point, center: value.center };
    }
    case 'rim-angle': {
      if (!isString(value.bodyId)) return issues.error(path, 'нужно имя круглого тела');
      if (value.cap !== 'base' && value.cap !== 'top') {
        return issues.error(`${path}.cap`, 'основание бывает нижним или верхним');
      }
      const angle = anglePart(value.angle, `${path}.angle`, issues);
      return angle !== null
        ? { kind: 'rim-angle', bodyId: value.bodyId, cap: value.cap, angle }
        : null;
    }
    case 'sphere-angle': {
      if (!isString(value.bodyId)) return issues.error(path, 'нужно имя круглого тела');
      const latitude = anglePart(value.latitude, `${path}.latitude`, issues);
      const longitude = anglePart(value.longitude, `${path}.longitude`, issues);
      return latitude !== null && longitude !== null
        ? { kind: 'sphere-angle', bodyId: value.bodyId, latitude, longitude }
        : null;
    }
    case 'side-angle': {
      if (!isString(value.bodyId)) return issues.error(path, 'нужно имя круглого тела');
      const angle = anglePart(value.angle, `${path}.angle`, issues);
      const t = ratioPart(value.t, `${path}.t`, issues);
      return angle !== null && t !== null
        ? { kind: 'side-angle', bodyId: value.bodyId, angle, t }
        : null;
    }
    default:
      return issues.error(`${path}.kind`, `неизвестный способ задания точки «${String(value.kind)}»`);
  }
}

/**
 * Скрытость построения (D-055). В документе она либо `true`, либо не записана вовсе:
 * отсутствие поля означает «объект виден», поэтому прежние работы открываются как были.
 */
function parseHidden(value: unknown, path: string, issues: Issues): boolean {
  if (value === undefined) return false;
  if (value === true) return true;
  issues.error(path, 'скрытость записывается значением true либо не записывается вовсе');
  return false;
}

function parsePoints(raw: unknown, path: string, issues: Issues): ScenePoint[] | null {
  if (!Array.isArray(raw)) return issues.error(path, 'нужен список точек');
  const points: ScenePoint[] = [];
  const usedIds = new Set<string>();
  const usedNames = new Set<string>();

  for (const [index, item] of raw.entries()) {
    const at = `${path}[${index}]`;
    if (!isRecord(item)) {
      issues.error(at, 'нужен объект точки');
      continue;
    }
    const name = optionalString(item.name)?.trim();
    if (!name) {
      issues.error(`${at}.name`, 'у точки должно быть имя');
      continue;
    }
    if (usedNames.has(name)) {
      issues.error(`${at}.name`, `имя «${name}» уже занято другой точкой`);
      continue;
    }
    const def = parsePointDef(item.def, `${at}.def`, issues);
    if (!def) continue;

    // Явный id уважается; иначе он выводится из имени — так документ можно писать руками.
    let id = optionalString(item.id)?.trim() ?? '';
    if (id !== '' && idFromName(id) !== id) {
      issues.error(`${at}.id`, `id «${id}» содержит недопустимые символы`);
      continue;
    }
    if (id !== '' && usedIds.has(id)) {
      issues.error(`${at}.id`, `id «${id}» повторяется`);
      continue;
    }
    if (id === '') id = allocateId(name, usedIds);

    const role = item.role === 'aux' || (item.role === undefined && def.kind !== 'coords') ? 'aux' : 'vertex';
    if (item.role !== undefined && item.role !== 'aux' && item.role !== 'vertex') {
      issues.error(`${at}.role`, 'роль бывает только vertex или aux');
      continue;
    }
    const hidden = parseHidden(item.hidden, `${at}.hidden`, issues);
    // Скрывают только построения: многогранник задан своими вершинами, и «скрытая
    // вершина» означала бы другую фигуру.
    if (hidden && role === 'vertex') {
      issues.error(`${at}.hidden`, 'вершину многогранника скрыть нельзя');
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

// ───────────────────────────── сцена ─────────────────────────────

function parseTemplate(
  raw: unknown,
  path: string,
  issues: Issues,
  { strictParams }: { strictParams: boolean },
): Scene['template'] {
  if (raw === undefined || raw === null) return null;
  if (!isRecord(raw) || !isString(raw.id)) {
    issues.error(path, 'нужен объект { id, params }');
    return null;
  }
  const definition = getTemplate(raw.id);
  const report = (at: string, message: string) => {
    if (strictParams) issues.error(at, message);
    else issues.warn(at, `${message}; пересборка по заготовке будет недоступна`);
  };
  if (!definition) {
    report(`${path}.id`, `неизвестная заготовка «${raw.id}»`);
    return strictParams ? null : { id: raw.id, params: {} };
  }

  const params: Record<string, string> = {};
  const given = isRecord(raw.params) ? raw.params : {};
  for (const spec of definition.params) {
    const value = given[spec.key];
    if (value === undefined) {
      params[spec.key] = spec.default;
      continue;
    }
    if (!isString(value)) {
      report(`${path}.params.${spec.key}`, 'значение параметра должно быть строкой');
      params[spec.key] = spec.default;
      continue;
    }
    if (spec.kind === 'choice') {
      if (!spec.options.some((option) => option.value === value)) {
        report(`${path}.params.${spec.key}`, `недопустимое значение «${value}»`);
        params[spec.key] = spec.default;
        continue;
      }
      params[spec.key] = value;
      continue;
    }
    const text = canonicalExpression(value);
    const parsed = tryParseExact(text);
    if (!parsed.ok) {
      report(`${path}.params.${spec.key}`, `«${value}» не разбирается: ${parsed.error}`);
      params[spec.key] = spec.default;
      continue;
    }
    params[spec.key] = text;
  }
  for (const key of Object.keys(given)) {
    if (!definition.params.some((spec) => spec.key === key)) {
      issues.warn(`${path}.params.${key}`, 'заготовка не знает такого параметра — значение отброшено');
    }
  }
  return { id: raw.id, params };
}

function parseSegments(
  raw: unknown,
  path: string,
  ids: ReadonlySet<string>,
  issues: Issues,
): Segment[] {
  if (raw === undefined) return [];
  if (!Array.isArray(raw)) {
    issues.error(path, 'нужен список отрезков');
    return [];
  }
  const segments: Segment[] = [];
  const seen = new Set<string>();
  for (const [index, item] of raw.entries()) {
    const at = `${path}[${index}]`;
    if (!isRecord(item)) {
      issues.error(at, 'нужен объект отрезка');
      continue;
    }
    if (!isString(item.a) || !isString(item.b)) {
      issues.error(at, 'нужны концы a и b');
      continue;
    }
    if (item.a === item.b) {
      issues.error(at, 'концы отрезка совпадают');
      continue;
    }
    for (const end of [item.a, item.b]) {
      if (!ids.has(end)) issues.error(at, `точка «${end}» в сцене не найдена`);
    }
    if (item.kind === 'edge') {
      issues.error(`${at}.kind`, 'рёбра многогранника задаются гранями, а не отрезками');
      continue;
    }
    if (item.kind !== undefined && item.kind !== 'drawn') {
      issues.error(`${at}.kind`, 'отрезок бывает только drawn');
      continue;
    }
    const id = segmentId(item.a, item.b);
    if (seen.has(id)) {
      issues.error(at, 'такой отрезок уже проведён');
      continue;
    }
    if (item.color !== undefined && !isSegmentColor(item.color)) {
      issues.error(`${at}.color`, `неизвестный цвет «${String(item.color)}»`);
      continue;
    }
    if (item.extend === true && item.arrow === true) {
      issues.error(at, 'вектор не продолжается за конец: выберите стрелку или продолжение');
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

function parseCircles(
  raw: unknown,
  path: string,
  ids: ReadonlySet<string>,
  issues: Issues,
): SceneCircle[] {
  if (raw === undefined) return [];
  if (!Array.isArray(raw)) {
    issues.error(path, 'нужен список окружностей');
    return [];
  }
  const circles: SceneCircle[] = [];
  const seen = new Set<string>();
  for (const [index, item] of raw.entries()) {
    const at = `${path}[${index}]`;
    if (!isRecord(item)) {
      issues.error(at, 'нужен объект окружности');
      continue;
    }
    if (item.kind !== 'face-incircle' && item.kind !== 'face-circumcircle') {
      issues.error(`${at}.kind`, `неизвестный вид окружности «${String(item.kind)}»`);
      continue;
    }
    const refs = refsOf(item.refs, `${at}.refs`, 3, issues);
    if (!refs) continue;
    for (const ref of refs) {
      if (!ids.has(ref)) issues.error(`${at}.refs`, `точка «${ref}» в сцене не найдена`);
    }
    if (item.color !== undefined && !isSegmentColor(item.color)) {
      issues.error(`${at}.color`, `неизвестный цвет «${String(item.color)}»`);
      continue;
    }
    const id = circleId(item.kind, refs);
    if (seen.has(id)) {
      issues.error(at, 'такая окружность у этой грани уже есть');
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
 * Многогранники на выбранных точках. Хранятся точки в том порядке, в каком их назвал учитель;
 * грани, и то, строится ли многогранник вообще, решает `resolvePolyhedra` по текущим
 * координатам (D-030), поэтому документ с точкой, ушедшей внутрь тела, обязан открываться.
 * Проверяется то, что от координат не зависит: точки есть в сцене, не повторяются, а
 * выведенный id совпадает с записанным (D-039).
 */
function parsePolyhedra(
  raw: unknown,
  path: string,
  ids: ReadonlySet<string>,
  issues: Issues,
): ScenePolyhedron[] {
  if (raw === undefined) return [];
  if (!Array.isArray(raw)) {
    issues.error(path, 'нужен список многогранников');
    return [];
  }
  const polyhedra: ScenePolyhedron[] = [];
  const seen = new Set<string>();
  for (const [index, item] of raw.entries()) {
    const at = `${path}[${index}]`;
    if (!isRecord(item)) {
      issues.error(at, 'нужен объект многогранника');
      continue;
    }
    const refs = refsOf(item.refs, `${at}.refs`, 4, issues);
    if (!refs) continue;
    let broken = false;
    for (const ref of refs) {
      if (!ids.has(ref)) {
        issues.error(`${at}.refs`, `точка «${ref}» в сцене не найдена`);
        broken = true;
      }
    }
    if (new Set(refs).size !== refs.length) {
      issues.error(`${at}.refs`, 'точки многогранника не должны повторяться');
      broken = true;
    }
    if (item.color !== undefined && !isSegmentColor(item.color)) {
      issues.error(`${at}.color`, `неизвестный цвет «${String(item.color)}»`);
      continue;
    }
    const id = polyhedronId(refs);
    if (item.id !== undefined && item.id !== id) {
      issues.error(`${at}.id`, 'имя многогранника не совпадает с его точками');
      continue;
    }
    if (seen.has(id)) {
      issues.error(at, 'многогранник на этих точках уже есть');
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
 * Оформление граней: цвет, которым учитель закрасил грань.
 *
 * Сама грань не хранится — она приходит из оболочки (D-030), — поэтому проверяется только
 * ключ: вершины сцены, по возрастанию, не меньше трёх. Совпадает ли этот набор с настоящей
 * гранью, здесь не спрашивается, как не спрашивается и у ребра: грань может появиться и
 * исчезнуть при изменении фигуры, и устаревшая запись просто перестаёт что-либо красить.
 */
function parseFaceStyles(
  raw: unknown,
  path: string,
  ids: ReadonlySet<string>,
  issues: Issues,
): FaceStyleOverride[] {
  if (raw === undefined) return [];
  if (!Array.isArray(raw)) {
    issues.error(path, 'нужен список оформления граней');
    return [];
  }
  const styles: FaceStyleOverride[] = [];
  const seen = new Set<string>();
  for (const [index, item] of raw.entries()) {
    const at = `${path}[${index}]`;
    if (!isRecord(item) || !isString(item.key)) {
      issues.error(at, 'нужен объект { key, color }');
      continue;
    }
    const corners = item.key.split('|');
    if (corners.length < 3 || corners.some((corner) => !ids.has(corner))) {
      issues.error(`${at}.key`, `ключ грани «${item.key}» не соответствует вершинам сцены`);
      continue;
    }
    if (canonicalFaceKey(corners) !== item.key) {
      issues.error(`${at}.key`, 'вершины грани должны идти в алфавитном порядке');
      continue;
    }
    if (!isSegmentColor(item.color)) {
      issues.error(`${at}.color`, `неизвестный цвет «${String(item.color)}»`);
      continue;
    }
    // «обычный» — это отсутствие закраски, и говорит о нём отсутствие записи. Две записи
    // об одном и том же состоянии развели бы «не закрашена» на два написания.
    if (item.color === 'default') {
      issues.error(`${at}.color`, 'незакрашенная грань записывается отсутствием строки, а не цветом «обычный»');
      continue;
    }
    if (seen.has(item.key)) {
      issues.error(at, 'у этой грани уже задан цвет');
      continue;
    }
    seen.add(item.key);
    styles.push({ key: item.key, color: item.color });
  }
  return styles;
}

/**
 * Сечения плоскостью. Хранится определение — плоскость так, как её задали (три точки или
 * точки с прямыми либо плоскостью, которым она параллельна, D-097), — и проверяется оно же:
 * то, что плоскость существует и вправду режет фигуру, решает уже `resolveSections` по
 * текущим координатам, и документ с неудачным сечением обязан открываться вместе с причиной.
 */
function parseSections(
  raw: unknown,
  path: string,
  ids: ReadonlySet<string>,
  bodyIds: ReadonlySet<string>,
  issues: Issues,
): SceneSection[] {
  if (raw === undefined) return [];
  if (!Array.isArray(raw)) {
    issues.error(path, 'нужен список сечений');
    return [];
  }
  const sections: SceneSection[] = [];
  const seen = new Set<string>();
  for (const [index, item] of raw.entries()) {
    const at = `${path}[${index}]`;
    if (!isRecord(item)) {
      issues.error(at, 'нужен объект сечения');
      continue;
    }
    const form = planeFormPart(item.form, `${at}.form`, issues);
    if (!form.ok) continue;
    if (!Array.isArray(item.plane) || !item.plane.every(isString)
      || (form.form === undefined && item.plane.length !== 3)) {
      issues.error(`${at}.plane`, form.form === undefined ? 'нужны три точки секущей плоскости' : 'нужен список точек секущей плоскости');
      continue;
    }
    const plane = [...item.plane] as string[];
    const ref: PlaneRef = form.form === undefined ? { refs: plane } : { refs: plane, form: form.form };
    let broken = false;
    for (const id of plane) {
      if (!ids.has(id)) {
        issues.error(`${at}.plane`, `точка «${id}» в сцене не найдена`);
        broken = true;
      }
    }
    const structure = readPlaneRef(ref, { exactlyThree: form.form === undefined });
    if (typeof structure === 'string') {
      issues.error(`${at}.plane`, form.form === undefined ? 'три точки плоскости должны быть различны' : planeStructureMessage(structure));
      broken = true;
    }
    // Что рассекается. Отсутствие поля означает многогранник — ровно как пустое поле
    // задачи, — а имя круглого тела означает это тело. Ничего третьего быть не может:
    // неизвестное имя не «игнорируется», о нём говорится (D-075).
    let target: string | undefined;
    if (item.target !== undefined) {
      if (!isString(item.target)) {
        issues.error(`${at}.target`, 'нужно имя того, что рассекается');
        continue;
      }
      if (!bodyIds.has(item.target)) {
        issues.error(`${at}.target`, `неизвестный объект сечения «${item.target}»`);
        continue;
      }
      target = item.target;
    }
    if (item.color !== undefined && !isSegmentColor(item.color)) {
      issues.error(`${at}.color`, `неизвестный цвет «${String(item.color)}»`);
      continue;
    }
    // «Параллельный перенос»: the same error policy as `target` beside it, because the
    // share decides which plane is cut — see `sharePart`.
    const shift = sharePart(item.shift, `${at}.shift`, issues);
    if (!shift.ok) continue;
    const id = sectionId(ref, target);
    if (seen.has(id)) {
      issues.error(at, 'сечение этой плоскостью уже есть');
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

/** Радиус тела: выражение, расстояние между точками или радиус окружности грани. */
function parseBodyRadius(
  raw: unknown,
  path: string,
  ids: ReadonlySet<string>,
  issues: Issues,
): BodyRadius | null {
  if (!isRecord(raw)) return issues.error(path, 'нужен объект радиуса');
  switch (raw.kind) {
    case 'expr': {
      const value = expression(raw.value, `${path}.value`, issues);
      return value === null ? null : { kind: 'expr', value };
    }
    case 'to-point': {
      if (!isString(raw.from) || !isString(raw.to)) return issues.error(path, 'нужны точки from и to');
      for (const ref of [raw.from, raw.to]) {
        if (!ids.has(ref)) issues.error(path, `точка «${ref}» в сцене не найдена`);
      }
      return { kind: 'to-point', from: raw.from, to: raw.to };
    }
    case 'face-incircle':
    case 'face-circumcircle': {
      const refs = refsOf(raw.refs, `${path}.refs`, 3, issues);
      if (!refs) return null;
      for (const ref of refs) {
        if (!ids.has(ref)) issues.error(`${path}.refs`, `точка «${ref}» в сцене не найдена`);
      }
      return { kind: raw.kind, refs };
    }
    default:
      return issues.error(`${path}.kind`, `неизвестный способ задания радиуса «${String(raw.kind)}»`);
  }
}

function parseBodies(
  raw: unknown,
  path: string,
  ids: ReadonlySet<string>,
  issues: Issues,
): SceneBody[] {
  if (raw === undefined) return [];
  if (!Array.isArray(raw)) {
    issues.error(path, 'нужен список круглых тел');
    return [];
  }
  const bodies: SceneBody[] = [];
  const seenIds = new Set<string>();
  const seenDefinitions = new Set<string>();
  for (const [index, item] of raw.entries()) {
    const at = `${path}[${index}]`;
    if (!isRecord(item)) {
      issues.error(at, 'нужен объект тела');
      continue;
    }
    if (item.kind !== 'cylinder' && item.kind !== 'cone' && item.kind !== 'sphere') {
      issues.error(`${at}.kind`, `неизвестное круглое тело «${String(item.kind)}»`);
      continue;
    }
    if (item.color !== undefined && !isSegmentColor(item.color)) {
      issues.error(`${at}.color`, `неизвестный цвет «${String(item.color)}»`);
      continue;
    }
    const radius = parseBodyRadius(item.radius, `${at}.radius`, ids, issues);
    if (!radius) continue;

    const anchor = (key: string): string | null => {
      const value = item[key];
      if (!isString(value)) return issues.error(`${at}.${key}`, 'нужен идентификатор точки');
      if (!ids.has(value)) issues.error(`${at}.${key}`, `точка «${value}» в сцене не найдена`);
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
      issues.error(`${at}.id`, `id «${id}» повторяется`);
      continue;
    }
    const definition = bodyDefinitionKey(body);
    if (seenDefinitions.has(definition)) {
      issues.error(at, 'такое тело в сцене уже есть');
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
    issues.error(path, 'нужен список граней');
    return null;
  }
  const faces: string[][] = [];
  for (const [index, face] of raw.entries()) {
    const at = `${path}[${index}]`;
    if (!Array.isArray(face) || !face.every(isString)) {
      issues.error(at, 'грань — список имён точек по кругу');
      continue;
    }
    const list = face as string[];
    if (list.length < 3) {
      issues.error(at, 'в грани должно быть не менее трёх точек');
      continue;
    }
    if (new Set(list).size !== list.length) {
      issues.error(at, 'точка входит в грань дважды');
      continue;
    }
    const missing = list.filter((id) => !ids.has(id));
    if (missing.length > 0) {
      issues.error(at, `в сцене нет точек: ${missing.join(', ')}`);
      continue;
    }
    faces.push([...list]);
  }
  return faces.length > 0 ? faces : null;
}

function parseEdgeStyles(
  raw: unknown,
  path: string,
  ids: ReadonlySet<string>,
  issues: Issues,
): EdgeStyleOverride[] {
  if (raw === undefined) return [];
  if (!Array.isArray(raw)) {
    issues.error(path, 'нужен список оформления рёбер');
    return [];
  }
  const styles: EdgeStyleOverride[] = [];
  for (const [index, item] of raw.entries()) {
    const at = `${path}[${index}]`;
    if (!isRecord(item) || !isString(item.key)) {
      issues.error(at, 'нужен объект { key, … }');
      continue;
    }
    const ends = item.key.split('|');
    if (ends.length !== 2 || ends.some((end) => !ids.has(end))) {
      issues.error(`${at}.key`, `ключ ребра «${item.key}» не соответствует двум точкам сцены`);
      continue;
    }
    if (canonicalEdgeKey(ends[0], ends[1]) !== item.key) {
      issues.error(`${at}.key`, 'концы ребра должны идти в алфавитном порядке');
      continue;
    }
    if (item.color !== undefined && !isSegmentColor(item.color)) {
      issues.error(`${at}.color`, `неизвестный цвет «${String(item.color)}»`);
      continue;
    }
    // The key is sorted by id and says nothing about direction, so the arrow names its own
    // end. Any other id would describe a vector along some other line entirely.
    if (item.arrowTo !== undefined && !(isString(item.arrowTo) && ends.includes(item.arrowTo))) {
      issues.error(`${at}.arrowTo`, `стрелка «${String(item.arrowTo)}» не на конце ребра «${item.key}»`);
      continue;
    }
    // The same refusal a drawn line gets for the same contradiction: a vector ends at its
    // arrowhead and goes no further.
    if (item.extend === true && item.arrowTo !== undefined) {
      issues.error(at, 'вектор не продолжается за конец: выберите стрелку или продолжение');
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

// ───────────────────────────── набросок ─────────────────────────────

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function coord(value: unknown, path: string, issues: Issues): number | null {
  if (!isFiniteNumber(value)) return issues.error(path, 'нужно конечное число');
  return value;
}

/**
 * Reserves every authored id before allocating ids omitted by a handwritten document.
 * This is deliberately a two-pass operation: a missing id early in the list must not
 * claim (and thereby invalidate) an authoritative explicit id written later in it.
 * Explicit duplicates remain corruption because references cannot identify which object
 * the shared spelling was meant to name.
 */
function reserveSketchItemIds(
  items: readonly unknown[],
  path: string,
  prefix: string,
  issues: Issues,
): readonly (string | null)[] {
  const ids: (string | null | undefined)[] = new Array(items.length);
  const used = new Set<string>();

  for (const [index, item] of items.entries()) {
    if (!isRecord(item) || item.id === undefined) continue;
    const at = `${path}[${index}].id`;
    if (!isString(item.id) || item.id.trim() === '') {
      ids[index] = issues.error(at, 'нужен непустой id строкой');
      continue;
    }
    const id = item.id.trim();
    if (used.has(id)) {
      ids[index] = issues.error(at, `id «${id}» уже занят другим объектом этого типа`);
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
    issues.error(path, 'нужен список точек наброска');
    return [];
  }
  const points: SketchPoint[] = [];
  const ids = reserveSketchItemIds(raw, path, 'sk-p', issues);
  const usedNames = new Set<string>();
  for (const [index, item] of raw.entries()) {
    const at = `${path}[${index}]`;
    if (!isRecord(item)) {
      issues.error(at, 'нужен объект точки наброска');
      continue;
    }
    const name = optionalString(item.name)?.trim();
    if (!name) {
      issues.error(`${at}.name`, 'у точки наброска должно быть имя');
      continue;
    }
    if (usedNames.has(name)) {
      issues.error(`${at}.name`, `имя «${name}» уже занято другой точкой наброска`);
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
function parseSketchLabelPlacement(
  value: unknown,
  path: string,
  issues: Issues,
): SketchLabelPlacement | undefined | null {
  if (value === undefined) return undefined;
  if (!isRecord(value)) return issues.error(path, 'нужен объект размещения подписи');
  let offset: [number, number] | undefined;
  if (value.offset !== undefined) {
    if (!Array.isArray(value.offset)
      || value.offset.length !== 2
      || !isFiniteNumber(value.offset[0])
      || !isFiniteNumber(value.offset[1])) {
      return issues.error(`${path}.offset`, 'нужна пара конечных чисел [x, y]');
    }
    offset = [value.offset[0], value.offset[1]];
  }
  if (value.hidden !== undefined && value.hidden !== true) {
    return issues.error(`${path}.hidden`, 'допустимо только true; видимая подпись не хранит поле hidden');
  }
  return normalizeSketchLabelPlacement({
    ...(offset ? { offset } : {}),
    ...(value.hidden === true ? { hidden: true as const } : {}),
  });
}

function markCount(value: unknown, path: string, max: number, issues: Issues): number | null {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0 || value > max) {
    return issues.error(path, `нужно целое число от 0 до ${max}`);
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
    issues.error(path, 'нужен список линий наброска');
    return [];
  }
  const lines: SketchLine[] = [];
  const ids = reserveSketchItemIds(raw, path, 'sk-l', issues);
  const usedDefinitions = new Set<string>();
  for (const [index, item] of raw.entries()) {
    const at = `${path}[${index}]`;
    if (!isRecord(item)) {
      issues.error(at, 'нужен объект линии наброска');
      continue;
    }
    if (!isString(item.a) || !isString(item.b)) {
      issues.error(at, 'нужны концы a и b');
      continue;
    }
    if (item.a === item.b) {
      issues.error(at, 'концы линии совпадают');
      continue;
    }
    if (!pointIds.has(item.a) || !pointIds.has(item.b)) {
      issues.error(at, 'линия ссылается на точку, которой нет в наброске');
      continue;
    }
    if (typeof item.dashed !== 'boolean') {
      issues.error(`${at}.dashed`, 'нужно true или false');
      continue;
    }
    const equalMarks = markCount(item.equalMarks, `${at}.equalMarks`, 3, issues);
    const parallelMarks = markCount(item.parallelMarks, `${at}.parallelMarks`, 2, issues);
    if (equalMarks === null || parallelMarks === null) continue;
    const kinds = new Set(['segment', 'ray', 'line', 'vector']);
    if (item.kind !== undefined && (!isString(item.kind) || !kinds.has(item.kind))) {
      issues.error(`${at}.kind`, 'нужно segment, ray, line или vector');
      continue;
    }
    let occludedBy: string[] = [];
    if (item.occludedBy !== undefined) {
      if (!Array.isArray(item.occludedBy) || !item.occludedBy.every(isString)) {
        issues.error(`${at}.occludedBy`, 'нужен список id плоскостей');
        continue;
      }
      occludedBy = [...new Set(item.occludedBy)];
      if (occludedBy.some((blobId) => !blobIds.has(blobId))) {
        issues.error(`${at}.occludedBy`, 'линия ссылается на плоскость, которой нет в наброске');
        continue;
      }
    }
    let perpendicularTo: SketchLine['perpendicularTo'];
    if (item.perpendicularTo !== undefined) {
      if (!isRecord(item.perpendicularTo)
        || !isString(item.perpendicularTo.blobId)
        || (item.perpendicularTo.at !== 'a' && item.perpendicularTo.at !== 'b')) {
        issues.error(`${at}.perpendicularTo`, 'нужны blobId и конец a или b');
        continue;
      }
      if (!blobIds.has(item.perpendicularTo.blobId)) {
        issues.error(`${at}.perpendicularTo.blobId`, 'линия ссылается на плоскость, которой нет в наброске');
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
      issues.error(at, 'такая линия с тем же типом и направлением уже есть в наброске');
      continue;
    }
    const normalizedEqualMarks = kind === 'ray' || kind === 'line' ? 0 : equalMarks;
    if (normalizedEqualMarks !== equalMarks) {
      issues.warn(`${at}.equalMarks`, 'засечки равенства убраны: они относятся только к отрезку или вектору');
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
    issues.error(path, 'нужен список облаков наброска');
    return [];
  }
  const blobs: SketchBlob[] = [];
  const ids = reserveSketchItemIds(raw, path, 'sk-b', issues);
  for (const [index, item] of raw.entries()) {
    const at = `${path}[${index}]`;
    if (!isRecord(item)) {
      issues.error(at, 'нужен объект облака наброска');
      continue;
    }
    if (!isString(item.label)) {
      issues.error(`${at}.label`, 'нужна подпись строкой');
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
    issues.error(path, 'нужен список надписей наброска');
    return [];
  }
  const labels: SketchLabel[] = [];
  const ids = reserveSketchItemIds(raw, path, 'sk-t', issues);
  for (const [index, item] of raw.entries()) {
    const at = `${path}[${index}]`;
    if (!isRecord(item)) {
      issues.error(at, 'нужен объект надписи наброска');
      continue;
    }
    if (!isString(item.text)) {
      issues.error(`${at}.text`, 'нужен текст строкой');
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
    issues.error(path, `нужен путь не менее чем из ${least} точек`);
    return null;
  }
  const points: [number, number][] = [];
  for (const [index, point] of raw.entries()) {
    if (!Array.isArray(point) || point.length !== 2 || !isFiniteNumber(point[0]) || !isFiniteNumber(point[1])) {
      issues.error(`${path}[${index}]`, 'нужна пара конечных чисел');
      return null;
    }
    points.push([point[0], point[1]]);
  }
  return points;
}

function parseSketchStrokes(raw: unknown, path: string, issues: Issues): SketchStroke[] {
  if (raw === undefined) return [];
  if (!Array.isArray(raw)) {
    issues.error(path, 'нужен список карандашных штрихов наброска');
    return [];
  }
  const strokes: SketchStroke[] = [];
  const ids = reserveSketchItemIds(raw, path, 'sk-s', issues);
  for (const [index, item] of raw.entries()) {
    const at = `${path}[${index}]`;
    if (!isRecord(item)) {
      issues.error(at, 'нужен объект карандашного штриха');
      continue;
    }
    if (typeof item.dashed !== 'boolean') {
      issues.error(`${at}.dashed`, 'нужно true или false');
      continue;
    }
    if (item.arrow !== undefined && typeof item.arrow !== 'boolean') {
      issues.error(`${at}.arrow`, 'нужно true или false');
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

const CIRCLE_STYLES: ReadonlySet<string> = new Set(['solid', 'dashed', 'far-dashed']);

function parseSketchCircles(raw: unknown, path: string, issues: Issues): SketchCircle[] {
  if (raw === undefined) return [];
  if (!Array.isArray(raw)) {
    issues.error(path, 'нужен список окружностей наброска');
    return [];
  }
  const circles: SketchCircle[] = [];
  const ids = reserveSketchItemIds(raw, path, 'sk-c', issues);
  for (const [index, item] of raw.entries()) {
    const at = `${path}[${index}]`;
    if (!isRecord(item)) {
      issues.error(at, 'нужен объект окружности наброска');
      continue;
    }
    const cx = coord(item.cx, `${at}.cx`, issues);
    const cy = coord(item.cy, `${at}.cy`, issues);
    const rx = coord(item.rx, `${at}.rx`, issues);
    const ry = coord(item.ry, `${at}.ry`, issues);
    const rotation = item.rotation === undefined ? 0 : coord(item.rotation, `${at}.rotation`, issues);
    if (cx === null || cy === null || rx === null || ry === null || rotation === null) continue;
    if (rx <= 0 || ry <= 0) {
      issues.error(at, 'полуоси окружности должны быть положительными');
      continue;
    }
    if (!isString(item.style) || !CIRCLE_STYLES.has(item.style)) {
      issues.error(`${at}.style`, 'нужно solid, dashed или far-dashed');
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
    issues.error(path, 'нужен список пометок углов наброска');
    return [];
  }
  const angles: SketchAngle[] = [];
  const ids = reserveSketchItemIds(raw, path, 'sk-a', issues);
  const usedDefinitions = new Set<string>();
  for (const [index, item] of raw.entries()) {
    const at = `${path}[${index}]`;
    if (!isRecord(item)) {
      issues.error(at, 'нужен объект пометки угла');
      continue;
    }
    if (!isString(item.vertex) || !isString(item.a) || !isString(item.b)) {
      issues.error(at, 'нужны вершина vertex и точки сторон a и b');
      continue;
    }
    if (item.vertex === item.a || item.vertex === item.b || item.a === item.b) {
      issues.error(at, 'вершина и стороны угла должны быть тремя разными точками');
      continue;
    }
    if (!pointIds.has(item.vertex) || !pointIds.has(item.a) || !pointIds.has(item.b)) {
      issues.error(at, 'пометка угла ссылается на точку, которой нет в наброске');
      continue;
    }
    if (typeof item.square !== 'boolean') {
      issues.error(`${at}.square`, 'нужно true или false');
      continue;
    }
    const arcs = markCount(item.arcs, `${at}.arcs`, 3, issues);
    if (arcs === null) continue;
    if (arcs < 1) {
      issues.error(`${at}.arcs`, 'нужно целое число от 1 до 3');
      continue;
    }
    const labelPlacement = parseSketchLabelPlacement(item.labelPlacement, `${at}.labelPlacement`, issues);
    if (labelPlacement === null) continue;
    const definition = canonicalSketchAngleDefinition(item.vertex, item.a, item.b);
    if (usedDefinitions.has(definition)) {
      issues.error(at, 'такая пометка того же угла уже есть в наброске');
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
    issues.error(path, 'нужен список замкнутых областей наброска');
    return [];
  }
  const areas: SketchArea[] = [];
  const ids = reserveSketchItemIds(raw, path, 'sk-r', issues);
  const pointIds = new Set(points.map((point) => point.id));
  const usedBoundaries = new Set<string>();
  for (const [index, item] of raw.entries()) {
    const at = `${path}[${index}]`;
    if (!isRecord(item) || !Array.isArray(item.points) || !item.points.every(isString)) {
      issues.error(at, 'область задаётся списком точек');
      continue;
    }
    if (item.points.length < 3 || new Set(item.points).size !== item.points.length) {
      issues.error(`${at}.points`, 'нужны не менее трёх разных точек');
      continue;
    }
    if (item.points.some((id) => !pointIds.has(id))) {
      issues.error(`${at}.points`, 'область ссылается на точку, которой нет в наброске');
      continue;
    }
    if (item.style !== 'fill' && item.style !== 'hatch') {
      issues.error(`${at}.style`, 'нужно fill или hatch');
      continue;
    }
    const geometryIssue = sketchAreaIssue({ ...emptySketch(), points: [...points] }, item.points);
    if (geometryIssue === 'self-intersection') {
      issues.error(`${at}.points`, 'точки должны идти подряд по границе области; сейчас граница пересекает сама себя');
      continue;
    }
    if (geometryIssue === 'degenerate') {
      issues.error(`${at}.points`, 'область имеет почти нулевую площадь');
      continue;
    }
    const boundary = canonicalSketchAreaBoundary(item.points);
    if (usedBoundaries.has(boundary)) {
      issues.error(at, 'такая область уже есть в наброске (начальная точка и направление обхода не меняют область)');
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
    issues.error(path, 'нужен объект наброска');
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
    issues.warn(path, `набросок повреждён и был очищен — ${describeIssues(local.errors)}`);
    return emptySketch();
  }
  return sketch;
}

function parseScene(raw: unknown, path: string, issues: Issues): Scene | null {
  if (!isRecord(raw)) return issues.error(path, 'нужен объект сцены');

  const listed = raw.points;
  const extra = raw.extraPoints;
  if (listed !== undefined && extra !== undefined) {
    return issues.error(`${path}.extraPoints`, 'вместе с полным списком points дополнительные точки не задаются');
  }
  const fromTemplate = listed === undefined;
  const template = parseTemplate(raw.template, `${path}.template`, issues, { strictParams: fromTemplate });
  if (fromTemplate && !template) {
    return issues.error(`${path}.points`, 'нужен список точек либо заготовка, по которой их построить');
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
          issues.error(`${path}.extraPoints`, `имя «${point.name}» уже занято вершиной заготовки`);
          continue;
        }
        if (used.has(point.id)) {
          issues.error(`${path}.extraPoints`, `id «${point.id}» уже занят вершиной заготовки`);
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
      if (!ids.has(ref)) issues.error(`${path} → ${point.name}`, `определение ссылается на несуществующую точку «${ref}»`);
    }
  }

  const segments = parseSegments(raw.segments, `${path}.segments`, ids, issues);
  // Грани документа больше ничего не задают, но разобрать их всё равно надо: грань из
  // двух точек или ссылка на несуществующую вершину — это ошибка написавшего файл.
  // Сверка с оболочкой стоит дороже и живёт на импорте файла (`readDocumentFile`).
  parseFaces(raw.faces, `${path}.faces`, ids, issues);
  const circles = parseCircles(raw.circles, `${path}.circles`, ids, issues);
  const polyhedra = parsePolyhedra(raw.polyhedra, `${path}.polyhedra`, ids, issues);
  const bodies = parseBodies(raw.bodies, `${path}.bodies`, ids, issues);
  const circleIds = new Set(circles.map((circle) => circle.id));
  for (const point of points) {
    const supportingCircleId = definitionCircleId(point.def);
    if (supportingCircleId !== null && !circleIds.has(supportingCircleId)) {
      issues.error(`${path} → ${point.name}`, `определение ссылается на несуществующую окружность «${supportingCircleId}»`);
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
      issues.error(`${path} → ${point.name}`, `определение ссылается на несуществующее тело «${supportingBodyId}»`);
      continue;
    }
    // `definitionBodyId` and this guard are both exhaustive; the latter narrows the union
    // for surface compatibility without duplicating the list of body-dependent kinds.
    if (!isBodySurfaceDef(point.def)) continue;
    const surface = bodyDefSurface(point.def);
    if (body.kind === 'sphere' ? surface !== 'sphere' : surface === 'sphere') {
      issues.error(`${path} → ${point.name}`, 'вид поверхности не соответствует круглому телу');
    }
    if (body.kind === 'cone' && surface === 'top') {
      issues.error(`${path} → ${point.name}`, 'у конуса нет верхнего основания');
    }
  }
  const edgeStyles = parseEdgeStyles(raw.edgeStyles, `${path}.edgeStyles`, ids, issues);
  const faceStyles = parseFaceStyles(raw.faceStyles, `${path}.faceStyles`, ids, issues);
  const sections = parseSections(raw.sections, `${path}.sections`, ids, new Set(bodies.map((body) => body.id)), issues);
  const sketch = parseSketch(raw.sketch, `${path}.sketch`, issues);

  if (raw.title !== undefined && !isString(raw.title)) issues.error(`${path}.title`, 'название должно быть строкой');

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

// ───────────────────────────── условие ─────────────────────────────

/**
 * Ссылка на исчезнувшую точку — не ошибка файла, а состояние, которое площадка создаёт
 * сама: удалили точку, о которой говорилось в условии. Такой документ обязан читаться,
 * иначе сохранённая работа перестала бы открываться. Ссылка остаётся видимой ошибкой
 * в редакторе условия — там её и чинят (D-012).
 */
function parseStatementReference(
  value: unknown,
  path: string,
  ids: ReadonlySet<string>,
  bodies: ReadonlySet<string>,
  polyhedra: ReadonlySet<string>,
  issues: Issues,
): StatementReference | null {
  if (!isRecord(value)) return issues.error(path, 'нужен объект ссылки');
  const known = (id: string, at: string): boolean => {
    if (!ids.has(id)) issues.warn(at, `ссылка на точку «${id}», которой нет в сцене — её нужно заменить или удалить`);
    return true;
  };
  switch (value.kind) {
    case 'figure':
      return { kind: 'figure' };
    case 'point':
      if (!isString(value.pointId) || value.pointId === '') return issues.error(path, 'нужен pointId');
      return known(value.pointId, path) ? { kind: 'point', pointId: value.pointId } : null;
    case 'line':
      if (!isString(value.a) || !isString(value.b) || value.a === value.b) return issues.error(path, 'нужны две разные точки прямой');
      return known(value.a, path) && known(value.b, path) ? { kind: 'line', a: value.a, b: value.b } : null;
    case 'face': {
      if (!Array.isArray(value.refs) || !value.refs.every(isString) || value.refs.length < 3) {
        return issues.error(path, 'грань задаётся не менее чем тремя точками');
      }
      const refs = value.refs as string[];
      if (new Set(refs).size !== refs.length) return issues.error(path, 'точка входит в грань дважды');
      return refs.every((id) => known(id, path)) ? { kind: 'face', refs: [...refs] } : null;
    }
    case 'body':
      if (!isString(value.bodyId) || value.bodyId === '') return issues.error(path, 'нужен bodyId');
      // Как и у точки: исчезнувшее тело — состояние, которое площадка создаёт сама,
      // поэтому замечание, а не отказ открыть документ (D-012).
      if (!bodies.has(value.bodyId)) {
        issues.warn(path, `ссылка на тело «${value.bodyId}», которого нет в сцене — его нужно заменить или удалить`);
      }
      return { kind: 'body', bodyId: value.bodyId };
    case 'polyhedron':
      if (!isString(value.polyhedronId) || value.polyhedronId === '') return issues.error(path, 'нужен polyhedronId');
      // Like a body: a vanished polyhedron is a state the platform makes itself.
      if (!polyhedra.has(value.polyhedronId)) {
        issues.warn(path, `ссылка на многогранник «${value.polyhedronId}», которого нет в сцене — его нужно заменить или удалить`);
      }
      return { kind: 'polyhedron', polyhedronId: value.polyhedronId };
    case 'parameter':
      if (!isString(value.key) || value.key === '') return issues.error(path, 'нужен ключ параметра');
      return value.clause === true ? { kind: 'parameter', key: value.key, clause: true } : { kind: 'parameter', key: value.key };
    case 'taskField':
      if (!isString(value.key) || value.key === '') return issues.error(path, 'нужен ключ поля задачи');
      return { kind: 'taskField', key: value.key };
    default:
      return issues.error(`${path}.kind`, `неизвестный вид ссылки «${String(value.kind)}»`);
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
  if (!Array.isArray(raw)) return issues.error(path, 'нужен список узлов условия');
  const nodes: StatementNode[] = [];
  const used = new Set<string>();
  for (const [index, item] of raw.entries()) {
    const at = `${path}[${index}]`;
    if (!isRecord(item)) {
      issues.error(at, 'нужен объект узла');
      continue;
    }
    // id узла нужен только для устойчивости при правке — если его нет, он выдаётся сам.
    let id = optionalString(item.id) ?? '';
    if (id !== '' && used.has(id)) {
      issues.error(`${at}.id`, `id «${id}» повторяется`);
      continue;
    }
    if (id === '') {
      id = `statement-${index}`;
      while (used.has(id)) id += '_';
    }
    used.add(id);
    if (item.kind === 'text') {
      if (!isString(item.text)) {
        issues.error(`${at}.text`, 'текст должен быть строкой');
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
    issues.error(`${at}.kind`, 'узел бывает text или reference');
  }
  if (nodes.length === 0) issues.error(path, 'условие не может быть пустым');
  return issues.failed ? null : nodes;
}

function parseStatement(raw: unknown, path: string, scene: Scene, issues: Issues): StatementState | null {
  const ids = new Set(scene.points.map((point) => point.id));
  const bodies = new Set(scene.bodies.map((body) => body.id));
  const polyhedra = new Set(scene.polyhedra.map((polyhedron) => polyhedron.id));

  // Короткая запись: строка с плейсхолдерами — та же, что в задачнике.
  if (isString(raw)) {
    const byName = new Map(scene.points.map((point) => [point.name, point.id]));
    const compiled = compileStatementTemplate(raw, (name) => byName.get(name) ?? null);
    if (!compiled.ok) return issues.error(path, compiled.error);
    return { mode: 'scene', nodes: compiled.nodes, edited: false };
  }

  if (!isRecord(raw)) return issues.error(path, 'нужно условие: строка с плейсхолдерами или объект');
  const edited = raw.edited === true;
  if (raw.mode === 'plain') {
    if (!isString(raw.text)) return issues.error(`${path}.text`, 'текст условия должен быть строкой');
    return { mode: 'plain', text: raw.text, edited };
  }
  if (raw.mode === 'scene') {
    const nodes = parseStatementNodes(raw.nodes, `${path}.nodes`, ids, bodies, polyhedra, issues);
    return nodes ? { mode: 'scene', nodes, edited } : null;
  }
  return issues.error(`${path}.mode`, 'условие бывает plain или scene');
}

// ───────────────────────────── величина и поля задачи ─────────────────────────────

function parseScale(raw: unknown, path: string, issues: Issues): MeasureScale | null {
  if (raw === undefined || raw === null) return { kind: 'plain' };
  if (!isRecord(raw)) return issues.error(path, 'нужен объект величины');
  if (raw.kind === 'plain') return { kind: 'plain' };
  if (raw.kind === 'symbol') {
    if (raw.symbol !== undefined && raw.symbol !== 'a') return issues.error(`${path}.symbol`, 'поддерживается один масштаб a');
    return { kind: 'symbol', symbol: 'a' };
  }
  if (raw.kind === 'unit') {
    if (!isString(raw.unit) || !LENGTH_UNITS.includes(raw.unit as LengthUnit)) {
      return issues.error(`${path}.unit`, `единица длины бывает ${LENGTH_UNITS.join(', ')}`);
    }
    return { kind: 'unit', unit: raw.unit as LengthUnit };
  }
  return issues.error(`${path}.kind`, 'величина бывает plain, symbol или unit');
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
  if (!isRecord(raw)) return issues.error(path, 'нужен объект полей задачи');

  for (const [key, value] of Object.entries(raw)) {
    const spec = specs.find((candidate) => candidate.key === key);
    if (!spec) {
      issues.error(`${path}.${key}`, `у задачи «${getTaskSpec(kind).title}» нет такого поля`);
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
      issues.error(`${path}.${key}`, 'нужен список имён точек');
      continue;
    }
    const list = value as string[];
    // A body field holds no points: `figure`, a round body's id or a polyhedron's id, as its spec allows.
    if (spec.target) {
      if (list.length > spec.count) {
        issues.error(`${path}.${key}`, `в поле «${spec.label}» нужно ${spec.count} тело, указано ${list.length}`);
        continue;
      }
      const wrong = list.filter((value) => {
        const object = targetObjectOf(value);
        return !targetTakes(spec.target, object)
          || (object === 'body' && !bodyIds.has(value))
          || (object === 'polyhedron' && !polyhedronIds.has(value));
      });
      if (wrong.length > 0) {
        issues.error(`${path}.${key}`, `в поле «${spec.label}» нельзя выбрать: ${wrong.join(', ')} (такого объекта нет в сцене или поле его не принимает)`);
        continue;
      }
      slots[key] = [...list];
      continue;
    }
    if (list.length > spec.count) {
      issues.error(`${path}.${key}`, `в поле «${spec.label}» нужно ${spec.count} точек, указано ${list.length}`);
      continue;
    }
    const missing = list.filter((id) => !ids.has(id));
    if (missing.length > 0) {
      issues.error(`${path}.${key}`, `в сцене нет точек: ${missing.join(', ')}`);
      continue;
    }
    slots[key] = [...list];
  }
  return issues.failed ? null : slots;
}

/**
 * Подготовка показа проверяется по полям и каждое портится по отдельности.
 *
 * Здесь это уместнее, чем отказ от всего документа: испорченный переключатель «сетка»
 * не повод потерять задачу, а отсутствие всего блока — обычное дело для файла,
 * написанного руками.
 */
function parsePresentation(value: unknown, path: string, issues: Issues): PresentationState {
  if (value === undefined || value === null) return DEFAULT_PRESENTATION;
  if (!isRecord(value)) {
    issues.warn(path, 'подготовка показа не прочитана — взяты значения по умолчанию');
    return DEFAULT_PRESENTATION;
  }
  const views = new Set<CenterView>(['figure', 'net', 'projection', 'sketch']);
  const rawFlags = isRecord(value.flags) ? value.flags : {};
  const flag = (key: keyof ViewportFlags): boolean => {
    const given = rawFlags[key];
    if (given === undefined) return DEFAULT_PRESENTATION.flags[key];
    if (typeof given !== 'boolean') {
      issues.warn(`${path}.flags.${key}`, 'нужно true или false — взято значение по умолчанию');
      return DEFAULT_PRESENTATION.flags[key];
    }
    return given;
  };
  const boolean = (key: keyof PresentationState, fallback: boolean): boolean => {
    const given = value[key];
    if (given === undefined) return fallback;
    if (typeof given !== 'boolean') {
      issues.warn(`${path}.${key}`, 'нужно true или false — взято значение по умолчанию');
      return fallback;
    }
    return given;
  };

  let centerView = DEFAULT_PRESENTATION.centerView;
  if (value.centerView !== undefined) {
    if (views.has(value.centerView as CenterView)) centerView = value.centerView as CenterView;
    else issues.warn(`${path}.centerView`, 'неизвестный чертёж — открыта фигура');
  }

  // Размер чертежа читается как остальные перечислимые поля показа: отсутствие —
  // обычный размер, чужое значение — замечание с путём, а задача открывается.
  let labelScale = DEFAULT_PRESENTATION.labelScale;
  if (value.labelScale !== undefined) {
    if (LABEL_SCALES.includes(value.labelScale as LabelScale)) labelScale = value.labelScale as LabelScale;
    else issues.warn(`${path}.labelScale`, 'неизвестный размер чертежа — взят обычный');
  }

  // The drawing convention of the 3D scene reads the same way: absent is perspective, an
  // unknown code is a remark and the lesson still opens.
  let projection = DEFAULT_PRESENTATION.projection;
  if (value.projection !== undefined) {
    if (PROJECTIONS.includes(value.projection as Projection)) projection = value.projection as Projection;
    else issues.warn(`${path}.projection`, 'неизвестное изображение фигуры — взята перспектива');
  }

  // The same for the way steps open: a lesson written before the choice existed opens
  // each step at once, and an unknown code is a remark, not a lost task.
  let stepReveal = DEFAULT_PRESENTATION.stepReveal;
  if (value.stepReveal !== undefined) {
    if (STEP_REVEALS.includes(value.stepReveal as StepReveal)) stepReveal = value.stepReveal as StepReveal;
    else issues.warn(`${path}.stepReveal`, 'неизвестный способ открывать шаги — шаги открываются целиком');
  }

  return {
    centerView,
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
    labelScale,
    projection,
    stepReveal,
  };
}

function parseProjectionBase(value: unknown, path: string, issues: Issues): ProjectionBase | null {
  if (value === undefined || value === null) return null;
  if (!isRecord(value)) {
    issues.warn(path, 'база выносного чертежа не прочитана — взята первая грань');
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
  issues.warn(path, 'база выносного чертежа не прочитана — взята первая грань');
  return null;
}

// ───────────────────────────── документ целиком ─────────────────────────────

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
  // no such flag anywhere, and an absent flag means «видно» — so the step only moves the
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
  if (!isRecord(input)) return { ok: false, errors: [{ path: '', message: 'нужен объект документа' }] };
  if (input.format !== DOCUMENT_FORMAT) {
    return { ok: false, errors: [{ path: 'format', message: `нужен формат ${DOCUMENT_FORMAT}` }] };
  }
  const raw = migrate(input);
  if (!raw) {
    return {
      ok: false,
      errors: [{ path: 'version', message: `документ версии ${String(input.version)}; эта площадка открывает версию ${DOCUMENT_VERSION}` }],
    };
  }

  const scene = parseScene(raw.scene, 'scene', issues);
  if (!scene) return { ok: false, errors: issues.errors };
  const ids = new Set(scene.points.map((point) => point.id));

  const kinds = new Set<string>(TASK_SPECS.map((spec) => spec.kind));
  if (!isString(raw.taskKind) || !kinds.has(raw.taskKind)) {
    issues.error('taskKind', `неизвестный тип задачи «${String(raw.taskKind)}»`);
    return { ok: false, errors: issues.errors };
  }
  const taskKind = raw.taskKind as TaskKind;
  const solutionMethod = raw.solutionMethod === undefined ? 'coordinate' : raw.solutionMethod;
  if (solutionMethod !== 'coordinate' && solutionMethod !== 'synthetic' && solutionMethod !== 'volume' && solutionMethod !== 'traces') {
    issues.error('solutionMethod', `неизвестный метод решения «${String(solutionMethod)}»`);
  }

  const solutionRoute = raw.solutionRoute === undefined ? undefined : parseRoute(raw.solutionRoute, 'solutionRoute', ids, issues);

  const bodyIds = new Set(scene.bodies.map((body) => body.id));
  const slots = parseSlots(raw.slots, 'slots', taskKind, ids, bodyIds, new Set(scene.polyhedra.map((polyhedron) => polyhedron.id)), issues);
  const statement = raw.statement === undefined
    ? ({ mode: 'plain', text: '', edited: false } as StatementState)
    : parseStatement(raw.statement, 'statement', scene, issues);
  const scale = parseScale(raw.scale, 'scale', issues);

  let documentId = optionalString(raw.documentId)?.trim() ?? '';
  if (raw.documentId !== undefined && documentId === '') issues.error('documentId', 'идентификатор не может быть пустым');
  if (documentId === '') documentId = createDocumentId();

  let revision = 1;
  if (raw.revision !== undefined) {
    if (typeof raw.revision !== 'number' || !Number.isInteger(raw.revision) || raw.revision < 1) {
      issues.error('revision', 'ревизия — целое число не меньше 1');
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
      issues.error('provenance', 'происхождение документа не распознано');
    } else {
      provenance = {
        source: raw.provenance.source as DocumentState['provenance']['source'],
        templateId: optionalString(raw.provenance.templateId) ?? scene.template?.id ?? null,
        libraryTaskId: optionalString(raw.provenance.libraryTaskId) ?? null,
      };
    }
  }

  if (raw.figureEdited !== undefined && typeof raw.figureEdited !== 'boolean') {
    issues.error('figureEdited', 'нужно true или false');
  }
  const presentation = parsePresentation(raw.presentation, 'presentation', issues);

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
    },
  };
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
    issues.error(path, 'ход решения записывается объектом');
    return undefined;
  }
  const idList = (item: unknown, at: string, least: number, exactly?: number): string[] | undefined => {
    if (!Array.isArray(item) || !item.every(isString)
      || (exactly !== undefined ? item.length !== exactly : item.length < least)) {
      issues.error(at, exactly !== undefined ? `нужны ровно ${exactly} точки` : `нужно не меньше ${least} точек`);
      return undefined;
    }
    const missing = item.find((id) => !ids.has(id));
    if (missing !== undefined) {
      issues.error(at, `в сцене нет точки «${missing}»`);
      return undefined;
    }
    return [...item];
  };
  const idLists = (item: unknown, at: string): string[][] | undefined => {
    if (!Array.isArray(item)) {
      issues.error(at, 'нужен список плоскостей');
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
      issues.error(`${path}.kind`, `неизвестный вид хода решения «${String(value.kind)}»`);
      return undefined;
  }
}

/** Короткий ответ для мест, которым важен только факт пригодности записи. */
export function validateDocumentState(value: unknown): DocumentState | null {
  const parsed = parseDocument(value);
  return parsed.ok ? parsed.document : null;
}

/**
 * Запись документа в языконезависимом виде.
 *
 * Выражения приводятся к общей записи именно здесь, а не при вводе: пока учитель
 * набирает «2,5», он должен видеть то, что печатает, — заменять запятую под пальцами
 * недопустимо. На границе документа выбор языка ввода уже не важен.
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
      template: template && definition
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

// ─────────────────────────────── файл ───────────────────────────────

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
 * Сверка граней файла с оболочкой — только здесь, на импорте.
 *
 * Фигура строится по вершинам, а список граней остался от прежнего формата: разойтись
 * он может, и человеку, открывающему чужой файл, об этом стоит сказать (App показывает
 * замечания сообщением). Дальше по этому же разбору идут сервер, локальное хранилище и
 * облачная выкачка — там замечание читать некому, а точная оболочка сорока вершин стоит
 * сотни миллисекунд на каждый разбор. Поэтому проверка стоит на единственном пути, где
 * у неё есть адресат. Архив сюда не попадает намеренно: его пишет сама площадка.
 */
function facesWarnings(raw: unknown, document: DocumentState): DocumentIssue[] {
  if (!isRecord(raw) || !isRecord(raw.scene) || !Array.isArray(raw.scene.faces)) return [];
  const declared = raw.scene.faces.filter(
    (face): face is string[] => Array.isArray(face) && face.every(isString),
  );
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
    throw new DocumentImportError([{ path: '', message: 'файл не является корректным JSON' }]);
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
    return issues.error(path, 'нужна оболочка stereometry-envelope версии 1');
  }
  const parsed = parseDocument(raw.payload);
  if (!parsed.ok) {
    for (const issue of parsed.errors) issues.error(`${path}.payload.${issue.path}`, issue.message);
    return null;
  }
  for (const issue of parsed.warnings) issues.warn(`${path}.payload.${issue.path}`, issue.message);
  const createdAt = optionalString(raw.createdAt);
  const updatedAt = optionalString(raw.updatedAt);
  if (!createdAt || !updatedAt) return issues.error(path, 'нужны даты создания и изменения');
  return envelopeDocument(parsed.document, { createdAt }, updatedAt);
}

export type ArchiveOutcome =
  | { ok: true; archive: DocumentArchive; warnings: DocumentIssue[] }
  | { ok: false; errors: DocumentIssue[] };

export function parseArchive(raw: unknown): ArchiveOutcome {
  const issues = new Issues();
  if (!isRecord(raw) || raw.format !== 'stereometry-archive' || raw.version !== 1) {
    return { ok: false, errors: [{ path: 'format', message: 'нужен архив stereometry-archive версии 1' }] };
  }
  if (!Array.isArray(raw.scenes)) return { ok: false, errors: [{ path: 'scenes', message: 'нужен список сцен' }] };
  const scenes: DocumentEnvelope[] = [];
  for (const [index, item] of raw.scenes.entries()) {
    const envelope = parseEnvelope(item, `scenes[${index}]`, issues);
    if (envelope) scenes.push(envelope);
  }
  // Черновика в архиве может не быть вовсе — это не повод отвергать весь файл.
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

export function validateArchive(value: unknown): DocumentArchive | null {
  const parsed = parseArchive(value);
  return parsed.ok ? parsed.archive : null;
}
