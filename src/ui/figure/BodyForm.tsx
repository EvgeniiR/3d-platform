import { OperandSelect } from './OperandSelect';
import { tr } from '../../i18n/messages';
/** The add form of a round body. */

import { displayName } from '../../math/format';
import { type ReactNode, useId, useMemo, useState } from 'react';
import { faceName } from '../../model/sceneNames';
import type { FigureFace } from '../../model/figure';
import type { BodyRadius, NewBody, ResolvedScene, Scene, SceneBody } from '../../model/types';
import { faceCircleSupport } from '../../app/circleConstructions';
import type { Action } from '../../app/store';
import { Button, Field, Select, TextInput } from '../atoms';
import { positiveLengthError } from '../../model/templateGeometry';
import { AddSubmit } from './addSubmit';
import { BoxBodyFields } from './BoxBodyFields';

type RadiusKind = BodyRadius['kind'];

const BODY_ANCHORS: Record<SceneBody['kind'], { key: string; label: string }[]> = {
  cylinder: [
    { key: 'base', label: tr('Центр нижнего основания') },
    { key: 'top', label: tr('Центр верхнего основания') },
  ],
  cone: [
    { key: 'base', label: tr('Центр основания') },
    { key: 'apex', label: tr('Вершина') },
  ],
  sphere: [{ key: 'center', label: tr('Центр') }],
};

/**
 * A new round body.
 *
 * The radius here is the same kind of definition as everything else in the scene: «радиус
 * вписанной окружности основания» (the radius of the base's inscribed circle) survives a change
 * of the pyramid's dimensions, and a number inscribed into it does not. So the kind of radius is
 * chosen on a par with the kind of body.
 */
