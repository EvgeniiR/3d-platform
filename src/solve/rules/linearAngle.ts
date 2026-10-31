import { incrementalAngleRoots } from './incrementalAngles';
import { compare, factKey } from '../claim/identity';
import type { AngleTarget, Claim, LineRef, RuleView } from '../claim/types';
import { RAD_ZERO } from '../../math/rad';
import { vCross, vIsZero } from '../../math/vec3';
import { boundPremises, direction, findClaim, makeRule, orthogonal, result, sameHalfPlane, sameLine } from './pilotIncidence';

const targetKey = (target: AngleTarget) => factKey({ kind: 'angle', target, value: { cosSquared: RAD_ZERO, cosSign: 0 } });
const angle = (facts: readonly Claim[], target: AngleTarget) =>
  findClaim(facts, 'angle', (claim) => targetKey(claim.target) === targetKey(target));
const on = (point: string, line: LineRef): Claim => ({ kind: 'on-line', point, line });
const inside = (point: string, plane: string): Claim => ({ kind: 'in-plane', point, plane });
const translation = (firstFoot: string, translated: string, secondFoot: string, second: string): Claim => ({
  kind: 'equal-directed-segments',
  first: [firstFoot, translated],
  second: [secondFoot, second],
});
interface Section {
  readonly edge: LineRef;
  readonly foot: string;
  readonly side: string;
}
function sections(view: RuleView): readonly Section[] | null {
  const result: Section[] = [];
  const memberships: (typeof view.facts)[number][] = [];
  for (const entry of view.facts) {
    if (!view.spend()) return null;
    if (entry.claim.kind === 'on-line') memberships.push(entry);
  }
  for (const { claim } of view.facts) {
    if (!view.spend()) return null;
    if (claim.kind !== 'orthogonal-directions') continue;
    for (const [edge, ray] of [
      [claim.first, claim.second],
      [claim.second, claim.first],
    ] as const)
      for (const { claim: member } of memberships) {
        if (!view.spend()) return null;
        if (member.kind === 'on-line' && sameLine(member.line, edge) && ray.includes(member.point))
          result.push({ edge, foot: member.point, side: ray.find((point) => point !== member.point)! });
      }
  }
  return result;
}

