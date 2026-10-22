/**
 * A selected body that is a right prism or a pyramid is measured by its own base and height.
 *
 * The base area and the height are derived independently of the volume by the shared metric spine; the
 * exact hull only proposes which polygon is the base. Prisms need the translation of the base onto the
 * top, pyramids an apex whose perpendicular foot is a named point of the base plane.
 */
import { immutable } from '../claim/identity';
import { resolvePoint } from '../claim/truth';
import { planeTriple } from '../claim/planes';
import type { Cycle, LineRef, ProofSnapshot, Square, Tetra, Triple } from '../claim/types';
import { prismLateralFace } from '../rules/selectedBodies';
import { appendRegularArea } from '../solids/nativeAreas';
import { appendNativeTriangleArea } from '../measures/recipes';
import type { ClaimDemand } from '../planning/demandTypes';
import { MetricSpine, lengthDemand, metricLine } from '../planning/metricDemands';
import { figureCapabilities } from '../rules/figureCapabilities';
import { sectionNativeFaces } from '../rules/sectionIncidence';
import { vCross, vDot, vEq, vIsZero, vSub } from '../../math/vec3';
import { radEq, radFromRat, radIsZero } from '../../math/rad';
import { rat } from '../../math/rational';
import type { SelectedShape } from '../solids/selectedShape';
import type { PartConfiguration, PartQuestion, PartRecipe } from './types';

type Configuration = Extract<PartConfiguration, { family: 'selected-shape' }>;
const HALF = radFromRat(rat(1, 2));
type AreaMode = 'elementary' | 'sides';
type Goal = 'volume' | 'surface' | 'body';

const sameCycle = (a: Cycle, b: Cycle) => a.length === b.length && new Set([...a, ...b]).size === a.length && a.every((p) => b.includes(p));
/** Every start and direction of a cycle; the derivation may need a particular pair of consecutive sides. */
function orderings(base: Cycle, top: Cycle | undefined, snapshot: ProofSnapshot): readonly { base: Cycle; top?: Cycle }[] {
  const n = base.length;
  const result: { base: Cycle; top?: Cycle }[] = [];
  for (const reverse of [false, true])
    for (let shift = 0; shift < n; shift++) {
      const pick = (cycle: Cycle) => {
        const turned = reverse ? [...cycle].reverse() : cycle;
        return Array.from({ length: n }, (_, i) => turned[(i + shift) % n]);
      };
      result.push({ base: pick(base), top: top && pick(top) });
    }
  // A native face keeps its own order and starting vertex, so the printed plane and polygon agree.
  const figure = figureCapabilities(snapshot.figure);
  const native = figure ? sectionNativeFaces(figure) : [];
  const literal = (cycle: Cycle) => native.some((face) => face.length === cycle.length && face.every((p, i) => p === cycle[i]));
  return [...result].sort((a, b) => Number(literal(b.base)) - Number(literal(a.base)));
}

/** A triangle with a right angle takes its legs; any other triangle, and every triangle in sides mode, takes Heron. */
function triangleMode(s: MetricSpine, triangle: Triple, mode: AreaMode): AreaMode {
  if (mode === 'sides') return mode;
  const at = (id: string) => resolvePoint(s.base, id);
  const right = triangle.some((vertex, i) => {
    const [a, b] = [triangle[(i + 1) % 3], triangle[(i + 2) % 3]].map(at),
      v = at(vertex);
    return !!v && !!a && !!b && radIsZero(vDot(vSub(a, v), vSub(b, v)));
  });
  return right ? 'elementary' : 'sides';
}

