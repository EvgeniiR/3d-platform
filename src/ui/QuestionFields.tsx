/** Canonical question operands, independent of the teacher's wording (D-012, D-061). */
import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { tr } from '../i18n/messages';
import { plainName, displayName } from '../math/format';
import { shiftedSectionReason, type Action, type AppState } from '../app/store';
import { sectionShifted } from '../app/sectionConstructions';
import type { StatementReference } from '../app/document';
import { fillSlotActions } from '../app/slotFill';
import { questionFieldFilled, targetFieldValue } from '../app/taskReadiness';
import { statementNamesTaskField } from '../app/statementTokens';
import { referenceOptions } from '../tasks/statementReferences';
import { describePlane, sectionPlaneName } from '../model/sceneWording';
import { SPACE_TARGET } from '../model/types';
import {
  FIGURE_TARGET,
  getTaskSpec,
  isPlaneSlotValue,
  planeFieldFormRefusal,
  slotHasValue,
  slotIds,
  targetTakes,
  type SlotSpec,
} from '../solve/types';
import { Button, Chip, Select } from './atoms';
import type { QuestionInputController } from './useQuestionInput';

interface Props {
  hidden?: boolean;
  state: AppState;
  faces: readonly { ids: readonly string[] }[];
  bodies: readonly { id: string; label: string }[];
  polyhedra: readonly { id: string; label: string; error: string | null }[];
  onFocus: (reference: StatementReference | null) => void;
  dispatch: (action: Action) => void;
  input: QuestionInputController;
}

/** The placeholder identifies the mathematical operand, even before any points are named. */
function emptyOperand(field: SlotSpec): string {
  if (field.target) return tr('Выберите тело');
  if (field.plane) return tr('Выберите плоскость');
  if (field.count === 2) return tr('Выберите прямую или две точки');
  return field.count === 1 ? tr('Выберите точку') : tr('Выберите точки по порядку');
}

export function QuestionFields(props: Props): ReactNode {
  return (
    <div className="slots" id="task-data-slots" hidden={props.hidden}>
      {getTaskSpec(props.state.taskKind).slots.map((field) => (
        <QuestionField key={field.key} {...props} field={field} />
      ))}
    </div>
  );
}

