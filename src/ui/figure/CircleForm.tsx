import { OperandSelect } from './OperandSelect';
import { tr } from '../../i18n/messages';
/** Construct a circle from a face, three points, or a center and radius in a plane. */

import { type ReactNode, useId, useMemo, useState } from 'react';
import { circleRadiusValue } from '../../model/circles';
import { faceName, pointName } from '../../model/sceneNames';
import type { FigureFace } from '../../model/figure';
import {
  SPACE_TARGET,
  type CircleDefinition,
  type CircleRadius,
  type FaceCircleKind,
  type ResolvedScene,
  type Scene,
} from '../../model/types';
import { sectionPlaneName } from '../../model/sceneWording';
import { auxiliaryCircleOffer, faceCircleOffer } from '../../app/circleConstructions';
import type { Action } from '../../app/store';
import { Button, Field, Select, TextInput } from '../atoms';
import { AddSubmit } from './addSubmit';

interface CircleFormProps {
  scene: Scene;
  resolved: ResolvedScene;
  faces: readonly FigureFace[];
  dispatch: (action: Action) => void;
}

export function CircleForm({ scene, resolved, faces, dispatch }: CircleFormProps): ReactNode {
  const [preferredKind, setKind] = useState<CircleDefinition['kind']>('face-incircle');
  const hasFaces = faces.length > 0;
  const kind = !hasFaces && (preferredKind === 'face-incircle' || preferredKind === 'face-circumcircle') ? 'three-point' : preferredKind;
  return (
    <div className="derived-form">
      <Field label={tr('Новая окружность')}>
        <Select
          value={kind}
          onChange={(next) => setKind(next as CircleDefinition['kind'])}
          options={[
            ...(hasFaces
              ? [
                  { value: 'face-incircle', label: tr('вписанная в грань') },
                  { value: 'face-circumcircle', label: tr('описанная около грани') },
                ]
              : []),
            { value: 'three-point', label: tr('через три точки') },
            { value: 'center-radius', label: tr('по центру и радиусу в плоскости') },
          ]}
          ariaLabel={tr('Вид окружности')}
        />
      </Field>
      {kind === 'face-incircle' || kind === 'face-circumcircle' ? (
        <FaceCircleFields key={kind} scene={scene} faces={faces} kind={kind} dispatch={dispatch} />
      ) : (
        <AuxiliaryCircleFields key={kind} scene={scene} resolved={resolved} kind={kind} dispatch={dispatch} />
      )}
    </div>
  );
}

function FaceCircleFields({
  scene,
  faces,
  kind,
  dispatch,
}: Pick<CircleFormProps, 'scene' | 'faces' | 'dispatch'> & { kind: FaceCircleKind }): ReactNode {
  const [faceKey, setFaceKey] = useState('');

  // What each face offers is the platform's one answer (`faceCircleOffer`), the same the face's own actions give.
  const choices = useMemo(
    () => faces.map((face) => ({ face, ...faceCircleOffer(scene, kind, face.ids, face.positions) })),
    [faces, kind, scene],
  );
  const available = choices.filter((choice) => choice.support.supported && !choice.existing);
  const chosen = available.find((choice) => choice.face.ids.join('|') === faceKey);
  // A face has one name on the platform (`faceName`): the stored winding of its vertices would
  // call the same face «DCBA» here and «ABCD» everywhere else.
  const nameOfFace = (ids: readonly string[]) => faceName(scene, ids);

  return (
    <>
      <OperandSelect
        operand="face"
        value={faceKey}
        onChange={setFaceKey}
        options={[
          { value: '', label: tr('— выберите грань —') },
          ...available.map(({ face, support }) => ({
            value: face.ids.join('|'),
            label: `${nameOfFace(face.ids)} — ${support.supported ? support.label : ''}`,
          })),
        ]}
        ariaLabel={tr('Грань для окружности')}
      />
      {choices
        .filter((choice) => !choice.support.supported)
        .map(({ face, support }) => (
          <p className="hint hint--tight" key={face.ids.join('|')}>
            {nameOfFace(face.ids)}: {support.supported ? '' : support.reason}
          </p>
        ))}
      {available.length === 0 && choices.some((choice) => choice.support.supported) ? (
        <p className="hint hint--tight">{tr('Все доступные окружности этого вида уже построены.')}</p>
      ) : null}
      <AddSubmit>
        <Button
          size="sm"
          variant="primary"
          disabled={!chosen}
          onClick={() => {
            if (!chosen) return;
            dispatch({ type: 'add-face-circle', kind, refs: [...chosen.face.ids] });
            setFaceKey('');
          }}
        >
          {tr('Построить окружность')}
        </Button>
      </AddSubmit>
    </>
  );
}

