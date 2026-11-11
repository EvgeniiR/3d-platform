import { tr } from '../i18n/messages';
import {
  canonicalSketchAngleDefinition,
  canonicalSketchAreaBoundary,
  canonicalSketchLineDefinition,
  emptySketch,
  normalizeSketchLabelPlacement,
  sketchAreaIssue,
} from '../model/sketch';
import type {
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
import { SKETCH_AREA_STYLES, SKETCH_CIRCLE_STYLES, SKETCH_LINE_KINDS } from '../model/types';
import { describeIssues, isOneOf, isRecord, isString, Issues, optionalString } from './persistValidation';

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
      ids[index] = issues.error(at, tr('не указан идентификатор'));
      continue;
    }
    const id = item.id.trim();
    if (used.has(id)) {
      ids[index] = issues.error(at, tr('идентификатор «{{0}}» уже занят другим объектом того же вида', [id]));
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
      issues.error(at, tr('запись точки наброска отсутствует или повреждена'));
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
      // Only the exact origin tag counts, as with points in the exact scene;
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
  if (!isRecord(value)) return issues.error(path, tr('запись положения подписи отсутствует или повреждена'));
  let offset: [number, number] | undefined;
  if (value.offset !== undefined) {
    if (!Array.isArray(value.offset) || value.offset.length !== 2 || !isFiniteNumber(value.offset[0]) || !isFiniteNumber(value.offset[1])) {
      return issues.error(`${path}.offset`, tr('нужны две координаты на листе [x, y]'));
    }
    offset = [value.offset[0], value.offset[1]];
  }
  if (value.hidden !== undefined && value.hidden !== true) {
    return issues.error(`${path}.hidden`, tr('скрытая подпись отмечается значением true, видимая не отмечается вовсе'));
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
      issues.error(at, tr('запись линии наброска отсутствует или повреждена'));
      continue;
    }
    if (!isString(item.a) || !isString(item.b)) {
      issues.error(at, tr('нужны оба конца (a и b)'));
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
      issues.error(`${at}.dashed`, tr('нужно значение «да» или «нет» (true или false)'));
      continue;
    }
    const equalMarks = markCount(item.equalMarks, `${at}.equalMarks`, 3, issues);
    const parallelMarks = markCount(item.parallelMarks, `${at}.parallelMarks`, 2, issues);
    if (equalMarks === null || parallelMarks === null) continue;
    if (item.kind !== undefined && !isOneOf(SKETCH_LINE_KINDS, item.kind)) {
      issues.error(`${at}.kind`, tr('линия должна быть отрезком, лучом, прямой или вектором (segment, ray, line или vector)'));
      continue;
    }
    let occludedBy: string[] = [];
    if (item.occludedBy !== undefined) {
      if (!Array.isArray(item.occludedBy) || !item.occludedBy.every(isString)) {
        issues.error(`${at}.occludedBy`, tr('список плоскостей отсутствует или повреждён'));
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
        issues.error(`${at}.perpendicularTo`, tr('нужны облако плоскости и конец линии (a или b)'));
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
      issues.error(at, tr('запись облака плоскости отсутствует или повреждена'));
      continue;
    }
    if (!isString(item.label)) {
      issues.error(`${at}.label`, tr('подпись должна быть записана текстом'));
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
      issues.error(at, tr('запись надписи отсутствует или повреждена'));
      continue;
    }
    if (!isString(item.text)) {
      issues.error(`${at}.text`, tr('нужен текст'));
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
    issues.error(path, tr('нужна линия не менее чем из {{0}} точек', [least]));
    return null;
  }
  const points: [number, number][] = [];
  for (const [index, point] of raw.entries()) {
    if (!Array.isArray(point) || point.length !== 2 || !isFiniteNumber(point[0]) || !isFiniteNumber(point[1])) {
      issues.error(`${path}[${index}]`, tr('нужны две координаты'));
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
      issues.error(at, tr('запись карандашного штриха отсутствует или повреждена'));
      continue;
    }
    if (typeof item.dashed !== 'boolean') {
      issues.error(`${at}.dashed`, tr('нужно значение «да» или «нет» (true или false)'));
      continue;
    }
    if (item.arrow !== undefined && typeof item.arrow !== 'boolean') {
      issues.error(`${at}.arrow`, tr('нужно значение «да» или «нет» (true или false)'));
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
      issues.error(at, tr('запись окружности наброска отсутствует или повреждена'));
      continue;
    }
    const cx = coord(item.cx, `${at}.cx`, issues);
    const cy = coord(item.cy, `${at}.cy`, issues);
    const rx = coord(item.rx, `${at}.rx`, issues);
    const ry = coord(item.ry, `${at}.ry`, issues);
    const rotation = item.rotation === undefined ? 0 : coord(item.rotation, `${at}.rotation`, issues);
    if (cx === null || cy === null || rx === null || ry === null || rotation === null) continue;
    if (rx <= 0 || ry <= 0) {
      issues.error(at, tr('полуоси окружности или эллипса должны быть положительными'));
      continue;
    }
    if (!isOneOf(SKETCH_CIRCLE_STYLES, item.style)) {
      issues.error(`${at}.style`, tr('линия должна быть сплошной или штриховой (solid, dashed или far-dashed)'));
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
      issues.error(at, tr('запись пометки угла отсутствует или повреждена'));
      continue;
    }
    if (!isString(item.vertex) || !isString(item.a) || !isString(item.b)) {
      issues.error(at, tr('нужны вершина угла (vertex) и точки на его сторонах (a и b)'));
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
      issues.error(`${at}.square`, tr('нужно значение «да» или «нет» (true или false)'));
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
      issues.error(`${at}.points`, tr('нужно не менее трёх разных точек'));
      continue;
    }
    if (item.points.some((id) => !pointIds.has(id))) {
      issues.error(`${at}.points`, tr('область ссылается на точку, которой нет в наброске'));
      continue;
    }
    if (!isOneOf(SKETCH_AREA_STYLES, item.style)) {
      issues.error(`${at}.style`, tr('область должна быть залита или заштрихована (fill или hatch)'));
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

/** Decode every field against private findings before deciding whether to keep the sketch. */
function parseSketchFields(raw: unknown, path: string, issues: Issues): Sketch {
  if (!isRecord(raw)) {
    issues.error(path, tr('запись наброска отсутствует или повреждена'));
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
 * Illustration is independent of mathematical scene data (D-012). Keep its errors local:
 * one malformed item clears the whole sketch and emits a warning, while the lesson can
 * still open. Only warnings cross this boundary; exact scene corruption remains fatal.
 */
export function parseSketch(raw: unknown, path: string, issues: Pick<Issues, 'warn'>): Sketch {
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
