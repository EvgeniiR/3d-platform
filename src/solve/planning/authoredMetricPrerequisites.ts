/** Checked division/transfer productions over admitted carrier groups and their finite authored ancestry. */
import { equalSegmentObligation } from '../rules/metricTransferSchema';
import { canonicalLine, compare, stableKey } from '../claim/identity';
import { factShape } from '../claim/factShape';
import { RAD_ONE, radEq, radIsZero } from '../../math/rad';
import { holds } from '../claim/truth';
import type { BackwardObligation, BackwardView, Claim, ClaimPattern, LineRef, RuleBinding, RuleSpec, ProofSnapshot } from '../claim/types';
import type { metricGoalCapability } from './structure/metricGoalCapabilities';

type Capability = NonNullable<ReturnType<typeof metricGoalCapability>>;
export const AUTHORED_PREREQUISITE_RULES = [
  'incidence.affine',
  'metric.division-length',
  'metric.division-pair',
  'metric.affine-length',
  'section.division-solve',
  'section.division-scale',
  'section.scale-length',
  'metric.equal-segment',
  'section.collinear-directions',
  'parallel.midpoint-transfer',
  'section.parallel-division-transfer',
  'parallel.transitive',
  'perpendicular.parallel-normal',
] as const;
const lineKey = (line: LineRef) => stableKey(canonicalLine(line));
const same = (a: LineRef, b: LineRef) => lineKey(a) === lineKey(b);
const length = (segment: LineRef): ClaimPattern => ({ kind: 'length-sq', segment: canonicalLine(segment) });
const row = (binding: RuleBinding, premises: readonly ClaimPattern[]): BackwardObligation => ({ binding, premises, conditions: [] });
type Transfer = Extract<Claim, { kind: 'directed-scale' | 'equal-directed-segments' | 'equal-length' }>;
type Division = Extract<Claim, { kind: 'division' }>;
type DirectionRelation = Extract<Claim, { kind: 'parallel-directions' | 'equal-directed-segments' }>;

