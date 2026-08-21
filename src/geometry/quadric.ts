/**
 * Round solids in ordinary numbers: where a ray meets them, what they hide, what their
 * outline is.
 *
 * This is the counterpart of `visible.ts` for smooth surfaces. A convex polyhedron is an
 * intersection of half-spaces, so its visibility is decided by linear algebra alone. A
 * cylinder, a cone and a sphere are quadrics, so the same questions become quadratic
 * equations — but the answers keep the same shape, and the drawing needs them to: a
 * generatrix that is dashed on the projection must be dashed in the scene beside it.
 *
 * Two facts drive everything here. A solid is convex, so a line meets it in one span,
 * which is why `solidSpan` may return a single pair. And the surface normal of a cylinder
 * or a cone is constant along a ruling, so a ruling is either wholly on the silhouette or
 * wholly off it — that is what makes the outline of a round solid two straight segments
 * plus circles, and never a curve that has to be sampled.
 *
 * The module knows about neither three.js nor React, only numbers.
 */

import {
  add,
  cross,
  dot,
  EPS,
  length,
  reject,
  scale,
  sub,
  unit,
  type Eye,
  type Vec,
} from './vec';

/** A round solid as the drawing sees it: numbers, not the exact model. */
export type Solid =
  | { kind: 'cylinder'; base: Vec; top: Vec; radius: number }
  | { kind: 'cone'; base: Vec; apex: Vec; radius: number }
  | { kind: 'sphere'; center: Vec; radius: number };

/** A circle in space: a base of a solid, or the silhouette of a sphere. */
export interface SolidCircle {
  center: Vec;
  normal: Vec;
  radius: number;
}

/** Half-open lower and upper bound of a parameter range; either end may be infinite. */
type Range = [number, number];

const WHOLE: Range = [-Infinity, Infinity];

/**
 * The tip of a cone and the rim of a cap are exact zeros of the equations below, so a
 * cut placed there would land on 0 or 1 and produce an empty span for the caller. Cuts
 * are kept strictly inside the segment with this margin, well under drawing accuracy.
 */
const CUT_MARGIN = 1e-9;

/**
 * Real roots of `a·t² + b·t + c`, sorted.
 *
 * The degree drops when the leading term is negligible against the others — a ray along
 * the axis of a cylinder, a ray along a generatrix of a cone — and then the equation is
 * genuinely linear, not an ill-conditioned quadratic. The surviving quadratic is solved
 * through the larger root first, because the textbook formula loses the small root to
 * cancellation exactly when the ray grazes the surface.
 */
function realRoots(a: number, b: number, c: number): number[] {
  const size = Math.max(Math.abs(a), Math.abs(b), Math.abs(c));
  if (size === 0) return [];
  const tol = EPS * size;
  if (Math.abs(a) <= tol) return Math.abs(b) <= tol ? [] : [-c / b];

  const discriminant = b * b - 4 * a * c;
  // A tangent line has a double root, and reporting it as a crossing would make a solid
  // hide the point it merely touches. Treated as a miss, as the contract allows.
  if (discriminant <= 0) return [];
  const root = Math.sqrt(discriminant);
  const helper = -0.5 * (b + (b >= 0 ? root : -root));
  const first = helper / a;
  const second = helper !== 0 ? c / helper : -b / a - first;
  return first <= second ? [first, second] : [second, first];
}

/** The set where `a·t² + b·t + c ≥ 0`: a whole line, one range, or two rays. */
function nonNegativeRange(a: number, b: number, c: number): Range[] {
  const size = Math.max(Math.abs(a), Math.abs(b), Math.abs(c));
  const tol = EPS * size;
  if (size === 0 || Math.abs(a) <= tol) {
    if (Math.abs(b) <= tol) return c >= -tol ? [WHOLE] : [];
    const root = -c / b;
    return b > 0 ? [[root, Infinity]] : [[-Infinity, root]];
  }
  const roots = realRoots(a, b, c);
  if (roots.length < 2) return a > 0 ? [WHOLE] : [];
  return a > 0 ? [[-Infinity, roots[0]], [roots[1], Infinity]] : [[roots[0], roots[1]]];
}

