import type { ReactNode } from 'react';
import { tr } from '../../../i18n/messages';
import type { SketchStroke } from '../../../model/types';
import { Button, Segmented, Switch } from '../../atoms';
import { AccentToggle } from './AccentToggle';
import { DuplicateButton } from './ObjectRoute';
import type { ObjectRouteProps } from './types';

export const strokeTitle = (): string => tr('Карандашный штрих');

export function StrokeInspector({ stroke, dispatch, onSelect, onDuplicate }: ObjectRouteProps & { stroke: SketchStroke }): ReactNode {
  return (
    <>
      <p className="hint">
        {tr(
          'Штрих остаётся таким, как нарисован: у него нет концов-точек и он никуда не привязан. Двигается и удаляется целиком в режиме «Выбрать».',
        )}
      </p>
      <Segmented
        value={stroke.dashed ? 'dashed' : 'solid'}
        onChange={(value) => dispatch({ type: 'set-sketch-stroke-dashed', id: stroke.id, value: value === 'dashed' })}
        ariaLabel={tr('Стиль карандашного штриха')}
        options={[
          { value: 'solid', label: tr('Сплошной'), icon: '━' },
          { value: 'dashed', label: tr('Штриховой'), icon: '┄' },
        ]}
      />
      <Switch
        checked={Boolean(stroke.arrow)}
        onChange={(value) => dispatch({ type: 'set-sketch-stroke-arrow', id: stroke.id, value })}
        label={tr('Стрелка на конце')}
        title={tr('Превращает карандашный штрих в кривую выноску или соединитель.')}
      />
      <AccentToggle kind="stroke" id={stroke.id} accent={stroke.accent} dispatch={dispatch} />
      <DuplicateButton onClick={onDuplicate} />
      <Button
        variant="danger"
        onClick={() => {
          dispatch({ type: 'remove-sketch-stroke', id: stroke.id });
          onSelect(null);
        }}
      >
        {tr('Удалить штрих')}
      </Button>
    </>
  );
}
