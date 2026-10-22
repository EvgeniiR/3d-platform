/** Public activation is limited to the independently replayed cube face-centre family and the selected prisms and pyramids. */
import { tr } from '../i18n/messages';
import { solveClassification } from './classification/solve';
import { otherMethodsTail } from './methodSupport';
import { selectedBodyKindOutcome } from './partsPublic';
import { noSearchDiagnostics } from './searchDiagnostics';
import type { MethodSolveOutcome, SolveInput, TaskKind } from './types';

export function classificationOutcome(kind: TaskKind, input: SolveInput): MethodSolveOutcome | null {
  if (kind !== 'polyhedron-kind' || input.method !== 'synthetic') return null;
  const outcome = solveClassification(input);
  if (outcome.status !== 'proved') {
    const named = selectedBodyKindOutcome(input);
    if (named) return named;
  }
  const search = noSearchDiagnostics(
      'selected-body-classification',
      outcome.status,
      outcome.status === 'proved' ? 'checked-finite-recipe' : outcome.reason,
    );
  return outcome.status === 'proved'
    ? {
        ok: true,
        finish: 'semantic-proof',
        solution: outcome.solution,
        search,
        diagnostics: { kind: 'semantic-proof', proof: outcome.proof, blocks: outcome.rendered.diagnostics },
      }
    : {
        ok: false,
        search,
        error: tr('Геометрическая классификация пока требует шести центров граней куба с заданным ребром. {{0}}', [
          otherMethodsTail(kind, 'synthetic'),
        ]),
      };
}
