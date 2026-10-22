import { figureCapabilities } from '../rules/figureCapabilities';
import { planPerpendicularSections } from './perpendicularSectionStrategies';
import { planHomotheticAngles } from './homotheticAngles';
import { planParallelAngles, planProjectionAngles } from './projectionStrategies';
import { recipeAlternatives } from '../planning/recipeAlternatives';
/** Finite source-role recipes; this module requests proofs and never executes them. */
import { resolvePoint } from '../claim/truth';
import { vEq } from '../../math/vec3';
import { planeTriple } from '../claim/planes';
import { RAD_ONE, RAD_ZERO, radEq } from '../../math/rad';
import { compare, immutable, stableKey } from '../claim/identity';
import type { Cycle, LineRef, RuleBinding } from '../claim/types';
import type { AnglePlanRecipe, AngleStrategyInput, ClaimDemand } from './types';
import { readsByTangent } from '../rules/angleMetric';
import { AngleMetricSpine, metricLine as line, lengthDemand as length, orthogonalDemand as orthogonal } from './metricDemands';
import { pyramidBaseVolumeRecipe } from '../planning/pyramidVolume';
import { appendBoxLateralVolume, BOX_VERTEX_BITS as BOX_BITS } from '../planning/pointPlaneRecipes';

const normal = (carrier: LineRef, plane: string): ClaimDemand => ({ kind: 'line-perp-plane', line: line(...carrier), plane });
const member = (point: string, plane: string): ClaimDemand => ({ kind: 'in-plane', point, plane });
const on = (point: string, carrier: LineRef): ClaimDemand => ({ kind: 'on-line', point, line: carrier });

function boxAxis(vertices: readonly string[], carrier: LineRef): number | null {
  const [a, b] = carrier.map((point) => BOX_BITS[vertices.indexOf(point)]);
  if (!a || !b) return null;
  const changed = a.map((bit, axis) => (bit !== b[axis] ? axis : -1)).filter((axis) => axis >= 0);
  return changed.length === 1 ? changed[0] : null;
}

/** Native parallel edges are conclusions of definition.box, not coordinate-selected directions. */
function boxRealization(plan: AngleMetricSpine, carrier: LineRef, at: string, far: string): ClaimDemand[] | null {
  const representative = line(at, far);
  if (stableKey(carrier) === stableKey(representative))
    return [at, far].every((point) => plan.membership(point, { kind: 'line', line: carrier })) ? [on(at, carrier), on(far, carrier)] : null;
  const figure = figureCapabilities(plan.base.figure);
  if (figure?.kind !== 'box') return null;
  const vertices = [...figure.bottom, ...figure.top],
    axis = boxAxis(vertices, carrier);
  return axis !== null && axis === boxAxis(vertices, representative)
    ? [{ kind: 'parallel-directions', first: carrier, second: representative }]
    : null;
}

function belongs(plan: AngleMetricSpine, point: string, vertices: readonly string[], active = new Set<string>()): boolean {
  if (vertices.includes(point)) return true;
  if (active.has(point)) return false;
  active.add(point);
  const d = plan.snapshot.points[point]?.definition;
  return (
    !!d &&
    (d.kind === 'midpoint' || d.kind === 'division') &&
    belongs(plan, d.a, vertices, new Set(active)) &&
    belongs(plan, d.b, vertices, new Set(active))
  );
}
function direction(plan: AngleMetricSpine, perpendicular: LineRef, carrier: LineRef, plane: string): boolean {
  if (!plan.contained(line(...carrier), plane)) return false;
  plan.add({ kind: 'perpendicular.plane-direction', normal: line(...perpendicular), line: line(...carrier), plane }, [
    normal(perpendicular, plane),
    { kind: 'line-in-plane', line: line(...carrier), plane },
  ]);
  return true;
}
function perpendicular(
  plan: AngleMetricSpine,
  carrier: LineRef,
  first: LineRef,
  second: LineRef,
  plane: string,
  intersection: string,
): boolean {
  if (
    !plan.orthogonal(carrier, first) ||
    !plan.orthogonal(carrier, second) ||
    !plan.contained(line(...first), plane) ||
    !plan.contained(line(...second), plane)
  )
    return false;
  for (const witness of [first, second]) if (!plan.membership(intersection, { kind: 'line', line: line(...witness) })) return false;
  for (const [a, b] of [
    [first, second],
    [second, first],
  ])
    plan.add({ kind: 'perpendicular.two-directions', line: line(...carrier), first: line(...a), second: line(...b), plane, intersection }, [
      orthogonal(carrier, a),
      orthogonal(carrier, b),
      { kind: 'line-in-plane', line: line(...a), plane },
      { kind: 'line-in-plane', line: line(...b), plane },
      on(intersection, line(...a)),
      on(intersection, line(...b)),
    ]);
  return true;
}

