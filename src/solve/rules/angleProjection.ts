import type { IncrementalGeometryView, IncrementalGeometryCursor } from './incrementalGeometry';
import { incrementalAngleRoots } from './incrementalAngles';
import { incrementalPerpendicular } from './perpendicularInverse';
import { auxiliaryId, factKey, stableKey } from '../claim/identity';
import type { AngleValue, Claim, LineRef, RuleView } from '../claim/types';
import { RAD_ONE, RAD_ZERO, radDiv, radIsZero, radSign, radSub } from '../../math/rad';
import { boundPremises, direction, findClaim, line, makeRule, orthogonal, planeNormal, result, sameLine } from './pilotIncidence';
import { parallelRelation } from './parallelTransport';

type Of<K extends Claim['kind']> = Extract<Claim, { kind: K }>;
const lineKey = (value: LineRef) => stableKey(line(...value));
const member = (point: string, plane: string): Claim => ({ kind: 'in-plane', point, plane });
const contained = (carrier: LineRef, plane: string): Claim => ({ kind: 'line-in-plane', line: carrier, plane });
const on = (point: string, carrier: LineRef): Claim => ({ kind: 'on-line', point, line: carrier });
const normal = (carrier: LineRef, plane: string): Claim => ({ kind: 'line-perp-plane', line: carrier, plane });
const angle = (carrier: LineRef, plane: string, value: AngleValue): Claim => ({
  kind: 'angle',
  target: { kind: 'line-plane', line: carrier, plane },
  value,
});

/** Membership or a proved direction transfer realizes the requested carrier, never coordinates. */
function realization(facts: readonly Claim[], carrier: LineRef, at: string, far: string): readonly Claim[] | null {
  const memberships = [on(at, carrier), on(far, carrier)];
  if (sameLine(carrier, [at, far]) || memberships.every((expected) => facts.some((claim) => factKey(claim) === factKey(expected))))
    return memberships;
  const parallel = parallelRelation(facts, carrier, [at, far]);
  return parallel ? [parallel] : null;
}

/** Index only established carriers and direction relations; each scanned fact is charged. */
function index(view: RuleView) {
  const facts: Claim[] = [],
    members = new Map<string, string[]>(),
    pointsOn = new Map<string, Set<string>>();
  const carriers = new Map<string, LineRef>(),
    relations: Of<'parallel-directions' | 'equal-directed-segments'>[] = [];
  for (const { claim } of view.facts) {
    if (!view.spend()) return null;
    facts.push(claim);
    if (claim.kind === 'in-plane') members.set(claim.plane, [...(members.get(claim.plane) ?? []), claim.point]);
    if (claim.kind === 'on-line') {
      const key = lineKey(claim.line),
        points = pointsOn.get(key) ?? new Set<string>();
      points.add(claim.point);
      pointsOn.set(key, points);
      carriers.set(key, line(...claim.line));
    }
    if (claim.kind === 'parallel-directions' || claim.kind === 'equal-directed-segments') relations.push(claim);
  }
  const realized = (at: string, far: string): readonly LineRef[] | null => {
    const values = new Map<string, LineRef>();
    for (const [key, points] of pointsOn) {
      if (!view.spend()) return null;
      if (points.has(at) && points.has(far)) values.set(key, carriers.get(key)!);
    }
    for (const relation of relations) {
      if (!view.spend()) return null;
      if (sameLine(relation.first, [at, far])) values.set(lineKey(relation.second), line(...relation.second));
      if (sameLine(relation.second, [at, far])) values.set(lineKey(relation.first), line(...relation.first));
    }
    return [...values.values()];
  };
  return { facts, members, realized };
}