function AuxiliaryCircleFields({
  scene,
  resolved,
  kind,
  dispatch,
}: Pick<CircleFormProps, 'scene' | 'resolved' | 'dispatch'> & { kind: 'three-point' | 'center-radius' }): ReactNode {
  const [refs, setRefs] = useState<[string, string, string]>(['', '', '']);
  const [planeKey, setPlaneKey] = useState('');
  const [center, setCenter] = useState('');
  const [radiusKind, setRadiusKind] = useState<CircleRadius['kind']>('expr');
  const [radiusText, setRadiusText] = useState('');
  const [radiusFrom, setRadiusFrom] = useState('');
  const [radiusTo, setRadiusTo] = useState('');
  const radiusErrorId = useId();
  const pointOptions = resolved.valid.map((point) => ({ value: point.id, label: pointName(scene, point.id) }));
  const planeOptions = scene.sections
    .filter((section) => section.target === SPACE_TARGET)
    .map((plane) => ({ value: `section:${plane.id}`, label: sectionPlaneName(scene, plane) }));
  const radiusValue = kind === 'center-radius' && radiusKind === 'expr' && radiusText.trim() ? circleRadiusValue(radiusText) : null;
  const radiusError = typeof radiusValue === 'string' ? radiusValue : null;
  const radius: CircleRadius | null =
    radiusKind === 'expr'
      ? radiusValue && !radiusError
        ? { kind: 'expr', value: radiusText }
        : null
      : radiusFrom && radiusTo
        ? { kind: 'to-point', from: radiusFrom, to: radiusTo }
        : null;
  const planeId = planeOptions.some((option) => option.value === planeKey) ? planeKey.slice('section:'.length) : null;
  const definition =
    kind === 'three-point'
      ? refs.every(Boolean)
        ? { kind, refs }
        : null
      : center && planeId && radius
        ? { kind, center, planeId, radius }
        : null;
  const offer = definition ? auxiliaryCircleOffer(scene, resolved, definition) : null;
  const build = () => {
    if (offer?.ok && definition) dispatch({ type: 'add-auxiliary-circle', definition });
  };

  return (
    <>
      {kind === 'three-point' ? (
        [tr('Первая точка окружности'), tr('Вторая точка окружности'), tr('Третья точка окружности')].map((label, index) => (
          <Field key={label} label={label}>
            <OperandSelect
              operand="point"
              value={refs[index]}
              onChange={(id) =>
                setRefs((previous) => {
                  const next = [...previous] as typeof refs;
                  next[index] = id;
                  return next;
                })
              }
              options={[
                { value: '', label: tr('— точка —') },
                ...pointOptions.filter((choice) => !refs.some((ref, at) => ref === choice.value && index !== at)),
              ]}
              ariaLabel={label}
            />
          </Field>
        ))
      ) : (
        <>
          <Field label={tr('Плоскость окружности')}>
            <OperandSelect
              operand="plane"
              value={planeKey}
              onChange={setPlaneKey}
              options={[{ value: '', label: tr('— плоскость —') }, ...planeOptions]}
              ariaLabel={tr('Плоскость окружности')}
            />
          </Field>
          {planeOptions.length === 0 ? <p className="hint hint--tight">{tr('Сначала постройте плоскость в пространстве.')}</p> : null}
          <Field label={tr('Центр окружности')}>
            <OperandSelect
              operand="point"
              value={center}
              onChange={setCenter}
              options={[{ value: '', label: tr('— точка —') }, ...pointOptions]}
              ariaLabel={tr('Центр окружности')}
            />
          </Field>
          <Field label={tr('Способ задания радиуса')}>
            <Select
              value={radiusKind}
              onChange={(next) => setRadiusKind(next as CircleRadius['kind'])}
              options={[
                { value: 'expr', label: tr('числом или выражением') },
                { value: 'to-point', label: tr('расстоянием между двумя точками') },
              ]}
              ariaLabel={tr('Способ задания радиуса')}
            />
          </Field>
          {radiusKind === 'expr' ? (
            <Field label={tr('Радиус окружности')} error={radiusError} errorId={radiusErrorId}>
              <TextInput
                value={radiusText}
                onChange={setRadiusText}
                onEnter={build}
                invalid={radiusError !== null}
                ariaLabel={tr('Радиус окружности')}
                ariaDescribedBy={radiusErrorId}
                mono
              />
            </Field>
          ) : (
            <>
              <Field label={tr('Первая точка расстояния')}>
                <OperandSelect
                  operand="point"
                  value={radiusFrom}
                  onChange={setRadiusFrom}
                  options={[{ value: '', label: tr('— точка —') }, ...pointOptions.filter((point) => point.value !== radiusTo)]}
                  ariaLabel={tr('Первая точка расстояния')}
                />
              </Field>
              <Field label={tr('Вторая точка расстояния')}>
                <OperandSelect
                  operand="point"
                  value={radiusTo}
                  onChange={setRadiusTo}
                  options={[{ value: '', label: tr('— точка —') }, ...pointOptions.filter((point) => point.value !== radiusFrom)]}
                  ariaLabel={tr('Вторая точка расстояния')}
                />
              </Field>
            </>
          )}
        </>
      )}
      {offer && !offer.ok ? (
        <p className="hint hint--tight" role="status">
          {offer.reason}
        </p>
      ) : null}
      <AddSubmit>
        <Button size="sm" variant="primary" disabled={!offer?.ok} onClick={build}>
          {tr('Построить окружность')}
        </Button>
      </AddSubmit>
    </>
  );
}
