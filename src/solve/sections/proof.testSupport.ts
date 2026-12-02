/** Read-only test views of real ordinary arguments; no fixture supplies a plan or a theorem premise. */
import { sectionArgumentFrame } from './argumentSource';
import { sectionTraceProofCertificate } from './traceCertificate';
import { SECTION_RULES } from './registry';
import { solveSection } from './solve';
import type { SectionBoundaryProposal } from './types';
import type { SolveInput } from '../types';
import type { RuleId, RuleRegistry } from '../claim/types';

export interface CheckedSectionProofView extends SectionBoundaryProposal {
  readonly ruleIds: readonly RuleId[];
}

export function sectionProofFixture(input: SolveInput, method: 'synthetic' | 'traces' = 'synthetic', rules: RuleRegistry = SECTION_RULES) {
  const result = solveSection({ ...input, method }, 'section', { rules });
  if (result.status !== 'proved' || result.kind !== 'section') {
    // A refusal for budget may hide a proof that replay rejected.
    const rejected =
      'ordinary' in result
        ? (result.ordinary as { readonly replayRejected?: readonly string[] } | undefined)?.replayRejected?.[0]
        : undefined;
    throw Error(`Section argument: ${result.status}${rejected ? `; replay rejected a proof: ${rejected}` : ''}`);
  }
  const frame = sectionArgumentFrame(result.snapshot, result.proof);
  const introduced = new Set(result.proof.applications.flatMap((app) => app.introduces));
  const claim = result.store[result.proof.root.app].outputs[result.proof.root.output];
  if (claim.kind !== 'section-area-sq') throw Error('Section fixture has no area conclusion');
  const recipe: CheckedSectionProofView = {
    question: frame.question,
    cycle: frame.cycle,
    auxiliaries: Object.fromEntries(
      Object.entries(result.snapshot.points).flatMap(([id, point]) =>
        introduced.has(id) && point.origin === 'auxiliary' ? [[id, { ...point, origin: 'auxiliary' as const }]] : [],
      ),
    ),
    goalCorners: result.snapshot.section!.goalCorners.filter((role) => frame.cycle.includes(role.point)),
    planes: result.snapshot.planes,
    ruleIds: [...new Set(result.proof.applications.map((app) => app.rule))],
    demands: result.proof.applications.map((app) => ({
      binding: app.binding,
      facts: app.premises.map((port) => result.store[port.app].outputs[port.output]),
    })),
    traceEvents: sectionTraceProofCertificate(result.snapshot, result.proof)?.events.map(({ event }) => event) ?? [],
  };
  return { ...result, recipe, claim, context: result.proof.context };
}
