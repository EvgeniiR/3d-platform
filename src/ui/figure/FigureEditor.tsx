import { parameterGroups } from './parameterGroups';
import { tr } from '../../i18n/messages';
/** The figure editor route: the template, its dimensions and the vertex coordinates. */

import { displayName } from '../../math/format';
import { type ReactNode, useId, useState } from 'react';
import { tryParseExact } from '../../math/parse';
import {
  TEMPLATES,
  activeChoiceOptions,
  activeParams,
  defaultParams,
  getTemplate,
  isRoundTemplate,
  type ParamDef,
} from '../../model/templates';
import { planTemplateParamChange } from '../../model/templateTransitions';
import { positiveLengthError } from '../../model/templateGeometry';
import { presentTemplate } from '../../model/templatePresentation';
import type { PointDef } from '../../model/types';
import { describeLoss, isLossless, rebuildLoss, type Action } from '../../app/store';
import { measuredLabel } from '../../math/dimension';
import { Button, Callout, Field, IconButton, Section, Select, TextInput } from '../atoms';
import { ConfirmModal } from '../Modals';
import type { FigurePanelProps } from './types';
import { PanelDisclosure } from './panelParts';
import { FigureEditedCallout, FigureIssueList } from './figureNotices';
import { LengthUnitRow } from './LengthUnitRow';

/**
 * The figure itself: the template, its dimensions and the vertex coordinates. What is built on
 * top of the figure lives in the catalogue and in the inspector — it is deliberately absent
 * here, otherwise one and the same object would be edited from two places in different ways.
 */
