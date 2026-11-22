import { tr } from '../../i18n/messages';
/** The inspector of a section, with the parallel-shift control. */

import { type ReactNode, useEffect, useId, useMemo, useRef, useState } from 'react';
import type { Rat } from '../../math/rational';
import type { ResolvedSection } from '../../model/sections';
import { sectionShifted, taskFieldOfSection } from '../../app/sectionConstructions';
import { planSectionShift } from '../../app/sectionShift';
import { isLevelSection } from '../../app/liquidLevel';
import { appearsAtStep } from '../../app/visibility';
import { shareText } from '../../model/definitions';
import { sectionPlaneRef } from '../../model/sceneObjects';
import { coordinatePlaneOf } from '../../model/planeRef';
import { describePlane, describeSection, sectionBodyOf, sectionPlaneName } from '../../model/sceneWording';
import type { FigureFace } from '../../model/figure';
import { sectionMeasures } from '../../model/measures';
import { SPACE_TARGET, type ResolvedScene, type Scene, type SceneBody, type SceneSection } from '../../model/types';
import type { Action } from '../../app/store';
import type { MeasureScale } from '../../math/dimension';
import { Button, Callout, Field, TextInput } from '../atoms';
import { planeEquation } from '../../model/relations';
import type { SceneObjectSelection } from '../../app/selection';
import { ObjectStyleEditor } from './ObjectStyleEditor';
import type { InspectorContext } from './inspectorContext';
import { SectionExploration } from './SectionExploration';

/**
 * What a section is, in the words its definition gives it.
 *
 * The plane is named by the letters it was built from; a moved plane is named as parallel
 * to them — «плоскостью ∥ BDA₁» — because it no longer passes through those points
 * (D-013). The sign keeps the sentence the same length, so the control right under it does
 * not move while the plane does.
 */
