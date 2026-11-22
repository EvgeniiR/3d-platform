import { useMemo, useState } from 'react';
import { tr } from '../../i18n/messages';
import { faceName, pointName } from '../../model/sceneNames';
import { canonicalFaceKey } from '../../model/sceneObjects';
import {
  developSurfaceRoute,
  routeFacesAdjacent,
  routePointOnFace,
  surfaceRouteFaces,
  type SurfaceRouteDef,
} from '../../model/surfaceRoute';
import type { FigureFace } from '../../model/figure';
import { Button, Field } from '../atoms';
import { AddSubmit } from './addSubmit';
import { OperandSelect } from './OperandSelect';
import { ContextPanelHeader } from './panelParts';
import type { FigurePanelProps } from './types';

export function SurfaceRouteInspector({ backLabel, onClose, ...props }: FigurePanelProps & { backLabel: string; onClose: () => void }) {
  const sourceKeys = props.selections.flatMap((selection) => (selection.kind === 'face' ? [canonicalFaceKey(selection.ids)] : []));
  return (
    <div className="context-panel object-inspector" data-figure-route="inspector">
      <ContextPanelHeader title={tr('Маршрут по поверхности')} backLabel={backLabel} onBack={onClose} focusTitle />
      <div className="object-inspector__body">
        <SurfaceRouteForm {...props} sourceKeys={sourceKeys} beforeSubmit={onClose} />
      </div>
    </div>
  );
}

export function SurfaceRouteForm({
  state,
  faces,
  resolved,
  dispatch,
  sourceKeys,
  beforeSubmit,
}: FigurePanelProps & { sourceKeys?: readonly string[]; beforeSubmit?: () => void }) {
  const [firstFaceKey, setFirstFace] = useState(sourceKeys?.[0] ?? '');
  const [secondFaceKey, setSecondFace] = useState(sourceKeys?.[1] ?? '');
  const retainSource = sourceKeys ? true : undefined;
  const [fromId, setFrom] = useState('');
  const [toId, setTo] = useState('');
  const scene = state.scene;

  const firstFaces = useMemo(() => surfaceRouteFaces(faces), [faces]);
  const keyOf = (face: FigureFace) => canonicalFaceKey(face.ids);
  const firstFace = firstFaces.find((face) => keyOf(face) === firstFaceKey);
  const secondFaces = firstFace ? firstFaces.filter((candidate) => routeFacesAdjacent(firstFace, candidate)) : [];
  const secondFace = secondFaces.find((face) => keyOf(face) === secondFaceKey);

  const faceOptions = (choices: readonly FigureFace[]) => [
    { value: '', label: tr('— выберите грань —') },
    ...choices.map((face) => ({ value: keyOf(face), label: faceName(scene, face.ids) })),
  ];
  const pointOptions = (face: FigureFace | undefined) => [
    { value: '', label: tr('— выберите точку —') },
    ...resolved.valid.flatMap((point) =>
      face && routePointOnFace(face, point.position) ? [{ value: point.id, label: pointName(scene, point.id) }] : [],
    ),
  ];
  const fromOptions = pointOptions(firstFace);
  const toOptions = pointOptions(secondFace);
  const from = fromOptions.some((option) => option.value === fromId) && fromId ? resolved.byId.get(fromId)?.position : null;
  const to = toOptions.some((option) => option.value === toId) && toId ? resolved.byId.get(toId)?.position : null;
  const def: SurfaceRouteDef | null =
    firstFace && secondFace && from && to
      ? { kind: 'surface-route-crossing', firstFace: firstFace.ids, secondFace: secondFace.ids, from: fromId, to: toId }
      : null;
  const plan = def && from && to ? developSurfaceRoute(def, faces, from, to) : null;

  if (!firstFaces.length)
    return <p className="field-error">{tr('Для маршрута нужны две прямоугольные грани многогранника с общим ребром.')}</p>;

  const firstLabel = tr('Грань начала маршрута');
  const secondLabel = tr('Грань конца маршрута');
  const fromLabel = tr('Начало маршрута');
  const toLabel = tr('Конец маршрута');
  return (
    <div className="derived-form">
      <p className="hint">
        {tr('Выберите две прямоугольные грани с общим ребром и по точке на каждой. На развёртке этих граней маршрут станет отрезком.')}
      </p>
      <Field label={firstLabel}>
        <OperandSelect
          operand="face"
          retainSource={retainSource}
          ariaLabel={firstLabel}
          value={firstFace ? firstFaceKey : ''}
          onChange={(value) => {
            setFirstFace(value);
            setFrom('');
          }}
          options={faceOptions(firstFaces)}
        />
      </Field>
      <Field label={fromLabel}>
        <OperandSelect
          operand="point"
          retainSource={retainSource}
          ariaLabel={fromLabel}
          disabled={!firstFace}
          value={from ? fromId : ''}
          onChange={setFrom}
          options={fromOptions}
        />
      </Field>
      <Field label={secondLabel}>
        <OperandSelect
          operand="face"
          retainSource={retainSource}
          ariaLabel={secondLabel}
          disabled={!firstFace}
          value={secondFace ? secondFaceKey : ''}
          onChange={(value) => {
            setSecondFace(value);
            setTo('');
          }}
          options={faceOptions(secondFaces)}
        />
      </Field>
      <Field label={toLabel}>
        <OperandSelect
          operand="point"
          retainSource={retainSource}
          ariaLabel={toLabel}
          disabled={!secondFace}
          value={to ? toId : ''}
          onChange={setTo}
          options={toOptions}
        />
      </Field>
      {plan && !plan.ok ? <p className="field-error">{plan.reason}</p> : null}
      <AddSubmit>
        <Button
          variant="primary"
          disabled={!plan?.ok}
          onClick={() => {
            if (!def || !plan?.ok) return;
            beforeSubmit?.();
            dispatch({ type: 'add-derived-point', def, reveal: true });
          }}
        >
          {tr('Построить маршрут')}
        </Button>
      </AddSubmit>
    </div>
  );
}
