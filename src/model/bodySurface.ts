import { tr } from '../i18n/messages';
import { cosDeg, parseExact, sinDeg, tryParseExact } from '../math/parse';
import { radAdd, radAsRat, radDiv, radFromInt, radFromRat, radMul, radSign, radSqrt, radSub, radToNumber, type Rad } from '../math/rad';
import { RAT_ONE, rat, ratAdd, ratCmp, ratDiv, ratMul, ratSub, ratToNumber, type Rat } from '../math/rational';
import { v3int, vAdd, vCross, vLenSq, vScale, vScaleRat, vSub, type V3 } from '../math/vec3';
import type { NetSurfacePosition } from '../geometry/solidNet';
import type { BodyGeometry } from './bodies';
import type { PointDef } from './types';
import { decimalString, niceRatio, quarterString, ratioParts } from './onFace';

export type BodyPointDef = Extract<PointDef, { kind: 'on-body' }>;

/** Every definition that places a point on a round solid's surface. */
export type BodySurfaceDef = Extract<PointDef, { kind: 'on-body' | 'rim-angle' | 'sphere-angle' | 'side-angle' }>;

export type BodySurface = BodyPointDef['surface'];

export function isBodySurfaceDef(def: PointDef): def is BodySurfaceDef {
  switch (def.kind) {
    case 'on-body':
    case 'rim-angle':
    case 'sphere-angle':
    case 'side-angle':
      return true;
    case 'coords':
    case 'origin':
    case 'on-plane':
    case 'translate':
    case 'ray-length':
    case 'sss-point':
    case 'tetrahedron-box':
    case 'on-circle':
    case 'cross-circle':
    case 'cross-sphere':
    case 'midpoint':
    case 'ratio':
    case 'polyhedron-center':
    case 'polyhedron-sphere-center':
    case 'cone-sphere-center':
    case 'face-center':
    case 'face-incenter':
    case 'face-common-circle-center':
    case 'face-circumcenter':
    case 'on-face':
    case 'on-line':
    case 'cross-lines':
    case 'cross-plane':
    case 'cross-axis-plane':
    case 'cross-planes':
    case 'foot-plane':
    case 'foot-line':
    case 'reflect-point':
    case 'homothety':
    case 'normal-offset':
    case 'reflect-plane':
    case 'triangle-point':
    case 'bisector-foot':
    case 'common-perpendicular':
    case 'dihedral-arm':
    case 'surface-route-crossing':
      return false;
  }
}

/** The semantic surface used by preview, dragging, and net projection. */
export function bodyDefSurface(def: BodySurfaceDef): BodySurface {
  switch (def.kind) {
    case 'on-body':
      return def.surface;
    case 'rim-angle':
      return def.cap;
    case 'sphere-angle':
      return 'sphere';
    case 'side-angle':
      return 'side';
  }
}

function rational(text: string, label: string): Rat | string {
  const value = parseExact(text);
  const result = radAsRat(value);
  return result ?? tr('{{0}}: нужно рациональное число', [label]);
}

function unit(vector: V3): V3 | string {
  const length = radSqrt(vLenSq(vector));
  if (!length || radSign(length) === 0) return tr('Направление оси тела не выражается точно');
  const inverse = radDiv(radFromInt(1), length);
  return inverse ? vScale(vector, inverse) : tr('Направление оси тела не выражается точно');
}

/** A deterministic exact frame perpendicular to the body's axis. */
export function bodyFrame(axis: V3): { axis: V3; first: V3; second: V3 } | string {
  const along = unit(axis);
  if (typeof along === 'string') return along;
  const candidates = [v3int(1, 0, 0), v3int(0, 1, 0), v3int(0, 0, 1)];
  const components = [along.x, along.y, along.z].map((value) => Math.abs(radToNumber(value)));
  const index = components.indexOf(Math.min(...components));
  const first = unit(vCross(along, candidates[index]));
  return typeof first === 'string' ? first : { axis: along, first, second: vCross(along, first) };
}

function radius(radiusSq: Rad): Rad | string {
  return radSqrt(radiusSq) ?? tr('Радиус поверхности не выражается точно');
}

/**
 * The radius of the circle at the share `t` of the height from the base. A cone's shrinks to nothing, a
 * frustum's goes linearly from `r` to `r₂` and needs the root of the upper radius, a cylinder's stays.
 */
