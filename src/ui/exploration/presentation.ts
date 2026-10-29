import { tr } from '../../i18n/messages';
import { planeFromPoints } from '../../geometry/section';
import type { ExplorationLanguage, ExplorationNextChoice, ExplorationPresentation, ExplorationView } from '../../solve/exploration/types';
import type { V3 } from '../../math/vec3';
import type { Cue, CueColor, Pt } from '../../solve/types';

/** Provider-supplied, value-free title of a goal, action or consequence; controls stay off while one is missing. */
export function explorationTitle(presentation?: ExplorationPresentation): string {
  return presentation?.title.trim() || tr('Не удалось продолжить исследование');
}

/** What a goal asks the class to do. A provider that does not say asks for a proof. */
export type ExplorationOperation = NonNullable<ExplorationPresentation['operation']>;
export const explorationOperation = (presentation?: ExplorationPresentation): ExplorationOperation =>
  presentation?.operation ?? 'establish';

/** The small label above the goal: what is asked now, or what can be written down. */
export function explorationEyebrow(operation: ExplorationOperation, ready: boolean): string {
  if (operation === 'construct') return tr('Построение');
  if (ready) return operation === 'calculate' ? tr('Можно вычислить') : tr('Можно сделать вывод');
  return operation === 'calculate' ? tr('Найти') : tr('Доказать');
}

export const explorationQuestion = (operation: ExplorationOperation): string =>
  operation === 'calculate' ? tr('Как найти?') : tr('Как доказать?');

/** What the one press of a ready conclusion or a construction is called. */
export function explorationPerformLabel(operation: ExplorationOperation): string {
  if (operation === 'construct') return tr('Построить');
  return operation === 'calculate' ? tr('Вычислить') : tr('Записать вывод');
}

/** Explicit focus on a proved goal opens replacement even before an alternative has been found. */
export function explorationReplacementGoal<L extends ExplorationLanguage>(view: ExplorationView<L>) {
  const node = view.outline?.nodes.find((node) => node.goal.id === view.activeGoal?.id);
  return node?.status === 'proved' && node.replaceable ? node : undefined;
}

/** What the class is doing now, in one line: the verb and the goal, or that the solution is found. */
export function explorationNowText<L extends ExplorationLanguage>(view: ExplorationView<L>): string | undefined {
  const goal = view.openGoals.find((candidate) => candidate.ref.id === view.activeGoal?.id);
  const proved = explorationReplacementGoal(view);
  if (proved) return `${tr('Заменить доказательство')}: ${explorationTitle(proved.presentation)}`;
  if (goal)
    return `${explorationEyebrow(explorationOperation(goal.presentation), goal.status === 'ready')} ${explorationTitle(goal.presentation)}`;
  return view.status === 'complete' ? tr('Решение найдено') : undefined;
}

/** What the press on a way is called: it either opens sub-goals or is the whole step. */
export function explorationWayLabel<L extends ExplorationLanguage>(choice: ExplorationNextChoice<L>): string {
  if (choice.kind === 'replace-method') return tr('Заменить доказательство');
  if (!choice.requiresKnown.every(Boolean)) return tr('Решать этим способом');
  const operation = explorationOperation(choice.presentation);
  if (operation === 'construct') return tr('Построить');
  return operation === 'calculate' ? tr('Вычислить этим способом') : tr('Доказать этим способом');
}

/** The session supplies dependency-safe proof order; unused work and previous justifications have separate records. */
export function explorationNotebookSteps<L extends ExplorationLanguage>(view: ExplorationView<L>) {
  const superseded = new Set(view.superseded ?? []),
    worksheet = new Set(view.worksheet ?? []);
  for (const event of view.history) if (event.kind === 'replace') superseded.add(event.replaces);
  const steps = view.history.flatMap((event, index) => (event.kind === 'perform' || event.kind === 'replace' ? [{ event, index }] : []));
  const current = steps.filter(({ index }) => !worksheet.has(index) && !superseded.has(index));
  const byIndex = new Map(current.map((step) => [step.index, step]));
  const order = view.proofOrder ?? (view.history.some((event) => event.kind === 'replace') ? [] : current.map(({ index }) => index));
  return {
    proof: order.flatMap((index) => (byIndex.has(index) ? [byIndex.get(index)!] : [])),
    worksheet: steps.filter(({ index }) => worksheet.has(index) && !superseded.has(index)),
    previous: steps.filter(({ index }) => superseded.has(index)),
  };
}

