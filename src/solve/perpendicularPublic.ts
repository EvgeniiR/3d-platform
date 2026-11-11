import { otherMethodsTail } from './methodSupport';
import { noSearchDiagnostics, searchDiagnostics } from './searchDiagnostics';
/** Public admission for perpendicularity; activation belongs to the combined reference gate. */
import { tr } from '../i18n/messages';
import { preparePerpendicular } from './perpendicular/prepare';
import { PERPENDICULAR_RULES } from './perpendicular/registry';
import type { PerpendicularPreparation } from './perpendicular/types';
import { solvePreparedPerpendicular } from './perpendicular/solve';
import { retainedEvidence } from './claim/presentationFinalize';
import { isPerpendicularTaskKind, type MethodSolveOutcome, type PerpendicularTaskKind, type SolveInput, type TaskKind } from './types';

export const PERPENDICULAR_ACTIVATION_ENABLED: boolean = true;

/** Capability is the family's exact semantic admission, never a template label or previous success. */
export function supportsPerpendicular(kind: PerpendicularTaskKind, input: SolveInput): boolean {
  return preparePerpendicular(kind, input).status === 'ready';
}

/** A new-family request always owns its refusal; it cannot reach a legacy school or coordinate solver. */
export function perpendicularOutcome(
  kind: TaskKind,
  input: SolveInput,
  enabled = PERPENDICULAR_ACTIVATION_ENABLED,
): MethodSolveOutcome | null {
  if (!isPerpendicularTaskKind(kind) || input.method !== 'synthetic') return null;
  if (!enabled)
    return {
      ok: false,
      search: noSearchDiagnostics('perpendicular', 'disabled'),
      error: tr('Доказательства перпендикулярности геометрическим методом пока недоступны.'),
    };
  const prepared = preparePerpendicular(kind, input);
  if (prepared.status === 'outside-framework')
    return {
      ok: false,
      search: noSearchDiagnostics('perpendicular', prepared.status, prepared.reason, prepared.generation),
      error: `${perpendicularPreparationReason(prepared)} ${otherMethodsTail(kind, input.method ?? 'synthetic')}`.trim(),
    };
  const outcome = prepared.status === 'ready' ? solvePreparedPerpendicular(prepared, { rules: PERPENDICULAR_RULES }) : prepared;
  const execution = searchDiagnostics('perpendicular', outcome, prepared.status === 'ready' ? prepared.context : undefined);
  if (outcome.status !== 'proved')
    return {
      ok: false,
      search: execution,
      error:
        `${prepared.status === 'invalid-input' ? perpendicularPreparationReason(prepared) : missingPerpendicularArgument()} ${otherMethodsTail(kind, input.method ?? 'synthetic')}`.trim(),
    };
  return {
    ok: true,
    search: execution,
    finish: 'semantic-proof',
    solution: outcome.solution,
    diagnostics: retainedEvidence(outcome.proof, outcome.rendered, outcome.snapshot, outcome.derivation),
  };
}

function missingPerpendicularArgument(): string {
  return tr(
    'Нужно вывести перпендикулярность из свойств фигуры и построений точек. Для выбранных прямых и плоскостей площадка пока не находит полного школьного обоснования.',
  );
}

function perpendicularPreparationReason(prepared: Exclude<PerpendicularPreparation, { status: 'ready' }>): string {
  switch (prepared.reason) {
    case 'source-mode':
      return tr(
        'Это геометрическое доказательство использует заданные свойства прямоугольного параллелепипеда, правильной призмы или правильной четырёхугольной пирамиды. Для выбранной фигуры, заданной таким способом, площадка пока не строит это доказательство.',
      );
    case 'plane-form':
      return tr(
        'Геометрическое доказательство перпендикулярности пока не поддерживает плоскость, заданную параллельностью. Задайте её тремя точками, если их принадлежность плоскости следует из условия.',
      );
    case 'closure':
      return tr(
        'Для этого доказательства нужны обоснованные связи выбранных точек с рёбрами, гранями или центром основания. Из построений этих точек площадка пока не может вывести такие связи.',
      );
    case 'point-mismatch':
    case 'definitions':
      return tr('Положение используемых точек не согласуется с их построениями. Восстановите эти построения или выберите точки заново.');
    case 'fields':
    case 'geometry':
      return tr(
        'Проверьте задание прямых и плоскостей: прямая требует двух различных точек, а плоскость — трёх точек, не лежащих на одной прямой.',
      );
    case 'route':
      return tr(
        'Для этого доказательства перпендикулярности уберите выбор вспомогательной плоскости: нужные прямые и плоскости следуют из свойств фигуры.',
      );
    default:
      return missingPerpendicularArgument();
  }
}