export function FigureEditor({
  state,
  resolved,
  figureAnalysis,
  onSelect,
  onRoute,
  dispatch,
  taughtTemplate,
}: FigurePanelProps): ReactNode {
  const { scene } = state;
  const definition = getTemplate(state.templateId);
  const template = definition ? presentTemplate(definition, scene) : null;
  const [confirm, setConfirm] = useState<{ action: Action; lost: string } | null>(null);
  const parameterErrorId = useId();
  const templateDescriptionId = useId();
  // This name carries both the right-prism condition and the base shape; keep it readable
  // when the native picker cannot wrap it in the narrow editor.
  const showTemplateDescription = state.templateId === 'trapezoid-prism';

  /**
   * Changing the template or the number of base sides makes it a different figure already:
   * what was built on top of it has nothing to hold on to. While there is nothing to lose, the
   * question is not asked at all.
   */
  const ask = (action: Action, templateId: string, params: Record<string, string>): void => {
    const loss = rebuildLoss(state, templateId, params);
    if (isLossless(loss)) run(action);
    else if (loss) setConfirm({ action, lost: describeLoss(loss) });
    // The values are not read — there is nothing to collect, but the choice must be remembered: the panel will show the error.
    else run(action);
  };

  /**
   * A template with a first step has nothing to edit: the first step is on the overview, so the
   * choice leads there (an entry that waits for its point is not a figure to be sized).
   */
  const run = (action: Action): void => {
    dispatch(action);
    if (action.type === 'set-template' && getTemplate(action.id)?.firstStep) onRoute('overview');
  };

  const paramsWith = (key: string, value: string): Record<string, string> =>
    planTemplateParamChange(scene, state.templateId, state.templateParams, key, value).params;

  const defaultParamsOf = (id: string): Record<string, string> => {
    const next = getTemplate(id);
    return next ? defaultParams(next) : {};
  };

  // Split by role, not by the way of definition: a free point is also given by coordinates,
  // but it is not a vertex of the polyhedron and does not belong in the vertex table.
  const vertices = scene.points.filter((p) => p.role === 'vertex' && p.def.kind === 'coords');
  const roundTemplate = isRoundTemplate(state.templateId);
  const parameters = template ? activeParams(template, state.templateParams) : [];
  const grouped = parameterGroups(parameters);
  const coordinateChoices = parameters.filter((param) => param.kind === 'choice' && param.role === 'coordinates');

  const parameterField = (param: ParamDef): ReactNode => {
    if (param.kind === 'choice') {
      const value = state.templateParams[param.key] ?? param.default;
      const options = (template ? activeChoiceOptions(template, param, state.templateParams) : param.options).map(({ value, label }) => ({
        value,
        label,
      }));
      const invalid = !options.some((option) => option.value === value);
      const errorId = `${parameterErrorId}-${param.key}`;
      return (
        <div key={param.key} className={param.given === 'phrase' ? 'params__wide' : undefined}>
          <Field label={param.label} error={invalid ? tr('Выберите значение.') : null} errorId={errorId}>
            <Select
              value={value}
              invalid={invalid}
              ariaDescribedBy={errorId}
              onChange={(value) =>
                ask({ type: 'set-template-param', key: param.key, value }, state.templateId, paramsWith(param.key, value))
              }
              options={invalid ? [{ value: '', label: tr('Выберите…'), disabled: true }, ...options] : options}
              ariaLabel={param.label}
            />
          </Field>
        </div>
      );
    }
    const value = state.templateParams[param.key] ?? param.default;
    const error = positiveLengthError(value, param.label);
    const errorId = `${parameterErrorId}-${param.key}`;
    const label = measuredLabel(param.label, state.scale, param.dimensionPower ?? 1);
    const field = (
      <Field key={param.key} label={label} error={error} errorId={errorId}>
        <TextInput
          mono
          value={value}
          invalid={error !== null}
          onChange={(value) => ask({ type: 'set-template-param', key: param.key, value }, state.templateId, paramsWith(param.key, value))}
          ariaLabel={label}
          ariaDescribedBy={errorId}
        />
      </Field>
    );
    return param.dimensionPower === 2 ? (
      <div key={param.key} className="params__wide">
        {field}
      </div>
    ) : (
      field
    );
  };

  return (
    <div className="panel">
      {confirm ? (
        <ConfirmModal
          title={tr('Это другая фигура')}
          lost={confirm.lost}
          confirmLabel={tr('Собрать заново')}
          onConfirm={() => run(confirm.action)}
          onClose={() => setConfirm(null)}
        />
      ) : null}

      <div className="figure-parameters__template">
        <Field label={tr('Заготовка')}>
          <Select
            value={state.templateId}
            onChange={(id) => ask({ type: 'set-template', id }, id, defaultParamsOf(id))}
            options={TEMPLATES.map((t) => ({ value: t.id, label: t.title, group: t.group }))}
            ariaLabel={tr('Заготовка фигуры')}
            ariaDescribedBy={showTemplateDescription ? templateDescriptionId : undefined}
            taught={taughtTemplate}
          />
          {showTemplateDescription ? (
            <span id={templateDescriptionId} className="hint">
              {template?.title}
            </span>
          ) : null}
        </Field>
      </div>

      <Section
        title={roundTemplate ? tr('Параметры круглого тела') : tr('Многогранник')}
        // What the section does and what the chosen template is stay behind the "?"; only
        // the format of a number typed into the fields below is kept on screen.
        explanation={[tr('Выберите заготовку и задайте размеры — фигура перестроится сразу.'), template?.note]}
      >
        <div className="figure-parameters">
          {grouped.independent.length > 0 ? (
            <div className="figure-parameters__values params">{grouped.independent.map(parameterField)}</div>
          ) : null}
          {grouped.groups.map((group) => (
            <div key={group.given.key} className="figure-parameter-group">
              {group.dimensions.length > 0 ? (
                <div className="figure-parameters__values params">{group.dimensions.map(parameterField)}</div>
              ) : null}
              <div className="figure-parameters__given">{parameterField(group.given)}</div>
            </div>
          ))}
          <LengthUnitRow scale={state.scale} dispatch={dispatch} />
          {coordinateChoices.length > 0 ? (
            <div className="figure-parameters__coordinates">
              <PanelDisclosure title={tr('Расположение в координатах')}>{coordinateChoices.map(parameterField)}</PanelDisclosure>
            </div>
          ) : null}
        </div>

        {parameters.some((param) => param.kind !== 'choice') ? (
          <p className="hint hint--tight">{tr('Примеры записи: 5/2, sqrt(3), корень(3), 2*sqrt(3).')}</p>
        ) : null}

        {state.templateError ? (
          <>
            <Callout kind="error">{state.templateError}</Callout>
            <p className="hint hint--tight">
              {tr('На чертеже остаётся последняя построенная фигура. Исправьте данные, чтобы перестроить её.')}
            </p>
          </>
        ) : null}
        {scene.template ? <FigureEditedCallout state={state} dispatch={dispatch} /> : null}
      </Section>

      <PanelDisclosure
        title={roundTemplate ? tr('Отдельный многогранник по координатам') : tr('Координаты вершин')}
        reveal={
          !scene.template ||
          definition?.figureless ||
          state.figureEdited ||
          figureAnalysis.issues.length > 0 ||
          vertices.some((point) => Boolean(resolved.byId.get(point.id)?.error))
        }
      >
        <Section
          title={roundTemplate ? tr('Вершины отдельного многогранника') : tr('Вершины многогранника')}
          actions={
            !roundTemplate || vertices.length > 0 ? (
              <Button size="sm" onClick={() => dispatch({ type: 'add-vertex' })}>
                {tr('+ вершина многогранника')}
              </Button>
            ) : null
          }
          explanation={[
            roundTemplate
              ? tr(
                  'Эти вершины построят отдельный многогранник рядом с круглым телом и не изменят его. Обычную точку добавляйте через «Добавить построение».',
                )
              : tr('Координаты можно править прямо в таблице — фигура перестроится сразу.'),
          ]}
        >
          {/* Round-body anchors belong to their bodies; this table starts a separate polyhedron. */}
          {vertices.length === 0 && roundTemplate ? (
            <Callout kind="info">
              {tr(
                'Вершины в этой таблице относятся к отдельному многограннику. Начните здесь, только если он нужен рядом с круглым телом; для его граней нужно не менее четырёх вершин.',
              )}
              <div className="callout__action">
                <Button size="sm" onClick={() => dispatch({ type: 'add-vertex' })}>
                  {tr('Начать отдельный многогранник')}
                </Button>
              </div>
            </Callout>
          ) : vertices.length === 0 ? (
            <p className="empty">{tr('Вершин пока нет. Добавьте вершину или постройте заготовку.')}</p>
          ) : (
            <table className="coords">
              <thead>
                <tr>
                  <th scope="col">{tr('имя')}</th>
                  <th scope="col">{measuredLabel('x', state.scale)}</th>
                  <th scope="col">{measuredLabel('y', state.scale)}</th>
                  <th scope="col">{measuredLabel('z', state.scale)}</th>
                  <th aria-label={tr('удалить')} />
                </tr>
              </thead>
              <tbody>
                {vertices.map((point) => {
                  const def = point.def as Extract<PointDef, { kind: 'coords' }>;
                  const error = resolved.byId.get(point.id)?.error ?? null;
                  return (
                    <tr key={point.id}>
                      <td>
                        {/* The one field where the name is data being typed, not a name being
                          read: the value and the label of this very field stay ASCII, because
                          `A₁` cannot be entered from a keyboard and a label announcing `A₁`
                          over a box holding `A1` would name a different vertex. There is no
                          separate row heading — this field is the heading — so everything
                          around it that speaks about the vertex rather than about the text in
                          the box (coordinates, deletion) names it the way the rest of the
                          platform does. */}
                        <TextInput
                          value={point.name}
                          onChange={(name) => dispatch({ type: 'rename-point', id: point.id, name })}
                          width="3.6em"
                          ariaLabel={tr('Имя вершины {{0}}', [point.name])}
                        />
                      </td>
                      {(['x', 'y', 'z'] as const).map((axis) => (
                        <td key={axis}>
                          <TextInput
                            mono
                            value={def[axis]}
                            invalid={!tryParseExact(def[axis]).ok}
                            onChange={(value) => dispatch({ type: 'set-point-coord', id: point.id, axis, value })}
                            ariaLabel={tr('{{0}} вершины {{1}}', [axis, displayName(point.name)])}
                          />
                        </td>
                      ))}
                      <td>
                        <IconButton
                          label="×"
                          variant="danger"
                          title={tr('Удалить вершину {{0}}', [displayName(point.name)])}
                          onClick={() => dispatch({ type: 'remove-point', id: point.id })}
                        />
                      </td>
                      {error ? (
                        <td className="coords__error" colSpan={5}>
                          {error}
                        </td>
                      ) : null}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
          {figureAnalysis.notice ? <Callout kind="info">{figureAnalysis.notice}</Callout> : null}
          <FigureIssueList issues={figureAnalysis.issues} scene={scene} onSelect={onSelect} />
        </Section>
      </PanelDisclosure>
    </div>
  );
}
