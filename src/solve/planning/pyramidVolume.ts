import type { ClaimDemand } from './demandTypes';
import { bindSourceDeclarationPlanes } from '../rules/definitionBoxPrism';
import { requirePlaneTriple, planeTriple } from '../claim/planes';
/** Shared independent lateral-height volume construction for a square pyramid. */
import { radEq, radFromRat } from '../../math/rad';
import { rat } from '../../math/rational';
import { auxiliaryId, canonicalLine, compare, immutable, planeId } from '../claim/identity';
import type {
  Claim,
  Cycle,
  LineRef,
  PlaneRecord,
  PointDefinition,
  PointRecord,
  ProofSnapshot,
  RuleBinding,
  RuleId,
  Triple,
} from '../claim/types';
import { Plan, regular, length, volume, shape, type Pattern } from './demands';

export interface PyramidLateralWitnesses {
  readonly cycle: Cycle;
  readonly apex: string;
  readonly centre: string;
  readonly midpoint: string;
  readonly foot: string;
  readonly base: string;
  readonly axial: string;
  readonly lateral: string;
  /** Keep the volume tetrahedron on ABC when the registered base carrier uses another native triple. */
  readonly baseTriangle?: Triple;
}

/** One spine for both families; callers append their own final quantity. */
export function appendPyramidLateralVolumeSpine(plan: Plan, witnesses: PyramidLateralWitnesses): void {
  const { cycle: b, apex: s, centre: o, midpoint: n, foot: f, base, axial, lateral } = witnesses;
  const snapshot = plan.snapshot,
    tri = witnesses.baseTriangle ?? requirePlaneTriple(snapshot, base);
  plan.native(b);
  for (const p of [o, n, f]) plan.construct(p);
  const centre = { kind: 'polygon-centre' as const, point: o, cycle: b };
  plan.add({ kind: 'regular.centre', cycle: b, centre: o }, [regular(b), plan.division(o)]);
  plan.add({ kind: 'regular.radius', cycle: b, centre: o, vertex: b[0], sideMidpoint: n }, [
    regular(b),
    centre,
    plan.division(n),
    length([b[0], b[1]]),
  ]);
  if (snapshot.figure?.kind === 'regular-pyramid' && snapshot.figure.mode !== 'side-height') plan.pyramidAxis(b, s, o, base);
  else
    for (const kind of ['pyramid.height-direction', 'pyramid.stated-height'] as const)
      plan.add({ kind, apex: s, centre: o, base }, [centre]);
  plan.direction([s, o], [b[0], b[1]], base);
  plan.direction([s, o], [o, n], base);
  plan.perpendicular([b[0], b[1]], [s, o], [o, n], axial, o);
  plan.rightAltitude(o, s, n, f);
  plan.direction([b[0], b[1]], [o, f], axial);
  plan.direction([b[0], b[1]], [s, n], axial);
  plan.perpendicular([o, f], [b[0], b[1]], [s, n], lateral, n);
  plan.triangleAltitude(requirePlaneTriple(snapshot, lateral), s, n);
  // The supporting base triple is a right triangle of the square.
  const right = tri.find((p) => tri.filter((q) => q !== p).every((q) => (b.indexOf(q) - b.indexOf(p) + 4) % 2 === 1))!;
  plan.triangleRight(tri, right);
  plan.heightVolume(o, requirePlaneTriple(snapshot, lateral), lateral, f);
  const fixed = requirePlaneTriple(snapshot, lateral);
  plan.add({ kind: 'volume.affine-scale', fixed, a: b[0], b: b[2], point: o }, [
    plan.division(o),
    volume([...fixed, o]),
    ...fixed.map((p) => plan.membership(p, { kind: 'plane', plane: lateral })),
  ]);
}

/** A family-neutral recipe, structurally compatible with the angle preparation contract. */
export interface VolumeSpineRecipe {
  readonly id: string;
  readonly argument: 'volume';
  readonly auxiliaries: Readonly<Record<string, Omit<PointRecord, 'origin'> & { readonly origin: 'auxiliary' }>>;
  readonly planes: Readonly<Record<string, PlaneRecord>>;
  readonly witnesses: readonly string[];
  readonly ruleIds: readonly RuleId[];
  readonly demands: readonly {
    readonly binding: RuleBinding;
    readonly facts: readonly ClaimDemand[];
  }[];
}

