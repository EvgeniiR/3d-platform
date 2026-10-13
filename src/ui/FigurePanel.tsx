import { tr } from '../i18n/messages';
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

import { capitalize, displayName } from '../math/format';
import { statementBodyText } from '../tasks/bodyStatement';
import { createPortal } from 'react-dom';
import { createContext, useContext, type ReactNode, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { radSign, radToNumber } from '../math/rad';
import { tryParseExact } from '../math/parse';
import { rat, ratCmp, ratSign, type Rat } from '../math/rational';
import { vApprox, type V3 } from '../math/vec3';
import { planeParallelThrough, type PlaneRef } from '../model/planeRef';
import { faceParameters, insideFace, type Vec } from '../model/onFace';
import type { ResolvedBody } from '../model/bodies';
import type { ResolvedCircle } from '../model/circles';
import type { ResolvedPolyhedron } from '../model/polyhedra';
import type { ResolvedSection } from '../model/sections';
import { axialSectionOf, planSectionByDefinition, sectionShifted, taskFieldOfSection, transverseSectionOf } from '../app/sectionConstructions';
import { planSectionShift } from '../app/sectionShift';
import { bodyAnchorIds, bodyWord, bodyWordOf, canonicalEdgeKey, canonicalFaceKey, circleId, describeBody, describeCircle, describeDefinition, describePlane, describePolyhedron, describeSection, faceEdges, faceName, faceRefsForDisplay, findPointByDefinition, lineNameForDisplay, onLineEquationParts, parseAnglePart, parseRatioPart, pointName, sectionPlaneName, sectionPlaneRef, shareText } from '../model/scene';
import type { FigureAnalysis, FigureFace, FigureIssue } from '../model/figure';
import type { ProjectionBase } from '../geometry/project';
import { recognizeFaceCenter } from '../model/faceCenter';
import { recognizePolyhedronCenter } from '../model/polyhedronCenter';
import { FACE_KINDS, faceSupport, type FaceKind } from '../model/faceCircles';
import { bodyMeasures, circleMeasures, faceMeasures, figureMeasures, pointMeasures, sectionMeasures, segmentMeasures, type Measurement } from '../model/measures';
import { TEMPLATES, activeParams, choiceLabel, defaultParams, getTemplate, parameterSentenceLabel, statedClause, type ParamDef } from '../model/templates';
import { planTemplateParamChange } from '../model/templateTransitions';
import { presentTemplate } from '../model/templatePresentation';
import { templateNativeSlots } from '../model/templateNativeSlots';
import { figureFollowsTemplate } from '../model/scene';
import type { BodyRadius, NewBody, PointDef, ResolvedScene, Scene, SceneBody, SceneCircle, ScenePoint, SceneSection, Segment } from '../model/types';
import { describeLoss, isLossless, rebuildLoss, type Action, type AppState } from '../app/store';
import { dimensionalPlain, measuredLabel, PLAIN_SCALE, SYMBOL_SCALE, unitScale, type MeasureScale } from '../math/dimension';
import { LENGTH_UNITS, unitLabel, type LengthUnit } from '../i18n/locale';
import { bodyColor, cssColor, PALETTE, SEGMENT_COLORS, segmentColor, type SegmentColor } from '../scene/palette';
import { Button, Callout, ExplainToggle, Explanation, Field, IconButton, Section, Segmented, Select, TextInput, useExplanation, type ExplanationState } from './atoms';
import { ConfirmModal } from './Modals';
import { selectionKey, type SceneObjectSelection, type SceneObjectSelections } from '../app/selection';
import { defaultEdgeArrowEnd, edgeLine, lineHeading, lineLabel, lineNaming, lineNoun, type LineFacts } from '../app/segmentNames';
import { unreachedLinePhrase, unreachedLines } from '../app/lineReach';
import {
  multiObjectActions,
  NO_SEVERAL_ACTION_HINT,
} from '../app/multiObjectActions';
import {
  actionGroup,
  describeSelection,
  objectActions,
  runObjectAction,
  visibilityAction,
  type ObjectAction,
} from '../app/objectActions';

type DerivedKind =
  | 'coords'
  | 'midpoint'
  | 'ratio'
  | 'polyhedron-center'
  | FaceKind
  | 'foot-plane'
  | 'foot-line'
  | 'reflect-point'
  | 'reflect-plane'
  | 'rim-angle'
  | 'sphere-angle'
  | 'side-angle';

function isFaceKind(kind: DerivedKind): kind is FaceKind {
  return (FACE_KINDS as readonly string[]).includes(kind);
}

/**
 * The choice of a quantity as a single list. It used to be a switch “Unit of length a” (unit of
 * length a): it had exactly two states and left no room for “in centimetres” (in centimetres),
 * although that is how most statements are written.
 */
const SCALE_OPTIONS: { value: string; label: string }[] = [
  { value: 'plain', label: tr("без единицы") },
  { value: 'symbol', label: tr("масштаб a") },
  ...LENGTH_UNITS.map((unit) => ({ value: `unit:${unit}`, label: unitLabel(unit) })),
];

function scaleOptionValue(scale: MeasureScale): string {
  return scale.kind === 'unit' ? `unit:${scale.unit}` : scale.kind;
}

function scaleFromOption(value: string): MeasureScale {
  if (value === 'symbol') return SYMBOL_SCALE;
  if (value.startsWith('unit:')) return unitScale(value.slice(5) as LengthUnit);
  return PLAIN_SCALE;
}

function scaleSummary(scale: MeasureScale): string {
  return scale.kind === 'plain' ? tr("без единицы") : scale.kind === 'symbol' ? tr("масштаб a") : unitLabel(scale.unit);
}

export interface FigurePanelProps {
  state: AppState;
  resolved: ResolvedScene;
  /** The scene's resolved circles: App computes them, the panel only shows them. */
  circles: readonly ResolvedCircle[];
  /** Polyhedra on points: the faces are already found from the current coordinates, a failed one has its reason. */
  polyhedra: readonly ResolvedPolyhedron[];
  /** The same for sections: the polygon and the area are already computed for the current figure. */
  sections: readonly ResolvedSection[];
  /** The same for round bodies. */
  bodies: readonly ResolvedBody[];
  figureAnalysis: FigureAnalysis;
  faces: readonly FigureFace[];
  /**
   * What the detached drawing is built on right now. Needed by one item only — «Смотреть на эту
   * грань» (Look at this face): it disappears once the drawing is already built on this object.
   */
  projectionBase: ProjectionBase | null;
  /**
   * The 3D scene is on screen. «Сделать эту грань передней» turns the camera of that scene
   * and is not offered without it.
   */
  sceneShown?: boolean;
  /** Turn the camera of the 3D scene to the school view of a face (its ids as displayed). */
  onTurnToFace?: (ids: readonly string[]) => void;
  /** The polyhedron's edges: the labels use them to tell an edge from a drawn segment. */
  edges: ReadonlySet<string>;
  /**
   * The objects chosen on the drawing, in the order they were chosen. The first is the
   * one an action over several objects starts from; the rest are what it collected or
   * what Ctrl/Cmd-click added.
   */
  selections: SceneObjectSelections;
  onSelect: (selection: SceneObjectSelection | null) => void;
  /**
   * The action over several objects that is collecting them right now, and how to start
   * one. A request is cancelled from the bar above the drawing and by Escape, so this
   * column only lights the button that opened it.
   */
  collectingActionId?: string | null;
  onCollect?: (action: ObjectAction) => void;
  /**
   * The object under the cursor in the list. Hovering is not selecting: it opens nothing and
   * changes nothing, it only shows on the drawing what the row is about.
   */
  onHover: (selection: SceneObjectSelection | null) => void;
  /**
   * The column's route lives in App next to the selection: Esc and entering the walkthrough must be
   * able to return the column to the overview, and state hidden inside the panel is unreachable
   * from outside.
   */
  route: FigureRoute;
  onRoute: (route: FigureRoute) => void;
  /**
   * The template a guided lesson teaches, while that step lasts. The field needs it to
   * mark that value in a list a system popup would have left unmarked.
   */
  taughtTemplate?: string;
  /** The guided lesson opens the mathematical group containing its current action. */
  taughtAction?: string | null;
  /** Optional first-visit guidance, shown above the cards. */
  introduction?: ReactNode;
  dispatch: (action: Action) => void;
}

/** Where the column leads when nothing is selected in the drawing. */
export type FigureRoute = 'overview' | 'editor' | 'add';

/** Where «Назад» (Back) returns from each route — and how to say so in words. */
const PARENT_ROUTE: Record<FigureRoute, FigureRoute> = {
  overview: 'overview',
  editor: 'overview',
  add: 'overview',
};

const ROUTE_BACK_LABEL: Record<FigureRoute, string> = {
  overview: tr("К обзору"),
  editor: tr("К редактору фигуры"),
  add: tr("К добавлению"),
};

/**
 * The usual view of the column — the overview and the contextual inspector. The full coordinate
 * editor and the creation forms stay available, but only by an explicit decision to open them.
 */
export function FigurePanel(props: FigurePanelProps): ReactNode {
  const { selections, onSelect, route, onRoute: setRoute } = props;
  const selection = selections[0] ?? null;

  // The selection overrides the route but does not replace it: «Назад» (Back) from the inspector
  // names the place the object was selected from and returns exactly there.
  if (selections.length > 1) {
    return (
      <SeveralObjectsInspector
        {...props}
        key={selections.map(selectionKey).join('+')}
        selections={selections}
        backLabel={ROUTE_BACK_LABEL[route]}
        onBack={() => onSelect(null)}
      />
    );
  }

  if (selection) {
    return (
      <ObjectInspector
        {...props}
        key={selectionKey(selection)}
        selection={selection}
        backLabel={ROUTE_BACK_LABEL[route]}
        onBack={() => onSelect(null)}
      />
    );
  }

  if (route === 'editor') {
    return (
      <div className="context-panel" data-figure-route="editor">
        <ContextPanelHeader title={tr("Редактор фигуры")} backLabel={ROUTE_BACK_LABEL[PARENT_ROUTE.editor]} onBack={() => setRoute('overview')} />
        <FigureEditor {...props} />
      </div>
    );
  }

  if (route === 'add') {
    return (
      <div className="context-panel" data-figure-route="add">
        <ContextPanelHeader title={tr("Добавить построение")} backLabel={ROUTE_BACK_LABEL[PARENT_ROUTE.add]} onBack={() => setRoute('overview')} />
        <AddObjectPanel {...props} />
      </div>
    );
  }

  return <FigureOverview {...props} />;
}

function ContextPanelHeader({
  title,
  backLabel,
  onBack,
  focusTitle = false,
  help,
  subtitle,
  extra,
}: {
  title: string;
  backLabel: string;
  onBack: () => void;
  /** The inspector took the whole place of the list — the focus has to move with it. */
  focusTitle?: boolean;
  /** The "?" of the panel: what it says about the object, read on request. Absent when nothing is explained. */
  help?: ExplanationState;
  /** What kind of thing the object is, one line under its name. */
  subtitle?: string | null;
  /** Under the name: «Показать размеры» of the object. It scrolls with the panel, the bar above stays. */
  extra?: ReactNode;
}): ReactNode {
  const heading = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    if (!focusTitle || !heading.current) return;
    // A new inspector replaces the catalog in the same scroll container. Its sticky title
    // can already be visible while the first controls remain above the reading position.
    const scroll = heading.current.closest<HTMLElement>('.column__scroll');
    if (scroll) scroll.scrollTop = 0;
    heading.current.focus({ preventScroll: true });
  }, [focusTitle]);
  return (
    <>
      <header className="context-panel__head">
        <Button size="sm" variant="ghost" onClick={onBack}>
          <span className="context-panel__back-icon" aria-hidden="true">←</span>
          <span>{backLabel}</span>
        </Button>
        <strong ref={heading} tabIndex={focusTitle ? -1 : undefined}>{title}</strong>
        {help ? <ExplainToggle explanation={help} subject={title} /> : null}
      </header>
      {subtitle || extra ? (
        <div className="context-panel__intro">
          {subtitle ? <p className="context-panel__kind">{subtitle}</p> : null}
          {extra}
        </div>
      ) : null}
    </>
  );
}

/* ───────────────────────────── overview ───────────────────────────── */