export const perpendicularPlanes = makeRule({
  id: 'perpendicular.planes',
  theorem: {
    inverse: incrementalPerpendicular,
    backwardEarly: true,
    outputKinds: ['planes-perpendicular'],
    reads: ['line-in-plane', 'line-perp-plane'],
    outputs: (binding) => {
      return [{ kind: 'planes-perpendicular', first: binding.first, second: binding.second }];
    },
    dependencies: (binding) => ({ points: [...binding.line], planes: [binding.first, binding.second] }),
  },
  family: 'stereometry',
  chapter: 'perpendicularity',
  cost: 1,
  bound: {
    domain: ({ snapshot }, { first, second, line: carrier }) =>
      first !== second && !!direction(snapshot, carrier) && !!planeNormal(snapshot, first) && !!planeNormal(snapshot, second),
    *select(view, { first, second, line: carrier }) {
      const premises = boundPremises(view, [contained(carrier, first), normal(carrier, second)]);
      if (premises) yield premises;
    },
  },
  *bindings(view) {
    const containedByLine = new Map<string, Of<'line-in-plane'>[]>(),
      normals: Of<'line-perp-plane'>[] = [];
    for (const { claim } of view.facts) {
      if (!view.spend()) return;
      if (claim.kind === 'line-in-plane') {
        const key = lineKey(claim.line);
        containedByLine.set(key, [...(containedByLine.get(key) ?? []), claim]);
      }
      if (claim.kind === 'line-perp-plane') normals.push(claim);
    }
    for (const perpendicular of normals)
      for (const carrier of containedByLine.get(lineKey(perpendicular.line)) ?? []) {
        if (!view.spend()) return;
        yield { kind: 'perpendicular.planes', first: carrier.plane, second: perpendicular.plane, line: line(...perpendicular.line) };
      }
  },
  hypotheses(snapshot, binding) {
    return binding.first !== binding.second &&
      direction(snapshot, binding.line) &&
      planeNormal(snapshot, binding.first) &&
      planeNormal(snapshot, binding.second)
      ? [contained(binding.line, binding.first), normal(binding.line, binding.second)]
      : null;
  },
  conclude: (_snapshot, { first, second }) => result({ kind: 'planes-perpendicular', first, second }),
});

export const perpendicularPlaneSection = makeRule({
  id: 'perpendicular.plane-section',
  theorem: { inverse: incrementalPerpendicular, backwardEarly: true, outputKinds: ['line-perp-plane'] },
  family: 'stereometry',
  chapter: 'perpendicularity',
  cost: 1,
  bound: {
    domain(view, { first, second, edge, line: carrier }) {
      const { snapshot } = view;
      return (
        first !== second &&
        !!direction(snapshot, edge) &&
        !!direction(snapshot, carrier) &&
        !!planeNormal(snapshot, first) &&
        !!planeNormal(snapshot, second)
      );
    },
    *select(view, { first, second, edge, line: carrier, at }) {
      const premises = boundPremises(view, [
        { kind: 'planes-perpendicular', first, second },
        contained(edge, first),
        contained(edge, second),
        contained(carrier, first),
        orthogonal(carrier, edge),
        on(at, edge),
        on(at, carrier),
      ]);
      if (premises) yield premises;
    },
  },
  *bindings(view) {
    const data = index(view);
    if (!data) return;
    const inPlanes = new Map<string, LineRef[]>(),
      planesOf = new Map<string, Set<string>>(),
      orthogonals: Of<'orthogonal-directions'>[] = [];
    for (const claim of data.facts) {
      if (!view.spend()) return;
      if (claim.kind === 'line-in-plane') {
        inPlanes.set(claim.plane, [...(inPlanes.get(claim.plane) ?? []), claim.line]);
        const key = lineKey(claim.line),
          planes = planesOf.get(key) ?? new Set<string>();
        planes.add(claim.plane);
        planesOf.set(key, planes);
      }
      if (claim.kind === 'orthogonal-directions') orthogonals.push(claim);
    }
    for (const claim of data.facts)
      if (claim.kind === 'planes-perpendicular')
        for (const [first, second] of [
          [claim.first, claim.second],
          [claim.second, claim.first],
        ] as const)
          for (const edge of inPlanes.get(first) ?? []) {
            if (!view.spend()) return;
            if (!planesOf.get(lineKey(edge))?.has(second)) continue;
            for (const perpendicular of orthogonals) {
              if (!view.spend()) return;
              const carrier = sameLine(perpendicular.first, edge)
                ? perpendicular.second
                : sameLine(perpendicular.second, edge)
                  ? perpendicular.first
                  : null;
              if (!carrier || !planesOf.get(lineKey(carrier))?.has(first)) continue;
              for (const at of data.members.get(first) ?? []) {
                if (!view.spend()) return;
                if (
                  data.facts.some((fact) => fact.kind === 'on-line' && fact.point === at && sameLine(fact.line, edge)) &&
                  data.facts.some((fact) => fact.kind === 'on-line' && fact.point === at && sameLine(fact.line, carrier))
                )
                  yield { kind: 'perpendicular.plane-section', first, second, edge: line(...edge), line: line(...carrier), at };
              }
            }
          }
  },
  hypotheses(snapshot, { first, second, edge, line: carrier, at }) {
    return first !== second &&
      direction(snapshot, edge) &&
      direction(snapshot, carrier) &&
      planeNormal(snapshot, first) &&
      planeNormal(snapshot, second)
      ? [
          { kind: 'planes-perpendicular', first, second },
          contained(edge, first),
          contained(edge, second),
          contained(carrier, first),
          orthogonal(carrier, edge),
          on(at, edge),
          on(at, carrier),
        ]
      : null;
  },
  conclude: (_snapshot, { line: carrier, second }) => result(normal(carrier, second)),
});

