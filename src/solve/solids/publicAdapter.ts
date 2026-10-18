import { noSearchDiagnostics, searchDiagnostics } from '../searchDiagnostics';
/** Separate whole-figure proof gate; selected bodies and volume distance arguments keep their own adapters. */
import { tr } from '../../i18n/messages';
import { lengthAnswer, rootSumValue, rootValue } from '../../math/format';
import { otherMethodsTail } from '../methodSupport';
import { withDistinctTitles, withoutRestatedLines } from '../restatedLines';
import { FIGURE_TARGET, type MethodSolveOutcome, type SolveInput, type TaskKind } from '../types';
import { prepareSolid } from './prepare';
import { SOLID_ACTIVATION_ENABLED } from './registry';
import { solvePreparedSolid } from './solve';
export function solidOutcome(kind: TaskKind, input: SolveInput, enabled = SOLID_ACTIVATION_ENABLED): MethodSolveOutcome | null {
  if (
    !enabled ||
    input.method !== 'synthetic' ||
    (kind !== 'solid-volume' && kind !== 'solid-surface-area') ||
    (input.targets?.[kind] ?? FIGURE_TARGET) !== FIGURE_TARGET
  )
    return null;
  const prepared = prepareSolid(kind, input);
  if (prepared.status !== 'ready')
    return {
      ok: false,
      search: noSearchDiagnostics('solid', prepared.status, 'reason' in prepared ? prepared.reason : undefined),
      error: tr('Для этих данных платформа пока не поддерживает полное доказательство выбранным геометрическим методом. {{0}}', [
        otherMethodsTail(kind, input.method),
      ]),
    };
  const found = solvePreparedSolid(prepared);
  const execution = searchDiagnostics('solid', found, prepared.context);
  if (found.status !== 'proved')
    return {
      ok: false,
      search: execution,
      error: tr('Не удалось завершить точное школьное доказательство для этих данных. {{0}}', [
        otherMethodsTail(kind, input.method ?? 'synthetic'),
      ]),
    };
  // Every method prints the approximation of an irrational measure; the proof itself stays exact.
  const measure = 'squared' in found.value ? rootValue(found.value.squared) : rootSumValue(found.value.terms);
  return {
    ok: true,
    search: execution,
    finish: 'semantic-proof',
    solution: {
      ...found.solution,
      steps: withDistinctTitles(withoutRestatedLines(found.solution.steps)),
      answerTex: `${kind === 'solid-volume' ? 'V' : 'S'} = ${lengthAnswer(measure)}`,
    },
    diagnostics: { kind: 'semantic-proof', proof: found.proof, blocks: found.rendered.diagnostics },
  };
}
