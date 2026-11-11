import { type ReactNode, useEffect, useId, useRef, useState } from 'react';
import { trRich } from './trRich';
import { tr } from '../i18n/messages';
import type { SolutionMethodOption } from '../solve/methods';
import { traceContinuationDescription } from '../solve/solutionMethodSpecs';
import { routeKey, type RouteCode } from '../solve/routes';
import type { Solution, SolutionMethod } from '../solve/types';
import { Button, Callout, ExplainToggle, Explanation, useExplanation } from './atoms';
import './methodChooser.css';

export interface MethodChooserProps {
  method: SolutionMethod;
  /** The authoring summary also names the explicit method-change action and availability. */
  authoring?: boolean;
  options: readonly SolutionMethodOption[];
  /** The task's data are complete: only then an unavailable method is marked as such. */
  ready: boolean;
  /** Discovery is distinct from a method that has completed with a refusal. */
  status?: 'pending' | 'error';
  /** Only a body task answered by the body's own formula: nothing to choose from. */
  formulaOnly: boolean;
  /** Why the chosen method cannot answer this task, when it cannot. */
  reason: string | null;
  onChange: (method: SolutionMethod) => void;
  selectedArgument?: boolean;
  onAutomatic?: () => void;
  /** The routes of the solved task, best first (`Solution.routes`); only when there are two or more. */
  routes?: Solution['routes'];
  /** The route the steps follow now. */
  route?: RouteCode;
  /** The producer’s localized selected-route label, including a sole route. */
  routeLabel?: string;
  /** The requested route no longer fits and the default is shown. */
  routeFallback: boolean;
  /** `null` is the default route, which the document then stores as absent. */
  onRoute: (route: RouteCode | null) => void;
}

/**
 * Method switching is lesson navigation, available while the solution is explained too (D-091).
 *
 * Authoring and Solution share compact method choices with explanations on request.
 * Choosing inside the disclosure folds it and restores focus to its trigger.
 * A refused method states its reason beside the option and remains visible in the current selection.
 *
 * The reason the chosen method cannot be used stands in one callout under the line, with a
 * button for the first method that can.
 */
