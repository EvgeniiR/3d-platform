import { tr } from '../../i18n/messages';
/** The inspector of two or three chosen objects. */

import { type ReactNode, useState } from 'react';
import { Button, Callout } from '../atoms';
import { ConfirmModal } from '../Modals';
import { relationObject, selectionKey, type SceneObjectSelections } from '../../app/selection';
import { objectRelation } from '../../model/relations';
import { comparisonBodyName } from '../../app/sceneComparison';
import { resolveScene } from '../../model/resolveScene';
import { multiObjectActions, NO_SEVERAL_ACTION_HINT } from '../../app/multiObjectActions';
import { describeSelection, runObjectAction, type ObjectAction } from '../../app/objectActions';
import type { FigurePanelProps } from './types';
import { ContextPanelHeader, MeasureReveal } from './panelParts';
import { ObjectActionButtons } from './ActionButtons';
import { SurfaceRouteInspector } from './SurfaceRouteForm';

/**
 * The inspector of several chosen objects.
 *
 * It composes nothing of its own: `multiObjectActions` is asked with the whole set, and
 * the very same function, asked with one object, is what puts these actions into that
 * object's own list. So an action reached by choosing the objects first and an action
 * reached by pressing the button first are one action, worded once (see
 * `src/app/multiObjectActions.ts`).
 */
export function SeveralObjectsInspector(
  props: FigurePanelProps & {
    selections: SceneObjectSelections;
    backLabel: string;
    onBack: () => void;
    navigation?: ReactNode;
  },
): ReactNode {
  const { state, selections, backLabel, onBack, dispatch } = props;
  const [confirm, setConfirm] = useState<ObjectAction | null>(null);
  const [surfaceRouteOpen, setSurfaceRouteOpen] = useState(false);
  const actions = multiObjectActions({ state, faces: props.faces, projectionBase: props.projectionBase }, selections);
  const readouts = actions.filter((action) => action.effect.kind === 'measure');
  const commands = actions.filter((action) => action.effect.kind !== 'measure');
  const names = selections.map(
    (selection) =>
      (readouts.length > 0 ? comparisonBodyName(state.scene, selection) : null) ??
      describeSelection(state.scene, props.faces, selection, state) ??
      tr('Недоступный объект'),
  );
  // How the two stand to each other, in any scene: a reveal, closed until asked for (D-059).
  // It is mounted anew with every pair, so a changed selection finds it closed.
  const relation = (): ReactNode => {
    if (selections.length !== 2) return null;
    const resolved = resolveScene(state.scene);
    const first = relationObject(state.scene, resolved, props.faces, selections[0]);
    const second = relationObject(state.scene, resolved, props.faces, selections[1]);
    if (!first || !second) return null;
    return (
      <MeasureReveal
        key={selections.map(selectionKey).join(' ')}
        measurements={objectRelation(first, second, state.scale)}
        showLabel={tr('Показать положение и размеры')}
        hideLabel={tr('Скрыть положение и размеры')}
      />
    );
  };
  const run = (action: ObjectAction): void => {
    if (action.confirm) {
      setConfirm(action);
      return;
    }
    if (action.effect.kind === 'command' && action.effect.command === 'surface-route-form') {
      props.onCancelFormOperand?.();
      setSurfaceRouteOpen(true);
      return;
    }
    if (action.effect.kind === 'collect') {
      props.onCollect?.(action);
      return;
    }
    // From a part of a construction to the whole it belongs to: nothing is built, the
    // column simply changes what it is looking at.
    if (action.effect.kind === 'select') {
      props.onSelect(action.effect.selection);
      return;
    }
    runObjectAction(action.effect, dispatch, action.repeatable);
  };

  if (surfaceRouteOpen) {
    const close = () => {
      props.onCancelFormOperand?.();
      setSurfaceRouteOpen(false);
    };
    return <SurfaceRouteInspector {...props} backLabel={tr('Два объекта')} onClose={close} />;
  }

  return (
    <div className="context-panel object-inspector several-inspector" data-figure-route="inspector" data-inspects="several">
      {confirm ? (
        <ConfirmModal
          title={confirm.confirm?.title ?? ''}
          consequence={confirm.confirm?.consequence ?? ''}
          confirmLabel={confirm.confirm?.confirmLabel ?? tr('Продолжить')}
          onConfirm={() => runObjectAction(confirm.effect, dispatch, confirm.repeatable)}
          onClose={() => setConfirm(null)}
        />
      ) : null}
      <ContextPanelHeader
        title={
          selections.length === 3
            ? tr('Три объекта')
            : selections.length > 3
              ? tr('Выбрано объектов: {{0}}', [selections.length])
              : tr('Два объекта')
        }
        backLabel={backLabel}
        onBack={onBack}
        focusTitle
        navigation={props.navigation}
      />
      <div className="object-inspector__body">
        <ol className="several-inspector__objects" aria-label={tr('Выбранные объекты')}>
          {names.map((name, index) => (
            <li key={selectionKey(selections[index])}>{name}</li>
          ))}
        </ol>
        {readouts.map((action) =>
          action.effect.kind === 'measure' ? (
            <MeasureReveal
              key={action.id}
              measurements={action.effect.measurements}
              showLabel={action.label}
              hideLabel={action.effect.hideLabel}
            />
          ) : null,
        )}
        {relation()}
        <Button variant="ghost" onClick={() => props.onSelect(null)}>
          {tr('Снять выбор')}
        </Button>
        {commands.length > 0 ? (
          <ObjectActionButtons
            actions={commands}
            headed
            /* A request for three objects reaches this panel with two of them named, so
                 the button that opened it stays lit here as well. */
            armedActionId={props.collectingActionId}
            onRun={run}
          />
        ) : readouts.length === 0 ? (
          <Callout kind="info">{NO_SEVERAL_ACTION_HINT}</Callout>
        ) : null}
        <p className="hint hint--tight">{tr('«Добавить к выбору» (или Ctrl или Cmd + щелчок) снимает объект или добавляет ещё один.')}</p>
      </div>
    </div>
  );
}
