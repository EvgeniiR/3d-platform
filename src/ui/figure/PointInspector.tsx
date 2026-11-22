import { tr } from '../../i18n/messages';
import { trRich } from '../trRich';
/** The inspector of a point and the editor of its numeric parameters. */

import { capitalize, displayName } from '../../math/format';
import { type ReactNode, useId } from 'react';
import { tryParseExact } from '../../math/parse';
import { coordinateNoun } from '../../model/coordinateFrame';
import { heightShareInRange, latitudeInRange } from '../../model/bodySurface';
import { parseAnglePart, parseRatioPart } from '../../model/definitions';
import { faceEdges, lineNameForDisplay, pointName } from '../../model/sceneNames';
import { bodyAnchorIds } from '../../model/sceneObjects';
import { bodyWord, describeBody, describeDefinition, onLineEquationParts } from '../../model/sceneWording';
import { pointMeasures } from '../../model/measures';
import type { Scene, ScenePoint } from '../../model/types';
import type { Action } from '../../app/store';
import { measuredLabel, type MeasureScale } from '../../math/dimension';
import { Button, Callout, Field, TextInput } from '../atoms';
import type { SceneObjectSelection } from '../../app/selection';
import { continueLineActions, pointOffFace, unreachedLinePhrase, unreachedLines } from '../../app/lineReach';
import { SurfaceRouteDetails } from './SurfaceRouteDetails';
import { MeasurementList } from './panelParts';
import { ratioFieldsStatus } from './ratioFields';
import type { InspectorContext } from './inspectorContext';

