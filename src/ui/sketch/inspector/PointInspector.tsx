import type { ReactNode } from 'react';
import { trRich } from '../../trRich';
import { plural } from '../../../i18n/plural';
import { tr } from '../../../i18n/messages';
import type { SketchPoint } from '../../../model/types';
import { Button, Field, TextInput } from '../../atoms';
import { AccentToggle } from './AccentToggle';
import { LabelPlacementControls } from './LabelPlacementControls';
import { DuplicateButton } from './ObjectRoute';
import type { ObjectRouteProps } from './types';
import { displayName } from '../../../math/format';

export const pointTitle = (point: SketchPoint): string => tr('Точка {{0}}', [displayName(point.name)]);

export function PointInspector({ sketch, point, dispatch, onSelect, onDuplicate }: ObjectRouteProps & { point: SketchPoint }): ReactNode {
  const dependentLines = sketch.lines.filter((line) => line.a === point.id || line.b === point.id).length;
  const dependentAngles = sketch.angles.filter((angle) => angle.vertex === point.id || angle.a === point.id || angle.b === point.id).length;
  return (
    <>
      <Field label={tr('Имя точки')}>
        <TextInput
          value={point.name}
          onChange={(name) => dispatch({ type: 'rename-sketch-point', id: point.id, name })}
          ariaLabel={tr('Имя точки наброска')}
        />
      </Field>
      {point.name.trim() ? (
        <LabelPlacementControls kind="point" id={point.id} placement={point.labelPlacement} dispatch={dispatch} />
      ) : null}
      <p className="hint">{tr('Точка — часть схемы, не точная координата: её можно свободно перетащить инструментом «Выбрать».')}</p>
      {dependentLines > 0 ? (
        <p className="hint">
          {/* Whole sentences per number form: the verb agrees with the count too (пропадёт / пропадут). */}
          {plural(
            dependentLines,
            tr('Вместе с точкой пропадёт {{0}} линия наброска.', [dependentLines]),
            tr('Вместе с точкой пропадут {{0}} линии наброска.', [dependentLines]),
            tr('Вместе с точкой пропадут {{0}} линий наброска.', [dependentLines]),
          )}
        </p>
      ) : null}
      {dependentAngles > 0 ? (
        <p className="hint">
          {trRich('И {{0}} {{1}}: без своих трёх точек угол нечем нарисовать.', [
            dependentAngles,
            plural(dependentAngles, tr('пометка угла'), tr('пометки угла'), tr('пометок угла')),
          ])}
        </p>
      ) : null}
      <AccentToggle kind="point" id={point.id} accent={point.accent} dispatch={dispatch} />
      <DuplicateButton onClick={onDuplicate} />
      <Button
        variant="danger"
        onClick={() => {
          dispatch({ type: 'remove-sketch-point', id: point.id });
          onSelect(null);
        }}
      >
        {tr('Удалить точку')}
      </Button>
    </>
  );
}
