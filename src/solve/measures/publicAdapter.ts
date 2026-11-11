import { noSearchDiagnostics, searchDiagnostics } from '../searchDiagnostics';
/** All existing native measure roots share one gated public admission and finishing contract. */
import { tr } from '../../i18n/messages';
import { otherMethodsTail } from '../methodSupport';
import type { MethodSolveOutcome, SolveInput, TaskKind } from '../types';
import { retainedEvidence } from '../claim/presentationFinalize';
import { checkedFigureSource } from '../rules/figureSources';
import { solidOutcome } from '../solids/publicAdapter';
import { prepareMeasure } from './prepare';
import { MEASURE_ACTIVATION_ENABLED, MEASURE_RULES } from './registry';
import { solvePreparedMeasure } from './solve';
import type { MeasureKind } from './types';

function isMeasureKind(kind: TaskKind): kind is MeasureKind {
  return kind === 'segment-length' || kind === 'segment-ratio' || kind === 'triangle-area' || kind === 'tetrahedron-volume';
}

/** The four vertices of the figure itself, when it is a regular tetrahedron: its volume is the volume of the solid. */
function wholeRegularTetrahedron(input: SolveInput): boolean {
  const selected = input.slots.tetra?.map((point) => point.id);
  if (!input.scene || selected?.length !== 4 || input.route || Object.keys(input.planes ?? {}).length) return false;
  const source = checkedFigureSource(structuredClone(input.scene), {});
  return source?.kind === 'regular-tetrahedron' && source.vertices.length === 4 && source.vertices.every((id) => selected.includes(id));
}

export function measureOutcome(kind: TaskKind, input: SolveInput, enabled = MEASURE_ACTIVATION_ENABLED): MethodSolveOutcome | null {
  if (!enabled || !isMeasureKind(kind) || input.method !== 'synthetic') return null;
  // The whole regular tetrahedron is measured by the argument of its solid volume, not by a second plan of the same proof.
  if (kind === 'tetrahedron-volume' && wholeRegularTetrahedron(input)) {
    const whole = solidOutcome('solid-volume', { ...input, slots: {}, targets: undefined });
    if (whole?.ok) return whole;
  }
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
              'Геометрическое доказательство для точек, заданных такими пересечениями, пока не поддерживается. Поддерживаются точки пересечения диагоналей или медиан грани, а в тетраэдре — также пересечение двух прямых и пересечение прямой с плоскостью, если эта плоскость не перенесена параллельно. {{0}}',
              [tail],
            )
          : Object.keys(input.planes ?? {}).length
            ? tr('Для этого способа задания плоскости площадка пока не поддерживает полное геометрическое доказательство. {{0}}', [tail])
            : tr('Для этих данных площадка пока не поддерживает полное доказательство выбранным геометрическим методом. {{0}}', [tail]),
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