function appendBaseArea(s: MetricSpine, cycle: Cycle, plane: string, mode: AreaMode): boolean {
  const figure = figureCapabilities(s.base.figure);
  // A regular native base keeps its regular-polygon area argument.
  if (mode === 'elementary' && figure?.kind === 'regular-prism' && [figure.bottom, figure.top].some((face) => sameCycle(face, cycle)))
    return appendRegularArea(
      s,
      [figure.bottom, figure.top].find((face) => sameCycle(face, cycle))!,
    );
  if (cycle.length === 3) {
    const triangle = cycle as Triple;
    if (!appendNativeTriangleArea(s, triangle, triangleMode(s, triangle, mode))) return false;
    s.add({ kind: 'area.triangle-polygon', cycle: triangle }, [{ kind: 'triangle-area-sq', triangle }]);
    return true;
  }
  if (mode !== 'elementary') return false;
  // The native face keeps its own vertex order in every binding; claims about it are order-independent.
  const face = figure && sectionNativeFaces(figure).find((candidate) => sameCycle(candidate, cycle));
  if (!face || face.length !== 4 || figure.kind !== 'box') return false;
  cycle = face;
  s.add({ kind: 'section.native-face', cycle, plane });
  s.add({ kind: 'section.shape', cycle, property: 'parallelogram' }, [
    { kind: 'convex-polygon', cycle },
    { kind: 'parallel-directions', first: metricLine(cycle[0], cycle[1]), second: metricLine(cycle[2], cycle[3]) },
    { kind: 'parallel-directions', first: metricLine(cycle[1], cycle[2]), second: metricLine(cycle[3], cycle[0]) },
  ]);
  s.add({ kind: 'section.shape', cycle, property: 'rectangle' }, [
    { kind: 'convex-polygon', cycle },
    { kind: 'shape', cycle, property: 'parallelogram' },
    { kind: 'orthogonal-directions', first: metricLine(cycle[0], cycle[3]), second: metricLine(cycle[0], cycle[1]) },
  ]);
  if (
    !s.orthogonal([cycle[0], cycle[3]], [cycle[0], cycle[1]]) ||
    !s.ensureLength(cycle[0], cycle[1]) ||
    !s.ensureLength(cycle[1], cycle[2])
  )
    return false;
  s.add({ kind: 'section.area-rectangle', cycle: cycle as Square }, [
    { kind: 'shape', cycle, property: 'rectangle' },
    lengthDemand(cycle[0], cycle[1]),
    lengthDemand(cycle[1], cycle[2]),
  ]);
  return true;
}

/**
 * A body name needs only a non-degenerate base, with no measure: a native face is convex, and a triangle on a native face
 * has three non-collinear corners. Any other triangle falls back to its positive area.
 */
function appendBaseNondegenerate(s: MetricSpine, cycle: Cycle, plane: string, mode: AreaMode): ClaimDemand | null {
  const figure = figureCapabilities(s.base.figure);
  const faces = figure ? sectionNativeFaces(figure) : [];
  if (cycle.length > 3) {
    const face = faces.find((candidate) => sameCycle(candidate, cycle));
    if (!face) return null;
    s.add({ kind: 'section.native-face', cycle: face, plane });
    return baseNondegenerate(cycle);
  }
  const face = faces.find((candidate) => cycle.every((point) => candidate.includes(point)));
  if (!face) return appendBaseArea(s, cycle, plane, mode) ? baseNondegenerate(cycle) : null;
  const triangle = face.filter((point) => cycle.includes(point)) as unknown as Triple;
  s.add({ kind: 'section.native-face', cycle: face, plane });
  s.add({ kind: 'section.noncollinear', triangle, cycle: face }, [{ kind: 'convex-polygon', cycle: face }]);
  return { kind: 'noncollinear', triangle };
}

/**
 * The plane of a base: the plane of a native face when every point lies in one, so that incidence and
 * perpendicularity are native facts; otherwise the plane through the first three points.
 */
function basePlane(s: MetricSpine, snapshot: ProofSnapshot, points: readonly string[]): string | null {
  const figure = figureCapabilities(snapshot.figure);
  const at = (id: string) => resolvePoint(snapshot, id);
  for (const face of figure ? sectionNativeFaces(figure) : []) {
    const origin = at(face[0]),
      a = at(face[1]),
      b = at(face[2]);
    if (!origin || !a || !b) continue;
    const normal = vCross(vSub(a, origin), vSub(b, origin));
    if (!points.every((id) => at(id) && radIsZero(vDot(vSub(at(id)!, origin), normal)))) continue;
    const plane = s.carrier([face[0], face[1], face[2]]);
    if (points.every((id) => s.membership(id, { kind: 'plane', plane }))) return plane;
  }
  return points.length >= 3 ? s.carrier([points[0], points[1], points[2]]) : null;
}

