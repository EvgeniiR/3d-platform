import { useId, useMemo, useState } from 'react';
import type { Action } from '../../app/store';
import { tr } from '../../i18n/messages';
import { displayName } from '../../math/format';
import { MAX_POLYGON_NAME_LENGTH, MAX_POLYGON_VERTICES, planPolygon, polygonErrorText } from '../../model/polygons';
import type { ResolvedScene, Scene } from '../../model/types';
import { Button, Field, TextInput } from '../atoms';
import { AddSubmit } from './addSubmit';
import { OperandSelect } from './OperandSelect';

export function PolygonForm({ scene, resolved, dispatch }: { scene: Scene; resolved: ResolvedScene; dispatch: (action: Action) => void }) {
  const [refs, setRefs] = useState(['', '', '']);
  const [name, setName] = useState('');
  const problemId = useId();
  const nameError = name.length > MAX_POLYGON_NAME_LENGTH ? polygonErrorText('name') : null;
  const options = useMemo(
    () => [
      { value: '', label: tr('— выберите точку —') },
      ...scene.points.map((point) => ({ value: point.id, label: displayName(point.name) })),
    ],
    [scene.points],
  );
  const available = new Set(scene.points.map((point) => point.id));
  const selected = refs.map((ref) => (available.has(ref) ? ref : ''));
  const complete = selected.every((ref) => ref !== '');
  const plan = useMemo(() => (complete ? planPolygon(scene, resolved, refs, name) : null), [complete, scene, resolved, refs, name]);

  const add = () => {
    if (plan?.ok) dispatch({ type: 'add-polygon', refs, name });
  };
  return (
    <div className="derived-form">
      <p className="hint hint--tight">{tr('Укажите вершины в порядке обхода многоугольника.')}</p>
      <Field label={tr('Название многоугольника')} error={nameError} errorId={problemId}>
        <TextInput
          value={name}
          onChange={setName}
          onEnter={add}
          ariaLabel={tr('Название многоугольника')}
          ariaDescribedBy={nameError ? problemId : undefined}
          placeholder={tr('Необязательно')}
          invalid={nameError !== null}
        />
      </Field>
      {selected.map((ref, index) => {
        const label = tr('Вершина {{0}}', [index + 1]);
        return (
          <Field key={index} label={label}>
            <OperandSelect
              operand="point"
              value={ref}
              onChange={(next) => setRefs((current) => current.map((id, row) => (row === index ? next : id)))}
              options={options}
              ariaLabel={label}
            />
          </Field>
        );
      })}
      <div className="action-row">
        <Button
          variant="ghost"
          disabled={refs.length >= MAX_POLYGON_VERTICES || refs.length >= scene.points.length}
          onClick={() => setRefs((current) => [...current, ''])}
        >
          {tr('Добавить вершину')}
        </Button>
        {refs.length > 3 ? (
          <Button variant="ghost" onClick={() => setRefs((current) => current.slice(0, -1))}>
            {tr('Убрать последнюю вершину')}
          </Button>
        ) : null}
      </div>
      <AddSubmit>
        {plan && !plan.ok && plan.error !== 'name' ? (
          <p className="hint" role="status">
            {polygonErrorText(plan.error)}
          </p>
        ) : null}
        <Button variant="primary" disabled={!plan?.ok} onClick={add}>
          {tr('Построить многоугольник')}
        </Button>
      </AddSubmit>
    </div>
  );
}