function lateralRadius(geometry: Exclude<BodyGeometry, { kind: 'sphere' }>, r: Rad, t: Rat): Rad | string {
  if (geometry.kind === 'cylinder') return r;
  if (geometry.kind === 'cone') return radMul(r, radFromRat(ratSub(RAT_ONE, t)));
  const top = radius(geometry.topRadiusSq);
  if (typeof top === 'string') return top;
  return radAdd(r, radMul(radSub(top, r), radFromRat(t)));
}

function circleDirection(chart: BodyPointDef['chart'], q: Rat): { x: Rat; y: Rat } {
  const q2 = ratMul(q, q);
  const den = ratAdd(RAT_ONE, q2);
  return chart === 'negative'
    ? { x: ratDiv(ratSub(q2, RAT_ONE), den), y: ratDiv(ratMul(rat(2n), q), den) }
    : { x: ratDiv(ratSub(RAT_ONE, q2), den), y: ratDiv(ratMul(rat(2n), q), den) };
}

function diskPoint(center: V3, frame: { first: V3; second: V3 }, r: Rad, u: Rat, v: Rat): V3 | string {
  if (ratCmp(ratAdd(ratMul(u, u), ratMul(v, v)), RAT_ONE) > 0) return tr('Точка лежит вне круга основания');
  return vAdd(center, vScale(vAdd(vScaleRat(frame.first, u), vScaleRat(frame.second, v)), r));
}

/** A latitude is a signed number of degrees from the equator to a pole. */
export function latitudeInRange(latitude: Rat): boolean {
  return ratCmp(latitude, rat(-90n)) >= 0 && ratCmp(latitude, rat(90n)) <= 0;
}

/** The share of a lateral height measured from the base: 0 is the base, 1 the top or the apex. */
export function heightShareInRange(t: Rat): boolean {
  return ratCmp(t, rat(0n)) >= 0 && ratCmp(t, RAT_ONE) <= 0;
}

/**
 * A point of the base circle at a given angle.
 *
 * The zero direction is taken from the same frame as the body's surface chart, so 0° is
 * exactly the point that the “point on the base circle” button places, and 180° is its
 * opposite. Otherwise one and the same place on the body would have two different zeros.
 *
 * It comes out exact for angles that are multiples of 15°: `cosDeg` throws for the others,
 * and its text reaches the user as is — the exact cosine of 20° cannot be written with radicals.
 */
export function pointOnRim(geometry: BodyGeometry, cap: 'base' | 'top', degrees: Rat): V3 | string {
  if (geometry.kind === 'sphere') return tr('У шара нет основания');
  if (cap === 'top' && geometry.kind === 'cone') return tr('У конуса нет верхнего основания');
  const r = radius(cap === 'top' && geometry.kind === 'frustum' ? geometry.topRadiusSq : geometry.radiusSq);
  if (typeof r === 'string') return r;
  const end = geometry.kind === 'cone' ? geometry.apex : geometry.top;
  const frame = bodyFrame(vSub(end, geometry.base));
  if (typeof frame === 'string') return frame;
  const center = cap === 'top' ? end : geometry.base;
  const radial = vAdd(vScale(frame.first, radMul(r, cosDeg(degrees))), vScale(frame.second, radMul(r, sinDeg(degrees))));
  return vAdd(center, radial);
}

/**
 * A sphere point at an exact latitude and longitude (D-083).
 *
 * Latitude is measured from the equator and longitude from Ox. A sphere owns no axis,
 * and its chart likewise uses global coordinates. Multiplying `cosDeg` radicals is exact:
 * radius 3, latitude 45°, longitude 30° resolves to
 * (3√6/4; 3√2/4; 3√2/2).
 */
export function pointOnSphereAngle(geometry: BodyGeometry, latitude: Rat, longitude: Rat): V3 | string {
  if (geometry.kind !== 'sphere') return tr('Широта и долгота есть только у шара');
  if (!latitudeInRange(latitude)) {
    return tr('Широта бывает от −90° до 90°');
  }
  const r = radius(geometry.radiusSq);
  if (typeof r === 'string') return r;
  const cosPhi = cosDeg(latitude);
  return vAdd(geometry.center, {
    x: radMul(r, radMul(cosPhi, cosDeg(longitude))),
    y: radMul(r, radMul(cosPhi, sinDeg(longitude))),
    z: radMul(r, sinDeg(latitude)),
  });
}

