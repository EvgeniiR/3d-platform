/**
 * Выносной чертёж: ортогональная проекция фигуры на выбранную плоскость.
 *
 * Развёртка отвечает на вопрос «что лежит на поверхности», а выносной чертёж —
 * на другой, тот самый, которым решают половину задач: «как фигура выглядит, если
 * посмотреть вдоль нужного направления». База выбирается двумя способами:
 *
 * - **грань** — взгляд перпендикулярно ей, снаружи. Грань видна в истинную величину,
 *   остальная фигура падает на её плоскость. Это «вид на грань», «спроецируем на
 *   плоскость основания»;
 * - **вершина** — взгляд из вершины в центр фигуры. У куба взгляд из A вдоль
 *   диагонали AC₁ даёт правильный шестиугольник, и шестиугольное сечение перестаёт
 *   быть загадкой.
 *
 * Проекция — не движение: длины и углы она сохраняет только у того, что параллельно
 * плоскости чертежа. Поэтому модуль отвечает лишь за раскладку, а решает, что можно
 * подписать, точная сторона — `src/model/projection.ts`.
 *
 * Считается в обычных числах: орты плоскости — это нормаль, делённая на свою длину,
 * а такой корень из множества Σcᵢ√rᵢ в общем случае не выражается. Точным остаётся
 * то, что на чертеже написано, и то, что с него попадает в модель: щелчок переводится
 * обратно в пространство (`hitAt`) и разбирается тем же `faceClickToPlacement`,
 * что и щелчок по 3D-сцене.
 *
 * Модуль намеренно не знает ни про three.js, ни про React — только числа.
 */

import { insideFlat } from './unfold';
import {
  add,
  centroid,
  cross,
  dot,
  EPS,
  reject,
  scale,
  sub,
  unit,
  type Frame,
  type Pt2,
  type Vec,
} from './vec';

/** Относительно чего строится чертёж. */
export type ProjectionBase =
  | { kind: 'face'; ids: readonly string[] }
  | { kind: 'vertex'; id: string };

/** Фигура, как её видит чертёж. Совпадает по форме с `RenderFigure` — лишних сборок нет. */
export interface ProjectionInput {
  points: readonly { id: string; name: string; role: 'vertex' | 'aux'; xyz: Vec }[];
  segments: readonly {
    id: string;
    aId: string;
    bId: string;
    kind: 'edge' | 'drawn';
    a: Vec;
    b: Vec;
  }[];
  faces: readonly { ids: readonly string[]; corners: readonly Vec[] }[];
}

export interface ProjectedPoint {
  id: string;
  name: string;
  role: 'vertex' | 'aux';
  at: Pt2;
  /** Насколько точка ушла от плоскости чертежа вдоль взгляда; 0 — лежит в ней. */
  depth: number;
}

export interface ProjectedEdge {
  id: string;
  aId: string;
  bId: string;
  kind: 'edge' | 'drawn';
  a: Pt2;
  b: Pt2;
  /** Ребро закрыто телом — рисуется пунктиром, как на техническом чертеже. */
  hidden: boolean;
}

export interface ProjectedFace {
  ids: readonly string[];
  /** Вершины грани на чертеже. */
  at: Pt2[];
  /** Они же в пространстве — по ним щелчок возвращается в модель. */
  corners: readonly Vec[];
  /** Единичная наружная нормаль; null у вырожденной грани. */
  normal: Vec | null;
  /** Грань обращена к зрителю. */
  front: boolean;
  /** Грань параллельна плоскости чертежа, поэтому видна в истинную величину. */
  trueShape: boolean;
}

export interface Projection {
  base: ProjectionBase;
  /** Начало и орты плоскости чертежа. */
  frame: Frame;
  /** Единичное направление взгляда — «от зрителя в фигуру». */
  view: Vec;
  points: ProjectedPoint[];
  edges: ProjectedEdge[];
  faces: ProjectedFace[];
  /** Номер базовой грани в `faces`, если чертёж строится относительно грани. */
  baseFace: number | null;
  bounds: { min: Pt2; max: Pt2 };
  warning: string | null;
}

/**
 * Насколько взгляд должен отклоняться от вертикали, чтобы верх чертежа брался
 * по мировому Z. Ровно нуля мало: у почти горизонтального взгляда проекция
 * вертикали вырождается, и чертёж заваливался бы набок от крошечной погрешности.
 */
