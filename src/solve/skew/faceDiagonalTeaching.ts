/** One checked equilateral-triangle argument joins equal face diagonals and their transported angle. */
import { RAD_ONE, radDiv, radEq, radFromInt } from '../../math/rad';
import { canonicalLine, factKey, stableKey } from '../claim/identity';
import type { Application, Claim, LineRef, ReplayedProof } from '../claim/types';
import { equalPythagoreanCalculations } from '../angles/renderPolicy';
import { checkedEqualSideCosine } from '../templates/equalSideCosine';
import { consumedSlots } from '../templates/math';
import { teachingGroups } from './teachingGroups';

const sameLine = (a: LineRef, b: LineRef) => stableKey(canonicalLine(a)) === stableKey(canonicalLine(b));

export function faceDiagonalTeaching(proof: ReplayedProof) {
  const { archive, stage, remaining } = teachingGroups(proof);
  const root = archive.get(proof.root.app);
  if (
    root?.binding.kind !== 'distance.lines-volume' ||
    proof.applications.some((app) => app.introduces.length || app.rule !== app.binding.kind)
  )
    return null;
  const volume = root.premises.map((ref) => archive.get(ref.app)!).find((app) => app.binding.kind === 'volume.base-height');
  const angle = root.premises.map((ref) => archive.get(ref.app)!).find((app) => app.binding.kind === 'angle.lines');
  if (!volume || angle?.binding.kind !== 'angle.lines') return null;
  const cosine = angle.premises.map((ref) => archive.get(ref.app)!).find((app) => checkedEqualSideCosine(app, proof));
  const parallelogram = angle.premises.map((ref) => archive.get(ref.app)!).find((app) => app.binding.kind === 'section.parallelogram');
  if (cosine?.binding.kind !== 'angle.cosine' || parallelogram?.binding.kind !== 'section.parallelogram') return null;
  const pythagorean = equalPythagoreanCalculations(proof.applications, proof).find((group) => group.length >= 3);
  if (!pythagorean) return null;
  const measured = pythagorean.flatMap((app) => app.outputs).find((claim) => claim.kind === 'length-sq');
  if (measured?.kind !== 'length-sq') return null;
  const transfers = proof.applications.filter(
    (app) =>
      app.binding.kind === 'metric.equal-segment' &&
      app.outputs.some((claim) => claim.kind === 'length-sq' && radEq(claim.value, measured.value)),
  );
  const calculations = [...pythagorean, ...transfers];
  if (calculations.length !== 4) return null;
  const first = stage([volume]);
  const measuredEdges = root.premises
    .filter((ref) => archive.get(ref.app)?.outputs[ref.output]?.kind === 'length-sq')
    .map((ref) => archive.get(ref.app)!);
  const second = stage([angle, ...measuredEdges]);
  const members = proof.applications.filter((app) => second.includes(app.id));
  if (![...calculations, cosine, parallelogram, angle].every((app) => second.includes(app.id))) return null;
  const covered = new Set<string>();
  const cover = (claim: Claim) => covered.add(factKey(claim));
  for (const app of calculations) {
    if (app.binding.kind === 'metric.equal-segment') {
      const output = app.outputs.find(
        (claim) =>
          claim.kind === 'length-sq' &&
          sameLine(claim.segment, app.binding.kind === 'metric.equal-segment' ? app.binding.second : ['', '']) &&
          radEq(claim.value, measured.value),
      );
      if (!output) return null;
      cover(output);
      continue;
    }
    if (app.binding.kind !== 'metric.pythagoras') return null;
    const { a, at, b } = app.binding;
    const output = app.outputs.find((claim) => claim.kind === 'length-sq' && sameLine(claim.segment, [a, b]));
    if (!output) return null;
    cover(output);
    for (const ref of app.premises) {
      const premise = archive.get(ref.app)!.outputs[ref.output];
      if (premise.kind === 'length-sq' && (sameLine(premise.segment, [a, at]) || sameLine(premise.segment, [b, at]))) cover(premise);
    }
  }
  const { at, a, b } = cosine.binding;
  const value = { cosSquared: radDiv(RAD_ONE, radFromInt(4))!, cosSign: 1 as const };
  cover({ kind: 'angle', target: { kind: 'rays', at, first: a, second: b }, value });
  cover({ kind: 'angle', target: { kind: 'lines', first: angle.binding.first, second: angle.binding.second }, value });
  const [p, q, r, s] = parallelogram.binding.cycle;
  cover({ kind: 'convex-polygon', cycle: [p, q, r, s] });
  cover({ kind: 'shape', cycle: [p, q, r, s], property: 'parallelogram' });
  cover({ kind: 'equal-directed-segments', first: [p, s], second: [q, r] });
  cover({ kind: 'parallel-directions', first: [p, s], second: [q, r] });
  const consumed = consumedSlots(proof);
  // The compact prose covers these exact measurements and relations, not every output of a familiar rule.
  if (
    members.some((app) => app.outputs.some((claim, index) => consumed.get(app.id)?.has(index) && !covered.has(factKey(claim)))) ||
    members.some((app) => ![...calculations, cosine, parallelogram, angle].includes(app) && app.rule !== 'source.admit') ||
    pythagorean.some((app) => {
      const legs = app.premises.map((ref) => archive.get(ref.app)!.outputs[ref.output]).filter((claim) => claim.kind === 'length-sq');
      return legs.length !== 2 || !radEq(legs[0].value, legs[1].value);
    })
  )
    return null;
  const last = remaining();
  if (last.length !== 1 || last[0] !== root.id) return null;
  return { groups: [first, second, last], ids: new Set(second), cosine, angle, parallelogram, calculations, pythagorean };
}

export function isFaceDiagonalBlock(applications: readonly Application[], proof: ReplayedProof) {
  const teaching = faceDiagonalTeaching(proof);
  return teaching && applications.length === teaching.ids.size && applications.every((app) => teaching.ids.has(app.id)) ? teaching : null;
}
