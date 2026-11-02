import { OperandSelect } from './OperandSelect';
import { tr } from '../../i18n/messages';
/** The add form of a circle of a face. */

import { type ReactNode, useMemo, useState } from 'react';
import { faceName } from '../../model/sceneNames';
import type { FigureFace } from '../../model/figure';
import type { Scene, SceneCircle } from '../../model/types';
import { faceCircleOffer } from '../../app/circleConstructions';
import type { Action } from '../../app/store';
import { Button, Field, Select } from '../atoms';
import { AddSubmit } from './addSubmit';

/**
 * A new circle of a face.
 *
 * The construction creates the circle and its centre in one history step — the teacher needs
 * both — but they are deleted separately: the centre stays as a point among the points.
 */
export function CircleForm({
  scene,
  faces,
  dispatch,
}: {
  scene: Scene;
  faces: readonly FigureFace[];
  dispatch: (action: Action) => void;
}): ReactNode {
  const [kind, setKind] = useState<SceneCircle['kind']>('face-incircle');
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
    <div className="derived-form">
      <Field label={tr('Новая окружность')}>
        <Select
          value={kind}
          onChange={(next) => {
            // A face that has a circumscribed circle need not have an inscribed one.
            setKind(next as SceneCircle['kind']);
            setFaceKey('');
          }}
          options={[
            { value: 'face-incircle', label: tr('вписанная в грань') },
            { value: 'face-circumcircle', label: tr('описанная около грани') },
          ]}
          ariaLabel={tr('Вид окружности')}
        />
      </Field>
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
    </div>
  );
}
