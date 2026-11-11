import type { ReactNode } from 'react';
import { tr } from '../../../i18n/messages';
import type { Sketch, SketchAngle } from '../../../model/types';
import { Button, Field, Segmented, TextInput } from '../../atoms';
import { AccentToggle } from './AccentToggle';
import { LabelPlacementControls } from './LabelPlacementControls';
import { DuplicateButton } from './ObjectRoute';
import type { ObjectRouteProps } from './types';
import { displayName } from '../../../math/format';

export function angleTitle(sketch: Sketch, angle: SketchAngle): string {
  const vertex = sketch.points.find((p) => p.id === angle.vertex);
  const sideA = sketch.points.find((p) => p.id === angle.a);
  const sideB = sketch.points.find((p) => p.id === angle.b);
  return vertex && sideA && sideB
    ? tr('Угол {{0}}{{1}}{{2}}', [displayName(sideA.name), displayName(vertex.name), displayName(sideB.name)])
    : tr('Пометка угла');
}

export function AngleInspector({ angle, dispatch, onSelect, onDuplicate }: ObjectRouteProps & { angle: SketchAngle }): ReactNode {
  return (
    <>
      <p className="hint">
        {tr(
          'Пометка условная, как засечки равенства: «прямой угол» здесь означает «считаем его прямым», а не «измерен на чертеже». Она привязана к своим трём точкам и перемещается вместе с ними.',
        )}
      </p>
      <Field label={tr('Подпись угла')}>
        <TextInput
          value={angle.label}
          onChange={(text) => {
            if (text !== angle.label) dispatch({ type: 'relabel-sketch-angle', id: angle.id, label: text });
          }}
          placeholder="α, 30°"
          ariaLabel={tr('Подпись пометки угла')}
          width="7em"
        />
      </Field>
      {angle.label.trim() ? (
        <LabelPlacementControls kind="angle" id={angle.id} placement={angle.labelPlacement} dispatch={dispatch} />
      ) : null}
      <Segmented
        value={angle.square ? 'square' : 'arc'}
        onChange={(value) => dispatch({ type: 'set-sketch-angle-square', id: angle.id, value: value === 'square' })}
        ariaLabel={tr('Форма пометки угла')}
        options={[
          { value: 'arc', label: tr('Дуга'), icon: '⌒' },
          { value: 'square', label: tr('Прямой'), icon: '∟' },
        ]}
      />
      {angle.square ? null : (
        <div className="field">
          <span className="field__label">{tr('Дуги равенства')}</span>
          <Segmented
            value={String(angle.arcs)}
            onChange={(value) => dispatch({ type: 'set-sketch-angle-arcs', id: angle.id, value: Number(value) as 1 | 2 | 3 })}
            ariaLabel={tr('Количество дуг угла')}
            options={[
              { value: '1', label: '1', icon: '⌒' },
              { value: '2', label: '2', icon: '≋' },
              { value: '3', label: '3', icon: '≋' },
            ]}
          />
        </div>
      )}
      <AccentToggle kind="angle" id={angle.id} accent={angle.accent} dispatch={dispatch} />
      <DuplicateButton onClick={onDuplicate} />
      <Button
        variant="danger"
        onClick={() => {
          dispatch({ type: 'remove-sketch-angle', id: angle.id });
          onSelect(null);
        }}
      >
        {tr('Удалить пометку')}
      </Button>
    </>
  );
}