/** Where `start + t·slope` stays between `lo` and `hi` — the caps of a cylinder or cone. */
function slabRange(start: number, slope: number, lo: number, hi: number, slopeTol: number): Range | null {
  if (Math.abs(slope) <= slopeTol) {
    return start >= lo - EPS && start <= hi + EPS ? WHOLE : null;
  }
  const first = (lo - start) / slope;
  const second = (hi - start) / slope;
  return first <= second ? [first, second] : [second, first];
}

function overlap(a: Range, b: Range): Range | null {
  const lo = Math.max(a[0], b[0]);
  const hi = Math.min(a[1], b[1]);
  return lo <= hi ? [lo, hi] : null;
}

/** The one bounded piece a convex body can leave on a line, or null if nothing is left. */
function boundedPiece(pieces: readonly Range[], slab: Range): [number, number] | null {
  let best: Range | null = null;
  for (const piece of pieces) {
    const cut = overlap(piece, slab);
    if (!cut) continue;
    // Two rays survive only when the line runs through the apex of a cone, where both
    // nappes meet the slab; the longer piece is the one inside the solid.
    if (!best || cut[1] - cut[0] > best[1] - best[0]) best = cut;
  }
  if (!best) return null;
  const [enter, leave] = best;
  if (!Number.isFinite(enter) || !Number.isFinite(leave) || leave - enter <= 0) return null;
  return [enter, leave];
}

/** The axis of a cylinder or a cone: unit direction from the base, and the height. */
function solidAxis(solid: Solid): { origin: Vec; direction: Vec; height: number } | null {
  if (solid.kind === 'sphere') return null;
  const far = solid.kind === 'cylinder' ? solid.top : solid.apex;
  const span = sub(far, solid.base);
  const direction = unit(span);
  if (!direction) return null;
  return { origin: solid.base, direction, height: length(span) };
}

/** The piece of the line `from + t·direction` that lies inside the solid, or null. */
export function solidSpan(solid: Solid, from: Vec, direction: Vec): [number, number] | null {
  const reach = length(direction);
  if (reach < EPS || solid.radius <= EPS) return null;

  if (solid.kind === 'sphere') {
    const offset = sub(from, solid.center);
    const roots = realRoots(
      dot(direction, direction),
      2 * dot(offset, direction),
      dot(offset, offset) - solid.radius * solid.radius,
    );
    return roots.length < 2 || roots[1] - roots[0] <= 0 ? null : [roots[0], roots[1]];
  }

  const axis = solidAxis(solid);
  if (!axis || axis.height < EPS) return null;
  const slopeTol = EPS * reach;

  if (solid.kind === 'cylinder') {
    const offset = sub(from, axis.origin);
    const slab = slabRange(dot(offset, axis.direction), dot(direction, axis.direction), 0, axis.height, slopeTol);
    if (!slab) return null;
    // Inside the infinite tube the distance to the axis stays below the radius, and that
    // distance is measured on the components across the axis alone.
    const across = reject(offset, axis.direction);
    const step = reject(direction, axis.direction);
    const tube = nonNegativeRange(
      -dot(step, step),
      -2 * dot(across, step),
      solid.radius * solid.radius - dot(across, across),
    );
    return boundedPiece(tube, slab);
  }

  // The apex is the natural origin for a cone: the surface is the set of points whose
  // angle to the axis is fixed, and the equation of that angle is centred there.
  const toBase = scale(axis.direction, -1);
  const offset = sub(from, solid.apex);
  const taper = solid.radius / axis.height;
  const widen = 1 + taper * taper;
  const depth = dot(offset, toBase);
  const step = dot(direction, toBase);
  // Only the nappe that carries the base is the solid: `depth ≥ 0` throws away the mirror
  // nappe beyond the apex, which the equation of the angle cannot tell from this one.
  const slab = slabRange(depth, step, 0, axis.height, slopeTol);
  if (!slab) return null;
  const inside = nonNegativeRange(
    widen * step * step - dot(direction, direction),
    2 * (widen * depth * step - dot(offset, direction)),
    widen * depth * depth - dot(offset, offset),
  );
  return boundedPiece(inside, slab);
}