export const perpendicularThree = makeRule({
  id: 'perpendicular.three',
  family: 'stereometry',
  chapter: 'perpendicularity',
  cost: 1,
  bound: {
    domain: ({ snapshot }, { point, projection, foot, plane, line: carrier }) =>
      !!direction(snapshot, carrier) &&
      !!direction(snapshot, [point, projection]) &&
      !!direction(snapshot, [point, foot]) &&
      !!planeNormal(snapshot, plane),
    *select(view, { point, projection, foot, plane, line: carrier }) {
      const premises = boundPremises(view, [
        { kind: 'foot-plane', point, plane, foot: projection },
        member(projection, plane),
        contained(carrier, plane),
        { kind: 'foot-line', point: projection, line: carrier, foot },
      ]);
      if (premises) yield premises;
    },
  },
  *bindings(view) {
    const feet = new Map<string, Of<'foot-line'>[]>(),
      projections: Of<'foot-plane'>[] = [];
    for (const { claim } of view.facts) {
      if (!view.spend()) return;
      if (claim.kind === 'foot-line') feet.set(claim.point, [...(feet.get(claim.point) ?? []), claim]);
      if (claim.kind === 'foot-plane') projections.push(claim);
    }
    for (const projection of projections)
      for (const foot of feet.get(projection.foot) ?? []) {
        if (!view.spend()) return;
        yield {
          kind: 'perpendicular.three',
          point: projection.point,
          projection: projection.foot,
          foot: foot.foot,
          plane: projection.plane,
          line: line(...foot.line),
        };
      }
  },
  hypotheses(snapshot, { point, projection, foot, plane, line: carrier }) {
    return direction(snapshot, carrier) &&
      direction(snapshot, [point, projection]) &&
      direction(snapshot, [point, foot]) &&
      planeNormal(snapshot, plane)
      ? [
          { kind: 'foot-plane', point, plane, foot: projection },
          member(projection, plane),
          contained(carrier, plane),
          { kind: 'foot-line', point: projection, line: carrier, foot },
        ]
      : null;
  },
  conclude: (_snapshot, { point, foot, line: carrier }) =>
    result({ kind: 'foot-line', point, line: carrier, foot }, orthogonal([point, foot], carrier)),
});

