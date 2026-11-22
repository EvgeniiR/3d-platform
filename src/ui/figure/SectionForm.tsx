import { OperandSelect } from './OperandSelect';
import { tr } from '../../i18n/messages';
/** The add form of a section. */

import { PLAIN_SCALE, scaleLabelPlain, type MeasureScale } from '../../math/dimension';
import { capitalize, displayName } from '../../math/format';
import { type ReactNode, useMemo, useState } from 'react';
import { planeParallelThrough, type PointPlaneRef } from '../../model/planeRef';
import { planSectionByDefinition, sectionShifted } from '../../app/sectionConstructions';
import { planBisectorPlane } from '../../app/planeConstructions';
import { planTangentPlane } from '../../app/tangentPlanes';
import { resolveBodies } from '../../model/bodies';
import { faceName, faceRefsForDisplay } from '../../model/sceneNames';
import { canonicalFaceKey, sectionPlaneRef } from '../../model/sceneObjects';
import { describeBody, sectionPlaneName, spacePlaneName } from '../../model/sceneWording';
import type { FigureFace } from '../../model/figure';
import { SPACE_TARGET, type ResolvedScene, type Scene } from '../../model/types';
import { ShowCoordinatePlanes } from './ShowCoordinatePlanes';
import type { Action } from '../../app/store';
import { Button, ExplainToggle, Explanation, Field, Select, TextInput, useExplanation } from '../atoms';
import { AddSubmit } from './addSubmit';

type SectionMode =
  'points' | 'parallel-line' | 'parallel-lines' | 'parallel-plane' | 'perpendicular-line' | 'bisector' | 'equation' | 'tangent';

const SECTION_MODES: { value: SectionMode; label: string; description?: string; hint: string }[] = [
  {
    value: 'points',
    label: tr('Через три точки'),
    hint: tr('Плоскость задают три точки, не лежащие на одной прямой. Сечение пересчитывается при каждом изменении фигуры.'),
  },
  {
    value: 'parallel-line',
    label: tr('Через 2 точки ∥ прямой'),
    description: tr('Через две точки параллельно прямой'),
    hint: tr('Прямая задаётся любыми двумя точками, её не нужно проводить на чертеже.'),
  },
  {
    value: 'parallel-lines',
    label: tr('Через точку ∥ двум прямым'),
    description: tr('Через точку параллельно двум прямым'),
    hint: tr('Прямые не должны быть параллельны друг другу.'),
  },
  {
    value: 'parallel-plane',
    label: tr('Через точку ∥ плоскости'),
    description: tr('Через точку параллельно плоскости'),
    hint: tr('Плоскость — грань или уже построенное сечение.'),
  },
  {
    value: 'perpendicular-line',
    label: tr('Через точку ⟂ прямой'),
    description: tr('Через точку перпендикулярно прямой'),
    hint: tr('Прямая задаётся любыми двумя точками, её не нужно проводить на чертеже.'),
  },
  {
    value: 'bisector',
    label: tr('Серединная плоскость отрезка'),
    hint: tr('Плоскость проходит через середину отрезка перпендикулярно ему. Все её точки равноудалены от концов отрезка.'),
  },
  {
    value: 'equation',
    label: tr('По уравнению'),
    hint: tr('Введите четыре точных коэффициента. Хотя бы один из коэффициентов A, B, C должен быть ненулевым.'),
  },
  {
    value: 'tangent',
    label: tr('Касательная к телу'),
    description: tr('Касательная плоскость к шару, цилиндру или конусу в точке поверхности'),
    hint: tr(
      'Точка лежит на поверхности тела: у шара плоскость перпендикулярна радиусу, проведённому в эту точку, у цилиндра и конуса она содержит образующую через эту точку.',
    ),
  },
];

/** What the ways say where nothing is cut: the plane itself is built, and only planes already built can be parallel to. */
const PLANE_HINTS: Record<SectionMode, string> = {
  points: tr('Плоскость задают три точки, не лежащие на одной прямой.'),
  'parallel-line': SECTION_MODES[1].hint,
  'parallel-lines': SECTION_MODES[2].hint,
  'parallel-plane': tr('Плоскость — уже построенная плоскость.'),
  'perpendicular-line': SECTION_MODES[4].hint,
  bisector: SECTION_MODES[5].hint,
  equation: SECTION_MODES[6].hint,
  tangent: SECTION_MODES[7].hint,
};

