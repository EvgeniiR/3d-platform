import { tr } from '../../i18n/messages';
import { trRich } from '../trRich';
/** The overview route: the figure card, the list of the scene's objects and the figure's own elements. */

import { displayName } from '../../math/format';
import { type ReactNode, useEffect, useMemo, useState } from 'react';
import { bodyWord, describeCircle, describePolyhedron, describeSection } from '../../model/sceneWording';
import { eulerMeasures, figureMeasures } from '../../model/measures';
import { relationRows } from '../../model/similarityMeasures';
import { Button, Callout, ExplainToggle, Explanation, useExplanation } from '../atoms';
import { catalogGroups } from '../../app/catalogGroups';
import { multiObjectActions } from '../../app/multiObjectActions';
import { MAIN_FIGURE_SELECTION } from '../../app/sceneComparison';
import { getTemplate } from '../../model/templates';
import type { FigurePanelProps } from './types';
import { MeasureReveal, PanelDisclosure } from './panelParts';
import { ObjectActionButtons } from './ActionButtons';
import { figureBodyActions, figureCompletionActions, runObjectAction, type ObjectAction } from '../../app/objectActions';
import { FigureEditedCallout, FigureIssueList } from './figureNotices';
import { FigureSummary } from './FigureSummary';
import { CoordinatePointCard } from './CoordinatePointCard';
import { ShowCoordinatePlanes } from './ShowCoordinatePlanes';
import { CatalogGroupView, FigureElements } from './ObjectCatalog';

