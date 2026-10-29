/** A plane perpendicular to a line contains the projection of each of its points onto that line. */
import { holds } from '../claim/truth';
import type { Claim } from '../claim/types';
import { boundPremises, direction, makeRule, planeNormal, position, result, sameLine } from './pilotIncidence';

export const incidenceNormalProjection = makeRule({
  id: 'incidence.normal-projection',
  theorem: {
    outputs: (binding) => {
      return [{ kind: 'in-plane', point: binding.foot, plane: binding.plane }];
    },
    dependencies: (binding) => ({ points: [binding.point, binding.foot, ...binding.line], planes: [binding.plane] }),
  },
  family: 'stereometry',
  chapter: 'perpendicularity',
  cost: 1,
  print: 'step',
  backwardKinds: ['in-plane'],
  *backward({ snapshot, goal, spend }) {
    if (goal.kind !== 'in-plane') return;
    const definition = snapshot.points[goal.point]?.definition;
    if (
      definition?.kind !== 'foot-line' ||
      !holds(snapshot, { kind: 'line-perp-plane', line: definition.line, plane: goal.plane }) ||
      !spend()
    )
      return;
    const binding = {
      kind: 'incidence.normal-projection' as const,
      point: definition.point,
      foot: goal.point,
      line: definition.line,
      plane: goal.plane,
    };
    yield { binding, premises: hypotheses(binding), conditions: [] };
  },
  *bindings(view) {
    for (const { claim: foot } of view.facts) {
      if (!view.spend()) return;
      if (foot.kind !== 'foot-line') continue;
      for (const { claim: normal } of view.facts) {
        if (!view.spend()) return;
        if (normal.kind === 'line-perp-plane' && sameLine(normal.line, foot.line))
          yield { kind: 'incidence.normal-projection', point: foot.point, foot: foot.foot, line: foot.line, plane: normal.plane };
      }
    }
  },
  bound: {
    domain: ({ snapshot }, binding) =>
      !!direction(snapshot, binding.line) && !!planeNormal(snapshot, binding.plane) && !!position(snapshot, binding.foot),
    *select(view, binding) {
      const premises = boundPremises(view, hypotheses(binding));
      if (premises) yield premises;
    },
  },
  hypotheses(snapshot, binding) {
    return direction(snapshot, binding.line) && planeNormal(snapshot, binding.plane) && position(snapshot, binding.foot)
      ? hypotheses(binding)
      : null;
  },
  conclude: (_snapshot, binding) => result({ kind: 'in-plane', point: binding.foot, plane: binding.plane }),
});

function hypotheses(binding: {
  readonly point: string;
  readonly foot: string;
  readonly line: readonly [string, string];
  readonly plane: string;
}): Claim[] {
  return [
    { kind: 'in-plane', point: binding.point, plane: binding.plane },
    { kind: 'line-perp-plane', line: binding.line, plane: binding.plane },
    { kind: 'foot-line', point: binding.point, foot: binding.foot, line: binding.line },
  ];
}