const HALF = radFromRat(rat(1, 2));
const sameLine = (a: LineRef, b: LineRef) => a.every((point) => b.includes(point)) && new Set(a).size === 2;

/** Match the incidence proposers' undirected line convention, without changing construction or triangle order. */
function canonicalBinding(binding: RuleBinding): RuleBinding {
  switch (binding.kind) {
    case 'perpendicular.two-directions':
      return { ...binding, line: canonicalLine(binding.line), first: canonicalLine(binding.first), second: canonicalLine(binding.second) };
    case 'perpendicular.plane-direction':
      return { ...binding, normal: canonicalLine(binding.normal), line: canonicalLine(binding.line) };
    case 'incidence.line-in-plane':
    case 'incidence.point-on-contained-line':
      return { ...binding, line: canonicalLine(binding.line) };
    case 'incidence.definition':
    case 'incidence.affine':
      return binding.carrier.kind === 'line'
        ? { ...binding, carrier: { ...binding.carrier, line: canonicalLine(binding.carrier.line) } }
        : binding;
    default:
      return binding;
  }
}

function required<T>(value: T | undefined): T {
  if (value === undefined) throw new Error('Missing demanded binding field');
  return value;
}

/** Complete only this fixed spine's forms, including both undirected orientations. */
function complete(plan: Plan, binding: Pattern, facts: readonly Claim[]): readonly RuleBinding[] {
  switch (binding.kind) {
    case 'definition.regular-base':
      if (!binding.cycle) throw new Error('Missing demanded base cycle');
      return [
        bindSourceDeclarationPlanes(plan.snapshot, {
          kind: binding.kind,
          source: 'figure',
          cycle: binding.cycle,
          ...(binding.planes ? { planes: binding.planes } : {}),
        }),
      ];
    case 'construction.midpoint':
    case 'construction.division': {
      const point = binding.point,
        definition = point && plan.snapshot.points[point]?.definition;
      if (!point || !definition || (definition.kind !== 'midpoint' && definition.kind !== 'division'))
        throw new Error('Missing demanded division definition');
      return binding.kind === 'construction.midpoint'
        ? [{ kind: binding.kind, point, a: definition.a, b: definition.b }]
        : [{ kind: binding.kind, point, a: definition.a, b: definition.b, t: definition.kind === 'midpoint' ? HALF : definition.t }];
    }
    case 'perpendicular.two-directions': {
      const { line, plane, intersection } = binding;
      if (!line || !plane || !intersection) throw new Error('Missing perpendicular witnesses');
      const directions = facts
        .filter((claim): claim is Extract<Claim, { kind: 'orthogonal-directions' }> => claim.kind === 'orthogonal-directions')
        .map((claim) => (sameLine(claim.first, line) ? claim.second : sameLine(claim.second, line) ? claim.first : null));
      if (directions.length !== 2 || !directions[0] || !directions[1]) throw new Error('Missing two demanded directions');
      const [first, second] = directions as [LineRef, LineRef];
      return [
        { kind: binding.kind, line, plane, intersection, first, second },
        { kind: binding.kind, line, plane, intersection, first: second, second: first },
      ];
    }
    case 'metric.pythagoras': {
      const { at } = binding;
      if (!at) throw new Error('Missing right vertex');
      if (binding.a && binding.b) return [{ kind: binding.kind, at, a: binding.a, b: binding.b }];
      const orthogonal = facts.find(
        (claim): claim is Extract<Claim, { kind: 'orthogonal-directions' }> => claim.kind === 'orthogonal-directions',
      );
      const a = orthogonal?.first.find((point) => point !== at),
        b = orthogonal?.second.find((point) => point !== at);
      if (!a || !b || !orthogonal?.first.includes(at) || !orthogonal.second.includes(at)) throw new Error('Missing demanded legs');
      return [
        { kind: binding.kind, at, a, b },
        { kind: binding.kind, at, a: b, b: a },
      ];
    }
    case 'metric.right-triangle-altitude': {
      const { at, foot } = binding,
        definition = foot && plan.snapshot.points[foot]?.definition;
      if (!at || !foot || !definition || definition.kind !== 'foot-line' || definition.point !== at)
        throw new Error('Missing demanded altitude');
      const [a, b] = definition.line;
      return [
        { kind: binding.kind, at, foot, a, b },
        { kind: binding.kind, at, foot, a: b, b: a },
      ];
    }
    case 'source.admit':
      return [{ kind: binding.kind, source: required(binding.source) }];
    case 'construction.foot-line':
      return [{ kind: binding.kind, point: required(binding.point), line: required(binding.line), foot: required(binding.foot) }];
    case 'incidence.definition':
    case 'incidence.affine':
      return [{ kind: binding.kind, point: required(binding.point), carrier: required(binding.carrier) }];
    case 'incidence.point-on-contained-line':
      return [{ kind: binding.kind, point: required(binding.point), line: required(binding.line), plane: required(binding.plane) }];
    case 'incidence.line-in-plane':
      return [{ kind: binding.kind, line: required(binding.line), plane: required(binding.plane) }];
    case 'perpendicular.plane-direction':
      return [{ kind: binding.kind, normal: required(binding.normal), line: required(binding.line), plane: required(binding.plane) }];
    case 'regular.centre':
      return [
        {
          kind: binding.kind,
          cycle: required(binding.cycle),
          centre: required(binding.centre),
          ...(binding.medianMidpoint ? { medianMidpoint: binding.medianMidpoint } : {}),
        },
      ];
    case 'regular.radius':
      return [
        {
          kind: binding.kind,
          cycle: required(binding.cycle),
          centre: required(binding.centre),
          vertex: required(binding.vertex),
          ...(binding.sideMidpoint ? { sideMidpoint: binding.sideMidpoint } : {}),
        },
      ];
    case 'pyramid.height-direction':
    case 'pyramid.stated-height':
      return [{ kind: binding.kind, apex: required(binding.apex), centre: required(binding.centre), base: required(binding.base) }];
    case 'area.base-altitude':
      return [{ kind: binding.kind, triangle: required(binding.triangle), vertex: required(binding.vertex), foot: required(binding.foot) }];
    case 'area.right-triangle':
      return [{ kind: binding.kind, triangle: required(binding.triangle), rightVertex: required(binding.rightVertex) }];
    case 'volume.base-height': {
      const apex = required(binding.apex),
        base = required(binding.base);
      return [
        { kind: binding.kind, tetra: [apex, ...base], apex, base, basePlane: required(binding.basePlane), foot: required(binding.foot) },
      ];
    }
    case 'volume.affine-scale':
      return [
        {
          kind: binding.kind,
          fixed: required(binding.fixed),
          a: required(binding.a),
          b: required(binding.b),
          point: required(binding.point),
        },
      ];
    case 'distance.from-volume':
      return [{ kind: binding.kind, point: required(binding.point), plane: required(binding.plane), base: required(binding.base) }];
    default:
      throw new Error('Rule is outside the finite lateral volume spine');
  }
}

