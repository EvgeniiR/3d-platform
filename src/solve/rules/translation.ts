import { incrementalAngleRoots } from './incrementalAngles';
import { compare, factKey } from '../claim/identity';
import { constructionDefinitionMatches, definitionIntroduces, definitionOutputs } from '../definitions/declarations';
import type { Claim, PointDefinition, ProofSnapshot } from '../claim/types';
import { radAdd, radEq, radFromRat, radMul, radMulRat, radSign, radSquare, radSub } from '../../math/rad';
import { rat } from '../../math/rational';
import { vCross, vIsZero } from '../../math/vec3';
import { direction, existence, findClaim, makeRule, planeNormal, position, result } from './pilotIncidence';

type Translation = Extract<PointDefinition, { kind: 'translation' }>;

function matches(snapshot: ProofSnapshot, point: string, expected: Translation): boolean {
  const definition = snapshot.points[point]?.definition;
  return (
    definition?.kind === 'translation' &&
    definition.origin === expected.origin &&
    definition.from === expected.from &&
    definition.to === expected.to
  );
}
const equality = (point: string, definition: Translation): Claim => ({
  kind: 'equal-directed-segments',
  first: [definition.origin, point],
  second: [definition.from, definition.to],
});
const planeMembership = ({ point, plane }: { readonly point: string; readonly plane: string }): Claim => ({
  kind: 'in-plane',
  point,
  plane,
});

export const constructionTranslation = makeRule({
  id: 'construction.translation',
  family: 'construction',
  chapter: 'parallelism',
  cost: 0,
  print: 'step',
  *bindings(view) {
    for (const [point, record] of Object.entries(view.snapshot.points).sort(([a], [b]) => compare(a, b))) {
      if (!view.spend()) return;
      const definition = record.definition;
      if (definition.kind === 'translation')
        yield { kind: 'construction.translation', point, origin: definition.origin, from: definition.from, to: definition.to };
    }
  },
  hypotheses(snapshot, { point, origin, from, to }, facts) {
    const definition: Translation = { kind: 'translation', origin, from, to };
    return constructionDefinitionMatches(snapshot, point, definition) && direction(snapshot, [from, to]) && position(snapshot, point)
      ? existence(snapshot, [origin, from, to], facts)
      : null;
  },
  conclude(snapshot, { point, origin, from, to }) {
    return {
      outputs: definitionOutputs(point, { kind: 'translation', origin, from, to }, undefined, !!direction(snapshot, [from, origin])),
      introduces: definitionIntroduces(snapshot.points[point], point),
    };
  },
});

export const incidenceTranslation = makeRule({
  id: 'incidence.translation',
  theorem: {
    outputKinds: ['in-plane'],
    reads: ['equal-directed-segments', 'in-plane'],
    outputs: (binding) => [planeMembership(binding)],
    dependencies: ({ point, origin, from, to, plane }) => ({ points: [point, origin, from, to], planes: [plane] }),
  },
  backwardKinds: ['in-plane'],
  *backward({ snapshot, goal, spend }) {
    if (goal.kind !== 'in-plane' || !spend()) return;
    const d = snapshot.points[goal.point]?.definition;
    if (d?.kind !== 'translation') return;
    yield {
      binding: { kind: 'incidence.translation', point: goal.point, origin: d.origin, from: d.from, to: d.to, plane: goal.plane },
      premises: [
        equality(goal.point, d),
        ...[...new Set([d.origin, d.from, d.to])].map((point) => ({ kind: 'in-plane' as const, point, plane: goal.plane })),
      ],
      conditions: [],
    };
  },
  family: 'definition',
  chapter: 'parallelism',
  cost: 0,
  *bindings(view) {
    const planes = new Map<string, Set<string>>();
    for (const { claim } of view.facts) {
      if (!view.spend()) return;
      if (claim.kind === 'in-plane') {
        const known = planes.get(claim.point) ?? new Set<string>();
        known.add(claim.plane);
        planes.set(claim.point, known);
      }
    }
    for (const [point, record] of Object.entries(view.snapshot.points).sort(([a], [b]) => compare(a, b))) {
      if (!view.spend()) return;
      const d = record.definition;
      if (d.kind !== 'translation') continue;
      for (const plane of [...(planes.get(d.origin) ?? [])].sort(compare)) {
        if (!view.spend()) return;
        if (planes.get(d.from)?.has(plane) && planes.get(d.to)?.has(plane))
          yield { kind: 'incidence.translation', point, origin: d.origin, from: d.from, to: d.to, plane };
      }
    }
  },
  hypotheses(snapshot, { point, origin, from, to, plane }, facts) {
    const definition: Translation = { kind: 'translation', origin, from, to };
    if (!matches(snapshot, point, definition) || !direction(snapshot, [from, to]) || !planeNormal(snapshot, plane)) return null;
    const expected = equality(point, definition);
    const admitted = findClaim(facts, 'equal-directed-segments', (claim) => factKey(claim) === factKey(expected));
    return admitted
      ? [admitted, ...[...new Set([origin, from, to])].map((parent): Claim => ({ kind: 'in-plane', point: parent, plane }))]
      : null;
  },
  conclude: (_snapshot, binding) => result(planeMembership(binding)),
});