function boxVolume(input: AngleStrategyInput, at: string, far: string, plane: string): AnglePlanRecipe | null {
  const plan = new AngleMetricSpine(input.base),
    carrier = input.question.target.kind === 'line-plane' ? line(...input.question.target.line) : null;
  if (!carrier || !plan.ensureLength(at, far) || !appendBoxLateralVolume(plan, far, plane)) return null;
  const realized = boxRealization(plan, carrier, at, far);
  if (!realized || !plan.membership(at, { kind: 'plane', plane })) return null;
  const triple = planeTriple(plan.snapshot, plane);
  if (!triple) return null;
  const projected = plan.addAux({ kind: 'foot-plane', point: far, plane: triple });
  const position = resolvePoint(plan.snapshot, projected),
    origin = resolvePoint(plan.snapshot, at),
    end = resolvePoint(plan.snapshot, far);
  if (!position || !origin || !end) return null;
  const foot = !vEq(position, origin) && !vEq(position, end) ? projected : undefined;
  if (!foot) delete plan.auxiliaries[projected];
  plan.add({ kind: 'angle.line-plane-distance', line: carrier, plane, at, far, ...(foot ? { foot } : {}) }, [
    member(at, plane),
    ...realized,
    { kind: 'distance-sq', point: far, plane },
    length(at, far),
  ]);
  const recipe = plan.finish('line-plane.box-lateral-volume');
  return recipe ? immutable({ ...recipe, argument: 'volume' }) : null;
}

function pyramidVolume(input: AngleStrategyInput, geometry: AnglePlanRecipe): AnglePlanRecipe | null {
  if (input.question.target.kind !== 'line-plane') return null;
  const target = input.question.target,
    volume = pyramidBaseVolumeRecipe(input.base, target.plane);
  if (!volume) return null;
  const remove = new Set([
    'distance.perpendicular',
    'projection.foot-plane',
    'angle.line-plane-projection',
    'angle.line-plane-normal',
    'angle.lines',
    'angle.right-ratio',
    'angle.right-tangent',
  ]);
  const demands = [...geometry.demands.filter((demand) => !remove.has(demand.binding.kind)), ...volume.demands];
  const unique = new Map<string, { binding: RuleBinding; facts: ClaimDemand[] }>();
  for (const demand of demands) {
    const key = stableKey(demand.binding),
      old = unique.get(key);
    unique.set(key, {
      binding: demand.binding,
      facts: [...new Map([...(old?.facts ?? []), ...demand.facts].map((fact) => [stableKey(fact), fact])).values()],
    });
  }
  const auxiliaries = { ...geometry.auxiliaries, ...volume.auxiliaries };
  return immutable({
    id: 'line-plane.pyramid-lateral-volume',
    argument: 'volume',
    auxiliaries,
    planes: { ...geometry.planes, ...volume.planes },
    witnesses: [...new Set([...geometry.witnesses, ...volume.witnesses])],
    demands: [...unique.values()],
    ruleIds: [...new Set([...unique.values()].map((demand) => demand.binding.kind))],
  });
}