/** The current proof's numbering excludes superseded justifications and independent worksheet calculations. */
export function explorationStepNumber<L extends ExplorationLanguage>(view: ExplorationView<L>, historyIndex: number): number | undefined {
  const at = explorationNotebookSteps(view).proof.findIndex(({ index }) => index === historyIndex);
  return at < 0 ? undefined : at + 1;
}

/** A requirement of a way as the class reads it: marked known, or by what is left to do with it. */
export function explorationRequirements<L extends ExplorationLanguage>(
  choice: ExplorationNextChoice<L>,
): readonly { readonly title: string; readonly known: boolean; readonly verb: string }[] {
  return (choice.requiresPresentation ?? []).map((presentation, index) => {
    const operation = explorationOperation(presentation);
    return {
      title: explorationTitle(presentation),
      known: choice.requiresKnown[index] === true,
      verb:
        presentation.titleForm === 'action'
          ? ''
          : operation === 'construct'
            ? tr('построить')
            : operation === 'calculate'
              ? tr('найти')
              : tr('доказать'),
    };
  });
}

/** «✓ AB; найти CD»: the requirements in one line. */
export const explorationRequirementLine = (requirements: ReturnType<typeof explorationRequirements>): string =>
  requirements.map((entry) => (entry.known ? `✓ ${entry.title}` : [entry.verb, entry.title].filter(Boolean).join(' '))).join('; ');

/** A provider without readable mathematical descriptions cannot offer active controls. */
export function explorationPresentationReady<L extends ExplorationLanguage>(view: ExplorationView<L>): boolean {
  const titled = (value: ExplorationPresentation | undefined): boolean => Boolean(value?.title.trim());
  const replacement = explorationReplacementGoal(view);
  if (replacement && !titled(replacement.presentation)) return false;
  if (view.history.some((event) => event.kind === 'replace')) {
    if (!view.proofOrder) return false;
    const excluded = new Set([
      ...(view.superseded ?? []),
      ...(view.worksheet ?? []),
      ...view.history.flatMap((event) => (event.kind === 'replace' ? [event.replaces] : [])),
    ]);
    const current = view.history.flatMap((event, index) =>
      (event.kind === 'perform' || event.kind === 'replace') && !excluded.has(index) ? [index] : [],
    );
    if (
      new Set(view.proofOrder).size !== current.length ||
      view.proofOrder.length !== current.length ||
      current.some((index) => !view.proofOrder!.includes(index))
    )
      return false;
  }
  return (
    view.openGoals.every((goal) => titled(goal.presentation) && (!goal.committed || titled(goal.committedPresentation))) &&
    view.choices.every(
      (choice) =>
        titled(choice.presentation) &&
        (choice.kind !== 'perform' || choice.presentation?.operation !== undefined) &&
        choice.requiresPresentation?.length === choice.requires.length &&
        choice.requiresPresentation.every(titled) &&
        choice.producesPresentation?.length === choice.produces.length &&
        choice.producesPresentation.every(titled),
    ) &&
    view.history.every((event) => titled(event.presentation) && titled(event.targetPresentation))
  );
}

interface DrawingColors {
  readonly point: CueColor;
  readonly segment: CueColor;
  readonly plane: CueColor;
  readonly premise: CueColor;
  readonly result: CueColor;
}
const STEP_COLORS: DrawingColors = { point: 'result', segment: 'result', plane: 'aux', premise: 'aux', result: 'result' };
const GOAL_COLORS: DrawingColors = { point: 'focus', segment: 'focus', plane: 'focus', premise: 'focus', result: 'focus' };
const PREVIEW_COLORS: DrawingColors = { point: 'aux', segment: 'aux', plane: 'aux', premise: 'aux', result: 'aux' };