/**
 * Is the point `at` hidden behind this solid from this eye?
 *
 * The path from the eye is cut by the solid exactly on its span, so the question is
 * whether that span reaches the point. The far end keeps the small gap `visible.ts` uses:
 * a point on the near surface touches the solid only in itself and stays visible, and
 * without the gap ordinary rounding would let the surface hide the point lying on it.
 */
export function occludedBySolid(solid: Solid, eye: Eye, at: Vec): boolean {
  if (eye.kind === 'point') {
    const direction = sub(at, eye.at);
    if (length(direction) < EPS) return false;
    const span = solidSpan(solid, eye.at, direction);
    if (!span) return false;
    // t runs from the camera (0) to the point (1); what lies behind the camera is not on
    // the path, hence the clamp at zero.
    const enter = Math.max(span[0], 0);
    const leave = Math.min(span[1], 1 - 1e-7);
    return enter <= leave + EPS;
  }

  // For a parallel eye the viewer sits at infinity against the direction of view, so the
  // path arriving at the point is the whole ray t < 0 on the line at + t·direction.
  const direction = unit(eye.direction);
  if (!direction) return false;
  const span = solidSpan(solid, at, direction);
  if (!span) return false;
  return span[0] <= Math.min(span[1], -1e-7) + EPS;
}

/**
 * Точка **собственной** поверхности тела: видна она или закрыта этим же телом.
 *
 * Для шара общая проверка заслонения здесь вырождена: луч из глаза касается сферы ровно
 * в этой точке, и с какой стороны он прошёл, решает округление. При взгляде вдоль оси
 * экватора касательным становится сразу весь экватор — и он целиком объявлялся закрытым,
 * так что пунктир ложился поверх сплошного очерка, а сплошного не оставалось вовсе.
 *
 * Знак нормали отвечает на тот же вопрос точно: точка передней полусферы видна, задней —
 * закрыта, а там, где нормаль перпендикулярна взгляду, точка принадлежит силуэту и
 * считается видимой. Последнее не уступка допуску, а суть дела: силуэт — это очерк тела,
 * и рисуют его сплошной линией.
 *
 * У цилиндра и конуса своя поверхность так не вырождается — окружность основания лежит в
 * плоскости, а не на кривизне, — и для них остаётся общая проверка.
 */
export function hiddenOnOwnSurface(solid: Solid, eye: Eye, at: Vec): boolean {
  const toEye = eye.kind === 'point' ? sub(eye.at, at) : scale(unit(eye.direction) ?? [0, 0, 0], -1);
  const distance = length(toEye);
  if (distance < EPS) return false;
  const faces = ownSurfaceNormals(solid, at);
  if (faces.length === 0) return occludedBySolid(solid, eye, at);
  // Точка выпуклого тела видна, если к глазу повёрнута хоть одна поверхность, которой она
  // принадлежит. У точки окружности основания их две — само основание и бок, — и на ребре
  // между ними обычная проверка заслонения вырождается ровно так же, как на сфере.
  return !faces.some((normal) => {
    const outward = length(normal);
    return outward > EPS && dot(normal, toEye) / (outward * distance) > -1e-6;
  });
}

/**
 * Нормали поверхностей тела, которым принадлежит точка.
 *
 * У сферы одна. У точки окружности основания их две: плоскость основания и боковая
 * поверхность — она лежит на ребре между ними. Нормаль бока конуса наклонена к вершине:
 * `h·u + r·a` перпендикулярна образующей `h·a − r·u`.
 */
