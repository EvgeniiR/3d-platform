import { tr } from '../../i18n/messages';
import { selectedPolyhedronFace } from '../../app/polyhedronFaces';
import { CoplanarFaceChoices, PolyhedronFaceChoices } from './FaceChoices';
/** The inspectors of a face, a circle, a polyhedron on points and a round body. */

import type { ReactNode } from 'react';
import { faceName, faceRefsForDisplay } from '../../model/sceneNames';
import { canonicalFaceKey } from '../../model/sceneObjects';
import { bodyWord, describeBody, describeCircle } from '../../model/sceneWording';
import { bodyMeasures, circleMeasures, eulerMeasures, faceMeasures } from '../../model/measures';
import { relationRows } from '../../model/similarityMeasures';
import { bodyColor, polyhedronColor } from '../../scene/palette';
import { polyhedronTitle } from '../../app/polyhedronConstructions';
import { pyramidBaseNotice } from '../../app/pyramidActions';
import { Callout } from '../atoms';
import type { SceneObjectSelection } from '../../app/selection';
import { ObjectStyleEditor } from './ObjectStyleEditor';
import type { InspectorContext } from './inspectorContext';
import { MeasureReveal } from './panelParts';
import { SectionShiftControl } from './SectionInspector';
import { appearsAtStep } from '../../app/visibility';
import { levelSectionOf } from '../../app/liquidLevel';

/** The slider that moves the level, on the water itself: the section it stands on is not the object the teacher selected. */
function levelControl(ctx: InspectorContext, host: { kind: 'body' | 'polyhedron'; id: string }): ReactNode {
  const { props, scene } = ctx;
  const section = levelSectionOf(scene, host);
  if (!section) return null;
  return (
    <SectionShiftControl
      scene={scene}
      resolved={props.resolved}
      faces={props.faces}
      section={section}
      cut={props.sections.find((candidate) => candidate.id === section.id)}
      scale={props.state.scale}
      dispatch={props.dispatch}
      openAtStart
      allowExploration={
        !section.hidden &&
        appearsAtStep(props.state, host) === null &&
        appearsAtStep(props.state, { kind: 'section', id: section.id }) === null
      }
    />
  );
}

export function inspectFace(ctx: InspectorContext, selection: Extract<SceneObjectSelection, { kind: 'face' }>): ReactNode {
  const { props, scene, main, furtherActions, appearance, removals, title, shell, unavailable } = ctx;
  const { state, dispatch } = props;
  const face = props.faces.find((candidate) => [...candidate.ids].sort().join('|') === [...selection.ids].sort().join('|'));
  if (!face) return unavailable;
  const key = canonicalFaceKey(face.ids);
  const painted = scene.faceStyles.find((style) => style.key === key);
  return shell(
    title,
    <>
      {main}
      {/* The fill is the face's styling, like the colour of an edge: the face itself still comes
            from the hull (D-030). «Обычный» (Normal) removes the fill and restores the general
            fill; the «Заливка поверхностей» (Fill surfaces) switch removes that too — there is
            nothing to paint when the drawing has no surface. */}
      {furtherActions}
      <CoplanarFaceChoices props={props} face={face} selection={selection} />
      {appearance(
        <ObjectStyleEditor
          current={painted?.color ?? 'default'}
          label={tr('грань {{0}}', [faceName(scene, face.ids)])}
          onColor={(color) =>
            dispatch({
              type: 'set-face-color',
              key,
              color: color === 'default' ? null : color,
            })
          }
        />,
      )}
      {removals}
    </>,
    faceMeasures(face.positions, state.scale),
  );
}

export function inspectPolyhedronFace(
  ctx: InspectorContext,
  selection: Extract<SceneObjectSelection, { kind: 'polyhedron-face' }>,
): ReactNode {
  const { props, scene, title, shell, unavailable, main, furtherActions } = ctx;
  const face = selectedPolyhedronFace(scene, selection, props.polyhedra);
  if (!face) return unavailable;
  const measurements = faceMeasures(face.positions, props.state.scale);
  return shell(
    title,
    <>
      <p className="definition-card">
        {tr('Вершины: {{0}}', [
          faceRefsForDisplay(scene, face.ids)
            .map((id) => ctx.nameOf(id))
            .join(', '),
        ])}
      </p>
      {main}
      <MeasureReveal measurements={measurements} />
      {furtherActions}
      <CoplanarFaceChoices props={props} face={face} selection={selection} />
    </>,
    measurements,
  );
}