/** A segment on a native edge perpendicular to the plane of a native face is perpendicular to it by parallelism. */
function appendNormal(s: MetricSpine, apex: string, foot: string, plane: string): boolean {
  const figure = figureCapabilities(s.base.figure);
  if (figure?.kind !== 'box' && figure?.kind !== 'regular-prism') return false;
  const triple = planeTriple(s, plane);
  const faces = sectionNativeFaces(figure);
  const face = triple && faces.find((cycle) => (triple as readonly string[]).every((p) => cycle.includes(p)));
  if (!face) return false;
  // A box edge with exactly one end on the face is perpendicular to it; a prism is perpendicular to its bases only.
  const edges = [
    ...new Map(
      faces
        .flatMap((cycle) => cycle.map((p, i) => metricLine(p, cycle[(i + 1) % cycle.length])))
        .map((edge) => [edge.join(), edge] as const),
    ).values(),
  ];
  const bases = figure.kind === 'box' ? faces : [figure.bottom, figure.top];
  if (!bases.some((cycle) => sameCycle(cycle, face))) return false;
  const perpendicular = (edge: LineRef) => edge.filter((p) => face.includes(p)).length === 1;
  const here = metricLine(apex, foot);
  const edge = edges.find((candidate) => perpendicular(candidate) && s.onLine(apex, candidate) && s.onLine(foot, candidate));
  if (!edge) return false;
  const native = metricLine(...edge);
  if (here[0] === native[0] && here[1] === native[1]) return true;
  if (!s.parallelOnLine(here, native)) return false;
  s.add({ kind: 'perpendicular.parallel-normal', line: here, normal: native, plane }, [
    { kind: 'parallel-directions', first: here, second: native },
    { kind: 'line-perp-plane', line: native, plane },
  ]);
  return true;
}

/** The layer point next to a native vertex, with the lateral edge and the matching vertex of the other native ring. */
function lateralEnds(s: MetricSpine, native: string, layer: string): LineRef | null {
  const d = s.division(layer);
  return d && (d.a === native || d.b === native) ? [native, d.a === native ? d.b : d.a] : null;
}

/** Equal sides of the base and of its translate: native by definition, a parallel layer by Thales transfer. */
function appendTranslatedSides(s: MetricSpine, base: Cycle, top: Cycle): boolean {
  const figure = figureCapabilities(s.base.figure);
  if (!figure) return false;
  const faces = sectionNativeFaces(figure);
  const native = new Set(faces.flat());
  // The native definition translates the edges of a face, never its diagonals.
  const edge = (a: string, b: string) =>
    faces.some((face) =>
      face.some((p, at) => (p === a && face[(at + 1) % face.length] === b) || (p === b && face[(at + 1) % face.length] === a)),
    );
  for (let i = 0; i + 1 < base.length; i++) {
    const [b0, b1, t0, t1] = [base[i], base[i + 1], top[i], top[i + 1]];
    if ([b0, b1, t0, t1].every((p) => native.has(p))) {
      if (edge(b0, b1) && edge(t0, t1)) continue;
      return false;
    }
    // Exactly one ring is native; the other consists of points dividing the lateral edges in one ratio.
    const nativeRing =
      native.has(b0) && native.has(b1) ? ([b0, b1] as const) : native.has(t0) && native.has(t1) ? ([t0, t1] as const) : null;
    const layer = nativeRing === null ? null : nativeRing[0] === b0 ? ([t0, t1] as const) : ([b0, b1] as const);
    if (!nativeRing || !layer) return false;
    const first = lateralEnds(s, nativeRing[0], layer[0]),
      second = lateralEnds(s, nativeRing[1], layer[1]);
    if (!first || !second || !layer.every((p) => s.construct(p))) return false;
    const [h, m] = layer;
    const facts: ClaimDemand[] = [{ kind: 'equal-directed-segments', first, second }, s.division(h)!, s.division(m)!];
    const midpoint = radEq(s.division(h)!.t, HALF);
    const binding = {
      a: first[0],
      b: first[1],
      p: second[0],
      q: second[1],
      h,
      m,
    };
    s.add(
      midpoint
        ? { kind: 'parallel.midpoint-transfer' as const, ...binding }
        : { kind: 'section.parallel-division-transfer' as const, ...binding },
      facts,
    );
  }
  return true;
}

/** Convexity of a longer base, or positive area of a triangle: the base is a strictly convex polygon. */
const baseNondegenerate = (base: Cycle): ClaimDemand =>
  base.length > 3 ? { kind: 'convex-polygon', cycle: base } : { kind: 'polygon-area-sq', cycle: base };

