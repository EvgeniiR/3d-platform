import { FormOperandContext, OperandSelect } from './OperandSelect';
import { tr } from '../../i18n/messages';
/** The add form of a point: the way of defining it and the fields that way needs. */

import { displayName } from '../../math/format';
import { useContext, useId, useMemo, useState, type ReactNode } from 'react';
import { tryParseExact } from '../../math/parse';
import { faceSupport } from '../../model/faceCircles';
import type { FigureFace } from '../../model/figure';
import { faceName } from '../../model/sceneNames';
import { findPointByDefinition } from '../../model/sceneObjects';
import { describeBody } from '../../model/sceneWording';
import type { ResolvedScene, Scene } from '../../model/types';
import type { Action } from '../../app/store';
import { measuredLabel, type MeasureScale } from '../../math/dimension';
import { Button, Field, Segmented, Select, TextInput } from '../atoms';
import { AddSubmit } from './addSubmit';
import {
  INITIAL_POINT_INPUTS,
  bodyAnglesStatus,
  bodyFitsKind,
  coneSphereStatus,
  isFaceKind,
  pendingPointDefinition,
  pointFormReady,
  pointKindNeeds,
  pointKindPrerequisite,
  polyhedronCenterOf,
  polyhedronSphereOf,
  ratioInputStatus,
  sphereOfKind,
  triangleStatus,
  type DerivedKind,
  type DerivedPointInputs,
} from './derivedPoint';

/** What has to be asked of the user for each way of defining a point. */
const POINT_KIND_OPTIONS: { value: DerivedKind; label: string; group: string }[] = [
  { value: 'coords', label: tr('по координатам'), group: tr('Свободная точка') },
  { value: 'midpoint', label: tr('середина отрезка'), group: tr('На отрезке') },
  { value: 'ratio', label: tr('делит отрезок в отношении'), group: tr('На отрезке') },
  { value: 'polyhedron-center', label: tr('центр многогранника'), group: tr('Центры фигуры') },
  { value: 'insphere-center', label: tr('центр вписанного шара'), group: tr('Центры фигуры') },
  { value: 'circumsphere-center', label: tr('центр описанного шара'), group: tr('Центры фигуры') },
  { value: 'face-center', label: tr('центр грани'), group: tr('Центры грани') },
  { value: 'face-incenter', label: tr('центр вписанной окружности грани'), group: tr('Центры грани') },
  { value: 'face-circumcenter', label: tr('центр описанной окружности грани'), group: tr('Центры грани') },
  { value: 'triangle-centroid', label: tr('центр тяжести треугольника'), group: tr('Треугольник') },
  { value: 'triangle-incentre', label: tr('центр вписанной окружности треугольника'), group: tr('Треугольник') },
  { value: 'triangle-circumcentre', label: tr('центр описанной окружности треугольника'), group: tr('Треугольник') },
  { value: 'triangle-orthocentre', label: tr('ортоцентр треугольника'), group: tr('Треугольник') },
  { value: 'foot-plane', label: tr('проекция точки на плоскость грани'), group: tr('Проекции и симметрия') },
  { value: 'foot-line', label: tr('проекция точки на прямую'), group: tr('Проекции и симметрия') },
  { value: 'reflect-point', label: tr('симметрия относительно точки'), group: tr('Проекции и симметрия') },
  { value: 'reflect-plane', label: tr('симметрия относительно плоскости грани'), group: tr('Проекции и симметрия') },
  { value: 'rim-angle', label: tr('точка окружности основания под углом'), group: tr('Круглые тела') },
  { value: 'side-angle', label: tr('точка боковой поверхности под углом'), group: tr('Круглые тела') },
  { value: 'sphere-angle', label: tr('точка шара по широте и долготе'), group: tr('Круглые тела') },
  { value: 'cone-insphere-center', label: tr('центр шара, вписанного в конус'), group: tr('Круглые тела') },
  { value: 'cone-circumsphere-center', label: tr('центр шара, описанного около конуса'), group: tr('Круглые тела') },
];

