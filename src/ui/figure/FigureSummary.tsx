/** The committed figure identity and givens stay visible throughout construction authoring. */
import { tr } from '../../i18n/messages';
import { useId, type ReactNode } from 'react';
import type { AppState } from '../../app/store';
import type { FigureFace } from '../../model/figure';
import { activeParams, choiceLabel, getTemplate, parameterSentenceLabel, statedClause } from '../../model/templates';
import { presentTemplate } from '../../model/templatePresentation';
import { bodyWord } from '../../model/sceneWording';
import { statementBodyText } from '../../tasks/bodyStatement';
import { dimensionalPlain } from '../../math/dimension';
import { Button } from '../atoms';
import { scaleSummary } from './LengthUnitRow';

export function FigureSummary({
  state,
  faces,
  onEdit,
  compact = false,
  editing = false,
  children,
}: {
  state: AppState;
  faces: readonly FigureFace[];
  onEdit: () => void;
  compact?: boolean;
  editing?: boolean;
  children?: ReactNode;
}) {
  const headingId = useId();
  const { scene } = state;
  const definition = getTemplate(state.templateId);
  const template = definition ? presentTemplate(definition, scene) : null;
  const vertices = scene.points.filter((point) => point.role === 'vertex').length;
  const roundOverview = vertices === 0 && scene.bodies.length > 0;
  const onlyBody = roundOverview && scene.bodies.length === 1 ? scene.bodies[0] : null;
  const overviewTitle = roundOverview
    ? onlyBody
      ? `${bodyWord(onlyBody.kind).charAt(0).toUpperCase()}${bodyWord(onlyBody.kind).slice(1)}`
      : tr('Круглые тела')
    : // A template that builds no vertices (“Empty scene”) is not a figure the teacher chose:
      // once vertices were typed in, the polyhedron is a hand-made one.
      template && (template.id !== 'empty' || vertices === 0)
      ? template.title
      : tr('Ручной многогранник');
  // The sizes of the figure that is on the drawing: the parameters the scene was built with,
  // not the text last typed into the editor. A size that was refused ("-3") stays in the field
  // with its reason; the overview must never describe a figure that does not exist.
  const builtParams = scene.template?.params ?? state.templateParams;
  const parameters = (template ? activeParams(template, builtParams) : [])
    .filter((parameter) => parameter.kind !== 'choice' || parameter.role !== 'givens')
    .map((parameter) => {
      const value = builtParams[parameter.key] ?? parameter.default;
      if (parameter.kind === 'choice') {
        const shown = choiceLabel(parameter, value);
        if (parameter.given === 'equals') return { key: parameter.key, label: parameter.label, value: shown };
        if (parameter.given === 'phrase') return { key: parameter.key, label: null, value: statedClause(parameter, value) };
        if (parameter.summary === 'labelled') return { key: parameter.key, label: parameterSentenceLabel(parameter), value: shown };
        return { key: parameter.key, label: null, value: shown };
      }
      // A numeric given carries its declared dimensional power — the same rule the generated
      // statement follows for this parameter (`src/tasks/statement.ts`, `case 'parameter'`).
      return {
        key: parameter.key,
        label: parameterSentenceLabel(parameter),
        value: dimensionalPlain(value, parameter.dimensionPower ?? 1, state.scale),
      };
    });

  if (compact) {
    return (
      <section className="figure-identity" aria-labelledby={headingId}>
        <strong id={headingId}>{overviewTitle}</strong>
        {editing ? null : (
          <Button practiceTarget="figure-editor" variant="ghost" onClick={onEdit}>
            {tr('Изменить фигуру')}
          </Button>
        )}
      </section>
    );
  }

  return (
    <section className="overview-card figure-summary" aria-labelledby={headingId}>
      <div className="overview-card__head">
        <div>
          <span className="overview-card__eyebrow">{tr('Фигура')}</span>
          <h3 id={headingId}>{overviewTitle}</h3>
        </div>
        <Button practiceTarget="figure-editor" size="sm" variant="ghost" onClick={onEdit}>
          {tr('Изменить фигуру')}
        </Button>
      </div>
      <div className="figure-summary__facts">
        {roundOverview ? (
          <p className="figure-summary__description">
            {onlyBody ? statementBodyText(scene, onlyBody, state.scale) : tr('Круглые тела: {{0}}', [scene.bodies.length])}
          </p>
        ) : (
          <dl className="figure-summary__parameters">
            {parameters.map((parameter) =>
              parameter.label ? (
                <div key={parameter.key}>
                  <dt>{parameter.label}</dt>
                  <dd>{parameter.value}</dd>
                </div>
              ) : (
                <div key={parameter.key}>
                  <dt className="sr-only">{tr('Фигура')}</dt>
                  <dd>{parameter.value}</dd>
                </div>
              ),
            )}
          </dl>
        )}
        <p className="overview-card__unit">
          {state.scale.kind === 'plain' ? (
            tr('Без единицы измерения')
          ) : (
            <>
              {tr('Единица длины')}: {scaleSummary(state.scale)}
            </>
          )}
        </p>
        {!roundOverview ? (
          <p className="figure-summary__counts">
            <span>
              {tr('Вершины')} <strong>{vertices}</strong>
            </span>
            {faces.length > 0 ? (
              <span>
                {tr('Грани')} <strong>{faces.length}</strong>
              </span>
            ) : null}
          </p>
        ) : null}
      </div>
      {children}
    </section>
  );
}
