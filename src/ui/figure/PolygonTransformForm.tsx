import { useId, useMemo, useState } from 'react';
import { planPolygonTransform, type PolygonTransform } from '../../app/polygonTransforms';
import type { Action } from '../../app/store';
import { tr } from '../../i18n/messages';
import { displayName } from '../../math/format';
import { parseHomothetyFactor } from '../../model/definitions';
import type { ResolvedScene, Scene } from '../../model/types';
import { Button, Field, Select, TextInput } from '../atoms';
import { AddSubmit } from './addSubmit';
import { OperandSelect } from './OperandSelect';

const METHODS: { value: PolygonTransform['kind']; label: string }[] = [
  { value: 'translation', label: tr('Параллельный перенос') },
  { value: 'symmetry', label: tr('Центральная симметрия') },
  { value: 'homothety', label: tr('Гомотетия') },
];

export function PolygonTransformForm({
  scene,
  resolved,
  id,
  onClose,
  dispatch,
}: {
  scene: Scene;
  resolved: ResolvedScene;
  id: string;
  onClose: () => void;
  dispatch: (action: Action) => void;
}) {
  const [kind, setKind] = useState<PolygonTransform['kind']>('translation');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [center, setCenter] = useState('');
  const [factor, setFactor] = useState('');
  const factorErrorId = useId();
  const factorLabel = tr('Коэффициент гомотетии k');
  const parsed = kind === 'homothety' && factor.trim() !== '' ? parseHomothetyFactor(factor) : null;
  const factorError = parsed?.ok === false ? parsed.error : null;
  const methodLabel = tr('Преобразование');
  const options = [
    { value: '', label: tr('— точка —') },
    ...scene.points.map((point) => ({
      value: point.id,
      label: displayName(point.name),
      disabled: !resolved.byId.get(point.id)?.position,
    })),
  ];
  const draft = useMemo(() => {
    let request: PolygonTransform;
    switch (kind) {
      case 'translation':
        if (!from || !to) return null;
        request = { kind, from, to };
        break;
      case 'symmetry':
        if (!center) return null;
        request = { kind, center };
        break;
      case 'homothety':
        if (!center || !parsed?.ok) return null;
        request = { kind, center, factor };
        break;
    }
    return { request, plan: planPolygonTransform(scene, resolved, id, request) };
  }, [scene, resolved, id, kind, from, to, center, factor, parsed?.ok]);
  const plan = draft?.plan;
  const submit = () => {
    if (!draft?.plan.ok) return;
    const { request } = draft;
    dispatch({ type: 'transform-polygon', id, request });
    onClose();
  };
  const pointField = (label: string, value: string, onChange: (value: string) => void) => (
    <Field label={label}>
      <OperandSelect operand="point" retainSource value={value} options={options} ariaLabel={label} onChange={onChange} />
    </Field>
  );

  return (
    <section className="derived-form" aria-label={tr('Построение образа')}>
      <div className="construction-operation__head">
        <strong>{tr('Построение образа')}</strong>
        <Button size="sm" variant="ghost" onClick={onClose}>
          {tr('Отмена')}
        </Button>
      </div>
      <Field label={methodLabel}>
        <Select ariaLabel={methodLabel} value={kind} options={METHODS} onChange={setKind} />
      </Field>
      {kind === 'translation' ? (
        <>
          {pointField(tr('Начало вектора переноса'), from, setFrom)}
          {pointField(tr('Конец вектора переноса'), to, setTo)}
        </>
      ) : (
        pointField(tr('Центр преобразования'), center, setCenter)
      )}
      {kind === 'homothety' ? (
        <>
          <Field label={factorLabel} error={factorError} errorId={factorErrorId}>
            <TextInput
              ariaLabel={factorLabel}
              ariaDescribedBy={factorError ? factorErrorId : undefined}
              value={factor}
              onChange={setFactor}
              onEnter={submit}
              invalid={Boolean(factorError)}
              mono
            />
          </Field>
          <div className="derived-form__row derived-form__row--ratio" role="group" aria-label={factorLabel}>
            {[
              ['-2', '−2'],
              ['-1/2', '−1/2'],
              ['1/2', '1/2'],
              ['2', '2'],
            ].map(([value, label]) => (
              <Button key={value} size="sm" active={factor === value} onClick={() => setFactor(value)}>
                {label}
              </Button>
            ))}
          </div>
        </>
      ) : null}
      <AddSubmit>
        {plan?.ok === false ? (
          <p className="hint" role="status">
            {plan.reason}
          </p>
        ) : null}
        <Button variant="primary" disabled={!plan?.ok} onClick={submit}>
          {plan?.ok && plan.scene === scene ? tr('Открыть образ') : tr('Построить образ')}
        </Button>
      </AddSubmit>
    </section>
  );
}
