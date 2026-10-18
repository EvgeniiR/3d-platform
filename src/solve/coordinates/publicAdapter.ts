import { coordinateDiagnostics } from '../searchDiagnostics';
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
  const outcome = solveCoordinateSection(input, undefined, true);
  if (outcome.status === 'outside-slice') return null;
  const execution = coordinateDiagnostics(outcome);
  if (outcome.status !== 'proved')
    return {
      ok: false,
      search: execution,
      error: tr(
        'Для этой конфигурации пока не удалось завершить точное координатное решение сечения. Уточните исходные данные или выберите другой метод.',
      ),
    };
  const given = planeOfSlot(input, 'plane');
  if (typeof given === 'string') return { ok: false, error: given, search: execution };
  const context = otherSections(input, given.plane, null);
  return {
    ok: true,
    search: execution,
    finish: 'semantic-proof',
    diagnostics: outcome.diagnostics,
    solution: {
      ...outcome.solution,
      question: tr('Сечение плоскостью {{0}}', [given.name.display]),
      cues: [
        { kind: 'plane', plane: given.plane, color: 'a' },
        ...context.cues,
        ...outcome.solution.cues.map((cue) => (cue.kind === 'polygon' && cue.color === 'result' ? { ...cue, filled: true } : cue)),
      ],
      warnings: [...outcome.solution.warnings, ...context.warnings],
    },
  };
}