/** Native bases/faces and a native apex or one selected point on a normal edge. */
function nativeProjectionRecipes(input: AngleStrategyInput): readonly AnglePlanRecipe[] {
  const figure = figureCapabilities(input.base.figure);
  if (input.question.kind !== 'angle-line-plane' || input.route || !figure || !input.base.admission) return [];
  const { line: carrier, plane } = input.question.target,
    record = input.base.planes[plane];
  if (!record || !('triple' in record)) return [];
  const plan = new AngleMetricSpine(input.base);
  let vertices: readonly string[] = [],
    projectNative: (point: string) => string | null = () => null;
  if (figure.kind === 'box') {
    const native = [...figure.bottom, ...figure.top];
    for (const axis of [0, 1, 2])
      for (const bit of [0, 1]) {
        const face = native.filter((_point, i) => BOX_BITS[i][axis] === bit);
        if (!record.triple.every((point) => face.includes(point))) continue;
        vertices = face;
        projectNative = (point) => {
          const at = native.indexOf(point);
          if (at < 0) return null;
          const bits = BOX_BITS[at].map((value, i) => (i === axis ? bit : value));
          return native[BOX_BITS.findIndex((value) => value.every((v, i) => v === bits[i]))];
        };
      }
  } else if (figure.kind === 'regular-prism') {
    for (const [base, top] of [
      [figure.bottom, figure.top],
      [figure.top, figure.bottom],
    ] as const)
      if (record.triple.every((point) => base.includes(point))) {
        vertices = base;
        projectNative = (point) => (base.includes(point) ? point : top.includes(point) ? base[top.indexOf(point)] : null);
      }
  } else if (figure.kind === 'regular-pyramid' && record.triple.every((point) => figure.base.includes(point))) vertices = figure.base;
  else if (figure.kind === 'regular-tetrahedron' && record.triple.every((point) => figure.vertices.includes(point)))
    vertices = record.triple;
  if (!vertices.length) return [];
  const orientations = [carrier, [carrier[1], carrier[0]] as const].filter(([at]) => belongs(plan, at, vertices));
  if (!orientations.length) return [];
  const [at, far] = orientations.sort((a, b) => compare(stableKey(a), stableKey(b)))[0];
  if (!vertices.includes(at)) return [];
  let foot: string | null = null;
  if (figure.kind === 'regular-pyramid' || figure.kind === 'regular-tetrahedron') {
    const apex = figure.kind === 'regular-pyramid' ? figure.apex : figure.vertices.find((point) => !vertices.includes(point))!;
    if (far !== apex) return [];
    const cycle: Cycle = figure.kind === 'regular-pyramid' ? figure.base : vertices;
    foot = plan.radius(cycle, at);
    plan.add({ kind: 'pyramid.height-direction', apex, centre: foot, base: plane }, [{ kind: 'polygon-centre', point: foot, cycle }]);
    if (!direction(plan, [foot, far], [foot, at], plane)) return [];
    if (figure.kind === 'regular-pyramid') {
      if (!plan.ensureLength(at, far)) return [];
    } else {
      if (!plan.ensureLength(at, far)) return [];
      plan.add({ kind: 'metric.pythagoras-leg', at: foot, a: at, b: far }, [
        orthogonal([foot, at], [foot, far]),
        length(at, far),
        length(foot, at),
      ]);
    }
  } else {
    foot = projectNative(far);
    const d = plan.snapshot.points[far]?.definition;
    if (!foot && (d?.kind === 'midpoint' || d?.kind === 'division')) {
      const first = projectNative(d.a),
        second = projectNative(d.b),
        t = d.kind === 'midpoint' ? null : d.t;
      if (!first || first !== second || (t && ((d.a === first && radEq(t, RAD_ZERO)) || (d.b === first && radEq(t, RAD_ONE))))) return [];
      foot = first;
      const directions = vertices.filter((point) => point !== foot).slice(0, 2);
      if (!perpendicular(plan, [foot, far], [foot, directions[0]], [foot, directions[1]], plane, foot)) return [];
    }
    if (!foot || foot === far) return [];
    if (!plan.ensureLength(foot, far)) return [];
    if (at !== foot && (!plan.ensureLength(at, foot) || !direction(plan, [foot, far], [foot, at], plane) || !plan.ensureLength(at, far)))
      return [];
  }
  const canonical = line(...carrier),
    height = line(far, foot);
  if (
    !plan.membership(at, { kind: 'plane', plane }) ||
    !plan.membership(foot, { kind: 'plane', plane }) ||
    !plan.membership(at, { kind: 'line', line: canonical }) ||
    !plan.membership(far, { kind: 'line', line: canonical })
  )
    return [];
  const realized = [on(at, canonical), on(far, canonical)];
  plan.add({ kind: 'projection.foot-plane', point: far, plane, foot }, [member(foot, plane), normal(height, plane)]);
  plan.add({ kind: 'distance.perpendicular', point: far, plane, foot }, [member(foot, plane), normal(height, plane), length(far, foot)]);
  plan.add({ kind: 'angle.line-plane-distance', line: canonical, plane, at, far }, [
    member(at, plane),
    ...realized,
    { kind: 'distance-sq', point: far, plane },
    length(at, far),
  ]);
  if (at !== foot) {
    const [a, b] = line(far, foot);
    const metrics = [orthogonal([foot, at], [foot, far]), length(at, foot), length(far, foot), length(at, far)];
    // An angle the answer writes with arctg is read from the legs by its tangent.
    if (readsByTangent(plan.snapshot, at, a, b, foot))
      plan.add({ kind: 'angle.right-tangent', at, a, b, right: foot }, metrics.slice(0, 3));
    else plan.add({ kind: 'angle.right-ratio', at, a, b, right: foot }, metrics);
    plan.add({ kind: 'angle.line-plane-projection', line: canonical, plane, at, far, foot }, [
      member(at, plane),
      ...realized,
      { kind: 'foot-plane', point: far, plane, foot },
      { kind: 'angle', target: { kind: 'rays', at, first: far, second: foot } },
    ]);
    const [first, second] = line(at, foot);
    plan.add({ kind: 'angle.right-ratio', at: far, a: first, b: second, right: foot }, metrics);
    if (plan.membership(far, { kind: 'line', line: height }) && plan.membership(foot, { kind: 'line', line: height })) {
      const ray: ClaimDemand = { kind: 'angle', target: { kind: 'rays', at: far, first: at, second: foot } };
      for (const [a, b] of [
        [at, foot],
        [foot, at],
      ])
        plan.add({ kind: 'angle.lines', first: a === at ? canonical : height, second: a === at ? height : canonical, at: far, a, b }, [
          ...realized,
          on(far, height),
          on(foot, height),
          ray,
        ]);
      plan.add({ kind: 'angle.line-plane-normal', line: canonical, plane, normal: height }, [
        normal(height, plane),
        { kind: 'angle', target: { kind: 'lines', first: canonical, second: height } },
      ]);
    }
  } else
    plan.add({ kind: 'angle.line-plane-projection', line: canonical, plane, at, far, foot }, [
      member(at, plane),
      ...realized,
      { kind: 'foot-plane', point: far, plane, foot },
    ]);
  const recipe = plan.finish('line-plane.native-projection');
  if (!recipe) return [];
  const volume =
    figure.kind === 'box' ? boxVolume(input, at, far, plane) : figure.kind === 'regular-pyramid' ? pyramidVolume(input, recipe) : null;
  return input.context.method === 'volume' ? (volume ? [volume] : []) : [recipe, ...(volume ? [volume] : [])];
}