/** The fields of each way to name a plane, in the order the teacher reads them. */
function sectionFields(mode: SectionMode, space: boolean): { key: string; label: string; kind: 'point' | 'plane' | 'body' }[] {
  const point = (key: string, label: string) => ({ key, label, kind: 'point' as const });
  if (space) {
    // Nothing is cut here: the plane is the object, and the fields call it so.
    switch (mode) {
      case 'points':
        return [0, 1, 2].map((index) => point(`p${index}`, tr('{{0}}-я точка плоскости', [index + 1])));
      case 'parallel-line':
        return [
          point('p0', tr('1-я точка плоскости')),
          point('p1', tr('2-я точка плоскости')),
          point('a0', tr('Параллельна прямой: 1-я точка')),
          point('a1', tr('Параллельна прямой: 2-я точка')),
        ];
      case 'parallel-lines':
        return [
          point('p0', tr('Точка плоскости')),
          point('a0', tr('Параллельна 1-й прямой: 1-я точка')),
          point('a1', tr('Параллельна 1-й прямой: 2-я точка')),
          point('b0', tr('Параллельна 2-й прямой: 1-я точка')),
          point('b1', tr('Параллельна 2-й прямой: 2-я точка')),
        ];
      case 'parallel-plane':
        return [point('p0', tr('Точка плоскости')), { key: 'plane', label: tr('Параллельна плоскости'), kind: 'plane' }];
      case 'perpendicular-line':
        return [
          point('p0', tr('Точка плоскости')),
          point('a0', tr('Перпендикулярна прямой: 1-я точка')),
          point('a1', tr('Перпендикулярна прямой: 2-я точка')),
        ];
      case 'bisector':
        return [point('p0', tr('1-й конец отрезка')), point('p1', tr('2-й конец отрезка'))];
      case 'equation':
        return [];
      case 'tangent':
        return [point('p0', tr('Точка касания')), { key: 'body', label: tr('Касается тела'), kind: 'body' }];
    }
  }
  switch (mode) {
    case 'points':
      return [0, 1, 2].map((index) => point(`p${index}`, tr('{{0}}-я точка секущей плоскости', [index + 1])));
    case 'parallel-line':
      return [
        point('p0', tr('1-я точка секущей плоскости')),
        point('p1', tr('2-я точка секущей плоскости')),
        point('a0', tr('Параллельна прямой: 1-я точка')),
        point('a1', tr('Параллельна прямой: 2-я точка')),
      ];
    case 'parallel-lines':
      return [
        point('p0', tr('Точка секущей плоскости')),
        point('a0', tr('Параллельна 1-й прямой: 1-я точка')),
        point('a1', tr('Параллельна 1-й прямой: 2-я точка')),
        point('b0', tr('Параллельна 2-й прямой: 1-я точка')),
        point('b1', tr('Параллельна 2-й прямой: 2-я точка')),
      ];
    case 'parallel-plane':
      return [point('p0', tr('Точка секущей плоскости')), { key: 'plane', label: tr('Параллельна плоскости'), kind: 'plane' }];
    // These ways build a plane in space.
    case 'perpendicular-line':
    case 'bisector':
    case 'equation':
    case 'tangent':
      return [];
  }
}

/**
 * «Сечение» — how the plane is given, its points, and one button.
 *
 * The refusal is shown before the press, not after: a plane that misses the figure or only
 * touches it at a vertex is explained by the very sentence the finished object explains
 * itself with — the same `sectionOutcome` counts it (D-092). The order of the points is
 * kept: it makes the object's speakable name, «сечение MNK» or «сечение через K и L ∥ SC».
 * Every way of naming the plane ends in `planSectionByDefinition`, the function the
 * actions on the drawing ask, so a plane is refused in one sentence wherever it is named.
 */
