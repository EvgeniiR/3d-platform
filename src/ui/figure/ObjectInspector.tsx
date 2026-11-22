import { tr } from '../../i18n/messages';
/** The inspector of one selected object: the shared frame, then the body of its kind. */

import { type ReactNode, useMemo, useState } from 'react';
import { axialSectionOf, transverseSectionOf } from '../../app/sectionConstructions';
import { hideableRef, namedByStatement, selectionAppearsAtStep } from '../../app/visibility';
import { inspectMark } from './MarkInspector';
import { axisNoun } from '../../model/coordinateFrame';
import { pointName } from '../../model/sceneNames';
import type { Measurement } from '../../model/measures';
import { Callout, Explanation, useExplanation } from '../atoms';
import { ConfirmModal } from '../Modals';
import type { SceneObjectSelection } from '../../app/selection';
import { actionGroup, describeSelection, objectActions, runObjectAction, type ObjectAction } from '../../app/objectActions';
import { coordinateGroupOpen } from '../../app/coordinateActions';
import { catalogGroups, selectionKindLine } from '../../app/catalogGroups';
import type { FigurePanelProps } from './types';
import { ContextPanelHeader, InspectorMeasurementContext } from './panelParts';
import { ObjectActionButtons, AppearanceBlock, ACTION_GROUP_ORDER, inspectorActionGroup } from './ActionButtons';
import { inspectAxis, inspectEdge, inspectSegment } from './LineInspectors';
import { inspectSection } from './SectionInspector';
import type { InspectorContext } from './inspectorContext';
import { LengthConstructionForm, type LengthFormKind } from './LengthConstructionForm';
import { inspectPolygon } from './PolygonInspector';
import { inspectPoint } from './PointInspector';
import { SurfaceRouteInspector } from './SurfaceRouteForm';
import { PolygonTransformForm } from './PolygonTransformForm';
import { inspectFace, inspectPolyhedronFace, inspectCircle, inspectPolyhedron, inspectBody } from './ShapeInspectors';