function ownSurfaceNormals(solid: Solid, at: Vec): Vec[] {
  if (solid.kind === 'sphere') return [sub(at, solid.center)];
  const axis = solidAxis(solid);
  if (!axis) return [];
  const offset = sub(at, axis.origin);
  const along = dot(offset, axis.direction);
  const radial = sub(offset, scale(axis.direction, along));
  const outward = unit(radial);
  // Проверяются только окружности оснований: боковую поверхность тела чертёж линиями
  // не покрывает, и вопроса о её видимости не возникает.
  if (!outward || Math.abs(length(radial) - solid.radius) > 1e-6 * Math.max(1, solid.radius)) return [];
  const lateral = solid.kind === 'cylinder'
    ? outward
    : add(scale(outward, axis.height), scale(axis.direction, solid.radius));
  if (Math.abs(along) < 1e-6 * Math.max(1, axis.height)) {
    return [scale(axis.direction, -1), lateral];
  }
  if (Math.abs(along - axis.height) < 1e-6 * Math.max(1, axis.height)) {
    return [axis.direction, lateral];
  }
  return [];
}

/** Circles that belong to the solid itself: two for a cylinder, one for a cone, none for a sphere. */
export function solidCircles(solid: Solid): SolidCircle[] {
  if (solid.radius <= EPS || solid.kind === 'sphere') return [];
  const axis = solidAxis(solid);
  if (!axis || axis.height < EPS) return [];
  const circles: SolidCircle[] = [
    { center: solid.base, normal: axis.direction, radius: solid.radius },
  ];
  if (solid.kind === 'cylinder') {
    circles.push({ center: solid.top, normal: axis.direction, radius: solid.radius });
  }
  return circles;
}

/**
 * Экватор шара — большая окружность в горизонтальной плоскости через его центр.
 *
 * Это не часть тела, а способ его изобразить. Очерк шара с любой стороны — круг, и один
 * очерк читается как плоский диск, всегда повёрнутый к зрителю: он и есть круг, спорить
 * тут не с чем. Объём даёт вторая линия, у которой есть направление: половина экватора
 * уходит за шар и приходит пунктиром, и по ней глаз видит сферу. Так шар рисуют в
 * учебнике, и ровно по этой причине.
 *
 * Плоскость выбрана горизонтальной: в координатной задаче z — высота, и экватор ложится
 * в ту же плоскость, что основание стоящего рядом цилиндра. Меридиан не добавляется —
 * его плоскость выбрать нечем, любая проходит через центр, и линия получилась бы
 * произвольной.
 *
 * Возвращает `null`, когда смотрят почти вдоль оси экватора. Проекция экватора — эллипс с
 * малой полуосью `r·|cos θ|`, где θ — угол между взглядом и нормалью его плоскости; при
 * `|cos θ| > 0,98` эллипс отличается от самого очерка меньше чем на два процента радиуса.
 * Такая линия ничего не добавляет, зато её дальняя половина — а с этой стороны за шар
 * уходит вся она — ложится пунктиром поверх сплошного очерка и читается как ошибка
 * рисования, а не как геометрия. Смотрящему сверху про шар всё уже сказал очерк.
 */
const EQUATOR_EDGE_ON = 0.98;

export function sphereEquator(solid: Solid, eye: Eye): SolidCircle | null {
  if (solid.kind !== 'sphere' || solid.radius <= EPS) return null;
  const view = eye.kind === 'point' ? unit(sub(solid.center, eye.at)) : unit(eye.direction);
  if (!view) return null;
  if (Math.abs(view[2]) > EQUATOR_EDGE_ON) return null;
  return { center: solid.center, normal: [0, 0, 1], radius: solid.radius };
}

