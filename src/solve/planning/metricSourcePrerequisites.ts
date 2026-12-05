import { equalSegmentObligation } from '../rules/metricTransferSchema';
import { bindSourceDeclarationPlanes } from '../rules/definitionBoxPrism';
/** Demanded source and definition prerequisites over the admitted metric domain. */
import { parseExact } from '../../math/parse';
import { RAD_ONE, radEq, radIsZero } from '../../math/rad';
import { canonicalLine } from '../claim/identity';
import { factShape } from '../claim/factShape';
import { planeAnchors } from '../claim/planes';
import { ruleAllowed } from '../claim/policy';
import { holds } from '../claim/truth';
import type {
  BackwardObligation,
  BackwardView,
  Claim,
  ClaimPattern,
  Cycle,
  ProofContext,
  ProofSnapshot,
  RuleBinding,
  RuleRegistry,
  RuleId,
} from '../claim/types';
import { tetrahedronEdges } from '../claim/sectionTruth';
import { tetrahedronRegularityPremises, figureCapabilities } from '../rules/figureCapabilities';
import { regularShortChordRole } from '../rules/regularShortChords';
import { figureStructure } from './structure/figureStructure';
import { metricSourceCapabilities } from './structure/metricSourceCapabilities';
import { inverseBoxDemands } from './inverseDimensionDemands';
import { nativeMetricPrerequisites, PREREQUISITE_CATALOGUE_LIMITS } from './metricPrerequisites';

const RAD_HALF = parseExact('1/2');
/** Shared source grammar; family-specific rules remain outside this declaration. */
export const METRIC_SOURCE_PREREQUISITE_RULES: readonly RuleId[] = Object.freeze([
  'recognition.regular-tetrahedron',
  'definition.general-height',
  'section.diagonal-midpoints',
  'square.diagonal-directions',
  'metric.equal-segment',
  'length.cosine',
  'angle.parallelogram-supplement',
  'inverse.box-edge',
  'regular.centre',
  'regular.radius',
  'regular.central-angle',
  'regular.chord',
  'regular.inscribed-right-angle',
  'square.diagonals',
  'incidence.affine',
  'regular.diameter-incidence',
  'incidence.point-on-contained-line',
  'regular.hexagon-short-chords',
  'regular.side-altitude',
  'pyramid.height-direction',
  'pyramid.stated-height',
  'pyramid.stated-apothem',
  'pyramid.apothem-height',
  'perpendicular.two-directions',
]);
const length = (a: string, b: string): ClaimPattern => ({ kind: 'length-sq', segment: canonicalLine([a, b]) });
const row = (binding: RuleBinding, premises: readonly ClaimPattern[]): BackwardObligation => ({ binding, premises, conditions: [] });
const pattern = (claim: Claim): ClaimPattern =>
  'value' in claim ? (Object.fromEntries(Object.entries(claim).filter(([key]) => key !== 'value')) as ClaimPattern) : claim;
