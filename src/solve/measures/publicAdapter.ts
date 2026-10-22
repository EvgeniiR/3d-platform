import { noSearchDiagnostics, searchDiagnostics } from '../searchDiagnostics';
/** All existing native measure roots share one gated public admission and finishing contract. */
import { tr } from '../../i18n/messages';
import { otherMethodsTail } from '../methodSupport';
import type { MethodSolveOutcome, SolveInput, TaskKind } from '../types';
import { retainedEvidence } from '../claim/presentationFinalize';
import { prepareMeasure } from './prepare';
import { MEASURE_ACTIVATION_ENABLED, MEASURE_RULES } from './registry';
import { solvePreparedMeasure } from './solve';
import type { MeasureKind } from './types';

function isMeasureKind(kind: TaskKind): kind is MeasureKind {
  return kind === 'segment-length' || kind === 'segment-ratio' || kind === 'triangle-area' || kind === 'tetrahedron-volume';
}

export function measureOutcome(kind: TaskKind, input: SolveInput, enabled = MEASURE_ACTIVATION_ENABLED): MethodSolveOutcome | null {
  if (!enabled || !isMeasureKind(kind) || input.method !== 'synthetic') return null;
  const prepared = prepareMeasure(kind, input);
  if (prepared.status === 'outside-framework') {
    const tail = otherMethodsTail(kind, input.method);
    return {
      ok: false,
      search: noSearchDiagnostics('measure', prepared.status, prepared.reason, prepared.generation),
      error: input.route
        ? tr(
            'Геометрическое доказательство по сохранённому построению для этих данных пока не поддерживается. Выберите другое построение или метод. {{0}}',
            [tail],
          )
        : prepared.reason === 'intersection-source'
          ? tr(
              'Не удалось подтвердить исходные определения пересечений для геометрического доказательства. Поддерживаются единственные пересечения в правильном тетраэдре без смещения плоскости. {{0}}',
              [tail],
            )
          : Object.keys(input.planes ?? {}).length
            ? tr('Для этого способа задания плоскости платформа пока не поддерживает полное геометрическое доказательство. {{0}}', [tail])
            : tr('Для этих данных платформа пока не поддерживает полное доказательство выбранным геометрическим методом. {{0}}', [tail]),
    };
  }
  const outcome = prepared.status === 'ready' ? solvePreparedMeasure(prepared, { rules: MEASURE_RULES }) : prepared;
  const execution = searchDiagnostics('measure', outcome, prepared.status === 'ready' ? prepared.context : undefined);
  if (outcome.status !== 'proved')
    return {
      ok: false,
      search: execution,
      error: tr('Не удалось завершить точное школьное доказательство для этих данных. {{0}}', [
        otherMethodsTail(kind, input.method ?? 'synthetic'),
      ]),
    };
  return {
    ok: true,
    search: execution,
    finish: 'semantic-proof',
    solution: outcome.solution,
    diagnostics: retainedEvidence(outcome.proof, outcome.rendered, outcome.snapshot, outcome.derivation),
  };
}