/**
 * A cylinder or cone lateral point: angle around the axis and share of the height.
 *
 * The share starts at the base and divides a generatrix in the ratio `t : (1-t)`.
 * A cone's radius varies linearly with `t`, so its axis and generatrix use the same share.
 */
export function pointOnSide(geometry: BodyGeometry, degrees: Rat, t: Rat): V3 | string {
  if (geometry.kind === 'sphere') return tr('У шара нет боковой поверхности');
  if (!heightShareInRange(t)) return tr('Доля высоты должна быть от 0 до 1');
  const r = radius(geometry.radiusSq);
  if (typeof r === 'string') return r;
  const end = geometry.kind === 'cone' ? geometry.apex : geometry.top;
  const axis = vSub(end, geometry.base);
  const frame = bodyFrame(axis);
  if (typeof frame === 'string') return frame;
  const scale = lateralRadius(geometry, r, t);
  if (typeof scale === 'string') return scale;
  const radial = vAdd(vScale(frame.first, radMul(scale, cosDeg(degrees))), vScale(frame.second, radMul(scale, sinDeg(degrees))));
  return vAdd(vAdd(geometry.base, vScaleRat(axis, t)), radial);
}

export function pointOnBody(geometry: BodyGeometry, def: BodyPointDef): V3 | string {
  const u = rational(def.u, tr('Параметр u'));
  if (typeof u === 'string') return u;
  const v = rational(def.v, tr('Параметр v'));
  if (typeof v === 'string') return v;
  const r = radius(geometry.radiusSq);
  if (typeof r === 'string') return r;

  if (geometry.kind === 'sphere') {
    if (def.surface !== 'sphere') return tr('Выбрана неподходящая поверхность шара');
    if (def.chart === undefined) return tr('Положение точки на шаре задано не полностью');
    const sq = ratAdd(ratMul(u, u), ratMul(v, v));
    const den = ratAdd(RAT_ONE, sq);
    const z = def.chart === 'negative' ? ratDiv(ratSub(sq, RAT_ONE), den) : ratDiv(ratSub(RAT_ONE, sq), den);
    const direction: V3 = {
      x: radMul(r, radFromRat(ratDiv(ratMul(rat(2n), u), den))),
      y: radMul(r, radFromRat(ratDiv(ratMul(rat(2n), v), den))),
      z: radMul(r, radFromRat(z)),
    };
    return vAdd(geometry.center, direction);
  }

  const end = geometry.kind === 'cone' ? geometry.apex : geometry.top;
  const axis = vSub(end, geometry.base);
  const frame = bodyFrame(axis);
  if (typeof frame === 'string') return frame;
  if (def.surface === 'base') return diskPoint(geometry.base, frame, r, u, v);
  if (def.surface === 'top') {
    if (geometry.kind === 'cone') return tr('У конуса нет верхнего основания');
    const topRadius = geometry.kind === 'frustum' ? radius(geometry.topRadiusSq) : r;
    return typeof topRadius === 'string' ? topRadius : diskPoint(geometry.top, frame, topRadius, u, v);
  }
  if (def.surface !== 'side') return tr('Выбрана неподходящая поверхность тела');
  if (def.chart === undefined) return tr('Положение точки на боковой поверхности задано не полностью');
  const t = rational(def.t ?? '', tr('Доля высоты'));
  if (typeof t === 'string') return t;
  if (!heightShareInRange(t)) return tr('Доля высоты должна быть от 0 до 1');
  const direction = circleDirection(def.chart, u);
  const scale = lateralRadius(geometry, r, t);
  if (typeof scale === 'string') return scale;
  const radial = vScale(vAdd(vScaleRat(frame.first, direction.x), vScaleRat(frame.second, direction.y)), scale);
  return vAdd(vAdd(geometry.base, vScaleRat(axis, t)), radial);
}

/**
 * Resolve a point on a round solid from any supported surface definition.
 *
 * Scene resolution, pointer preview, and dragging all call this function, so they cannot
 * assign different coordinates to the same record.
 */
