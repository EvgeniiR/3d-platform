import { tr } from '../../i18n/messages';
import { trRich } from '../trRich';
/** The inspectors of a topology edge and of a drawn segment. */

import type { ReactNode } from 'react';
import { faceRefsForDisplay } from '../../model/sceneNames';
import { segmentMeasures, vectorMeasures } from '../../model/measures';
import type { Scene, Segment } from '../../model/types';
import type { Action } from '../../app/store';
import { segmentColor } from '../../scene/palette';
import { Callout, Segmented } from '../atoms';
import type { SceneObjectSelection } from '../../app/selection';
import { defaultEdgeArrowEnd, edgeLine, lineHeading, lineLabel, lineNoun, type LineFacts } from '../../app/segmentNames';
import { ObjectStyleEditor } from './ObjectStyleEditor';
import { PanelDisclosure } from './panelParts';
import type { InspectorContext } from './inspectorContext';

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
  if (line.arrow) return tr('Вектор направлен по ребру многогранника');
  if (line.extend) return tr('Прямая проведена по ребру многогранника');
  return tr('Ребро принадлежит многограннику');
}

/**
 * Where the line points, if it points at all.
 *
 * A choice, not a press: «Вектор C → A» names the direction, and one button cannot say which of
 * the two is meant. Reversing an arrow already set is an action («Обратить вектор»); here the
 * arrow is set and removed, the same for a drawn line and for an edge.
 */
function VectorChoice({
  straight,
  from,
  to,
  arrow,
  extended,
  onChange,
}: {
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
    <div className="vector-choice">
      <h4 className="action-group__title">{tr('Вектор')}</h4>
      <div className="segment-inspector__field">
        <Segmented
          value={arrow ? 'arrow' : 'none'}
          onChange={(value) => {
            if ((value === 'arrow') !== arrow) onChange(value === 'arrow');
          }}
          options={[
            { value: 'none', label: straight },
            { value: 'arrow', label: tr('Вектор {{0}} → {{1}}', [from, to]) },
          ]}
        />
        {/* The same sentence «Продолжить прямую» carries the other way round. A press that
          takes the dashes away has to say so before it is pressed: points may be standing
          on them, and the button's own left half is named «Прямая AC» until it is. */}
        {extended && !arrow ? <p className="hint hint--tight">{tr('Стрелка снимет продолжение: вектор за свой конец не идёт.')}</p> : null}
      </div>
    </div>
  );
}

/**
 * Solid or dashed over the whole length. A choice of two looks, not a press: the dash says
 * "auxiliary line" on a school drawing, and neither half of the control is the default.
 */
function LineStyleChoice({ dashed, onChange }: { dashed: boolean; onChange: () => void }): ReactNode {
  return (
    <PanelDisclosure title={tr('Линия')}>
      <div className="segment-inspector__field">
        <Segmented
          value={dashed ? 'dashed' : 'solid'}
          onChange={(value) => {
            if ((value === 'dashed') !== dashed) onChange();
          }}
          options={[
            { value: 'solid', label: tr('Сплошная') },
            { value: 'dashed', label: tr('Штриховая') },
          ]}
        />
      </div>
    </PanelDisclosure>
  );
}

/** All the properties of the selected segment are found in one stable full-size block. */
function SegmentInspector({
  segment,
  scene,
  nameOf,
  actions,
  appearance,
  dangerActions,
  furtherActions,
  dispatch,
}: {
  segment: Segment;
  /** Where the noun and the letters of this line are read from — `lineNaming`. */
  scene: Scene;
  nameOf: (id: string) => string;
  /** The segment's ordinary actions; `objectActions` decides what they are. */
  actions: ReactNode;
  /** The visible appearance section with the palette and the arrow. */
  appearance: (style: ReactNode, secondary?: ReactNode, lineStyle?: string | null) => ReactNode;
  /** Destructive actions: here too they stand last. */
  dangerActions: ReactNode;
  /** The groups after the main one; the group of lines also carries the direction of the vector. */
  furtherActions: (vector: ReactNode) => ReactNode;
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
      {furtherActions(
        <VectorChoice
          straight={lineHeading(scene, { ...segment, arrow: false })}
          from={nameOf(segment.a)}
          to={nameOf(segment.b)}
          arrow={Boolean(segment.arrow)}
          extended={Boolean(segment.extend)}
          onChange={() => dispatch({ type: 'toggle-segment-arrow', id: segment.id })}
        />,
      )}
      {appearance(
        <ObjectStyleEditor
          current={segment.color ?? 'default'}
          label={lineLabel(scene, segment)}
          colorOf={(color) => segmentColor(segment.kind, color)}
          onColor={(color) => dispatch({ type: 'set-segment-color', id: segment.id, color })}
        />,
        segment.kind === 'drawn' ? (
          <LineStyleChoice dashed={segment.dashed === true} onChange={() => dispatch({ type: 'toggle-segment-dashed', id: segment.id })} />
        ) : null,
        segment.kind === 'drawn' && segment.dashed === true ? tr('Штриховая') : null,
      )}

      <div className="segment-inspector__actions">
        {segment.kind === 'drawn' ? (
          dangerActions
        ) : (
          <p className="hint hint--tight">{tr('Ребро задаётся гранями многогранника и не удаляется как построение.')}</p>
        )}
      </div>
    </div>
  );
}

