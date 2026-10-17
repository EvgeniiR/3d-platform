/** Public admission for perpendicularity; activation belongs to the combined reference gate. */
import { tr } from '../i18n/messages';
import { preparePerpendicular } from './perpendicular/prepare';
import { PERPENDICULAR_RULES } from './perpendicular/registry';
import { solvePreparedPerpendicular } from './perpendicular/solve';
import { isPerpendicularTaskKind, type MethodSolveOutcome, type PerpendicularTaskKind, type SolveInput, type TaskKind } from './types';

export const PERPENDICULAR_ACTIVATION_ENABLED: boolean = false;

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
  if (!enabled) return { ok: false, error: tr('Доказательства перпендикулярности геометрическим методом пока недоступны.') };
  const prepared = preparePerpendicular(kind, input);
  if (prepared.status === 'outside-framework')
    return { ok: false, error: tr('Геометрическое доказательство перпендикулярности для этой конфигурации пока не поддерживается.') };
  const outcome = prepared.status === 'ready' ? solvePreparedPerpendicular(prepared, { rules: PERPENDICULAR_RULES }) : prepared;
  if (outcome.status !== 'proved')
    return { ok: false, error: tr('Для этих данных пока не удалось построить полное геометрическое доказательство перпендикулярности.') };
  return {
    ok: true,
    finish: 'semantic-proof',
    solution: outcome.solution,
    diagnostics: { kind: 'semantic-proof', proof: outcome.proof, blocks: outcome.rendered.diagnostics },
  };
}
