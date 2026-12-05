/** Opposite vertices of an even regular polygon lie on a diameter through its proved centre. */
import { structuralIndex } from '../planning/structure';
import { acquireIndexedDefinition } from './incrementalObjects';
import { centreId } from '../planning/structure/virtualPoints';
import { radFromInt, radMul, radSign } from '../../math/rad';
import { compare } from '../claim/identity';
import type { Cycle, LineRef, ProofSnapshot, RuleBinding } from '../claim/types';
import { direction, line, makeRule, result, sameLine } from './pilotIncidence';

function antipodal(cycle: Cycle, diameter: LineRef): boolean {
  const n = cycle.length,
    first = cycle.indexOf(diameter[0]),
    second = cycle.indexOf(diameter[1]);
  return [4, 6, 8, 12].includes(n) && new Set(cycle).size === n && first >= 0 && second >= 0 && Math.abs(first - second) === n / 2;
}

export const regularDiameterIncidence = makeRule({
  id: 'regular.diameter-incidence',
  theorem: { forwardFacts: true, outputKinds: ['on-line'], reads: ['regular-polygon', 'polygon-centre'] },
  family: 'definition',
  chapter: 'planimetry',
  cost: 0,
  print: 'inline',
  *bindings(view) {
    for (const { claim } of [...view.facts].sort((a, b) => compare(a.key, b.key))) {
      if (!view.spend()) return;
      if (claim.kind !== 'polygon-centre' || ![4, 6, 8, 12].includes(claim.cycle.length)) continue;
      for (let at = 0; at < claim.cycle.length / 2; at++) {
        if (!view.spend()) return;
        yield {
          kind: 'regular.diameter-incidence',
          cycle: claim.cycle,
          centre: claim.point,
          diameter: line(claim.cycle[at], claim.cycle[at + claim.cycle.length / 2]),
        };
      }
    }
  },
  hypotheses(snapshot, { cycle, centre, diameter }) {
    if (!antipodal(cycle, diameter) || cycle.includes(centre) || !direction(snapshot, diameter)) return null;
    return [
      { kind: 'regular-polygon', cycle },
      { kind: 'polygon-centre', point: centre, cycle },
    ];
  },
  conclude: (_snapshot, { centre, diameter }) => result({ kind: 'on-line', point: centre, line: line(...diameter) }),
});

/** A diameter of a regular even polygon is twice its circumradius, with no triangle reconstruction. */
export const regularDiameter = makeRule({
  id: 'regular.diameter',
  theorem: {
    backwardEarly: true,
    outputKinds: ['length-sq'],
    reads: ['regular-polygon', 'polygon-centre', 'length-sq'],
    outputs: (binding) => [{ kind: 'length-sq', segment: binding.diameter }],
    dependencies: (binding) => ({ points: [...binding.cycle, binding.centre, ...binding.diameter], planes: [] }),
    *inverse(view) {
      if (view.goal.kind !== 'length-sq') return;
      const index = structuralIndex(view.snapshot());
      for (const ring of index.structure.rings) {
        if (!view.spend()) return;
        if (!ring.stated || !antipodal(ring.cycle, view.goal.segment)) continue;
        const proposed = index.centre(ring.cycle) ?? centreId(ring.cycle);
        if (!proposed) continue;
        const centre = yield* acquireIndexedDefinition(view, proposed, 'O', undefined, true);
        if (!centre) continue;
        yield {
          kind: 'row',
          obligation: {
            binding: { kind: 'regular.diameter', cycle: ring.cycle, centre, diameter: view.goal.segment },
            premises: [
              { kind: 'regular-polygon', cycle: ring.cycle },
              { kind: 'polygon-centre', point: centre, cycle: ring.cycle },
              { kind: 'length-sq', segment: line(centre, view.goal.segment[0]) },
            ],
            conditions: [],
          },
        };
      }
    },
  },
  family: 'planimetry',
  chapter: 'planimetry',
  cost: 1,
  *bindings(view) {
    for (const { claim } of view.facts) {
      if (!view.spend()) return;
      if (claim.kind !== 'polygon-centre') continue;
      for (let at = 0; at < claim.cycle.length / 2; at++) {
        const diameter = line(claim.cycle[at], claim.cycle[at + claim.cycle.length / 2]);
        if (antipodal(claim.cycle, diameter)) yield { kind: 'regular.diameter', cycle: claim.cycle, centre: claim.point, diameter };
      }
    }
  },
  hypotheses(snapshot, { cycle, centre, diameter }, facts) {
    if (!antipodal(cycle, diameter) || cycle.includes(centre) || !direction(snapshot, diameter)) return null;
    const radius = facts.find(
      (claim): claim is Extract<import('../claim/types').Claim, { kind: 'length-sq' }> =>
        claim.kind === 'length-sq' &&
        radSign(claim.value) > 0 &&
        diameter.some(
          (vertex) =>
            (claim.segment[0] === centre && claim.segment[1] === vertex) || (claim.segment[1] === centre && claim.segment[0] === vertex),
        ),
    );
    return radius ? [{ kind: 'regular-polygon', cycle }, { kind: 'polygon-centre', point: centre, cycle }, radius] : null;
  },
  conclude(_snapshot, { diameter }, premises) {
    const radius = premises[2];
    return radius.kind === 'length-sq'
      ? result({ kind: 'length-sq', segment: line(...diameter), value: radMul(radFromInt(4), radius.value) })
      : null;
  },
});

