/** A segment's exact endpoints can be named or picked without leaving the Add route. */
import { useId, useRef, useState } from 'react';
import { tr } from '../../i18n/messages';
import { displayName } from '../../math/format';
import { planSegment, segmentEndpointIssue } from '../../app/segmentConstruction';
import { Button, Field } from '../atoms';
import { AddSubmit } from './addSubmit';
import { OperandSelect } from './OperandSelect';
import type { FigurePanelProps } from './types';
export function SegmentForm({ state, resolved, edges, dispatch }: FigurePanelProps) {
  const [ends, setEnds] = useState(['', '']);
  const errorId = useId();
  const names = useRef(new Map<string, string>());
  for (const point of state.scene.points) names.current.set(point.id, displayName(point.name));
  const options = [
    { value: '', label: tr('— точка —') },
    ...state.scene.points.map((point) => ({
      value: point.id,
      label: displayName(point.name),
      disabled: segmentEndpointIssue(state.scene, resolved, point.id) !== null,
    })),
  ];
  const issues = ends.map((id) => (id === '' ? null : segmentEndpointIssue(state.scene, resolved, id)));
  const plan = ends.every(Boolean) ? planSegment(state.scene, resolved, edges, ends[0], ends[1]) : null;
  const ready = plan?.ok === true;
  return (
    <div className="derived-form">
      {ends.map((value, index) => (
        <Field
          key={index}
          label={index === 0 ? tr('Первая точка') : tr('Вторая точка')}
          error={issues[index]}
          errorId={`${errorId}-${index}`}
        >
          <OperandSelect
            operand="point"
            value={value}
            options={
              value !== '' && !state.scene.points.some((point) => point.id === value)
                ? [...options, { value, label: tr('Недоступная точка: {{0}}', [names.current.get(value) ?? value]), disabled: true }]
                : options
            }
            invalid={issues[index] !== null}
            ariaDescribedBy={issues[index] ? `${errorId}-${index}` : undefined}
            ariaLabel={index === 0 ? tr('Первая точка отрезка') : tr('Вторая точка отрезка')}
            onChange={(next) => setEnds((current) => current.map((end, at) => (at === index ? next : end)))}
          />
        </Field>
      ))}
      {plan && !plan.ok && issues.every((issue) => issue === null) ? (
        <p className="hint" role="status">
          {plan.reason}
        </p>
      ) : null}
      <AddSubmit>
        <Button
          variant="primary"
          disabled={!ready}
          onClick={() => {
            if (ready) dispatch({ type: 'add-segment', a: ends[0], b: ends[1] });
          }}
        >
          {tr('Построить отрезок')}
        </Button>
      </AddSubmit>
    </div>
  );
}