export function FigureOverview({
  state,
  resolved,
  circles,
  polyhedra,
  bodies,
  sections,
  faces,
  edges,
  figureAnalysis,
  onSelect,
  onCollect,
  onHover,
  onRoute,
  problemBankLink,
  dispatch,
}: FigurePanelProps): ReactNode {
  const { scene } = state;
  const [query, setQuery] = useState('');
  const [unfolded, setUnfolded] = useState<Record<string, boolean>>({});
  const vertices = scene.points.filter((point) => point.role === 'vertex').length;
  // A click on a row leads away from the list, and `pointerleave` on a vanishing button will no
  // longer arrive: the list itself removes the highlight when it leaves the screen.
  useEffect(() => () => onHover(null), [onHover]);
  const groups = useMemo(
    () =>
      catalogGroups({
        scene,
        resolved,
        circles,
        polyhedra,
        sections,
        bodies,
        faces,
        edges,
        task: { taskKind: state.taskKind, slots: state.slots },
      }),
    [scene, resolved, circles, polyhedra, sections, bodies, faces, edges, state.taskKind, state.slots],
  );
  // The teacher's own objects, kind by kind; a kind the scene has none of is not listed — a
  // row of zeros on a clean board says nothing the hint below does not.
  const matching = groups.map((group) => ({
    ...group,
    rows: group.rows.filter((row) => `${row.title} ${row.detail}`.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase())),
  }));
  const builtGroups = matching.filter((group) => group.origin === 'built' && group.rows.length > 0);
  const figureGroups = matching.filter((group) => group.origin === 'figure');
  const constructed = groups.some((group) => group.origin === 'built' && group.rows.length > 0);
  // The list's description is read on request. An empty board keeps its instruction on
  // screen (it is the only place that says where an object's menu comes from), so there
  // is nothing to explain yet.
  const objectsHelp = useExplanation();
  const objectsExplanation = constructed ? tr('Выберите объект на чертеже или в списке, чтобы посмотреть его размеры и оформление.') : null;
  const roundOverview = vertices === 0 && scene.bodies.length > 0;
  // A sphere, a cylinder or a cone in or about the figure: one press builds the centres and the body.
  const bodyActions = useMemo(() => (vertices >= 4 ? figureBodyActions({ state, faces }) : []), [vertices, state, faces]);
  // Pouring a liquid is a rare demonstration: it stands with the bodies behind a disclosure, not under the dimensions.
  const liquidActions = useMemo(() => figureCompletionActions({ state, faces }), [state, faces]);
  const comparisons = useMemo(
    () => (faces.length > 0 ? multiObjectActions({ state, faces }, [MAIN_FIGURE_SELECTION]) : []),
    [state, faces],
  );
  const runBodyAction = (action: ObjectAction): void => {
    if (action.effect.kind === 'select') onSelect(action.effect.selection);
    else runObjectAction(action.effect, dispatch, action.repeatable);
  };
  /*
   * The volume and the total surface of the figure itself — in the same place as its vertices
   * and faces, and under the same «Показать размеры» (Show dimensions) button as for a face, an
   * edge and a body: as a rule this is the answer to the problem, and the whole class sees the
   * card.
   *
   * An empty list means «nothing to measure», not zero: a scene of round bodies alone has no
   * polyhedron, and a figure with a broken hull has no surface — and `FigureIssueList` below
   * already names the reason.
   */
  const figureSize = useMemo(
    () =>
      roundOverview
        ? []
        : [
            ...figureMeasures(
              faces.map((face) => face.positions),
              state.scale,
            ),
            ...eulerMeasures(faces.map((face) => face.positions)),
            ...relationRows(scene, { kind: 'figure' }, state.scale),
          ],
    [roundOverview, faces, scene, state.scale],
  );
  // An object's error is visible outside the catalogue too: it used to be shown only by the
  // editor's lists, and editing the dimensions could silently break an inscribed body.
  const broken = [
    ...resolved.points.filter((point) => point.error).map((point) => displayName(point.name)),
    ...circles.filter((circle) => circle.error).map((circle) => describeCircle(scene, circle)),
    ...polyhedra
      .filter((polyhedron) => polyhedron.error)
      .flatMap((polyhedron) => {
        const stored = scene.polyhedra.find((candidate) => candidate.id === polyhedron.id);
        return stored ? [describePolyhedron(scene, stored)] : [];
      }),
    ...sections.filter((section) => section.error).map((section) => describeSection(scene, section)),
    ...bodies.filter((body) => body.error).map((body) => bodyWord(body.kind)),
  ];

  return (
    <div className="panel figure-overview" data-figure-route="overview" data-practice-target="select-edge">
      <h2 className="sr-only">{tr('Обзор фигуры')}</h2>
      <FigureSummary state={state} faces={faces} onEdit={() => onRoute('editor')}>
        {state.templateError ? <Callout kind="error">{state.templateError}</Callout> : null}
        {scene.template ? <FigureEditedCallout state={state} dispatch={dispatch} /> : null}
        <FigureIssueList issues={figureAnalysis.issues} scene={scene} onSelect={onSelect} />
        <MeasureReveal measurements={figureSize} />
        {comparisons.length > 0 ? (
          <ObjectActionButtons actions={comparisons} onRun={(action) => onCollect?.(action, MAIN_FIGURE_SELECTION)} />
        ) : null}
        {bodyActions.length + liquidActions.length > 0 ? (
          <PanelDisclosure title={tr('Вписать тело, налить жидкость')}>
            <ObjectActionButtons actions={[...bodyActions, ...liquidActions]} onRun={runBodyAction} />
          </PanelDisclosure>
        ) : null}
      </FigureSummary>

      {getTemplate(state.templateId)?.firstStep === 'coordinate-point' ? <CoordinatePointCard state={state} dispatch={dispatch} /> : null}

      <section className="overview-card" aria-labelledby="objects-overview-heading">
        <div className="overview-card__head">
          {/* No eyebrow above the heading: the heading already names the scene. The "?"
              holds what the list does; the empty-board instruction below stays on screen. */}
          <div className="overview-card__title">
            <h3 id="objects-overview-heading">{tr('Объекты и построения')}</h3>
            {objectsExplanation ? <ExplainToggle explanation={objectsHelp} subject={tr('Объекты и построения')} /> : null}
          </div>
        </div>
        <Button className="overview-add" onClick={() => onRoute('add')}>
          {tr('Добавить построение')}
        </Button>
        {/* Without a polyhedron the frame is the scene: its planes are one press away wherever its axes are drawn. */}
        {faces.length === 0 && state.presentation.flags.axes ? (
          <ShowCoordinatePlanes scene={scene} resolved={resolved} faces={faces} dispatch={dispatch} className="overview-add" />
        ) : null}
        {objectsExplanation ? (
          <Explanation explanation={objectsHelp}>
            <p className="hint">{objectsExplanation}</p>
          </Explanation>
        ) : null}
        <label className="field construction-object-search">
          <span className="sr-only">{tr('Поиск объектов по имени')}</span>
          <input
            className="text-input"
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={tr('Поиск объектов по имени')}
          />
        </label>
        {query && matching.every((group) => group.rows.length === 0) ? <p className="hint">{tr('Ничего не найдено.')}</p> : null}
        {builtGroups.map((group) => (
          <CatalogGroupView
            key={group.id}
            group={group}
            open={Boolean(query.trim()) || unfolded[group.id] !== false}
            onToggle={() => setUnfolded((current) => ({ ...current, [group.id]: current[group.id] === false }))}
            state={state}
            dispatch={dispatch}
            onSelect={onSelect}
            onHover={onHover}
          />
        ))}
        {broken.length > 0 ? <Callout kind="warning">{trRich('Не удалось построить: {{0}}.', [broken.join(', ')])}</Callout> : null}
        {!constructed ? (
          <p className="hint">
            {tr(
              'Пока ничего не построено. Добавьте построение или выберите точку, ребро или грань на чертеже — в этой панели появятся действия с выбранным объектом.',
            )}
          </p>
        ) : null}
        {/* A one-off cleanup of everything drawn: the segments and the points created together with them. */}
        {scene.segments.some((segment) => segment.kind === 'drawn') ? (
          <Button
            variant="ghost"
            onClick={() => dispatch({ type: 'remove-drawn-segments' })}
            title={tr('Удалить построенные отрезки и созданные вместе с ними точки')}
          >
            {tr('Убрать построенные')}
          </Button>
        ) : null}
      </section>

      <FigureElements {...{ state, dispatch, onSelect, onHover }} groups={figureGroups} searching={Boolean(query.trim())} />
      {problemBankLink}
    </div>
  );
}
