import { cosDeg, parseExact, sinDeg } from '../math/parse';
import {
  radAsRat,
  radDiv,
  radFromInt,
  radFromRat,
  radMul,
  radSign,
  radSqrt,
  radToNumber,
  type Rad,
} from '../math/rad';
import {
  RAT_ONE,
  rat,
  ratAdd,
  ratCmp,
  ratDiv,
  ratMul,
  ratSub,
  type Rat,
} from '../math/rational';
import {
  v3int,
  vAdd,
  vCross,
  vLenSq,
  vScale,
  vScaleRat,
  vSub,
  type V3,
} from '../math/vec3';
import type { BodyGeometry } from './bodies';
import type { PointDef } from './types';
import { decimalString, quarterString } from './onFace';

export type BodyPointDef = Extract<PointDef, { kind: 'on-body' }>;

function rational(text: string, label: string): Rat | string {
  const value = parseExact(text);
  const result = radAsRat(value);
  return result ?? `${label} должен быть рациональным числом`;
}

function unit(vector: V3): V3 | string {
  const length = radSqrt(vLenSq(vector));
  if (!length || radSign(length) === 0) return 'Нельзя построить точный базис поверхности';
  const inverse = radDiv(radFromInt(1), length);
  return inverse ? vScale(vector, inverse) : 'Нельзя построить точный базис поверхности';
}

/** A deterministic exact frame perpendicular to the body's axis. */
export function bodyFrame(axis: V3): { axis: V3; first: V3; second: V3 } | string {
  const along = unit(axis);
  if (typeof along === 'string') return along;
  const candidates = [v3int(1, 0, 0), v3int(0, 1, 0), v3int(0, 0, 1)];
  const components = [along.x, along.y, along.z].map((value) => Math.abs(radToNumber(value)));
  const index = components.indexOf(Math.min(...components));
  const first = unit(vCross(along, candidates[index]));
  return typeof first === 'string'
    ? first
    : { axis: along, first, second: vCross(along, first) };
}

function radius(radiusSq: Rad): Rad | string {
  return radSqrt(radiusSq) ?? 'Радиус поверхности не выражается точно';
}

function circleDirection(chart: BodyPointDef['chart'], q: Rat): { x: Rat; y: Rat } {
  const q2 = ratMul(q, q);
  const den = ratAdd(RAT_ONE, q2);
  return chart === 'negative'
    ? { x: ratDiv(ratSub(q2, RAT_ONE), den), y: ratDiv(ratMul(rat(2n), q), den) }
    : { x: ratDiv(ratSub(RAT_ONE, q2), den), y: ratDiv(ratMul(rat(2n), q), den) };
}

function diskPoint(center: V3, frame: { first: V3; second: V3 }, r: Rad, u: Rat, v: Rat): V3 | string {
  if (ratCmp(ratAdd(ratMul(u, u), ratMul(v, v)), RAT_ONE) > 0) return 'Точка лежит вне круга основания';
  return vAdd(center, vScale(vAdd(vScaleRat(frame.first, u), vScaleRat(frame.second, v)), r));
}

/**
 * Точка окружности основания под заданным углом.
 *
 * Нулевое направление берётся у той же рамки, что и карта поверхности тела, поэтому 0° —
 * ровно та точка, которую ставит кнопка «точка на окружности основания», а 180° — её
 * противоположная. Иначе у одного и того же места на теле оказалось бы два разных нуля.
 *
 * Точно выходит для углов, кратных 15°: `cosDeg` на остальных бросает ошибку, и её текст
 * доходит до пользователя как есть — точное значение косинуса 20° радикалами не записать.
 */
export function pointOnRim(geometry: BodyGeometry, cap: 'base' | 'top', degrees: Rat): V3 | string {
  if (geometry.kind === 'sphere') return 'У шара нет основания';
  if (cap === 'top' && geometry.kind === 'cone') return 'У конуса нет верхнего основания';
  const r = radius(geometry.radiusSq);
  if (typeof r === 'string') return r;
  const end = geometry.kind === 'cylinder' ? geometry.top : geometry.apex;
  const frame = bodyFrame(vSub(end, geometry.base));
  if (typeof frame === 'string') return frame;
  const center = cap === 'top' ? end : geometry.base;
  const radial = vAdd(
    vScale(frame.first, radMul(r, cosDeg(degrees))),
    vScale(frame.second, radMul(r, sinDeg(degrees))),
  );
  return vAdd(center, radial);
}