function validHexagonDiameter(
  snapshot: ProofSnapshot,
  { cycle, diameter, side }: Extract<RuleBinding, { kind: 'regular.hexagon-diameter' }>,
) {
  return (
    cycle.length === 6 &&
    antipodal(cycle, diameter) &&
    !!direction(snapshot, diameter) &&
    cycle.some((vertex, index) => sameLine([vertex, cycle[(index + 1) % cycle.length]], side))
  );
}

/** The six central triangles of a regular hexagon are equilateral, so a side is its circumradius. */
export const regularHexagonDiameter = makeRule({
  id: 'regular.hexagon-diameter',
  family: 'planimetry',
  chapter: 'planimetry',
  cost: 1,
  theorem: {
    backwardEarly: true,
    outputKinds: ['length-sq'],
    reads: ['regular-polygon', 'length-sq'],
    outputs: ({ diameter }) => [{ kind: 'length-sq', segment: diameter }],
    dependencies: ({ cycle, diameter, side }) => ({ points: [...cycle, ...diameter, ...side], planes: [] }),
    *inverse(view) {
      if (view.goal.kind !== 'length-sq') return;
      const diameter = view.goal.segment;
      for (const { stated, cycle } of structuralIndex(view.snapshot()).structure.rings) {
        if (!stated || cycle.length !== 6 || !antipodal(cycle, diameter)) continue;
        if (!view.spend()) return;
        const side = line(cycle[0], cycle[1]);
        yield {
          kind: 'row',
          obligation: {
            binding: { kind: 'regular.hexagon-diameter', cycle, diameter, side },
            premises: [
              { kind: 'regular-polygon', cycle },
              { kind: 'length-sq', segment: side },
            ],
            conditions: [],
          },
        };
      }
    },
  },
  *bindings() {},
  bound: {
    domain: (view, binding) => validHexagonDiameter(view.snapshot, binding),
    *select(view, { cycle, side }) {
      const regular = view.lookup({ kind: 'regular-polygon', cycle });
      if (!regular) return;
      for (const given of view.matchingShape({ kind: 'length-sq', segment: side }, (claim) => radSign(claim.value) > 0))
        yield [regular, given];
    },
  },
  hypotheses(snapshot, binding, facts) {
    if (!validHexagonDiameter(snapshot, binding)) return null;
    const { cycle, side } = binding;
    const given = facts.find(
      (claim): claim is Extract<import('../claim/types').Claim, { kind: 'length-sq' }> =>
        claim.kind === 'length-sq' && sameLine(claim.segment, side),
    );
    return given && radSign(given.value) > 0 ? [{ kind: 'regular-polygon', cycle }, given] : null;
  },
  conclude(_snapshot, { diameter }, premises) {
    const side = premises[1];
    return side.kind === 'length-sq'
      ? result({ kind: 'length-sq', segment: line(...diameter), value: radMul(radFromInt(4), side.value) })
      : null;
  },
});