export function inspectPoint(ctx: InspectorContext, selection: Extract<SceneObjectSelection, { kind: 'point' }>): ReactNode {
  const { props, scene, main, furtherActions, appearance, removals, title, shell, unavailable } = ctx;
  const { state, dispatch, onSelect } = props;
  const point = scene.points.find((candidate) => candidate.id === selection.id);
  if (!point) return unavailable;
  const resolved = props.resolved.byId.get(point.id);
  const routeDef = point.def.kind === 'surface-route-crossing' ? point.def : null;
  const routeStart = routeDef ? props.resolved.byId.get(routeDef.from)?.position : null;
  const routeEnd = routeDef ? props.resolved.byId.get(routeDef.to)?.position : null;
  const outside = pointOffFace(point.def, props.resolved);
  const beyondEnds = unreachedLines(scene, props.edges, props.resolved, point);
  // The bodies that rest on this point. A ball's centre stands in the middle of its outline,
  // and the most natural click on a ball goes to the point: from here there has to be a way
  // to the body.
  const anchored = scene.bodies.filter((body) => bodyAnchorIds(body).includes(point.id));
  return shell(
    title,
    <>
      <Field label={tr('Имя')}>
        {/* ASCII here for the same reason as in the vertex table: this box holds the
              stored name and is typed into. */}
        <TextInput
          value={point.name}
          onChange={(name) => dispatch({ type: 'rename-point', id: point.id, name })}
          ariaLabel={tr('Имя точки {{0}}', [point.name])}
        />
      </Field>
      <PointEditor point={point} scene={scene} scale={state.scale} dispatch={dispatch} />
      <MeasurementList measurements={resolved?.position ? pointMeasures(resolved.position, state.scale) : []} />
      {/* A point given by coordinates is described by the row above and the fields below; the
            one word «координаты» would only repeat them. */}
      {point.def.kind !== 'coords' || resolved?.error ? (
        <div className="definition-card">
          <strong>{describeDefinition(scene, props.edges, point.def, point.id)}</strong>
          {resolved?.error ? <span className="field-error">{resolved.error}</span> : null}
        </div>
      ) : null}
      {routeDef && routeStart && routeEnd && resolved?.position && resolved.surfaceRoute ? (
        <SurfaceRouteDetails
          id={point.id}
          def={routeDef}
          route={resolved.surfaceRoute}
          scene={scene}
          scale={state.scale}
          faces={props.faces}
          from={routeStart}
          at={resolved.position}
          to={routeEnd}
        />
      ) : null}
      {/* Dragging past the edge of the face is not allowed, but the input field accepts any
            number: we will not forbid it — the teacher may do it on purpose — but we must say so. */}
      {outside ? <Callout kind="warning">{tr('Точка вышла за край своей грани.')}</Callout> : null}
      {/* The line stops short of the point, so on the drawing the point stands alone. The
            construction is a legitimate one — both a trace point and a point on a
            continuation are built past an end — but it may not go unsaid: the drawing would
            otherwise tell less than the document does. */}
      {beyondEnds.map((line) => (
        <Callout key={`${line.a}|${line.b}`} kind="warning">
          {trRich('Точка вышла за пределы {{0}}. Продолжите прямую, чтобы она дошла до точки.', [unreachedLinePhrase(scene, line)])}
          {/* The control that does what the sentence says: the dashes live in «Оформление», folded away. */}
          <div className="overview-actions">
            <Button size="sm" onClick={() => continueLineActions(scene, props.edges, line).forEach((action) => dispatch(action))}>
              {tr('Продолжить прямую')}
            </Button>
          </div>
        </Callout>
      ))}
      {main}
      {furtherActions}
      {appearance()}
      {anchored.length > 0 ? (
        <div className="definition-card">
          <strong>{trRich('На этой точке держится: {{0}}', [anchored.map((body) => describeBody(scene, body)).join('; ')])}</strong>
          <div className="overview-actions">
            {anchored.map((body) => (
              <Button key={body.id} size="sm" onClick={() => onSelect({ kind: 'body', id: body.id })}>
                {trRich('Открыть {{0}}', [bodyWord(body.kind)])}
              </Button>
            ))}
          </div>
        </div>
      ) : null}
      {removals}
    </>,
  );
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
  const outsideRange =
    parsed.ok && (field === 't' ? !heightShareInRange(parsed.value) : field === 'latitude' && !latitudeInRange(parsed.value));
  return (
    <label className="point-list__param">
      <span aria-hidden="true">{label}</span>
      <TextInput
        mono
        width="4.6em"
        value={value}
        invalid={!parsed.ok || outsideRange}
        onChange={(next) => dispatch({ type: 'set-point-param', id: point.id, key: field, value: next })}
        ariaLabel={tr('{{0}} точки {{1}}', [label, displayName(point.name)])}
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
        {(['x', 'y', 'z'] as const).map((axis) => {
          const parsed = tryParseExact(def[axis]);
          return (
            <Field key={axis} label={measuredLabel(axis, scale)} error={parsed.ok ? null : parsed.error}>
              <TextInput
                mono
                width="4.6em"
                value={def[axis]}
                invalid={!tryParseExact(def[axis]).ok}
                onChange={(value) => dispatch({ type: 'set-point-coord', id: point.id, axis, value })}
                placeholder={measuredLabel(axis, scale)}
                ariaLabel={tr('{{0}} точки {{1}}', [measuredLabel(axis, scale), displayName(point.name)])}
              />
            </Field>
          );
        })}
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
            <span aria-hidden="true">{trRich('по {{0}}', [edge])}</span>
            <TextInput
              mono
              width="4.6em"
              value={def[key]}
              invalid={!tryParseExact(def[key]).ok}
              onChange={(value) => dispatch({ type: 'set-point-param', id: point.id, key, value })}
              ariaLabel={tr('Доля вдоль {{0}} для точки {{1}}', [edge, displayName(point.name)])}
            />
          </label>
        ))}
      </div>
    );
  }

  // A point on a coordinate axis has one number: its coordinate (the abscissa on Ox, ...).
  if (point.def.kind === 'on-line' && point.def.axis !== undefined) {
    const def = point.def;
    const label = measuredLabel(capitalize(coordinateNoun(def.axis)), scale);
    const parsed = tryParseExact(def.t);
    return (
      <div className="point-list__edit">
        <Field label={label} error={parsed.ok ? null : parsed.error}>
          <TextInput
            mono
            width="4.6em"
            value={def.t}
            invalid={!parsed.ok}
            onChange={(value) => dispatch({ type: 'set-point-param', id: point.id, key: 't', value })}
            placeholder={label}
            ariaLabel={tr('{{0}} точки {{1}}', [label, displayName(point.name)])}
          />
        </Field>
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
          {from}
          {subject} =
        </span>
        <TextInput
          mono
          width="4.2em"
          value={def.t}
          invalid={!tryParseExact(def.t).ok}
          onChange={(value) => dispatch({ type: 'set-point-param', id: point.id, key: 't', value })}
          ariaLabel={tr('Коэффициент вдоль {{0}} для точки {{1}}', [vector, displayName(point.name)])}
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
        <AngleField point={point} label={tr('угол, °')} field="angle" value={def.angle} dispatch={dispatch} />
        {def.kind === 'side-angle' ? (
          <AngleField point={point} label={tr('доля высоты')} field="t" value={def.t} dispatch={dispatch} />
        ) : null}
      </div>
    );
  }

  if (point.def.kind === 'sphere-angle') {
    const def = point.def;
    return (
      <div className="point-list__edit">
        <AngleField point={point} label={tr('широта, °')} field="latitude" value={def.latitude} dispatch={dispatch} />
        <AngleField point={point} label={tr('долгота, °')} field="longitude" value={def.longitude} dispatch={dispatch} />
      </div>
    );
  }

  if (point.def.kind === 'ratio') {
    const def = point.def;
    const { m, n, bothZero, sharedError } = ratioFieldsStatus(def.m, def.n);
    const mErrorId = `${ratioErrorId}-m`;
    const nErrorId = `${ratioErrorId}-n`;
    return (
      <div className="field">
        <div className="point-list__edit point-list__edit--ratio">
          <span className="hint hint--tight">
            {trRich('{{0}}, от {{1}}', [lineNameForDisplay(scene, def.a, def.b), pointName(scene, def.a)])}
          </span>
          <TextInput
            mono
            width="3.2em"
            value={def.m}
            invalid={!m.ok || bothZero}
            ariaDescribedBy={!m.ok ? mErrorId : bothZero ? ratioErrorId : undefined}
            onChange={(value) => dispatch({ type: 'set-point-param', id: point.id, key: 'm', value })}
            ariaLabel={tr('Первая часть отношения для точки {{0}}', [displayName(point.name)])}
          />
          <span aria-hidden="true">:</span>
          <TextInput
            mono
            width="3.2em"
            value={def.n}
            invalid={!n.ok || bothZero}
            ariaDescribedBy={!n.ok ? nErrorId : bothZero ? ratioErrorId : undefined}
            onChange={(value) => dispatch({ type: 'set-point-param', id: point.id, key: 'n', value })}
            ariaLabel={tr('Вторая часть отношения для точки {{0}}', [displayName(point.name)])}
          />
        </div>
        {!m.ok ? (
          <span id={mErrorId} className="field__error" role="status">
            {m.error}
          </span>
        ) : null}
        {!n.ok ? (
          <span id={nErrorId} className="field__error" role="status">
            {n.error}
          </span>
        ) : null}
        {sharedError ? (
          <span id={ratioErrorId} className="field__error" role="status">
            {sharedError}
          </span>
        ) : null}
      </div>
    );
  }

  return null;
}
