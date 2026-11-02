/** Only the requested numeric role joins already checked right-angle and length ports. */
import { radSign, radSub } from '../../math/rad';
import { canonicalLine, stableKey } from '../claim/identity';
import type { Claim, LineRef, RuleBinding } from '../claim/types';
import type { IncrementalGeometryCursor, IncrementalGeometryView } from './incrementalGeometry';

type Length = Extract<Claim, { kind: 'length-sq' }>;
const key = (segment: LineRef) => stableKey(canonicalLine(segment));
export function* heldPythagoras(view: IncrementalGeometryView): IncrementalGeometryCursor {
  if (view.goal.kind !== 'length-sq') return;
  const target = key(view.goal.segment), lengths = new Map<string, Length[]>();
  const rights: Extract<Claim, { kind: 'orthogonal-directions' }>[] = [];
  for (const claim of view.factsOfKinds?.('orthogonal-directions', 'length-sq') ?? view.facts?.() ?? []) {
    // A right angle can only produce the goal's segment when it spans both of its ends; the rest are not charged.
    if (claim.kind === 'orthogonal-directions') {
      const spanned = [...claim.first, ...claim.second];
      if (view.goal.segment.every((point) => spanned.includes(point))) {
        while (!view.spend()) yield { kind: 'checkpoint' };
        rights.push(claim);
      }
    }
    if (claim.kind === 'length-sq' && radSign(claim.value) > 0) {
      const at = key(claim.segment);
      lengths.set(at, [...(lengths.get(at) ?? []), claim]);
    }
  }
  for (const right of rights)
    for (const at of right.first.filter((point) => right.second.includes(point))) {
      while (!view.spend()) yield { kind: 'checkpoint' };
      const a = right.first.find((point) => point !== at), b = right.second.find((point) => point !== at);
      if (!a || !b) continue;
      const candidates: { binding: RuleBinding; first: LineRef; second: LineRef; leg: boolean }[] = [
        { binding: { kind: 'metric.pythagoras', at, a, b }, first: [at, a], second: [at, b], leg: false },
        { binding: { kind: 'metric.pythagoras-leg', at, a, b }, first: [at, a], second: [a, b], leg: true },
        { binding: { kind: 'metric.pythagoras-leg', at, a: b, b: a }, first: [at, b], second: [a, b], leg: true },
      ];
      for (const candidate of candidates) {
        const output = candidate.binding.kind === 'metric.pythagoras' ? key([a, b])
          : candidate.binding.kind === 'metric.pythagoras-leg' ? key([at, candidate.binding.b]) : '';
        if (output !== target) continue;
        for (const first of lengths.get(key(candidate.first)) ?? [])
          for (const second of lengths.get(key(candidate.second)) ?? []) {
            while (!view.spend()) yield { kind: 'checkpoint' };
            if (candidate.leg && radSign(radSub(second.value, first.value)) <= 0) continue;
            yield { kind: 'row', obligation: { binding: candidate.binding,
              premises: [right, first, second], conditions: [] } };
          }
      }
    }
}