/** The selected half-plane rays retain their sign under an undirected edge reversal. */
export const angleLinearDihedral = makeRule({
  id: 'angle.linear-dihedral',
  theorem: {
    inverse: incrementalAngleRoots,
    outputs: (binding) => {
      return [{ kind: 'angle', target: { kind: 'dihedral', edge: binding.edge, first: binding.first, second: binding.second } }];
    },
    dependencies: (binding) => ({
      points: [...binding.edge, binding.first, binding.second, binding.firstFoot, binding.secondFoot, binding.translated],
      planes: [],
    }),
  },
  family: 'stereometry',
  chapter: 'perpendicularity',
  cost: 1,
  print: 'step',
  bound: {
    domain: ({ snapshot }, { edge, first, second, firstFoot, secondFoot }) =>
      !!direction(snapshot, edge) && !!direction(snapshot, [firstFoot, first]) && !!direction(snapshot, [secondFoot, second]),
    *select(view, { edge, first, second, firstFoot, secondFoot, translated }) {
      const sameOrigin = firstFoot === secondFoot && translated === second;
      const premises = boundPremises(view, [
        on(firstFoot, edge),
        orthogonal([firstFoot, first], edge),
        on(secondFoot, edge),
        orthogonal([secondFoot, second], edge),
        ...(sameOrigin ? [] : [translation(firstFoot, translated, secondFoot, second)]),
      ]);
      if (!premises) return;
      const target: AngleTarget = { kind: 'rays', at: firstFoot, first, second: translated };
      for (const measured of view.matching('angle', (claim) => targetKey(claim.target) === targetKey(target))) {
        if (!view.spend()) return;
        yield [...premises, measured];
      }
    },
  },
  *bindings(view) {
    const candidates = sections(view);
    if (!candidates) return;
    for (const first of candidates)
      for (const second of candidates) {
        if (!view.spend()) return;
        if (!sameLine(first.edge, second.edge)) continue;
        const translated = new Set<string>();
        if (first.foot === second.foot) translated.add(second.side);
        for (const { claim } of view.facts) {
          if (!view.spend()) return;
          if (claim.kind !== 'equal-directed-segments') continue;
          for (const [a, b] of [
            [claim.first, claim.second],
            [claim.second, claim.first],
          ] as const) {
            if (a[0] === first.foot && b[0] === second.foot && b[1] === second.side) translated.add(a[1]);
            if (a[1] === first.foot && b[1] === second.foot && b[0] === second.side) translated.add(a[0]);
          }
        }
        for (const point of [...translated].sort(compare)) {
          if (!view.spend()) return;
          yield {
            kind: 'angle.linear-dihedral',
            edge: first.edge,
            first: first.side,
            second: second.side,
            firstFoot: first.foot,
            secondFoot: second.foot,
            translated: point,
          };
        }
      }
  },
  hypotheses(snapshot, binding, facts) {
    const { edge, first, second, firstFoot, secondFoot, translated } = binding;
    if (!direction(snapshot, edge) || !direction(snapshot, [firstFoot, first]) || !direction(snapshot, [secondFoot, second])) return null;
    const measured = angle(facts, { kind: 'rays', at: firstFoot, first, second: translated });
    const sameOrigin = firstFoot === secondFoot && translated === second;
    return measured
      ? [
          on(firstFoot, edge),
          orthogonal([firstFoot, first], edge),
          on(secondFoot, edge),
          orthogonal([secondFoot, second], edge),
          ...(sameOrigin ? [] : [translation(firstFoot, translated, secondFoot, second)]),
          measured,
        ]
      : null;
  },
  conclude(_snapshot, { edge, first, second }, premises) {
    const measured = premises.at(-1)!;
    return measured.kind === 'angle'
      ? result({ kind: 'angle', target: { kind: 'dihedral', edge, first, second }, value: measured.value })
      : null;
  },
});

