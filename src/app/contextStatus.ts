import { tr } from '../i18n/messages';
import type { ObjectActionContext } from './objectActions';
import { objectActions, selectionDescription } from './objectActions';
import { leadingAction, multiObjectActions } from './multiObjectActions';
import type { SceneObjectSelections } from './selection';

/** A refusal written as a button's hint starts a sentence here, so it loses its capital. */
const lowerFirst = (text: string): string => text.charAt(0).toLowerCase() + text.slice(1);

/** The neutral status strip names the current object and asks for exactly one next step. */
export interface ContextStatus {
  mode: string | null;
  message: string;
}

/** The constructions on planes that sit in other groups: beside a polyhedron they follow the section and never lead. */
const PLANE_FOLLOW_UPS: ReadonlySet<string> = new Set(['plane-projection', 'line-plane-point', 'plane-plane-line']);

/**
 * Build the neutral selection hint without recreating the object's command rules.
 * `objectActions` decides whether a construction exists, is disabled, and what its next
 * step means; this function only turns the first available declaration into a sentence.
 */
export function selectionContextStatus(
  context: ObjectActionContext,
  selections: SceneObjectSelections,
  column: { open: boolean; entry: string } = { open: true, entry: tr('Построение') },
): ContextStatus | null {
  if (selections.length === 0) return null;
  // The strip never points at a closed drawer: it names the control that opens it, the way
  // the task panel's hint does (`taskPanelHint`).
  const inColumn = (action: string): string =>
    column.open ? tr('в панели «{{0}}» — «{{1}}»', [column.entry, action]) : tr('откройте «{{0}}» → «{{1}}»', [column.entry, action]);
  const chooseAction = column.open
    ? tr('выберите действие в панели «{{0}}»', [column.entry])
    : tr('откройте «{{0}}» и выберите действие', [column.entry]);
  const descriptions = selections.map((selection) => selectionDescription(context.state.scene, context.faces, selection, context.state));
  if (descriptions.some((description) => description === null)) return null;

  if (selections.length > 1) {
    const labels = descriptions.map((description) => description?.label ?? '');
    const names = labels.length > 1 ? tr('{{0}} и {{1}}', [labels.slice(0, -1).join(', '), labels[labels.length - 1]]) : labels[0];
    /*
     * The strip quotes the button rather than paraphrasing it. `multiObjectActions` words
     * every action over a set of objects once; a second, lower-case retelling here would
     * be a place for the two to drift apart, and a teacher looking for what was promised
     * would be hunting for a button that says something else.
     *
     * “No shared action available” is reserved for what it says. A set whose every action is
     * refused — most often because the construction is already standing on the drawing —
     * is answered with that refusal instead, because the two states look identical from
     * the strip and mean opposite things.
     */
    // A mark is an annotation, a centre of a triangle is what any three points offer, and beside a polyhedron a plane is a
    // follow-up to the section: none of them is the construction the set was chosen for.
    const actions = multiObjectActions(context, selections).filter(
      (action) =>
        action.group !== 'marks' &&
        action.group !== 'triangle' &&
        !(context.faces.length > 0 && (action.group === 'planes' || PLANE_FOLLOW_UPS.has(action.id))),
    );
    // Only a construction the set was chosen for is quoted. A ready “Project a segment…” beside a refused pair of parallel sections is no answer for two skew edges,
    // so then the strip sends the teacher to the list without recommending any of it.
    // An open-ended request — the polyhedron on points — only goes on choosing, so it is
    // quoted after a refusal that has something to say, not before it.
    const openEnded = (action: (typeof actions)[number]): boolean =>
      action.effect.kind === 'collect' && action.effect.request.atLeast !== undefined;
    const refused = actions.find((action) => action.disabled && action.hint);
    const continuing = actions.find((action) => !action.disabled);
    const mode =
      selections.length === 3
        ? tr('Три объекта')
        : selections.length > 3
          ? tr('Выбрано объектов: {{0}}', [selections.length])
          : tr('Два объекта');
    const leading = leadingAction(actions);
    if (leading) return { mode, message: tr('Выбраны: {{0}} — {{1}}', [names, inColumn(leading.label)]) };
    if (actions.some((action) => !action.disabled && !openEnded(action))) {
      return { mode, message: tr('Выбраны: {{0}} — {{1}}', [names, chooseAction]) };
    }
    if (refused?.hint) return { mode, message: tr('Выбраны: {{0}} — {{1}}', [names, lowerFirst(refused.hint)]) };
    if (continuing) return { mode, message: tr('Выбраны: {{0}} — {{1}}', [names, inColumn(continuing.label)]) };
    // One line, and no list of combinations: the inspector of the set has room to name
    // them and does; the strip that tried to do both wrapped and lost its last words.
    return { mode, message: tr('Выбраны: {{0}} — общего действия для них нет', [names]) };
  }

  const selection = selections[0];
  const description = descriptions[0];
  if (!selection || !description) return null;
  const next = objectActions(context, selection).find((action) => action.nextStep !== undefined && !action.active && !action.disabled);
  const chosen = description.gender === 'feminine' ? tr('Выбрана') : description.gender === 'neuter' ? tr('Выбрано') : tr('Выбран');
  return {
    mode: null,
    message: next?.nextStep
      ? tr('{{0}} {{1}} — можно {{2}}', [chosen, description.label, next.nextStep])
      : `${chosen} ${description.label} — ${chooseAction}`,
  };
}