function sectionDefinitionText(scene: Scene, section: SceneSection, resolved: ResolvedSection | undefined): string {
  const of = section.target && section.target !== SPACE_TARGET ? `${sectionBodyOf(bodyKindOf(scene, section.target))} ` : '';
  const parallel = sectionShifted(section) ? '∥ ' : '';
  const letters = sectionPlaneName(scene, section);
  const geometry = resolved?.geometry;
  const shape =
    geometry?.kind === 'circle'
      ? tr('Круг')
      : geometry?.kind === 'conic'
        ? geometry.curve === 'ellipse'
          ? // The platform knows whether the ellipse lies whole inside a cylinder (its area is then exact) or is cut by a base.
            geometry.area
            ? tr('Эллипс')
            : tr('Эллипс или его часть')
          : geometry.curve === 'parabola'
            ? tr('Парабола')
            : tr('Гипербола')
        : tr('Многоугольник');
  // The plane of a liquid level is set by a height; the base it is parallel to only names the direction.
  if (sectionShifted(section) && isLevelSection(scene, section)) {
    return tr('Уровень жидкости: сечение {{0}}плоскостью, параллельной {{1}}. {{2}} строится заново при каждом изменении фигуры.', [
      of,
      letters,
      shape,
    ]);
  }
  // A plane given by parallelism is read the way the teacher said it: «через K и L ∥ SC».
  if (section.form !== undefined && !section.target && !sectionShifted(section)) {
    const phrase = describePlane(scene, sectionPlaneRef(section), 'phrase');
    return tr('Секущая плоскость: {{0}}. {{1}} строится заново при каждом изменении фигуры.', [phrase, shape]);
  }
  // A curve is not rebuilt in pieces: it is the true curve of the plane and the body, and the note below says which part of it is cut.
  if (geometry?.kind === 'conic') return tr('Сечение {{0}}плоскостью {{1}}{{2}}. {{3}}.', [of, parallel, letters, shape]);
  return tr('Сечение {{0}}плоскостью {{1}}{{2}}. {{3}} строится заново при каждом изменении фигуры.', [of, parallel, letters, shape]);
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
export function SectionShiftControl({
  scene,
  resolved,
  faces,
  section,
  cut,
  scale,
  dispatch,
  openAtStart = false,
  allowExploration,
}: {
  scene: Scene;
  resolved: ResolvedScene;
  faces: readonly FigureFace[];
  section: SceneSection;
  cut: ResolvedSection | undefined;
  scale: MeasureScale;
  dispatch: (action: Action) => void;
  /** The water of a liquid level shows the control at once: it is the way to move the level. */
  openAtStart?: boolean;
  allowExploration: boolean;
}): ReactNode {
  const legendId = useId();
  const controlsId = useId();
  const [expanded, setExpanded] = useState(() => openAtStart || sectionShifted(section));
  const [exploring, setExploring] = useState(false);
  const plan = useMemo(() => planSectionShift(scene, resolved, faces, section, scale), [scene, resolved, faces, section, scale]);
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

  if (!plan.offered && !plan.shifted && !cut?.geometry) return null;
  const move = (share: string, withGesture: boolean): void => {
    if (withGesture && gesture.current.key === '') nextGesture();
    dispatch({
      type: 'set-section-shift',
      id: section.id,
      shift: share,
      ...(withGesture ? { gesture: gesture.current.key } : {}),
    });
  };
  const shareOf = (value: Rat | null): string => (value ? (shareText(value) ?? '0') : '0');

  const status = plan.offered ? (
    <div className="section-shift__status">
      <span className="hint hint--tight" data-testid="section-shift-distance">
        {plan.distance
          ? tr('На {{0}} от плоскости {{1}}', [plan.distance, plan.planeName])
          : tr('Исходное положение: плоскость {{0}}', [plan.planeName])}
      </span>
      <Button
        ariaLabel={tr('Вернуть плоскость на место')}
        title={tr('Вернуть плоскость {{0}}', [plan.planeName])}
        disabled={!plan.shifted}
        onClick={() => move('0', false)}
      >
        {tr('Вернуть')}
      </Button>
    </div>
  ) : (
    <div className="section-shift__status">
      <span className="hint hint--tight" data-testid="section-shift-refusal">
        {plan.reason}
      </span>
      {plan.shifted ? (
        <Button ariaLabel={tr('Вернуть плоскость на место')} onClick={() => move('0', false)}>
          {tr('Вернуть')}
        </Button>
      ) : null}
    </div>
  );

  return (
    <div className="segment-inspector__fieldset section-shift" data-testid="section-shift">
      <Button variant="ghost" className="btn--row" ariaExpanded={expanded} ariaControls={controlsId} onClick={() => setExpanded(!expanded)}>
        <span id={legendId}>{tr('Параллельный перенос')}</span>
      </Button>
      <div id={controlsId} className="section-shift__content" hidden={!expanded}>
        {expanded ? (
          <>
            {plan.offered ? (
              <div className="section-shift__controls">
                <Button
                  ariaLabel={tr('Перенести плоскость на шаг назад')}
                  title={tr('На шаг назад')}
                  disabled={plan.lower === null}
                  onClick={() => {
                    if (plan.lower) move(shareOf(plan.lower), false);
                  }}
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
                  aria-valuetext={
                    plan.distance
                      ? tr('на {{0}} от плоскости {{1}}', [plan.distance, plan.planeName])
                      : tr('плоскость {{0}}', [plan.planeName])
                  }
                  onFocus={() => {
                    if (!gesture.current.pointer) nextGesture();
                  }}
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
                  ariaLabel={tr('Перенести плоскость на шаг вперёд')}
                  title={tr('На шаг вперёд')}
                  disabled={plan.higher === null}
                  onClick={() => {
                    if (plan.higher) move(shareOf(plan.higher), false);
                  }}
                >
                  +
                </Button>
              </div>
            ) : null}
            {status}
            {plan.offered && allowExploration ? (
              <>
                <Button variant="ghost" className="btn--row" ariaExpanded={exploring} onClick={() => setExploring(!exploring)}>
                  {tr('Измерения при движении')}
                </Button>
                {exploring ? (
                  <SectionExploration
                    scene={scene}
                    resolved={resolved}
                    faces={faces}
                    section={section}
                    cut={cut}
                    scale={scale}
                    share={plan.share}
                    reversed={plan.reversed}
                  />
                ) : null}
              </>
            ) : null}
          </>
        ) : null}
      </div>
      {/* A teacher may fold the controls after moving the plane; the displacement and
          its recovery stay visible without changing the remembered disclosure state. */}
      {!expanded && plan.shifted ? status : null}
    </div>
  );
}

/** What kind of body the section cuts — for the row «сечение цилиндра плоскостью MNK». */
function bodyKindOf(scene: Scene, bodyId: string): SceneBody['kind'] {
  return scene.bodies.find((body) => body.id === bodyId)?.kind ?? 'cylinder';
}

export function inspectSection(ctx: InspectorContext, selection: Extract<SceneObjectSelection, { kind: 'section' }>): ReactNode {
  const { props, scene, main, furtherActions, appearance, removals, title, shell, unavailable } = ctx;
  const { state, dispatch } = props;
  const section = scene.sections.find((candidate) => candidate.id === selection.id);
  const resolved = props.sections.find((candidate) => candidate.id === selection.id);
  if (!section) return unavailable;
  if (section.target === SPACE_TARGET) {
    // An authored equation states the plane's givens. An equation calculated from another
    // construction waits behind the measure reveal (D-059).
    const window = resolved?.geometry?.kind === 'window' ? resolved.geometry : null;
    const authoredEquation = section.form === 'equation' && window ? planeEquation(window.plane, state.scale, 'constant').value : null;
    return shell(
      title,
      <>
        {coordinatePlaneOf(sectionPlaneRef(section)) === null ? (
          <>
            <p className="definition-card">
              {tr('Плоскость {{0}}: {{1}}', [
                section.name ?? '',
                authoredEquation ?? describePlane(scene, sectionPlaneRef(section), 'phrase'),
              ])}
            </p>
            <Field label={tr('Буква')}>
              <TextInput
                value={section.name ?? ''}
                onChange={(name) => dispatch({ type: 'rename-plane', id: section.id, name })}
                ariaLabel={tr('Буква плоскости {{0}}', [section.name ?? ''])}
              />
            </Field>
          </>
        ) : (
          // A coordinate plane is Oxy, Oyz or Ozx: it has no letter to change.
          <p className="definition-card">{tr('Плоскость {{0}}', [describePlane(scene, sectionPlaneRef(section), 'phrase')])}</p>
        )}
        {resolved?.error ? <Callout kind="error">{resolved.error}</Callout> : null}
        {main}
        {furtherActions}
        {appearance(
          <ObjectStyleEditor
            current={section.color ?? 'default'}
            label={describeSection(scene, section)}
            onColor={(color) => dispatch({ type: 'set-section-color', id: section.id, color })}
          />,
        )}
        {removals}
      </>,
      window && authoredEquation === null ? [planeEquation(window.plane, state.scale)] : [],
      true,
    );
  }
  const taskField = taskFieldOfSection(scene, state.taskKind, state.slots, section.id);
  // The heading already says «Сечение MNK»; the line below it names the plane instead,
  // because that — and not the polygon — is what the document holds (D-092).
  return shell(
    title,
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
        cut={resolved}
        allowExploration={!section.hidden && appearsAtStep(state, { kind: 'section', id: section.id }) === null}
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
        <p className="hint hint--tight" data-testid="section-task-field">
          {tr('Задача спрашивает про эту плоскость: поле «{{0}}».', [taskField.label])}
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
      {resolved?.geometry?.kind === 'polygon' && resolved.geometry.coincidesWithFace ? (
        <Callout kind="info">{tr('Секущая плоскость совпадает с плоскостью грани: сечение — сама эта грань.')}</Callout>
      ) : resolved?.geometry && resolved.geometry.kind !== 'window' && resolved.geometry.note ? (
        <Callout kind="info">{resolved.geometry.note}</Callout>
      ) : null}
      {/* An oblique conic is drawn as its true curve and measured only where the field can carry it; the net shows nothing of it. */}
      {resolved?.geometry?.kind === 'conic' ? (
        <Callout kind="info">
          {resolved.geometry.area
            ? tr('На развёртке это сечение не показано.')
            : tr(
                'Площадь этого сечения площадка не вычисляет: точную площадь она находит только у эллипса, целиком лежащего в цилиндре. На развёртке это сечение не показано.',
              )}
        </Callout>
      ) : null}
      {main}
      {furtherActions}
      {appearance(
        <ObjectStyleEditor
          current={section.color ?? 'default'}
          label={describeSection(scene, section)}
          onColor={(color) => dispatch({ type: 'set-section-color', id: section.id, color })}
        />,
      )}
      {removals}
    </>,
    resolved?.geometry ? sectionMeasures(resolved.geometry, state.scale) : [],
    true,
  );
}