const UPRIGHT_MIN = 1e-6;

const WORLD_Z: Vec = [0, 0, 1];
const WORLD_X: Vec = [1, 0, 0];
const WORLD_Y: Vec = [0, 1, 0];

function edgeKey(a: string, b: string): string {
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}

/** Ключ отрезка по месту на чертеже — им ловятся рёбра, легшие одно на другое. */
function placeKey(a: Pt2, b: Pt2): string {
  const one = `${Math.round(a[0] * 1e6)}|${Math.round(a[1] * 1e6)}`;
  const two = `${Math.round(b[0] * 1e6)}|${Math.round(b[1] * 1e6)}`;
  return one < two ? `${one}#${two}` : `${two}#${one}`;
}

/** Нормаль грани по первым трём невырожденным вершинам. */
function faceNormal(corners: readonly Vec[]): Vec | null {
  if (corners.length < 3) return null;
  const base = sub(corners[1], corners[0]);
  for (let i = 2; i < corners.length; i += 1) {
    const normal = unit(cross(base, sub(corners[i], corners[0])));
    if (normal) return normal;
  }
  return null;
}

/**
 * Нормаль наружу. Порядку вершин доверять нельзя: выпуклая оболочка разворачивает
 * грани наружу (`hull.ts`), а грани заготовок записаны как записаны. Сторону
 * определяет сама фигура — наружу та, что уводит от её центра.
 */
function outwardNormal(corners: readonly Vec[], center: Vec): Vec | null {
  const normal = faceNormal(corners);
  if (!normal) return null;
  return dot(normal, sub(centroid(corners), center)) < 0 ? scale(normal, -1) : normal;
}

/** Центр фигуры: по вершинам, а если их нет — по всем точкам либо по граням. */
function figureCenter(input: ProjectionInput): Vec {
  const vertices = input.points.filter((point) => point.role === 'vertex');
  if (vertices.length > 0) return centroid(vertices.map((point) => point.xyz));
  if (input.points.length > 0) return centroid(input.points.map((point) => point.xyz));
  return centroid(input.faces.flatMap((face) => [...face.corners]));
}

/**
 * Орты плоскости чертежа.
 *
 * Верх чертежа — мировая вертикаль: тогда боковая грань встаёт так, как её рисуют
 * в учебнике, а вертикальные рёбра идут вертикально. Когда смотрят сверху или снизу,
 * вертикали на чертеже нет вовсе — тогда горизонталь задаёт подсказка (первое ребро
 * базовой грани), чтобы чертёж не прыгал от случайного выбора.
 *
 * Главное здесь — не зеркальность. Тройка (ex, ey, −view) правая, то есть при взгляде
 * вдоль `view` ex смотрит вправо, а ey вверх. Зеркальный чертёж был бы просто неверным.
 */
function frameOf(origin: Vec, view: Vec, hint: Vec | null): Frame {
  const upright = reject(WORLD_Z, view);
  if (Math.hypot(upright[0], upright[1], upright[2]) > UPRIGHT_MIN) {
    const ey = unit(upright) as Vec;
    return { origin, ex: cross(view, ey), ey };
  }

  const ex =
    (hint ? unit(reject(hint, view)) : null) ??
    unit(reject(WORLD_X, view)) ??
    (unit(reject(WORLD_Y, view)) as Vec);
  return { origin, ex, ey: cross(ex, view) };
}

type Setup =
  | { ok: true; view: Vec; origin: Vec; hint: Vec | null; baseFace: number | null }
  | { ok: false; warning: string };

/** Направление взгляда и начало отсчёта по выбранной базе. */
function setupOf(input: ProjectionInput, base: ProjectionBase, center: Vec): Setup {
  if (base.kind === 'vertex') {
    const vertex = input.points.find((point) => point.id === base.id);
    if (!vertex) return { ok: false, warning: 'Вершина для чертежа не найдена' };
    const view = unit(sub(center, vertex.xyz));
    if (!view) {
      return { ok: false, warning: 'Вершина стоит в центре фигуры — смотреть из неё некуда' };
    }
    return { ok: true, view, origin: vertex.xyz, hint: null, baseFace: null };
  }

  const wanted = [...base.ids].sort().join('|');
  const index = input.faces.findIndex((face) => [...face.ids].sort().join('|') === wanted);
  if (index < 0) return { ok: false, warning: 'Грань для чертежа не найдена' };

  const face = input.faces[index];
  const normal = outwardNormal(face.corners, center);
  if (!normal) return { ok: false, warning: 'Грань вырождена: у неё нет плоскости' };

  // Смотрим на грань снаружи, значит взгляд идёт против её наружной нормали.
  return {
    ok: true,
    view: scale(normal, -1),
    origin: face.corners[0],
    hint: sub(face.corners[1], face.corners[0]),
    baseFace: index,
  };
}

