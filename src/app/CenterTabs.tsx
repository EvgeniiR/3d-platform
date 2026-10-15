/** The strip above the drawing: which drawing is in front of us, the notes, and the view list. */

import type { Dispatch, ReactNode, RefObject } from 'react';
import { tr } from '../i18n/messages';
import type { SceneController } from '../ui/ScenePanel';
import { NotesButton, NotesIcon } from '../ui/SceneInk';
import { Segmented, Switch } from '../ui/atoms';
import { ViewMenu } from '../ui/ViewMenu';
import type { ViewportFlags } from '../scene/view';
import type { Action, AppState, CenterView } from './store';

/**
 * Icons of the centre tabs. They do not replace the captions but support them: a board has no
 * tooltips, yet a class in the back rows tells the figure, the net and the offset view apart by
 * silhouette before reading the word. A line by currentColor — as in the rail.
 */
const CENTER_VIEW_ICONS: Record<CenterView, ReactNode> = {
  figure: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round">
      <path d="M12 3l8 4.6v8.8L12 21l-8-4.6V7.6z" />
      <path d="M12 12l8-4.4M12 12v9M12 12L4 7.6" />
    </svg>
  ),
  net: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round">
      <path d="M9 3h6v6h6v6h-6v6H9v-6H3V9h6z" />
      <path d="M9 9h6v6H9z" />
    </svg>
  ),
  projection: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" strokeLinecap="round">
      {/* The offset drawing itself: the contour of a face and the invisible edges dashed — that
          is how a projection looks on screen. A «look» arrow would read as «download» or
          «external link». */}
      <path d="M4 5h16v14H4z" />
      <path d="M4 19L20 5" strokeDasharray="2.6 2.6" />
    </svg>
  ),
  sketch: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" strokeLinecap="round">
      {/* A schematic hand drawing: points, a line between them and a cloud of a plane — a
          silhouette that cannot be confused with the faceted figure of the neighboring tabs. */}
      <path d="M5 18c-1.6-.3-2-2.2-.6-3 -.5-1.7 1.3-3.1 2.9-2.2 1-1.5 3.4-1.1 3.9.6 1.8-.1 2.7 2 1.5 3.2.9 1.3-.3 3.1-1.9 2.8-.7 1.3-2.6 1.5-3.5.3-1.5.7-3.1-.4-2.3-1.7z" />
      <circle cx="18" cy="6" r="1.15" fill="currentColor" stroke="none" />
      <path d="M15.5 9.5L17.3 7" strokeDasharray="1.8 1.8" />
    </svg>
  ),
};

export function CenterTabs({
  headerRef,
  state,
  dispatch,
  practice,
  withFigure,
  pairAvailable,
  sceneNotesEditing,
  onToggleNotes,
  dashedAvailable,
  closeViewMenu,
  controller,
  onPreset,
}: {
  headerRef: RefObject<HTMLDivElement | null>;
  state: AppState;
  dispatch: Dispatch<Action>;
  practice: boolean;
  withFigure: boolean;
  pairAvailable: boolean;
  sceneNotesEditing: boolean;
  /** Ends note editing, or starts it when the scene is mounted. */
  onToggleNotes: () => void;
  dashedAvailable: boolean;
  closeViewMenu: boolean;
  controller: RefObject<SceneController | null>;
  onPreset: (flags: ViewportFlags) => void;
}): ReactNode {
  return (
    <div ref={headerRef} className={`center-tabs${withFigure ? ' center-tabs--over-scene' : ''}`}>
      <div className="center-tabs__views">
        <Segmented
          value={state.presentation.centerView}
          onChange={(view) => dispatch({ type: 'set-presentation', key: 'centerView', value: view })}
          ariaLabel={tr('Какой чертёж показывать')}
          options={[
            {
              value: 'figure',
              label: tr('Фигура'),
              title: tr('Только объёмный чертёж'),
              icon: CENTER_VIEW_ICONS.figure,
            },
            {
              value: 'net',
              label: tr('Развёртка'),
              title: tr('Плоская развёртка многогранника'),
              icon: CENTER_VIEW_ICONS.net,
            },
            {
              value: 'projection',
              label: tr('Проекция'),
              title: tr('Выносной чертёж: вид на выбранную грань или из выбранной вершины'),
              icon: CENTER_VIEW_ICONS.projection,
            },
            {
              value: 'sketch',
              label: tr('Набросок'),
              title: tr('Условный чертёж по образцу учебника — не точная геометрия'),
              icon: CENTER_VIEW_ICONS.sketch,
            },
          ]}
        />
      </div>

      {/* There is nothing to put beside the figure itself — it has no switch. A sketch has
        one, but only when the document really has a figure: see `pairAvailable` above. */}
      {state.presentation.centerView === 'figure' || !pairAvailable ? null : (
        <Switch
          checked={state.presentation.withFigure}
          onChange={(value) => dispatch({ type: 'set-presentation', key: 'withFigure', value: value })}
          label={tr('фигура рядом')}
          title={tr('Показывать объёмную фигуру рядом с плоским чертежом')}
        />
      )}

      {/* The right side of the header: what concerns the drawing as a whole. Annotations
        and the view list are about the 3D scene, so they stand only while it is on
        screen; in the guided lesson the annotations are not part of the route. */}
      <div className="center-tabs__actions">
        {withFigure && !practice ? (
          <NotesButton className="btn hit-target btn--default btn--sm center-tabs__notes" onClick={() => onToggleNotes()}>
            {sceneNotesEditing ? (
              tr('К фигуре')
            ) : (
              <>
                <NotesIcon />
                {tr('Пометки')}
              </>
            )}
          </NotesButton>
        ) : null}
        {/* Keyed by the walkthrough: an open list never stays open across entering, folding or leaving it. */}
        <ViewMenu
          key={String(state.walkthrough)}
          withFigure={withFigure}
          flags={state.presentation.flags}
          sceneMeasures={state.presentation.sceneMeasures}
          labelScale={state.presentation.labelScale}
          projection={state.presentation.projection}
          stepReveal={state.presentation.stepReveal}
          dashedAvailable={dashedAvailable}
          closeRequested={closeViewMenu}
          onStandardView={(view) => controller.current?.setStandardView(view)}
          onFit={() => controller.current?.fitView()}
          onPreset={onPreset}
          dispatch={dispatch}
        />
      </div>
    </div>
  );
}
