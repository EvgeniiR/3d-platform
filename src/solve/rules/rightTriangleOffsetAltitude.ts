/** Similar right triangles give the distance of any point on a leg's line to the hypotenuse line. */
import { radDiv, radMul, radSign } from '../../math/rad';
import { holds } from '../claim/truth';
import { structuralIndex } from '../planning/structure';
import { theoremLength } from './theoremDeclaration';
import type { BackwardObligation, BackwardView, Claim, RuleBinding } from '../claim/types';
import { boundPremises, direction, findClaim, makeRule, result, sameLine } from './pilotIncidence';
type Binding = Extract<RuleBinding, { kind: 'metric.right-triangle-offset-altitude' }>;
/** The foot may be named on a line that carries the hypotenuse: its ends then lie on that line. */
const geometric = (b: Binding): readonly Claim[] => [
  { kind: 'noncollinear', triangle: [b.right, b.a, b.b] },
  { kind: 'on-line', point: b.point, line: b.legCarrier ?? [b.a, b.right] },
  ...(b.legCarrier
    ? [b.a, b.right]
        .filter((end) => !b.legCarrier!.includes(end))
        .map((end): Claim => ({ kind: 'on-line', point: end, line: b.legCarrier! }))
    : []),
  { kind: 'orthogonal-directions', first: [b.right, b.a], second: [b.right, b.b] },
  { kind: 'foot-line', point: b.point, line: b.carrier ?? [b.a, b.b], foot: b.foot },
  ...(b.carrier
    ? [b.a, b.b].filter((end) => !b.carrier!.includes(end)).map((end): Claim => ({ kind: 'on-line', point: end, line: b.carrier! }))
    : []),
];
function* offsetAltitudeRoles(view: BackwardView): Iterable<BackwardObligation> {
  if (view.goal.kind !== 'length-sq') return;
  const snapshot = view.snapshot;
  const index = structuralIndex(snapshot);
  for (const foot of view.goal.segment) {
    const definition = snapshot.points[foot]?.definition;
    const point = view.goal.segment.find((end) => end !== foot);
    if (definition?.kind !== 'foot-line' || definition.point !== point) continue;
    // In a section the trace point extends the side that names the foot: the hypotenuse may be longer than that segment.
    const carrier = snapshot.section
      ? [...index.domain].filter((candidate) => holds(snapshot, { kind: 'on-line', point: candidate, line: definition.line }))
      : definition.line;
    const ends = carrier.flatMap((a) => carrier.filter((b) => b !== a).map((b): [string, string] => [a, b]));
    for (const [a, b] of ends) {
      for (const right of index.domain) {
        if (!view.spend()) return;
        // At the vertex of the right angle this is the altitude of the right triangle itself, which has its own theorem.
        if (right === point) continue;
        const named = (a !== definition.line[0] && a !== definition.line[1]) || (b !== definition.line[0] && b !== definition.line[1]);
        const binding = {
          kind: 'metric.right-triangle-offset-altitude' as const,
          point,
          a,
          b,
          right,
          foot,
          ...(named ? { carrier: definition.line } : {}),
        };
        if (!geometric(binding).every((claim) => holds(snapshot, claim))) continue;
        yield {
          binding,
          premises: [
            ...geometric(binding),
            { kind: 'length-sq', segment: [point, a] },
            { kind: 'length-sq', segment: [right, b] },
            { kind: 'length-sq', segment: [a, b] },
          ],
          conditions: [],
        };
      }
    }
  }
}

export const rightTriangleOffsetAltitude = makeRule({
  id: 'metric.right-triangle-offset-altitude',
  backwardKinds: ['length-sq'],
  backward: offsetAltitudeRoles,
  theorem: {
    backwardEarly: true,
    outputKinds: ['length-sq'],
    outputs: (binding) => [theoremLength(binding.point, binding.foot)],
    dependencies: (binding) => ({
      points: [binding.point, binding.a, binding.b, binding.right, binding.foot, ...(binding.carrier ?? []), ...(binding.legCarrier ?? [])],
      planes: [],
    }),
  },
  family: 'planimetry',
  chapter: 'planimetry',
  cost: 2,
  print: 'step',
  *bindings(v) {
    for (const b of v.requestedBindings ?? []) {
      if (!v.spend()) return;
      if (b.kind === 'metric.right-triangle-offset-altitude') yield b;
    }
  },
  bound: {
    domain: (v, b) => !!direction(v.snapshot, [b.point, b.a]) && (!b.legCarrier || !!direction(v.snapshot, b.legCarrier)),
    *select(v, b) {
      const p = boundPremises(v, geometric(b));
      if (!p) return;
      const side = (a: string, c: string) => v.matching('length-sq', (x) => sameLine(x.segment, [a, c]) && radSign(x.value) > 0);
      for (const u of side(b.point, b.a))
        for (const w of side(b.right, b.b))
          for (const z of side(b.a, b.b)) {
            if (!v.spend()) return;
            yield [...p, u, w, z];
          }
    },
  },
  hypotheses(s, b, f) {
    if (!direction(s, [b.point, b.a]) || (b.legCarrier && !direction(s, b.legCarrier))) return null;
    const side = (a: string, c: string) => findClaim(f, 'length-sq', (x) => sameLine(x.segment, [a, c]) && radSign(x.value) > 0);
    const u = side(b.point, b.a),
      v = side(b.right, b.b),
      w = side(b.a, b.b);
    return u && v && w ? [...geometric(b), u, v, w] : null;
  },
  conclude(_s, b, p) {
    const [u, v, w] = p.slice(-3);
    if (u.kind !== 'length-sq' || v.kind !== 'length-sq' || w.kind !== 'length-sq') return null;
    const value = radDiv(radMul(u.value, v.value), w.value);
    return value && radSign(value) > 0 ? result({ kind: 'length-sq', segment: [b.point, b.foot], value }) : null;
  },
});