function FigureOverview({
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
    () => catalogGroups({ scene, resolved, circles, polyhedra, sections, bodies, faces, edges }),
    [scene, resolved, circles, polyhedra, sections, bodies, faces, edges],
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
  const objectsExplanation = constructed
    ? tr("Выберите объект на чертеже или в списке, чтобы посмотреть его размеры и оформление.")
    : null;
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
    () => (roundOverview ? [] : figureMeasures(faces.map((face) => face.positions), state.scale)),
    [roundOverview, faces, state.scale],
  );
  const onlyBody = roundOverview && scene.bodies.length === 1 ? scene.bodies[0] : null;
  const overviewTitle = roundOverview
    ? onlyBody ? `${bodyWord(onlyBody.kind).charAt(0).toUpperCase()}${bodyWord(onlyBody.kind).slice(1)}` : tr("Круглые тела")
    // A template that builds no vertices (“Empty scene”) is not a figure the teacher chose:
    // once vertices were typed in, the polyhedron is a hand-made one.
    : template && (template.id !== 'empty' || vertices === 0) ? template.title : tr("Ручной многогранник");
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
      // Only a length carries the magnitude's label — the same rule the generated
      // statement follows for this parameter (`src/tasks/statement.ts`, `case 'parameter'`).
      return `${parameterSentenceLabel(parameter)} ${dimensionalPlain(value, 1, state.scale)}`;
    })
    .join(' · ');

  // An object's error is visible outside the catalogue too: it used to be shown only by the
  // editor's lists, and editing the dimensions could silently break an inscribed body.
  const broken = [
    ...resolved.points.filter((point) => point.error).map((point) => displayName(point.name)),
    ...circles.filter((circle) => circle.error).map((circle) => describeCircle(scene, circle)),
    ...polyhedra.filter((polyhedron) => polyhedron.error).flatMap((polyhedron) => {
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
            <span className="overview-card__eyebrow">{tr("Фигура")}</span>
            <h3 id="figure-overview-heading">{overviewTitle}</h3>
          </div>
          <Button practiceTarget="figure-editor" size="sm" variant="ghost" onClick={() => onRoute('editor')}>{tr("Изменить фигуру")}</Button>
        </div>
        <p className="overview-card__summary">
          {roundOverview
            ? onlyBody ? statementBodyText(scene, onlyBody, state.scale) : tr("Круглые тела: {{0}}", [scene.bodies.length])
            : tr("{{0}}вершины: {{1}}{{2}}", [parameterSummary ? `${parameterSummary} · ` : '', vertices, faces.length > 0 ? tr(" · грани: {{0}}", [faces.length]) : ''])}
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
            <h3 id="objects-overview-heading">{tr("Объекты и построения")}</h3>
            {objectsExplanation ? <ExplainToggle explanation={objectsHelp} subject={tr("Объекты и построения")} /> : null}
          </div>
        </div>
        <Button className="overview-add" onClick={() => onRoute('add')}>{tr("Добавить построение")}</Button>
        {objectsExplanation ? <Explanation explanation={objectsHelp}><p className="hint">{objectsExplanation}</p></Explanation> : null}
        {builtGroups.map((group) => (
          <CatalogGroupView
            key={group.id}
            group={group}
            open={unfolded[group.id] !== false}
            onToggle={() => setUnfolded(current => ({ ...current, [group.id]: current[group.id] === false }))}
            state={state}
            dispatch={dispatch}
            onSelect={onSelect}
            onHover={onHover}
          />
        ))}
        {broken.length > 0 ? (
          <Callout kind="warning">{tr("Не удалось построить: ")}{broken.join(', ')}.</Callout>
        ) : null}
        {!constructed ? (
          <p className="hint">{tr("Пока ничего не построено. Добавьте построение или выберите точку, ребро или грань на чертеже — в этой панели появятся действия с выбранным объектом.")}</p>
        ) : null}
        {/* A one-off cleanup of everything drawn: the segments and the points created together with them. */}
        {scene.segments.some((segment) => segment.kind === 'drawn') ? (
          <Button
            variant="ghost"
            onClick={() => dispatch({ type: 'remove-drawn-segments' })}
            title={tr("Удалить построенные отрезки и созданные вместе с ними точки")}
          >{tr("Убрать построенные")}</Button>
        ) : null}
      </section>

      <FigureElements {...{ state, dispatch, onSelect, onHover }} groups={figureGroups} />
      <LengthUnitRow scale={state.scale} dispatch={dispatch} />
    </div>
  );
}

/**
 * The document's length unit, one row under the overview's cards.
 *
 * The unit belongs to the document rather than to the figure or to any object — sizes,
 * coordinates and the solution's answer are all written in it (D-081) — so it is neither in
 * the figure editor nor in the catalogue. It is set once per lesson, if at all, so it is a
 * single row under the cards rather than a card of its own.
 *
 * The row is deliberately not a named region: a region and the list inside it under one
 * name read to a screen reader as two elements called the same.
 */
function LengthUnitRow({
  scale,
  dispatch,
}: {
  scale: MeasureScale;
  dispatch: (action: Action) => void;
}): ReactNode {
  const explanation = useExplanation();
  // What the chosen unit means for the numbers is a description, read on request; the unit
  // itself (the select) is always on screen.
  const hint = scaleHint(scale);
  return (
    <div className="overview-unit">
      <div className="overview-unit__row">
        <label className="overview-unit__label overview-unit__select">
          <span>{tr("Единица длины")}</span>
          <Select
            value={scaleOptionValue(scale)}
            onChange={(value) => dispatch({ type: 'set-scale', scale: scaleFromOption(value) })}
            options={SCALE_OPTIONS}
            ariaLabel={tr("Единица длины")}
          />
        </label>
        {hint ? <ExplainToggle explanation={explanation} subject={tr("Единица длины")} /> : null}
      </div>
      {hint ? <Explanation explanation={explanation}><p className="hint hint--tight">{hint}</p></Explanation> : null}
    </div>
  );
}

/**
 * What the chosen unit means for the numbers on the board. Without a unit there is nothing
 * to explain — Help («Размеры и единицы») says what each choice does.
 */
function scaleHint(scale: MeasureScale): ReactNode {
  if (scale.kind === 'symbol') {
    return tr("a > 0. Все числа в размерах и координатах — коэффициенты при a: например, координата 2 означает 2a.");
  }
  if (scale.kind === 'unit') {
    return (
      <>{tr("Размеры и координаты заданы в ")}{unitLabel(scale.unit)}{tr(". Ответ получит")}{' '}
        {unitLabel(scale.unit)}{tr(", площадь — ")}{unitLabel(scale.unit)}{tr("², объём —")}{' '}
        {unitLabel(scale.unit)}³.
      </>
    );
  }
  return null;
}

function FigureEditedCallout({ state, dispatch }: { state: AppState; dispatch: (action: Action) => void }): ReactNode {
  const [lost, setLost] = useState<string | null>(null);
  const template = state.scene.template ? getTemplate(state.scene.template.id) : undefined;
  const native = template ? templateNativeSlots(template, state.scene) : null;
  // Older restores cleared the stored flag while retaining added vertices. Keep the
  // recovery action reachable for those documents, using the same exact provenance check.
  if (!state.figureEdited && (!native?.built.points.some(point => point.role === 'vertex')
    || figureFollowsTemplate(state.scene))) return null;
  const restore = (): void => {
    const loss = rebuildLoss(state, state.templateId, state.scene.template?.params ?? state.templateParams);
    if (loss && !isLossless(loss)) setLost(describeLoss(loss));
    else dispatch({ type: 'restore-template' });
  };
  return (
    <Callout kind="warning">{tr("Вершины изменены вручную — фигура больше не совпадает с заготовкой.")}<div className="callout__action">
        <Button
          size="sm"
          onClick={restore}
          title={tr("Восстановить вершины заготовки и убрать добавленные вершины. Независимые построения останутся")}
        >{tr("Вернуть заготовку")}</Button>
      </div>
      {lost !== null ? <ConfirmModal
        title={tr("Вернуть фигуру к заготовке?")}
        lost={lost}
        confirmLabel={tr("Вернуть заготовку")}
        onConfirm={() => dispatch({ type: 'restore-template' })}
        onClose={() => setLost(null)}
      /> : null}
    </Callout>
  );
}

/**
 * Remarks about the figure with a jump to the offending vertex: saying «вершина D лежит внутри
 * оболочки» (vertex D lies inside the hull) and not letting the teacher open it means leaving
 * the teacher to look for it alone.
 */
function FigureIssueList({
  issues,
  scene,
  onSelect,
}: {
  issues: readonly FigureIssue[];
  scene: Scene;
  onSelect: (selection: SceneObjectSelection) => void;
}): ReactNode {
  if (issues.length === 0) return null;
  return (
    <>
      {issues.map((issue) => (
        <Callout
          key={`${issue.code}:${issue.message}`}
          kind={issue.severity === 'error'
            ? 'error'
            : issue.code === 'insufficient-vertices' ? 'info' : 'warning'}
        >
          {issue.message}
          {issue.pointIds && issue.pointIds.length > 0 ? (
            <div className="callout__action">
              {issue.pointIds.map((id) => (
                <Button key={id} size="sm" onClick={() => onSelect({ kind: 'point', id })}>{tr("Открыть ")}{pointName(scene, id)}
                </Button>
              ))}
            </div>
          ) : null}
        </Callout>
      ))}
    </>
  );
}

/* ───────────────────────────── figure editor ───────────────────────────── */

/** Template dimensions and an explicit body radius must be positive exact lengths. */
function positiveLengthError(value: string, label: string): string | null {
  const parsed = tryParseExact(value);
  if (!parsed.ok) return parsed.error;
  try {
    return radSign(parsed.value) > 0 ? null : tr("{{0}}: нужно положительное число", [label]);
  } catch (error) {
    return error instanceof Error ? error.message : tr("ошибка");
  }
}

/**
 * The figure itself: the template, its dimensions and the vertex coordinates. What is built on
 * top of the figure lives in the catalogue and in the inspector — it is deliberately absent
 * here, otherwise one and the same object would be edited from two places in different ways.
 */
function FigureEditor({ state, resolved, figureAnalysis, onSelect, dispatch, taughtTemplate }: FigurePanelProps): ReactNode {
  const { scene } = state;
  const definition = getTemplate(state.templateId);
  const template = definition ? presentTemplate(definition, scene) : null;
  const [confirm, setConfirm] = useState<{ action: Action; lost: string } | null>(null);
  const parameterErrorId = useId();
  const templateDescriptionId = useId();
  // This name carries both the right-prism condition and the base shape; keep it readable
  // when the native picker cannot wrap it in the narrow editor.
  const showTemplateDescription = state.templateId === 'trapezoid-prism';

  /**
   * Changing the template or the number of base sides makes it a different figure already:
   * what was built on top of it has nothing to hold on to. While there is nothing to lose, the
   * question is not asked at all.
   */
  const ask = (action: Action, templateId: string, params: Record<string, string>): void => {
    const loss = rebuildLoss(state, templateId, params);
    if (isLossless(loss)) dispatch(action);
    else if (loss) setConfirm({ action, lost: describeLoss(loss) });
    // The values are not read — there is nothing to collect, but the choice must be remembered: the panel will show the error.
    else dispatch(action);
  };

  const paramsWith = (key: string, value: string): Record<string, string> =>
    planTemplateParamChange(scene, state.templateId, state.templateParams, key, value).params;

  const defaultParamsOf = (id: string): Record<string, string> => {
    const next = getTemplate(id);
    return next ? defaultParams(next) : {};
  };

  // Split by role, not by the way of definition: a free point is also given by coordinates,
  // but it is not a vertex of the polyhedron and does not belong in the vertex table.
  const vertices = scene.points.filter((p) => p.role === 'vertex' && p.def.kind === 'coords');
  const roundTemplate = state.templateId === 'cylinder' || state.templateId === 'cone' || state.templateId === 'sphere';
  const parameters = template ? activeParams(template, state.templateParams) : [];
  const givenSelectors = parameters.filter((param) => param.kind === 'choice' && param.role === 'givens');
  const coordinateChoices = parameters.filter((param) => param.kind === 'choice' && param.role === 'coordinates');
  const dimensions = parameters.filter((param) => param.kind !== 'choice' || !param.role);

  const parameterField = (param: ParamDef): ReactNode => {
    if (param.kind === 'choice') {
      const value = state.templateParams[param.key] ?? param.default;
      const invalid = !param.options.some((option) => option.value === value);
      const errorId = `${parameterErrorId}-${param.key}`;
      const options = param.options.map((option) => ({ value: option.value, label: option.label }));
      return (
        <div key={param.key} className={param.given === 'phrase' ? 'params__wide' : undefined}>
          <Field label={param.label} error={invalid ? tr('Выберите значение.') : null} errorId={errorId}>
            <Select
              value={value}
              invalid={invalid}
              ariaDescribedBy={errorId}
              onChange={(value) => ask(
                { type: 'set-template-param', key: param.key, value },
                state.templateId,
                paramsWith(param.key, value),
              )}
              options={invalid ? [{ value: '', label: tr('Выберите…'), disabled: true }, ...options] : options}
              ariaLabel={param.label}
            />
          </Field>
        </div>
      );
    }
    const value = state.templateParams[param.key] ?? param.default;
    const error = positiveLengthError(value, param.label);
    const errorId = `${parameterErrorId}-${param.key}`;
    return (
      <Field key={param.key} label={measuredLabel(param.label, state.scale)} error={error} errorId={errorId}>
        <TextInput
          mono
          value={value}
          invalid={error !== null}
          onChange={(value) => ask(
            { type: 'set-template-param', key: param.key, value },
            state.templateId,
            paramsWith(param.key, value),
          )}
          ariaLabel={measuredLabel(param.label, state.scale)}
          ariaDescribedBy={errorId}
        />
      </Field>
    );
  };

  return (
    <div className="panel">
      {confirm ? (
        <ConfirmModal
          title={tr("Это другая фигура")}
          lost={confirm.lost}
          confirmLabel={tr("Собрать заново")}
          onConfirm={() => dispatch(confirm.action)}
          onClose={() => setConfirm(null)}
        />
      ) : null}

      <Section
        title={roundTemplate ? tr("Параметры круглого тела") : tr("Многогранник")}
        // What the section does and what the chosen template is stay behind the "?"; only
        // the format of a number typed into the fields below is kept on screen.
        explanation={[
          tr("Выберите заготовку и задайте размеры — фигура перестроится сразу."),
          template?.note,
          <>{tr("Единица длины: «")}{scaleSummary(state.scale)}{tr("». Изменить её можно в обзоре «Построения».")}</>,
        ]}
      >
        <div className="figure-parameters">
          <Field label={tr("Заготовка")}>
            <Select
              value={state.templateId}
              onChange={(id) => ask({ type: 'set-template', id }, id, defaultParamsOf(id))}
              options={TEMPLATES.map((t) => ({ value: t.id, label: t.title, group: t.group }))}
              ariaLabel={tr("Заготовка фигуры")}
              ariaDescribedBy={showTemplateDescription ? templateDescriptionId : undefined}
              taught={taughtTemplate}
            />
            {showTemplateDescription ? (
              <span id={templateDescriptionId} className="hint">{template?.title}</span>
            ) : null}
          </Field>

          {givenSelectors.length > 0 ? (
            <div className="figure-parameters__given">{givenSelectors.map(parameterField)}</div>
          ) : null}
          {dimensions.length > 0 ? (
            <div className="figure-parameters__values params">{dimensions.map(parameterField)}</div>
          ) : null}
          {coordinateChoices.length > 0 ? (
            <div className="figure-parameters__coordinates">{coordinateChoices.map(parameterField)}</div>
          ) : null}
        </div>

        {parameters.some((param) => param.kind !== 'choice')
          ? <p className="hint hint--tight">{tr("Примеры записи: 5/2, sqrt(3), корень(3), 2*sqrt(3).")}</p>
          : null}

        {state.templateError ? <>
          <Callout kind="error">{state.templateError}</Callout>
          <p className="hint hint--tight">{tr("На чертеже остаётся последняя построенная фигура. Исправьте данные, чтобы перестроить её.")}</p>
        </> : null}
        {scene.template ? <FigureEditedCallout state={state} dispatch={dispatch} /> : null}
      </Section>

      <PanelDisclosure title={tr("Координаты вершин")}
        reveal={!scene.template || state.templateId === 'empty' || state.figureEdited
          || figureAnalysis.issues.length > 0 || vertices.some(point => Boolean(resolved.byId.get(point.id)?.error))}>
      <Section
        title={roundTemplate ? tr("Вершины отдельного многогранника") : tr("Вершины многогранника")}
        actions={!roundTemplate || vertices.length > 0 ? (
          <Button size="sm" onClick={() => dispatch({ type: 'add-vertex' })}>{tr("+ вершина многогранника")}</Button>
        ) : null}
        explanation={[roundTemplate
          ? tr("Эти вершины построят отдельный многогранник рядом с круглым телом и не изменят его. Обычную точку добавляйте через «Добавить построение».")
          : tr("Координаты можно править прямо в таблице — фигура перестроится сразу.")]}
      >
        {/* Round-body anchors belong to their bodies; this table starts a separate polyhedron. */}
        {vertices.length === 0 && roundTemplate ? (
          <Callout kind="info">{tr("Вершины в этой таблице относятся к отдельному многограннику. Начните здесь, только если он нужен рядом с круглым телом; для его граней нужны не менее четырёх вершин.")}<div className="callout__action">
              <Button size="sm" onClick={() => dispatch({ type: 'add-vertex' })}>{tr("Начать отдельный многогранник")}</Button>
            </div>
          </Callout>
        ) : vertices.length === 0 ? (
          <p className="empty">{tr("Вершин пока нет. Добавьте вершину или постройте заготовку.")}</p>
        ) : (
          <table className="coords">
            <thead>
              <tr>
                <th scope="col">{tr("имя")}</th>
                <th scope="col">{measuredLabel('x', state.scale)}</th>
                <th scope="col">{measuredLabel('y', state.scale)}</th>
                <th scope="col">{measuredLabel('z', state.scale)}</th>
                <th aria-label={tr("удалить")} />
              </tr>
            </thead>
            <tbody>
              {vertices.map((point) => {
                const def = point.def as Extract<PointDef, { kind: 'coords' }>;
                const error = resolved.byId.get(point.id)?.error ?? null;
                return (
                  <tr key={point.id}>
                    <td>
                      {/* The one field where the name is data being typed, not a name being
                          read: the value and the label of this very field stay ASCII, because
                          `A₁` cannot be entered from a keyboard and a label announcing `A₁`
                          over a box holding `A1` would name a different vertex. There is no
                          separate row heading — this field is the heading — so everything
                          around it that speaks about the vertex rather than about the text in
                          the box (coordinates, deletion) names it the way the rest of the
                          platform does. */}
                      <TextInput
                        value={point.name}
                        onChange={(name) => dispatch({ type: 'rename-point', id: point.id, name })}
                        width="3.6em"
                        ariaLabel={tr("Имя вершины {{0}}", [point.name])}
                      />
                    </td>
                    {(['x', 'y', 'z'] as const).map((axis) => (
                      <td key={axis}>
                        <TextInput
                          mono
                          value={def[axis]}
                          invalid={!tryParseExact(def[axis]).ok}
                          onChange={(value) => dispatch({ type: 'set-point-coord', id: point.id, axis, value })}
                          ariaLabel={tr("{{0}} вершины {{1}}", [axis, displayName(point.name)])}
                        />
                      </td>
                    ))}
                    <td>
                      <IconButton
                        label="×"
                        variant="danger"
                        title={tr("Удалить вершину {{0}}", [displayName(point.name)])}
                        onClick={() => dispatch({ type: 'remove-point', id: point.id })}
                      />
                    </td>
                    {error ? (
                      <td className="coords__error" colSpan={5}>
                        {error}
                      </td>
                    ) : null}
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
        {figureAnalysis.notice ? <Callout kind="info">{figureAnalysis.notice}</Callout> : null}
        <FigureIssueList issues={figureAnalysis.issues} scene={scene} onSelect={onSelect} />
      </Section>
      </PanelDisclosure>
    </div>
  );
}

/* ───────────────────────────── object catalogue ───────────────────────────── */

/** What kind of thing the object is: both the row's icon and the group's caption. */
export type CatalogKind = 'point' | 'segment' | 'face' | 'circle' | 'polyhedron' | 'section' | 'body';

/** Whether the user built it or it is a part of the figure itself. */
export type CatalogOrigin = 'built' | 'figure';

/**
 * The catalogue's eye. Open — the object is on the drawing, crossed out — it is taken off it;
 * the icon differs in shape, not only in colour, so that the difference reads at the board too.
 */
const SHOWN_EYE = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" />
    <circle cx="12" cy="12" r="2.8" />
  </svg>
);

const HIDDEN_EYE = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M4 5l16 14" />
    <path d="M9.5 6.1A9.6 9.6 0 0 1 12 5.5c6 0 9.5 6.5 9.5 6.5a17 17 0 0 1-3 3.7M6.2 8.1A17.4 17.4 0 0 0 2.5 12S6 18.5 12 18.5c1.2 0 2.3-.2 3.3-.6" />
  </svg>
);

export interface CatalogRow {
  key: string;
  title: string;
  detail: string;
  error?: string | null;
  color?: string;
  selection: SceneObjectSelection;
  testId?: string;
  titleTestId?: string;
  detailTestId?: string;
}

export interface CatalogGroup {
  id: string;
  title: string;
  origin: CatalogOrigin;
  kind: CatalogKind;
  rows: CatalogRow[];
}

/** What the list is built from: the scene and everything resolved from it. */
export interface CatalogInput {
  scene: Scene;
  resolved: ResolvedScene;
  circles: readonly ResolvedCircle[];
  polyhedra: readonly ResolvedPolyhedron[];
  sections: readonly ResolvedSection[];
  bodies: readonly ResolvedBody[];
  faces: readonly FigureFace[];
  edges: ReadonlySet<string>;
}

/**
 * The scene's objects as rows, grouped by kind. The built groups (lines, circles, polyhedra,
 * sections, round bodies, auxiliary points) are the overview's Objects list; the figure's own
 * vertices, edges and faces are the groups of its “Figure elements” disclosure — there are
 * always dozens of them (a cube has 26 rows against three built ones).
 */
export function catalogGroups({ scene, resolved, circles, polyhedra, sections, bodies, faces, edges }: CatalogInput): CatalogGroup[] {
  const nameOf = (id: string) => pointName(scene, id);
  const errorOf = (id: string) => resolved.byId.get(id)?.error ?? null;

  const drawn: CatalogRow[] = scene.segments
    .filter((segment) => segment.kind === 'drawn')
    .map((segment) => {
      // Noun and letters from the one rule (`src/app/segmentNames.ts`): a segment drawn
      // from C to A stands here under the name the strip and the statement give it — AC —
      // while a vector drawn the same way stands under CA, where its arrow points.
      const { noun, name } = lineNaming(scene, segment);
      return {
        key: `segment:${segment.id}`,
        title: name,
        // What line this is and how it is styled — the mark by which two rows of the same name
        // are told apart. An arrow is named by its ends: the direction reads without the drawing.
        detail: [
          `${noun.built} ${noun.one}`,
          segment.arrow ? `${nameOf(segment.a)} → ${nameOf(segment.b)}` : null,
          segment.bold ? noun.bold : null,
        ].filter((part): part is string => part !== null).join(' · '),
        color: cssColor(segmentColor(segment.kind, segment.color)),
        selection: { kind: 'segment', id: segment.id, pointIds: [segment.a, segment.b] } as const,
        testId: 'segment-row',
      };
    });

  const circleRows: CatalogRow[] = circles.map((circle) => ({
    key: `circle:${circle.id}`,
    title: describeCircle(scene, circle),
    detail: tr("окружность грани"),
    error: circle.error,
    color: cssColor(segmentColor('drawn', circle.color)),
    selection: { kind: 'circle', id: circle.id },
    testId: 'circle-row',
    titleTestId: 'circle-def',
  }));

  const polyhedronRows: CatalogRow[] = polyhedra.flatMap((polyhedron) => {
    const stored = scene.polyhedra.find((candidate) => candidate.id === polyhedron.id);
    if (!stored) return [];
    return [{
      key: `polyhedron:${polyhedron.id}`,
      title: describePolyhedron(scene, stored),
      detail: polyhedron.error === null
        ? tr("многогранник на точках · вершин: {{0}}, граней: {{1}}", [stored.refs.length, polyhedron.faces.length])
        : tr("многогранник на точках"),
      error: polyhedron.error,
      color: cssColor(segmentColor('drawn', stored.color)),
      selection: { kind: 'polyhedron', id: polyhedron.id } as const,
      testId: 'polyhedron-row',
      titleTestId: 'polyhedron-def',
    }];
  });

  const sectionRows: CatalogRow[] = sections.map((section) => ({
    key: `section:${section.id}`,
    title: describeSection(scene, section),
    // A plane that only touches the figure says so in place of the usual detail — «плоскость
    // касается многогранника в вершине A» is the answer to «почему ничего не нарисовалось»,
    // and it is an answer, not an error. A section that cannot be built at all keeps its
    // row and says why.
    detail: section.contact?.text ?? tr("сечение плоскостью"),
    error: section.error,
    color: cssColor(segmentColor('drawn', section.color)),
    selection: { kind: 'section', id: section.id },
    testId: 'section-row',
    titleTestId: 'section-def',
  }));

  const bodyRows: CatalogRow[] = bodies.map((body) => {
    const sceneBody = scene.bodies.find((candidate) => candidate.id === body.id);
    return {
      key: `body:${body.id}`,
      title: sceneBody ? describeBody(scene, sceneBody) : bodyWord(body.kind),
      detail: tr("круглое тело"),
      error: body.error,
      color: cssColor(bodyColor(body.color)),
      selection: { kind: 'body', id: body.id },
      testId: 'body-row',
      titleTestId: 'body-def',
    };
  });

  const auxRows: CatalogRow[] = scene.points
    .filter((point) => point.role === 'aux')
    .map((point) => ({
      key: `point:${point.id}`,
      title: displayName(point.name),
      detail: describeDefinition(scene, edges, point.def, point.id),
      // One word for what the drawing does not show: the point stands beyond the ends of
      // a line that does not reach it. The word is the line's own — «вне отрезка», «вне
      // ребра» — so that the row and the object's heading call one line by one name.
      error: errorOf(point.id)
        ?? (offFace(point.def, resolved) ? tr("вне грани") : beyondLineWord(scene, edges, resolved, point)),
      color: cssColor(PALETTE.aux),
      selection: { kind: 'point', id: point.id },
      testId: 'point-row',
      detailTestId: 'point-def',
    }));

  const vertexRows: CatalogRow[] = scene.points
    .filter((point) => point.role === 'vertex')
    .map((point) => ({
      key: `vertex:${point.id}`,
      title: displayName(point.name),
      detail: tr("вершина многогранника"),
      error: errorOf(point.id),
      selection: { kind: 'point', id: point.id },
    }));

  const edgePairs = new Map<string, [string, string]>();
  for (const face of faces) {
    for (let index = 0; index < face.ids.length; index += 1) {
      const a = face.ids[index];
      const b = face.ids[(index + 1) % face.ids.length];
      edgePairs.set(canonicalEdgeKey(a, b), [a, b]);
    }
  }
  const edgeRows: CatalogRow[] = [...edgePairs].map(([key, pointIds]) => {
    const style = scene.edgeStyles.find((candidate) => candidate.key === key);
    // The same one rule a drawn line's row asks: an edge continued past its vertices
    // stands here as «прямая» and one with an arrow as «вектор», because that is what
    // the heading the row opens calls it.
    const { noun, name } = lineNaming(scene, edgeLine(pointIds, style));
    return {
      key: `edge:${key}`,
      // The pair came out of a face traversal, and a traversal runs whichever way the
      // face winds — the list used to show DA and B₁B where the heading it opens said
      // “Edge AD”. The row is a row about the edge itself, so it takes the edge's name.
      title: name,
      detail: [noun.one, style?.bold ? noun.bold : null].filter((part) => part !== null).join(' · '),
      color: style ? cssColor(segmentColor('edge', style.color)) : undefined,
      selection: { kind: 'edge', key, pointIds },
    };
  });

  const faceRows: CatalogRow[] = faces.map((face) => ({
    key: `face:${face.ids.join('|')}`,
    title: faceName(scene, face.ids),
    detail: tr("грань, вершин: {{0}}", [face.ids.length]),
    selection: { kind: 'face', ids: [...face.ids] },
  }));

  return [
    { id: 'drawn', title: tr("Линии"), origin: 'built', kind: 'segment', rows: drawn },
    { id: 'circles', title: tr("Окружности"), origin: 'built', kind: 'circle', rows: circleRows },
    { id: 'polyhedra', title: tr("Многогранники"), origin: 'built', kind: 'polyhedron', rows: polyhedronRows },
    { id: 'sections', title: tr("Сечения"), origin: 'built', kind: 'section', rows: sectionRows },
    { id: 'bodies', title: tr("Круглые тела"), origin: 'built', kind: 'body', rows: bodyRows },
    { id: 'aux', title: tr("Дополнительные точки"), origin: 'built', kind: 'point', rows: auxRows },
    { id: 'vertices', title: tr("Вершины"), origin: 'figure', kind: 'point', rows: vertexRows },
    { id: 'edges', title: tr("Рёбра"), origin: 'figure', kind: 'segment', rows: edgeRows },
    { id: 'faces', title: tr("Грани"), origin: 'figure', kind: 'face', rows: faceRows },
  ];
}

/**
 * The line under an object's name in its inspector: what kind of thing it is. It is the very
 * detail the object's row of the overview list carries, so the list and the inspector name the
 * object alike; a point's and a section's rows say more than a kind (a definition, a contact), and
 * their inspectors state that elsewhere, so they get the plain word.
 */
function selectionKindLine(groups: readonly CatalogGroup[], role: 'vertex' | 'aux' | undefined, selection: SceneObjectSelection): string | null {
  if (selection.kind === 'point') return role === 'aux' ? tr("дополнительная точка") : tr("вершина многогранника");
  if (selection.kind === 'section') return tr("сечение плоскостью");
  const key = selectionKey(selection);
  for (const group of groups) {
    const row = group.rows.find((candidate) => selectionKey(candidate.selection) === key);
    if (row) return row.detail;
  }
  return null;
}

/**
 * One group of the list: a caption and its rows. A built group is a plain caption that is always
 * open — the teacher's own objects are what the list is for; the figure's groups fold under a
 * toggle, collapsed by default.
 */
function CatalogGroupView({ group, state, open, onToggle, dispatch, onSelect, onHover }: {
  group: CatalogGroup;
  state: AppState;
  /** Present for a foldable group; a group without it is always open. */
  open?: boolean;
  onToggle?: () => void;
  dispatch: (action: Action) => void;
  onSelect: (selection: SceneObjectSelection | null) => void;
  onHover: (selection: SceneObjectSelection | null) => void;
}): ReactNode {
  const shown = onToggle === undefined || open === true;
  return (
    <div className="catalog-group" data-catalog-group={group.id}>
      {onToggle ? (
        <button type="button" className="catalog-group__toggle" onClick={onToggle} aria-expanded={shown}>
          <span className={`chevron${shown ? ' chevron--open' : ''}`} aria-hidden="true" />
          <span>{group.title}</span>
          <span className="catalog-group__count">{group.rows.length}</span>
        </button>
      ) : (
        <div className="catalog-group__caption">
          <span>{group.title}</span>
          <span className="catalog-group__count">{group.rows.length}</span>
        </div>
      )}
      {shown ? (
        <div className="catalog-group__rows">
          {group.rows.map((row) => {
            /* The visibility switch takes its words and its prohibitions from the same
               action as the inspector and the context menu: «Скрыть точку» (Hide the
               point) here and there is one and the same action, not a similar button
               next to the list. */
            const visibility = visibilityAction(state, row.selection);
            const off = visibility?.active === true;
            return (
              <div className="object-row-line" key={row.key} data-hidden={off ? 'true' : undefined}>
                <button
                  type="button"
                  className="object-row"
                  data-testid={row.testId}
                  onClick={() => onSelect(row.selection)}
                  // Hovering and focus show the object on the drawing: a list of two
                  // dozen names otherwise does not answer the question «which one is this».
                  onPointerEnter={() => onHover(row.selection)}
                  onPointerLeave={() => onHover(null)}
                  onFocus={() => onHover(row.selection)}
                  onBlur={() => onHover(null)}
                >
                  <span
                    className={`object-row__icon object-row__icon--${group.kind}`}
                    style={row.color ? { borderColor: row.color, color: row.color } : undefined}
                    aria-hidden="true"
                  />
                  <span className="object-row__copy">
                    <strong data-testid={row.titleTestId}>{row.title}</strong>
                    <small data-testid={row.detailTestId}>{row.detail}</small>
                    {/* A hidden object stays in the list and says so about itself: otherwise
                        there would be nothing to answer «where did point M go» with. */}
                    {off ? <small className="object-row__hidden">{tr("не на чертеже")}</small> : null}
                    {row.error ? <small className="object-row__error">{row.error}</small> : null}
                  </span>
                  <span aria-hidden="true">›</span>
                </button>
                {visibility ? (
                  <button
                    type="button"
                    className="object-row__eye hit-target"
                    data-testid="visibility-toggle"
                    // The state is carried by the caption itself — «Скрыть точку» or
                    // «Показать точку» (Hide / Show the point) — in the same words as in
                    // the inspector and the menu. `aria-pressed` next to a changing caption
                    // would be read aloud as «Показать точку, нажата» and only confuse.
                    aria-label={visibility.label}
                    title={visibility.hint ? `${visibility.label}. ${visibility.hint}` : visibility.label}
                    disabled={visibility.disabled}
                    onClick={() => runObjectAction(visibility.effect, dispatch)}
                  >
                    {off ? HIDDEN_EYE : SHOWN_EYE}
                  </button>
                ) : null}
              </div>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}

/**
 * The figure's own vertices, edges and faces: a disclosure after the constructions, each group
 * folded until it is asked for. Local state on purpose — it is a reading aid, not preparation.
 */
function FigureElements(props: Pick<FigurePanelProps, 'state' | 'dispatch' | 'onSelect' | 'onHover'> & { groups: CatalogGroup[] }): ReactNode {
  const [open, setOpen] = useState(false);
  const [unfolded, setUnfolded] = useState<Record<string, boolean>>({});
  const regionId = useId();
  const total = props.groups.reduce((sum, group) => sum + group.rows.length, 0);
  if (total === 0) return null;
  return (
    <div className="figure-elements">
      <Button variant="ghost" className="btn--row" ariaExpanded={open} ariaControls={regionId} onClick={() => setOpen(!open)}>
        {tr("Элементы фигуры")}
      </Button>
      <div id={regionId} hidden={!open}>
        {open ? props.groups.map((group) => (
          <CatalogGroupView
            key={group.id}
            group={group}
            state={props.state}
            open={unfolded[group.id] === true}
            onToggle={() => setUnfolded((current) => ({ ...current, [group.id]: !(current[group.id] === true) }))}
            dispatch={props.dispatch}
            onSelect={props.onSelect}
            onHover={props.onHover}
          />
        )) : null}
      </div>
    </div>
  );
}

/* ───────────────────────────── adding ───────────────────────────── */

const AddSubmitTarget = createContext<HTMLElement | null>(null);

function AddSubmit({ children }: { children: ReactNode }): ReactNode {
  const target = useContext(AddSubmitTarget);
  return target ? createPortal(children, target) : null;
}

function AddObjectPanel(props: FigurePanelProps): ReactNode {
  const [kind, setKind] = useState<'point' | 'segment' | 'circle' | 'section' | 'body'>('point');
  const [submitTarget, setSubmitTarget] = useState<HTMLDivElement | null>(null);
  const startTool = (mode: 'points' | 'draw') => {
    props.dispatch({ type: 'set-mode', mode });
    props.onRoute('overview');
  };
  return (
    <AddSubmitTarget.Provider value={submitTarget}>
    <div className="add-object-panel">
      <Segmented
        value={kind}
        onChange={setKind}
        ariaLabel={tr("Тип нового объекта")}
        options={[
          { value: 'point', label: tr("Точка") },
          { value: 'segment', label: tr("Отрезок") },
          { value: 'circle', label: tr("Окружность") },
          { value: 'section', label: tr("Сечение") },
          { value: 'body', label: tr("Тело") },
        ]}
      />
      {kind === 'point' ? (
        <>
          <Button variant="ghost" className="btn--row" onClick={() => startTool('points')}>{tr("Поставить точку на поверхности")}</Button>
          <DerivedPointForm scene={props.state.scene} resolved={props.resolved} faces={props.faces} scale={props.state.scale} dispatch={props.dispatch} />
        </>
      ) : kind === 'segment' ? (
        <>
          <p className="hint">{tr("Укажите два конца отрезка на чертеже: существующие точки или места на поверхности фигуры.")}</p>
          <AddSubmit><Button variant="primary" onClick={() => startTool('draw')}>{tr("Выбрать концы на чертеже")}</Button></AddSubmit>
        </>
      ) : kind === 'circle' ? (
        <CircleForm scene={props.state.scene} faces={props.faces} dispatch={props.dispatch} />
      ) : kind === 'section' ? (
        <SectionForm scene={props.state.scene} resolved={props.resolved} faces={props.faces} dispatch={props.dispatch} />
      ) : (
        <BodyForm scene={props.state.scene} faces={props.faces} dispatch={props.dispatch} />
      )}
      <div className="context-panel__footer add-object-panel__footer">
        <div className="add-object-panel__submit" ref={setSubmitTarget} />
      </div>
    </div>
    </AddSubmitTarget.Provider>
  );
}

/* ───────────────────────────── inspector ───────────────────────────── */

/**
 * The exact dimensions of the selected object.
 *
 * The list itself hides nothing: it is for numbers that are not the answer — the coordinates of
 * a point, which also stand in the fields of its editor right there. Everything measured goes
 * through `MeasureReveal`.
 */
function MeasurementList({ measurements }: { measurements: readonly Measurement[] }): ReactNode {
  if (measurements.length === 0) return null;
  return (
    <dl className="measure-list" data-testid="measure-list">
      {measurements.map((measurement) => (
        <div className="measure-list__row" key={measurement.label} data-testid="measure-row">
          <dt>{measurement.label}</dt>
          <dd>{measurement.value}</dd>
        </div>
      ))}
    </dl>
  );
}

/**
 * Dimensions closed until asked for.
 *
 * The area of a face, the radius and the volume of a body are, as a rule, the answer to the
 * problem, and the figure is clicked in front of the whole class. So the inspector first names
 * the object and its actions, and gives the numbers only on an explicit press: showing the
 * answer must be the teacher's decision, not a consequence of an accidental pointer hit.
 *
 * The reveal does not survive a change of object: `ObjectInspector` is mounted anew on every
 * selection (`key={selectionKey(selection)}`), and the next click again finds the dimensions
 * closed. It does not reach the document either — it is not preparation of the lesson, but
 * one question asked.
 */
function MeasureReveal({ measurements, reserveWhenEmpty = false }: { measurements: readonly Measurement[]; reserveWhenEmpty?: boolean }): ReactNode {
  const [shown, setShown] = useState(false);
  const [reservedHeight, setReservedHeight] = useState<number | null>(null);
  const slot = useRef<HTMLDivElement>(null);
  const available = useRef(measurements.length > 0);
  available.current = measurements.length > 0;
  useLayoutEffect(() => {
    if (!reserveWhenEmpty || !slot.current) return;
    const element = slot.current;
    const remember = () => {
      if (!available.current) return;
      const height = element.getBoundingClientRect().height;
      if (height > 0) setReservedHeight(previous => previous === height ? previous : height);
    };
    remember();
    const observer = new ResizeObserver(remember);
    observer.observe(element);
    return () => observer.disconnect();
  }, [reserveWhenEmpty, shown, measurements.length > 0]);
  // A contact has no current measurement. Reserve the preceding reveal's actual height,
  // including an opened list, without displaying its old values or moving the slider.
  if (measurements.length === 0) return reserveWhenEmpty
    ? <div ref={slot} className="measure-reveal" aria-hidden="true" style={{ height: reservedHeight ?? 'var(--target)' }} />
    : null;
  return (
    <div ref={slot} className="measure-reveal" data-testid="measure-reveal">
      <button
        type="button"
        className="measure-reveal__toggle"
        aria-expanded={shown}
        onClick={() => setShown(!shown)}
      >
        <span className={`chevron${shown ? ' chevron--open' : ''}`} aria-hidden="true" />
        {shown ? tr("Скрыть размеры") : tr("Показать размеры")}
      </button>
      {shown ? <MeasurementList measurements={measurements} /> : null}
    </div>
  );
}

/** The words over the inspector's sections. The several-object heading is shared with the multi-object inspector. */
const ACTION_GROUP_HEADINGS = {
  construct: tr("Построить"),
  points: tr("Точки и проекции"),
  lines: tr("Прямые и отрезки"),
  sections: tr("Сечения"),
  bodies: tr("Многогранники"),
  find: tr("Задать задачу"),
  view: tr("Показать", [], undefined, 'actions.view'),
};
const ACTION_GROUP_ORDER = ['construct', 'points', 'lines', 'sections', 'bodies', 'find', 'view'] as const;
const FOLDED_ACTION_GROUPS = new Set(['points', 'lines', 'sections', 'bodies']);

/** Local reading state, reset when another object takes this panel's place. */
function PanelDisclosure({ title, children, reveal = false }: {
  title: string; children: ReactNode; reveal?: boolean;
}): ReactNode {
  const [open, setOpen] = useState(reveal);
  const regionId = useId();
  useEffect(() => { if (reveal) setOpen(true); }, [reveal]);
  return (
    <div className="panel-disclosure">
      <Button variant="ghost" className="btn--row" ariaExpanded={open} ariaControls={regionId} onClick={() => setOpen(!open)}>{title}</Button>
      <div id={regionId} hidden={!open}>{children}</div>
    </div>
  );
}

function ActionEntry({ action, armedActionId, showHint, onRun }: {
  action: ObjectAction;
  armedActionId?: string | null;
  /** The hint stands under the button: the reason it is unavailable, or a state, or the open "?". */
  showHint: boolean;
  onRun: (action: ObjectAction) => void;
}): ReactNode {
  return (
    <span className="object-action-entry">
      <Button
        variant={action.danger ? 'danger' : action.primary ? 'primary' : 'ghost'}
        active={action.active || action.id === armedActionId}
        disabled={action.disabled}
        /* The fixed introduction lights the construction it is teaching, and it names it
           by the action's own id rather than by a selector that would have to be kept in
           step with this markup. */
        practiceTarget={action.id}
        onClick={() => onRun(action)}
      >
        {action.label}
      </Button>
      {action.hint && showHint ? <p className="hint hint--tight">{action.hint}</p> : null}
    </span>
  );
}

/**
 * One section of the inspector's action list: a heading, its buttons, and one "?" for what the
 * buttons do. The explanation lists «<label> — <what it does>» for every button that has a
 * description; a hint that is a status (why a button is unavailable, a state of the
 * construction) stays under its own button.
 */
function ActionGroupSection({ group, heading, items, armedActionId, onRun }: {
  group: ActionGroupName;
  /** Absent for the appearance disclosure, whose button already names the section. */
  heading: string | null;
  items: readonly ObjectAction[];
  armedActionId?: string | null;
  onRun: (action: ObjectAction) => void;
}): ReactNode {
  const explanation = useExplanation();
  const described = items.filter((action) => action.hint && !isActionNote(action));
  return (
    <section className="action-group" data-action-group={group}>
      {heading !== null || described.length > 0 ? (
        <div className="action-group__head">
          {heading !== null ? <h4 className="action-group__title">{heading}</h4> : null}
          {described.length > 0 ? <ExplainToggle explanation={explanation} subject={heading ?? (group === 'appearance' || group === 'remove' ? tr("Оформление и видимость") : ACTION_GROUP_HEADINGS[group])} /> : null}
        </div>
      ) : null}
      <Explanation explanation={explanation}>
        <ul className="action-group__explanation hint hint--tight">
          {described.map((action) => <li key={action.id}><strong>{action.label}</strong> — {action.hint}</li>)}
        </ul>
      </Explanation>
      {items.map((action) => (
        <ActionEntry key={action.id} action={action} armedActionId={armedActionId} showHint={isActionNote(action)} onRun={onRun} />
      ))}
    </section>
  );
}

type ActionGroupName = ReturnType<typeof actionGroup>;

/**
 * The object's action buttons. The inspector does not compose the list: `objectActions`
 * computes it from the scene, and the context menu reads the very same list; here it is only
 * drawn — grouped by what the actions are about (`actionGroup`), or flat.
 *
 * Immediate constructions stay open; further constructions are disclosed by mathematical
 * result. Questions and view commands have their own headings. An active guided action opens
 * its group. A selected set keeps a flat list because the teacher has already supplied operands.
 */
function ObjectActionButtons({
  actions,
  armedActionId,
  grouped = false,
  taughtAction,
  help,
  onRun,
}: {
  actions: readonly ObjectAction[];
  /** The flat list's "?": an action's hint says either why it is unavailable (always on screen) or what it does (only while this is open). */
  help?: ExplanationState;
  /** The action whose request is running: its button stays lit while it waits. */
  armedActionId?: string | null;
  grouped?: boolean;
  taughtAction?: string | null;
  onRun: (action: ObjectAction) => void;
}): ReactNode {
  if (!grouped) {
    return (
      <div className="action-list">
        {actions.map((action) => (
          <ActionEntry key={action.id} action={action} armedActionId={armedActionId} showHint={isActionNote(action) || Boolean(help?.open)} onRun={onRun} />
        ))}
      </div>
    );
  }
  return (
    <div className="action-list">
      {ACTION_GROUP_ORDER.map((group) => {
        const items = actions.filter((action) => actionGroup(action) === group);
        if (items.length === 0) return null;
        const folded = FOLDED_ACTION_GROUPS.has(group);
        const section = <ActionGroupSection group={group} heading={folded ? null : ACTION_GROUP_HEADINGS[group]} items={items} armedActionId={armedActionId} onRun={onRun} />;
        return folded ? (
          <PanelDisclosure key={group} title={ACTION_GROUP_HEADINGS[group]}
            reveal={items.some(action => action.id === armedActionId || action.id === taughtAction)}>
            {section}
          </PanelDisclosure>
        ) : <div key={group}>{section}</div>;
      })}
    </div>
  );
}

/**
 * «Оформление и видимость»: what only changes how the object looks — hiding it, its thickness,
 * the continuation and the arrow of a line — and the palette. Folded: it is prepared once and is
 * not what the teacher comes to an object for.
 */
function AppearanceDisclosure({ actions, armedActionId, onRun, children }: {
  actions: readonly ObjectAction[];
  armedActionId?: string | null;
  onRun: (action: ObjectAction) => void;
  /** The palette and whatever else is chosen rather than pressed. */
  children?: ReactNode;
}): ReactNode {
  const [open, setOpen] = useState(false);
  const regionId = useId();
  if (actions.length === 0 && !children) return null;
  return (
    <div className="appearance-disclosure">
      <Button variant="ghost" className="btn--row" ariaExpanded={open} ariaControls={regionId} onClick={() => setOpen(!open)}>
        {tr("Оформление и видимость")}
      </Button>
      <div id={regionId} hidden={!open}>
        {open ? (
          <>
            {actions.length > 0 ? <ActionGroupSection group="appearance" heading={null} items={actions} armedActionId={armedActionId} onRun={onRun} /> : null}
            {children}
          </>
        ) : null}
      </div>
    </div>
  );
}

/**
 * A hint that is a status and stays on screen: the reason an action is unavailable, or a
 * state of the construction the teacher has to see. Every other hint describes what the
 * action does and waits behind the inspector's "?".
 */
function isActionNote(action: ObjectAction): boolean {
  return Boolean(action.disabled || action.hintIsStatus);
}

/** Whether any action of the list has a description for the inspector's "?" to reveal. */
function hasActionExplanation(actions: readonly ObjectAction[]): boolean {
  return actions.some((action) => action.hint && !isActionNote(action));
}

/**
 * The inspector of several chosen objects.
 *
 * It composes nothing of its own: `multiObjectActions` is asked with the whole set, and
 * the very same function, asked with one object, is what puts these actions into that
 * object's own list. So an action reached by choosing the objects first and an action
 * reached by pressing the button first are one action, worded once (see
 * `src/app/multiObjectActions.ts`).
 */
function SeveralObjectsInspector(props: FigurePanelProps & {
  selections: SceneObjectSelections;
  backLabel: string;
  onBack: () => void;
}): ReactNode {
  const { state, selections, backLabel, onBack, dispatch } = props;
  const [confirm, setConfirm] = useState<ObjectAction | null>(null);
  const help = useExplanation();
  const actions = multiObjectActions(
    { state, faces: props.faces, projectionBase: props.projectionBase },
    selections,
  );
  const names = selections.map((selection) =>
    describeSelection(state.scene, props.faces, selection) ?? tr("Недоступный объект"));
  const run = (action: ObjectAction): void => {
    if (action.confirm) {
      setConfirm(action);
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

  return (
    <div className="context-panel object-inspector several-inspector" data-figure-route="inspector" data-inspects="several">
      {confirm ? (
        <ConfirmModal
          title={confirm.confirm?.title ?? ''}
          consequence={confirm.confirm?.consequence ?? ''}
          confirmLabel={confirm.confirm?.confirmLabel ?? tr("Продолжить")}
          onConfirm={() => runObjectAction(confirm.effect, dispatch, confirm.repeatable)}
          onClose={() => setConfirm(null)}
        />
      ) : null}
      <ContextPanelHeader
        title={selections.length === 3 ? tr("Три объекта") : selections.length > 3 ? tr("Выбрано точек: {{0}}", [selections.length]) : tr("Два объекта")}
        backLabel={backLabel}
        onBack={onBack}
        focusTitle
        help={hasActionExplanation(actions) ? help : undefined}
      />
      <div className="object-inspector__body">
        <ol className="several-inspector__objects" aria-label={tr("Выбранные объекты")}>
          {names.map((name, index) => <li key={selectionKey(selections[index])}>{name}</li>)}
        </ol>
        {actions.length > 0
          ? (
            <ObjectActionButtons
              actions={actions}
              /* A request for three objects reaches this panel with two of them named, so
                 the button that opened it stays lit here as well. */
              armedActionId={props.collectingActionId}
              help={help}
              onRun={run}
            />
          )
          : <Callout kind="info">{NO_SEVERAL_ACTION_HINT}</Callout>}
        <p className="hint hint--tight">{tr("Ctrl или Cmd + щелчок снимает объект или добавляет ещё один.")}</p>
      </div>
    </div>
  );
}

/** «Многогранник на выбранных точках: вершин 6, граней 8» — what the hull of the points came to. */
function polyhedronFacts(found: ResolvedPolyhedron): string {
  const vertices = new Set(found.faces.flatMap((face) => face.ids)).size;
  return tr("Многогранник на выбранных точках: вершин {{0}}, граней {{1}}.", [vertices, found.faces.length]);
}

function ObjectInspector(props: FigurePanelProps & {
  selection: SceneObjectSelection;
  backLabel: string;
  onBack: () => void;
}): ReactNode {
  const { state, selection, backLabel, onBack, onSelect, dispatch } = props;
  const scene = state.scene;
  const [confirm, setConfirm] = useState<ObjectAction | null>(null);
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
  // Group presentation by mathematical result; the context menu keeps the original action order.
  const main = (
    <ObjectActionButtons
      grouped
      taughtAction={props.taughtAction}
      actions={actions.filter((action) => (ACTION_GROUP_ORDER as readonly string[]).includes(actionGroup(action)))}
      armedActionId={props.collectingActionId}
      onRun={run}
    />
  );
  const appearanceActions = actions.filter((action) => actionGroup(action) === 'appearance');
  const appearance = (style?: ReactNode): ReactNode => (
    <AppearanceDisclosure actions={appearanceActions} armedActionId={props.collectingActionId} onRun={run}>{style}</AppearanceDisclosure>
  );
  const removalActions = actions.filter((action) => actionGroup(action) === 'remove');
  const removals = removalActions.length > 0 ? (
    <div className="action-removals">
      <ObjectActionButtons actions={removalActions} armedActionId={props.collectingActionId} onRun={run} />
    </div>
  ) : null;
  const kindLine = useMemo(
    () => selectionKindLine(
      catalogGroups({
        scene, resolved: props.resolved, circles: props.circles, polyhedra: props.polyhedra,
        sections: props.sections, bodies: props.bodies, faces: props.faces, edges: props.edges,
      }),
      scene.points.find((point) => selection.kind === 'point' && point.id === selection.id)?.role,
      selection,
    ),
    [scene, props.resolved, props.circles, props.polyhedra, props.sections, props.bodies, props.faces, props.edges, selection],
  );
  // What is true of the object itself and says nothing about a refusal or a value: it has
  // no place of its own on the panel, so it opens with the "?".
  const hostBody = selection.kind === 'body' ? scene.bodies.find((candidate) => candidate.id === selection.id) : undefined;
  const objectNote: string | null = selection.kind === 'face'
    ? tr("Выбранная грань подсвечена на всех видимых чертежах.")
    : hostBody && hostBody.kind !== 'sphere' && !(axialSectionOf(scene, hostBody.id) && transverseSectionOf(scene, hostBody.id))
      // The sentence explains the two presses of the list, so it goes when they do: once
      // both cuts are built the list offers to remove them instead.
      ? tr("Осевое и поперечное сечения становятся объектами чертежа: осевое — многоугольником, поперечное — кругом. У объекта есть площадь, цвет и своё построение: «Построить вершины и стороны» у многоугольника, «Построить центр» у круга.")
      : null;
  // The object's own sentence is all this "?" holds: what each button does is read under the
  // "?" of the group the button stands in.
  const helpShown = objectNote !== null;

  const nameOf = (id: string) => pointName(scene, id);
  const positionOf = (id: string) => props.resolved.byId.get(id)?.position ?? null;
  const title = describeSelection(scene, props.faces, selection) ?? tr("Объект");

  const shell = (heading: string, body: ReactNode, measure: readonly Measurement[] = [], reserveMeasureSlot = false): ReactNode => (
    <div className="context-panel object-inspector" data-figure-route="inspector" data-inspects={selection.kind}>
      {confirm ? (
        <ConfirmModal
          title={confirm.confirm?.title ?? ''}
          consequence={confirm.confirm?.consequence ?? ''}
          confirmLabel={confirm.confirm?.confirmLabel ?? tr("Удалить")}
          onConfirm={() => runObjectAction(confirm.effect, dispatch, confirm.repeatable)}
          onClose={() => setConfirm(null)}
        />
      ) : null}
      <ContextPanelHeader
        title={heading}
        backLabel={backLabel}
        onBack={onBack}
        focusTitle
        help={helpShown ? help : undefined}
        subtitle={selection.kind === 'section' ? undefined : kindLine}
        extra={measure.length > 0 || reserveMeasureSlot ? <MeasureReveal measurements={measure} reserveWhenEmpty={reserveMeasureSlot} /> : null}
      />
      <div className="object-inspector__body">
        {helpShown ? <Explanation explanation={help}>{objectNote ? <p className="hint">{objectNote}</p> : null}</Explanation> : null}
        {body}
      </div>
    </div>
  );

  if (selection.kind === 'edge') {
    const [a, b] = faceRefsForDisplay(scene, selection.pointIds);
    if (!props.edges.has(selection.key)) return <UnavailableObjectInspector backLabel={backLabel} onBack={onBack} />;
    const style = scene.edgeStyles.find((candidate) => candidate.key === selection.key);
    const line = edgeLine(selection.pointIds, style);
    const from = positionOf(a);
    const to = positionOf(b);
    // Which way the arrow would point if it were put on now, and which way it points
    // already: with an arrow the switch has to name the very vector the heading names.
    const head = line.arrow ? line.b : defaultEdgeArrowEnd(scene, selection.pointIds);
    const tail = line.arrow ? line.a : [a, b].find((end) => end !== head) ?? a;
    return shell(title, (
      <>
        {main}
        {/* The sentence agrees with the heading above it: continued, this object is
            «прямая», and a callout calling it «ребро» would name a second object. What
            it states is the boundary of D-030 — the hull owns the line and the teacher
            owns how it is drawn, so the continuation and the arrow lie *along* the edge
            and the edge itself is still not a construction anyone can delete. */}
        <Callout kind="info">{edgeBelonging(line)}: {lineNoun(line).pronoun}{tr(" можно оформить, но нельзя ни скрыть, ни удалить.")}</Callout>
        {/* Thickness and the continuation moved into the actions: one gesture with a
            visible result. What stays here is what a single press cannot say — the
            palette, a choice among many, and the direction of the arrow. */}
        {appearance(
          <ObjectStyleEditor
            current={style?.color ?? 'default'}
            label={lineLabel(scene, line)}
            colorOf={(color) => segmentColor('edge', color)}
            onColor={(color) => dispatch({ type: 'set-edge-color', key: selection.key, color })}
          >
            <VectorChoice
              straight={lineHeading(scene, { ...line, arrow: false })}
              from={nameOf(tail)}
              to={nameOf(head)}
              arrow={Boolean(line.arrow)}
              extended={Boolean(line.extend)}
              onChange={(arrow) => dispatch({ type: 'set-edge-arrow', key: selection.key, to: arrow ? head : null })}
            />
          </ObjectStyleEditor>,
        )}
      </>
    ), from && to ? segmentMeasures(from, to, state.scale) : []);
  }

  if (selection.kind === 'segment') {
    const segment = scene.segments.find((candidate) => candidate.id === selection.id);
    if (!segment) return <UnavailableObjectInspector backLabel={backLabel} onBack={onBack} />;
    const from = positionOf(segment.a);
    const to = positionOf(segment.b);
    return shell(title, (
      <SegmentInspector
        segment={segment}
        scene={scene}
        nameOf={nameOf}
        actions={main}
        appearance={appearance}
        dangerActions={removals}
        dispatch={dispatch}
      />
    ), from && to ? segmentMeasures(from, to, state.scale) : []);
  }

  if (selection.kind === 'point') {
    const point = scene.points.find((candidate) => candidate.id === selection.id);
    if (!point) return <UnavailableObjectInspector backLabel={backLabel} onBack={onBack} />;
    const resolved = props.resolved.byId.get(point.id);
    const outside = offFace(point.def, props.resolved);
    const beyondEnds = unreachedLines(scene, props.edges, props.resolved, point);
    // The bodies that rest on this point. A ball's centre stands in the middle of its outline,
    // and the most natural click on a ball goes to the point: from here there has to be a way
    // to the body.
    const anchored = scene.bodies.filter((body) => bodyAnchorIds(body).includes(point.id));
    return shell(title, (
      <>
        <MeasurementList measurements={resolved?.position ? pointMeasures(resolved.position, state.scale) : []} />
        <div className="definition-card">
          <strong>{describeDefinition(scene, props.edges, point.def, point.id)}</strong>
          {resolved?.error ? <span className="field-error">{resolved.error}</span> : null}
        </div>
        {/* Dragging past the edge of the face is not allowed, but the input field accepts any
            number: we will not forbid it — the teacher may do it on purpose — but we must say so. */}
        {outside ? <Callout kind="warning">{tr("Точка вышла за край своей грани.")}</Callout> : null}
        {/* The line stops short of the point, so on the drawing the point stands alone. The
            construction is a legitimate one — both a trace point and a point on a
            continuation are built past an end — but it may not go unsaid: the drawing would
            otherwise tell less than the document does. */}
        {beyondEnds.map((line) => (
          <Callout key={`${line.a}|${line.b}`} kind="warning">{tr("Точка вышла за пределы ")}{unreachedLinePhrase(scene, line)}{tr(". Продолжите прямую, чтобы она дошла до точки.")}</Callout>
        ))}
        <Field label={tr("Имя")}>
          {/* ASCII here for the same reason as in the vertex table: this box holds the
              stored name and is typed into. */}
          <TextInput value={point.name} onChange={(name) => dispatch({ type: 'rename-point', id: point.id, name })} ariaLabel={tr("Имя точки {{0}}", [point.name])} />
        </Field>
        <PointEditor point={point} scene={scene} scale={state.scale} dispatch={dispatch} />
        {anchored.length > 0 ? (
          <div className="definition-card">
            <strong>{tr("На этой точке держится: ")}{anchored.map((body) => describeBody(scene, body)).join('; ')}</strong>
            <div className="overview-actions">
              {anchored.map((body) => (
                <Button key={body.id} size="sm" onClick={() => onSelect({ kind: 'body', id: body.id })}>{tr("Открыть ")}{bodyWord(body.kind)}
                </Button>
              ))}
            </div>
          </div>
        ) : null}
        {main}
        {appearance()}
        {removals}
      </>
    ));
  }

  if (selection.kind === 'face') {
    const face = props.faces.find((candidate) => [...candidate.ids].sort().join('|') === [...selection.ids].sort().join('|'));
    if (!face) return <UnavailableObjectInspector backLabel={backLabel} onBack={onBack} />;
    const key = canonicalFaceKey(face.ids);
    const painted = scene.faceStyles.find((style) => style.key === key);
    return shell(title, (
      <>
        {main}
        {/* The fill is the face's styling, like the colour of an edge: the face itself still comes
            from the hull (D-030). «Обычный» (Normal) removes the fill and restores the general
            fill; the «Заливка поверхностей» (Fill surfaces) switch removes that too — there is
            nothing to paint when the drawing has no surface. */}
        {appearance(
          <ObjectStyleEditor
            current={painted?.color ?? 'default'}
            label={tr("грань {{0}}", [faceName(scene, face.ids)])}
            onColor={(color) => dispatch({
              type: 'set-face-color',
              key,
              color: color === 'default' ? null : color,
            })}
          />,
        )}
        {removals}
      </>
    ), faceMeasures(face.positions, state.scale));
  }

  if (selection.kind === 'circle') {
    const circle = scene.circles.find((candidate) => candidate.id === selection.id);
    const resolved = props.circles.find((candidate) => candidate.id === selection.id);
    if (!circle) return <UnavailableObjectInspector backLabel={backLabel} onBack={onBack} />;
    // The circle's name is already the inspector heading; repeating it on the next line
    // would be the same sentence written twice.
    return shell(title, (
      <>
        {resolved?.error ? <Callout kind="error">{resolved.error}</Callout> : null}
        {main}
        {/* Thickness is an action, like the midpoint of an edge: one press with a
            visible result. Only the palette stays here. */}
        {appearance(
          <ObjectStyleEditor
            current={circle.color ?? 'default'}
            label={describeCircle(scene, circle)}
            onColor={(color) => dispatch({ type: 'set-circle-color', id: circle.id, color })}
          />,
        )}
        {removals}
      </>
    ), resolved?.geometry ? circleMeasures(resolved.geometry.radiusSq, state.scale) : []);
  }

  if (selection.kind === 'polyhedron') {
    const polyhedron = scene.polyhedra.find((candidate) => candidate.id === selection.id);
    const found = props.polyhedra.find((candidate) => candidate.id === selection.id);
    if (!polyhedron) return <UnavailableObjectInspector backLabel={backLabel} onBack={onBack} />;
    // The heading already names the object by the points it stands on; the line below says
    // what it is — a polyhedron drawn and measured, never cut (D-001) — or why it is not.
    return shell(title, (
      <>
        {found && found.error === null ? <p className="definition-card">{polyhedronFacts(found)}</p> : null}
        {found?.error ? <Callout kind="error">{found.error}</Callout> : null}
        {main}
        {appearance(
          <ObjectStyleEditor
            current={polyhedron.color ?? 'default'}
            label={describePolyhedron(scene, polyhedron)}
            onColor={(color) => dispatch({ type: 'set-polyhedron-color', id: polyhedron.id, color })}
          />,
        )}
        {removals}
      </>
    ));
  }

  if (selection.kind === 'section') {
    const section = scene.sections.find((candidate) => candidate.id === selection.id);
    const resolved = props.sections.find((candidate) => candidate.id === selection.id);
    if (!section) return <UnavailableObjectInspector backLabel={backLabel} onBack={onBack} />;
    const taskField = taskFieldOfSection(scene, state.taskKind, state.slots, section.id);
    // The heading already says «Сечение MNK»; the line below it names the plane instead,
    // because that — and not the polygon — is what the document holds (D-092).
    return shell(title, (
      <>
        {/* What is cut is named together with the plane: one plane through a prism and through a
            cylinder inscribed in it are two different sections. */}
        <p className="definition-card">{sectionDefinitionText(scene, section, resolved)}</p>
        {/* Right under the definition it changes, and above everything that comes and goes
            while it moves — the task line, a contact's reason — so the slider does not
            travel under the finger that holds it. */}
        <SectionShiftControl
          scene={scene}
          resolved={props.resolved}
          faces={props.faces}
          section={section}
          drawn={Boolean(resolved?.geometry)}
          scale={state.scale}
          dispatch={dispatch}
        />
        {/*
          The other half of the bridge the task panel already offers. The task holds three
          points, the object stands on the same three (D-061, D-039) — and until this line
          the two facts met nowhere the teacher could see. `taskFieldOfSection` is the one
          function that recognises the pair, so the panel and this line cannot disagree.
        */}
        {taskField ? (
          <p className="hint hint--tight" data-testid="section-task-field">{tr("Задача спрашивает про эту плоскость: поле «")}{taskField.label}».
          </p>
        ) : null}
        {resolved?.error ? <Callout kind="error">{resolved.error}</Callout> : null}
        {/* A plane that only touches the figure is a correct answer about it — the ends of
            «Параллельный перенос» always are one — so it is said once, in the voice of the
            section's other properties, and the touched vertex or edge is marked on the
            drawing. No press below repeats it: there is nothing to build on a contact. */}
        {resolved?.contact ? <Callout kind="info">{resolved.contact.text}</Callout> : null}
        {/* The area of the section is, as a rule, the answer to the problem, so it sits behind an
            explicit reveal, like the area of a face and the volume of a body (D-059). */}
        {/* What this cut is, said by the mathematics that produced it: «сечение — большой
            круг», «осевое сечение цилиндра — прямоугольник», «плоскость совпала с гранью». */}
        {resolved?.geometry?.kind === 'polygon' && resolved.geometry.coincidesWithFace
          ? <Callout kind="info">{tr("Секущая плоскость совпадает с плоскостью грани: сечение — сама эта грань.")}</Callout>
          : resolved?.geometry?.note
            ? <Callout kind="info">{resolved.geometry.note}</Callout>
            : null}
        {main}
        {appearance(
          <ObjectStyleEditor
            current={section.color ?? 'default'}
            label={describeSection(scene, section)}
            onColor={(color) => dispatch({ type: 'set-section-color', id: section.id, color })}
          />,
        )}
        {removals}
      </>
    ), resolved?.geometry ? sectionMeasures(resolved.geometry, state.scale) : [], true);
  }

  const body = scene.bodies.find((candidate) => candidate.id === selection.id);
  const resolvedBody = props.bodies.find((candidate) => candidate.id === selection.id);
  if (!body) return <UnavailableObjectInspector backLabel={backLabel} onBack={onBack} />;
  return shell(title, (
    <>
      <strong>{describeBody(scene, body)}</strong>
      {resolvedBody?.error ? <Callout kind="error">{resolvedBody.error}</Callout> : null}
      {main}
      {appearance(
        <ObjectStyleEditor
          current={body.color ?? 'default'}
          label={bodyWord(body.kind)}
          colorOf={bodyColor}
          onColor={(color) => dispatch({ type: 'set-body-color', id: body.id, color })}
        />,
      )}
      {removals}
    </>
  ), resolvedBody?.geometry ? bodyMeasures(resolvedBody.geometry, state.scale) : []);
}


function UnavailableObjectInspector({ backLabel, onBack }: { backLabel: string; onBack: () => void }): ReactNode {
  return (
    <div className="context-panel object-inspector" data-figure-route="inspector">
      <ContextPanelHeader title={tr("Объект недоступен")} backLabel={backLabel} onBack={onBack} />
      <div className="object-inspector__body">
        <Callout kind="info">{tr("Объект изменился или был удалён. Вернитесь к списку и выберите его заново.")}</Callout>
      </div>
    </div>
  );
}

/**
 * The styling of an object is a palette and nothing else: a colour is chosen from many, and
 * with swatches side by side this is faster than with a list. The thickness moved out of here
 * into the actions — one press with a visible result, also available under the right button.
 *
 * `children` is for the one thing that is also chosen rather than pressed: the direction of a
 * vector. It stands in this same set of fields so that a line does not have two «Оформлений»
 * (stylings).
 */
/**
 * What a section is, in the words its definition gives it.
 *
 * The plane is named by the letters it was built from; a moved plane is named as parallel
 * to them — «плоскостью ∥ BDA₁» — because it no longer passes through those points
 * (D-013). The sign keeps the sentence the same length, so the control right under it does
 * not move while the plane does.
 */
function sectionDefinitionText(
  scene: Scene,
  section: SceneSection,
  resolved: ResolvedSection | undefined,
): string {
  const of = section.target ? `${bodyWordOf(bodyKindOf(scene, section.target))} ` : '';
  const parallel = sectionShifted(section) ? '∥ ' : '';
  const letters = sectionPlaneName(scene, section);
  const shape = resolved?.geometry?.kind === 'circle' ? tr("Круг") : tr("Многоугольник");
  // A plane given by parallelism is read the way the teacher said it: «через K и L ∥ SC».
  if (section.form !== undefined && !section.target && !sectionShifted(section)) {
    const phrase = describePlane(scene, sectionPlaneRef(section), 'phrase');
    return tr("Секущая плоскость: {{0}}. {{1}} строится заново при каждом изменении фигуры.", [phrase, shape]);
  }
  return tr("Сечение {{0}}плоскостью {{1}}{{2}}. {{3}} строится заново при каждом изменении фигуры.", [of, parallel, letters, shape]);
}

/** Gestures on any section's slider, counted over the page's life (`SectionShiftControl`). */
let shiftGestures = 0;

function nextShiftGesture(): string {
  shiftGestures += 1;
  return String(shiftGestures);
}

/**
 * «Параллельный перенос»: a slider that moves the section's plane parallel to itself
 * across the whole body, a step each way, and «Вернуть».
 *
 * The slider's position is a screen number; what it writes is always one of the exact
 * stops `planSectionShift` offers, so the document holds a rational share and never a
 * decimal (D-003). One gesture is one undo step: a pointer held down on the slider, or a
 * run of arrow keys in one visit to it, carries one `gesture` key (`editKey` in the store).
 * «−», «+» and «Вернуть» are a step each.
 *
 * Where the plane cannot be moved — an axial cut of a cylinder or a cone, whose parallel
 * planes the platform does not build — the row says so in one line instead of offering a
 * control that would only refuse. «Вернуть» stays whenever the plane stands moved, so a
 * figure that changed under a moved plane can always bring it back.
 */
function SectionShiftControl({
  scene,
  resolved,
  faces,
  section,
  drawn,
  scale,
  dispatch,
}: {
  scene: Scene;
  resolved: ResolvedScene;
  faces: readonly FigureFace[];
  section: SceneSection;
  /** The section resolved to a shape; if not, its own reason already explains the rest. */
  drawn: boolean;
  scale: MeasureScale;
  dispatch: (action: Action) => void;
}): ReactNode {
  const legendId = useId();
  const controlsId = useId();
  const [expanded, setExpanded] = useState(() => sectionShifted(section));
  const plan = useMemo(
    () => planSectionShift(scene, resolved, faces, section, scale),
    [scene, resolved, faces, section, scale],
  );
  // One gesture, one key. A new key starts on arrival (focus) and whenever a pointer goes
  // down; the pointer's release starts another, so arrow keys pressed after a drag are an
  // undo step of their own. The key lives in a ref, not in state: it has to change between
  // two events of one frame — a pointer released, an arrow pressed — without waiting for a
  // render. Its number comes from the whole page, so a slider mounted again for the same
  // section can never continue a gesture its previous instance began.
  const gesture = useRef({ key: '', pointer: false });
  const nextGesture = (): void => {
    gesture.current.key = nextShiftGesture();
  };
  useEffect(() => {
    const release = (): void => {
      if (!gesture.current.pointer) return;
      gesture.current.pointer = false;
      gesture.current.key = nextShiftGesture();
    };
    window.addEventListener('pointerup', release);
    window.addEventListener('pointercancel', release);
    return () => {
      window.removeEventListener('pointerup', release);
      window.removeEventListener('pointercancel', release);
    };
  }, []);

  if (!plan.offered && !plan.shifted && !drawn) return null;
  const move = (share: string, withGesture: boolean): void => {
    if (withGesture && gesture.current.key === '') nextGesture();
    dispatch({
      type: 'set-section-shift',
      id: section.id,
      shift: share,
      ...(withGesture ? { gesture: gesture.current.key } : {}),
    });
  };
  const shareOf = (value: Rat | null): string => (value ? shareText(value) ?? '0' : '0');

  const status = plan.offered ? (
    <div className="section-shift__status">
      <span className="hint hint--tight" data-testid="section-shift-distance">
        {plan.distance
          ? tr("На {{0}} от плоскости {{1}}", [plan.distance, plan.planeName])
          : tr("Исходное положение: плоскость {{0}}", [plan.planeName])}
      </span>
      <Button
        ariaLabel={tr("Вернуть плоскость на место")}
        title={tr("Вернуть плоскость {{0}}", [plan.planeName])}
        disabled={!plan.shifted}
        onClick={() => move('0', false)}
      >{tr("Вернуть")}</Button>
    </div>
  ) : (
    <div className="section-shift__status">
      <span className="hint hint--tight" data-testid="section-shift-refusal">{plan.reason}</span>
      {plan.shifted ? (
        <Button ariaLabel={tr("Вернуть плоскость на место")} onClick={() => move('0', false)}>{tr("Вернуть")}</Button>
      ) : null}
    </div>
  );

  return (
    <div className="segment-inspector__fieldset section-shift" data-testid="section-shift">
      <Button
        variant="ghost"
        className="btn--row"
        ariaExpanded={expanded}
        ariaControls={controlsId}
        onClick={() => setExpanded(!expanded)}
      ><span id={legendId}>{tr("Параллельный перенос")}</span></Button>
      <div id={controlsId} className="section-shift__content" hidden={!expanded}>
        {expanded ? (
          <>
            {plan.offered ? (
              <div className="section-shift__controls">
                <Button
                  ariaLabel={tr("Перенести плоскость на шаг назад")}
                  title={tr("На шаг назад")}
                  disabled={plan.lower === null}
                  onClick={() => { if (plan.lower) move(shareOf(plan.lower), false); }}
                >
                  −
                </Button>
                <input
                  type="range"
                  className="section-shift__range"
                  min={0}
                  max={plan.stops.length - 1}
                  step={1}
                  value={plan.index}
                  aria-labelledby={legendId}
                  aria-valuetext={plan.distance ? tr("на {{0}} от плоскости {{1}}", [plan.distance, plan.planeName]) : tr("плоскость {{0}}", [plan.planeName])}
                  onFocus={() => { if (!gesture.current.pointer) nextGesture(); }}
                  onPointerDown={() => {
                    gesture.current.pointer = true;
                    nextGesture();
                  }}
                  onChange={(event) => {
                    const stop = plan.stops[Number(event.target.value)];
                    if (stop) move(shareOf(stop), true);
                  }}
                />
                <Button
                  ariaLabel={tr("Перенести плоскость на шаг вперёд")}
                  title={tr("На шаг вперёд")}
                  disabled={plan.higher === null}
                  onClick={() => { if (plan.higher) move(shareOf(plan.higher), false); }}
                >
                  +
                </Button>
              </div>
            ) : null}
            {status}
          </>
        ) : null}
      </div>
      {/* A teacher may fold the controls after moving the plane; the displacement and
          its recovery stay visible without changing the remembered disclosure state. */}
      {!expanded && plan.shifted ? status : null}
    </div>
  );
}

function ObjectStyleEditor({
  current,
  label,
  colorOf = (color) => segmentColor('drawn', color),
  onColor,
  children,
}: {
  current: SegmentColor;
  label: string;
  colorOf?: (color: SegmentColor) => number;
  onColor: (color: SegmentColor) => void;
  children?: ReactNode;
}): ReactNode {
  return (
    <fieldset className="segment-inspector__fieldset">
      {/* The disclosure around this fieldset already says «Оформление и видимость»: the legend is for the screen reader. */}
      <legend className="sr-only">{tr("Оформление")}</legend>
      <div className="segment-inspector__field">
        <span className="segment-inspector__label">{tr("Цвет")}</span>
        <div className="segment-colors">
          {SEGMENT_COLORS.map((option) => (
            <button
              key={option.key}
              type="button"
              className={`segment-color${current === option.key ? ' is-active' : ''}`}
              style={{ background: cssColor(colorOf(option.key)) }}
              onClick={() => onColor(option.key)}
              aria-label={tr("Цвет {{0}}: {{1}}", [option.label, label])}
              aria-pressed={current === option.key}
            />
          ))}
        </div>
        {/* Not only a colour patch: a permanently visible caption, not only hover/aria. */}
        <p className="hint hint--tight">{tr("Выбран: ")}{SEGMENT_COLORS.find((option) => option.key === current)?.label ?? tr("обычный")}
        </p>
      </div>
      {children}
    </fieldset>
  );
}

/**
 * Which line stands behind the selected edge — the first half of the caveat about why it
 * cannot be deleted.
 *
 * The extension and the arrow are the edge's styling, not a construction on top of it (D-030):
 * the line still comes from the hull's faces. So the sentence names what the line is drawn
 * through with the same word as always, and the object itself with the word its heading above
 * the caveat calls it.
 */
function edgeBelonging(line: LineFacts): string {
  if (line.arrow) return tr("Вектор направлен по ребру многогранника");
  if (line.extend) return tr("Прямая проведена по ребру многогранника");
  return tr("Ребро принадлежит многограннику");
}

/**
 * Where the line points, if it points at all.
 *
 * A choice, not a press: «Вектор C → A» names the direction, and one button cannot say which of
 * the two is meant. Reversing an arrow already set is an action («Обратить вектор»); here the
 * arrow is set and removed, the same for a drawn line and for an edge.
 */
function VectorChoice({ straight, from, to, arrow, extended, onChange }: {
  /** What the line is called without an arrow: «Отрезок AC», «Прямая AC», «Ребро AB». */
  straight: string;
  from: string;
  to: string;
  arrow: boolean;
  /** The line is continued past its ends right now: the arrow would take that away. */
  extended: boolean;
  onChange: (arrow: boolean) => void;
}): ReactNode {
  return (
    <div className="segment-inspector__field">
      <span className="segment-inspector__label">{tr("Вектор")}</span>
      <Segmented
        value={arrow ? 'arrow' : 'none'}
        onChange={(value) => {
          if ((value === 'arrow') !== arrow) onChange(value === 'arrow');
        }}
        options={[
          { value: 'none', label: straight },
          { value: 'arrow', label: tr("Вектор {{0}} → {{1}}", [from, to]) },
        ]}
      />
      {/* The same sentence «Продолжить прямую» carries the other way round. A press that
          takes the dashes away has to say so before it is pressed: points may be standing
          on them, and the button's own left half is named «Прямая AC» until it is. */}
      {extended && !arrow ? (
        <p className="hint hint--tight">{tr("Стрелка снимет продолжение: вектор за свой конец не идёт.")}</p>
      ) : null}
    </div>
  );
}

/**
 * Whether the point has gone past the edge of its face. Dragging past the edge is not allowed,
 * but the input field accepts any number, and the point silently flew away from the face with
 * the caption «на грани ABCD» (on face ABCD).
 */
/**
 * One word for the catalogue row: the line this point stands on does not reach it.
 *
 * The rule itself is `unreachedLines` — «we do not forbid it, but we say it», the same
 * choice and the same voice as `offFace` below. Here it is only shortened to the width of
 * a row, and it borrows the line's own noun so that the row and the object's heading do
 * not call one line by two words.
 */
function beyondLineWord(
  scene: Scene,
  edges: ReadonlySet<string>,
  resolved: ResolvedScene,
  point: ScenePoint,
): string | null {
  const [line] = unreachedLines(scene, edges, resolved, point);
  return line ? tr("вне {{0}}", [lineNoun(line.facts).of]) : null;
}

function offFace(def: PointDef, resolved: ResolvedScene): boolean {
  if (def.kind !== 'on-face') return false;
  const u = tryParseExact(def.u);
  const v = tryParseExact(def.v);
  if (!u.ok || !v.ok) return false;

  const corners: Vec[] = [];
  for (const id of def.refs) {
    const position = resolved.byId.get(id)?.position;
    if (!position) return false;
    corners.push(vApprox(position));
  }
  const polygon = corners
    .map((corner) => faceParameters(corners, corner))
    .filter((p): p is { u: number; v: number } => p !== null);
  if (polygon.length !== corners.length) return false;
  return !insideFace(polygon, radToNumber(u.value), radToNumber(v.value));
}

/** One numeric field of an angle-based round-surface definition. */
function AngleField({
  point,
  label,
  field,
  value,
  dispatch,
}: {
  point: ScenePoint;
  label: string;
  field: 'angle' | 't' | 'latitude' | 'longitude';
  value: string;
  dispatch: (action: Action) => void;
}): ReactNode {
  const parsed = field === 't' ? parseRatioPart(value) : parseAnglePart(value);
  const outsideRange = parsed.ok && (
    field === 't'
      ? ratCmp(parsed.value, rat(1n)) > 0
      : field === 'latitude'
        ? ratCmp(parsed.value, rat(-90n)) < 0 || ratCmp(parsed.value, rat(90n)) > 0
        : false
  );
  return (
    <label className="point-list__param">
      <span aria-hidden="true">{label}</span>
      <TextInput
        mono
        width="4.6em"
        value={value}
        invalid={!parsed.ok || outsideRange}
        onChange={(next) => dispatch({ type: 'set-point-param', id: point.id, key: field, value: next })}
        ariaLabel={tr("{{0}} точки {{1}}", [label, displayName(point.name)])}
      />
    </label>
  );
}

/**
 * The editor of the points that have numeric parameters: a free point (x, y, z),
 * a face point (u, v), a line point, a ratio point, and an angle-based round-surface
 * point.
 */
function PointEditor({
  point,
  scene,
  scale,
  dispatch,
}: {
  point: ScenePoint;
  scene: Scene;
  scale: MeasureScale;
  dispatch: (action: Action) => void;
}): ReactNode {
  const ratioErrorId = useId();
  if (point.def.kind === 'coords') {
    const def = point.def;
    return (
      <div className="point-list__edit">
        {(['x', 'y', 'z'] as const).map((axis) => (
          <TextInput
            key={axis}
            mono
            width="4.6em"
            value={def[axis]}
            invalid={!tryParseExact(def[axis]).ok}
            onChange={(value) => dispatch({ type: 'set-point-coord', id: point.id, axis, value })}
            placeholder={measuredLabel(axis, scale)}
            ariaLabel={tr("{{0}} точки {{1}}", [measuredLabel(axis, scale), displayName(point.name)])}
          />
        ))}
      </div>
    );
  }

  if (point.def.kind === 'on-face') {
    const def = point.def;
    // The field captions are the names of edges, not the letters u and v: reading the shares
    // «along AB» and «along AA1» is easier than remembering which letter belongs to which edge.
    const edges = faceEdges(scene, def.refs);
    const fields = [
      { key: 'u' as const, edge: edges.along },
      { key: 'v' as const, edge: edges.across },
    ];
    return (
      <div className="point-list__edit">
        {fields.map(({ key, edge }) => (
          <label key={key} className="point-list__param">
            <span aria-hidden="true">{tr("по ")}{edge}</span>
            <TextInput
              mono
              width="4.6em"
              value={def[key]}
              invalid={!tryParseExact(def[key]).ok}
              onChange={(value) => dispatch({ type: 'set-point-param', id: point.id, key, value })}
              ariaLabel={tr("Доля вдоль {{0}} для точки {{1}}", [edge, displayName(point.name)])}
            />
          </label>
        ))}
      </div>
    );
  }

  if (point.def.kind === 'on-line') {
    const def = point.def;
    // The same three letters the catalogue row spells out, from the same place, so the row
    // and this field cannot disagree about the point they are both talking about.
    const { from, subject, vector } = onLineEquationParts(scene, def, point.id);
    return (
      <div className="point-list__edit point-list__edit--ratio">
        <span className="hint hint--tight">
          {from}{subject} =
        </span>
        <TextInput
          mono
          width="4.2em"
          value={def.t}
          invalid={!tryParseExact(def.t).ok}
          onChange={(value) => dispatch({ type: 'set-point-param', id: point.id, key: 't', value })}
          ariaLabel={tr("Коэффициент вдоль {{0}} для точки {{1}}", [vector, displayName(point.name)])}
        />
        <span className="hint hint--tight">·{vector}</span>
      </div>
    );
  }

  /*
   * Angles remain editable as named quantities. The input accepts unfinished text so a
   * draft can preserve it, while the same exact-angle validator used by the add form marks
   * unsupported values instead of approximating them.
   */
  if (point.def.kind === 'rim-angle' || point.def.kind === 'side-angle') {
    const def = point.def;
    return (
      <div className="point-list__edit">
        <AngleField point={point} label={tr("угол, °")} field="angle" value={def.angle} dispatch={dispatch} />
        {def.kind === 'side-angle' ? (
          <AngleField point={point} label={tr("доля высоты")} field="t" value={def.t} dispatch={dispatch} />
        ) : null}
      </div>
    );
  }

  if (point.def.kind === 'sphere-angle') {
    const def = point.def;
    return (
      <div className="point-list__edit">
        <AngleField point={point} label={tr("широта, °")} field="latitude" value={def.latitude} dispatch={dispatch} />
        <AngleField point={point} label={tr("долгота, °")} field="longitude" value={def.longitude} dispatch={dispatch} />
      </div>
    );
  }

  if (point.def.kind === 'ratio') {
    const def = point.def;
    const m = parseRatioPart(def.m);
    const n = parseRatioPart(def.n);
    const bothZero = m.ok && n.ok && ratSign(m.value) === 0 && ratSign(n.value) === 0;
    const sharedError = bothZero ? tr("Обе части отношения не могут быть нулём одновременно") : null;
    const mErrorId = `${ratioErrorId}-m`;
    const nErrorId = `${ratioErrorId}-n`;
    return (
      <div className="field">
        <div className="point-list__edit point-list__edit--ratio">
          <span className="hint hint--tight">
            {lineNameForDisplay(scene, def.a, def.b)}{tr(", от ")}{pointName(scene, def.a)}
          </span>
          <TextInput
            mono
            width="3.2em"
            value={def.m}
            invalid={!m.ok || bothZero}
            ariaDescribedBy={!m.ok ? mErrorId : bothZero ? ratioErrorId : undefined}
            onChange={(value) => dispatch({ type: 'set-point-param', id: point.id, key: 'm', value })}
            ariaLabel={tr("Первая часть отношения для точки {{0}}", [displayName(point.name)])}
          />
          <span aria-hidden="true">:</span>
          <TextInput
            mono
            width="3.2em"
            value={def.n}
            invalid={!n.ok || bothZero}
            ariaDescribedBy={!n.ok ? nErrorId : bothZero ? ratioErrorId : undefined}
            onChange={(value) => dispatch({ type: 'set-point-param', id: point.id, key: 'n', value })}
            ariaLabel={tr("Вторая часть отношения для точки {{0}}", [displayName(point.name)])}
          />
        </div>
        {!m.ok ? <span id={mErrorId} className="field__error" role="status">{m.error}</span> : null}
        {!n.ok ? <span id={nErrorId} className="field__error" role="status">{n.error}</span> : null}
        {sharedError ? <span id={ratioErrorId} className="field__error" role="status">{sharedError}</span> : null}
      </div>
    );
  }

  return null;
}

/** All the properties of the selected segment are found in one stable full-size block. */
function SegmentInspector({
  segment,
  scene,
  nameOf,
  actions,
  appearance,
  dangerActions,
  dispatch,
}: {
  segment: Segment;
  /** Where the noun and the letters of this line are read from — `lineNaming`. */
  scene: Scene;
  nameOf: (id: string) => string;
  /** The segment's ordinary actions; `objectActions` decides what they are. */
  actions: ReactNode;
  /** The appearance disclosure around what is passed in: the palette and the arrow. */
  appearance: (style: ReactNode) => ReactNode;
  /** Destructive actions: here too they stand last. */
  dangerActions: ReactNode;
  dispatch: (action: Action) => void;
}): ReactNode {
  return (
    <div className="segment-inspector" data-testid="segment-inspector">
      {/* What can be done comes first and the styling after it — the order an edge, a
          circle and a round solid already use, so moving between a line of one kind and a
          line of another does not move the controls. */}
      <div className="segment-inspector__actions">{actions}</div>

      {/* No thickness and no «Геометрия» fieldset here: both became actions — one press,
          a visible result, and the same thing under the right button, on a drawn line and
          on an edge alike. What stays is what a single press cannot say: the palette, a
          choice among many, and the direction of the arrow. */}
      {appearance(
        <ObjectStyleEditor
          current={segment.color ?? 'default'}
          label={lineLabel(scene, segment)}
          colorOf={(color) => segmentColor(segment.kind, color)}
          onColor={(color) => dispatch({ type: 'set-segment-color', id: segment.id, color })}
        >
          <VectorChoice
            straight={lineHeading(scene, { ...segment, arrow: false })}
            from={nameOf(segment.a)}
            to={nameOf(segment.b)}
            arrow={Boolean(segment.arrow)}
            extended={Boolean(segment.extend)}
            onChange={() => dispatch({ type: 'toggle-segment-arrow', id: segment.id })}
          />
        </ObjectStyleEditor>,
      )}

      <div className="segment-inspector__actions">
        {segment.kind === 'drawn'
          ? dangerActions
          : <p className="hint hint--tight">{tr("Ребро задаётся гранями многогранника и не удаляется как построение.")}</p>}
      </div>
    </div>
  );
}

/* ───────────────────────────── creation forms ───────────────────────────── */

/**
 * A new circle of a face.
 *
 * The construction creates the circle and its centre in one history step — the teacher needs
 * both — but they are deleted separately: the centre stays as a point among the points.
 */
function CircleForm({
  scene,
  faces,
  dispatch,
}: {
  scene: Scene;
  faces: readonly FigureFace[];
  dispatch: (action: Action) => void;
}): ReactNode {
  const [kind, setKind] = useState<SceneCircle['kind']>('face-incircle');
  const [faceKey, setFaceKey] = useState('');

  const choices = useMemo(
    () => faces.map((face) => ({ face, support: faceSupport(centreKindOf(kind), face.positions) })),
    [faces, kind],
  );
  const available = choices.filter((choice) => (
    choice.support.supported
    && !scene.circles.some((circle) => circle.id === circleId(kind, choice.face.ids))
  ));
  const chosen = available.find((choice) => choice.face.ids.join('|') === faceKey);
  // A face has one name on the platform (`faceName`): the stored winding of its vertices would
  // call the same face «DCBA» here and «ABCD» everywhere else.
  const nameOfFace = (ids: readonly string[]) => faceName(scene, ids);

  return (
    <div className="derived-form">
      <Field label={tr("Новая окружность")}>
        <Select
          value={kind}
          onChange={(next) => {
            // A face that has a circumscribed circle need not have an inscribed one.
            setKind(next as SceneCircle['kind']);
            setFaceKey('');
          }}
          options={[
            { value: 'face-incircle', label: tr("вписанная в грань") },
            { value: 'face-circumcircle', label: tr("описанная около грани") },
          ]}
          ariaLabel={tr("Вид окружности")}
        />
      </Field>
      <Select
        value={faceKey}
        onChange={setFaceKey}
        options={[
          { value: '', label: tr("— выберите грань —") },
          ...available.map(({ face, support }) => ({
            value: face.ids.join('|'),
            label: `${nameOfFace(face.ids)} — ${support.supported ? support.label : ''}`,
          })),
        ]}
        ariaLabel={tr("Грань для окружности")}
      />
      {choices.filter((choice) => !choice.support.supported).map(({ face, support }) => (
        <p className="hint hint--tight" key={face.ids.join('|')}>
          {nameOfFace(face.ids)}: {support.supported ? '' : support.reason}
        </p>
      ))}
      {available.length === 0 && choices.some((choice) => choice.support.supported) ? (
        <p className="hint hint--tight">{tr("Все доступные окружности этого вида уже построены.")}</p>
      ) : null}
      <AddSubmit>
      <Button
        size="sm"
        variant="primary"
        disabled={!chosen}
        onClick={() => {
          if (!chosen) return;
          dispatch({ type: 'add-face-circle', kind, refs: [...chosen.face.ids] });
          setFaceKey('');
        }}
      >{tr("Построить окружность")}</Button>
      </AddSubmit>
    </div>
  );
}

type SectionMode = 'points' | 'parallel-line' | 'parallel-lines' | 'parallel-plane';

const SECTION_MODES: { value: SectionMode; label: string; hint: string }[] = [
  {
    value: 'points',
    label: tr("Через три точки"),
    hint: tr("Плоскость задают три точки, не лежащие на одной прямой. Сечение пересчитывается при каждом изменении фигуры."),
  },
  {
    value: 'parallel-line',
    label: tr("Через две точки параллельно прямой"),
    hint: tr("Прямая задаётся любыми двумя точками, её не нужно проводить на чертеже."),
  },
  {
    value: 'parallel-lines',
    label: tr("Через точку параллельно двум прямым"),
    hint: tr("Прямые не должны быть параллельны друг другу."),
  },
  {
    value: 'parallel-plane',
    label: tr("Через точку параллельно плоскости"),
    hint: tr("Плоскость — грань или уже построенное сечение."),
  },
];

/** The fields of each way to name a plane, in the order the teacher reads them. */
function sectionFields(mode: SectionMode): { key: string; label: string; kind: 'point' | 'plane' }[] {
  const point = (key: string, label: string) => ({ key, label, kind: 'point' as const });
  switch (mode) {
    case 'points':
      return [0, 1, 2].map((index) => point(`p${index}`, tr("{{0}}-я точка секущей плоскости", [index + 1])));
    case 'parallel-line':
      return [
        point('p0', tr("1-я точка секущей плоскости")),
        point('p1', tr("2-я точка секущей плоскости")),
        point('a0', tr("Параллельна прямой: 1-я точка")),
        point('a1', tr("Параллельна прямой: 2-я точка")),
      ];
    case 'parallel-lines':
      return [
        point('p0', tr("Точка секущей плоскости")),
        point('a0', tr("Параллельна 1-й прямой: 1-я точка")),
        point('a1', tr("Параллельна 1-й прямой: 2-я точка")),
        point('b0', tr("Параллельна 2-й прямой: 1-я точка")),
        point('b1', tr("Параллельна 2-й прямой: 2-я точка")),
      ];
    case 'parallel-plane':
      return [point('p0', tr("Точка секущей плоскости")), { key: 'plane', label: tr("Параллельна плоскости"), kind: 'plane' }];
  }
}

/**
 * «Сечение» — how the plane is given, its points, and one button.
 *
 * The refusal is shown before the press, not after: a plane that misses the figure or only
 * touches it at a vertex is explained by the very sentence the finished object explains
 * itself with — the same `sectionOutcome` counts it (D-092). The order of the points is
 * kept: it makes the object's speakable name, «сечение MNK» or «сечение через K и L ∥ SC».
 * Every way of naming the plane ends in `planSectionByDefinition`, the function the
 * actions on the drawing ask, so a plane is refused in one sentence wherever it is named.
 */
function SectionForm({
  scene,
  resolved,
  faces,
  dispatch,
}: {
  scene: Scene;
  resolved: ResolvedScene;
  faces: readonly FigureFace[];
  dispatch: (action: Action) => void;
}): ReactNode {
  const [mode, setMode] = useState<SectionMode>('points');
  const [values, setValues] = useState<Record<string, string>>({});
  /*
   * What is cut — the same choice as in the task field «Что сечём» (What do we cut), in the same
   * words.
   *
   * The empty string means the polyhedron: the same as a missing `target` on an object and an
   * empty field on a task. When the scene has no polyhedron, the choice starts with a body —
   * otherwise the form would open on something known to be impossible.
   */
  const bodies = scene.bodies;
  const [target, setTarget] = useState<string>(
    () => (faces.length === 0 && bodies.length > 0 ? bodies[0].id : ''),
  );
  const cut = bodies.some((body) => body.id === target) ? target : '';
  const choices = scene.points.map((point) => ({ value: point.id, label: displayName(point.name) }));
  const fields = sectionFields(mode);
  const planeChoices = useMemo(() => [
    ...faces.map((face) => ({ value: `face:${canonicalFaceKey(face.ids)}`, label: tr("грань {{0}}", [faceName(scene, face.ids)]) })),
    ...scene.sections
      .filter((section) => !sectionShifted(section))
      .map((section) => ({ value: `section:${section.id}`, label: tr("плоскость сечения {{0}}", [sectionPlaneName(scene, section)]) })),
  ], [faces, scene]);
  const filled = fields.every((field) => (values[field.key] ?? '') !== '');
  const distinctThree = mode !== 'points' || new Set(fields.map((field) => values[field.key])).size === 3;

  // The plane as far as the fields name it; `null` until they all do.
  const ref = useMemo((): PlaneRef | string | null => {
    if (!filled || !distinctThree) return null;
    const at = (key: string) => values[key];
    switch (mode) {
      case 'points':
        return { refs: [at('p0'), at('p1'), at('p2')] };
      case 'parallel-line':
        return { refs: [at('p0'), at('p1'), at('a0'), at('a1')], form: 'parallel-line' };
      case 'parallel-lines':
        return { refs: [at('p0'), at('a0'), at('a1'), at('b0'), at('b1')], form: 'parallel-lines' };
      case 'parallel-plane': {
        const [kind, ...rest] = at('plane').split(':');
        const name = rest.join(':');
        if (kind === 'face') {
          const face = faces.find((candidate) => canonicalFaceKey(candidate.ids) === name);
          return face ? { refs: [at('p0'), ...faceRefsForDisplay(scene, face.ids)], form: 'parallel-plane' } : null;
        }
        const section = scene.sections.find((candidate) => candidate.id === name);
        if (!section) return null;
        const built = planeParallelThrough(sectionPlaneRef(section), at('p0'));
        return typeof built === 'string' ? `${built}.` : built;
      }
    }
  }, [filled, distinctThree, mode, values, faces, scene]);

  const plan = useMemo(
    () => (ref === null || typeof ref === 'string'
      ? null
      : planSectionByDefinition(scene, resolved, faces, ref, cut === '' ? undefined : cut)),
    [ref, resolved, faces, scene, cut],
  );
  const already = Boolean(plan?.ok && plan.existing);
  const reason = already
    ? tr("Такое сечение уже построено.")
    : typeof ref === 'string'
      ? ref
      : plan && !plan.ok
        ? plan.reason
        : null;
  const modeHint = SECTION_MODES.find((option) => option.value === mode)?.hint;
  // What the chosen way of naming a plane means is read on request, beside the choice itself.
  const modeHelp = useExplanation();

  return (
    <div className="derived-form">
      <div className="field">
        <div className="field__head">
          <span className="field__label">{tr("Как задана плоскость")}</span>
          <ExplainToggle explanation={modeHelp} subject={tr("Как задана плоскость")} />
        </div>
        <Select
          value={mode}
          onChange={(next) => { setMode(next); setValues({}); }}
          options={SECTION_MODES.map((option) => ({ value: option.value, label: option.label }))}
          ariaLabel={tr("Как задана плоскость")}
        />
        <Explanation explanation={modeHelp}><p className="hint hint--tight">{modeHint}</p></Explanation>
      </div>
      {bodies.length > 0 ? (
        <Field label={tr("Что сечём")}>
          <Select
            value={cut}
            onChange={setTarget}
            options={[
              ...(faces.length > 0 ? [{ value: '', label: tr("Многогранник") }] : []),
              ...bodies.map((body) => ({ value: body.id, label: capitalize(describeBody(scene, body)) })),
            ]}
            ariaLabel={tr("Что сечём")}
          />
        </Field>
      ) : null}
      {fields.map((field) => (
        <Field key={`${mode}:${field.key}`} label={field.label}>
          <Select
            value={values[field.key] ?? ''}
            onChange={(next) => setValues((current) => ({ ...current, [field.key]: next }))}
            options={field.kind === 'plane'
              ? [{ value: '', label: tr("— выберите плоскость —") }, ...planeChoices]
              : [
                { value: '', label: tr("— выберите точку —") },
                ...(mode === 'points'
                  ? choices.filter((choice) => fields.every((other) => other.key === field.key || values[other.key] !== choice.value))
                  : choices),
              ]}
            ariaLabel={field.label}
          />
        </Field>
      ))}
      <AddSubmit>
      <div className="derived-form__submit">
        {reason ? <p className="hint hint--tight" data-testid="section-refusal">{reason}</p> : null}
        <Button
          variant="primary"
          disabled={!plan?.ok || already}
          onClick={() => {
            if (!plan?.ok) return;
            dispatch({
              type: 'add-section',
              plane: { refs: [...plan.plane], ...(plan.form === undefined ? {} : { form: plan.form }) },
              ...(cut === '' ? {} : { target: cut }),
            });
            setValues({});
          }}
        >{tr("Построить сечение")}</Button>
      </div>
      </AddSubmit>
    </div>
  );
}

/** What kind of body the section cuts — for the row «сечение цилиндра плоскостью MNK». */
function bodyKindOf(scene: Scene, bodyId: string): SceneBody['kind'] {
  return scene.bodies.find((body) => body.id === bodyId)?.kind ?? 'cylinder';
}

/** Which centre is responsible for this circle's existence. */
function centreKindOf(kind: SceneCircle['kind']): FaceKind {
  return kind === 'face-incircle' ? 'face-incenter' : 'face-circumcenter';
}

type RadiusKind = BodyRadius['kind'];

const BODY_ANCHORS: Record<SceneBody['kind'], { key: string; label: string }[]> = {
  cylinder: [
    { key: 'base', label: tr("Центр нижнего основания") },
    { key: 'top', label: tr("Центр верхнего основания") },
  ],
  cone: [
    { key: 'base', label: tr("Центр основания") },
    { key: 'apex', label: tr("Вершина") },
  ],
  sphere: [{ key: 'center', label: tr("Центр") }],
};

/**
 * A new round body.
 *
 * The radius here is the same kind of definition as everything else in the scene: «радиус
 * вписанной окружности основания» (the radius of the base's inscribed circle) survives a change
 * of the pyramid's dimensions, and a number inscribed into it does not. So the kind of radius is
 * chosen on a par with the kind of body.
 */
function BodyForm({
  scene,
  faces,
  dispatch,
}: {
  scene: Scene;
  faces: readonly FigureFace[];
  dispatch: (action: Action) => void;
}): ReactNode {
  const [kind, setKind] = useState<SceneBody['kind']>('cylinder');
  const [anchors, setAnchors] = useState<Record<string, string>>({});
  const [radiusKind, setRadiusKind] = useState<RadiusKind>('expr');
  const [radiusExpr, setRadiusExpr] = useState('2');
  const [radiusPoint, setRadiusPoint] = useState('');
  const [radiusFace, setRadiusFace] = useState('');
  const radiusErrorId = useId();

  const pointOptions = useMemo(
    () => [{ value: '', label: tr("— точка —") }, ...scene.points.map((point) => ({ value: point.id, label: displayName(point.name) }))],
    [scene.points],
  );
  const faceChoices = useMemo(() => {
    if (radiusKind !== 'face-incircle' && radiusKind !== 'face-circumcircle') return [];
    return faces
      .map((face) => ({ face, support: faceSupport(centreKindOf(radiusKind), face.positions) }))
      .filter((choice) => choice.support.supported);
  }, [faces, radiusKind]);

  const needed = BODY_ANCHORS[kind];
  const filled = needed.every((anchor) => (anchors[anchor.key] ?? '') !== '');
  const distinct = new Set(needed.map((anchor) => anchors[anchor.key])).size === needed.length;
  const radiusError = radiusKind === 'expr' ? positiveLengthError(radiusExpr, tr("Радиус")) : null;
  const radiusReady =
    radiusKind === 'expr'
      ? radiusError === null
      : radiusKind === 'to-point'
        ? radiusPoint !== '' && radiusPoint !== anchors[needed[0].key]
        : radiusFace !== '';

  const radiusOf = (): BodyRadius | null => {
    if (radiusKind === 'expr') return { kind: 'expr', value: radiusExpr };
    if (radiusKind === 'to-point') {
      // The measurement always starts from the body's own reference point: «радиус шара равен OA».
      const from = anchors[needed[0].key];
      return from && radiusPoint ? { kind: 'to-point', from, to: radiusPoint } : null;
    }
    const face = faceChoices.find((choice) => choice.face.ids.join('|') === radiusFace);
    return face ? { kind: radiusKind, refs: [...face.face.ids] } : null;
  };

  const add = () => {
    const radius = radiusOf();
    if (!radius || !filled || !distinct || !radiusReady) return;
    const body: NewBody | null =
      kind === 'sphere'
        ? { kind: 'sphere', center: anchors.center, radius }
        : kind === 'cylinder'
          ? { kind: 'cylinder', base: anchors.base, top: anchors.top, radius }
          : { kind: 'cone', base: anchors.base, apex: anchors.apex, radius };
    if (body) dispatch({ type: 'add-body', body });
  };

  return (
    <div className="derived-form">
      <Field label={tr("Новое тело")}>
        <Select
          value={kind}
          onChange={(next) => {
            setKind(next as SceneBody['kind']);
            setAnchors({});
          }}
          options={[
            { value: 'cylinder', label: tr("цилиндр") },
            { value: 'cone', label: tr("конус") },
            { value: 'sphere', label: tr("шар") },
          ]}
          ariaLabel={tr("Вид круглого тела")}
        />
      </Field>

      {needed.map((anchor) => (
        <Field key={anchor.key} label={anchor.label}>
          <Select
            value={anchors[anchor.key] ?? ''}
            onChange={(value) => setAnchors((prev) => ({ ...prev, [anchor.key]: value }))}
            options={pointOptions}
            ariaLabel={anchor.label}
          />
        </Field>
      ))}

      <Field label={tr("Радиус")}>
        <Select
          value={radiusKind}
          onChange={(value) => setRadiusKind(value as RadiusKind)}
          options={[
            { value: 'expr', label: tr("числом или выражением") },
            { value: 'to-point', label: tr("расстоянием до точки") },
            { value: 'face-incircle', label: tr("вписанной окружностью грани") },
            { value: 'face-circumcircle', label: tr("описанной окружностью грани") },
          ]}
          ariaLabel={tr("Способ задания радиуса")}
        />
      </Field>

      {radiusKind === 'expr' ? (
        <Field label={tr("Радиус тела")} error={radiusError} errorId={radiusErrorId}>
          <TextInput
            mono
            value={radiusExpr}
            invalid={radiusError !== null}
            onChange={setRadiusExpr}
            onEnter={add}
            ariaLabel={tr("Радиус тела")}
            ariaDescribedBy={radiusErrorId}
          />
        </Field>
      ) : radiusKind === 'to-point' ? (
        <Select
          value={radiusPoint}
          onChange={setRadiusPoint}
          options={pointOptions}
          ariaLabel={tr("Точка на поверхности")}
        />
      ) : (
        <Select
          value={radiusFace}
          onChange={setRadiusFace}
          options={[
            { value: '', label: tr("— выберите грань —") },
            ...faceChoices.map(({ face, support }) => ({
              value: face.ids.join('|'),
              label: `${faceName(scene, face.ids)} — ${support.supported ? support.label : ''}`,
            })),
          ]}
          ariaLabel={tr("Грань для радиуса")}
        />
      )}

      {filled && !distinct ? (
        <p className="hint hint--tight">{tr("Опорные точки тела должны быть разными.")}</p>
      ) : null}
      {radiusKind === 'to-point' && radiusPoint !== '' && radiusPoint === anchors[needed[0].key] ? (
        <p className="hint hint--tight">{tr("Точка радиуса не должна совпадать с его началом.")}</p>
      ) : null}

      {/* A disabled button stayed silent about what is missing: most often it is the radius face. */}
      {!filled || !distinct || !radiusReady ? (
        <p className="hint hint--tight">
          {!filled
            ? tr("Выберите опорные точки тела.")
            : !distinct
              ? tr("Опорные точки должны быть разными.")
              : radiusKind === 'expr'
                ? tr("Задайте радиус положительным числом или выражением.")
                : radiusKind === 'to-point'
                  ? tr("Выберите точку, до которой считается радиус.")
                  : tr("Выберите грань, окружность которой задаёт радиус.")}
        </p>
      ) : null}
      <AddSubmit><Button size="sm" variant="primary" disabled={!filled || !distinct || !radiusReady} onClick={add}>{tr("Построить тело")}</Button></AddSubmit>
    </div>
  );
}

/** What has to be asked of the user for each way of defining a point. */
const POINT_KIND_OPTIONS: { value: DerivedKind; label: string; group: string }[] = [
  { value: 'coords', label: tr("по координатам"), group: tr("Свободная точка") },
  { value: 'midpoint', label: tr("середина отрезка"), group: tr("На отрезке") },
  { value: 'ratio', label: tr("делит отрезок в отношении"), group: tr("На отрезке") },
  { value: 'polyhedron-center', label: tr("центр многогранника"), group: tr("Центры фигуры") },
  { value: 'face-center', label: tr("центр грани"), group: tr("Центры грани") },
  { value: 'face-incenter', label: tr("центр вписанной окружности грани"), group: tr("Центры грани") },
  { value: 'face-circumcenter', label: tr("центр описанной окружности грани"), group: tr("Центры грани") },
  { value: 'foot-plane', label: tr("проекция точки на плоскость грани"), group: tr("Проекции и симметрия") },
  { value: 'foot-line', label: tr("проекция точки на прямую"), group: tr("Проекции и симметрия") },
  { value: 'reflect-point', label: tr("симметрия относительно точки"), group: tr("Проекции и симметрия") },
  { value: 'reflect-plane', label: tr("симметрия относительно плоскости грани"), group: tr("Проекции и симметрия") },
  { value: 'rim-angle', label: tr("точка окружности основания под углом"), group: tr("Круглые тела") },
  { value: 'side-angle', label: tr("точка боковой поверхности под углом"), group: tr("Круглые тела") },
  { value: 'sphere-angle', label: tr("точка шара по широте и долготе"), group: tr("Круглые тела") },
];

/**
 * A new point: the way of defining it and exactly the fields that this way requires.
 *
 * The projection onto a plane and onto a line, and the symmetry about a point and about a plane,
 * are computed exactly and without roots — they are ratios of scalar products — so the foot of an
 * altitude, the point where an inscribed ball touches a face and the diametrically opposite
 * point become constructions just like the midpoint of a segment, not numbers typed by hand.
 */
function DerivedPointForm({
  scene,
  resolved,
  faces,
  scale,
  dispatch,
}: {
  scene: Scene;
  resolved: ResolvedScene;
  faces: readonly FigureFace[];
  scale: MeasureScale;
  dispatch: (action: Action) => void;
}): ReactNode {
  const [kind, setKind] = useState<DerivedKind>('midpoint');
  const [first, setFirst] = useState('');
  const [second, setSecond] = useState('');
  const [source, setSource] = useState('');
  const [faceKey, setFaceKey] = useState('');
  const [bodyId, setBodyId] = useState('');
  const [cap, setCap] = useState<'base' | 'top'>('base');
  const [angle, setAngle] = useState('0');
  const [latitude, setLatitude] = useState('0');
  const [share, setShare] = useState('1/2');
  const [m, setM] = useState('1');
  const [n, setN] = useState('1');
  const [coords, setCoords] = useState({ x: '0', y: '0', z: '0' });

  const options = useMemo(
    () => [{ value: '', label: tr("— точка —") }, ...scene.points.map((p) => ({ value: p.id, label: displayName(p.name) }))],
    [scene.points],
  );
  // Offer only solids that own the selected surface: a sphere has neither a cap nor a
  // lateral surface, while latitude and longitude belong only to a sphere.
  const bodyOptions = useMemo(
    () => scene.bodies
      .filter((body) => (kind === 'sphere-angle' ? body.kind === 'sphere' : body.kind !== 'sphere'))
      .map((body) => ({ value: body.id, label: describeBody(scene, body) })),
    [kind, scene],
  );
  const chosenBody = scene.bodies.find((body) => body.id === bodyId
    && (kind === 'sphere-angle' ? body.kind === 'sphere' : body.kind !== 'sphere'));

  const needsCoords = kind === 'coords';
  const needsPolyhedronCenter = kind === 'polyhedron-center';
  const needsEnds = kind === 'midpoint' || kind === 'ratio' || kind === 'foot-line';
  const needsRatio = kind === 'ratio';
  const needsSource = kind === 'foot-plane' || kind === 'reflect-plane' || kind === 'foot-line' || kind === 'reflect-point';
  const needsCenter = kind === 'reflect-point';
  const needsPlane = kind === 'foot-plane' || kind === 'reflect-plane';
  const needsRim = kind === 'rim-angle';
  const needsSide = kind === 'side-angle';
  const needsSphereAngle = kind === 'sphere-angle';
  const needsBody = needsRim || needsSide || needsSphereAngle;

  const coordsValid = (['x', 'y', 'z'] as const).every((axis) => tryParseExact(coords[axis]).ok);
  const centerRefs = scene.points.filter((point) => point.role === 'vertex').map((point) => point.id);
  const centerPositions = centerRefs.map((id) => resolved.byId.get(id)?.position ?? null);
  const polyhedronCenter = centerPositions.some((position) => position === null)
    ? { supported: false as const, reason: tr("Сначала исправьте координаты вершин.") }
    : recognizePolyhedronCenter(centerPositions as V3[]);
  const centerDef: PointDef | null = polyhedronCenter.supported
    ? { kind: 'polyhedron-center', refs: centerRefs, definition: polyhedronCenter.definition }
    : null;
  // A face has a centre only sometimes, but a plane — always: the list depends on the way.
  const faceChoices = useMemo(
    () => (isFaceKind(kind) ? faces.map((face) => ({ face, support: faceSupport(kind, face.positions) })) : []),
    [faces, kind],
  );
  const supportedFaces = faceChoices.filter((choice) => choice.support.supported);
  const planeFaces = needsPlane ? faces : supportedFaces.map((choice) => choice.face);
  const selectedFace = planeFaces.find((face) => face.ids.join('|') === faceKey);
  const mResult = kind === 'ratio' ? parseRatioPart(m) : null;
  const nResult = kind === 'ratio' ? parseRatioPart(n) : null;
  const bothZero = mResult?.ok && nResult?.ok && ratSign(mResult.value) === 0 && ratSign(nResult.value) === 0;
  const ratioError = mResult && !mResult.ok ? mResult.error : nResult && !nResult.ok ? nResult.error : bothZero ? tr("Обе части отношения не могут быть нулём одновременно") : null;
  // Angles are signed exact multiples of 15°. Height shares remain non-negative ratios.
  const angleResult = needsBody ? parseAnglePart(angle) : null;
  const latitudeResult = needsSphereAngle ? parseAnglePart(latitude) : null;
  const shareResult = needsSide ? parseRatioPart(share) : null;
  const latitudeOutside = latitudeResult?.ok
    && (ratCmp(latitudeResult.value, rat(-90n)) < 0 || ratCmp(latitudeResult.value, rat(90n)) > 0);
  const shareOutside = shareResult?.ok && ratCmp(shareResult.value, rat(1n)) > 0;
  const bodyError = angleResult && !angleResult.ok
    ? angleResult.error
    : latitudeResult && !latitudeResult.ok
      ? latitudeResult.error
      : latitudeOutside
        ? tr("Широта должна быть от −90° до 90°")
        : shareResult && !shareResult.ok
          ? shareResult.error
          : shareOutside
            ? tr("Доля высоты должна быть от 0 до 1")
            : null;
  const bodyReady = chosenBody !== undefined
    && (angleResult === null || angleResult.ok)
    && (latitudeResult === null || latitudeResult.ok)
    && (shareResult === null || shareResult.ok)
    && !latitudeOutside
    && !shareOutside;
  const endpointsValid = first !== '' && second !== '' && first !== second;
  /** Whether the form has been filled in far enough to state a definition at all. */
  const ready = needsPolyhedronCenter
    ? centerDef !== null
    : needsCoords
    ? coordsValid
    : isFaceKind(kind)
      ? selectedFace !== undefined
      : needsBody
        ? bodyReady
        : needsCenter
          ? source !== '' && first !== '' && source !== first
          : needsPlane
            ? source !== '' && selectedFace !== undefined
            : kind === 'foot-line'
              ? source !== '' && endpointsValid
              : kind === 'ratio'
                ? endpointsValid && ratioError === null
                : endpointsValid;

  /**
   * The definition the filled-in form stands for, or null while it stands for none.
   *
   * The form asks it before the click as well as at it: a construction the scene already
   * holds is our own point, and offering to build it a second time only to answer with a
   * refusal is worse than saying so where the button is. The centre of the figure has said
   * it that way from the start; `sameDefinition` (`src/model/scene.ts`) recognizes the rest.
   */
  function pendingDefinition(): PointDef | null {
    let def: PointDef;
    if (kind === 'polyhedron-center') {
      if (!centerDef) return null;
      def = centerDef;
    } else if (kind === 'coords') def = { kind: 'coords', x: coords.x, y: coords.y, z: coords.z };
    else if (kind === 'midpoint') def = { kind: 'midpoint', a: first, b: second };
    else if (kind === 'ratio') def = { kind: 'ratio', a: first, b: second, m, n };
    else if (kind === 'reflect-point') def = { kind: 'reflect-point', point: source, center: first };
    else if (kind === 'foot-line') def = { kind: 'foot-line', point: source, a: first, b: second };
    else if (kind === 'rim-angle') {
      if (!chosenBody) return null;
      // A cone has no upper base — the choice is simply not offered.
      def = { kind: 'rim-angle', bodyId, cap: chosenBody.kind === 'cylinder' ? cap : 'base', angle };
    } else if (kind === 'side-angle') {
      if (!chosenBody) return null;
      def = { kind: 'side-angle', bodyId, angle, t: share };
    } else if (kind === 'sphere-angle') {
      if (!chosenBody) return null;
      def = { kind: 'sphere-angle', bodyId, latitude, longitude: angle };
    } else if (!selectedFace) return null;
    else if (needsPlane) {
      def = { kind: kind === 'foot-plane' ? 'foot-plane' : 'reflect-plane', point: source, refs: faceRefsForDisplay(scene, selectedFace.ids) };
    } else if (kind === 'face-center') {
      const support = recognizeFaceCenter(selectedFace.positions);
      if (!support.supported) return null;
      def = { kind: 'face-center', refs: faceRefsForDisplay(scene, selectedFace.ids), definition: support.definition };
    } else {
      def = { kind, refs: faceRefsForDisplay(scene, selectedFace.ids) };
    }
    return def;
  }

  const pendingDef = ready ? pendingDefinition() : null;
  const alreadyBuilt = pendingDef ? findPointByDefinition(scene, pendingDef) : null;
  const canAdd = ready && alreadyBuilt === null;

  const add = () => {
    if (!pendingDef) return;
    dispatch({ type: 'add-derived-point', def: pendingDef });
    setFirst('');
    setSecond('');
    setSource('');
    setFaceKey('');
    setCoords({ x: '0', y: '0', z: '0' });
  };

  const faceOptionLabel = (face: FigureFace): string => {
    const name = faceName(scene, face.ids);
    if (!isFaceKind(kind)) return name;
    const support = faceChoices.find((choice) => choice.face === face)?.support;
    return support?.supported ? `${name} — ${support.label}` : name;
  };

  return (
    <div className="derived-form">
      <Field label={tr("Новая точка")}>
        <Select
          value={kind}
          onChange={(next) => {
            // A face that has a centre need not have an incircle, so the chosen face
            // does not carry over: leaving it would offer a face the new kind refuses.
            setKind(next);
            setFaceKey('');
          }}
          options={POINT_KIND_OPTIONS}
          ariaLabel={tr("Способ задания точки")}
        />
      </Field>

      {needsCoords ? (
        <div className="derived-form__row">
          {(['x', 'y', 'z'] as const).map((axis) => (
            <TextInput
              key={axis}
              mono
              width="5.4em"
              value={coords[axis]}
              invalid={!tryParseExact(coords[axis]).ok}
              onChange={(value) => setCoords((prev) => ({ ...prev, [axis]: value }))}
              onEnter={() => canAdd && add()}
              placeholder={measuredLabel(axis, scale)}
              ariaLabel={tr("Координата {{0}} новой точки", [measuredLabel(axis, scale)])}
            />
          ))}
        </div>
      ) : null}

      {needsPolyhedronCenter && !alreadyBuilt ? (
        <p className="hint hint--tight">
          {polyhedronCenter.supported ? polyhedronCenter.label : polyhedronCenter.reason}
        </p>
      ) : null}

      {needsSource ? (
        <Field label={needsCenter ? tr("Точка, которую отражаем") : tr("Точка, которую проецируем")}>
          <Select value={source} onChange={setSource} options={options} ariaLabel={tr("Исходная точка")} />
        </Field>
      ) : null}

      {needsCenter ? (
        <Field label={tr("Центр симметрии")}>
          <Select value={first} onChange={setFirst} options={options} ariaLabel={tr("Центр симметрии")} />
        </Field>
      ) : null}

      {needsEnds ? (
        <div className="derived-form__row">
          <Select value={first} onChange={setFirst} options={options} ariaLabel={tr("Первая точка")} />
          <Select value={second} onChange={setSecond} options={options} ariaLabel={tr("Вторая точка")} />
        </div>
      ) : null}

      {isFaceKind(kind) || needsPlane ? (
        <>
          <Select
            value={faceKey}
            onChange={setFaceKey}
            options={[
              { value: '', label: tr("— выберите грань —") },
              ...planeFaces.map((face) => ({ value: face.ids.join('|'), label: faceOptionLabel(face) })),
            ]}
            ariaLabel={needsPlane ? tr("Грань плоскости") : tr("Грань для центра")}
          />
          {faceChoices.filter((choice) => !choice.support.supported).map(({ face, support }) => (
            <p className="hint hint--tight" key={face.ids.join('|')}>
              {faceName(scene, face.ids)}: {support.supported ? '' : support.reason}
            </p>
          ))}
        </>
      ) : null}

      {needsBody ? (
        <>
          <Field label={tr("Тело")}>
            <Select
              value={bodyId}
              onChange={setBodyId}
              options={[{ value: '', label: tr("— тело —") }, ...bodyOptions]}
              ariaLabel={tr("Круглое тело")}
            />
          </Field>
          {needsRim && chosenBody?.kind === 'cylinder' ? (
            <Segmented
              value={cap}
              onChange={setCap}
              ariaLabel={tr("Какое основание")}
              options={[{ value: 'base', label: tr("Нижнее") }, { value: 'top', label: tr("Верхнее") }]}
            />
          ) : null}
          {needsSphereAngle ? (
            <Field label={tr("Широта, °")}>
              <TextInput
                mono
                width="5em"
                value={latitude}
                invalid={latitudeResult !== null && (!latitudeResult.ok || Boolean(latitudeOutside))}
                onChange={setLatitude}
                onEnter={() => canAdd && add()}
                ariaLabel={tr("Широта на шаре")}
              />
            </Field>
          ) : null}
          <Field label={needsSphereAngle ? tr("Долгота, °") : tr("Угол, °")}>
            <TextInput
              mono
              width="5em"
              value={angle}
              invalid={angleResult !== null && !angleResult.ok}
              onChange={setAngle}
              onEnter={() => canAdd && add()}
              ariaLabel={needsSphereAngle
                ? tr("Долгота на шаре")
                : needsSide ? tr("Угол вокруг оси тела") : tr("Угол на окружности основания")}
            />
          </Field>
          {needsSide ? (
            <Field label={tr("Доля высоты от основания")}>
              <TextInput
                mono
                width="5em"
                value={share}
                invalid={shareResult !== null && (!shareResult.ok || Boolean(shareOutside))}
                onChange={setShare}
                onEnter={() => canAdd && add()}
                ariaLabel={tr("Доля высоты")}
              />
            </Field>
          ) : null}
          <p className="hint hint--tight">
            {needsSphereAngle
              ? tr("Площадка поддерживает широту и долготу, кратные 15°. Широта 0° — экватор, ±90° — полюс; долгота считается от оси Ox.")
              : needsSide
                ? tr("Площадка поддерживает углы, кратные 15°. Доля 1/3 ставит точку, делящую образующую 1 : 2 от основания.")
                : tr("Площадка поддерживает углы, кратные 15°. 0° — та же точка, которую ставит кнопка «точка на окружности основания» в инспекторе тела, 180° — противоположная ей.")}
          </p>
          {bodyError ? <p className="hint hint--tight">{bodyError}</p> : null}
          {bodyOptions.length === 0 ? (
            <p className="hint hint--tight">
              {needsSphereAngle
                ? tr("В сцене нет шара: широта и долгота есть только у него.")
                : tr("В сцене нет цилиндра или конуса: у шара нет ни основания, ни боковой поверхности.")}
            </p>
          ) : null}
        </>
      ) : null}

      {needsRatio ? (
        <>
          <div className="derived-form__row derived-form__row--ratio">
            <span className="hint hint--tight">{tr("отношение от первой точки")}</span>
            <TextInput
              mono
              value={m}
              onChange={setM}
              width="3.2em"
              invalid={mResult ? !mResult.ok : false}
              ariaLabel={tr("Первая часть отношения")}
            />
            <span aria-hidden="true">:</span>
            <TextInput
              mono
              value={n}
              onChange={setN}
              width="3.2em"
              invalid={nResult ? !nResult.ok : false}
              ariaLabel={tr("Вторая часть отношения")}
            />
          </div>
          {ratioError ? <p className="hint hint--tight">{ratioError}</p> : null}
        </>
      ) : null}

      {/* The construction is named by its own name: a figure has one centre, and that is how it was
          spoken of from the start, while the other kinds used to answer «Здесь уже есть точка N»
          (There is already a point N here) — as of someone else's obstacle in the place where
          one meant to build. */}
      {alreadyBuilt ? (
        <p className="hint hint--tight">
          {needsPolyhedronCenter
            ? tr("Центр уже построен: {{0}}.", [displayName(alreadyBuilt.name)])
            : tr("Эта точка уже построена: {{0}}.", [displayName(alreadyBuilt.name)])}
        </p>
      ) : null}

      <AddSubmit><Button size="sm" variant="primary" onClick={add} disabled={!canAdd}>{tr("Добавить точку")}</Button></AddSubmit>
    </div>
  );
}