/** Native square-base altitude via an independent lateral volume, with no proof search or numeric metric source. */
export function pyramidBaseVolumeRecipe(base: ProofSnapshot, targetPlane: string): VolumeSpineRecipe | null {
  const figure = base.figure,
    target = base.planes[targetPlane];
  if (
    !figure ||
    figure.kind !== 'regular-pyramid' ||
    figure.mode !== 'side-height' ||
    figure.base.length !== 4 ||
    !target ||
    !('triple' in target) ||
    !base.planes[figure.basePlane] ||
    new Set(requirePlaneTriple(base, targetPlane)).size !== 3 ||
    !requirePlaneTriple(base, targetPlane).every((point) => figure.base.includes(point)) ||
    new Set([...figure.base, figure.apex]).size !== 5 ||
    ![...figure.base, figure.apex].every((point) => base.points[point]?.origin === 'given')
  )
    return null;
  const cycle = figure.base,
    apex = figure.apex;
  const auxiliaries: Record<string, Omit<PointRecord, 'origin'> & { origin: 'auxiliary' }> = {};
  const planes: Record<string, PlaneRecord> = {};
  const witnesses = new Set([...cycle, apex]);
  let conflict = false;
  const point = (definition: PointDefinition, preferredName: string): string => {
    const existing = Object.keys(base.points)
      .sort(compare)
      .find((id) => {
        const record = base.points[id],
          d = record.definition;
        if (record.origin !== 'given' || d.kind === 'fixed') return false;
        if (definition.kind === 'midpoint' && (d.kind === 'midpoint' || (d.kind === 'division' && radEq(d.t, HALF))))
          return sameLine([definition.a, definition.b], [d.a, d.b]);
        return auxiliaryId(definition) === auxiliaryId(d);
      });
    if (existing) {
      witnesses.add(existing);
      return existing;
    }
    const id = auxiliaryId(definition);
    if (base.points[id]) conflict = true;
    auxiliaries[id] = { origin: 'auxiliary', definition, preferredName };
    return id;
  };
  const carrier = (triple: Triple): string => {
    const matched = Object.keys(base.planes)
      .sort(compare)
      .find((id) => sameVertices(planeTriple(base, id) ?? [], triple));
    if (matched) {
      planes[matched] = base.planes[matched];
      return matched;
    }
    const id = planeId(triple),
      existing = base.planes[id];
    if (existing && !('triple' in existing && sameVertices(existing.triple, triple))) conflict = true;
    planes[id] = existing ?? { triple };
    return id;
  };
  const centre = point({ kind: 'midpoint', a: cycle[0], b: cycle[2] }, 'O');
  const midpoint = point({ kind: 'midpoint', a: cycle[0], b: cycle[1] }, 'M');
  const foot = point({ kind: 'foot-line', point: centre, line: [apex, midpoint] }, 'H');
  const supporting = figure.basePlane;
  const canonicalBase: Triple = [cycle[0], cycle[1], cycle[2]];
  const registeredBase = Object.keys(base.planes)
    .sort(compare)
    .find((id) => sameVertices(planeTriple(base, id) ?? [], canonicalBase));
  const baseTriangle = registeredBase ? requirePlaneTriple(base, registeredBase) : canonicalBase;
  if (!registeredBase) {
    // This extension sorts after the admitted base ID, so source reconstruction keeps the same base authority.
    const id = `${figure.basePlane}:volume-support`;
    if (base.planes[id]) conflict = true;
    planes[id] = { triple: baseTriangle };
  }
  const axial = carrier([apex, centre, midpoint]),
    lateral = carrier([apex, cycle[0], cycle[1]]);
  if (conflict) return null;
  const plan = new Plan({ ...base, points: { ...base.points, ...auxiliaries }, planes: { ...base.planes, ...planes } });
  appendPyramidLateralVolumeSpine(plan, { cycle, apex, centre, midpoint, foot, base: supporting, axial, lateral, baseTriangle });
  // The inverse affine volume retains the lateral area order, then appends the opposite corner.
  const distanceBase = [...requirePlaneTriple(plan.snapshot, lateral).filter((point) => point !== apex), cycle[2]] as unknown as Triple;
  plan.distanceVolume(apex, targetPlane, distanceBase);
  const wanted = new Set([...plan.demands.values()].flatMap((entries) => entries.flatMap((entry) => [...entry.facts])));
  for (const [source, record] of Object.entries(base.sources))
    if (wanted.has(shape(record.claim))) plan.add({ kind: 'source.admit', source });
  const demands = plan.requests.flatMap(({ binding, facts }) =>
    complete(plan, binding, facts).map((binding) => ({
      binding: canonicalBinding(binding),
      facts: facts.map((claim) => {
        if (!('value' in claim) || claim.kind === 'section-kind' || claim.kind === 'line-position' || claim.kind === 'polyhedron-kind')
          return claim;
        const { value: _value, ...demand } = claim;
        return demand;
      }),
    })),
  );
  return immutable({
    id: 'pyramid-square-lateral-volume',
    argument: 'volume',
    auxiliaries,
    planes,
    witnesses: [...witnesses].sort(compare),
    ruleIds: [...new Set(demands.map((demand) => demand.binding.kind))].sort(compare),
    demands,
  });
}
function sameVertices(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && new Set(a).size === a.length && a.every((point) => b.includes(point));
}