export function inspectCircle(ctx: InspectorContext, selection: Extract<SceneObjectSelection, { kind: 'circle' }>): ReactNode {
  const { props, scene, main, furtherActions, appearance, removals, title, shell, unavailable } = ctx;
  const { state, dispatch } = props;
  const circle = scene.circles.find((candidate) => candidate.id === selection.id);
  const resolved = props.circles.find((candidate) => candidate.id === selection.id);
  if (!circle) return unavailable;
  // The circle's name is already the inspector heading; repeating it on the next line
  // would be the same sentence written twice.
  return shell(
    title,
    <>
      {resolved?.error ? <Callout kind="error">{resolved.error}</Callout> : null}
      {main}
      {/* Thickness is an action, like the midpoint of an edge: one press with a
            visible result. Only the palette stays here. */}
      {furtherActions}
      {appearance(
        <ObjectStyleEditor
          current={circle.color ?? 'default'}
          label={describeCircle(scene, circle)}
          onColor={(color) => dispatch({ type: 'set-circle-color', id: circle.id, color })}
        />,
      )}
      {removals}
    </>,
    resolved?.geometry ? circleMeasures(resolved.geometry.radiusSq, state.scale) : [],
  );
}

export function inspectPolyhedron(ctx: InspectorContext, selection: Extract<SceneObjectSelection, { kind: 'polyhedron' }>): ReactNode {
  const { props, scene, main, furtherActions, appearance, removals, title, shell, unavailable } = ctx;
  const { dispatch } = props;
  const polyhedron = scene.polyhedra.find((candidate) => candidate.id === selection.id);
  const found = props.polyhedra.find((candidate) => candidate.id === selection.id);
  if (!polyhedron) return unavailable;
  const baseNotice = found ? pyramidBaseNotice(scene, polyhedron, found) : null;
  // The heading names the polyhedron by its kind and its points (the water by its name); it is drawn and measured, never cut (D-001).
  return shell(
    title,
    <>
      {levelControl(ctx, { kind: 'polyhedron', id: selection.id })}
      <PolyhedronFaceChoices props={props} id={selection.id} />
      {found?.error ? <Callout kind="error">{found.error}</Callout> : null}
      {baseNotice && (found?.pyramidBase === 'stale' ? <Callout kind="warning">{baseNotice}</Callout> : <p>{baseNotice}</p>)}
      {main}
      {furtherActions}
      {appearance(
        <ObjectStyleEditor
          current={polyhedron.color ?? 'default'}
          label={polyhedronTitle(scene, polyhedron, props.state).label}
          colorOf={polyhedronColor}
          onColor={(color) => dispatch({ type: 'set-polyhedron-color', id: polyhedron.id, color })}
        />,
      )}
      {removals}
    </>,
    found && found.error === null
      ? [
          ...eulerMeasures(found.faces.map((face) => face.positions)),
          ...relationRows(scene, { kind: 'polyhedron', id: selection.id }, props.state.scale),
        ]
      : [],
  );
}

export function inspectBody(ctx: InspectorContext, selection: Extract<SceneObjectSelection, { kind: 'body' }>): ReactNode {
  const { props, scene, main, furtherActions, appearance, removals, title, shell, unavailable } = ctx;
  const { state, dispatch } = props;
  const body = scene.bodies.find((candidate) => candidate.id === selection.id);
  const resolvedBody = props.bodies.find((candidate) => candidate.id === selection.id);
  if (!body) return unavailable;
  return shell(
    title,
    <>
      <strong>{describeBody(scene, body)}</strong>
      {levelControl(ctx, { kind: 'body', id: body.id })}
      {resolvedBody?.error ? <Callout kind="error">{resolvedBody.error}</Callout> : null}
      {main}
      {furtherActions}
      {appearance(
        <ObjectStyleEditor
          current={body.color ?? 'default'}
          label={bodyWord(body.kind)}
          colorOf={bodyColor}
          onColor={(color) => dispatch({ type: 'set-body-color', id: body.id, color })}
        />,
      )}
      {removals}
    </>,
    resolvedBody?.geometry
      ? [...bodyMeasures(resolvedBody.geometry, state.scale), ...relationRows(scene, { kind: 'body', id: body.id }, state.scale)]
      : [],
  );
}
