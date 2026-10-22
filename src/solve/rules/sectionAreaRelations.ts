/** Area relations consume complete incidence and metric certificates. */
import { RAD_ONE, radAdd, radDiv, radEq, radFromInt, radIsZero, radMul, radSign, radSqrt, radSquare, radSub } from '../../math/rad';
import { factKey } from '../claim/identity';
import type { Claim, Cycle, LineRef, ProofSnapshot, RuleBinding, RuleView } from '../claim/types';
import { direction, findClaim, line, makeRule, matchingShape, orthogonal, result, sameLine } from './pilotIncidence';

type AreaBinding = Extract<RuleBinding, { kind: 'section.area-homothety' | 'section.area-parallel-bases' }>;
const validCycle = (cycle: Cycle) => cycle.length >= 3 && cycle.length <= 40 && new Set(cycle).size === cycle.length;
const convex = (cycle: Cycle): Claim => ({ kind: 'convex-polygon', cycle });
const sameCycle = (first: Cycle, second: Cycle) => factKey(convex(first)) === factKey(convex(second));
const unique = (claims: readonly Claim[]) => [...new Map(claims.map((claim) => [factKey(claim), claim])).values()];

/** Reserve the finite hypothesis lookup work before makeRule runs the same schema independently. */
function* demanded<K extends AreaBinding['kind']>(view: RuleView, kind: K): Iterable<Extract<AreaBinding, { kind: K }>> {
  for (const binding of view.requestedBindings ?? []) {
    if (!view.spend()) return;
    if (binding.kind !== kind) continue;
    const roles = binding.kind === 'section.area-homothety' ? binding.first.length + 3 : 7;
    for (let role = 0; role < roles; role++) {
      if (!view.spend()) return;
      for (const _fact of view.facts) if (!view.spend()) return;
    }
    yield binding as Extract<AreaBinding, { kind: K }>;
  }
}
function homothety(
  snapshot: Parameters<typeof direction>[0],
  b: Extract<AreaBinding, { kind: 'section.area-homothety' }>,
  facts: readonly Claim[],
) {
  if (
    !validCycle(b.first) ||
    !validCycle(b.second) ||
    b.first.length !== b.second.length ||
    b.first.includes(b.apex) ||
    b.second.includes(b.apex)
  )
    return null;
  const first = findClaim(facts, 'convex-polygon', (claim) => sameCycle(claim.cycle, b.first));
  const second = findClaim(facts, 'convex-polygon', (claim) => sameCycle(claim.cycle, b.second));
  const area = findClaim(facts, 'polygon-area-sq', (claim) => sameCycle(claim.cycle, b.second) && radSign(claim.value) > 0);
  if (!first || !second || !area) return null;
  const divisions: Extract<Claim, { kind: 'division' }>[] = [];
  for (let i = 0; i < b.first.length; i++) {
    if (!direction(snapshot, [b.apex, b.second[i]])) return null;
    const division = findClaim(
      facts,
      'division',
      (claim) =>
        claim.point === b.first[i] && ((claim.a === b.apex && claim.b === b.second[i]) || (claim.a === b.second[i] && claim.b === b.apex)),
    );
    if (!division) return null;
    divisions.push(division);
  }
  const shares = divisions.map((claim) => (claim.a === b.apex ? claim.t : radSub(RAD_ONE, claim.t))),
    t = shares[0];
  if (radIsZero(t) || radEq(t, RAD_ONE) || shares.some((share) => !radEq(share, t))) return null;
  const output: Claim = { kind: 'polygon-area-sq', cycle: b.first, value: radMul(radSquare(radSquare(t)), area.value) };
  const premises = unique([first, second, area, ...divisions]);
  return premises.some((claim) => factKey(claim) === factKey(output)) ? null : { premises, output };
}
export const sectionAreaHomothety = makeRule({
  id: 'section.area-homothety',
  family: 'planimetry',
  chapter: 'planimetry',
  cost: 1,
  print: 'step',
  bindings: (view) => demanded(view, 'section.area-homothety'),
  hypotheses: (snapshot, binding, facts) => homothety(snapshot, binding, facts)?.premises ?? null,
  conclude(snapshot, binding, premises) {
    const checked = homothety(snapshot, binding, premises);
    return checked ? result(checked.output) : null;
  },
});

