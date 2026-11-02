import { OperandSelect } from './OperandSelect';
import { tr } from '../../i18n/messages';
/** The fields of a cube or a rectangular cuboid built on a rectangle of the scene. */

import { displayName } from '../../math/format';
import { type ReactNode, useId, useMemo, useState } from 'react';
import type { FigureFace } from '../../model/figure';
import { faceName, pointName } from '../../model/sceneNames';
import type { OffsetLength, ResolvedScene, Scene } from '../../model/types';
import { baseShape, outwardSide, planBox, type BoxRequest } from '../../app/polyhedronConstructions';
import type { Action } from '../../app/store';
import { positiveLengthError } from '../../model/templateGeometry';
import { Button, Field, Select, TextInput } from '../atoms';
import { AddSubmit } from './addSubmit';

type SideKind = 'out' | 'in' | 'same' | 'other';
type HeightKind = 'expr' | 'to-point';

const BY_POINTS = 'points';

/**
 * A cube or a cuboid is a polyhedron on eight points, four of which this form makes: the base is
 * a face of the figure or four points, the tops are raised perpendicular to it (`normal-offset`).
 * The button asks the planner the reducer asks (D-072), so what it refuses here is what the
 * action would refuse, in the same sentence.
 */
export function BoxBodyFields({
  scene,
  resolved,
  faces,
  shape,
  dispatch,
}: {
  scene: Scene;
  resolved: ResolvedScene;
  faces: readonly FigureFace[];
  shape: 'cube' | 'box';
  dispatch: (action: Action) => void;
}): ReactNode {
  const [baseKey, setBaseKey] = useState('');
  const [corners, setCorners] = useState<string[]>(['', '', '', '']);
  const [heightKind, setHeightKind] = useState<HeightKind>('expr');
  const [heightExpr, setHeightExpr] = useState('2');
  const [heightEnds, setHeightEnds] = useState<[string, string]>(['', '']);
  const [sideKind, setSideKind] = useState<SideKind | null>(null);
  const [sidePoint, setSidePoint] = useState('');
  const heightErrorId = useId();

  const pointOptions = useMemo(
    () => [{ value: '', label: tr('— точка —') }, ...scene.points.map((point) => ({ value: point.id, label: displayName(point.name) }))],
    [scene.points],
  );
  // Only a face that is a rectangle (a square, for a cube) is offered, decided exactly.
  const faceChoices = useMemo(
    () =>
      faces.filter((face) => {
        const found = baseShape(face.positions);
        return shape === 'cube' ? found === 'square' : found !== null;
      }),
    [faces, shape],
  );

  const onFace = faceChoices.find((face) => face.ids.join('|') === baseKey);
  const base: string[] | null = onFace ? [...onFace.ids] : baseKey === BY_POINTS && corners.every((id) => id !== '') ? corners : null;
  const outward = onFace && base ? outwardSide(scene, resolved, base) : null;
  const effectiveSide: SideKind = sideKind ?? (outward ? 'out' : 'same');

  const side = ((): BoxRequest['side'] | null => {
    if (effectiveSide === 'out') return outward ? { point: outward.point, opposite: true } : null;
    if (effectiveSide === 'in') return outward ? { point: outward.point, opposite: false } : null;
    return sidePoint === '' ? null : { point: sidePoint, opposite: effectiveSide === 'other' };
  })();

  const heightError = heightKind === 'expr' ? positiveLengthError(heightExpr, tr('Высота')) : null;
  const height: OffsetLength | undefined =
    shape === 'cube'
      ? undefined
      : heightKind === 'expr'
        ? heightError === null
          ? { kind: 'expr', value: heightExpr }
          : undefined
        : heightEnds[0] !== '' && heightEnds[1] !== ''
          ? { kind: 'to-point', from: heightEnds[0], to: heightEnds[1] }
          : undefined;

  const request: BoxRequest | null =
    base && base.length === 4 && side && (shape === 'cube' || height)
      ? { shape, base: [base[0], base[1], base[2], base[3]], ...(height ? { height } : {}), side }
      : null;
  const plan = request ? planBox(scene, resolved, request) : null;

  const missing = !base
    ? tr('Выберите основание: грань фигуры или четыре точки.')
    : !side
      ? tr('Выберите сторону, на которую строится тело.')
      : shape === 'box' && !height
        ? tr('Задайте высоту положительным числом или двумя точками.')
        : null;
  const reason = missing ?? (plan && !plan.ok ? plan.reason : null);

  const add = () => {
    if (request && plan?.ok) dispatch({ type: 'add-box', request });
  };

  if (scene.points.length < 4) {
    return <p className="hint">{tr('Нужны четыре точки основания: выберите грань фигуры или постройте точки.')}</p>;
  }

  const sideOptions: { value: SideKind; label: string }[] = [
    ...(outward
      ? [
          { value: 'out' as const, label: tr('наружу от фигуры') },
          { value: 'in' as const, label: tr('внутрь фигуры') },
        ]
      : []),
    { value: 'same', label: tr('по ту же сторону, что точка') },
    { value: 'other', label: tr('по другую сторону от точки') },
  ];

  return (
    <>
      <Field label={tr('Основание')}>
        <OperandSelect
          operand="face"
          value={baseKey}
          onChange={(next) => {
            setBaseKey(next);
            setSideKind(null);
          }}
          options={[
            { value: '', label: tr('— выберите основание —') },
            ...faceChoices.map((face) => ({ value: face.ids.join('|'), label: tr('грань {{0}}', [faceName(scene, face.ids)]) })),
            { value: BY_POINTS, label: tr('по четырём точкам') },
          ]}
          ariaLabel={tr('Основание')}
        />
      </Field>

      {baseKey === BY_POINTS
        ? corners.map((corner, index) => (
            <Field key={index} label={tr('Вершина основания {{0}}', [index + 1])}>
              <OperandSelect
                operand="point"
                value={corner}
                onChange={(next) => setCorners((previous) => previous.map((item, at) => (at === index ? next : item)))}
                options={pointOptions}
                ariaLabel={tr('Вершина основания {{0}}', [index + 1])}
              />
            </Field>
          ))
        : null}

      {shape === 'cube' ? (
        base ? (
          <p className="hint hint--tight">
            {tr('Ребро куба равно стороне основания {{0}}.', [pointName(scene, base[0]) + pointName(scene, base[1])])}
          </p>
        ) : null
      ) : (
        <>
          <Field label={tr('Высота')}>
            <Select
              value={heightKind}
              onChange={setHeightKind}
              options={[
                { value: 'expr', label: tr('числом или выражением') },
                { value: 'to-point', label: tr('расстоянием между точками') },
              ]}
              ariaLabel={tr('Способ задания высоты')}
            />
          </Field>
          {heightKind === 'expr' ? (
            <Field label={tr('Высота параллелепипеда')} error={heightError} errorId={heightErrorId}>
              <TextInput
                mono
                value={heightExpr}
                invalid={heightError !== null}
                onChange={setHeightExpr}
                onEnter={add}
                ariaLabel={tr('Высота параллелепипеда')}
                ariaDescribedBy={heightErrorId}
              />
            </Field>
          ) : (
            [0, 1].map((end) => (
              <OperandSelect
                operand="point"
                key={end}
                value={heightEnds[end]}
                onChange={(next) => setHeightEnds((previous) => (end === 0 ? [next, previous[1]] : [previous[0], next]))}
                options={pointOptions}
                ariaLabel={end === 0 ? tr('Начало высоты') : tr('Конец высоты')}
              />
            ))
          )}
        </>
      )}

      <Field label={tr('Сторона')}>
        <Select value={effectiveSide} onChange={setSideKind} options={sideOptions} ariaLabel={tr('Сторона')} />
      </Field>
      {effectiveSide === 'same' || effectiveSide === 'other' ? (
        <OperandSelect
          operand="point"
          value={sidePoint}
          onChange={setSidePoint}
          options={pointOptions}
          ariaLabel={tr('Точка, задающая сторону')}
        />
      ) : null}

      {reason ? <p className="hint hint--tight">{reason}</p> : null}
      <AddSubmit>
        <Button size="sm" variant="primary" disabled={!plan?.ok} onClick={add}>
          {tr('Построить тело')}
        </Button>
      </AddSubmit>
    </>
  );
}
