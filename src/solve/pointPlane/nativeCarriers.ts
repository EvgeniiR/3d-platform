/** Native carrier aliases enumerate checked-program alternatives without changing the saved owner's inventory. */
import { compare } from '../claim/identity';
import { holds } from '../claim/truth';
import type { ProofSnapshot } from '../claim/types';
import type { ProposedTechnique } from '../planning/techniques/proposals';
export function nativeCarrierProposals(source: ProofSnapshot, proposed: readonly ProposedTechnique[], workLimit: number) {
  const proposals: ProposedTechnique[] = [];
  let examined = 0,
    rejected = 0,
    capHit = false;
  const spend = () => (examined < workLimit ? (++examined, true) : ((capHit = true), false));
  for (const entry of proposed) {
    const missing = Object.entries(entry.proposal.planes).filter(([id]) => !source.planes[id]);
    const aliases: [string, string[]][] = [];
    for (const [id, record] of missing) {
      if (!spend()) break;
      const candidates =
        'triple' in record
          ? Object.keys(source.planes)
              .sort(compare)
              .filter((plane) => record.triple.every((point) => source.points[point] && holds(source, { kind: 'in-plane', point, plane })))
          : [];
      aliases.push([id, candidates]);
    }
    if (aliases.length !== missing.length || aliases.some(([, candidates]) => !candidates.length)) {
      rejected++;
      continue;
    }
    function visit(at: number, chosen: ReadonlyMap<string, string>) {
      if (!spend()) return;
      if (at < aliases.length) {
        const [id, candidates] = aliases[at];
        for (const plane of candidates) visit(at + 1, new Map([...chosen, [id, plane]]));
        return;
      }
      const rewrite = (value: unknown, key = ''): unknown => {
        if (typeof value === 'string')
          return ['plane', 'basePlane', 'targetPlane', 'sectionPlane', 'first', 'second'].includes(key)
            ? (chosen.get(value) ?? value)
            : value;
        if (Array.isArray(value)) return value.map((entry) => rewrite(entry));
        if (value && typeof value === 'object') {
          const kind = (value as { readonly kind?: string }).kind;
          const planePair = [
            'planes',
            'planes-perpendicular',
            'parallel-planes',
            'perpendicular.planes',
            'perpendicular.plane-section',
          ].includes(kind ?? '');
          return Object.fromEntries(
            Object.entries(value).map(([key, entry]) => [key, rewrite(entry, ['first', 'second'].includes(key) && !planePair ? '' : key)]),
          );
        }
        return value;
      };
      proposals.push({
        ...entry,
        proposal: {
          ...entry.proposal,
          root: rewrite(entry.proposal.root) as typeof entry.proposal.root,
          rows: rewrite(entry.proposal.rows) as typeof entry.proposal.rows,
          normalGoals: rewrite(entry.proposal.normalGoals) as typeof entry.proposal.normalGoals,
          formulaTargets: rewrite(entry.proposal.formulaTargets) as typeof entry.proposal.formulaTargets,
          declaredTargets: rewrite(entry.proposal.declaredTargets) as typeof entry.proposal.declaredTargets,
          planes: source.planes,
        },
      });
    }
    visit(0, new Map());
  }
  return {
    proposals,
    generation: {
      id: 'native-point-plane-carriers',
      examined,
      generated: proposals.length,
      capHit,
      limits: { work: workLimit },
      reasons: { 'unowned-carrier': rejected },
    },
  };
}