/**
 * The outline that depends on where you look from.
 *
 * For a cylinder and a cone the outline is two straight generatrices. The normal along a
 * ruling never turns, so the whole ruling faces the eye edge-on at once, and the touching
 * rulings are found in the base plane: the two tangents drawn to the base circle from the
 * eye, projected into that plane through the apex. Writing that condition as `u·q = level`
 * covers both solids and both kinds of eye — a cylinder is a cone whose apex went to
 * infinity, and a parallel eye is the limit of a point eye receding along the view.
 */
export function solidSilhouette(solid: Solid, eye: Eye): { segments: [Vec, Vec][]; circles: SolidCircle[] } {
  const empty = { segments: [] as [Vec, Vec][], circles: [] as SolidCircle[] };
  if (solid.radius <= EPS) return empty;

  if (solid.kind === 'sphere') {
    if (eye.kind === 'parallel') {
      const direction = unit(eye.direction);
      if (!direction) return empty;
      return {
        segments: [],
        circles: [{ center: solid.center, normal: direction, radius: solid.radius }],
      };
    }
    const toEye = sub(eye.at, solid.center);
    const distance = length(toEye);
    // An eye inside or on the sphere sees no outline; the formulas below would give NaN.
    if (distance <= solid.radius + EPS) return empty;
    const normal = scale(toEye, 1 / distance);
    const radius = solid.radius;
    return {
      segments: [],
      circles: [{
        center: add(solid.center, scale(normal, (radius * radius) / distance)),
        normal,
        radius: (radius * Math.sqrt(distance * distance - radius * radius)) / distance,
      }],
    };
  }

  const axis = solidAxis(solid);
  if (!axis || axis.height < EPS) return empty;
  const far = solid.kind === 'cylinder' ? solid.top : solid.apex;

  let across: Vec;
  let level: number;
  if (eye.kind === 'point') {
    const toEye = sub(eye.at, solid.base);
    across = reject(toEye, axis.direction);
    level = solid.kind === 'cylinder'
      ? solid.radius
      : (solid.radius * (axis.height - dot(axis.direction, toEye))) / axis.height;
  } else {
    const view = unit(eye.direction);
    if (!view) return empty;
    // The eye lies against the view, so its in-plane offset points the other way; the
    // level is the same expression with the height of a receding eye divided out.
    across = scale(reject(view, axis.direction), -1);
    level = solid.kind === 'cylinder' ? 0 : (solid.radius * dot(axis.direction, view)) / axis.height;
  }

  const reach = length(across);
  // The eye is inside the solid, or inside the cone continued past its base, or exactly on
  // the surface: no two distinct tangents exist and the outline is a circle already listed.
  if (reach <= Math.abs(level) + EPS) return empty;
  const alongEye = scale(across, 1 / reach);
  const aside = cross(axis.direction, alongEye);
  const cosine = level / reach;
  const sine = Math.sqrt(Math.max(0, 1 - cosine * cosine));

  const segments: [Vec, Vec][] = [];
  for (const side of [1, -1]) {
    const touch = add(scale(alongEye, cosine), scale(aside, side * sine));
    const foot = add(solid.base, scale(touch, solid.radius));
    segments.push(solid.kind === 'cylinder' ? [foot, add(foot, scale(axis.direction, axis.height))] : [foot, far]);
  }
  return { segments, circles: [] };
}

/** Where the line crosses the plane of a circle — the boundary left when its shadow flattens. */
function planeCuts(circle: SolidCircle, normal: Vec, from: Vec, direction: Vec): number[] {
  const slope = dot(normal, direction);
  if (Math.abs(slope) < EPS) return [];
  return [dot(normal, sub(circle.center, from)) / slope];
}

/**
 * Where the line crosses the shadow of a circle.
 *
 * The shadow is the surface swept by the rays that graze the circle: a cone from a point
 * eye, a cylinder from a parallel one. Instead of building that surface, the point on the
 * line is sent back along its own ray into the plane of the circle and asked how far from
 * the centre it lands — a condition that stays quadratic in t, so two crossings at most.
 */
