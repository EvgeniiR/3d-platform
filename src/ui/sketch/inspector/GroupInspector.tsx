import type { ReactNode } from 'react';
import type { SketchSelection } from '../../../app/sketchSelection';
import { tr } from '../../../i18n/messages';
import { addSketchArea } from '../../../model/sketch';
import { Button } from '../../atoms';
import type { ObjectRouteProps } from './types';

export const groupTitle = (selections: readonly SketchSelection[]): string => tr('Выбрано: {{0}}', [selections.length]);

/** Several objects selected at once: move together, duplicate, delete, or close an area over points. */
export function GroupInspector({
  sketch,
  selections,
  dispatch,
  onSelect,
  onSelectionsChange,
  onDuplicate,
}: ObjectRouteProps & {
  selections: readonly SketchSelection[];
  onSelectionsChange?: (selections: SketchSelection[]) => void;
}): ReactNode {
  const selectedPointIds = selections
    .filter((item): item is SketchSelection & { kind: 'point' } => item.kind === 'point')
    .map((item) => item.id);
  return (
    <>
      <p className="hint">
        {tr('Перетащите любой выбранный объект — вся группа сдвинется вместе. Общие точки линий и углов сохраняют соединения.')}
      </p>
      {selectedPointIds.length >= 3 ? (
        <Button
          onClick={() => {
            const prediction = addSketchArea(sketch, selectedPointIds);
            dispatch({ type: 'add-sketch-area', pointIds: selectedPointIds });
            if (prediction) onSelectionsChange?.([{ kind: 'area', id: prediction.id }]);
          }}
        >
          {tr('Создать область по выбранным точкам')}
        </Button>
      ) : null}
      <Button onClick={() => onDuplicate()}>{tr('Дублировать группу')}</Button>
      <Button
        variant="danger"
        onClick={() => {
          dispatch({ type: 'remove-sketch-objects', refs: selections });
          onSelect(null);
        }}
      >
        {tr('Удалить выбранное')}
      </Button>
    </>
  );
}