export const angleLinePlaneProjection = makeRule({
  id: 'angle.line-plane-projection',
  theorem: {
    inverse: incrementalAngleRoots,
    outputs: (binding) => {
      return [{ kind: 'angle', target: { kind: 'line-plane', line: binding.line, plane: binding.plane } }];
    },
    dependencies: (binding) => ({ points: [...binding.line, binding.at, binding.far, binding.foot], planes: [binding.plane] }),
  },
  family: 'stereometry',
  chapter: 'perpendicularity',
  cost: 1,
  print: 'step',
  *bindings(view) {
    const data = index(view);
    if (!data) return;
    const feet = new Map<string, Of<'foot-plane'>>();
    for (const claim of data.facts) if (claim.kind === 'foot-plane') feet.set(stableKey([claim.point, claim.foot, claim.plane]), claim);
    for (const claim of data.facts) {
      if (!view.spend()) return;
      if (claim.kind === 'angle' && claim.target.kind === 'rays') {
        const { at, first, second } = claim.target;
        for (const [far, foot] of [
          [first, second],
          [second, first],
        ] as const)
          for (const plane of Object.keys(view.snapshot.planes).sort()) {
            if (!view.spend()) return;
            if (!feet.has(stableKey([far, foot, plane]))) continue;
            const realized = data.realized(at, far);
            if (!realized) return;
            for (const carrier of realized) yield { kind: 'angle.line-plane-projection', line: carrier, plane, at, far, foot };
          }
      }
      if (claim.kind === 'foot-plane') {
        const realized = data.realized(claim.foot, claim.point);
        if (!realized) return;
        for (const carrier of realized)
          yield {
            kind: 'angle.line-plane-projection',
            line: carrier,
            plane: claim.plane,
            at: claim.foot,
            far: claim.point,
            foot: claim.foot,
          };
      }
    }
  },
  hypotheses(snapshot, { line: carrier, plane, at, far, foot }, facts) {
    if (
      !direction(snapshot, carrier) ||
      !direction(snapshot, [at, far]) ||
      !direction(snapshot, [far, foot]) ||
      !planeNormal(snapshot, plane)
    )
      return null;
    const realized = realization(facts, carrier, at, far);
    if (!realized) return null;
    const premises: Claim[] = [member(at, plane), ...realized, { kind: 'foot-plane', point: far, plane, foot }];
    if (at === foot) return premises;
    if (!direction(snapshot, [at, foot])) return null;
    const measured = findClaim(
      facts,
      'angle',
      (claim) =>
        claim.target.kind === 'rays' &&
        claim.target.at === at &&
        ((claim.target.first === far && claim.target.second === foot) || (claim.target.first === foot && claim.target.second === far)),
    );
    return measured ? [...premises, measured] : null;
  },
  conclude(_snapshot, { line: carrier, plane, at, foot }, premises) {
    const measured = premises[premises.length - 1];
    return at === foot
      ? result(angle(carrier, plane, { cosSquared: RAD_ZERO, cosSign: 0 }))
      : measured.kind === 'angle'
        ? result(angle(carrier, plane, { cosSquared: measured.value.cosSquared, cosSign: radIsZero(measured.value.cosSquared) ? 0 : 1 }))
        : null;
  },
});

/** In perpendicular planes the projection of a nonnormal line follows their common line.
 * `along` lies on that line; it is not claimed to be the projection of `far`. */
const angleLinePlaneSection = makeRule({
  id: 'angle.line-plane-section',
  theorem: {
    inverse: incrementalAngleRoots,
    outputs: (binding) => {
      return [{ kind: 'angle', target: { kind: 'line-plane', line: binding.line, plane: binding.plane } }];
    },
    dependencies: (binding) => ({
      points: [...binding.line, binding.at, binding.far, binding.along],
      planes: [binding.plane, binding.section],
    }),
  },
  family: 'stereometry',
  chapter: 'perpendicularity',
  cost: 1,
  print: 'step',
  *bindings(view) {
    for (const binding of view.requestedBindings ?? []) {
      if (!view.spend()) return;
      if (binding.kind === 'angle.line-plane-section') yield binding;
    }
  },
  hypotheses(snapshot, { line: carrier, plane, section, at, far, along }, facts) {
    if (
      plane === section ||
      !planeNormal(snapshot, plane) ||
      !planeNormal(snapshot, section) ||
      !direction(snapshot, carrier) ||
      !direction(snapshot, [at, far]) ||
      !direction(snapshot, [at, along])
    )
      return null;
    const realized = realization(facts, carrier, at, far);
    const measured = findClaim(
      facts,
      'angle',
      (claim) =>
        claim.target.kind === 'rays' &&
        claim.target.at === at &&
        ((claim.target.first === far && claim.target.second === along) || (claim.target.first === along && claim.target.second === far)),
    );
    // This reading prints the actual ray angle and its nondegenerate projection line.
    // Normal directions use the separate perpendicular-line reading.
    return realized && measured && measured.value.cosSign === 1 && radSign(measured.value.cosSquared) > 0
      ? [
          { kind: 'planes-perpendicular', first: section, second: plane },
          contained([at, far], section),
          contained([at, along], section),
          contained([at, along], plane),
          ...realized,
          measured,
        ]
      : null;
  },
  conclude(_snapshot, { line: carrier, plane }, premises) {
    const measured = premises.at(-1)!;
    return measured.kind === 'angle'
      ? result(
          angle(carrier, plane, {
            cosSquared: measured.value.cosSquared,
            cosSign: radIsZero(measured.value.cosSquared) ? 0 : 1,
          }),
        )
      : null;
  },
});