/** A plane angle explicitly folds the independently proved signed linear dihedral. */
export const anglePlanes = makeRule({
  id: 'angle.planes',
  theorem: {
    inverse: incrementalAngleRoots,
    outputs: (binding) => {
      return [{ kind: 'angle', target: { kind: 'planes', first: binding.first, second: binding.second } }];
    },
    dependencies: (binding) => ({
      points: [...binding.edge, binding.firstSide, binding.secondSide],
      planes: [binding.first, binding.second],
    }),
  },
  family: 'definition',
  chapter: 'perpendicularity',
  cost: 0,
  print: 'step',
  bound: {
    domain({ snapshot }, { first, second, edge, firstSide, secondSide }) {
      const axis = direction(snapshot, edge),
        a = direction(snapshot, [edge[0], firstSide]),
        b = direction(snapshot, [edge[0], secondSide]);
      return (
        first !== second &&
        !!snapshot.planes[first] &&
        !!snapshot.planes[second] &&
        !!axis &&
        !!a &&
        !!b &&
        !vIsZero(vCross(axis, a)) &&
        !vIsZero(vCross(axis, b))
      );
    },
    *select(view, { first, second, edge, firstSide, secondSide }) {
      const premises = boundPremises(view, [
        ...edge.map((point) => inside(point, first)),
        ...edge.map((point) => inside(point, second)),
        inside(firstSide, first),
        inside(secondSide, second),
      ]);
      if (!premises) return;
      const target: AngleTarget = { kind: 'dihedral', edge, first: firstSide, second: secondSide };
      for (const measured of view.matching('angle', (claim) => targetKey(claim.target) === targetKey(target))) {
        if (!view.spend()) return;
        yield [...premises, measured];
      }
    },
  },
  *bindings(view) {
    const planes = Object.keys(view.snapshot.planes).sort(compare);
    for (const { claim } of view.facts) {
      if (!view.spend()) return;
      if (claim.kind !== 'angle' || claim.target.kind !== 'dihedral') continue;
      for (const first of planes)
        for (const second of planes) {
          if (!view.spend()) return;
          if (first !== second)
            yield {
              kind: 'angle.planes',
              first,
              second,
              edge: claim.target.edge,
              firstSide: claim.target.first,
              secondSide: claim.target.second,
            };
        }
    }
  },
  hypotheses(snapshot, { first, second, edge, firstSide, secondSide }, facts) {
    const axis = direction(snapshot, edge),
      a = direction(snapshot, [edge[0], firstSide]),
      b = direction(snapshot, [edge[0], secondSide]);
    if (
      first === second ||
      !snapshot.planes[first] ||
      !snapshot.planes[second] ||
      !axis ||
      !a ||
      !b ||
      vIsZero(vCross(axis, a)) ||
      vIsZero(vCross(axis, b))
    )
      return null;
    const measured = angle(facts, { kind: 'dihedral', edge, first: firstSide, second: secondSide });
    return measured
      ? [
          ...edge.map((point) => inside(point, first)),
          ...edge.map((point) => inside(point, second)),
          inside(firstSide, first),
          inside(secondSide, second),
          measured,
        ]
      : null;
  },
  conclude(_snapshot, { first, second }, premises) {
    const measured = premises.at(-1)!;
    return measured.kind === 'angle'
      ? result({
          kind: 'angle',
          target: { kind: 'planes', first, second },
          value: { cosSquared: measured.value.cosSquared, cosSign: measured.value.cosSign === 0 ? 0 : 1 },
        })
      : null;
  },
});

/** A dihedral angle depends on its half-planes, not on the points chosen in them: a point of the same half-plane stands for it. */
export const angleDihedralHalfPlane = makeRule({
  id: 'angle.dihedral-half-plane',
  family: 'stereometry',
  chapter: 'perpendicularity',
  cost: 1,
  print: 'step',
  *bindings(view) {
    for (const b of view.requestedBindings ?? []) {
      if (!view.spend()) return;
      if (b.kind === 'angle.dihedral-half-plane') yield b;
    }
  },
  bound: {
    domain: ({ snapshot }, { edge, first, second, firstSame, secondSame }) =>
      !!direction(snapshot, edge) &&
      (first === firstSame || sameHalfPlane(snapshot, edge, first, firstSame)) &&
      (second === secondSame || sameHalfPlane(snapshot, edge, second, secondSame)),
    *select(view, { edge, firstSame, secondSame }) {
      const target: AngleTarget = { kind: 'dihedral', edge, first: firstSame, second: secondSame };
      for (const measured of view.matching('angle', (claim) => targetKey(claim.target) === targetKey(target))) {
        if (!view.spend()) return;
        yield [measured];
      }
    },
  },
  hypotheses(snapshot, { edge, first, second, firstSame, secondSame }, facts) {
    if (
      !direction(snapshot, edge) ||
      (first !== firstSame && !sameHalfPlane(snapshot, edge, first, firstSame)) ||
      (second !== secondSame && !sameHalfPlane(snapshot, edge, second, secondSame))
    )
      return null;
    const measured = angle(facts, { kind: 'dihedral', edge, first: firstSame, second: secondSame });
    return measured ? [measured] : null;
  },
  conclude(_snapshot, { edge, first, second }, premises) {
    const measured = premises[0];
    return measured.kind === 'angle'
      ? result({ kind: 'angle', target: { kind: 'dihedral', edge, first, second }, value: measured.value })
      : null;
  },
});

export const LINEAR_ANGLE_RULES = [angleLinearDihedral, angleDihedralHalfPlane, anglePlanes] as const;