export function authoredMetricPrerequisites(
  snapshot: ProofSnapshot,
  capability: Capability,
  available: ReadonlyMap<string, RuleSpec>,
  primitive: readonly Claim[],
  spend: () => boolean,
  retainOutput: () => boolean,
) {
  const transfers = new Map<string, { claim: Transfer; other: LineRef }[]>();
  const scales = new Map<string, BackwardObligation[]>();
  const directions = new Map<string, { claim: DirectionRelation; other: LineRef }[]>();
  const index = (claim: Transfer) => {
    for (const [target, other] of [
      [claim.first, claim.second],
      [claim.second, claim.first],
    ] as const) {
      const key = lineKey(target),
        entries = transfers.get(key) ?? [];
      entries.push({ claim, other: canonicalLine(other) });
      transfers.set(key, entries);
    }
  };
  for (const claim of primitive) {
    if (!spend()) break;
    if (claim.kind === 'equal-directed-segments' || claim.kind === 'equal-length' || claim.kind === 'directed-scale') index(claim);
    if (claim.kind === 'equal-directed-segments' || claim.kind === 'parallel-directions')
      for (const [first, other] of [
        [claim.first, claim.second],
        [claim.second, claim.first],
      ] as const) {
        if (!spend()) break;
        const key = lineKey(first),
          entries = directions.get(key) ?? [];
        entries.push({ claim, other });
        directions.set(key, entries);
      }
  }
  for (const division of capability.divisions) {
    if (!spend()) break;
    const binding: RuleBinding = { kind: 'section.division-scale', division: { point: division.point, a: division.a, b: division.b } };
    const checked = available.get(binding.kind)?.check(snapshot, binding, [division]);
    // Index original theorem outputs as requests; inference and replay must obtain the division premise from its producer.
    for (const claim of checked?.outputs ?? []) {
      if (!spend()) break;
      if (claim.kind !== 'directed-scale') continue;
      if (!retainOutput()) break;
      index(claim);
      const key = factShape(claim),
        rows = scales.get(key) ?? [];
      rows.push(row(binding, [division]));
      scales.set(key, rows);
    }
  }
  const authored = new Map(capability.divisions.map((division) => [division.point, division]));
  const carrierKeys = new Set(capability.carrierGroups.map((group) => lineKey(group.line)));
  const depths = new Map<string, number>();
  const depth = (point: string): number => {
    if (depths.has(point)) return depths.get(point)!;
    const division = authored.get(point);
    const value = division ? 1 + Math.max(depth(division.a), depth(division.b)) : 0;
    depths.set(point, value);
    return value;
  };
  const segmentDepth = (line: LineRef) => Math.max(...line.map(depth));
  const normalized = new Map<string, Division>();
  const normalizationRows = new Map<string, BackwardObligation>();
  const ref = ({ point, a, b }: Division) => ({ point, a, b });
  /** Compose at most two already checked affine equations per step; no coordinate share enters the proof. */
  const solve = (
    equations: readonly [Division, Division],
    target: { point: string; a: string; b: string },
    pay: () => boolean,
  ): Division | undefined => {
    const existing = equations.find((division) => division.point === target.point && same([division.a, division.b], [target.a, target.b]));
    if (existing) return existing;
    if (!pay() || !spend()) return;
    const binding: RuleBinding = { kind: 'section.division-solve', equations: [ref(equations[0]), ref(equations[1])], target };
    const checked = available.get(binding.kind)?.check(snapshot, binding, equations);
    const output = checked?.outputs.find((claim): claim is Division => claim.kind === 'division');
    if (!output) return;
    const key = factShape(output);
    if (normalizationRows.has(key)) return output;
    if (!retainOutput()) return;
    normalizationRows.set(key, row(binding, equations));
    return output;
  };
  /** A preferred carrier follows definition ancestry, including carriers joining two earlier authored points. */
  const normalize = (point: string, pay: () => boolean): Division | undefined => {
    const division = authored.get(point);
    if (!division) return;
    if (normalized.has(point)) return normalized.get(point);
    // The admitted DAG guarantees decreasing ancestry here. The original equation is always a valid fallback.
    normalized.set(point, division);
    if (!pay() || !spend()) return division;
    const first = normalize(division.a, pay),
      second = normalize(division.b, pay);
    const carrier =
      first && ([first.a, first.b].includes(division.b) || (second && same([first.a, first.b], [second.a, second.b])))
        ? canonicalLine([first.a, first.b])
        : second && [second.a, second.b].includes(division.a)
          ? canonicalLine([second.a, second.b])
          : null;
    if (!carrier || same(carrier, [division.a, division.b])) return division;
    let output: Division | undefined;
    if (carrier.includes(division.a) && second) output = solve([division, second], { point, a: carrier[0], b: carrier[1] }, pay);
    else if (carrier.includes(division.b) && first) output = solve([division, first], { point, a: carrier[0], b: carrier[1] }, pay);
    else if (first && second) {
      // Rebase one parent, then the child, then restore the ancestor carrier. Each intermediate has four IDs at most.
      // A degenerate proposed carrier is rejected by the original checker; try the other endpoint in that case.
      for (const anchor of carrier) {
        const rebasedParent = solve([first, second], { point: division.a, a: anchor, b: division.b }, pay);
        if (!rebasedParent) continue;
        const rebasedChild = solve([division, rebasedParent], { point, a: anchor, b: division.b }, pay);
        if (!rebasedChild) continue;
        output = solve([rebasedChild, second], { point, a: carrier[0], b: carrier[1] }, pay);
        if (output) break;
      }
    }
    if (output) normalized.set(point, output);
    return normalized.get(point);
  };
  const located = (point: string, carrier: LineRef, pay: () => boolean): ClaimPattern | undefined => {
    if (carrier.includes(point)) return { kind: 'on-line', point, line: carrier };
    const definition = authored.get(point),
      division = normalize(point, pay);
    return division && same([division.a, division.b], carrier)
      ? division
      : definition && same([definition.a, definition.b], carrier)
        ? definition
        : undefined;
  };
  const transported = new Map<string, readonly { obligation: BackwardObligation; relation: DirectionRelation }[]>();
  /** Only the two endpoints of a demanded carrier open equal-share transport roles. */
  const transport = (target: LineRef, pay: () => boolean) => {
    const key = lineKey(target);
    if (transported.has(key)) return transported.get(key)!;
    const rows: { obligation: BackwardObligation; relation: DirectionRelation }[] = [];
    const seen = new Set<string>();
    const variants = (point: string) => [
      ...new Map(
        [authored.get(point), normalize(point, pay)]
          .filter((division): division is Division => !!division)
          .map((division) => [factShape(division), division]),
      ).values(),
    ];
    for (const first of variants(target[0]))
      for (const second of variants(target[1]))
        for (const { claim } of directions.get(lineKey([first.a, first.b])) ?? []) {
          if (!pay() || !spend()) return rows;
          if (claim.kind !== 'equal-directed-segments') continue;
          for (const [a, b] of [
            [claim.first, claim.second],
            [claim.second, claim.first],
          ] as const) {
            if (!same(a, [first.a, first.b]) || !same(b, [second.a, second.b])) continue;
            for (const kind of ['parallel.midpoint-transfer', 'section.parallel-division-transfer'] as const) {
              if (!pay() || !spend()) return rows;
              const binding: RuleBinding = { kind, a: a[0], b: a[1], p: b[0], q: b[1], h: first.point, m: second.point };
              const premises: readonly Claim[] = [claim, first, second];
              const checked = available.get(kind)?.check(snapshot, binding, premises);
              for (const relation of checked?.outputs ?? []) {
                if (relation.kind !== 'parallel-directions' && relation.kind !== 'equal-directed-segments') continue;
                const identity = stableKey([binding, relation]);
                if (seen.has(identity)) continue;
                if (!retainOutput()) return rows;
                seen.add(identity);
                rows.push({ obligation: row(binding, premises), relation });
              }
            }
          }
        }
    transported.set(key, rows);
    return rows;
  };
  return function* (view: BackwardView): Iterable<BackwardObligation> {
    const { goal, snapshot } = view;
    const emit = function* (obligation: BackwardObligation) {
      if (available.has(obligation.binding.kind) && view.spend()) yield obligation;
    };
    for (const obligation of scales.get(factShape(goal)) ?? []) yield* emit(obligation);
    const normalization = normalizationRows.get(factShape(goal));
    if (normalization) yield* emit(normalization);
    if (goal.kind === 'parallel-directions' || goal.kind === 'equal-directed-segments')
      for (const [target, reference] of [
        [goal.first, goal.second],
        [goal.second, goal.first],
      ] as const)
        for (const { obligation, relation } of transport(target, view.spend)) {
          if (!view.spend()) return;
          if (factShape(relation) === factShape(goal)) yield* emit(obligation);
          if (goal.kind !== 'parallel-directions' || relation.kind !== 'parallel-directions') continue;
          const via = same(relation.first, target) ? relation.second : relation.first;
          if (same(via, reference)) continue;
          for (const entry of directions.get(lineKey(reference)) ?? []) {
            if (!view.spend()) return;
            if (!same(entry.other, via)) continue;
            yield* emit(
              row(
                { kind: 'parallel.transitive', first: canonicalLine(target), via: canonicalLine(via), second: canonicalLine(reference) },
                [{ kind: 'parallel-directions', first: canonicalLine(target), second: canonicalLine(via) }, entry.claim],
              ),
            );
          }
        }
    if (goal.kind === 'on-line' || goal.kind === 'in-plane') {
      const division = authored.get(goal.point);
      if (division) {
        const carrier =
          goal.kind === 'on-line' ? { kind: 'line' as const, line: goal.line } : { kind: 'plane' as const, plane: goal.plane };
        const member = (point: string): ClaimPattern =>
          goal.kind === 'on-line' ? { kind: 'on-line', point, line: goal.line } : { kind: 'in-plane', point, plane: goal.plane };
        const parents = radIsZero(division.t) ? [division.a] : radEq(division.t, RAD_ONE) ? [division.b] : [division.a, division.b];
        const memberships = parents.map(member);
        if (memberships.every((claim) => holds(snapshot, claim as Claim)))
          yield* emit(row({ kind: 'incidence.affine', point: goal.point, carrier }, [division, ...memberships]));
      }
    }
    if (goal.kind === 'length-sq') {
      const target = canonicalLine(goal.segment);
      const maximumDepth = segmentDepth(target);
      for (const point of target) {
        if (!view.spend()) return;
        const division = authored.get(point);
        if (!division || depth(point) !== maximumDepth) continue;
        const other = target.find((point) => point !== division.point);
        if (!other) continue;
        if ([division.a, division.b].includes(other))
          yield* emit(
            row({ kind: 'metric.division-length', point: division.point, a: division.a, b: division.b }, [
              division,
              length([division.a, division.b]),
            ]),
          );
        // Every prerequisite decreases the descending pair of endpoint ancestry depths; eliminate a deepest endpoint only.
        else if (!holds(snapshot, { kind: 'on-line', point: other, line: [division.a, division.b] }))
          yield* emit(
            row({ kind: 'metric.affine-length', point: division.point, a: division.a, b: division.b, vertex: other }, [
              division,
              length([other, division.a]),
              length([other, division.b]),
              length([division.a, division.b]),
            ]),
          );
      }
      for (const { claim, other } of transfers.get(lineKey(target)) ?? []) {
        if (!view.spend()) return;
        if (same(target, other)) continue;
        // Equality transfers serve the admitted authored carriers; other native metrics keep the Stage 3 primitive/Pythagoras language.
        // All checked primitive witnesses for each carrier remain eligible. Directed scale transfers descend through definition ancestry.
        if (claim.kind === 'directed-scale' ? segmentDepth(target) <= segmentDepth(other) : !carrierKeys.has(lineKey(target))) continue;
        if (claim.kind === 'directed-scale')
          yield* emit(row({ kind: 'section.scale-length', first: target, second: other }, [claim, length(other)]));
        if (claim.kind !== 'directed-scale') {
          const obligation = equalSegmentObligation(other, target, claim);
          if (obligation) yield* emit(obligation);
        }
      }
      // Normalize only the demanded endpoints. A long ancestry uses several independently replayed two-equation steps.
      const carriers = new Map<string, LineRef>();
      for (const point of target) {
        const original = authored.get(point),
          division = normalize(point, view.spend);
        for (const entry of [division, original])
          if (entry) {
            const carrier = canonicalLine([entry.a, entry.b]);
            carriers.set(lineKey(carrier), carrier);
          }
      }
      for (const carrier of carriers.values()) {
        if (!view.spend()) return;
        const first = located(target[0], carrier, view.spend),
          second = located(target[1], carrier, view.spend);
        if (first && second && (authored.has(target[0]) || authored.has(target[1])))
          yield* emit(
            row({ kind: 'metric.division-pair', first: target[0], second: target[1], a: carrier[0], b: carrier[1] }, [
              first,
              second,
              length(carrier),
            ]),
          );
      }
    }
    if (goal.kind !== 'parallel-directions' && goal.kind !== 'line-perp-plane') return;
    for (const group of capability.carrierGroups) {
      if (!view.spend()) return;
      const carrier = group.line;
      // Immediate-parent groups index candidate carriers; recursive checked incidence supplies descendant memberships.
      const onCarrier = (point: string) => holds(snapshot, { kind: 'on-line', point, line: carrier });
      if (goal.kind === 'parallel-directions' && [...goal.first, ...goal.second].every(onCarrier)) {
        const [first, second] = [canonicalLine(goal.first), canonicalLine(goal.second)].sort((a, b) => compare(lineKey(a), lineKey(b)));
        yield* emit(
          row(
            { kind: 'section.collinear-directions', first, second, carrier },
            [...new Set([...first, ...second])].map((point) => ({ kind: 'on-line', point, line: carrier })),
          ),
        );
      }
      if (
        goal.kind === 'line-perp-plane' &&
        segmentDepth(carrier) < segmentDepth(goal.line) &&
        !same(goal.line, carrier) &&
        goal.line.every(onCarrier)
      ) {
        const normal = { kind: 'line-perp-plane' as const, line: carrier, plane: goal.plane };
        if (holds(snapshot, normal))
          yield* emit(
            row({ kind: 'perpendicular.parallel-normal', line: canonicalLine(goal.line), normal: carrier, plane: goal.plane }, [
              { kind: 'parallel-directions', first: canonicalLine(goal.line), second: carrier },
              normal,
            ]),
          );
      }
    }
  };
}