function parallelBasesHypotheses(
  snapshot: ProofSnapshot,
  { cycle, bases, vertex, foot }: Extract<AreaBinding, { kind: 'section.area-parallel-bases' }>,
  length: (segment: LineRef) => Extract<Claim, { kind: 'length-sq' }> | undefined,
): readonly Claim[] | null {
  if (
    cycle.length !== 4 ||
    !validCycle(cycle) ||
    !bases[1].includes(vertex) ||
    vertex === foot ||
    !direction(snapshot, bases[0]) ||
    !direction(snapshot, bases[1]) ||
    !direction(snapshot, [vertex, foot])
  )
    return null;
  const edge = (line: LineRef) => cycle.findIndex((point, i) => sameLine(line, [point, cycle[(i + 1) % 4]]));
  const first = edge(bases[0]),
    second = edge(bases[1]);
  if (first < 0 || second < 0 || (first + 2) % 4 !== second) return null;
  const [u, v, h] = [...bases, [vertex, foot] as const].map(length);
  if (!u || !v || !h || !radSqrt(radMul(u.value, v.value))) return null;
  return [
    convex(cycle),
    { kind: 'parallel-directions', first: bases[0], second: bases[1] },
    { kind: 'on-line', point: foot, line: bases[0] },
    orthogonal([vertex, foot], bases[0]),
    u,
    v,
    h,
  ];
}
export const sectionAreaParallelBases = makeRule({
  id: 'section.area-parallel-bases',
  family: 'planimetry',
  chapter: 'planimetry',
  cost: 1,
  print: 'step',
  *bindings(view) {
    // Explicit requests remain optional acceleration; the theorem's mathematical
    // roles can be enumerated from any proved quadrilateral and known altitude.
    for (const binding of view.requestedBindings ?? []) {
      if (!view.spend()) return;
      if (binding.kind === 'section.area-parallel-bases') yield binding;
    }
    // One stable projection preserves the original fact order within each line.
    const members = new Map<string, Extract<Claim, { kind: 'on-line' }>[]>();
    const polygons: Extract<Claim, { kind: 'convex-polygon' }>[] = [];
    for (const { claim } of view.facts) {
      if (!view.spend('index')) return;
      if (claim.kind === 'convex-polygon' && claim.cycle.length === 4) polygons.push(claim);
      if (claim.kind !== 'on-line' || claim.line[0] === claim.line[1]) continue;
      const key = JSON.stringify(line(...claim.line));
      const bucket = members.get(key);
      if (bucket) bucket.push(claim);
      else members.set(key, [claim]);
    }
    for (const claim of polygons) {
      if (!view.spend()) return;
      if (view.requestedPolygons && !view.requestedPolygons.some((cycle) => sameCycle(cycle, claim.cycle))) continue;
      const cycle = claim.cycle as readonly [string, string, string, string];
      for (let at = 0; at < 4; at++) {
        if (!view.spend()) return;
        const first = [cycle[at], cycle[(at + 1) % 4]] as const;
        const second = [cycle[(at + 2) % 4], cycle[(at + 3) % 4]] as const;
        for (const incidence of members.get(JSON.stringify(line(...first))) ?? []) {
          if (!view.spend()) return;
          for (const vertex of second) {
            if (!view.spend()) return;
            if (vertex !== incidence.point)
              yield { kind: 'section.area-parallel-bases', cycle, bases: [first, second], vertex, foot: incidence.point };
          }
        }
      }
    }
  },
  hypotheses(snapshot, binding, facts) {
    return parallelBasesHypotheses(snapshot, binding, (segment) =>
      findClaim(facts, 'length-sq', (claim) => sameLine(claim.segment, segment) && radSign(claim.value) > 0),
    );
  },
  discoveryHypotheses(view, binding) {
    return parallelBasesHypotheses(view.snapshot, binding, (segment) => {
      for (const claim of matchingShape<'length-sq'>(view, { kind: 'length-sq', segment }, (claim) => radSign(claim.value) > 0))
        return claim;
    });
  },
  conclude(_snapshot, { cycle }, premises) {
    const [u, v, h] = premises.slice(4);
    if (u.kind !== 'length-sq' || v.kind !== 'length-sq' || h.kind !== 'length-sq') return null;
    const product = radSqrt(radMul(u.value, v.value));
    return product
      ? result({
          kind: 'polygon-area-sq',
          cycle,
          value: radDiv(radMul(h.value, radAdd(radAdd(u.value, v.value), radMul(radFromInt(2), product))), radFromInt(4))!,
        })
      : null;
  },
});
export const SECTION_AREA_RELATION_RULES = [sectionAreaHomothety, sectionAreaParallelBases] as const;
