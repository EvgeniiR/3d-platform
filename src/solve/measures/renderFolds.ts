/** Measure-local arithmetic folding retains every checked geometric application and consumed slot. */
import { radEq, radFromInt, radMul, radSign } from '../../math/rad';
import { canonicalLine, stableKey } from '../claim/identity';
import type { Application, Claim, ReplayedProof } from '../claim/types';
import { consumedSlots } from '../templates/math';

type Length = Extract<Claim, { kind: 'length-sq' }>;
export function equalHexagonAltitudes(applications: readonly Application[], proof: ReplayedProof): readonly (readonly Application[])[] {
  const consumed = consumedSlots(proof),
    all = new Map(proof.applications.map((app) => [app.id, app]));
  const groups = new Map<string, Application[]>();
  for (const app of applications) {
    if (all.get(app.id) !== app) throw Error('Hexagon calculation application is outside its checked proof');
    const b = app.binding;
    if (b.kind !== 'regular.side-altitude' || b.cycle.length !== 6 || !b.side.includes(b.foot)) continue;
    const needed = app.outputs.filter((_, index) => consumed.get(app.id)?.has(index));
    const output = needed[0];
    if (
      needed.length !== 1 ||
      output?.kind !== 'length-sq' ||
      stableKey(canonicalLine(output.segment)) !== stableKey(canonicalLine([b.vertex, b.foot]))
    )
      continue;
    const side = app.premises
      .map((ref) => all.get(ref.app)?.outputs[ref.output])
      .find(
        (claim): claim is Length =>
          claim?.kind === 'length-sq' && stableKey(canonicalLine(claim.segment)) === stableKey(canonicalLine(b.side)),
      );
    if (!side || radSign(side.value) <= 0 || !radEq(output.value, radMul(side.value, radFromInt(3)))) continue;
    const key = stableKey({ cycle: [...b.cycle].sort(), side: side.value, output: output.value });
    const group = groups.get(key) ?? [];
    group.push(app);
    groups.set(key, group);
  }
  return [...groups.values()].filter((group) => group.length > 1 && group.length <= 3);
}
