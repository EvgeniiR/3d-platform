/** Production admission and contextual geometry; the shared solver owns final views, names and scale. */
import { tr } from '../../i18n/messages';
import { otherSections } from '../coordinateSections';
import { planeOfSlot } from '../givenPlane';
import type { MethodSolveOutcome, SolveInput, TaskKind } from '../types';
import { solveCoordinateSection } from './sections';

export const COORDINATE_SECTION_ACTIVATION_ENABLED: boolean = true;

export function coordinateSectionOutcome(
  kind: TaskKind,
  input: SolveInput,
  enabled = COORDINATE_SECTION_ACTIVATION_ENABLED,
): MethodSolveOutcome | null {
  if (!enabled || kind !== 'section' || (input.method !== undefined && input.method !== 'coordinate')) return null;
  const outcome = solveCoordinateSection(input);
  if (outcome.status === 'outside-slice') return null;
  if (outcome.status !== 'proved')
    return {
      ok: false,
      error: tr(
        'Для этой конфигурации пока не удалось завершить точное координатное решение сечения. Уточните исходные данные или выберите другой метод.',
      ),
    };
  const given = planeOfSlot(input, 'plane');
  if (typeof given === 'string') return { ok: false, error: given };
  const context = otherSections(input, given.plane, null);
  return {
    ok: true,
    finish: 'semantic-proof',
    diagnostics: outcome.diagnostics,
    solution: {
      ...outcome.solution,
      cues: [
        { kind: 'plane', plane: given.plane, color: 'a' },
        ...context.cues,
        ...outcome.solution.cues.map((cue) => (cue.kind === 'polygon' && cue.color === 'result' ? { ...cue, filled: true } : cue)),
      ],
      warnings: [...outcome.solution.warnings, ...context.warnings],
    },
  };
}