export function bodySurfacePoint(geometry: BodyGeometry, def: BodySurfaceDef): V3 | string {
  switch (def.kind) {
    case 'on-body':
      return pointOnBody(geometry, def);
    case 'rim-angle': {
      const angle = rational(def.angle, tr('Угол'));
      return typeof angle === 'string' ? angle : pointOnRim(geometry, def.cap, angle);
    }
    case 'sphere-angle': {
      const latitude = rational(def.latitude, tr('Широта'));
      if (typeof latitude === 'string') return latitude;
      const longitude = rational(def.longitude, tr('Долгота'));
      return typeof longitude === 'string' ? longitude : pointOnSphereAngle(geometry, latitude, longitude);
    }
    case 'side-angle': {
      const angle = rational(def.angle, tr('Угол'));
      if (typeof angle === 'string') return angle;
      const share = rational(def.t, tr('Доля высоты'));
      return typeof share === 'string' ? share : pointOnSide(geometry, angle, share);
    }
  }
}

/**
 * Convert a definition to the chart coordinates understood by a solid net.
 *
 * A net has one coordinate system: disk coordinates for a cap, or a stereographic circle
 * coordinate plus height share for a lateral surface. Angle definitions are converted at
 * this boundary rather than duplicated in the net model. `null` means the definition has
 * no developable sheet, as for a sphere (D-036).
 */
export function bodyDefChart(def: BodySurfaceDef): NetSurfacePosition | null {
  const value = (text: string): { exact: Rat; approximate: number } | null => {
    const parsed = tryParseExact(text);
    if (!parsed.ok) return null;
    const exact = radAsRat(parsed.value);
    return exact ? { exact, approximate: ratToNumber(exact) } : null;
  };
  const angleValue = (text: string): number | null => {
    const parsed = value(text);
    if (!parsed) return null;
    try {
      // Nets use floating trigonometry only to draw an already-valid exact angle.
      cosDeg(parsed.exact);
      return parsed.approximate;
    } catch {
      return null;
    }
  };
  switch (def.kind) {
    case 'on-body': {
      if (def.surface === 'sphere') return null;
      const u = value(def.u);
      const v = value(def.v);
      const t = value(def.t ?? '0');
      if (u === null || v === null || t === null) return null;
      if (
        (def.surface === 'base' || def.surface === 'top') &&
        ratCmp(ratAdd(ratMul(u.exact, u.exact), ratMul(v.exact, v.exact)), RAT_ONE) > 0
      ) {
        return null;
      }
      if (def.surface === 'side' && (def.chart === undefined || !heightShareInRange(t.exact))) {
        return null;
      }
      return {
        surface: def.surface,
        chart: def.chart,
        u: u.approximate,
        v: v.approximate,
        ...(def.t === undefined ? {} : { t: t.approximate }),
      };
    }
    case 'rim-angle': {
      const angle = angleValue(def.angle);
      if (angle === null) return null;
      const radians = (angle * Math.PI) / 180;
      return { surface: def.cap, u: Math.cos(radians), v: Math.sin(radians) };
    }
    case 'sphere-angle':
      return null;
    case 'side-angle': {
      const angle = angleValue(def.angle);
      const t = value(def.t);
      if (angle === null || t === null || !heightShareInRange(t.exact)) {
        return null;
      }
      const radians = (angle * Math.PI) / 180;
      const x = Math.cos(radians);
      const y = Math.sin(radians);
      const negative = x < 0;
      return {
        surface: 'side',
        chart: negative ? 'negative' : 'positive',
        u: negative ? y / (1 - x) : y / (1 + x),
        v: 0,
        t: t.approximate,
      };
    }
  }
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
  const candidates = [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
  ] as Number3[];
  const components = along.map(Math.abs);
  const index = components.indexOf(Math.min(...components));
  const first = nUnit(nCross(along, candidates[index]));
  return first ? { axis: along, first, second: nCross(along, first) } : null;
}

/**
 * The snapping angle ladder.
 *
 * 15° is the coarsest step that covers the common school angles: axial sections (180°),
 * regular inscribed prisms and pyramids (120°, 90°, 60°, 45°), and a given 30° angle.
 * Sphere sections at distances r/2, r√2/2, and r√3/2 give the same 30°, 45°, and 60°
 * latitudes. The boundary is explicit: 72° and 36° for a pentagon or decagon are not on
 * the ladder, and the exact core does not represent their cosine.
 *
 * Rounding latitude and longitude independently already yields the equator for
 * |phi| < 7.5° and the coordinate planes near 0°, 90°, 180°, and 270°.
 */
const ANGLE_STEP = 15;

/** Nearest ladder angle in degrees, normalized to [0, 360). */
function snapAngle(radians: number): number {
  const degrees = Math.round((radians * 180) / Math.PI / ANGLE_STEP) * ANGLE_STEP;
  return ((degrees % 360) + 360) % 360;
}