/** The form's inputs in one record: a patch is merged into the current values, never over a stale copy. */
function useDerivedPointInputs() {
  const [inputs, setInputs] = useState<DerivedPointInputs>(INITIAL_POINT_INPUTS);
  const update = (patch: Partial<DerivedPointInputs> | ((current: DerivedPointInputs) => Partial<DerivedPointInputs>)): void =>
    setInputs((current) => ({ ...current, ...(typeof patch === 'function' ? patch(current) : patch) }));
  return [inputs, update] as const;
}

/**
 * A new point: the way of defining it and exactly the fields that this way requires.
 *
 * The projection onto a plane and onto a line, and the symmetry about a point and about a plane,
 * are computed exactly and without roots — they are ratios of scalar products — so the foot of an
 * altitude, the point where an inscribed ball touches a face and the diametrically opposite
 * point become constructions just like the midpoint of a segment, not numbers typed by hand.
 */
export function DerivedPointForm({
  scene,
  resolved,
  faces,
  scale,
  dispatch,
}: {
  scene: Scene;
  resolved: ResolvedScene;
  faces: readonly FigureFace[];
  scale: MeasureScale;
  dispatch: (action: Action) => void;
}): ReactNode {
  const [inputs, update] = useDerivedPointInputs();
  const capture = useContext(FormOperandContext);
  const [showOperations, setShowOperations] = useState(false);
  const coordinateErrorId = useId();
  const { kind, first, second, source, faceKey, bodyId, cap, angle, latitude, share, m, n, coords } = inputs;

  const options = useMemo(
    () => [{ value: '', label: tr('— точка —') }, ...scene.points.map((p) => ({ value: p.id, label: displayName(p.name) }))],
    [scene.points],
  );
  // Offer only solids that own the selected surface: a sphere has neither a cap nor a
  // lateral surface, while latitude and longitude belong only to a sphere.
  const bodyOptions = useMemo(
    () => scene.bodies.filter((body) => bodyFitsKind(kind, body)).map((body) => ({ value: body.id, label: describeBody(scene, body) })),
    [kind, scene],
  );
  const chosenBody = scene.bodies.find((body) => body.id === bodyId && bodyFitsKind(kind, body));

  const needs = pointKindNeeds(kind);
  const center = polyhedronCenterOf(scene, resolved);
  // A face has a centre only sometimes, but a plane — always: the list depends on the way.
  const faceChoices = useMemo(
    () => (isFaceKind(kind) ? faces.map((face) => ({ face, support: faceSupport(kind, face.positions) })) : []),
    [faces, kind],
  );
  const supportedFaces = faceChoices.filter((choice) => choice.support.supported);
  const planeFaces = needs.plane ? faces : supportedFaces.map((choice) => choice.face);
  const selectedFace = planeFaces.find((face) => face.ids.join('|') === faceKey);
  const sphereKind = sphereOfKind(kind);
  const sphere = needs.polyhedronSphere && sphereKind ? polyhedronSphereOf(scene, resolved, sphereKind) : null;
  const coneStatus = needs.coneSphere && sphereKind && chosenBody ? coneSphereStatus(scene, chosenBody.id, sphereKind) : null;
  const env = { scene, chosenBody, selectedFace, centerDef: center.def, sphereDef: sphere?.def ?? null, resolved };
  const triangle = needs.triangle ? triangleStatus(inputs, resolved) : null;
  const ratio = needs.ratio ? ratioInputStatus(inputs) : null;
  const bodyAngles = bodyAnglesStatus(needs, inputs);
  const ready = pointFormReady(inputs, needs, env);

  const pendingDef = ready ? pendingPointDefinition(inputs, env) : null;
  const alreadyBuilt = pendingDef ? findPointByDefinition(scene, pendingDef) : null;
  const canAdd = ready && alreadyBuilt === null;

  const add = () => {
    if (!pendingDef) return;
    dispatch({ type: 'add-derived-point', def: pendingDef });
    update({ first: '', second: '', source: '', faceKey: '', coords: INITIAL_POINT_INPUTS.coords });
  };

  const faceOptionLabel = (face: FigureFace): string => {
    const name = faceName(scene, face.ids);
    if (!isFaceKind(kind)) return name;
    const support = faceChoices.find((choice) => choice.face === face)?.support;
    return support?.supported ? `${name} — ${support.label}` : name;
  };

  return (
    <div className="derived-form">
      <Field label={tr('Новая точка')}>
        <Select
          value={kind}
          onChange={(next) => {
            // A face that has a centre need not have an incircle, so the chosen face
            // does not carry over: leaving it would offer a face the new kind refuses.
            capture.cancel?.();
            update({ kind: next, faceKey: '' });
          }}
          options={POINT_KIND_OPTIONS.map((option) => {
            const reason = pointKindPrerequisite(option.value, scene, resolved, faces);
            return { ...option, disabled: reason !== null, label: reason ? `${option.label} — ${reason}` : option.label };
          })}
          ariaLabel={tr('Способ задания точки')}
        />
      </Field>

      <Button variant="ghost" ariaExpanded={showOperations} onClick={() => setShowOperations(!showOperations)}>
        {tr('Все способы построить точку')}
      </Button>
      {showOperations ? (
        <div className="point-operation-groups">
          {[...new Set(POINT_KIND_OPTIONS.map((option) => option.group))].map((group) => (
            <section key={group}>
              <h4>{group}</h4>
              {POINT_KIND_OPTIONS.filter((option) => option.group === group).map((option) => {
                const reason = pointKindPrerequisite(option.value, scene, resolved, faces);
                return (
                  <div key={option.value}>
                    <Button
                      variant={option.value === kind ? 'primary' : 'ghost'}
                      disabled={reason !== null}
                      onClick={() => {
                        capture.cancel?.();
                        update({ kind: option.value, faceKey: '' });
                        setShowOperations(false);
                      }}
                    >
                      {option.label}
                    </Button>
                    {reason ? <p className="hint hint--tight">{reason}</p> : null}
                  </div>
                );
              })}
            </section>
          ))}
        </div>
      ) : null}
      {pointKindPrerequisite(kind, scene, resolved, faces) ? (
        <p className="hint hint--tight" role="status">
          {pointKindPrerequisite(kind, scene, resolved, faces)}
        </p>
      ) : null}
      {needs.coords ? (
        <>
          <div className="derived-form__row derived-form__coordinates">
            {(['x', 'y', 'z'] as const).map((axis) => (
              <Field key={axis} label={measuredLabel(axis, scale)}>
                <TextInput
                  mono
                  value={coords[axis]}
                  invalid={!tryParseExact(coords[axis]).ok}
                  onChange={(value) => update((current) => ({ coords: { ...current.coords, [axis]: value } }))}
                  onEnter={() => canAdd && add()}
                  ariaLabel={tr('Координата {{0}} новой точки', [measuredLabel(axis, scale)])}
                  ariaDescribedBy={!tryParseExact(coords[axis]).ok ? `${coordinateErrorId}-${axis}` : undefined}
                />
              </Field>
            ))}
          </div>
          {(['x', 'y', 'z'] as const).map((axis) => {
            const parsed = tryParseExact(coords[axis]);
            return !parsed.ok ? (
              <p key={axis} className="field__error" id={`${coordinateErrorId}-${axis}`} role="status">
                {measuredLabel(axis, scale)}: {parsed.error}
              </p>
            ) : null;
          })}
        </>
      ) : null}

      {needs.polyhedronCenter && !alreadyBuilt ? (
        <p className="hint hint--tight">{center.support.supported ? center.support.label : center.support.reason}</p>
      ) : null}

      {sphere && !alreadyBuilt && !sphere.support.supported ? <p className="hint hint--tight">{sphere.support.reason}</p> : null}

      {needs.coneSphere ? (
        <>
          <Field label={tr('Тело')}>
            <OperandSelect
              operand="body"
              value={bodyId}
              onChange={(value) => update({ bodyId: value })}
              options={[{ value: '', label: tr('— тело —') }, ...bodyOptions]}
              ariaLabel={tr('Конус')}
            />
          </Field>
          {coneStatus && !coneStatus.ok ? <p className="hint hint--tight">{coneStatus.reason}</p> : null}
        </>
      ) : null}

      {needs.source ? (
        <Field label={needs.center ? tr('Точка, которую отражаем') : tr('Точка, которую проецируем')}>
          <OperandSelect
            operand="point"
            value={source}
            onChange={(value) => update({ source: value })}
            options={options}
            ariaLabel={tr('Исходная точка')}
          />
        </Field>
      ) : null}

      {needs.center ? (
        <Field label={tr('Центр симметрии')}>
          <OperandSelect
            operand="point"
            value={first}
            onChange={(value) => update({ first: value })}
            options={options}
            ariaLabel={tr('Центр симметрии')}
          />
        </Field>
      ) : null}

      {needs.triangle ? (
        <>
          <div className="derived-form__row">
            {(
              [
                ['source', tr('Первая вершина'), source],
                ['first', tr('Вторая вершина'), first],
                ['second', tr('Третья вершина'), second],
              ] as const
            ).map(([field, label, value]) => (
              <Field key={field} label={label}>
                <OperandSelect
                  operand="point"
                  value={value}
                  onChange={(next) => update({ [field]: next })}
                  options={options}
                  ariaLabel={label}
                />
              </Field>
            ))}
          </div>
          {triangle && !triangle.ok && triangle.reason ? <p className="hint hint--tight">{triangle.reason}</p> : null}
        </>
      ) : null}

      {needs.ends ? (
        <div className="derived-form__row">
          <Field label={tr('Первая точка')}>
            <OperandSelect
              operand="point"
              value={first}
              onChange={(value) => update({ first: value })}
              options={options}
              ariaLabel={tr('Первая точка')}
            />
          </Field>
          <Field label={tr('Вторая точка')}>
            <OperandSelect
              operand="point"
              value={second}
              onChange={(value) => update({ second: value })}
              options={options}
              ariaLabel={tr('Вторая точка')}
            />
          </Field>
        </div>
      ) : null}

      {isFaceKind(kind) || needs.plane ? (
        <>
          <OperandSelect
            operand="face"
            value={faceKey}
            onChange={(value) => update({ faceKey: value })}
            options={[
              { value: '', label: tr('— выберите грань —') },
              ...planeFaces.map((face) => ({ value: face.ids.join('|'), label: faceOptionLabel(face) })),
            ]}
            ariaLabel={needs.plane ? tr('Грань плоскости') : tr('Грань для центра')}
          />
          {faceChoices
            .filter((choice) => !choice.support.supported)
            .map(({ face, support }) => (
              <p className="hint hint--tight" key={face.ids.join('|')}>
                {faceName(scene, face.ids)}: {support.supported ? '' : support.reason}
              </p>
            ))}
        </>
      ) : null}

      {needs.body ? (
        <>
          <Field label={tr('Тело')}>
            <OperandSelect
              operand="body"
              value={bodyId}
              onChange={(value) => update({ bodyId: value })}
              options={[{ value: '', label: tr('— тело —') }, ...bodyOptions]}
              ariaLabel={tr('Круглое тело')}
            />
          </Field>
          {needs.rim && (chosenBody?.kind === 'cylinder' || chosenBody?.kind === 'frustum') ? (
            <Segmented
              value={cap}
              onChange={(value) => update({ cap: value })}
              ariaLabel={tr('Какое основание')}
              options={[
                { value: 'base', label: tr('Нижнее') },
                { value: 'top', label: tr('Верхнее') },
              ]}
            />
          ) : null}
          {needs.sphereAngle ? (
            <Field label={tr('Широта, °')}>
              <TextInput
                mono
                width="5em"
                value={latitude}
                invalid={bodyAngles.latitude !== null && (!bodyAngles.latitude.ok || bodyAngles.latitudeOutside)}
                onChange={(value) => update({ latitude: value })}
                onEnter={() => canAdd && add()}
                ariaLabel={tr('Широта на шаре')}
              />
            </Field>
          ) : null}
          <Field label={needs.sphereAngle ? tr('Долгота, °') : tr('Угол, °')}>
            <TextInput
              mono
              width="5em"
              value={angle}
              invalid={bodyAngles.angle !== null && !bodyAngles.angle.ok}
              onChange={(value) => update({ angle: value })}
              onEnter={() => canAdd && add()}
              ariaLabel={
                needs.sphereAngle ? tr('Долгота на шаре') : needs.side ? tr('Угол вокруг оси тела') : tr('Угол на окружности основания')
              }
            />
          </Field>
          {needs.side ? (
            <Field label={tr('Доля высоты от основания')}>
              <TextInput
                mono
                width="5em"
                value={share}
                invalid={bodyAngles.share !== null && (!bodyAngles.share.ok || bodyAngles.shareOutside)}
                onChange={(value) => update({ share: value })}
                onEnter={() => canAdd && add()}
                ariaLabel={tr('Доля высоты')}
              />
            </Field>
          ) : null}
          <p className="hint hint--tight">
            {needs.sphereAngle
              ? tr('Площадка поддерживает широту и долготу, кратные 15°. Широта 0° — экватор, ±90° — полюс; долгота считается от оси Ox.')
              : needs.side
                ? tr('Площадка поддерживает углы, кратные 15°. Доля 1/3 ставит точку, делящую образующую 1 : 2 от основания.')
                : tr(
                    'Площадка поддерживает углы, кратные 15°. 0° — та же точка, которую ставит кнопка «точку на окружности основания» в свойствах тела, 180° — противоположная ей.',
                  )}
          </p>
          {bodyAngles.error ? <p className="hint hint--tight">{bodyAngles.error}</p> : null}
          {bodyOptions.length === 0 ? (
            <p className="hint hint--tight">
              {needs.sphereAngle
                ? tr('В сцене нет шара: широта и долгота есть только у него.')
                : tr('В сцене нет цилиндра или конуса: у шара нет ни основания, ни боковой поверхности.')}
            </p>
          ) : null}
        </>
      ) : null}

      {needs.ratio ? (
        <>
          <div className="derived-form__row derived-form__row--ratio">
            <span className="hint hint--tight">{tr('отношение от первой точки')}</span>
            <TextInput
              mono
              value={m}
              onChange={(value) => update({ m: value })}
              width="3.2em"
              invalid={ratio ? !ratio.m.ok : false}
              ariaLabel={tr('Первая часть отношения')}
            />
            <span aria-hidden="true">:</span>
            <TextInput
              mono
              value={n}
              onChange={(value) => update({ n: value })}
              width="3.2em"
              invalid={ratio ? !ratio.n.ok : false}
              ariaLabel={tr('Вторая часть отношения')}
            />
          </div>
          {ratio?.error ? <p className="hint hint--tight">{ratio.error}</p> : null}
        </>
      ) : null}

      {/* The construction is named by its own name: a figure has one centre, and that is how it was
          spoken of from the start, while the other kinds used to answer «Здесь уже есть точка N»
          (There is already a point N here) — as of someone else's obstacle in the place where
          one meant to build. */}
      {alreadyBuilt ? (
        <p className="hint hint--tight">
          {needs.polyhedronCenter
            ? tr('Центр уже построен: {{0}}.', [displayName(alreadyBuilt.name)])
            : tr('Эта точка уже построена: {{0}}.', [displayName(alreadyBuilt.name)])}
        </p>
      ) : null}

      <AddSubmit>
        <Button size="sm" variant="primary" onClick={add} disabled={!canAdd}>
          {tr('Добавить точку')}
        </Button>
      </AddSubmit>
    </div>
  );
}
