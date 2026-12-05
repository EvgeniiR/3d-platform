import { radEq, radFromRat, radSign } from '../../math/rad';
import { rat } from '../../math/rational';
import { vEq, vLenSq, vMid, vSub } from '../../math/vec3';
import { planeFromPoints } from '../../geometry/section';
import { canonicalLine } from '../claim/identity';
import { holds, resolvePoint } from '../claim/truth';
import type { Claim, ClaimPattern, LineRef, RuleBinding, Triple } from '../claim/types';
import { validateFigureSource } from './figureSources';
import { boundPremises, direction, findClaim, makeRule, planeNormal, result, sameLine } from './pilotIncidence';

const HALF = radFromRat(rat(1, 2));
type Binding = Extract<RuleBinding, { kind: 'perpendicular.bisector-plane' }>;
const normal = ({ ends, midpoint, plane }: Binding): Claim => ({
  kind: 'line-perp-plane',
  line: canonicalLine([ends[0], midpoint]),
  plane,
});
const incidence = (point: string, plane: string) => ({ kind: 'in-plane', point, plane }) as const;
const length = (first: string, second: string) => ({ kind: 'length-sq', segment: canonicalLine([first, second]) }) as const;
const observedLengths = ({ witnesses, ends }: Binding) => witnesses.flatMap((point) => ends.map((end) => length(point, end)));
const midpointClaim = ({ ends, midpoint }: Binding): Extract<Claim, { kind: 'division' }> => ({
  kind: 'division',
  point: midpoint,
  a: ends[0],
  b: ends[1],
  t: HALF,
});
const fixedPremises = (binding: Binding) => [midpointClaim(binding), ...binding.witnesses.map((point) => incidence(point, binding.plane))];

/** Three noncollinear points equidistant from two ends define their perpendicular bisector plane. */
export const perpendicularBisectorPlane = makeRule({
  id: 'perpendicular.bisector-plane',
  theorem: {
    reads: ['division', 'in-plane', 'length-sq'],
    outputKinds: ['line-perp-plane'],
    outputs: (binding) => [normal(binding)],
    dependencies: (binding) => ({ points: [...binding.ends, binding.midpoint, ...binding.witnesses], planes: [binding.plane] }),
    backwardEarly: true,
    *inverse(view) {
      const goal = view.goal;
      const snapshot = view.snapshot();
      // The native octahedron supplies the opposite vertices and edge equalities without auxiliary metric work.
      // Other configurations may replay the same theorem when their proof explicitly establishes its premises.
      if (
        goal.kind !== 'line-perp-plane' ||
        snapshot.figure?.kind !== 'regular-octahedron' ||
        validateFigureSource(snapshot)?.kind !== 'regular-octahedron' ||
        !holds(snapshot, goal)
      )
        return;
      const midpoint = goal.line.find((point) => holds(snapshot, incidence(point, goal.plane)));
      if (!midpoint) return;
      const first = goal.line.find((point) => point !== midpoint);
      const at = resolvePoint(snapshot, midpoint);
      const start = first && resolvePoint(snapshot, first);
      if (!first || !start || !at) return;
      const points = [...view.points()].sort(
        (a, b) => Number(snapshot.points[a]?.definition.kind !== 'fixed') - Number(snapshot.points[b]?.definition.kind !== 'fixed'),
      );
      // Exact geometry screens the opposite end and candidate witnesses. The inverse supplies no fact by itself.
      for (const second of points) {
        while (!view.spend()) yield { kind: 'checkpoint' };
        const end = resolvePoint(snapshot, second);
        if (!end || goal.line.includes(second) || !vEq(vMid(start, end), at)) continue;
        const ends: LineRef = [first, second];
        const usable: string[] = [];
        for (const point of points) {
          while (!view.spend()) yield { kind: 'checkpoint' };
          const p = resolvePoint(snapshot, point);
          if (
            p &&
            !ends.includes(point) &&
            point !== midpoint &&
            holds(snapshot, incidence(point, goal.plane)) &&
            radEq(vLenSq(vSub(p, start)), vLenSq(vSub(p, end)))
          )
            usable.push(point);
        }
        for (let i = 0; i < usable.length - 2; i++)
          for (let j = i + 1; j < usable.length - 1; j++)
            for (let k = j + 1; k < usable.length; k++) {
              while (!view.spend()) yield { kind: 'checkpoint' };
              const witnesses: Triple = [usable[i], usable[j], usable[k]];
              const [a, b, c] = witnesses.map((point) => resolvePoint(snapshot, point)!);
              if (!planeFromPoints(a, b, c)) continue;
              const binding: Binding = { kind: 'perpendicular.bisector-plane', ends, midpoint, plane: goal.plane, witnesses };
              const premises: ClaimPattern[] = [...fixedPremises(binding), ...observedLengths(binding)];
              yield { kind: 'row', obligation: { binding, premises, conditions: [] } };
              return;
            }
      }
    },
  },
  family: 'stereometry',
  chapter: 'perpendicularity',
  cost: 1,
  print: 'step',
  *bindings(view) {
    for (const binding of view.requestedBindings ?? []) {
      if (!view.spend()) return;
      if (binding.kind === 'perpendicular.bisector-plane') yield binding;
    }
  },
  bound: {
    domain: () => true,
    *select(view, binding) {
      const premises = boundPremises(view, fixedPremises(binding));
      if (!premises) return;
      const measured: Claim[] = [];
      for (const pattern of observedLengths(binding)) {
        const [fact] = view.matchingShape(pattern, ({ value }) => radSign(value) > 0);
        if (!fact) return;
        measured.push(fact);
      }
      yield [...premises, ...measured];
    },
  },
  hypotheses(snapshot, binding, facts) {
    const { ends, midpoint, witnesses, plane } = binding;
    const [a, b, c] = witnesses.map((point) => resolvePoint(snapshot, point));
    if (
      ends.includes(midpoint) ||
      witnesses.some((point) => ends.includes(point)) ||
      !a ||
      !b ||
      !c ||
      !planeFromPoints(a, b, c) ||
      !direction(snapshot, ends) ||
      !planeNormal(snapshot, plane)
    )
      return null;
    const measurements = observedLengths(binding).map(({ segment }) =>
      findClaim(facts, 'length-sq', (fact) => sameLine(fact.segment, segment) && radSign(fact.value) > 0),
    );
    if (!measurements.every((fact) => fact !== undefined)) return null;
    for (let i = 0; i < measurements.length; i += 2) if (!radEq(measurements[i].value, measurements[i + 1].value)) return null;
    return [...fixedPremises(binding), ...measurements];
  },
  conclude: (_snapshot, binding) => result(normal(binding)),
});