export function pointOnBody(geometry: BodyGeometry, def: BodyPointDef): V3 | string {
  const u = rational(def.u, 'Параметр u');
  if (typeof u === 'string') return u;
  const v = rational(def.v, 'Параметр v');
  if (typeof v === 'string') return v;
  const r = radius(geometry.radiusSq);
  if (typeof r === 'string') return r;

  if (geometry.kind === 'sphere') {
    if (def.surface !== 'sphere') return 'Выбрана неподходящая поверхность шара';
    if (def.chart === undefined) return 'Не выбрана карта поверхности шара';
    const sq = ratAdd(ratMul(u, u), ratMul(v, v));
    const den = ratAdd(RAT_ONE, sq);
    const z = def.chart === 'negative'
      ? ratDiv(ratSub(sq, RAT_ONE), den)
      : ratDiv(ratSub(RAT_ONE, sq), den);
    const direction: V3 = {
      x: radMul(r, radFromRat(ratDiv(ratMul(rat(2n), u), den))),
      y: radMul(r, radFromRat(ratDiv(ratMul(rat(2n), v), den))),
      z: radMul(r, radFromRat(z)),
    };
    return vAdd(geometry.center, direction);
  }

  const end = geometry.kind === 'cylinder' ? geometry.top : geometry.apex;
  const axis = vSub(end, geometry.base);
  const frame = bodyFrame(axis);
  if (typeof frame === 'string') return frame;
  if (def.surface === 'base') return diskPoint(geometry.base, frame, r, u, v);
  if (def.surface === 'top') {
    return geometry.kind === 'cylinder'
      ? diskPoint(geometry.top, frame, r, u, v)
      : 'У конуса нет верхнего основания';
  }
  if (def.surface !== 'side') return 'Выбрана неподходящая поверхность тела';
  if (def.chart === undefined) return 'Не выбрана карта боковой поверхности';
  const t = rational(def.t ?? '', 'Параметр высоты');
  if (typeof t === 'string') return t;
  if (ratCmp(t, rat(0n)) < 0 || ratCmp(t, RAT_ONE) > 0) return 'Параметр высоты должен быть от 0 до 1';
  const direction = circleDirection(def.chart, u);
  const scale = geometry.kind === 'cone' ? ratSub(RAT_ONE, t) : RAT_ONE;
  const radial = vScale(
    vAdd(vScaleRat(frame.first, direction.x), vScaleRat(frame.second, direction.y)),
    radMul(r, radFromRat(scale)),
  );
  return vAdd(vAdd(geometry.base, vScaleRat(axis, t)), radial);
}

type Number3 = [number, number, number];