export const angleLinePlaneNormal = makeRule({
  id: 'angle.line-plane-normal',
  theorem: {
    inverse: incrementalAngleRoots,
    outputs: (binding) => {
      return [{ kind: 'angle', target: { kind: 'line-plane', line: binding.line, plane: binding.plane } }];
    },
    dependencies: (binding) => ({ points: [...binding.line, ...binding.normal], planes: [binding.plane] }),
  },
  family: 'stereometry',
  chapter: 'perpendicularity',
  cost: 1,
  print: 'step',
  *bindings(view) {
    const normals = new Map<string, Of<'line-perp-plane'>[]>(),
      angles: Of<'angle'>[] = [];
    for (const { claim } of view.facts) {
      if (!view.spend()) return;
      if (claim.kind === 'angle' && claim.target.kind === 'lines') angles.push(claim);
      if (claim.kind === 'line-perp-plane') {
        const key = lineKey(claim.line);
        normals.set(key, [...(normals.get(key) ?? []), claim]);
      }
    }
    for (const claim of angles)
      if (claim.target.kind === 'lines')
        for (const [carrier, witness] of [
          [claim.target.first, claim.target.second],
          [claim.target.second, claim.target.first],
        ] as const)
          for (const perpendicular of normals.get(lineKey(witness)) ?? []) {
            if (!view.spend()) return;
            yield { kind: 'angle.line-plane-normal', line: line(...carrier), normal: line(...witness), plane: perpendicular.plane };
          }
  },
  hypotheses(snapshot, { line: carrier, plane, normal: witness }, facts) {
    const measured = findClaim(
      facts,
      'angle',
      (claim) =>
        claim.target.kind === 'lines' &&
        ((sameLine(claim.target.first, carrier) && sameLine(claim.target.second, witness)) ||
          (sameLine(claim.target.second, carrier) && sameLine(claim.target.first, witness))),
    );
    return measured && direction(snapshot, carrier) && direction(snapshot, witness) && planeNormal(snapshot, plane)
      ? [normal(witness, plane), measured]
      : null;
  },
  conclude(_snapshot, { line: carrier, plane }, premises) {
    const measured = premises[1];
    if (measured.kind !== 'angle' || measured.value.cosSign < 0) return null;
    const cosSquared = radSub(RAD_ONE, measured.value.cosSquared);
    return result(angle(carrier, plane, { cosSquared, cosSign: radIsZero(cosSquared) ? 0 : 1 }));
  },
});