function QuestionField({
  state,
  faces,
  bodies,
  polyhedra,
  onFocus,
  dispatch,
  field,
  input,
  hidden,
}: Props & { field: SlotSpec }): ReactNode {
  const [query, setQuery] = useState('');
  const pickerId = useId();
  const search = useRef<HTMLInputElement>(null);
  const picker = useRef<HTMLDivElement>(null);
  const nameButton = useRef<HTMLButtonElement>(null);
  const editButton = useRef<HTMLButtonElement>(null);
  const pickerHadFocus = useRef(false);
  const previousNameField = useRef(false);
  const value = state.slots[field.key];
  const chosen = slotIds(value);
  const target = targetFieldValue(state, field);
  const full = questionFieldFilled(state, field);
  const active = state.activeSlot === field.key;
  const [expanded, setExpanded] = useState(false);
  const editing = active || expanded;
  useEffect(() => {
    if (hidden) setExpanded(false);
  }, [hidden]);

  const byName = active && input.mode === 'name';
  const plane = isPlaneSlotValue(value);
  const nameOf = (id: string) => displayName(state.scene.points.find((point) => point.id === id)?.name ?? '?');
  const options = useMemo(() => referenceOptions(state, faces, field), [state, faces, field]);
  const nameOptions = [
    ...options.map((option) => ({ ...option, actions: fillSlotActions(field, option.reference) ?? [], reason: null as string | null })),
    ...(field.plane
      ? state.scene.sections
          .filter((section) => planeFieldFormRefusal(field, section.form) === null)
          .map((section) => ({
            key: `section:${section.id}`,
            label:
              section.target === SPACE_TARGET
                ? tr('Плоскость {{0}}', [sectionPlaneName(state.scene, section)])
                : tr('Плоскость сечения {{0}}', [sectionPlaneName(state.scene, section)]),
            group: section.target === SPACE_TARGET ? tr('Плоскости') : tr('Сечения'),
            actions: [
              { type: 'set-active-slot', key: field.key },
              { type: 'pick-section', id: section.id },
            ] as Action[],
            reason: sectionShifted(section) ? shiftedSectionReason(state.scene, section) : null,
          }))
      : []),
  ];
  const normalized = plainName(query.trim()).toLocaleLowerCase();
  const shown = nameOptions.filter((option) => plainName(`${option.group} ${option.label}`).toLocaleLowerCase().includes(normalized));
  useEffect(() => {
    if (byName) {
      setQuery('');
      const element = search.current;
      const scroll = element?.closest<HTMLElement>('.column__scroll');
      if (element?.closest('[hidden], [inert]')) {
        previousNameField.current = byName;
        return;
      }
      if (element && scroll) {
        const box = element.getBoundingClientRect();
        const view = scroll.getBoundingClientRect();
        if (box.top < view.top || box.bottom > view.bottom) scroll.scrollTop += box.top - view.top - 80;
      }
      element?.focus({ preventScroll: true });
    } else if (previousNameField.current && state.activeSlot === null && pickerHadFocus.current) {
      const target = full && !editing ? editButton.current : nameButton.current;
      if (!target?.closest('[hidden], [inert]')) target?.focus({ preventScroll: true });
    }
    previousNameField.current = byName;
  }, [byName, state.activeSlot, full, editing]);
  const figure = targetTakes(field.target, 'figure') && state.scene.points.some((point) => point.role === 'vertex');
  const targetOptions = [
    ...(figure && field.defaultTarget !== null ? [] : [{ value: '', label: tr('Выберите тело') }]),
    ...(figure ? [{ value: FIGURE_TARGET, label: tr('Многогранник фигуры') }] : []),
    ...(targetTakes(field.target, 'body') ? bodies.map((body) => ({ value: body.id, label: body.label })) : []),
    ...(targetTakes(field.target, 'polyhedron')
      ? polyhedra.map((body) => ({ value: body.id, label: body.error ? tr('{{0}} (не построен)', [body.label]) : body.label }))
      : []),
  ];
  const hasValue = field.target ? Boolean(target) : slotHasValue(value);
  const canClear = field.target ? Boolean(target) && (field.defaultTarget === null || target !== FIGURE_TARGET) : hasValue;
  const stopNames = () => {
    if (picker.current?.contains(document.activeElement)) nameButton.current?.focus({ preventScroll: true });
    input.cancel();
  };
  const drawingLabel =
    active && input.mode === 'drawing' ? tr('Остановить выбор') : full && !active ? tr('Выбрать заново') : tr('Выбрать на чертеже');
  const nameLabel = byName ? tr('Остановить выбор') : full && !active ? tr('Выбрать заново по имени') : tr('Выбрать по имени');
  return (
    <section
      className={`slot question-field${active ? ' is-active' : ''}${full ? ' is-full' : ''}${editing ? ' is-editing' : ''}`}
      data-slot-key={field.key}
    >
      <div className="question-field__head">
        <strong className="slot__label">{field.label}</strong>
        {editing && !field.target && !plane ? (
          <span className="slot__count" aria-live="polite">
            {chosen.length}/{field.count}
          </span>
        ) : null}
        {editing && canClear ? (
          <Button
            size="sm"
            variant="ghost"
            ariaLabel={tr('Очистить поле «{{0}}»', [field.label])}
            onClick={() => dispatch({ type: 'restart-slot', key: field.key })}
          >
            {tr('Очистить')}
          </Button>
        ) : null}
      </div>
      {full && !editing ? (
        <>
          <span className="question-field__value">
            {field.target
              ? targetOptions.find((option) => option.value === target)?.label
              : plane
                ? describePlane(state.scene, value, 'field')
                : chosen.map(nameOf).join('')}
          </span>
          <Button
            className="question-field__edit"
            buttonRef={editButton}
            size="sm"
            variant="ghost"
            ariaLabel={tr('Изменить поле «{{0}}»', [field.label])}
            onClick={() => setExpanded(true)}
          >
            {tr('Изменить')}
          </Button>
        </>
      ) : null}
      {field.target ? (
        <div className="question-target-input" hidden={full && !editing}>
          <Select
            value={target}
            onChange={(next) => dispatch({ type: 'set-slot-target', key: field.key, value: next })}
            options={targetOptions}
            ariaLabel={field.label}
          />
        </div>
      ) : (
        <div className="slot__chips" hidden={!editing && full}>
          {plane ? (
            <Chip
              onRemove={() => dispatch({ type: 'slot-remove-point', key: field.key, index: 0 })}
              removeLabel={tr('Убрать плоскость из поля «{{0}}»', [field.label])}
            >
              {describePlane(state.scene, value, 'field')}
            </Chip>
          ) : (
            chosen.map((id, index) => (
              <Chip
                key={`${id}-${index}`}
                onRemove={() => dispatch({ type: 'slot-remove-point', key: field.key, index })}
                removeLabel={tr('Убрать точку {{0}} из поля «{{1}}»', [nameOf(id), field.label])}
              >
                {nameOf(id)}
              </Chip>
            ))
          )}
          {!hasValue ? <span className="question-field__empty">{emptyOperand(field)}</span> : null}
        </div>
      )}
      <div
        className="question-field__actions"
        hidden={full && !editing}
        onPointerEnter={(event) => {
          if (event.pointerType === 'mouse') onFocus({ kind: 'taskField', key: field.key });
        }}
        onPointerLeave={(event) => {
          if (event.pointerType === 'mouse') onFocus(null);
        }}
      >
        <Button
          size="sm"
          active={active && input.mode === 'drawing'}
          ariaLabel={`${drawingLabel}: ${tr('На чертеже')}: ${field.label}`}
          onClick={() => (active && input.mode === 'drawing' ? input.cancel() : input.startField(field.key, 'drawing'))}
        >
          {active && input.mode === 'drawing' ? tr('Остановить выбор') : tr('На чертеже')}
        </Button>
        <Button
          size="sm"
          variant="ghost"
          ariaExpanded={byName}
          ariaControls={pickerId}
          ariaLabel={`${nameLabel}: ${field.label}`}
          buttonRef={nameButton}
          onClick={() => (byName ? stopNames() : input.startField(field.key, 'name'))}
        >
          {byName ? tr('Остановить выбор') : tr('По имени')}
        </Button>
      </div>
      {active ? (
        <p className="question-field__progress hint" role="status">
          {field.label}: {field.hint ?? emptyOperand(field)}
        </p>
      ) : null}
      {field.planeDefinitions && !plane ? (
        <p className="hint hint--tight">
          {field.perpendicularPlane
            ? tr('Грань, три точки или построенная плоскость.')
            : tr('Грань, три точки или плоскость построенного сечения.')}
        </p>
      ) : null}
      {byName ? (
        <div
          className="question-operand-picker"
          id={pickerId}
          ref={picker}
          onFocusCapture={() => {
            pickerHadFocus.current = true;
          }}
          onBlurCapture={(event) => {
            if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) pickerHadFocus.current = false;
          }}
        >
          <strong>{field.label}</strong>
          <label className="field">
            <span className="sr-only">{tr('Поиск объекта для поля «{{0}}»', [field.label])}</span>
            <input
              ref={search}
              className="text-input"
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Escape') {
                  event.stopPropagation();
                  stopNames();
                }
              }}
            />
          </label>
          <div className="question-operand-picker__options">
            {shown.map((option) => (
              <button
                type="button"
                key={option.key}
                disabled={option.reason !== null}
                onClick={() => {
                  for (const action of option.actions) dispatch(action);
                  setQuery('');
                  requestAnimationFrame(() => {
                    const element = search.current;
                    if (!element?.closest('[hidden], [inert]')) element?.focus({ preventScroll: true });
                  });
                }}
              >
                {option.label}
                {option.reason ? <small className="question-operand-picker__refusal">{option.reason}</small> : null}
              </button>
            ))}
            {shown.length === 0 ? <p className="hint">{tr('Ничего не найдено.')}</p> : null}
          </div>
          <Button size="sm" variant="ghost" onClick={stopNames}>
            {tr('Остановить выбор')}
          </Button>
        </div>
      ) : null}
      {state.statement.mode === 'scene' && !statementNamesTaskField(state, field.key) ? (
        <div className="slot__unnamed">
          <span>{tr('Условие не называет это поле')}</span>
          <Button size="sm" variant="ghost" onClick={() => dispatch({ type: 'mention-task-field', key: field.key })}>
            {tr('Вернуть в условие')}
          </Button>
        </div>
      ) : null}
    </section>
  );
}