/**
 * Чертёж относительно выбранной базы.
 *
 * Вырождения не бросаются исключением, а возвращаются в `warning`: фигуру правят
 * на ходу, и панель должна сказать, что не так, а не исчезнуть.
 */
export function project(input: ProjectionInput, base: ProjectionBase): Projection {
  const blank: Projection = {
    base,
    frame: { origin: [0, 0, 0], ex: WORLD_X, ey: WORLD_Y },
    view: [0, 0, -1],
    points: [],
    edges: [],
    faces: [],
    baseFace: null,
    bounds: { min: [0, 0], max: [0, 0] },
    warning: null,
  };
  if (input.faces.length === 0) {
    return { ...blank, warning: 'Чертёж появится, когда у фигуры будут грани' };
  }

  const center = figureCenter(input);
  const setup = setupOf(input, base, center);
  if (!setup.ok) return { ...blank, warning: setup.warning };

  const { view } = setup;
  const frame = frameOf(setup.origin, view, setup.hint);
  const flat = (at: Vec): Pt2 => {
    const leg = sub(at, frame.origin);
    return [dot(leg, frame.ex), dot(leg, frame.ey)];
  };

  const points: ProjectedPoint[] = input.points.map((point) => ({
    id: point.id,
    name: point.name,
    role: point.role,
    at: flat(point.xyz),
    depth: dot(sub(point.xyz, frame.origin), view),
  }));

  const faces: ProjectedFace[] = input.faces.map((face) => {
    const normal = outwardNormal(face.corners, center);
    const facing = normal ? dot(normal, view) : 0;
    return {
      ids: face.ids,
      at: face.corners.map(flat),
      corners: face.corners,
      normal,
      front: facing < -EPS,
      trueShape: Math.abs(facing) > 1 - 1e-9,
    };
  });

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const at of [...points.map((point) => point.at), ...faces.flatMap((face) => face.at)]) {
    minX = Math.min(minX, at[0]);
    minY = Math.min(minY, at[1]);
    maxX = Math.max(maxX, at[0]);
    maxY = Math.max(maxY, at[1]);
  }
  const span = Math.max(maxX - minX, maxY - minY, EPS);

  return {
    base,
    frame,
    view,
    points,
    edges: projectEdges(input, faces, flat, span),
    faces,
    baseFace: setup.baseFace,
    bounds: { min: [minX, minY], max: [maxX, maxY] },
    warning: null,
  };
}

/**
 * Рёбра на чертеже.
 *
 * Что видно, а что закрыто телом, у выпуклой фигуры решается без всякого перебора
 * заслонений: ребро видно, если хотя бы одна из его граней обращена к зрителю.
 * Невыпуклые фигуры площадка и так не берёт (грани считаются выпуклой оболочкой).
 */
function projectEdges(
  input: ProjectionInput,
  faces: readonly ProjectedFace[],
  flat: (at: Vec) => Pt2,
  span: number,
): ProjectedEdge[] {
  const visible = new Set<string>();
  for (const face of faces) {
    if (!face.front) continue;
    for (let i = 0; i < face.ids.length; i += 1) {
      visible.add(edgeKey(face.ids[i], face.ids[(i + 1) % face.ids.length]));
    }
  }

  // Ребро вдоль взгляда сходится в точку: у вида на грань куба это четыре боковых.
  const tiny = span * 1e-9;
  const drawn: ProjectedEdge[] = [];
  for (const segment of input.segments) {
    const a = flat(segment.a);
    const b = flat(segment.b);
    if (Math.hypot(a[0] - b[0], a[1] - b[1]) <= tiny) continue;
    drawn.push({
      id: segment.id,
      aId: segment.aId,
      bId: segment.bId,
      kind: segment.kind,
      a,
      b,
      // Проведённый отрезок — работа ученика, а не грань тела: его не прячем.
      hidden: segment.kind === 'edge' && !visible.has(edgeKey(segment.aId, segment.bId)),
    });
  }

  // Заднее ребро куба ложится ровно на переднее. Побеждает видимое: пунктир из-под
  // сплошной линии виден не был бы, а чертёж от него стал бы мохнатым.
  const best = new Map<string, ProjectedEdge>();
  for (const edge of drawn) {
    const key = placeKey(edge.a, edge.b);
    const known = best.get(key);
    if (!known || rank(edge) < rank(known)) best.set(key, edge);
  }
  return drawn.filter((edge) => best.get(placeKey(edge.a, edge.b)) === edge);
}

