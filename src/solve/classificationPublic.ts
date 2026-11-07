/** Public activation is limited to the independently replayed cube face-centre family and the selected prisms and pyramids. */
import { tr } from '../i18n/messages';
import { prepareClassificationSource, solveClassification } from './classification/solve';
import { retainedEvidence } from './claim/presentationFinalize';
import { otherMethodsTail } from './methodSupport';
import { selectedBodyKindOutcome } from './partsPublic';
import { noSearchDiagnostics, searchDiagnostics } from './searchDiagnostics';
import type { MethodSolveOutcome, SolveInput, TaskKind } from './types';

export function classificationOutcome(kind: TaskKind, input: SolveInput): MethodSolveOutcome | null {
  if (kind !== 'polyhedron-kind' || input.method !== 'synthetic') return null;
  const outcome = solveClassification(input);
  if (outcome.status !== 'proved') {
    const named = selectedBodyKindOutcome(input);
    if (named) return named;
  }
  const prepared = prepareClassificationSource(input);
  const search =
    prepared.status === 'ready' && 'attempts' in outcome
      ? searchDiagnostics('selected-body-classification', outcome, prepared.context)
      : noSearchDiagnostics('selected-body-classification', outcome.status, 'reason' in outcome ? outcome.reason : undefined);
  return outcome.status === 'proved'
    ? {
        ok: true,
        finish: 'semantic-proof',
        solution: outcome.solution,
        search,
        diagnostics: retainedEvidence(outcome.proof, outcome.rendered, outcome.snapshot, outcome.derivation),
      }
    : {
        ok: false,
        search,
        error: tr('Геометрический метод пока определяет вид многогранника только по шести центрам граней куба с заданным ребром. {{0}}', [
          otherMethodsTail(kind, 'synthetic'),
        ]),
      };
}
