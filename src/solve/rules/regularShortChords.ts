/** Rotation by two sectors carries one short chord of a regular hexagon to the others of its triangle. */
import { radFromInt, radMul, radSign } from '../../math/rad';
import { factKey } from '../claim/identity';
import type { Claim, Cycle, LineRef, RuleBinding } from '../claim/types';
import { findClaim, makeRule, result, sameLine } from './pilotIncidence';
import { theoremLength } from './theoremDeclaration';

type Binding = Extract<RuleBinding, { kind: 'regular.hexagon-short-chords' }>;

export function regularShortChordFrame({ cycle, start }: Pick<Binding, 'cycle' | 'start'>) {
  if (cycle.length !== 6 || new Set(cycle).size !== 6) return null;
  const index = cycle.indexOf(start);
  if (index === -1) return null;
  const [a, , c, d, e] = cycle.map((_, offset) => cycle[(index + offset) % 6]);
  const chords: readonly LineRef[] = [
    [a, c],
    [c, e],
    [e, a],
  ];
  return { chords, diameter: [a, d] as LineRef, side: [c, d] as LineRef, right: [a, c, d] as const };
}

/** The checked right angle and the measured short chord belong to the same hexagon triangle. */
export function regularShortChordRightFrame(
  binding: Binding | Extract<RuleBinding, { kind: 'regular.side-altitude' }>,
  used: readonly Claim[],
  angles: readonly RuleBinding[],
) {
  const measured = used.filter((claim) => claim.kind === 'length-sq');
  if (measured.length !== 1 || binding.cycle.length !== 6) return;
  const [chord] = measured;
  const checkedChord =
    binding.kind === 'regular.hexagon-short-chords'
      ? regularShortChordFrame(binding)?.chords.some((segment) => sameLine(chord.segment, segment))
      : binding.side.includes(binding.foot) && sameLine(chord.segment, [binding.vertex, binding.foot]);
  if (!checkedChord) return;
  const ring = factKey({ kind: 'regular-polygon', cycle: binding.cycle });
  for (const angle of angles) {
    if (
      binding.kind === 'regular.side-altitude' &&
      angle.kind === 'regular.side-altitude' &&
      angle.vertex === binding.vertex &&
      angle.foot === binding.foot &&
      sameLine(angle.side, binding.side) &&
      factKey({ kind: 'regular-polygon', cycle: angle.cycle }) === ring
    ) {
      for (const cycle of [binding.cycle, [...binding.cycle].reverse()]) {
        const frame = regularShortChordFrame({ cycle, start: binding.vertex });
        if (frame?.right[1] === binding.foot && sameLine(frame.side, binding.side)) return frame;
      }
    }
    if (angle.kind !== 'regular.inscribed-right-angle' || factKey({ kind: 'regular-polygon', cycle: angle.cycle }) !== ring) continue;
    if (!chord.segment.includes(angle.vertex)) continue;
    const start = chord.segment.find((point) => point !== angle.vertex)!;
    for (const cycle of [binding.cycle, [...binding.cycle].reverse()]) {
      const frame = regularShortChordFrame({ cycle, start });
      if (frame?.right[1] === angle.vertex && sameLine(frame.diameter, angle.diameter)) return frame;
    }
  }
}

/** A length request selects the parity of the three alternating vertices. */
export function regularShortChordRole(cycle: Cycle, segment: LineRef) {
  for (const start of cycle.slice(0, 2)) {
    const binding: Binding = { kind: 'regular.hexagon-short-chords', cycle, start };
    const frame = regularShortChordFrame(binding);
    if (frame?.chords.some((chord) => sameLine(chord, segment)))
      return {
        binding,
        premises: [{ kind: 'regular-polygon' as const, cycle }, theoremLength(...frame.side)],
        conditions: ['positive-lengths'] as const,
      };
  }
  return null;
}

export const regularShortChords = makeRule({
  id: 'regular.hexagon-short-chords',
  family: 'planimetry',
  chapter: 'planimetry',
  cost: 1,
  print: 'step',
  backwardKinds: ['length-sq'],
  *backward(view) {
    const goal = view.goal;
    if (goal.kind !== 'length-sq') return;
    for (const claim of view.factsOfKind?.('regular-polygon') ?? view.facts ?? []) {
      if (!view.spend()) return;
      if (claim.kind !== 'regular-polygon') continue;
      const role = regularShortChordRole(claim.cycle, goal.segment);
      if (role) yield role;
    }
  },
  theorem: {
    backwardEarly: true,
    backwardFacts: ['regular-polygon'],
    reads: ['regular-polygon', 'length-sq'],
    outputKinds: ['length-sq'],
    outputs: (binding) => regularShortChordFrame(binding)?.chords.map((chord) => theoremLength(...chord)),
    dependencies: ({ cycle }) => ({ points: cycle, planes: [] }),
  },
  *bindings(view) {
    for (const binding of view.requestedBindings ?? []) {
      if (!view.spend()) return;
      if (binding.kind === 'regular.hexagon-short-chords') yield binding;
    }
  },
  hypotheses(_snapshot, binding, facts) {
    const frame = regularShortChordFrame(binding);
    const side = frame && findClaim(facts, 'length-sq', (claim) => sameLine(claim.segment, frame.side) && radSign(claim.value) > 0);
    return side ? [{ kind: 'regular-polygon', cycle: binding.cycle }, side] : null;
  },
  conclude(_snapshot, binding, premises) {
    const frame = regularShortChordFrame(binding);
    const side = premises[1];
    if (!frame || side.kind !== 'length-sq') return null;
    const value = radMul(radFromInt(3), side.value);
    return result(...frame.chords.map((segment): Claim => ({ kind: 'length-sq', segment, value })));
  },
});
