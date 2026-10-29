import { tr } from '../../i18n/messages';
import { trRich } from '../trRich';
/** The overview route: the figure card, the list of the scene's objects and the figure's own elements. */

import { displayName } from '../../math/format';
import { statementBodyText } from '../../tasks/bodyStatement';
import { type ReactNode, useEffect, useMemo, useState } from 'react';
import { bodyWord, describeCircle, describePolyhedron, describeSection } from '../../model/sceneWording';
import { figureMeasures } from '../../model/measures';
import { activeParams, choiceLabel, getTemplate, parameterSentenceLabel, statedClause } from '../../model/templates';
import { presentTemplate } from '../../model/templatePresentation';
import { dimensionalPlain } from '../../math/dimension';
import { Button, Callout, ExplainToggle, Explanation, useExplanation } from '../atoms';
import { catalogGroups } from '../../app/catalogGroups';
import type { FigurePanelProps } from './types';
import { MeasureReveal } from './panelParts';
import { FigureEditedCallout, FigureIssueList } from './figureNotices';
import { LengthUnitRow } from './LengthUnitRow';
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
  onHover,
  onRoute,
  introduction,
  dispatch,
}: FigurePanelProps): ReactNode {
  const { scene } = state;
  const [unfolded, setUnfolded] = useState<Record<string, boolean>>({});
  const definition = getTemplate(state.templateId);
  const template = definition ? presentTemplate(definition, scene) : null;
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
  const builtGroups = groups.filter((group) => group.origin === 'built' && group.rows.length > 0);
  const figureGroups = groups.filter((group) => group.origin === 'figure');
  const constructed = builtGroups.length > 0;
  // The list's description is read on request. An empty board keeps its instruction on
  // screen (it is the only place that says where an object's menu comes from), so there
  // is nothing to explain yet.
  const objectsHelp = useExplanation();
  const objectsExplanation = constructed ? tr('Выберите объект на чертеже или в списке, чтобы посмотреть его размеры и оформление.') : null;
  const roundOverview = vertices === 0 && scene.bodies.length > 0;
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
        : figureMeasures(
            faces.map((face) => face.positions),
            state.scale,
          ),
    [roundOverview, faces, state.scale],
  );
  const onlyBody = roundOverview && scene.bodies.length === 1 ? scene.bodies[0] : null;
  const overviewTitle = roundOverview
    ? onlyBody
      ? `${bodyWord(onlyBody.kind).charAt(0).toUpperCase()}${bodyWord(onlyBody.kind).slice(1)}`
      : tr('Круглые тела')
    : // A template that builds no vertices (“Empty scene”) is not a figure the teacher chose:
      // once vertices were typed in, the polyhedron is a hand-made one.
      template && (template.id !== 'empty' || vertices === 0)
      ? template.title
      : tr('Ручной многогранник');
  // The sizes of the figure that is on the drawing: the parameters the scene was built with,
  // not the text last typed into the editor. A size that was refused ("-3") stays in the field
  // with its reason; the overview must never describe a figure that does not exist.
  const builtParams = scene.template?.params ?? state.templateParams;
  const parameterSummary = (template ? activeParams(template, builtParams) : [])
    .filter((parameter) => parameter.kind !== 'choice' || parameter.role !== 'givens')
    .map((parameter) => {
      const value = builtParams[parameter.key] ?? parameter.default;
      if (parameter.kind === 'choice') {
        const shown = choiceLabel(parameter, value);
        if (parameter.given === 'equals') return `${parameter.label} ${shown}`;
        if (parameter.given === 'phrase') return statedClause(parameter, value);
        if (parameter.summary === 'labelled') return `${parameterSentenceLabel(parameter)} ${shown}`;
        return shown;
      }
      // A numeric given carries its declared dimensional power — the same rule the generated
      // statement follows for this parameter (`src/tasks/statement.ts`, `case 'parameter'`).
      return `${parameterSentenceLabel(parameter)} ${dimensionalPlain(value, parameter.dimensionPower ?? 1, state.scale)}`;
    })
    .join(' · ');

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
      {introduction}
      <section className="overview-card" aria-labelledby="figure-overview-heading">
        <div className="overview-card__head">
          <div>
            <span className="overview-card__eyebrow">{tr('Фигура')}</span>
            <h3 id="figure-overview-heading">{overviewTitle}</h3>
          </div>
          <Button practiceTarget="figure-editor" size="sm" variant="ghost" onClick={() => onRoute('editor')}>
            {tr('Изменить фигуру')}
          </Button>
        </div>
        <p className="overview-card__summary">
          {roundOverview
            ? onlyBody
              ? statementBodyText(scene, onlyBody, state.scale)
              : tr('Круглые тела: {{0}}', [scene.bodies.length])
            : tr('{{0}}вершины: {{1}}{{2}}', [
                parameterSummary ? `${parameterSummary} · ` : '',
                vertices,
                faces.length > 0 ? tr(' · грани: {{0}}', [faces.length]) : '',
              ])}
        </p>
        {state.templateError ? <Callout kind="error">{state.templateError}</Callout> : null}
        {scene.template ? <FigureEditedCallout state={state} dispatch={dispatch} /> : null}
        <FigureIssueList issues={figureAnalysis.issues} scene={scene} onSelect={onSelect} />
        <MeasureReveal measurements={figureSize} />
      </section>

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
        {objectsExplanation ? (
          <Explanation explanation={objectsHelp}>
            <p className="hint">{objectsExplanation}</p>
          </Explanation>
        ) : null}
        {builtGroups.map((group) => (
          <CatalogGroupView
            key={group.id}
            group={group}
            open={unfolded[group.id] !== false}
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

      <FigureElements {...{ state, dispatch, onSelect, onHover }} groups={figureGroups} />
      <LengthUnitRow scale={state.scale} dispatch={dispatch} />
    </div>
  );
}
