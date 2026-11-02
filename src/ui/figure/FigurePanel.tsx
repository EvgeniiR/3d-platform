import { FormOperandContext } from './OperandSelect';
import { tr } from '../../i18n/messages';
/**
 * The left column: the construction overview (with the list of the scene's objects), the
 * inspector of the selected object, the add form and the full figure editor.
 *
 * The column is one place with three routes and exactly one of them on screen. The route is
 * named explicitly (`FigureRoute`) and visible from outside through the `data-figure-route`
 * attribute: while it was a set of independent flags, selecting an object silently overwrote an
 * open editor, and “Back” (Back) returned to somewhere other than where the teacher came from.
 *
 * The overview's object list and the inspector, and only they, manage the scene's objects: the figure editor
 * is responsible for the figure itself — its template, its dimensions and the vertex coordinates.
 */

import type { ReactNode } from 'react';
import { selectionKey } from '../../app/selection';
import { collectingAction } from '../../app/multiObjectActions';
import type { FigurePanelProps, FigureRoute } from './types';
import { ConstructionOperation } from './ConstructionOperation';
import { ConstructionNavigator } from './ConstructionNavigator';
import { ContextPanelHeader } from './panelParts';
import { FigureSummary } from './FigureSummary';
import { FigureOverview } from './FigureOverview';
import { FigureEditor } from './FigureEditor';
import { AddObjectPanel } from './AddObjectPanel';
import { SeveralObjectsInspector } from './SeveralObjectsInspector';
import { ObjectInspector } from './ObjectInspector';

/**
 * The left column: the construction overview (with the list of the scene's objects), the
 * inspector of the selected object, the add form and the full figure editor.
 *
 * The column is one place with three routes and exactly one of them on screen. The route is
 * named explicitly (`FigureRoute`) and visible from outside through the `data-figure-route`
 * attribute: while it was a set of independent flags, selecting an object silently overwrote an
 * open editor, and “Back” (Back) returned to somewhere other than where the teacher came from.
 *
 * The overview's object list and the inspector, and only they, manage the scene's objects: the figure editor
 * is responsible for the figure itself — its template, its dimensions and the vertex coordinates.
 */

export type { FigurePanelProps, FigureRoute } from './types';

/** Where «Назад» (Back) returns from each route — and how to say so in words. */
const PARENT_ROUTE: Record<FigureRoute, FigureRoute> = {
  overview: 'overview',
  editor: 'overview',
  add: 'overview',
};

const ROUTE_BACK_LABEL: Record<FigureRoute, string> = {
  overview: tr('К обзору'),
  editor: tr('К редактору фигуры'),
  add: tr('К добавлению'),
};

/**
 * The usual view of the column — the overview and the contextual inspector. The full coordinate
 * editor and the creation forms stay available, but only by an explicit decision to open them.
 */
export function FigurePanel(props: FigurePanelProps): ReactNode {
  const { selections, onSelect, route, onRoute: setRoute } = props;
  const selection = selections[0] ?? null;
  const operation = props.collectingActionId
    ? collectingAction(
        { state: props.state, faces: props.faces, projectionBase: props.projectionBase },
        props.collectingActionId,
        selections,
      )
    : null;
  return (
    <FormOperandContext.Provider
      value={{ active: props.formOperand?.owner ?? null, start: props.onStartFormOperand, cancel: props.onCancelFormOperand }}
    >
      {selection || route !== 'overview' ? (
        <div className="construction-figure-summary">
          <FigureSummary
            state={props.state}
            faces={props.faces}
            compact
            editing={route === 'editor' && selection === null}
            onEdit={() => {
              onSelect(null);
              setRoute('editor');
            }}
          />
        </div>
      ) : null}
      {operation ? <ConstructionOperation key={props.collectingActionId} {...props} operation={operation} /> : null}
      <div hidden={selection !== null || Boolean(operation)} inert={selection !== null || Boolean(operation)}>
        {route === 'editor' ? (
          <div className="context-panel" data-figure-route="editor">
            <ContextPanelHeader
              title={tr('Редактор фигуры')}
              backLabel={ROUTE_BACK_LABEL[PARENT_ROUTE.editor]}
              onBack={() => setRoute('overview')}
            />
            <FigureEditor {...props} />
          </div>
        ) : route === 'add' ? (
          <div className="context-panel" data-figure-route="add">
            <ContextPanelHeader
              title={tr('Добавить построение')}
              backLabel={ROUTE_BACK_LABEL[PARENT_ROUTE.add]}
              onBack={() => setRoute('overview')}
            />
            <AddObjectPanel {...props} />
          </div>
        ) : (
          <FigureOverview {...props} />
        )}
      </div>
      <div hidden={Boolean(operation)} inert={Boolean(operation)}>
        {selections.length > 1 ? (
          <SeveralObjectsInspector
            {...props}
            key={selections.map(selectionKey).join('+')}
            selections={selections}
            backLabel={ROUTE_BACK_LABEL[route]}
            onBack={() => onSelect(null)}
            navigation={<ConstructionNavigator {...props} />}
          />
        ) : selection ? (
          <ObjectInspector
            {...props}
            key={selectionKey(selection)}
            selection={selection}
            backLabel={ROUTE_BACK_LABEL[route]}
            onBack={() => onSelect(null)}
            navigation={<ConstructionNavigator {...props} />}
          />
        ) : null}
      </div>
    </FormOperandContext.Provider>
  );
}