/** One finite native-edge representative, or the original native segment through the plane. */
function carriedBoxRecipes(input: AngleStrategyInput): readonly AnglePlanRecipe[] {
  const figure = figureCapabilities(input.base.figure);
  if (figure?.kind !== 'box' || input.question.target.kind !== 'line-plane') return [];
  const { plane } = input.question.target,
    carrier = line(...input.question.target.line),
    base = planeTriple(input.base, plane),
    vertices = [...figure.bottom, ...figure.top];
  if (!base || ![...carrier, ...base].every((point) => vertices.includes(point))) return [];
  const axis = boxAxis(vertices, carrier),
    representatives: LineRef[] = [carrier, [carrier[1], carrier[0]]];
  if (axis !== null)
    for (const at of vertices.filter((point) => base.includes(point))) {
      const bits = BOX_BITS[vertices.indexOf(at)];
      const far = vertices[BOX_BITS.findIndex((candidate) => candidate.every((bit, i) => bit === (i === axis ? 1 - bits[i] : bits[i])))];
      representatives.push([at, far]);
    }
  for (const [at, far] of representatives) {
    const plan = new AngleMetricSpine(input.base);
    if (!plan.membership(at, { kind: 'plane', plane })) continue;
    const realized = boxRealization(plan, carrier, at, far);
    if (!realized) continue;
    if (plan.membership(far, { kind: 'plane', plane })) {
      if (input.context.method === 'volume') return [];
      if (!plan.ensureLength(at, far)) continue;
      plan.add({ kind: 'distance.zero', point: far, plane }, [member(far, plane)]);
      plan.add({ kind: 'angle.line-plane-distance', line: carrier, plane, at, far }, [
        member(at, plane),
        ...realized,
        { kind: 'distance-sq', point: far, plane },
        length(at, far),
      ]);
      const recipe = plan.finish('line-plane.box-contained-direction');
      return recipe ? [recipe] : [];
    }
    const recipe = boxVolume(input, at, far, plane);
    if (recipe) return [recipe];
  }
  return [];
}

/** Capability is decided before the sole bounded competition; unsupported carriers stay outside. */
export function planLinePlane(input: AngleStrategyInput): readonly AnglePlanRecipe[] {
  if (input.question.kind !== 'angle-line-plane' || input.route || !figureCapabilities(input.base.figure) || !input.base.admission)
    return [];
  if (!planeTriple(input.base, input.question.target.plane)) return recipeAlternatives(planPerpendicularSections(input));
  // A face the figure projects onto natively keeps its own recipes; the constructed projection serves the other planes.
  const native = nativeProjectionRecipes(input);
  const found = [
    ...planPerpendicularSections(input),
    ...native,
    ...carriedBoxRecipes(input),
    ...(native.length ? [] : planProjectionAngles(input)),
    ...planHomotheticAngles(input, planLinePlane),
  ];
  // A parallel or contained line is read as zero only where no other recipe already answers it.
  return recipeAlternatives(found.length ? found : planParallelAngles(input));
}
