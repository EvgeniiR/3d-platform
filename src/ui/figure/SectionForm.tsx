import { OperandSelect } from './OperandSelect';
import { tr } from '../../i18n/messages';
/** The add form of a section. */

import { capitalize, displayName } from '../../math/format';
import { type ReactNode, useMemo, useState } from 'react';
import { planeParallelThrough, type PlaneRef } from '../../model/planeRef';
import { planSectionByDefinition, sectionShifted } from '../../app/sectionConstructions';
import { faceName, faceRefsForDisplay } from '../../model/sceneNames';
import { canonicalFaceKey, sectionPlaneRef } from '../../model/sceneObjects';
import { describeBody, sectionPlaneName } from '../../model/sceneWording';
import type { FigureFace } from '../../model/figure';
import type { ResolvedScene, Scene } from '../../model/types';
import type { Action } from '../../app/store';
import { Button, ExplainToggle, Explanation, Field, Select, useExplanation } from '../atoms';
import { AddSubmit } from './addSubmit';

type SectionMode = 'points' | 'parallel-line' | 'parallel-lines' | 'parallel-plane';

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
];

/** The fields of each way to name a plane, in the order the teacher reads them. */
function sectionFields(mode: SectionMode): { key: string; label: string; kind: 'point' | 'plane' }[] {
  const point = (key: string, label: string) => ({ key, label, kind: 'point' as const });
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
}: {
  scene: Scene;
  resolved: ResolvedScene;
  faces: readonly FigureFace[];
  dispatch: (action: Action) => void;
}): ReactNode {
  const [mode, setMode] = useState<SectionMode>('points');
  const [values, setValues] = useState<Record<string, string>>({});
  /*
   * What is cut — the same choice as in the task field «Что сечём» (What do we cut), in the same
   * words.
   *
   * The empty string means the polyhedron: the same as a missing `target` on an object and an
   * empty field on a task. When the scene has no polyhedron, the choice starts with a body —
   * otherwise the form would open on something known to be impossible.
   */
  const bodies = scene.bodies;
  const [target, setTarget] = useState<string>(() => (faces.length === 0 && bodies.length > 0 ? bodies[0].id : ''));
  const cut = bodies.some((body) => body.id === target) ? target : '';
  const choices = scene.points.map((point) => ({ value: point.id, label: displayName(point.name) }));
  const fields = sectionFields(mode);
  const planeChoices = useMemo(
    () => [
      ...faces.map((face) => ({ value: `face:${canonicalFaceKey(face.ids)}`, label: tr('грань {{0}}', [faceName(scene, face.ids)]) })),
      ...scene.sections
        .filter((section) => !sectionShifted(section))
        .map((section) => ({ value: `section:${section.id}`, label: tr('плоскость сечения {{0}}', [sectionPlaneName(scene, section)]) })),
    ],
    [faces, scene],
  );
  const filled = fields.every((field) => (values[field.key] ?? '') !== '');
  const distinctThree = mode !== 'points' || new Set(fields.map((field) => values[field.key])).size === 3;

  // The plane as far as the fields name it; `null` until they all do.
  const ref = useMemo((): PlaneRef | string | null => {
    if (!filled || !distinctThree) return null;
    const at = (key: string) => values[key];
    switch (mode) {
      case 'points':
        return { refs: [at('p0'), at('p1'), at('p2')] };
      case 'parallel-line':
        return { refs: [at('p0'), at('p1'), at('a0'), at('a1')], form: 'parallel-line' };
      case 'parallel-lines':
        return { refs: [at('p0'), at('a0'), at('a1'), at('b0'), at('b1')], form: 'parallel-lines' };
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
  }, [filled, distinctThree, mode, values, faces, scene]);

  const plan = useMemo(
    () =>
      ref === null || typeof ref === 'string' ? null : planSectionByDefinition(scene, resolved, faces, ref, cut === '' ? undefined : cut),
    [ref, resolved, faces, scene, cut],
  );
  const already = Boolean(plan?.ok && plan.existing);
  const reason = already ? tr('Такое сечение уже построено.') : typeof ref === 'string' ? ref : plan && !plan.ok ? plan.reason : null;
  const chosenMode = SECTION_MODES.find((option) => option.value === mode);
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
          options={SECTION_MODES.map((option) => ({ value: option.value, label: option.label }))}
          ariaLabel={tr('Как задана плоскость')}
        />
        <Explanation explanation={modeHelp}>
          <p className="hint hint--tight">
            {chosenMode?.description ? <>{chosenMode.description}. </> : null}
            {chosenMode?.hint}
          </p>
        </Explanation>
      </div>
      {bodies.length > 0 ? (
        <Field label={tr('Что сечём')}>
          <OperandSelect
            operand="body"
            value={cut}
            onChange={setTarget}
            options={[
              ...(faces.length > 0 ? [{ value: '', label: tr('Многогранник') }] : []),
              ...bodies.map((body) => ({ value: body.id, label: capitalize(describeBody(scene, body)) })),
            ]}
            ariaLabel={tr('Что сечём')}
          />
        </Field>
      ) : null}
      {fields.map((field) => (
        <Field key={`${mode}:${field.key}`} label={field.label}>
          <OperandSelect
            operand={field.kind === 'plane' ? 'plane' : 'point'}
            value={values[field.key] ?? ''}
            onChange={(next) => setValues((current) => ({ ...current, [field.key]: next }))}
            options={
              field.kind === 'plane'
                ? [{ value: '', label: tr('— выберите плоскость —') }, ...planeChoices]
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
              dispatch({
                type: 'add-section',
                plane: { refs: [...plan.plane], ...(plan.form === undefined ? {} : { form: plan.form }) },
                ...(cut === '' ? {} : { target: cut }),
              });
              setValues({});
            }}
          >
            {tr('Построить сечение')}
          </Button>
        </div>
      </AddSubmit>
    </div>
  );
}
