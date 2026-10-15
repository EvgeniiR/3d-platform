import type { ReactNode } from 'react';
import { tr } from '../../../i18n/messages';
import type { SketchArea } from '../../../model/types';
import { Button, Segmented } from '../../atoms';
import { AccentToggle } from './AccentToggle';
import { DuplicateButton } from './ObjectRoute';
import type { ObjectRouteProps } from './types';

export const areaTitle = (): string => tr('Замкнутая область');

export function AreaInspector({ area, dispatch, onSelect, onDuplicate }: ObjectRouteProps & { area: SketchArea }): ReactNode {
  return (
    <>
      <p className="hint">{tr('Лёгкая заливка или штриховка отмечает сечение и грань, не превращая набросок в точную геометрию.')}</p>
      <Segmented
        value={area.style}
        onChange={(style) => dispatch({ type: 'set-sketch-area-style', id: area.id, style })}
        ariaLabel={tr('Оформление замкнутой области')}
        options={[
          { value: 'fill', label: tr('Заливка') },
          { value: 'hatch', label: tr('Штриховка') },
        ]}
      />
      <AccentToggle kind="area" id={area.id} accent={area.accent} dispatch={dispatch} />
      <DuplicateButton onClick={onDuplicate} />
      <Button
        variant="danger"
        onClick={() => {
          dispatch({ type: 'remove-sketch-area', id: area.id });
          onSelect(null);
        }}
      >
        {tr('Удалить область')}
      </Button>
    </>
  );
}
