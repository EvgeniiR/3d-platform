import { tr } from '../../i18n/messages';
/** The first screen of the coordinate lesson: name the point and type x, y, z. */

import { type ReactNode, useId, useState } from 'react';
import { measuredLabel } from '../../math/dimension';
import type { Action, AppState } from '../../app/store';
import { Button, Field, TextInput } from '../atoms';
import { planCoordinatePoint, suggestedPointName, type CoordinatePointField } from './coordinatePoint';

const COORDINATES = ['x', 'y', 'z'] as const;

export function CoordinatePointCard({ state, dispatch }: { state: AppState; dispatch: (action: Action) => void }): ReactNode {
  const headingId = useId();
  const [name, setName] = useState<string | null>(null);
  const [values, setValues] = useState({ x: '', y: '', z: '' });
  const [errors, setErrors] = useState<Partial<Record<CoordinatePointField, string>>>({});
  const { scene, scale } = state;
  const submit = (): void => {
    const plan = planCoordinatePoint(scene, { name, ...values });
    setErrors(plan.ok ? {} : plan.errors);
    if (!plan.ok) return;
    dispatch(plan.action);
    setName(null);
    setValues({ x: '', y: '', z: '' });
  };
  const edit = (field: CoordinatePointField, set: () => void): void => {
    set();
    if (errors[field]) setErrors({ ...errors, [field]: undefined });
  };
  return (
    <section className="overview-card coordinate-card" aria-labelledby={headingId}>
      <h3 id={headingId}>{tr('Отметить точку по координатам')}</h3>
      <div className="coordinate-card__fields">
        <div className="coordinate-card__name">
          <Field label={tr('Имя')} error={errors.name}>
            <TextInput
              value={name ?? suggestedPointName(scene)}
              invalid={errors.name !== undefined}
              onChange={(value) => edit('name', () => setName(value))}
              onEnter={submit}
              ariaLabel={tr('Имя точки')}
            />
          </Field>
        </div>
        {COORDINATES.map((axis) => (
          <Field key={axis} label={measuredLabel(axis, scale)} error={errors[axis]}>
            <TextInput
              mono
              value={values[axis]}
              invalid={errors[axis] !== undefined}
              onChange={(value) => edit(axis, () => setValues({ ...values, [axis]: value }))}
              onEnter={submit}
              ariaLabel={measuredLabel(axis, scale)}
            />
          </Field>
        ))}
      </div>
      <Button variant="primary" onClick={submit}>
        {tr('Отметить точку')}
      </Button>
    </section>
  );
}