/** Кто остаётся из совпавших линий: сперва видимые, среди равных — проведённые. */
function rank(edge: ProjectedEdge): number {
  return (edge.hidden ? 2 : 0) + (edge.kind === 'drawn' ? 0 : 1);
}

/** Точка пространства → точка чертежа. */
export function spaceToFlat(projection: Projection, at: Vec): Pt2 {
  const leg = sub(at, projection.frame.origin);
  return [dot(leg, projection.frame.ex), dot(leg, projection.frame.ey)];
}

/** Точка чертежа → точка плоскости чертежа в пространстве. */
export function flatToSpace(projection: Projection, at: Pt2): Vec {
  const { origin, ex, ey } = projection.frame;
  return add(origin, add(scale(ex, at[0]), scale(ey, at[1])));
}

/** Лежит ли точка внутри грани — считается в собственной плоскости грани. */
function insideFace(face: ProjectedFace, at: Vec): boolean {
  const normal = face.normal;
  if (!normal || face.corners.length < 3) return false;
  const ex = unit(reject(sub(face.corners[1], face.corners[0]), normal));
  if (!ex) return false;
  const ey = cross(normal, ex);
  const local = (v: Vec): Pt2 => {
    const leg = sub(v, face.corners[0]);
    return [dot(leg, ex), dot(leg, ey)];
  };
  return insideFlat(face.corners.map(local), local(at));
}

/**
 * Куда попадает щелчок по чертежу.
 *
 * Точка чертежа — это целый луч в пространстве, поэтому «куда именно» решается так же,
 * как в 3D-сцене: луч пускается вдоль взгляда и берётся ближняя к зрителю грань из
 * обращённых к нему. Дальше грань и точка уходят в общий разбор щелчка по грани,
 * и привязка к вершинам, серединам и четвертям достаётся даром.
 */
export function hitAt(projection: Projection, at: Pt2): { ids: string[]; at: Vec } | null {
  const from = flatToSpace(projection, at);
  let best: { ids: string[]; at: Vec; rank: number; t: number } | null = null;

  for (const face of projection.faces) {
    if (!face.normal) continue;
    const slope = dot(projection.view, face.normal);
    if (Math.abs(slope) < EPS) continue;

    const t = dot(sub(face.corners[0], from), face.normal) / slope;
    const hit = add(from, scale(projection.view, t));
    if (!insideFace(face, hit)) continue;

    const rankOf = face.front ? 0 : 1;
    if (best && (best.rank < rankOf || (best.rank === rankOf && best.t <= t))) continue;
    best = { ids: [...face.ids], at: hit, rank: rankOf, t };
  }

  return best ? { ids: best.ids, at: best.at } : null;
}

/**
 * База по умолчанию — основание фигуры: самая нижняя грань. С неё начинают разбор
 * почти любой задачи, и она же чаще всего нужна в истинную величину.
 */
export function defaultBase(input: ProjectionInput): ProjectionBase | null {
  if (input.faces.length === 0) return null;

  const centre = figureCenter(input);
  let best = 0;
  let bestScore = -Infinity;
  for (const [index, face] of input.faces.entries()) {
    const normal = outwardNormal(face.corners, centre);
    const score = normal ? -normal[2] : -Infinity;
    if (score > bestScore) {
      bestScore = score;
      best = index;
    }
  }
  return { kind: 'face', ids: [...input.faces[best].ids] };
}

/** Есть ли ещё в фигуре то, относительно чего построен чертёж. */
export function baseExists(input: ProjectionInput, base: ProjectionBase): boolean {
  if (base.kind === 'vertex') return input.points.some((point) => point.id === base.id);
  const wanted = [...base.ids].sort().join('|');
  return input.faces.some((face) => [...face.ids].sort().join('|') === wanted);
}