/** Diagonal bisection in a nondegenerate parallelogram, then the triangle median identity. */
export const metricTranslationLength = makeRule({
  id: 'metric.translation-length',
  theorem: { inverse: incrementalAngleRoots },
  family: 'planimetry',
  chapter: 'planimetry',
  cost: 2,
  print: 'step',
  *bindings(view) {
    const measured = new Map<string, Set<string>>(),
      midpoints = new Map<string, string[]>();
    const pair = (a: string, b: string) => JSON.stringify([a, b].sort(compare));
    for (const { claim } of view.facts) {
      if (!view.spend()) return;
      if (claim.kind === 'length-sq')
        for (const [a, b] of [claim.segment, [claim.segment[1], claim.segment[0]]] as const) {
          const group = measured.get(a) ?? new Set<string>();
          group.add(b);
          measured.set(a, group);
        }
      if (claim.kind === 'division' && radEq(claim.t, radFromRat(rat(1, 2)))) {
        const id = pair(claim.a, claim.b);
        midpoints.set(id, [...(midpoints.get(id) ?? []), claim.point]);
      }
    }
    for (const [point, record] of Object.entries(view.snapshot.points).sort(([a], [b]) => compare(a, b))) {
      if (!view.spend()) return;
      const d = record.definition;
      if (d.kind !== 'translation') continue;
      for (const midpoint of midpoints.get(pair(d.origin, d.to)) ?? [])
        for (const vertex of [...(measured.get(midpoint) ?? [])].sort(compare)) {
          if (!view.spend()) return;
          if (measured.get(d.from)?.has(vertex) && measured.get(d.from)?.has(midpoint))
            yield { kind: 'metric.translation-length', point, origin: d.origin, from: d.from, to: d.to, vertex, midpoint };
        }
    }
  },
  hypotheses(snapshot, { point, origin, from, to, vertex, midpoint }, facts) {
    if (!matches(snapshot, point, { kind: 'translation', origin, from, to })) return null;
    const ob = direction(snapshot, [origin, from]),
      oc = direction(snapshot, [origin, to]);
    if (!ob || !oc || vIsZero(vCross(ob, oc))) return null;
    const expected = equality(point, { kind: 'translation', origin, from, to });
    const translated = findClaim(facts, 'equal-directed-segments', (claim) => factKey(claim) === factKey(expected));
    const division = findClaim(
      facts,
      'division',
      (claim) =>
        claim.point === midpoint &&
        radEq(claim.t, radFromRat(rat(1, 2))) &&
        ((claim.a === origin && claim.b === to) || (claim.a === to && claim.b === origin)),
    );
    const length = (a: string, b: string) =>
      findClaim(
        facts,
        'length-sq',
        (claim) => claim.segment.includes(a) && claim.segment.includes(b) && a !== b && radSign(claim.value) > 0,
      );
    const vm = length(vertex, midpoint),
      vb = length(vertex, from),
      bm = length(from, midpoint);
    return translated && division && vm && vb && bm ? [translated, division, vm, vb, bm] : null;
  },
  conclude(_snapshot, { point, vertex }, premises) {
    const vm = premises[2],
      vb = premises[3],
      bm = premises[4];
    if (vm.kind !== 'length-sq' || vb.kind !== 'length-sq' || bm.kind !== 'length-sq') return null;
    const value = radSub(radMulRat(radAdd(vm.value, bm.value), rat(2)), vb.value);
    const bx = radMulRat(bm.value, rat(4));
    const projection = radSub(radAdd(vb.value, bx), value);
    if (radSign(value) <= 0 || radSign(radSub(radMulRat(radMul(vb.value, bx), rat(4)), radSquare(projection))) <= 0) return null;
    return result({ kind: 'length-sq', segment: [vertex, point], value });
  },
});

export const TRANSLATION_RULES = [constructionTranslation, incidenceTranslation, metricTranslationLength] as const;