export function ObjectInspector(
  props: FigurePanelProps & {
    selection: SceneObjectSelection;
    backLabel: string;
    onBack: () => void;
    navigation?: ReactNode;
  },
): ReactNode {
  const { state, selection, backLabel, onBack, dispatch } = props;
  const scene = state.scene;
  const [confirm, setConfirm] = useState<ObjectAction | null>(null);
  const [lengthForm, setLengthForm] = useState<LengthFormKind | null>(null);
  const [surfaceRouteOpen, setSurfaceRouteOpen] = useState(false);
  // One "?" for the whole inspector, in its header: what the object's actions do, and the
  // sentence about the object itself, are read on request instead of under every button.
  const help = useExplanation();

  /**
   * A deletion that takes someone else's work with it asks first and names the loss. The
   * question travels with the action, so the same loss is described in the same words from
   * the inspector and from the context menu.
   */
  const actions = objectActions(
    { state, faces: props.faces, projectionBase: props.projectionBase, sceneShown: props.sceneShown },
    selection,
  );
  const run = (action: ObjectAction): void => {
    if (action.confirm) {
      setConfirm(action);
      return;
    }
    // The camera turns to a face: no document changes and there is nothing to undo.
    if (action.effect.kind === 'turn') {
      props.onTurnToFace?.(action.effect.face);
      return;
    }
    // The point walks along its line: the workspace plays it, the document stays as it is.
    if (action.effect.kind === 'command' && action.effect.command === 'play-point' && selection.kind === 'point') {
      props.onPlayPoint?.(selection.id);
      return;
    }
    if (
      action.effect.kind === 'command' &&
      (action.effect.command === 'ray-length-form' ||
        action.effect.command === 'ray-length-source-form' ||
        action.effect.command === 'triangle-lengths-form')
    ) {
      props.onCancelFormOperand?.();
      setLengthForm(action.effect.command);
      return;
    }
    if (action.effect.kind === 'command' && action.effect.command === 'surface-route-form') {
      props.onCancelFormOperand?.();
      setSurfaceRouteOpen(true);
      return;
    }
    if (action.effect.kind === 'command' && action.effect.command === 'transform-polygon' && selection.kind === 'polygon') {
      props.onOpenPolygonTransform?.(selection.id);
      return;
    }
    // An action short of an object opens its request instead of building: from here a
    // click on any drawing names the next object (see `startCollecting` in `App`).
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
  // Frequent constructions precede appearance; the remaining groups follow it.
  const mainAction = (action: ObjectAction): boolean => inspectorActionGroup(action) === 'construct';
  const openGroups: ReadonlySet<string> = coordinateGroupOpen(state) ? new Set(['coordinates']) : new Set();
  const actionButtons = (items: readonly ObjectAction[], extras?: ReadonlyMap<string, ReactNode>): ReactNode => (
    <ObjectActionButtons
      grouped
      extras={extras}
      taughtAction={props.taughtAction}
      openGroups={openGroups}
      actions={items}
      armedActionId={props.collectingActionId}
      onRun={run}
    />
  );
  const main = actionButtons(actions.filter(mainAction));
  const furtherList = actions.filter(
    (action) => !mainAction(action) && (ACTION_GROUP_ORDER as readonly string[]).includes(actionGroup(action)),
  );
  const furtherActions = actionButtons(furtherList);
  const furtherActionsWith = (lines: ReactNode): ReactNode => actionButtons(furtherList, new Map([['lines', lines]]));
  const appearanceActions = actions.filter((action) => actionGroup(action) === 'appearance');
  const hideable = hideableRef(scene, selection);
  const later = selectionAppearsAtStep(state, selection);
  const forcedVisible = Boolean(hideable && selection.kind !== 'section' && namedByStatement(state, hideable));
  const appearance = (style?: ReactNode, secondary?: ReactNode, lineStyle?: string | null): ReactNode => (
    <AppearanceBlock
      forcedVisible={forcedVisible}
      lineStyle={lineStyle}
      secondary={secondary}
      actions={appearanceActions}
      armedActionId={props.collectingActionId}
      onRun={run}
    >
      {style}
    </AppearanceBlock>
  );
  const removalActions = actions.filter((action) => actionGroup(action) === 'remove');
  const removals =
    removalActions.length > 0 ? (
      <div className="action-removals">
        <ObjectActionButtons actions={removalActions} armedActionId={props.collectingActionId} onRun={run} />
      </div>
    ) : null;
  const kindLine = useMemo(
    () =>
      selectionKindLine(
        catalogGroups({
          scene,
          resolved: props.resolved,
          circles: props.circles,
          polyhedra: props.polyhedra,
          sections: props.sections,
          bodies: props.bodies,
          faces: props.faces,
          edges: props.edges,
          task: { taskKind: props.state.taskKind, slots: props.state.slots },
        }),
        scene.points.find((point) => selection.kind === 'point' && point.id === selection.id)?.role,
        selection,
      ),
    [
      scene,
      props.resolved,
      props.circles,
      props.polyhedra,
      props.sections,
      props.bodies,
      props.faces,
      props.edges,
      props.state.taskKind,
      props.state.slots,
      selection,
    ],
  );
  // What is true of the object itself and says nothing about a refusal or a value: it has
  // no place of its own on the panel, so it opens with the "?".
  const hostBody = selection.kind === 'body' ? scene.bodies.find((candidate) => candidate.id === selection.id) : undefined;
  const objectNote: string | null =
    selection.kind === 'face'
      ? tr('Выбранная грань подсвечена на всех видимых чертежах.')
      : hostBody && hostBody.kind !== 'sphere' && !(axialSectionOf(scene, hostBody.id) && transverseSectionOf(scene, hostBody.id))
        ? // The sentence explains the two presses of the list, so it goes when they do: once
          // both cuts are built the list offers to remove them instead.
          tr(
            'Осевое и поперечное сечения становятся объектами чертежа: осевое — многоугольником, поперечное — кругом. У объекта есть площадь, цвет и своё построение: «Построить вершины и стороны» у многоугольника, «Построить центр» у круга.',
          )
        : null;
  // The object's own sentence is all this "?" holds: what each button does is read under the
  // "?" of the group the button stands in.
  const helpShown = objectNote !== null;

  const nameOf = (id: string) => pointName(scene, id);
  const positionOf = (id: string) => props.resolved.byId.get(id)?.position ?? null;
  const title = describeSelection(scene, props.faces, selection, props.state) ?? tr('Объект');
  const transformOpen = selection.kind === 'polygon' && props.polygonTransformId === selection.id;

  const shell = (heading: string, body: ReactNode, measure: readonly Measurement[] = [], reserveMeasureSlot = false): ReactNode => (
    <div className="context-panel object-inspector" data-figure-route="inspector" data-inspects={selection.kind}>
      {confirm ? (
        <ConfirmModal
          title={confirm.confirm?.title ?? ''}
          consequence={confirm.confirm?.consequence ?? ''}
          confirmLabel={confirm.confirm?.confirmLabel ?? tr('Удалить')}
          onConfirm={() => runObjectAction(confirm.effect, dispatch, confirm.repeatable)}
          onClose={() => setConfirm(null)}
        />
      ) : null}
      <ContextPanelHeader
        key={transformOpen ? 'transform' : 'inspect'}
        title={heading}
        backLabel={backLabel}
        onBack={onBack}
        focusTitle
        navigation={props.navigation}
        help={helpShown ? help : undefined}
        subtitle={selection.kind === 'section' ? undefined : selection.kind === 'axis' ? axisNoun(selection.axis) : kindLine}
      />
      <InspectorMeasurementContext value={{ measurements: measure, reserveWhenEmpty: reserveMeasureSlot }}>
        <div className="object-inspector__body">
          {helpShown ? <Explanation explanation={help}>{objectNote ? <p className="hint">{objectNote}</p> : null}</Explanation> : null}
          {later !== null ? (
            <Callout kind="info">{tr('Появится на шаге {{0}} решения учителя: до него объекта нет на чертеже.', [later])}</Callout>
          ) : null}
          {body}
        </div>
      </InspectorMeasurementContext>
    </div>
  );

  if (later !== null) return shell(title, null);

  if (surfaceRouteOpen) {
    const close = () => {
      props.onCancelFormOperand?.();
      setSurfaceRouteOpen(false);
    };
    return <SurfaceRouteInspector {...props} backLabel={title} onClose={close} />;
  }

  if (lengthForm) {
    const close = () => {
      props.onCancelFormOperand?.();
      setLengthForm(null);
    };
    return (
      <div className="context-panel object-inspector" data-figure-route="inspector" data-inspects={selection.kind}>
        <ContextPanelHeader
          title={lengthForm === 'triangle-lengths-form' ? tr('Треугольник по длинам') : tr('Длина на луче')}
          backLabel={title}
          onBack={close}
          focusTitle
        />
        <LengthConstructionForm
          {...props}
          kind={lengthForm}
          active
          source={selection}
          dispatch={(action) => {
            close();
            dispatch(action);
          }}
        />
      </div>
    );
  }

  if (transformOpen && props.onClosePolygonTransform) {
    return shell(
      title,
      <PolygonTransformForm
        scene={scene}
        resolved={props.resolved}
        id={selection.id}
        onClose={props.onClosePolygonTransform}
        dispatch={dispatch}
      />,
    );
  }

  const ctx: InspectorContext = {
    props,
    scene,
    main,
    furtherActions,
    furtherActionsWith,
    appearance,
    removals,
    title,
    nameOf,
    positionOf,
    shell,
    unavailable: <UnavailableObjectInspector backLabel={backLabel} onBack={onBack} />,
  };
  switch (selection.kind) {
    case 'figure':
      return shell(title, furtherActions);
    case 'edge':
      return inspectEdge(ctx, selection);
    case 'segment':
      return inspectSegment(ctx, selection);
    case 'point':
      return inspectPoint(ctx, selection);
    case 'polyhedron-face':
      return inspectPolyhedronFace(ctx, selection);
    case 'face':
      return inspectFace(ctx, selection);
    case 'circle':
      return inspectCircle(ctx, selection);
    case 'polyhedron':
      return inspectPolyhedron(ctx, selection);
    case 'polygon':
      return inspectPolygon(ctx, selection.id);
    case 'section':
      return inspectSection(ctx, selection);
    case 'body':
      return inspectBody(ctx, selection);
    case 'axis':
      return inspectAxis(ctx);
    case 'mark':
      return inspectMark(ctx, selection);
  }
}

function UnavailableObjectInspector({ backLabel, onBack }: { backLabel: string; onBack: () => void }): ReactNode {
  return (
    <div className="context-panel object-inspector" data-figure-route="inspector">
      <ContextPanelHeader title={tr('Объект недоступен')} backLabel={backLabel} onBack={onBack} />
      <div className="object-inspector__body">
        <Callout kind="info">{tr('Объект изменился или был удалён. Вернитесь к списку и выберите его заново.')}</Callout>
      </div>
    </div>
  );
}