export const angleLinePlaneDistance = makeRule({
  id: 'angle.line-plane-distance',
  theorem: {
    inverse: incrementalAngleRoots,
    outputs: (binding) => {
      return [
        { kind: 'angle', target: { kind: 'line-plane', line: binding.line, plane: binding.plane } },
        ...(binding.foot
          ? [
              { kind: 'foot-plane' as const, point: binding.far, plane: binding.plane, foot: binding.foot },
              { kind: 'angle' as const, target: { kind: 'rays' as const, at: binding.at, first: binding.far, second: binding.foot } },
            ]
          : []),
      ];
    },
    dependencies: (binding) => ({
      points: [...binding.line, binding.at, binding.far, ...(binding.foot ? [binding.foot] : [])],
      planes: [binding.plane],
    }),
  },
  family: 'formula',
  chapter: 'perpendicularity',
  cost: 1,
  print: 'step',
  bound: {
    domain: (view, binding) =>
      !!direction(view.snapshot, binding.line) &&
      !!direction(view.snapshot, [binding.at, binding.far]) &&
      !!planeNormal(view.snapshot, binding.plane),
    *select(view, { line: carrier, plane, at, far }) {
      const membership = boundPremises(view, [member(at, plane)]);
      if (!membership) return;
      const realizations: (readonly Claim[])[] = [];
      const endpoints = boundPremises(view, [on(at, carrier), on(far, carrier)]);
      if (endpoints) realizations.push(endpoints);
      if (!sameLine(carrier, [at, far]))
        for (const kind of ['parallel-directions', 'equal-directed-segments'] as const)
          for (const relation of view.matching(kind, (claim) => !!parallelRelation([claim], carrier, [at, far]))) {
            if (!view.spend()) return;
            realizations.push([relation]);
          }
      for (const height of view.matching(
        'distance-sq',
        (claim) => claim.point === far && claim.plane === plane && radSign(claim.value) >= 0,
      ))
        for (const metric of view.matching('length-sq', (claim) => sameLine(claim.segment, [at, far]) && radSign(claim.value) > 0))
          for (const realized of realizations) {
            if (!view.spend()) return;
            yield [...membership, ...realized, height, metric];
          }
    },
  },
  *bindings(view) {
    const data = index(view);
    if (!data) return;
    const lengths = new Set(
      data.facts.filter((claim): claim is Of<'length-sq'> => claim.kind === 'length-sq').map((claim) => lineKey(claim.segment)),
    );
    for (const claim of data.facts)
      if (claim.kind === 'distance-sq')
        for (const at of data.members.get(claim.plane) ?? []) {
          if (!view.spend()) return;
          if (!lengths.has(lineKey([at, claim.point]))) continue;
          const realized = data.realized(at, claim.point);
          if (!realized) return;
          const plane = view.snapshot.planes[claim.plane];
          const foot =
            plane && 'triple' in plane ? auxiliaryId({ kind: 'foot-plane', point: claim.point, plane: plane.triple }) : undefined;
          const constructed = foot && view.snapshot.points[foot]?.definition.kind === 'foot-plane' ? foot : undefined;
          for (const carrier of realized)
            yield {
              kind: 'angle.line-plane-distance',
              line: carrier,
              plane: claim.plane,
              at,
              far: claim.point,
              ...(constructed ? { foot: constructed } : {}),
            };
        }
  },
  hypotheses(snapshot, { line: carrier, plane, at, far }, facts) {
    const realized = realization(facts, carrier, at, far);
    const height = findClaim(facts, 'distance-sq', (claim) => claim.point === far && claim.plane === plane && radSign(claim.value) >= 0);
    const metric = findClaim(facts, 'length-sq', (claim) => sameLine(claim.segment, [at, far]) && radSign(claim.value) > 0);
    return realized && height && metric && direction(snapshot, carrier) && direction(snapshot, [at, far]) && planeNormal(snapshot, plane)
      ? [member(at, plane), ...realized, height, metric]
      : null;
  },
  conclude(snapshot, { line: carrier, plane, far, at, foot }, premises) {
    const height = premises[premises.length - 2],
      metric = premises[premises.length - 1];
    if (height.kind !== 'distance-sq' || metric.kind !== 'length-sq') return null;
    const ratio = radDiv(height.value, metric.value);
    if (!ratio || radSign(radSub(RAD_ONE, ratio)) < 0) return null;
    const cosSquared = radSub(RAD_ONE, ratio);
    const value: AngleValue = { cosSquared, cosSign: radIsZero(cosSquared) ? 0 : 1 };
    const answer = angle(carrier, plane, value);
    if (foot === undefined) return result(answer);
    const record = snapshot.points[foot],
      definition = record?.definition,
      carrierPlane = snapshot.planes[plane];
    // The perpendicular is a construction from the point and plane, never a metric or coordinate premise.
    // The strict ratio ensures a real right triangle with two nonzero legs.
    if (
      record?.origin !== 'auxiliary' ||
      definition?.kind !== 'foot-plane' ||
      definition.point !== far ||
      !carrierPlane ||
      !('triple' in carrierPlane) ||
      auxiliaryId(definition) !== foot ||
      auxiliaryId(definition) !== auxiliaryId({ kind: 'foot-plane', point: far, plane: carrierPlane.triple }) ||
      radSign(ratio) <= 0 ||
      radSign(cosSquared) <= 0 ||
      foot === at
    )
      return null;
    return {
      outputs: [
        answer,
        { kind: 'foot-plane', point: far, plane, foot },
        { kind: 'angle', target: { kind: 'rays', at, first: far, second: foot }, value },
      ],
      introduces: [foot],
    };
  },
});