function circleShadowCuts(circle: SolidCircle, eye: Eye, from: Vec, direction: Vec): number[] {
  const normal = unit(circle.normal);
  if (!normal || circle.radius <= EPS) return [];
  const radius = circle.radius;

  if (eye.kind === 'parallel') {
    const view = unit(eye.direction);
    if (!view) return [];
    const slant = dot(normal, view);
    // Looking along the plane of the circle: the shadow collapses into that plane, and all
    // that is left of the boundary is the plane itself.
    if (Math.abs(slant) < EPS) return planeCuts(circle, normal, from, direction);
    const startDepth = dot(normal, sub(from, circle.center)) / slant;
    const stepDepth = dot(normal, direction) / slant;
    const startOffset = sub(sub(from, circle.center), scale(view, startDepth));
    const stepOffset = sub(direction, scale(view, stepDepth));
    return realRoots(
      dot(stepOffset, stepOffset),
      2 * dot(startOffset, stepOffset),
      dot(startOffset, startOffset) - radius * radius,
    );
  }

  const eyeDepth = dot(normal, sub(eye.at, circle.center));
  // The eye lies in the plane of the circle: its shadow is a flat wedge inside that plane.
  if (Math.abs(eyeDepth) < EPS) return planeCuts(circle, normal, from, direction);
  const toEye = sub(eye.at, circle.center);
  const startDepth = dot(normal, sub(from, eye.at));
  const stepDepth = dot(normal, direction);
  // Cleared of the division by depth, the landing point is affine in t and the condition
  // "landed on the circle" becomes an ordinary quadratic.
  const startOffset = sub(scale(toEye, startDepth), scale(sub(from, eye.at), eyeDepth));
  const stepOffset = sub(scale(toEye, stepDepth), scale(direction, eyeDepth));
  const squared = radius * radius;
  return realRoots(
    dot(stepOffset, stepOffset) - squared * stepDepth * stepDepth,
    2 * (dot(startOffset, stepOffset) - squared * startDepth * stepDepth),
    dot(startOffset, startOffset) - squared * startDepth * startDepth,
  );
}

/**
 * Parameters t at which `from + t·direction` may change from visible to hidden.
 *
 * A superset is deliberate. The caller classifies every interval by its midpoint and
 * merges neighbours that agree, exactly as `splitByVisibility()` does for polyhedra, so a
 * cut too many costs nothing while a cut missing would leave a span half dashed. The
 * boundary of the shadow of a round solid is made of the surface itself, the plane through
 * the eye and each silhouette generatrix, and the shadow cone of each circle — the base
 * circles, which bound the shadow whenever the eye sees a cap, and the silhouette circle
 * of a sphere.
 */
export function silhouetteCuts(solid: Solid, eye: Eye, from: Vec, direction: Vec): number[] {
  if (length(direction) < EPS) return [];
  const cuts: number[] = [];
  const keep = (t: number) => {
    if (Number.isFinite(t) && t > CUT_MARGIN && t < 1 - CUT_MARGIN) cuts.push(t);
  };

  const span = solidSpan(solid, from, direction);
  if (span) {
    keep(span[0]);
    keep(span[1]);
  }

  const outline = solidSilhouette(solid, eye);
  for (const [start, end] of outline.segments) {
    const along = sub(end, start);
    const toEye = eye.kind === 'point' ? sub(eye.at, start) : eye.direction;
    const normal = unit(cross(along, toEye));
    if (!normal) continue;
    const slope = dot(normal, direction);
    if (Math.abs(slope) < EPS) continue;
    keep(dot(normal, sub(start, from)) / slope);
  }
  for (const circle of [...solidCircles(solid), ...outline.circles]) {
    for (const t of circleShadowCuts(circle, eye, from, direction)) keep(t);
  }

  cuts.sort((a, b) => a - b);
  return cuts.filter((value, index) => index === 0 || value - cuts[index - 1] > 1e-12);
}
