/** Elementary inverse school arguments are isolated from direct-size figure admission. */
import { tr } from '../i18n/messages';
import { otherMethodsTail } from './methodSupport';
import { noSearchDiagnostics, searchDiagnostics } from './searchDiagnostics';
import { solveInverseVolume } from './inverseVolume/solve';
import type { MethodSolveOutcome, SolveInput, TaskKind } from './types';

export function inverseVolumeOutcome(kind: TaskKind, input: SolveInput): MethodSolveOutcome | null {
  if (
    kind !== 'segment-length' ||
    input.method !== 'synthetic' ||
    !input.scene?.template?.params.volumeUnknown ||
    input.scene.template.params.volumeUnknown === 'none'
  )
    return null;
  const outcome = solveInverseVolume(input);
  const search =
    outcome.status === 'outside-framework'
      ? noSearchDiagnostics('inverse-volume', outcome.status, outcome.reason)
      : searchDiagnostics('inverse-volume', outcome);
  if (outcome.status !== 'proved')
    return {
      ok: false,
      search,
      error: tr(
        'Для этого доказательства выберите ребро или высоту, которую определяет заданный объём, и сохраните её исходное построение. {{0}}',
        [otherMethodsTail(kind, 'synthetic')],
      ),
    };
  return {
    ok: true,
    search,
    finish: 'semantic-proof',
    solution: outcome.solution,
    diagnostics: { kind: 'semantic-proof', proof: outcome.proof, blocks: outcome.rendered.diagnostics },
  };
}