function prismRecipe(
  snapshot: ProofSnapshot,
  vertices: readonly string[],
  shape: Extract<SelectedShape, { family: 'prism' }>,
  mode: AreaMode,
  order: number,
  goal: Goal,
): PartRecipe | null {
  const surface = goal === 'surface';
  for (const { base, top } of orderings(shape.base, shape.top, snapshot)) {
    const s = new MetricSpine(snapshot);
    if (![...base, ...top!].every((p) => s.construct(p))) continue;
    const plane = basePlane(s, snapshot, base);
    if (!plane || !base.every((p) => s.membership(p, { kind: 'plane', plane }))) continue;
    const apex = top![0],
      foot = base[0];
    const nondegenerate =
      goal === 'body'
        ? appendBaseNondegenerate(s, base, plane, mode)
        : appendBaseArea(s, base, plane, mode)
          ? baseNondegenerate(base)
          : null;
    if (!nondegenerate || !appendTranslatedSides(s, base, top!)) continue;
    if (!appendNormal(s, apex, foot, plane) || (goal !== 'body' && !s.ensureLength(apex, foot))) continue;
    s.add({ kind: 'body.prism', base, top: top!, basePlane: plane }, [
      nondegenerate,
      ...base
        .slice(0, -1)
        .map((p, i): ClaimDemand => ({ kind: 'equal-directed-segments', first: [p, base[i + 1]], second: [top![i], top![i + 1]] })),
      ...base.map((point): ClaimDemand => ({ kind: 'in-plane', point, plane })),
      { kind: 'line-perp-plane', line: metricLine(apex, foot), plane },
    ]);
    if (goal === 'body') {
      // The certificate is the answer: the body is a right prism over this base.
    } else if (surface) {
      if (base.length > 7 || !base.every((p, i) => s.ensureLength(p, base[(i + 1) % base.length]))) continue;
      const faces = [base, top!, ...base.map((_, at) => prismLateralFace(base, top!, at))];
      s.add({ kind: 'area.prism-faces', base, top: top! }, [
        { kind: 'prism-body', base, top: top! },
        { kind: 'polygon-area-sq', cycle: base },
        ...base.map((p, i) => lengthDemand(p, base[(i + 1) % base.length])),
        lengthDemand(foot, apex),
      ]);
      s.add({ kind: 'solid.surface-sum', vertices: [...vertices], faces }, [
        { kind: 'prism-body', base, top: top! },
        ...faces.map((cycle): ClaimDemand => ({ kind: 'polygon-area-sq', cycle })),
      ]);
    } else
      s.add({ kind: 'solid.prism-volume', vertices: [...vertices], base, top: top!, basePlane: plane, apex, foot }, [
        { kind: 'polygon-area-sq', cycle: base },
        { kind: 'prism-body', base, top: top! },
        ...base.map((point): ClaimDemand => ({ kind: 'in-plane', point, plane })),
        { kind: 'line-perp-plane', line: metricLine(apex, foot), plane },
        lengthDemand(apex, foot),
      ]);
    const recipe = s.finish(`parts:selected-prism${goal === 'volume' ? '' : `-${goal}`}:${order}:${mode}`);
    if (recipe) return { ...recipe, argument: 'selected-prism' };
  }
  return null;
}

