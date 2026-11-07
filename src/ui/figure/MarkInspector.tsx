import { tr } from '../../i18n/messages';
/** The inspector of a teacher's mark: what it claims, whether the figure bears it out, its count and colour. */

import type { ReactNode } from 'react';
import type { SceneObjectSelection } from '../../app/selection';
import { markCount, sceneMarks } from '../../model/markDefinition';
import { marksTruth } from '../../model/marks';
import { describeMark } from '../../model/sceneWording';
import type { MarkCount, SceneMark } from '../../model/types';
import { markColor } from '../../scene/palette';
import { Callout, Segmented } from '../atoms';
import type { InspectorContext } from './inspectorContext';
import { ObjectStyleEditor } from './ObjectStyleEditor';

/** What the number is called: arcs of an angle, ticks across equal segments, arrows along parallel lines. */
function countLabel(mark: SceneMark): string | null {
  switch (mark.kind) {
    case 'angle':
      return tr('Число дуг');
    case 'equal':
      return tr('Число штрихов');
    case 'parallel':
      return tr('Число стрелок');
    case 'right-angle':
      return null;
  }
}

export function inspectMark(ctx: InspectorContext, selection: Extract<SceneObjectSelection, { kind: 'mark' }>): ReactNode {
  const { props, scene, main, furtherActions, appearance, removals, title, shell, unavailable } = ctx;
  const mark = sceneMarks(scene).find((candidate) => candidate.id === selection.id);
  if (!mark) return unavailable;
  const verdict = marksTruth(scene, props.resolved).get(mark.id);
  const count = markCount(mark);
  const label = countLabel(mark);
  return shell(
    title,
    <>
      {/* A mark that is not true is not on the drawing. It stays here, with the reason, until the figure bears it out again. */}
      {verdict && verdict.state !== 'true' ? (
        <Callout kind={verdict.state === 'false' ? 'error' : 'warning'}>
          {tr('Отметка не нарисована: {{0}}. Она вернётся, когда утверждение снова станет верным.', [verdict.reason])}
        </Callout>
      ) : null}
      {count !== null && label !== null ? (
        <div className="segment-inspector__field">
          <span className="segment-inspector__label">{label}</span>
          <Segmented<`${MarkCount}`>
            ariaLabel={label}
            value={`${count}`}
            onChange={(value) => props.dispatch({ type: 'set-mark-count', id: mark.id, count: Number(value) as MarkCount })}
            options={[
              { value: '1', label: '1' },
              { value: '2', label: '2' },
              { value: '3', label: '3' },
            ]}
          />
        </div>
      ) : null}
      {main}
      {furtherActions}
      {appearance(
        <ObjectStyleEditor
          current={mark.color ?? 'default'}
          label={describeMark(scene, mark)}
          colorOf={markColor}
          onColor={(color) => props.dispatch({ type: 'set-mark-color', id: mark.id, color })}
        />,
      )}
      {removals}
    </>,
  );
}
