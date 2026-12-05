/** Similar triangles determine a face trace from retained signed edge shares. */
import { RAD_ONE, RAD_ZERO, radDiv, radEq, radIsZero, radMul, radNeg, radSign, radSub, type Rad } from '../../math/rad';
import { factKey } from '../claim/identity';
import type { Claim, LineRef, RuleBinding, RuleRegistry } from '../claim/types';
import { boundPremises, findClaim, makeRule, result, sameLine } from './pilotIncidence';

type Direction = Extract<RuleBinding, { kind: 'section.parallelogram-trace-direction' }>;
type Binding = Direction | Extract<RuleBinding, { kind: 'section.parallelogram-trace-division' }>;
type Division = Extract<Claim, { kind: 'division' }>;
export function parallelogramTraceCarriers(b: Binding): readonly [LineRef, LineRef, LineRef] {
  const [a, c, d, e] = b.cycle;
  return b.mode === 'adjacent'
    ? [
        [a, c],
        [a, e],
        [c, d],
      ]
    : [
        [a, c],
        [e, d],
        [a, e],
      ];
}
function oriented(d: Division, carrier: LineRef) {
  return d.a === carrier[0] ? d.t : radSub(RAD_ONE, d.t);
}
/** The formula uses only theorem coefficients, never realized point positions. */
export function parallelogramTraceShare(b: Binding, first: Division, second: Division): Rad | null {
  const [u, v] = parallelogramTraceCarriers(b),
    p = oriented(first, u),
    q = oriented(second, v);
  if (b.mode === 'adjacent' && radIsZero(p)) return null;
  if (b.mode === 'adjacent') {
    const inverse = radDiv(RAD_ONE, p);
    return inverse && radMul(q, radSub(RAD_ONE, inverse));
  }
  return radEq(p, q) ? null : radDiv(p, radSub(p, q));
}
function share(point: string, edge: LineRef, facts: readonly Claim[]): Division | undefined {
  return edge.includes(point)
    ? { kind: 'division', point, a: edge[0], b: edge[1], t: point === edge[0] ? RAD_ZERO : RAD_ONE }
    : findClaim(facts, 'division', (d) => d.point === point && sameLine([d.a, d.b], edge));
}
/** One crossing side ends at a vertex, while the other ends on or beyond its opposite side. */
export function oppositeEndpointTrace(b: RuleBinding, premises: readonly Claim[]) {
  if ((b.kind !== 'section.parallelogram-trace-direction' && b.kind !== 'section.parallelogram-trace-division') || b.mode !== 'opposite')
    return;
  const [short, full] = parallelogramTraceCarriers(b);
  const given = share(b.first, short, premises);
  if (b.second !== full[1] || !given) return;
  const p = oriented(given, short);
  if (radIsZero(p) || radSign(radSub(RAD_ONE, p)) <= 0) return;
  return { short, full, first: b.first, second: b.second, p };
}
/** Opposite signed shares in a parallelogram give congruent similar triangles and a midpoint. */
export function midpointOfParallelTrace(b: RuleBinding, premises: readonly Claim[]) {
  if (b.kind !== 'section.parallelogram-trace-division' || b.mode !== 'opposite') return;
  const [first, second, target] = parallelogramTraceCarriers(b);
  const p = share(b.first, first, premises);
  const q = share(b.second, second, premises);
  if (!p || !q) return;
  const along = oriented(p, first);
  if (!radIsZero(along) && radEq(along, radNeg(oriented(q, second))))
    return { at: b.point, a: target[0], e: target[1], first: b.first, second: b.second };
}
/** If the extension equals the side of the parallelogram, the next side bisects the trace from the opposite vertex. */
export function adjacentMidlineTrace(b: RuleBinding, premises: readonly Claim[]) {
  if (b.kind !== 'section.parallelogram-trace-division' || b.mode !== 'adjacent') return;
  const [first, second, target] = parallelogramTraceCarriers(b);
  const p = share(b.first, first, premises);
  if (p && radEq(oriented(p, first), radSub(RAD_ONE, radNeg(RAD_ONE))) && b.second === second[1])
    return { outer: [b.first, first[0], b.second] as const, inner: [b.first, target[0], b.point] as const, edge: target };
}
/** The endpoint case proves collinearity from shares, without constructing a coincident alias. */
function nativeEndpoint(b: Binding, first: Division, second: Division): string | null {
  const t = parallelogramTraceShare(b, first, second),
    target = parallelogramTraceCarriers(b)[2];
  return t && radEq(t, RAD_ZERO) ? target[0] : t && radEq(t, RAD_ONE) ? target[1] : null;
}
function hypotheses(b: Binding, facts: readonly Claim[]): Claim[] | null {
  if (new Set(b.cycle).size !== 4 || b.first === b.second) return null;
  const [u, v, target] = parallelogramTraceCarriers(b);
  const shape = facts.find(
    (c) =>
      (c.kind === 'square' || (c.kind === 'shape' && ['parallelogram', 'rectangle', 'rhombus', 'square'].includes(c.property))) &&
      // Convexity below fixes the cyclic order; reversed and rotated names are equivalent.
      factKey({ kind: 'convex-polygon', cycle: c.cycle }) === factKey({ kind: 'convex-polygon', cycle: b.cycle }),
  );
  const first = share(b.first, u, facts);
  const second = share(b.second, v, facts);
  if (!shape || !first || !second || !parallelogramTraceShare(b, first, second)) return null;
  return [
    { kind: 'convex-polygon', cycle: b.cycle },
    shape,
    ...(!u.includes(b.first) ? [first] : []),
    ...(!v.includes(b.second) ? [second] : []),
    ...(b.kind === 'section.parallelogram-trace-division' && b.point !== nativeEndpoint(b, first, second)
      ? [
          { kind: 'on-line' as const, point: b.point, line: [b.first, b.second] as LineRef },
          { kind: 'on-line' as const, point: b.point, line: target },
        ]
      : []),
  ];
}
function schema(id: Binding['kind']) {
  return makeRule({
    id,
    family: 'planimetry',
    chapter: 'parallelism',
    cost: 1,
    print: 'step',
    *bindings(view) {
      for (const binding of view.requestedBindings ?? []) {
        if (!view.spend()) return;
        if (binding.kind === id) yield binding as Binding;
      }
    },
    bound: {
      domain: (_v, b) => new Set(b.cycle).size === 4,
      *select(view, b) {
        const facts: Claim[] = [];
        for (const fact of view.facts) {
          if (!view.spend()) return;
          facts.push(fact.claim);
        }
        const selected = hypotheses(b, facts);
        if (!selected) return;
        const actual = boundPremises(view, selected);
        if (actual) yield actual;
      },
    },
    hypotheses: (_s, b, facts) => hypotheses(b, facts),
    conclude(_s, b, premises) {
      const [u, v] = parallelogramTraceCarriers(b);
      const first = share(b.first, u, premises),
        second = share(b.second, v, premises);
      if (!first || !second) return null;
      const t = parallelogramTraceShare(b, first, second),
        target = parallelogramTraceCarriers(b)[2];
      if (!t) return null;
      return b.kind === 'section.parallelogram-trace-direction'
        ? result({ kind: 'not-parallel-directions', first: [b.first, b.second], second: target })
        : result(
            { kind: 'division', point: b.point, a: target[0], b: target[1], t },
            ...(b.point === nativeEndpoint(b, first, second)
              ? [{ kind: 'on-line' as const, point: b.point, line: [b.first, b.second] as LineRef }]
              : []),
          );
    },
  });
}
export const sectionParallelogramTraceDirection = schema('section.parallelogram-trace-direction');
export const sectionParallelogramTraceDivision = schema('section.parallelogram-trace-division');
export const SECTION_PARALLELOGRAM_TRACE_RULES: RuleRegistry = [sectionParallelogramTraceDirection, sectionParallelogramTraceDivision];