/** Nearest latitude rung in [-90, 90]; each pole is a rung of its own. */
function snapLatitude(sine: number): number {
  const clamped = Math.max(-1, Math.min(1, sine));
  return Math.round((Math.asin(clamped) * 180) / Math.PI / ANGLE_STEP) * ANGLE_STEP;
}

/**
 * A height share using the same useful fractions as a point on a polyhedron edge.
 *
 * Quarters omit thirds, while a point dividing a generatrix 1 : 2 is common.
 * `niceRatio` includes thirds and fifths and is shared with edge snapping.
 */
function heightString(t: number): string {
  const { m, n } = ratioParts(niceRatio(t));
  if (m === '0') return '0';
  if (n === '0') return '1';
  return `${m}/${Number(m) + Number(n)}`;
}

/**
 * How close a cap click must be to its edge to land on the drawn rim.
 *
 * Half a quarter-grid step makes the rim closer than the neighboring interior node.
 * Without this cascade, a click on the drawn circle moved inward by up to 21% of the
 * radius.
 */
const RIM_TOLERANCE = 1 / 8;

/**
 * The nearest quarter-grid node that remains inside a cap disk.
 *
 * Chart quarters remain where no surface angle names a point: inside a cap disk. Their
 * nodes stay readable because rational disk coordinates resolve to rational points.
 * Rounding coordinates independently can leave the disk: (0.71, 0.71) becomes
 * (3/4, 3/4), whose radius is greater than one. Enumerating this small grid is exact.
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
 * Convert a ray hit into an exact surface-point definition.
 *
 * With snapping, a sphere rounds latitude and longitude independently, a lateral surface
 * rounds angle and height share, and a cap-edge click cascades to the rim. The resulting
 * point can be described by the quantity a statement names.
 *
 * Without snapping, the record remains a decimal surface chart and follows the pointer
 * freely. The sphere chart is selected by hemisphere because a stereographic chart grows
 * unbounded near its opposite pole.
 */
