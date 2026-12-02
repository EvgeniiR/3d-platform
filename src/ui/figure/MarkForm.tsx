/** A teacher's mark named by its points: an angle, a right angle, equal segments, parallel lines. */
import { useState } from 'react';
import { tr } from '../../i18n/messages';
import { displayName } from '../../math/format';
import { anglePointsOf, planAngleMark, planLinesMark, type MarkPlan } from '../../app/markConstructions';
import { Button, Field, Select } from '../atoms';
import type { Action } from '../../app/store';
import type { MarkLine, ResolvedScene, Scene } from '../../model/types';
import { AddSubmit } from './addSubmit';
import { OperandSelect } from './OperandSelect';
import { DihedralForm } from './DihedralForm';
import { dihedralTitle } from '../../app/dihedralConstruction';

type MarkWay = 'angle' | 'right-angle' | 'equal' | 'parallel';
type MarkChoice = MarkWay | 'dihedral';

/** The points each way is told by, in the order the fields stand. */
function fieldLabels(way: MarkWay): string[] {
  if (way === 'angle' || way === 'right-angle') return [tr('Вершина угла'), tr('Точка на первой стороне'), tr('Точка на второй стороне')];
  return way === 'equal'
    ? [tr('Начало первого отрезка'), tr('Конец первого отрезка'), tr('Начало второго отрезка'), tr('Конец второго отрезка')]
    : [
        tr('Первая точка первой прямой'),
        tr('Вторая точка первой прямой'),
        tr('Первая точка второй прямой'),
        tr('Вторая точка второй прямой'),
      ];
}

function planOf(scene: Scene, resolved: ResolvedScene, way: MarkWay, ids: readonly string[]): MarkPlan | null {
  if (!ids.every(Boolean)) return null;
  if (way === 'angle' || way === 'right-angle') {
    const [at, a, b] = ids;
    if (new Set(ids).size < 3) return { ok: false, reason: tr('Нужны три разные точки.') };
    return planAngleMark(scene, resolved, way, { at, a, b });
  }
  const lines: MarkLine[] = [
    [ids[0], ids[1]],
    [ids[2], ids[3]],
  ];
  if (lines.some(([from, to]) => from === to)) return { ok: false, reason: tr('У отрезка должны быть два разных конца.') };
  if (anglePointsOf(lines[0], lines[1]) === 'one-line') return { ok: false, reason: tr('Это одна и та же прямая.') };
  return planLinesMark(scene, resolved, way, lines);
}

export function MarkForm({
  scene,
  resolved,
  edges,
  dispatch,
}: {
  scene: Scene;
  resolved: ResolvedScene;
  edges: ReadonlySet<string>;
  dispatch: (action: Action) => void;
}) {
  const [way, setWay] = useState<MarkChoice>('angle');
  const [ids, setIds] = useState(['', '', '', '']);
  return (
    <div className="derived-form">
      <Field label={tr('Что отметить')}>
        <Select<MarkChoice>
          value={way}
          ariaLabel={tr('Что отметить')}
          options={[
            { value: 'angle', label: tr('Угол (дугами)') },
            { value: 'dihedral', label: dihedralTitle },
            { value: 'right-angle', label: tr('Прямой угол') },
            { value: 'equal', label: tr('Равные отрезки (штрихами)') },
            { value: 'parallel', label: tr('Параллельные прямые (стрелками)') },
          ]}
          onChange={setWay}
        />
      </Field>
      {way === 'dihedral' ? (
        <DihedralForm scene={scene} resolved={resolved} edges={edges} dispatch={dispatch} />
      ) : (
        <MarkOperands
          scene={scene}
          resolved={resolved}
          way={way}
          ids={ids}
          onPoint={(index, value) => setIds((current) => current.map((id, at) => (at === index ? value : id)))}
          dispatch={dispatch}
        />
      )}
    </div>
  );
}

function MarkOperands({
  scene,
  resolved,
  way,
  ids,
  onPoint,
  dispatch,
}: {
  scene: Scene;
  resolved: ResolvedScene;
  way: MarkWay;
  ids: readonly string[];
  onPoint: (index: number, id: string) => void;
  dispatch: (action: Action) => void;
}) {
  const labels = fieldLabels(way);
  const used = ids.slice(0, labels.length);
  const options = [
    { value: '', label: tr('— точка —') },
    ...scene.points.map((point) => ({ value: point.id, label: displayName(point.name) })),
  ];
  const plan = planOf(scene, resolved, way, used);
  const ready = plan?.ok === true && !plan.existing;
  return (
    <>
      {labels.map((label, index) => (
        <Field key={`${way}-${index}`} label={label}>
          <OperandSelect
            operand="point"
            value={used[index]}
            options={options}
            ariaLabel={label}
            onChange={(next) => onPoint(index, next)}
          />
        </Field>
      ))}
      {plan && (!plan.ok || plan.existing) ? (
        <p className="hint" role="status">
          {plan.ok ? tr('Такая отметка уже есть.') : plan.reason}
        </p>
      ) : null}
      <AddSubmit>
        <Button
          variant="primary"
          disabled={!ready}
          onClick={() => {
            if (plan?.ok && !plan.existing) dispatch({ type: 'add-mark', mark: plan.mark });
          }}
        >
          {tr('Отметить на чертеже')}
        </Button>
      </AddSubmit>
    </>
  );
}
