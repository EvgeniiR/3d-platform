/** Read established perpendicular feet and distances without introducing points. */
import { RAD_ZERO, radSign } from '../../math/rad';
import { incrementalDistanceRoots } from './incrementalDistances';
import { compare } from '../claim/identity';
import type { Claim } from '../claim/types';
import { direction, findClaim, line, makeRule, orthogonal, result, sameLine } from './pilotIncidence';

export const projectionFootLine = makeRule({
  id: 'projection.foot-line',
  theorem: {
    inverse: incrementalDistanceRoots,
    outputKinds: ['foot-line'],
    reads: ['on-line', 'orthogonal-directions'],
    outputs: (binding) => {
      return [{ kind: 'foot-line', point: binding.point, line: binding.line, foot: binding.foot }];
    },
    dependencies: (binding) => ({ points: [binding.point, ...binding.line, binding.foot], planes: [] }),
  },
  family: 'definition',
  chapter: 'perpendicularity',
  cost: 0,
  *bindings(view) {
    const members = new Map<string, Extract<Claim, { kind: 'on-line' }>[]>();
    const normals: Extract<Claim, { kind: 'orthogonal-directions' }>[] = [];
    for (const { claim } of view.facts) {
      if (!view.spend()) return;
      if (claim.kind === 'on-line') {
        const key = JSON.stringify(line(...claim.line));
        members.set(key, [...(members.get(key) ?? []), claim]);
      }
      if (claim.kind === 'orthogonal-directions') normals.push(claim);
    }
    for (const normal of normals)
      for (const [carrier, perpendicular] of [
        [normal.first, normal.second],
        [normal.second, normal.first],
      ] as const)
        for (const member of members.get(JSON.stringify(line(...carrier))) ?? []) {
          if (!view.spend()) return;
          if (perpendicular.includes(member.point))
            yield {
              kind: 'projection.foot-line',
              point: perpendicular[0] === member.point ? perpendicular[1] : perpendicular[0],
              foot: member.point,
              line: line(...carrier),
            };
        }
  },
  hypotheses(snapshot, binding) {
    return direction(snapshot, binding.line) && direction(snapshot, [binding.point, binding.foot])
      ? [{ kind: 'on-line', point: binding.foot, line: binding.line }, orthogonal(line(binding.point, binding.foot), binding.line)]
      : null;
  },
  conclude: (_snapshot, binding) => result({ kind: 'foot-line', point: binding.point, line: binding.line, foot: binding.foot }),
});

export const distanceToLine = makeRule({
  id: 'distance.to-line',
  theorem: {
    inverse: incrementalDistanceRoots,
    outputKinds: ['distance-to-line-sq'],
    reads: ['on-line', 'foot-line', 'length-sq'],
    outputs: (binding) => {
      return [{ kind: 'distance-to-line-sq', point: binding.point, line: binding.line }];
    },
    dependencies: (binding) => ({ points: [binding.point, ...binding.line, binding.foot], planes: [] }),
  },
  family: 'definition',
  chapter: 'perpendicularity',
  cost: 0,
  *bindings(view) {
    // Only established feet or incidences propose a reading; a coordinate match never does.
    for (const { claim } of [...view.facts].sort((a, b) => compare(a.key, b.key))) {
      if (!view.spend()) return;
      if (claim.kind === 'foot-line') yield { kind: 'distance.to-line', point: claim.point, line: claim.line, foot: claim.foot };
      if (claim.kind === 'on-line') yield { kind: 'distance.to-line', point: claim.point, line: claim.line, foot: claim.point };
    }
  },
  hypotheses(snapshot, binding, facts) {
    if (!direction(snapshot, binding.line)) return null;
    if (binding.foot === binding.point) return [{ kind: 'on-line', point: binding.point, line: binding.line }];
    if (!direction(snapshot, [binding.point, binding.foot])) return null;
    const length = findClaim(
      facts,
      'length-sq',
      (claim) => sameLine(claim.segment, [binding.point, binding.foot]) && radSign(claim.value) > 0,
    );
    if (!length) return null;
    for (const foot of facts) {
      if (foot.kind !== 'foot-line' || foot.point !== binding.point || foot.foot !== binding.foot) continue;
      if (sameLine(foot.line, binding.line)) return [foot, length];
      const memberships = binding.line.map((point) =>
        findClaim(facts, 'on-line', (claim) => claim.point === point && sameLine(claim.line, foot.line)),
      );
      if (memberships.every((claim) => claim !== undefined)) return [foot, length, ...memberships];
    }
    return null;
  },
  conclude(_snapshot, binding, premises) {
    const measured = premises[1];
    return result({
      kind: 'distance-to-line-sq',
      point: binding.point,
      line: binding.line,
      value: binding.point === binding.foot ? RAD_ZERO : (measured as Extract<Claim, { kind: 'length-sq' }>).value,
    });
  },
});

export const DISTANCE_READING_RULES = [projectionFootLine, distanceToLine] as const;