export function metricSourcePrerequisites(
  snapshot: ProofSnapshot,
  context: ProofContext,
  registry: RuleRegistry,
  limits: { readonly work: number; readonly outputs: number } = PREREQUISITE_CATALOGUE_LIMITS,
  unboundedWork = false,
) {
  const domain = metricSourceCapabilities(snapshot, undefined, unboundedWork);
  let examined = 0,
    generated = 0,
    capHit = false;
  const native = nativeMetricPrerequisites(snapshot, context, registry, limits, domain.capability, unboundedWork, {
    work: () => examined,
    outputs: () => generated,
  });
  if (!native) return { ...domain, program: null };
  const available = new Map(registry.filter((rule) => ruleAllowed(rule, context)).map((rule) => [rule.id, rule]));
  const indexed = new Map<string, BackwardObligation[]>();
  const observations: Claim[] = [];
  const observed = new Map<string, Claim>();
  // The native and additional catalogues share one envelope; each diagnostic retains only its own debit.
  const spend = () =>
    unboundedWork || examined < Math.max(0, limits.work - native.generation.examined) ? (++examined, true) : ((capHit = true), false);
  const observe = (claim: Claim) => {
    observations.push(claim);
    observed.set(factShape(claim), claim);
  };
  const sourceClaims: Claim[] = [];
  for (const source of Object.keys(snapshot.sources)) {
    if (!spend()) break;
    sourceClaims.push(...(available.get('source.admit')?.check(snapshot, { kind: 'source.admit', source }, [])?.outputs ?? []));
  }
  for (const claim of [...sourceClaims, ...native.sourceObservations]) {
    if (!spend()) break;
    observe(claim);
  }
  const retain = (binding: RuleBinding, premises: readonly Claim[]) => {
    binding = bindSourceDeclarationPlanes(snapshot, binding);
    if (!spend()) return;
    const checked = available.get(binding.kind)?.check(snapshot, binding, premises);
    for (const output of checked?.outputs ?? []) {
      if (!spend() || generated >= Math.max(0, limits.outputs - native.generation.generated)) {
        capHit = true;
        break;
      }
      generated++;
      observe(output);
      const key = factShape(output),
        entries = indexed.get(key) ?? [];
      entries.push(row(binding, premises.map(pattern)));
      indexed.set(key, entries);
    }
  };
  if (snapshot.figure?.kind === 'six-edge-tetrahedron') {
    const premises = tetrahedronEdges(snapshot.figure.vertices).map((segment) => observed.get(factShape(length(...segment))));
    if (premises.every((claim): claim is Claim => !!claim)) {
      retain({ kind: 'recognition.regular-tetrahedron', vertices: snapshot.figure.vertices }, premises);
      for (const binding of domain.capability!.declarations) {
        if (!spend()) break;
        if (binding.kind === 'definition.regular-base') retain(binding, tetrahedronRegularityPremises(snapshot));
      }
    }
  }
  for (const shape of [...observations]) {
    if (!spend()) break;
    if (shape.kind === 'shape' && shape.property === 'parallelogram' && shape.cycle.length === 4) {
      const cycle = shape.cycle as import('../claim/types').Square;
      const angle = observed.get(factShape({ kind: 'angle', target: { kind: 'rays', at: cycle[0], first: cycle[1], second: cycle[3] } }));
      if (angle) retain({ kind: 'angle.parallelogram-supplement', cycle }, [shape, angle]);
    }
    if (shape.kind === 'square') retain({ kind: 'square.diagonal-directions', square: shape.cycle }, [shape]);
    if ((shape.kind === 'shape' && shape.property === 'parallelogram' && shape.cycle.length === 4) || shape.kind === 'square')
      for (const division of domain.capability!.divisions) {
        if (!spend()) break;
        retain({ kind: 'section.diagonal-midpoints', cycle: shape.cycle as import('../claim/types').Square, point: division.point }, [
          shape,
          division,
        ]);
      }
  }
  const figure = figureCapabilities(snapshot.figure);
  if (figure?.kind === 'general-prism' || figure?.kind === 'general-pyramid') {
    const apex = figure.kind === 'general-prism' ? figure.top[0] : figure.apex;
    const points =
      figure.vertical.foot.kind === 'base-vertex' ? [figure.vertical.foot.point] : domain.capability!.divisions.map(({ point }) => point);
    for (const foot of points) {
      if (!spend()) break;
      const member: Claim = { kind: 'in-plane', point: foot, plane: figure.basePlane };
      const cycle = figure.vertical.foot.kind === 'parallelogram-centre' ? figure.vertical.foot.cycle : null;
      const premises: Claim[] = cycle
        ? [
            { kind: 'shape', cycle, property: 'parallelogram' },
            { kind: 'division', point: foot, a: cycle[0], b: cycle[2], t: RAD_HALF },
            { kind: 'division', point: foot, a: cycle[1], b: cycle[3], t: RAD_HALF },
            member,
          ]
        : [member];
      retain({ kind: 'definition.general-height', apex, foot, base: figure.basePlane }, premises);
    }
  }
  // Dimension inversion retains its original ordered hypotheses and checked source givens.
  for (const request of inverseBoxDemands(figureCapabilities(snapshot.figure) ?? undefined)) {
    const premises = request.facts.map((fact) => observed.get(factShape(fact)));
    if (premises.every((claim): claim is Claim => !!claim)) retain(request.binding, premises);
  }
  const equalReferences = new Map<string, { relation: ClaimPattern; reference: readonly [string, string] }[]>();
  const sourceAngles: Extract<Claim, { kind: 'angle' }>[] = [];
  for (const claim of observations) {
    if (!spend()) break;
    if (claim.kind === 'angle') sourceAngles.push(claim);
    if (claim.kind !== 'equal-directed-segments' && claim.kind !== 'equal-length') continue;
    for (const [target, reference] of [
      [claim.first, claim.second],
      [claim.second, claim.first],
    ] as const) {
      if (!spend()) break;
      if (!observed.has(factShape(length(...reference)))) continue;
      const key = factShape(length(...target)),
        entries = equalReferences.get(key) ?? [];
      entries.push({ relation: claim, reference });
      equalReferences.set(key, entries);
    }
  }
  const observedShapes = new Set(observations.map(factShape));
  const sourceShapes = new Set(sourceClaims.map(factShape));
  const capability = domain.capability!;
  const rings = snapshot.figure
    ? figureStructure(figureCapabilities(snapshot.figure)!)
        .rings.filter((ring) => ring.stated)
        .map(({ cycle }) => cycle)
    : [];
  const regular = (cycle: Cycle): ClaimPattern => ({ kind: 'regular-polygon', cycle });
  const centre = (point: string, cycle: Cycle): ClaimPattern => ({ kind: 'polygon-centre', point, cycle });
  // Per-source lookups: a goal asks for the entries about its own point or segment, never scans the whole source.
  const centreMemo = new Map<string, boolean>();
  const isCentre = (point: string, cycle: Cycle) => {
    const key = `${point}\0${cycle.join('\0')}`;
    let known = centreMemo.get(key);
    if (known === undefined) centreMemo.set(key, (known = holds(snapshot, centre(point, cycle) as Claim)));
    return known;
  };
  const anglesByLength = new Map<string, Extract<Claim, { kind: 'angle' }>[]>();
  for (const angle of sourceAngles) {
    if (angle.target.kind !== 'rays') continue;
    const key = factShape(length(angle.target.first, angle.target.second));
    anglesByLength.set(key, [...(anglesByLength.get(key) ?? []), angle]);
  }
  const observedDivisions = new Map<string, Extract<Claim, { kind: 'division' }>[]>();
  for (const claim of observations)
    if (claim.kind === 'division') observedDivisions.set(claim.point, [...(observedDivisions.get(claim.point) ?? []), claim]);
  const divisionsAt = new Map<string, NonNullable<typeof domain.capability>['divisions'][number][]>();
  for (const division of domain.capability!.divisions)
    divisionsAt.set(division.point, [...(divisionsAt.get(division.point) ?? []), division]);
  const sourceGeneration = {
    id: 'metric-source-catalogue',
    get examined() {
      return examined;
    },
    get generated() {
      return generated;
    },
    get capHit() {
      return capHit;
    },
    limits: unboundedWork ? { outputs: limits.outputs } : { ...limits },
  };
  return {
    ...domain,
    program: {
      id: `open-metric-source-prerequisites-v1/${native.id}`,
      additionalDepth: native.additionalDepth,
      generation: native.generation,
      sourceGeneration,
      measuredLengths: sourceClaims.flatMap((claim) => (claim.kind === 'length-sq' ? [claim.segment] : [])),
      ruleIds: [...new Set([...native.ruleIds, ...METRIC_SOURCE_PREREQUISITE_RULES.filter((id) => available.has(id))])],
      *expand(view: BackwardView): Iterable<BackwardObligation> {
        const goal = view.goal;
        let directNormal = observedShapes.has(factShape(goal));
        const observeNormalProducer = (obligation: BackwardObligation) => {
          if (goal.kind !== 'line-perp-plane' || directNormal) return;
          const rule = available.get(obligation.binding.kind);
          if (
            rule?.family !== 'definition' ||
            obligation.premises.some(
              (premise) =>
                !['centre', 'polygon-centre', 'division', 'regular-polygon', 'square', 'shape', 'in-plane'].includes(premise.kind),
            )
          )
            return;
          if (!view.spend()) return;
          // This only recognizes a source declaration's output scheme. Its centre and
          // construction hypotheses remain open requests, with no supplied evidence.
          const checked = rule.check(snapshot, obligation.binding, obligation.premises as readonly Claim[]);
          if (checked?.outputs.some((output) => factShape(output) === factShape(goal))) {
            directNormal = true;
          }
        };
        for (const obligation of native.expand(view)) {
          observeNormalProducer(obligation);
          yield obligation;
        }
        const emit = function* (binding: RuleBinding, premises: readonly ClaimPattern[]) {
          if (available.has(binding.kind) && view.spend()) {
            const obligation = row(binding, premises);
            observeNormalProducer(obligation);
            yield obligation;
          }
        };
        if (goal.kind === 'length-sq') {
          // Source-measured references are terminals of the equality-transfer grammar, avoiding circular remeasurements.
          for (const { relation, reference } of observedShapes.has(factShape(goal)) ? [] : (equalReferences.get(factShape(goal)) ?? [])) {
            if (relation.kind !== 'equal-directed-segments' && relation.kind !== 'equal-length') continue;
            const obligation = equalSegmentObligation(reference, goal.segment, relation);
            if (obligation) yield* emit(obligation.binding, obligation.premises);
          }
          for (const angle of anglesByLength.get(factShape(goal)) ?? []) {
            if (!view.spend()) return;
            const target = angle.target;
            if (target.kind === 'rays')
              yield* emit({ kind: 'length.cosine', at: target.at, first: target.first, second: target.second }, [
                length(target.at, target.first),
                length(target.at, target.second),
                pattern(angle),
              ]);
          }
        }

        const divisions = function* (predicate: (division: (typeof capability.divisions)[number]) => boolean) {
          for (const division of capability.divisions) {
            if (!view.spend()) return;
            if (predicate(division)) yield division;
          }
        };
        if (goal.kind === 'on-line' || goal.kind === 'in-plane') {
          for (const division of observedDivisions.get(goal.point) ?? []) {
            if (!view.spend()) return;
            const carrier =
              goal.kind === 'on-line' ? { kind: 'line' as const, line: goal.line } : { kind: 'plane' as const, plane: goal.plane };
            const member = (point: string): ClaimPattern =>
              goal.kind === 'on-line' ? { kind: 'on-line', point, line: goal.line } : { kind: 'in-plane', point, plane: goal.plane };
            if (holds(snapshot, member(division.a) as Claim) && holds(snapshot, member(division.b) as Claim))
              yield* emit({ kind: 'incidence.affine', point: goal.point, carrier }, [division, member(division.a), member(division.b)]);
          }
          for (const division of divisionsAt.get(goal.point) ?? []) {
            if (!view.spend()) return;
            const parent = radIsZero(division.t) ? division.a : radEq(division.t, RAD_ONE) ? division.b : null;
            if (!parent) continue;
            const carrier =
              goal.kind === 'on-line' ? { kind: 'line' as const, line: goal.line } : { kind: 'plane' as const, plane: goal.plane };
            const member: ClaimPattern =
              goal.kind === 'on-line'
                ? { kind: 'on-line', point: parent, line: goal.line }
                : { kind: 'in-plane', point: parent, plane: goal.plane };
            yield* emit({ kind: 'incidence.affine', point: goal.point, carrier }, [division, member]);
          }
        }
        for (const request of indexed.get(factShape(goal)) ?? []) {
          if (!view.spend()) return;
          yield request;
        }
        for (const cycle of rings) {
          if (!view.spend()) return;
          const regularKey = factShape(regular(cycle));
          // A structural ring is a role proposal. It needs an admitted producer of
          // regularity before its metric theorems can have a grounded prerequisite.
          if (!sourceShapes.has(regularKey) && !native.sourceBundles.has(regularKey) && !indexed.has(regularKey)) continue;
          if (goal.kind === 'polygon-centre' && factShape(goal) === factShape(centre(goal.point, cycle))) {
            for (const division of divisions(({ point }) => point === goal.point)) {
              if (cycle.length === 3)
                for (const median of divisions(({ point }) => point === division.a || point === division.b))
                  yield* emit({ kind: 'regular.centre', cycle, centre: goal.point, medianMidpoint: median.point }, [
                    regular(cycle),
                    median,
                    division,
                  ]);
              else yield* emit({ kind: 'regular.centre', cycle, centre: goal.point }, [regular(cycle), division]);
            }
          }
          // An ordinary ancestor proof cannot select an angle cooutput to erase a
          // repeated orthogonality in the mandatory regular-base producer's full bundle.
          const bundles = native.sourceBundles.get(regularKey);
          const ancestorConflict =
            !sourceShapes.has(regularKey) && bundles?.length && bundles.every((bundle) => bundle.has(factShape(goal)));
          if (goal.kind === 'orthogonal-directions' && cycle.length % 2 === 0 && !ancestorConflict) {
            for (const vertex of goal.first) {
              if (!view.spend()) return;
              if (!goal.second.includes(vertex) || !cycle.includes(vertex)) continue;
              const a = goal.first.find((point) => point !== vertex)!,
                b = goal.second.find((point) => point !== vertex)!;
              if (Math.abs(cycle.indexOf(a) - cycle.indexOf(b)) === cycle.length / 2 && cycle.includes(a) && cycle.includes(b))
                yield* emit({ kind: 'regular.inscribed-right-angle', cycle, diameter: canonicalLine([a, b]), vertex }, [regular(cycle)]);
            }
          }
          if (goal.kind === 'length-sq' && cycle.length === 6) {
            const chords = regularShortChordRole(cycle, goal.segment);
            if (chords && available.has(chords.binding.kind) && view.spend()) yield chords;
          }
          if (goal.kind === 'length-sq' || goal.kind === 'orthogonal-directions') {
            const same = (first: readonly [string, string], second: readonly [string, string]) =>
              canonicalLine(first).join('\0') === canonicalLine(second).join('\0');
            for (let at = 0; at < cycle.length; at++) {
              if (!view.spend()) return;
              const side = canonicalLine([cycle[at], cycle[(at + 1) % cycle.length]]);
              const altitudes =
                goal.kind === 'length-sq'
                  ? [goal.segment]
                  : [...(same(goal.first, side) ? [goal.second] : []), ...(same(goal.second, side) ? [goal.first] : [])];
              for (const altitude of altitudes)
                for (const [vertex, foot] of [altitude, [altitude[1], altitude[0]]]) {
                  if (!view.spend()) return;
                  if (
                    !cycle.includes(vertex) ||
                    side.includes(vertex) ||
                    !holds(snapshot, { kind: 'on-line', point: foot, line: side }) ||
                    !holds(snapshot, { kind: 'orthogonal-directions', first: canonicalLine([vertex, foot]), second: side })
                  )
                    continue;
                  const division = [...divisions((division) => division.point === foot)][0];
                  yield* emit({ kind: 'regular.side-altitude', cycle, vertex, side, foot }, [
                    regular(cycle),
                    ...(division ? [division] : []),
                    { kind: 'on-line', point: foot, line: side },
                    length(...side),
                  ]);
                }
            }
          }
          const candidates = divisions(({ point }) => isCentre(point, cycle));
          if (
            goal.kind === 'angle' &&
            goal.target.kind === 'rays' &&
            cycle.includes(goal.target.first) &&
            cycle.includes(goal.target.second)
          ) {
            const { at, first, second } = goal.target;
            yield* emit({ kind: 'regular.central-angle', cycle, centre: at, first, second }, [regular(cycle), centre(at, cycle)]);
          }
          for (const { point } of candidates) {
            if (!view.spend()) return;
            if (goal.kind === 'orthogonal-directions' && cycle.length === 4 && holds(snapshot, goal))
              yield* emit({ kind: 'square.diagonals', square: cycle as import('../claim/types').Square, centre: point }, [
                { kind: 'square', cycle: cycle as import('../claim/types').Square },
                centre(point, cycle),
              ]);
            if (cycle.length % 2 === 0 && (goal.kind === 'on-line' || goal.kind === 'in-plane') && goal.point === point) {
              for (let at = 0; at < cycle.length / 2; at++) {
                if (!view.spend()) return;
                const diameter = canonicalLine([cycle[at], cycle[at + cycle.length / 2]]);
                if (goal.kind === 'on-line' && factShape(goal) === factShape({ kind: 'on-line', point, line: diameter }))
                  yield* emit({ kind: 'regular.diameter-incidence', cycle, centre: point, diameter }, [
                    regular(cycle),
                    centre(point, cycle),
                  ]);
                if (
                  goal.kind === 'in-plane' &&
                  diameter.every((end) => holds(snapshot, { kind: 'in-plane', point: end, plane: goal.plane }))
                )
                  yield* emit({ kind: 'incidence.point-on-contained-line', point, line: diameter, plane: goal.plane }, [
                    { kind: 'on-line', point, line: diameter },
                    { kind: 'line-in-plane', line: diameter, plane: goal.plane },
                  ]);
              }
            }
            if (goal.kind === 'length-sq') {
              if (goal.segment.every((end) => cycle.includes(end)))
                for (const vertex of goal.segment)
                  yield* emit({ kind: 'regular.chord', cycle, centre: point, first: goal.segment[0], second: goal.segment[1] }, [
                    regular(cycle),
                    centre(point, cycle),
                    { kind: 'angle', target: { kind: 'rays', at: point, first: goal.segment[0], second: goal.segment[1] } },
                    length(point, vertex),
                  ]);
            }
            const figure = figureCapabilities(snapshot.figure);
            if (figure?.kind === 'regular-tetrahedron' && goal.kind === 'line-perp-plane' && goal.line.includes(point)) {
              for (const apex of figure.vertices) {
                if (!view.spend()) return;
                if (!cycle.includes(apex) && goal.line.includes(apex))
                  yield* emit({ kind: 'pyramid.height-direction', apex, centre: point, base: goal.plane }, [
                    centre(point, cycle),
                    ...tetrahedronRegularityPremises(snapshot),
                  ]);
              }
            }
            if (figure?.kind === 'regular-pyramid' && factShape(regular(cycle)) === factShape(regular(figure.base))) {
              if (goal.kind === 'line-perp-plane' && goal.line.includes(figure.apex) && goal.line.includes(point))
                yield* emit({ kind: 'pyramid.height-direction', apex: figure.apex, centre: point, base: goal.plane }, [
                  centre(point, cycle),
                ]);
              if (goal.kind === 'length-sq' && goal.segment.includes(figure.apex) && goal.segment.includes(point)) {
                yield* emit({ kind: 'pyramid.stated-height', apex: figure.apex, centre: point, base: figure.basePlane }, [
                  centre(point, cycle),
                ]);
                yield* emit({ kind: 'pyramid.apothem-height', apex: figure.apex, centre: point, base: figure.basePlane }, [
                  regular(cycle),
                  centre(point, cycle),
                  { kind: 'line-perp-plane', line: canonicalLine([figure.apex, point]), plane: figure.basePlane },
                  length(cycle[0], cycle[1]),
                ]);
              }
            }
          }
          const figure = figureCapabilities(snapshot.figure);
          if (goal.kind === 'length-sq' && figure?.kind === 'regular-pyramid' && goal.segment.includes(figure.apex))
            for (const division of divisions(({ point }) => goal.segment.includes(point)))
              yield* emit(
                {
                  kind: 'pyramid.stated-apothem',
                  apex: figure.apex,
                  midpoint: division.point,
                  side: canonicalLine([division.a, division.b]),
                },
                [regular(cycle), division],
              );
        }
        if (goal.kind === 'line-perp-plane' && !directNormal) {
          const anchors = planeAnchors(snapshot, goal.plane);
          if (anchors.length >= 3 && holds(snapshot, goal as Claim))
            for (let at = 0; at < 3; at++) {
              const [a, b, c] = [anchors[at], anchors[(at + 1) % 3], anchors[(at + 2) % 3]],
                first = canonicalLine([a, b]),
                second = canonicalLine([a, c]);
              yield* emit({ kind: 'perpendicular.two-directions', line: goal.line, first, second, plane: goal.plane, intersection: a }, [
                { kind: 'orthogonal-directions', first: goal.line, second: first },
                { kind: 'orthogonal-directions', first: goal.line, second },
                { kind: 'line-in-plane', line: first, plane: goal.plane },
                { kind: 'line-in-plane', line: second, plane: goal.plane },
                { kind: 'on-line', point: a, line: first },
                { kind: 'on-line', point: a, line: second },
              ]);
            }
        }
      },
    },
  };
}