function pyramidRecipe(
  snapshot: ProofSnapshot,
  vertices: readonly string[],
  shape: Extract<SelectedShape, { family: 'pyramid' }>,
  mode: AreaMode,
  order: number,
  goal: Goal,
): PartRecipe | null {
  const surface = goal === 'surface';
  const at = (id: string) => resolvePoint(snapshot, id);
  const apexAt = at(shape.apex),
    origin = at(shape.base[0]),
    e1 = origin && at(shape.base[1]),
    e2 = origin && at(shape.base[2]);
  if (!apexAt || !origin || !e1 || !e2) return null;
  const normal = vCross(vSub(e1, origin), vSub(e2, origin));
  // The foot is a named point of the base plane directly below the apex.
  const feet = Object.keys(snapshot.points)
    .filter((id) => id !== shape.apex)
    .filter((id) => {
      const p = at(id);
      if (!p) return false;
      const offset = vSub(apexAt, p);
      return !vEq(apexAt, p) && radIsZero(vDot(vSub(p, origin), normal)) && vIsZero(vCross(offset, normal));
    })
    .sort((a, b) => (shape.base.includes(a) === shape.base.includes(b) ? a.localeCompare(b) : shape.base.includes(a) ? -1 : 1));
  for (const foot of feet)
    for (const { base } of orderings(shape.base, undefined, snapshot)) {
      const s = new MetricSpine(snapshot);
      if (![...base, shape.apex, foot].every((p) => s.construct(p))) continue;
      const plane = basePlane(s, snapshot, [...base, foot]);
      if (!plane || ![...base, foot].every((p) => s.membership(p, { kind: 'plane', plane }))) continue;
      const nondegenerate =
        goal === 'body'
          ? appendBaseNondegenerate(s, base, plane, mode)
          : appendBaseArea(s, base, plane, mode)
            ? baseNondegenerate(base)
            : null;
      if (!nondegenerate) continue;
      if (!appendNormal(s, shape.apex, foot, plane) || (goal !== 'body' && !s.ensureLength(shape.apex, foot))) continue;
      const inBase = [...new Set([...base, foot])].map((point): ClaimDemand => ({ kind: 'in-plane', point, plane }));
      s.add({ kind: 'body.pyramid', base, apex: shape.apex, foot, basePlane: plane }, [
        nondegenerate,
        ...inBase,
        { kind: 'line-perp-plane', line: metricLine(shape.apex, foot), plane },
      ]);
      if (goal === 'body') {
        // The certificate is the answer: the body is a pyramid over this base.
      } else if (surface) {
        if (base.length > 7) continue;
        const sides = base.map((id, at): Triple => [shape.apex, id, base[(at + 1) % base.length]]);
        if (!sides.every((triangle) => appendNativeTriangleArea(s, triangle, triangleMode(s, triangle, mode)))) continue;
        sides.forEach((triangle) => s.add({ kind: 'area.triangle-polygon', cycle: triangle }, [{ kind: 'triangle-area-sq', triangle }]));
        s.add({ kind: 'solid.surface-sum', vertices: [...vertices], faces: [base, ...sides] }, [
          { kind: 'pyramid-body', base, apex: shape.apex },
          ...[base, ...sides].map((cycle): ClaimDemand => ({ kind: 'polygon-area-sq', cycle })),
        ]);
      } else
        s.add({ kind: 'solid.pyramid-volume', vertices: [...vertices], base, basePlane: plane, apex: shape.apex, foot }, [
          { kind: 'polygon-area-sq', cycle: base },
          { kind: 'pyramid-body', base, apex: shape.apex },
          ...inBase,
          { kind: 'line-perp-plane', line: metricLine(shape.apex, foot), plane },
          lengthDemand(shape.apex, foot),
        ]);
      const recipe = s.finish(`parts:selected-pyramid${goal === 'volume' ? '' : `-${goal}`}:${order}:${mode}`);
      if (recipe) return { ...recipe, argument: 'selected-pyramid' };
    }
  return null;
}

/** Six equal edges: each is measured by the shared metric spine, and the rule compares them. */
function regularTetrahedronRecipe(snapshot: ProofSnapshot, vertices: readonly string[]): PartRecipe | null {
  if (vertices.length !== 4) return null;
  const s = new MetricSpine(snapshot);
  if (!vertices.every((p) => s.construct(p))) return null;
  const edges = vertices.flatMap((a, at) => vertices.slice(at + 1).map((b): LineRef => metricLine(a, b)));
  if (!edges.every(([a, b]) => s.ensureLength(a, b))) return null;
  s.add(
    { kind: 'body.regular-tetrahedron', vertices: [...vertices].sort() as unknown as Tetra },
    edges.map(([a, b]) => lengthDemand(a, b)),
  );
  const recipe = s.finish('parts:selected-regular-tetrahedron');
  return recipe ? { ...recipe, argument: 'selected-tetrahedron' } : null;
}

export function planSelectedShapes(snapshot: ProofSnapshot, config: Configuration, question: PartQuestion): readonly PartRecipe[] {
  if (question.kind === 'polyhedron-kind' && question.named.family === 'regular-tetrahedron') {
    const recipe = regularTetrahedronRecipe(snapshot, config.whole.vertices);
    return recipe ? immutable([recipe]) : [];
  }
  const recipes: PartRecipe[] = [];
  const vertices = config.whole.vertices,
    goal: Goal = question.kind === 'polyhedron-kind' ? 'body' : question.kind === 'solid-surface-area' ? 'surface' : 'volume';
  config.shapes.forEach((shape, order) => {
    // A name is the claim of exactly one shape: the family and corner count the exact classification decided.
    if (question.kind === 'polyhedron-kind' && (shape.family !== question.named.family || shape.base.length !== question.named.n)) return;
    // Heron on every face is the fallback of the legs-first argument, never a rival to it.
    for (const mode of ['elementary', 'sides'] as const) {
      const recipe =
        shape.family === 'prism'
          ? prismRecipe(snapshot, vertices, shape, mode, order, goal)
          : pyramidRecipe(snapshot, vertices, shape, mode, order, goal);
      if (recipe) {
        recipes.push(recipe);
        break;
      }
    }
  });
  return immutable(recipes);
}
