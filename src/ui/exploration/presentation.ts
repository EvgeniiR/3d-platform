import { tr } from '../../i18n/messages';
import { displayName } from '../../math/format';
import { planeFromPoints } from '../../geometry/section';
import type { ApqMathAction, ApqQuantity } from '../../solve/exploration/apqProjection';
import type {
  ApqExplorationLanguage,
  ExplorationLanguage,
  ExplorationNextChoice,
  ExplorationPresentation,
  ExplorationView,
} from '../../solve/exploration/types';
import type { Cue, Pt } from '../../solve/types';

type Names<L extends ExplorationLanguage = ApqExplorationLanguage> = Pick<ExplorationView<L>, 'binding' | 'points'>;
const apq = (view: Names<ExplorationLanguage>): boolean => view.binding.profile === 'regular-tetrahedron-area-subdivision-v1';
const named = (ids: readonly string[], view: Pick<Names<ExplorationLanguage>, 'points'>): string =>
  ids.map((id) => displayName(view.points.find((point) => point.id === id)?.name ?? '?')).join('');

export function explorationQuantityText<L extends ExplorationLanguage = ApqExplorationLanguage>(
  quantity: L['goal'],
  view: Names<L>,
  presentation?: ExplorationPresentation,
): string {
  if (presentation) return presentation.title;
  if (!apq(view)) return tr('Не удалось продолжить исследование');
  // Only the admitted APQ profile uses its existing closed local vocabulary.
  const value = quantity as ApqQuantity;
  return value.kind === 'triangle-area'
    ? tr('Площадь треугольника {{0}}', [named(value.triangle, view)])
    : tr('Длина отрезка {{0}}', [named(value.segment, view)]);
}

/** Mathematical action codes, never rule IDs or text parsed from a finished solution. */
export function explorationActionText<L extends ExplorationLanguage = ApqExplorationLanguage>(
  action: L['action'],
  view: Names<L>,
  presentation?: ExplorationPresentation,
): string {
  if (presentation) return presentation.title;
  if (!apq(view)) return tr('Не удалось продолжить исследование');
  const value = action as ApqMathAction;
  switch (value.kind) {
    case 'equilateral-area':
      return tr('Формула площади равностороннего треугольника {{0}}', [named(value.triangle, view)]);
    case 'heron-area':
      return tr('Формула Герона для треугольника {{0}}', [named(value.triangle, view)]);
    case 'common-height-area':
      return tr('Отношение площадей {{0}} и {{1}} при общей высоте', [named(value.triangle, view), named(value.parent, view)]);
    case 'division-length':
      return tr('Найти {{0}} по заданному отношению на {{1}}', [named(value.segment, view), named([value.a, value.b], view)]);
    case 'cosine-length':
      return tr('Найти {{0}} из длин в треугольнике {{1}}', [named(value.segment, view), named([value.vertex, value.a, value.b], view)]);
  }
}

function isCalculation<L extends ExplorationLanguage>(choice: ExplorationNextChoice<L>, view: Names<L>): boolean {
  return choice.presentation?.operation === 'calculate' || (apq(view) && choice.presentation?.operation !== 'establish');
}

export function explorationPerformText<L extends ExplorationLanguage>(choice: ExplorationNextChoice<L>, view: Names<L>): string {
  return isCalculation(choice, view) ? tr('Выполнить вычисление') : tr('Обосновать шаг');
}

export function explorationChoiceHint<L extends ExplorationLanguage = ApqExplorationLanguage>(
  choice: ExplorationNextChoice<L>,
  view: Names<L>,
): string {
  if (choice.kind === 'perform') {
    return isCalculation(choice, view)
      ? tr('Все необходимые данные установлены. Вычисление добавит доказанный факт.')
      : tr('Все необходимые утверждения установлены. Обоснование шага добавит доказанный факт.');
  }
  const requires = choice.requires
    .map((quantity, index) => explorationQuantityText(quantity, view, choice.requiresPresentation?.[index]))
    .join('; ');
  return requires
    ? tr('Нужно обосновать: {{0}}. Выбор способа ещё не доказывает результат.', [requires])
    : tr('Выбор способа ещё не доказывает результат.');
}

/** A provider without readable mathematical descriptions cannot offer active controls. */
export function explorationPresentationReady<L extends ExplorationLanguage>(view: ExplorationView<L>): boolean {
  if (apq(view)) return true;
  const titled = (value: ExplorationPresentation | undefined): boolean => Boolean(value?.title.trim());
  return (
    view.openGoals.every((goal) => titled(goal.presentation) && (!goal.committed || titled(goal.committedPresentation))) &&
    view.choices.every(
      (choice) =>
        titled(choice.presentation) &&
        (choice.kind !== 'perform' || choice.presentation?.operation === 'calculate' || choice.presentation?.operation === 'establish') &&
        choice.requiresPresentation?.length === choice.requires.length &&
        choice.requiresPresentation.every(titled) &&
        choice.producesPresentation?.length === choice.produces.length &&
        choice.producesPresentation.every(titled),
    ) &&
    view.history.every((event) => titled(event.presentation) && titled(event.targetPresentation))
  );
}

/** Only the latest performed action owns the drawing; no future witness is drawn. */
export function explorationCues<L extends ExplorationLanguage = ApqExplorationLanguage>(
  view: ExplorationView<L> | null,
  points: readonly Pt[],
): readonly Cue[] {
  if (!view) return [];
  const event = view.history.at(-1);
  if (!event || event.kind !== 'perform') return [];
  const position = (id: string) => points.find((point) => point.id === id)?.position;
  const polygon = (ids: readonly string[], color: 'aux' | 'result'): Cue[] => {
    const positions = ids.map(position);
    return positions.every((point) => point !== undefined)
      ? [{ kind: 'polygon', points: positions as Pt['position'][], color, filled: true }]
      : [];
  };
  const presentedCues =
    event.presentation &&
    (!apq(view) ||
      [event.presentation.points, event.presentation.segments, event.presentation.planes, event.presentation.polygons].some(
        (items) => items?.length,
      ));
  if (event.presentation && presentedCues) {
    const cues: Cue[] = [];
    for (const id of event.presentation.points ?? []) {
      const at = position(id);
      if (at) cues.push({ kind: 'point', at, color: 'result' });
    }
    for (const [a, b] of event.presentation.segments ?? []) {
      const from = position(a),
        to = position(b);
      if (from && to) cues.push({ kind: 'segment', from, to, color: 'result' });
    }
    for (const [a, b, c] of event.presentation.planes ?? []) {
      const first = position(a),
        second = position(b),
        third = position(c);
      if (!first || !second || !third) continue;
      const plane = planeFromPoints(first, second, third);
      if (plane) cues.push({ kind: 'plane', plane, color: 'aux' });
    }
    for (const item of event.presentation.polygons ?? []) {
      cues.push(...polygon(item.cycle, item.role === 'premise' ? 'aux' : 'result'));
    }
    return cues;
  }
  if (!apq(view)) return [];
  const action = event.action as ApqMathAction;
  switch (action.kind) {
    case 'equilateral-area':
    case 'heron-area':
      return polygon(action.triangle, 'result');
    case 'common-height-area':
      return [...polygon(action.parent, 'aux'), ...polygon(action.triangle, 'result')];
    case 'division-length':
    case 'cosine-length': {
      const [from, to] = action.segment.map(position);
      return from && to ? [{ kind: 'segment', from, to, color: 'result' }] : [];
    }
  }
}