export function inspectEdge(ctx: InspectorContext, selection: Extract<SceneObjectSelection, { kind: 'edge' }>): ReactNode {
  const { props, scene, main, furtherActionsWith: furtherActions, appearance, title, shell, nameOf, positionOf, unavailable } = ctx;
  const { state, dispatch } = props;
  const [a, b] = faceRefsForDisplay(scene, selection.pointIds);
  if (!props.edges.has(selection.key)) return unavailable;
  const style = scene.edgeStyles.find((candidate) => candidate.key === selection.key);
  const line = edgeLine(selection.pointIds, style);
  const from = positionOf(a);
  const to = positionOf(b);
  // Which way the arrow would point if it were put on now, and which way it points
  // already: with an arrow the switch has to name the very vector the heading names.
  const head = line.arrow ? line.b : defaultEdgeArrowEnd(scene, selection.pointIds);
  const tail = line.arrow ? line.a : ([a, b].find((end) => end !== head) ?? a);
  return shell(
    title,
    <>
      {main}
      {/* The sentence agrees with the heading above it: continued, this object is
            «прямая», and a callout calling it «ребро» would name a second object. What
            it states is the boundary of D-030 — the hull owns the line and the teacher
            owns how it is drawn, so the continuation and the arrow lie *along* the edge
            and the edge itself is still not a construction anyone can delete. */}
      <Callout kind="info">
        {trRich('{{0}}: {{1}} можно оформить, но нельзя ни скрыть, ни удалить.', [edgeBelonging(line), lineNoun(line).pronoun])}
      </Callout>
      {/* Thickness and the continuation moved into the actions: one gesture with a
            visible result. What stays here is what a single press cannot say — the
            palette, a choice among many, and the direction of the arrow. */}
      {furtherActions(
        <VectorChoice
          straight={lineHeading(scene, { ...line, arrow: false })}
          from={nameOf(tail)}
          to={nameOf(head)}
          arrow={Boolean(line.arrow)}
          extended={Boolean(line.extend)}
          onChange={(arrow) => dispatch({ type: 'set-edge-arrow', key: selection.key, to: arrow ? head : null })}
        />,
      )}
      {appearance(
        <ObjectStyleEditor
          current={style?.color ?? 'default'}
          label={lineLabel(scene, line)}
          colorOf={(color) => segmentColor('edge', color)}
          onColor={(color) => dispatch({ type: 'set-edge-color', key: selection.key, color })}
        />,
      )}
    </>,
    from && to
      ? [
          ...segmentMeasures(from, to, state.scale),
          ...(line.arrow ? vectorMeasures(positionOf(line.a) ?? from, positionOf(line.b) ?? to) : []),
        ]
      : [],
  );
}

export function inspectSegment(ctx: InspectorContext, selection: Extract<SceneObjectSelection, { kind: 'segment' }>): ReactNode {
  const { scene, main, furtherActionsWith: furtherActions, appearance, removals, title, shell, nameOf, positionOf, unavailable } = ctx;
  const { props } = ctx;
  const { state, dispatch } = props;
  const segment = scene.segments.find((candidate) => candidate.id === selection.id);
  if (!segment) return unavailable;
  const from = positionOf(segment.a);
  const to = positionOf(segment.b);
  const endpointError =
    props.resolved.faceTraceErrors.get(segment.id) ??
    [segment.a, segment.b]
      .map((id) => {
        const def = scene.points.find((point) => point.id === id)?.def;
        return def?.kind === 'cross-plane' && def.b !== undefined && def.bounds ? props.resolved.byId.get(id)?.error : null;
      })
      .find(Boolean);
  return shell(
    title,
    <>
      {endpointError ? <Callout kind="error">{endpointError}</Callout> : null}
      <SegmentInspector
        segment={segment}
        scene={scene}
        nameOf={nameOf}
        actions={main}
        appearance={appearance}
        furtherActions={furtherActions}
        dangerActions={removals}
        dispatch={dispatch}
      />
    </>,
    // A vector (an arrow at its end) also gives its coordinates, from the tail to the head.
    from && to && !endpointError ? [...segmentMeasures(from, to, state.scale), ...(segment.arrow ? vectorMeasures(from, to) : [])] : [],
  );
}

/**
 * An axis of the coordinate frame. It is part of the frame and not a construction of the lesson:
 * there is nothing to hide or delete, and its drawing is switched in the View menu. What it
 * starts is a projection of a point onto it.
 */
export function inspectAxis(ctx: InspectorContext): ReactNode {
  const { main, furtherActions, title, shell } = ctx;
  return shell(
    title,
    <>
      {main}
      {furtherActions}
      <Callout kind="info">{tr('Ось — часть системы координат: её показ включается в меню «Вид».')}</Callout>
    </>,
  );
}
