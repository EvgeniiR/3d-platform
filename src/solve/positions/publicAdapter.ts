/** Public qualitative proofs retain the selected argument's independently replayed certificate. */
import { tr } from '../../i18n/messages';
import { otherMethodsTail } from '../methodSupport';
import { noSearchDiagnostics, searchDiagnostics } from '../searchDiagnostics';
import type { MethodSolveOutcome, SolveInput, TaskKind } from '../types';
import { preparePosition } from './prepare';
import { positionRules } from './registry';
import { solvePreparedPosition } from './solve';
import { retainedEvidence } from '../claim/presentationFinalize';
import type { PositionKind } from './types';

const KINDS: readonly TaskKind[] = [
  'lines-position',
  'prove-lines-parallel',
  'prove-lines-skew',
  'prove-line-plane-parallel',
  'prove-planes-parallel',
  'prove-segments-concurrent',
];
export function positionOutcome(kind: TaskKind, input: SolveInput): MethodSolveOutcome | null {
  if (input.method !== 'synthetic' || !KINDS.includes(kind)) return null;
  const prepared = preparePosition(kind as PositionKind, input);
  const outcome =
    prepared.status === 'ready' ? solvePreparedPosition(prepared, { rules: positionRules(prepared.question, prepared.source) }) : prepared;
  const execution =
    prepared.status === 'outside-framework'
      ? noSearchDiagnostics('positions', prepared.status, prepared.reason)
      : searchDiagnostics('positions', outcome, prepared.status === 'ready' ? prepared.context : undefined);
  if (outcome.status === 'proved')
    return {
      ok: true,
      finish: 'semantic-proof',
      solution: outcome.solution,
      search: execution,
      diagnostics: retainedEvidence(outcome.proof, outcome.rendered, outcome.snapshot, outcome.derivation),
    };
  return {
    ok: false,
    search: execution,
    error:
      `${tr('Для выбранных прямых, плоскостей и построенных точек площадка пока не может построить полное школьное доказательство их взаимного расположения.')} ${otherMethodsTail(kind, input.method)}`.trim(),
  };
}