export function bodyClickToPointDef(
  bodyId: string,
  geometry: BodyGeometry,
  hit: Number3,
  preferredSurface?: BodySurface,
  options: { snap?: boolean } = {},
): BodySurfaceDef | null {
  const snap = options.snap !== false;
  const approximate = (point: V3): Number3 => [radToNumber(point.x), radToNumber(point.y), radToNumber(point.z)];
  const radiusNumber = Math.sqrt(radToNumber(geometry.radiusSq));
  if (!Number.isFinite(radiusNumber) || radiusNumber <= 0) return null;

  if (geometry.kind === 'sphere') {
    const center = approximate(geometry.center);
    const direction = nUnit(nSub(hit, center));
    if (!direction) return null;
    if (snap) {
      // A pole is its own rung: longitude has no value there.
      const latitude = snapLatitude(direction[2]);
      const longitude = Math.abs(latitude) === 90 ? 0 : snapAngle(Math.atan2(direction[1], direction[0]));
      return { kind: 'sphere-angle', bodyId, latitude: String(latitude), longitude: String(longitude) };
    }
    const negative = direction[2] < 0;
    const chart = negative ? 'negative' : 'positive';
    const den = negative ? 1 - direction[2] : 1 + direction[2];
    return {
      kind: 'on-body',
      bodyId,
      surface: 'sphere',
      chart,
      u: decimalString(direction[0] / den),
      v: decimalString(direction[1] / den),
    };
  }

  const base = approximate(geometry.base);
  const end = approximate(geometry.kind === 'cone' ? geometry.apex : geometry.top);
  const axis = nSub(end, base);
  const frame = numberFrame(axis);
  if (!frame) return null;
  const height = Math.sqrt(nDot(axis, axis));
  const offset = nSub(hit, base);
  const rawT = nDot(offset, frame.axis) / height;
  const capTolerance = Math.max(1e-4, (radiusNumber * 2e-3) / height);
  const centerAt = (t: number) => nAdd(base, nScale(axis, t));
  const topRadiusNumber = geometry.kind === 'frustum' ? Math.sqrt(radToNumber(geometry.topRadiusSq)) : radiusNumber;
  const disk = (cap: 'base' | 'top', from: Number3): BodySurfaceDef => {
    const radial = nSub(hit, from);
    const capRadius = cap === 'top' ? topRadiusNumber : radiusNumber;
    let u = nDot(radial, frame.first) / capRadius;
    let v = nDot(radial, frame.second) / capRadius;
    const norm = Math.hypot(u, v);
    if (norm > 1) {
      u /= norm;
      v /= norm;
    }
    if (!snap) {
      return { kind: 'on-body', bodyId, surface: cap, u: decimalString(u), v: decimalString(v) };
    }
    if (norm >= 1 - RIM_TOLERANCE) {
      return { kind: 'rim-angle', bodyId, cap, angle: String(snapAngle(Math.atan2(v, u))) };
    }
    const node = quarterInDisk(u, v);
    return { kind: 'on-body', bodyId, surface: cap, u: quarterString(node.u), v: quarterString(node.v) };
  };
  if (preferredSurface === 'base' || (preferredSurface === undefined && Math.abs(rawT) <= capTolerance)) {
    return disk('base', base);
  }
  if (geometry.kind !== 'cone' && (preferredSurface === 'top' || (preferredSurface === undefined && Math.abs(rawT - 1) <= capTolerance))) {
    return disk('top', end);
  }
  const t = Math.max(0, Math.min(1, rawT));
  const radial = nSub(hit, centerAt(t));
  const length = Math.sqrt(nDot(radial, radial));
  const apexDef: BodySurfaceDef = {
    // A cone apex belongs to every generatrix. Store one canonical chart position;
    // other points on the axis are inside the solid and therefore remain invalid.
    kind: 'on-body',
    bodyId,
    surface: 'side',
    chart: 'positive',
    u: '0',
    v: '0',
    t: '1',
  };
  if (length < 1e-8) return geometry.kind === 'cone' && t > 1 - 1e-8 ? apexDef : null;
  const x = nDot(radial, frame.first) / length;
  const y = nDot(radial, frame.second) / length;
  if (snap) {
    const angle = String(snapAngle(Math.atan2(y, x)));
    const share = heightString(t);
    /*
     * A lateral boundary is the drawn rim, so an ordinary click there uses `rim-angle`
     * rather than recording the same point as an interior lateral point.
     *
     * Dragging is different: it supplies the surface the point already belongs to and
     * must not change that surface under the pointer. The cone apex is the exception
     * because its lateral surface has collapsed to one point.
     */
    if (preferredSurface === undefined && share === '0') {
      return { kind: 'rim-angle', bodyId, cap: 'base', angle };
    }
    if (share === '1' && geometry.kind === 'cone') return apexDef;
    if (preferredSurface === undefined && share === '1') {
      return { kind: 'rim-angle', bodyId, cap: 'top', angle };
    }
    return { kind: 'side-angle', bodyId, angle, t: share };
  }
  const negative = x < 0;
  return {
    kind: 'on-body',
    bodyId,
    surface: 'side',
    chart: negative ? 'negative' : 'positive',
    u: decimalString(negative ? y / (1 - x) : y / (1 + x)),
    v: '0',
    t: decimalString(t),
  };
}

export function bodyTargetToPointDef(
  def: BodySurfaceDef,
  geometry: BodyGeometry,
  target: Number3,
  options: { snap?: boolean } = {},
): BodySurfaceDef | null {
  return bodyClickToPointDef(def.bodyId, geometry, target, bodyDefSurface(def), options);
}

/**
 * Convert a click on a flat solid net through the same world-space snapping pipeline as
 * the scene and projection. The net reports its chart coordinates; resolving that
 * temporary chart point supplies the exact world hit used both for angle snapping and
 * legacy-point proximity reuse.
 */
export function bodyNetToPointDef(
  bodyId: string,
  geometry: BodyGeometry,
  position: NetSurfacePosition,
  options: { snap?: boolean } = {},
): { def: BodySurfaceDef; at: Number3 } | null {
  const chartDef: BodyPointDef = {
    kind: 'on-body',
    bodyId,
    surface: position.surface,
    ...(position.chart === undefined ? {} : { chart: position.chart }),
    u: decimalString(position.u),
    v: decimalString(position.v),
    ...(position.t === undefined ? {} : { t: decimalString(position.t) }),
  };
  const exact = pointOnBody(geometry, chartDef);
  if (typeof exact === 'string') return null;
  const at: Number3 = [radToNumber(exact.x), radToNumber(exact.y), radToNumber(exact.z)];
  const def = bodyClickToPointDef(bodyId, geometry, at, undefined, options);
  return def ? { def, at } : null;
}