/** Parallel to a line of the plane, or in it: the line's direction lies in the plane, so the angle is zero. */
export const angleLinePlaneParallel = makeRule({
  id: 'angle.line-plane-parallel',
  theorem: {
    inverse: incrementalAngleRoots,
    outputs: (binding) => {
      return [{ kind: 'angle', target: { kind: 'line-plane', line: binding.line, plane: binding.plane } }];
    },
    dependencies: (binding) => ({ points: [...binding.line, ...binding.parallel], planes: [binding.plane] }),
  },
  family: 'stereometry',
  chapter: 'perpendicularity',
  cost: 1,
  print: 'step',
  *bindings(view) {
    for (const binding of view.requestedBindings ?? []) {
      if (!view.spend()) return;
      if (binding.kind === 'angle.line-plane-parallel') yield binding;
    }
  },
  hypotheses(snapshot, { line: carrier, plane, parallel }, facts) {
    if (!direction(snapshot, carrier) || !direction(snapshot, parallel) || !planeNormal(snapshot, plane)) return null;
    const inPlane = contained(parallel, plane);
    if (sameLine(carrier, parallel)) return [inPlane];
    const relation = parallelRelation(facts, carrier, parallel);
    return relation ? [relation, inPlane] : null;
  },
  conclude: (_snapshot, { line: carrier, plane }) => result(angle(carrier, plane, { cosSquared: RAD_ONE, cosSign: 1 })),
});

/** A held angle and a proved parallel pair supply only the requested plane-angle transport roles. */
function* parallelPlaneAngleInverse(view: IncrementalGeometryView): IncrementalGeometryCursor {
  const goal = view.goal;
  if (goal.kind !== 'angle' || goal.target.kind !== 'line-plane') return;
  const target = goal.target;
  const relations: Of<'parallel-plane-directions'>[] = [];
  const measured: Of<'angle'>[] = [];
  for (const claim of view.factsOfKinds?.('parallel-plane-directions', 'angle') ?? view.facts?.() ?? []) {
    while (!view.spend()) yield { kind: 'checkpoint' };
    if (claim.kind === 'parallel-plane-directions' && (claim.first === target.plane || claim.second === target.plane))
      relations.push(claim);
    if (claim.kind === 'angle' && claim.target.kind === 'line-plane' && sameLine(claim.target.line, target.line)) measured.push(claim);
  }
  const seen = new Set<string>();
  for (const relation of relations) {
    const reference = relation.first === target.plane ? relation.second : relation.first;
    if (reference === target.plane) continue;
    for (const measure of measured) {
      while (!view.spend()) yield { kind: 'checkpoint' };
      if (measure.target.kind !== 'line-plane' || measure.target.plane !== reference) continue;
      const binding = { kind: 'angle.line-plane-parallel-plane' as const, line: target.line, plane: target.plane, reference };
      const key = stableKey([binding, factKey(relation), factKey(measure)]);
      if (seen.has(key)) continue;
      seen.add(key);
      yield { kind: 'row', obligation: { binding, premises: [relation, measure], conditions: [] } };
    }
  }
}

export const angleLinePlaneParallelPlane = makeRule({
  id: 'angle.line-plane-parallel-plane',
  theorem: {
    inverse: parallelPlaneAngleInverse,
    backwardEarly: true,
    outputKinds: ['angle'],
    reads: ['parallel-plane-directions', 'angle'],
    outputs: (binding) => {
      return [{ kind: 'angle', target: { kind: 'line-plane', line: binding.line, plane: binding.plane } }];
    },
    dependencies: (binding) => ({ points: [...binding.line], planes: [binding.plane, binding.reference] }),
  },
  family: 'stereometry',
  chapter: 'parallelism',
  cost: 1,
  print: 'step',
  *bindings(view) {
    for (const binding of view.requestedBindings ?? []) {
      if (!view.spend()) return;
      if (binding.kind === 'angle.line-plane-parallel-plane') yield binding;
    }
  },
  hypotheses(snapshot, { line: carrier, plane, reference }, facts) {
    if (plane === reference || !direction(snapshot, carrier) || !planeNormal(snapshot, plane) || !planeNormal(snapshot, reference))
      return null;
    const measured = findClaim(
      facts,
      'angle',
      (claim) => claim.target.kind === 'line-plane' && claim.target.plane === reference && sameLine(claim.target.line, carrier),
    );
    return measured ? [{ kind: 'parallel-plane-directions', first: plane, second: reference }, measured] : null;
  },
  conclude(_snapshot, { line: carrier, plane }, premises) {
    const measured = premises[1];
    return measured.kind === 'angle' ? result(angle(carrier, plane, measured.value)) : null;
  },
});

export const ANGLE_PROJECTION_RULES = [
  perpendicularPlanes,
  perpendicularPlaneSection,
  perpendicularThree,
  angleLinePlaneProjection,
  angleLinePlaneSection,
  angleLinePlaneNormal,
  angleLinePlaneDistance,
  angleLinePlaneParallel,
  angleLinePlaneParallelPlane,
] as const;