export function BodyForm({
  scene,
  resolved,
  faces,
  dispatch,
}: {
  scene: Scene;
  resolved: ResolvedScene;
  faces: readonly FigureFace[];
  dispatch: (action: Action) => void;
}): ReactNode {
  const [solid, setSolid] = useState<SceneBody['kind'] | 'cube' | 'box'>('cylinder');
  // A cube and a cuboid are polyhedra on points with their own fields; the rest are round bodies.
  const kind: SceneBody['kind'] = solid === 'cube' || solid === 'box' ? 'cylinder' : solid;
  const [anchors, setAnchors] = useState<Record<string, string>>({});
  const [radiusKind, setRadiusKind] = useState<RadiusKind>('expr');
  const [radiusExpr, setRadiusExpr] = useState('2');
  const [radiusPoint, setRadiusPoint] = useState('');
  const [radiusFace, setRadiusFace] = useState('');
  const radiusErrorId = useId();

  const pointOptions = useMemo(
    () => [{ value: '', label: tr('— точка —') }, ...scene.points.map((point) => ({ value: point.id, label: displayName(point.name) }))],
    [scene.points],
  );
  const faceChoices = useMemo(() => {
    if (radiusKind !== 'face-incircle' && radiusKind !== 'face-circumcircle') return [];
    return faces
      .map((face) => ({ face, support: faceCircleSupport(radiusKind, face.positions) }))
      .filter((choice) => choice.support.supported);
  }, [faces, radiusKind]);

  const needed = BODY_ANCHORS[kind];
  const filled = needed.every((anchor) => (anchors[anchor.key] ?? '') !== '');
  const distinct = new Set(needed.map((anchor) => anchors[anchor.key])).size === needed.length;
  const radiusError = radiusKind === 'expr' ? positiveLengthError(radiusExpr, tr('Радиус')) : null;
  const radiusReady =
    radiusKind === 'expr'
      ? radiusError === null
      : radiusKind === 'to-point'
        ? radiusPoint !== '' && radiusPoint !== anchors[needed[0].key]
        : radiusFace !== '';

  const radiusOf = (): BodyRadius | null => {
    if (radiusKind === 'expr') return { kind: 'expr', value: radiusExpr };
    if (radiusKind === 'to-point') {
      // The measurement always starts from the body's own reference point: «радиус шара равен OA».
      const from = anchors[needed[0].key];
      return from && radiusPoint ? { kind: 'to-point', from, to: radiusPoint } : null;
    }
    const face = faceChoices.find((choice) => choice.face.ids.join('|') === radiusFace);
    return face ? { kind: radiusKind, refs: [...face.face.ids] } : null;
  };

  const add = () => {
    const radius = radiusOf();
    if (!radius || !filled || !distinct || !radiusReady) return;
    const body: NewBody | null =
      kind === 'sphere'
        ? { kind: 'sphere', center: anchors.center, radius }
        : kind === 'cylinder'
          ? { kind: 'cylinder', base: anchors.base, top: anchors.top, radius }
          : { kind: 'cone', base: anchors.base, apex: anchors.apex, radius };
    if (body) dispatch({ type: 'add-body', body });
  };

  return (
    <div className="derived-form">
      <Field label={tr('Новое тело')}>
        <Select
          value={solid}
          onChange={(next) => {
            setSolid(next);
            setAnchors({});
          }}
          options={[
            { value: 'cylinder', label: tr('цилиндр') },
            { value: 'cone', label: tr('конус') },
            { value: 'sphere', label: tr('шар') },
            { value: 'cube', label: tr('куб') },
            { value: 'box', label: tr('прямоугольный параллелепипед') },
          ]}
          ariaLabel={tr('Вид тела')}
        />
      </Field>

      {solid === 'cube' || solid === 'box' ? (
        <BoxBodyFields scene={scene} resolved={resolved} faces={faces} shape={solid} dispatch={dispatch} />
      ) : (
        <>
          {needed.map((anchor) => (
            <Field key={anchor.key} label={anchor.label}>
              <OperandSelect
                operand="point"
                value={anchors[anchor.key] ?? ''}
                onChange={(value) => setAnchors((prev) => ({ ...prev, [anchor.key]: value }))}
                options={pointOptions}
                ariaLabel={anchor.label}
              />
            </Field>
          ))}

          <Field label={tr('Радиус')}>
            <Select
              value={radiusKind}
              onChange={(value) => setRadiusKind(value as RadiusKind)}
              options={[
                { value: 'expr', label: tr('числом или выражением') },
                { value: 'to-point', label: tr('расстоянием до точки') },
                { value: 'face-incircle', label: tr('вписанной окружностью грани') },
                { value: 'face-circumcircle', label: tr('описанной окружностью грани') },
              ]}
              ariaLabel={tr('Способ задания радиуса')}
            />
          </Field>

          {radiusKind === 'expr' ? (
            <Field label={tr('Радиус тела')} error={radiusError} errorId={radiusErrorId}>
              <TextInput
                mono
                value={radiusExpr}
                invalid={radiusError !== null}
                onChange={setRadiusExpr}
                onEnter={add}
                ariaLabel={tr('Радиус тела')}
                ariaDescribedBy={radiusErrorId}
              />
            </Field>
          ) : radiusKind === 'to-point' ? (
            <OperandSelect
              operand="point"
              value={radiusPoint}
              onChange={setRadiusPoint}
              options={pointOptions}
              ariaLabel={tr('Точка на поверхности')}
            />
          ) : (
            <OperandSelect
              operand="face"
              value={radiusFace}
              onChange={setRadiusFace}
              options={[
                { value: '', label: tr('— выберите грань —') },
                ...faceChoices.map(({ face, support }) => ({
                  value: face.ids.join('|'),
                  label: `${faceName(scene, face.ids)} — ${support.supported ? support.label : ''}`,
                })),
              ]}
              ariaLabel={tr('Грань для радиуса')}
            />
          )}

          {filled && !distinct ? <p className="hint hint--tight">{tr('Опорные точки тела должны быть разными.')}</p> : null}
          {radiusKind === 'to-point' && radiusPoint !== '' && radiusPoint === anchors[needed[0].key] ? (
            <p className="hint hint--tight">{tr('Точка радиуса не должна совпадать с его началом.')}</p>
          ) : null}

          {/* A disabled button stayed silent about what is missing: most often it is the radius face. */}
          {!filled || !distinct || !radiusReady ? (
            <p className="hint hint--tight">
              {!filled
                ? tr('Выберите опорные точки тела.')
                : !distinct
                  ? tr('Опорные точки должны быть разными.')
                  : radiusKind === 'expr'
                    ? tr('Задайте радиус положительным числом или выражением.')
                    : radiusKind === 'to-point'
                      ? tr('Выберите точку, до которой считается радиус.')
                      : tr('Выберите грань, окружность которой задаёт радиус.')}
            </p>
          ) : null}
          <AddSubmit>
            <Button size="sm" variant="primary" disabled={!filled || !distinct || !radiusReady} onClick={add}>
              {tr('Построить тело')}
            </Button>
          </AddSubmit>
        </>
      )}
    </div>
  );
}