function nSub(a: Number3, b: Number3): Number3 {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

function nAdd(a: Number3, b: Number3): Number3 {
  return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
}

function nScale(a: Number3, k: number): Number3 {
  return [a[0] * k, a[1] * k, a[2] * k];
}

function nDot(a: Number3, b: Number3): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

function nCross(a: Number3, b: Number3): Number3 {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

function nUnit(a: Number3): Number3 | null {
  const length = Math.sqrt(nDot(a, a));
  return length > 1e-9 ? nScale(a, 1 / length) : null;
}

function numberFrame(axis: Number3): { axis: Number3; first: Number3; second: Number3 } | null {
  const along = nUnit(axis);
  if (!along) return null;
  const candidates = [[1, 0, 0], [0, 1, 0], [0, 0, 1]] as Number3[];
  const components = along.map(Math.abs);
  const index = components.indexOf(Math.min(...components));
  const first = nUnit(nCross(along, candidates[index]));
  return first ? { axis: along, first, second: nCross(along, first) } : null;
}

/**
 * Доли карты, кратные четверти, — та же сетка, на которую ложится щелчок по грани.
 *
 * Карта поверхности переводит рациональные доли в рациональные точки: у шара это та самая
 * пифагорова параметризация, и четверть по карте даёт координату вида 8/17, а не дробь в
 * десяток цифр. Поэтому привязка здесь не только про «характерные точки»: она и есть
 * способ получить щелчком точное читаемое значение.
 *
 * Полюса шара, его осевые точки и крайние точки окружности основания приходят той же
 * привязкой сами: у полюса доли (0; 0), у осевой точки (±1; 0) или (0; ±1).
 */
function quarter(value: number): number {
  return Math.round(value * 4) / 4;
}

/**
 * Ближайший узел четвертной сетки, не вылезающий из круга основания.
 *
 * Округление каждой доли по отдельности может вынести точку за край: (0,71; 0,71) — это
 * (3/4; 3/4), а её длина уже больше радиуса. Перебор по сетке короткий и отвечает точно.
 */
function quarterInDisk(u: number, v: number): { u: number; v: number } {
  let best: { u: number; v: number } | null = null;
  let bestDistance = Infinity;
  for (let qu = -4; qu <= 4; qu += 1) {
    for (let qv = -4; qv <= 4; qv += 1) {
      const candidate = { u: qu / 4, v: qv / 4 };
      if (candidate.u * candidate.u + candidate.v * candidate.v > 1) continue;
      const distance = (candidate.u - u) ** 2 + (candidate.v - v) ** 2;
      if (distance < bestDistance) {
        best = candidate;
        bestDistance = distance;
      }
    }
  }
  return best ?? { u: 0, v: 0 };
}

/**
 * Convert a raycast hit to the exact rational chart persisted in a point definition.
 *
 * Карта выбирается по полушарию, а не по одной вырожденной точке. Стереографическая
 * проекция уводит доли в бесконечность у противоположного полюса: пока «отрицательную»
 * карту брали только вплотную к нему, щелчок по дальней половине давал доли вида 137,4 —
 * и точная координата от них выходила дробью в десяток цифр. В своём полушарии обе доли
 * по модулю не больше единицы.
 */
export function bodyClickToPointDef(
  bodyId: string,
  geometry: BodyGeometry,
  hit: Number3,
  preferredSurface?: BodyPointDef['surface'],
  options: { snap?: boolean } = {},
): BodyPointDef | null {
  const snap = options.snap !== false;
  const chartString = (value: number): string => (snap ? quarterString(quarter(value)) : decimalString(value));
  const approximate = (point: V3): Number3 => [radToNumber(point.x), radToNumber(point.y), radToNumber(point.z)];
  const radiusNumber = Math.sqrt(radToNumber(geometry.radiusSq));
  if (!Number.isFinite(radiusNumber) || radiusNumber <= 0) return null;

  if (geometry.kind === 'sphere') {
    const center = approximate(geometry.center);
    const direction = nUnit(nSub(hit, center));
    if (!direction) return null;
    const negative = direction[2] < 0;
    const chart = negative ? 'negative' : 'positive';
    const den = negative ? 1 - direction[2] : 1 + direction[2];
    const u = direction[0] / den;
    const v = direction[1] / den;
    if (!snap) {
      return { kind: 'on-body', bodyId, surface: 'sphere', chart, u: decimalString(u), v: decimalString(v) };
    }
    /**
     * Узел сетки берётся внутри своего полушария (`u² + v² ≤ 1`), а не просто ближайший.
     * Иначе привязка уводила точку за экватор — в чужую карту, — и повторный щелчок по
     * ней же брал другую карту, другой узел и другое место: точка потихоньку ползла.
     */
    const node = quarterInDisk(u, v);
    return {
      kind: 'on-body', bodyId, surface: 'sphere', chart,
      u: quarterString(node.u), v: quarterString(node.v),
    };
  }

  const base = approximate(geometry.base);
  const end = approximate(geometry.kind === 'cylinder' ? geometry.top : geometry.apex);
  const axis = nSub(end, base);
  const frame = numberFrame(axis);
  if (!frame) return null;
  const height = Math.sqrt(nDot(axis, axis));
  const offset = nSub(hit, base);
  const rawT = nDot(offset, frame.axis) / height;
  const capTolerance = Math.max(1e-4, radiusNumber * 2e-3 / height);
  const centerAt = (t: number) => nAdd(base, nScale(axis, t));
  const disk = (surface: 'base' | 'top', from: Number3): BodyPointDef => {
    const radial = nSub(hit, from);
    let u = nDot(radial, frame.first) / radiusNumber;
    let v = nDot(radial, frame.second) / radiusNumber;
    const norm = Math.hypot(u, v);
    if (norm > 1) { u /= norm; v /= norm; }
    if (!snap) {
      return { kind: 'on-body', bodyId, surface, u: decimalString(u), v: decimalString(v) };
    }
    const node = quarterInDisk(u, v);
    return { kind: 'on-body', bodyId, surface, u: quarterString(node.u), v: quarterString(node.v) };
  };
  if (preferredSurface === 'base' || (preferredSurface === undefined && Math.abs(rawT) <= capTolerance)) {
    return disk('base', base);
  }
  if (geometry.kind === 'cylinder' && (preferredSurface === 'top' || (preferredSurface === undefined && Math.abs(rawT - 1) <= capTolerance))) {
    return disk('top', end);
  }
  const t = Math.max(0, Math.min(1, rawT));
  const radial = nSub(hit, centerAt(t));
  const length = Math.sqrt(nDot(radial, radial));
  if (length < 1e-8) {
    // A cone apex belongs to every generatrix. Store one canonical chart position;
    // other points on the axis are inside the solid and therefore remain invalid.
    return geometry.kind === 'cone' && t > 1 - 1e-8
      ? { kind: 'on-body', bodyId, surface: 'side', chart: 'positive', u: '0', v: '0', t: '1' }
      : null;
  }
  const x = nDot(radial, frame.first) / length;
  const y = nDot(radial, frame.second) / length;
  const negative = x < 0;
  return {
    kind: 'on-body', bodyId, surface: 'side', chart: negative ? 'negative' : 'positive',
    u: chartString(negative ? y / (1 - x) : y / (1 + x)), v: '0', t: chartString(t),
  };
}

export function bodyTargetToPointDef(
  def: BodyPointDef,
  geometry: BodyGeometry,
  target: Number3,
  options: { snap?: boolean } = {},
): BodyPointDef | null {
  return bodyClickToPointDef(def.bodyId, geometry, target, def.surface, options);
}