export function MethodChooser({
  method,
  authoring = false,
  options,
  ready,
  status,
  formulaOnly,
  reason,
  onChange,
  selectedArgument = false,
  onAutomatic,
  routes,
  route,
  routeLabel,
  routeFallback,
  onRoute,
}: MethodChooserProps): ReactNode {
  const [opened, setOpened] = useState(false);
  // The description of a formula-only task's one argument is read on request, from the "?"
  // beside the label; the name of the method is always on screen.
  const help = useExplanation();
  const bodyId = useId();
  const groupName = useId();
  const openerRef = useRef<HTMLButtonElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  // The list is as tall as four methods; the column scrolls, so the list that has just opened is
  // brought into view (clear of the card's controls, see `scroll-margin` in the stylesheet).
  useEffect(() => {
    if (!opened) return;
    const body = bodyRef.current;
    const scroll = body?.closest<HTMLElement>('.column__scroll, .walkthrough__scroll');
    if (!body || !scroll) return;
    const box = body.getBoundingClientRect();
    const view = scroll.getBoundingClientRect();
    if (box.top > view.bottom - 80) scroll.scrollTop += box.top - view.top - 80;
  }, [opened]);
  const selected = options.find((option) => option.method === method);
  const continuation = method === 'traces' ? traceContinuationDescription(selected?.argument) : null;
  const alternative = options.find((option) => option.available && option.method !== method);
  if (formulaOnly && method === 'coordinate' && !selectedArgument) {
    const formula = options.find((option) => option.method === 'coordinate');
    return (
      <div className="solution-method" data-practice-target="solution-method">
        <div className="field__head">
          <span className="field__label">{tr('Метод решения')}</span>
          {formula?.description ? <ExplainToggle explanation={help} subject={tr('Метод решения')} /> : null}
        </div>
        <p className="solution-method__name">{formula?.label}</p>
        <Explanation explanation={help}>
          <p className="hint hint--tight">{formula?.description}</p>
        </Explanation>
        {reason ? (
          <Callout kind="info" live="polite">
            <p className="solution-method__reason">{reason}</p>
            {method !== 'coordinate' && formula?.available ? (
              <Button onClick={() => onChange('coordinate')}>{trRich('Выбрать: {{0}}', [formula.label])}</Button>
            ) : null}
          </Callout>
        ) : null}
      </div>
    );
  }
  const close = () => {
    setOpened(false);
    openerRef.current?.focus({ preventScroll: true });
  };
  /*
   * The route list is not capped. A task of the book has up to seven routes, but they come best
   * first with the default named, a native list scrolls and is drawn as a picker on a touch
   * screen, and a cap would hide a valid route the teacher may need for exactly this task. Each
   * label names the construction in the task's own letters, so the list reads as a list of
   * arguments. The fallback is one quiet line beside the list: it is a fact about preparation,
   * not a warning to read out before the class.
   */
  const routeChoice =
    routes && routes.length >= 2 ? (
      <div className="route-choice">
        {routes && routes.length >= 2 ? (
          <>
            <label className="field">
              <span className="field__label">{tr('Ход решения')}</span>
              <select
                className="select select--wide"
                aria-label={tr('Ход решения')}
                value={route ? routeKey(route) : routeKey(routes[0].code)}
                onChange={(event) => {
                  const chosen = routes.find((option) => routeKey(option.code) === event.target.value);
                  onRoute(!chosen || routeKey(chosen.code) === routeKey(routes[0].code) ? null : chosen.code);
                }}
              >
                {routes.map((option, index) => (
                  <option key={routeKey(option.code)} value={routeKey(option.code)}>
                    {option.label}
                    {index === 0 ? tr(' — по умолчанию') : ''}
                  </option>
                ))}
              </select>
            </label>
            <p className="hint hint--tight">{tr('Ответ тот же; меняются вспомогательные построения.')}</p>
          </>
        ) : null}
      </div>
    ) : null;
  const currentRoute =
    (selectedArgument ? tr('Выбранный ход решения') : routeLabel) ??
    (routes && routes.length >= 2
      ? (routes.find((option) => route && routeKey(option.code) === routeKey(route))?.label ?? routes[0].label)
      : null);
  const refusal = reason ? (
    <Callout kind="info" live="polite">
      <p className="solution-method__reason">{reason}</p>
      {alternative ? <Button onClick={() => onChange(alternative.method)}>{trRich('Выбрать: {{0}}', [alternative.label])}</Button> : null}
    </Callout>
  ) : null;
  return (
    <div className="solution-method solution-method--line" data-practice-target="solution-method">
      <div className="method-line">
        <Button
          className="method-line__choice"
          buttonRef={openerRef}
          ariaLabel={`${tr('Метод решения')}: ${selected?.label ?? ''}${authoring ? `. ${opened ? tr('Закрыть выбор метода') : tr('Сменить метод')}` : ''}`}
          ariaExpanded={opened}
          ariaControls={bodyId}
          onClick={() => setOpened(!opened)}
        >
          <span className="method-line__copy">
            <span className="method-line__label">{tr('Метод решения')}:</span> <strong>{selected?.label}</strong>
          </span>
          {authoring ? <span className="method-line__change">{opened ? tr('Закрыть выбор метода') : tr('Сменить метод')}</span> : null}
          <span aria-hidden="true">{opened ? '▴' : '▾'}</span>
        </Button>
        {authoring && !reason ? (
          <span className="method-line__status" role="status" aria-live="polite">
            {status === 'pending'
              ? tr('Проверяем метод…')
              : status === 'error'
                ? tr('Не удалось проверить метод.')
                : !ready
                  ? tr('Доступность метода проверяется после заполнения данных.')
                  : selected?.available
                    ? tr('Метод доступен.')
                    : selected?.reason}
          </span>
        ) : null}
        {currentRoute ? <span className="method-line__route">{currentRoute}</span> : null}
      </div>
      {continuation ? <p className="hint hint--tight method-continuation">{continuation}</p> : null}
      {refusal}
      {routeFallback ? (
        <p className="hint hint--tight route-choice__fallback">
          {tr('Выбранный ход решения не подходит к этим данным — показан ход решения по умолчанию.')}
        </p>
      ) : null}
      {opened ? (
        <div
          className="method-body"
          id={bodyId}
          ref={bodyRef}
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              event.stopPropagation();
              close();
            }
          }}
        >
          <fieldset className="method-options">
            <legend className={authoring ? 'sr-only' : undefined}>{tr('Метод решения')}</legend>
            {options.map((option) => {
              const blocked = ready && !option.available && status === undefined;
              const checking = status === 'pending' && !option.available;
              return (
                <div key={option.method} className={`method-option${blocked ? ' is-unavailable' : ''}`}>
                  <label className="method-option__selection">
                    <input
                      type="radio"
                      name={groupName}
                      value={option.method}
                      checked={option.method === method}
                      disabled={blocked}
                      onChange={() => {
                        onChange(option.method);
                        close();
                      }}
                    />
                    <span className="method-option__copy">
                      <strong>{option.label}</strong>
                      {ready && option.available && status === undefined ? <small>{tr('Метод доступен.')}</small> : null}
                      {checking ? <small className="method-option__reason">{tr('Проверяем метод…')}</small> : null}
                    </span>
                  </label>
                  <details className="method-option__details">
                    <summary aria-label={tr('Подробнее о методе «{{0}}»', [option.label])}>{tr('Подробнее')}</summary>
                    <p className="hint hint--tight">{option.description}</p>
                    {option.method === 'traces' && option.argument ? (
                      <p className="hint hint--tight">{traceContinuationDescription(option.argument)}</p>
                    ) : null}
                  </details>
                  {/* Said once: the chosen method's reason stands in the callout under the line. */}
                  {blocked ? (
                    <p className="method-option__reason">
                      {option.method === method && reason ? tr('Не подходит — причина выше.') : option.reason}
                    </p>
                  ) : null}
                </div>
              );
            })}
          </fieldset>
          {selectedArgument && onAutomatic ? (
            <Button
              onClick={() => {
                onAutomatic();
                close();
              }}
            >
              {tr('Автоматический выбор хода')}
            </Button>
          ) : null}
          {routeChoice ? (
            <details className="method-other-routes">
              <summary>{tr('Другие ходы этим методом')}</summary>
              {routeChoice}
            </details>
          ) : null}
          <p className="hint hint--tight">{tr('После смены метода ответ и шаги снова скрыты; чертёж и условие не меняются.')}</p>
        </div>
      ) : null}
    </div>
  );
}