export function SectionForm({
  scene,
  resolved,
  faces,
  dispatch,
  scale = PLAIN_SCALE,
  plane = false,
}: {
  scene: Scene;
  resolved: ResolvedScene;
  faces: readonly FigureFace[];
  dispatch: (action: Action) => void;
  scale?: MeasureScale;
  /** A plane in space beside a figure or a body: the same form with the words and the target of a plane that cuts nothing. */
  plane?: boolean;
}): ReactNode {
  const [chosenWay, setMode] = useState<SectionMode>('points');
  const [values, setValues] = useState<Record<string, string>>({});
  /*
   * What is cut — the same choice as in the task field «Рассекаемое тело», in the same
   * words.
   *
   * The empty string means the polyhedron: the same as a missing `target` on an object and an
   * empty field on a task. When the scene has no polyhedron, the choice starts with a body —
   * otherwise the form would open on something known to be impossible.
   */
  const bodies = scene.bodies;
  const [target, setTarget] = useState<string>(() => (faces.length === 0 && bodies.length > 0 ? bodies[0].id : ''));
  /*
   * With neither a polyhedron nor a body there is nothing to cut, and the form builds a plane in space
   * through the same planner the actions on the drawing ask (D-103): its words, its target, and only the
   * ways that can work — a plane parallel to another needs a plane already built.
   */
  const space = plane || (faces.length === 0 && bodies.length === 0);
  const spacePlanes = useMemo(() => scene.sections.filter((section) => section.target === SPACE_TARGET), [scene.sections]);
  const touchable = scene.bodies.some((body) => body.kind !== 'frustum');
  const modes = SECTION_MODES.filter((option) => {
    if (option.value === 'parallel-plane') return !space || spacePlanes.length > 0;
    if (option.value === 'bisector') return space && scene.points.length >= 2;
    if (option.value === 'perpendicular-line' || option.value === 'equation') return space;
    if (option.value === 'tangent') return space && touchable;
    return true;
  });
  const mode = modes.some((option) => option.value === chosenWay) ? chosenWay : 'points';
  const cut = space ? SPACE_TARGET : bodies.some((body) => body.id === target) ? target : '';
  const choices = scene.points.map((point) => ({ value: point.id, label: displayName(point.name) }));
  const fields = sectionFields(mode, space);
  const planeChoices = useMemo(
    () =>
      space
        ? spacePlanes.map((section) => ({
            value: `section:${section.id}`,
            label: tr('плоскость {{0}}', [spacePlaneName(scene, sectionPlaneRef(section))]),
          }))
        : [
            ...faces.map((face) => ({
              value: `face:${canonicalFaceKey(face.ids)}`,
              label: tr('грань {{0}}', [faceName(scene, face.ids)]),
            })),
            ...scene.sections
              .filter((section) => section.target !== SPACE_TARGET && !sectionShifted(section))
              .map((section) => ({
                value: `section:${section.id}`,
                label: tr('плоскость сечения {{0}}', [sectionPlaneName(scene, section)]),
              })),
          ],
    [faces, scene, space, spacePlanes],
  );
  const filled = fields.every((field) => (values[field.key] ?? '') !== '');
  const equationFields = ['A', 'B', 'C', 'D'] as const;
  const completeEquation = equationFields.every((coefficient) => (values[coefficient] ?? '').trim() !== '');
  const distinctThree = mode !== 'points' || new Set(fields.map((field) => values[field.key])).size === 3;

  // The plane as far as the fields name it; `null` until they all do.
  const ref = useMemo((): PointPlaneRef | string | null => {
    if (!filled || !distinctThree) return null;
    const at = (key: string) => values[key];
    switch (mode) {
      case 'points':
        return { refs: [at('p0'), at('p1'), at('p2')] };
      case 'parallel-line':
        return { refs: [at('p0'), at('p1'), at('a0'), at('a1')], form: 'parallel-line' };
      case 'parallel-lines':
        return { refs: [at('p0'), at('a0'), at('a1'), at('b0'), at('b1')], form: 'parallel-lines' };
      case 'perpendicular-line':
        return { refs: [at('p0'), at('a0'), at('a1')], form: 'perpendicular-line' };
      case 'bisector':
        return null;
      case 'equation':
        return completeEquation ? { refs: [], form: 'equation', equation: [at('A'), at('B'), at('C'), at('D')] } : null;
      case 'tangent': {
        const body = scene.bodies.find((candidate) => candidate.id === at('body'));
        const geometry = resolveBodies(scene, resolved).find((candidate) => candidate.id === at('body'))?.geometry;
        if (!body || !geometry) return null;
        const touching = planTangentPlane(scene, resolved, faces, body, geometry, at('p0'));
        if (touching === null) return tr('Точка не лежит на поверхности этого тела.');
        return touching.ok ? touching.ref : touching.reason;
      }
      case 'parallel-plane': {
        const [kind, ...rest] = at('plane').split(':');
        const name = rest.join(':');
        if (kind === 'face') {
          const face = faces.find((candidate) => canonicalFaceKey(candidate.ids) === name);
          return face ? { refs: [at('p0'), ...faceRefsForDisplay(scene, face.ids)], form: 'parallel-plane' } : null;
        }
        const section = scene.sections.find((candidate) => candidate.id === name);
        if (!section) return null;
        const built = planeParallelThrough(sectionPlaneRef(section), at('p0'));
        return typeof built === 'string' ? `${built}.` : built;
      }
    }
  }, [filled, distinctThree, completeEquation, mode, values, faces, scene, resolved]);

  const plan = useMemo(() => {
    if (mode === 'bisector' && filled) return planBisectorPlane(scene, resolved, faces, values.p0, values.p1);
    return ref === null || typeof ref === 'string'
      ? null
      : planSectionByDefinition(scene, resolved, faces, ref, cut === '' ? undefined : cut);
  }, [ref, resolved, faces, scene, cut, mode, filled, values.p0, values.p1]);
  const already = Boolean(plan?.ok && plan.existing);
  const reason = already
    ? space
      ? tr('Такая плоскость уже построена.')
      : tr('Такое сечение уже построено.')
    : typeof ref === 'string'
      ? ref
      : plan && !plan.ok
        ? plan.reason
        : null;
  const chosenMode = modes.find((option) => option.value === mode);
  // What the chosen way of naming a plane means is read on request, beside the choice itself.
  const modeHelp = useExplanation();

  return (
    <div className="derived-form">
      <div className="field">
        <div className="field__head">
          <span className="field__label">{tr('Как задана плоскость')}</span>
          <ExplainToggle explanation={modeHelp} subject={tr('Как задана плоскость')} />
        </div>
        <Select
          value={mode}
          onChange={(next) => {
            setMode(next);
            setValues({});
          }}
          options={modes.map((option) => ({ value: option.value, label: option.label }))}
          ariaLabel={tr('Как задана плоскость')}
        />
        <Explanation explanation={modeHelp}>
          <p className="hint hint--tight">
            {chosenMode?.description ? <>{chosenMode.description}. </> : null}
            {space ? PLANE_HINTS[mode] : chosenMode?.hint}
          </p>
        </Explanation>
      </div>
      {!space && bodies.length > 0 ? (
        <Field label={tr('Рассекаемое тело')}>
          <OperandSelect
            operand="body"
            value={cut}
            onChange={setTarget}
            options={[
              ...(faces.length > 0 ? [{ value: '', label: tr('Многогранник') }] : []),
              ...bodies.map((body) => ({ value: body.id, label: capitalize(describeBody(scene, body)) })),
            ]}
            ariaLabel={tr('Рассекаемое тело')}
          />
        </Field>
      ) : null}
      {mode === 'equation' ? (
        <>
          <p className="hint hint--tight">
            {scale.kind === 'symbol'
              ? tr('AX + BY + CZ = D, где X = x/a, Y = y/a, Z = z/a')
              : scale.kind === 'unit'
                ? tr('Ax + By + Cz = D, координаты в {{0}}', [scaleLabelPlain(scale, 1)])
                : 'Ax + By + Cz = D'}
          </p>
          {equationFields.map((coefficient) => (
            <Field key={coefficient} label={coefficient}>
              <TextInput
                mono
                value={values[coefficient] ?? ''}
                onChange={(next) => setValues((current) => ({ ...current, [coefficient]: next }))}
                ariaLabel={tr('Коэффициент {{0}}', [coefficient])}
              />
            </Field>
          ))}
        </>
      ) : null}
      {fields.map((field) => (
        <Field key={`${mode}:${field.key}`} label={field.label}>
          <OperandSelect
            operand={field.kind === 'plane' ? 'plane' : field.kind === 'body' ? 'body' : 'point'}
            value={values[field.key] ?? ''}
            onChange={(next) => setValues((current) => ({ ...current, [field.key]: next }))}
            options={
              field.kind === 'plane'
                ? [{ value: '', label: tr('— выберите плоскость —') }, ...planeChoices]
                : field.kind === 'body'
                  ? [
                      { value: '', label: tr('— выберите тело —') },
                      ...scene.bodies
                        .filter((body) => body.kind !== 'frustum')
                        .map((body) => ({ value: body.id, label: capitalize(describeBody(scene, body)) })),
                    ]
                  : [
                      { value: '', label: tr('— выберите точку —') },
                      ...(mode === 'points'
                        ? choices.filter((choice) => fields.every((other) => other.key === field.key || values[other.key] !== choice.value))
                        : choices),
                    ]
            }
            ariaLabel={field.label}
          />
        </Field>
      ))}
      <AddSubmit>
        <div className="derived-form__submit">
          {reason ? (
            <p className="hint hint--tight" data-testid="section-refusal">
              {reason}
            </p>
          ) : null}
          <Button
            variant="primary"
            disabled={!plan?.ok || already}
            onClick={() => {
              if (!plan?.ok) return;
              if ('id' in plan) dispatch({ type: 'add-bisector-plane', a: values.p0, b: values.p1 });
              else dispatch({ type: 'add-section', plane: sectionPlaneRef(plan), ...(cut === '' ? {} : { target: cut }) });
              setValues({});
            }}
          >
            {space ? tr('Построить плоскость') : tr('Построить сечение')}
          </Button>
        </div>
      </AddSubmit>
      {space ? <ShowCoordinatePlanes scene={scene} resolved={resolved} faces={faces} dispatch={dispatch} /> : null}
    </div>
  );
}