/** The points the performed steps of the path built, by id: the scene does not know them, the printed step does. */
function builtPoints<L extends ExplorationLanguage>(view: ExplorationView<L>): ReadonlyMap<string, { name: string; position: V3 }> {
  const built = new Map<string, { name: string; position: V3 }>();
  const superseded = new Set(view.superseded ?? []);
  for (const [index, event] of view.history.entries())
    if (!superseded.has(index) && (event.kind === 'perform' || event.kind === 'replace'))
      for (const point of event.explanation.drawing?.points ?? []) built.set(point.id, point);
  return built;
}

/** The objects a presentation names, wherever the scene or a built point says where they are; one it cannot place is left out. */
function drawn(
  presentation: ExplorationPresentation | undefined,
  points: readonly Pt[],
  colors: DrawingColors,
  built: ReadonlyMap<string, { position: V3 }>,
): Cue[] {
  if (!presentation) return [];
  const position = (id: string) => points.find((point) => point.id === id)?.position ?? built.get(id)?.position;
  const cues: Cue[] = [];
  for (const id of presentation.points ?? []) {
    const at = position(id);
    if (at) cues.push({ kind: 'point', at, color: colors.point });
  }
  for (const [a, b] of presentation.segments ?? []) {
    const from = position(a),
      to = position(b);
    if (from && to) cues.push({ kind: 'segment', from, to, color: colors.segment });
  }
  for (const [a, b, c] of presentation.planes ?? []) {
    const first = position(a),
      second = position(b),
      third = position(c);
    if (!first || !second || !third) continue;
    const plane = planeFromPoints(first, second, third);
    if (plane) cues.push({ kind: 'plane', plane, color: colors.plane });
  }
  for (const item of presentation.polygons ?? []) {
    const positions = item.cycle.map(position);
    if (positions.every((point) => point !== undefined))
      cues.push({
        kind: 'polygon',
        points: positions as Pt['position'][],
        color: item.role === 'premise' ? colors.premise : colors.result,
        filled: true,
      });
  }
  return cues;
}

/** Only the latest performed action owns the drawing; no future witness is drawn. */
export function explorationStepCues<L extends ExplorationLanguage = ExplorationLanguage>(
  view: ExplorationView<L> | null,
  points: readonly Pt[],
): readonly Cue[] {
  const event = view?.history.at(-1);
  return view && (event?.kind === 'perform' || event?.kind === 'replace')
    ? drawn(event.presentation, points, STEP_COLORS, builtPoints(view))
    : [];
}

/**
 * What the scene shows of the exploration: the goal being worked on, the requirements of the way open on its tile
 * as a preview, and the step performed last, drawn above both. The points the path has built are on the board too. Requirements and goal are statements of what is
 * asked, not results: nothing a way would produce is drawn.
 */
export function explorationCues<L extends ExplorationLanguage = ExplorationLanguage>(
  view: ExplorationView<L> | null,
  points: readonly Pt[],
  preview?: string | null,
): readonly Cue[] {
  if (!view) return [];
  const goal = view.openGoals.find((candidate) => candidate.ref.id === view.activeGoal?.id);
  const way = preview ? view.choices.find((choice) => choice.way === preview) : undefined;
  const built = builtPoints(view);
  return [
    // A point a step has built stays on the board, named, for the rest of the path.
    ...[...built.values()].map((point): Cue => ({ kind: 'point', at: point.position, label: point.name, color: 'aux' })),
    ...drawn(goal?.presentation, points, GOAL_COLORS, built),
    ...(way?.requiresPresentation ?? []).flatMap((presentation) => drawn(presentation, points, PREVIEW_COLORS, built)),
    ...explorationStepCues(view, points),
  ];
}
