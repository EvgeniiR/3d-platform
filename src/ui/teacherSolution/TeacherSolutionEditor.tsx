/**
 * The editor of the teacher's own solution (D-104): a route of the problem column, not a dialog, so the
 * drawing stays pressable. Steps with a title, prose, formula lines and two lists of objects; the answer.
 *
 * Objects are added by a capture the teacher starts (D-042): "From the drawing", presses on the drawing, "Done" —
 * or by name for what cannot be pressed. Formulas are typed or built with the keypad, and a press on a point
 * during capture writes its name in the formula notation. Every edit is a reducer action (`teacher-*`), so
 * it is one undo step; a run of typing in one field folds into one.
 */
import { type ReactNode, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { tr } from '../../i18n/messages';
import { escapeName } from '../../math/format';
import { teacherObjectChoices, teacherCaptureKinds, teacherObjectOf } from '../../app/teacherSolutionCapture';
import type { FormOperandRequest } from '../../app/formOperand';
import type { Action, AppState } from '../../app/store';
import type { TeacherObjectList } from '../../app/store/teacherSolution';
import {
  TEACHER_SOLUTION_LIMITS as LIMITS,
  mayAppear,
  teacherObjectKey,
  type TeacherStep,
  type TeacherStepObject,
} from '../../model/teacherSolution';
import { describeTeacherObject } from '../../model/teacherSolutionWording';
import { Button, Formula } from '../atoms';
import { OperandNamePicker } from '../figure/OperandSelect';
import { insertAtCaret, texKeys, type TexKey } from './texKeypad';
import { proseTex, texIsFinished } from './teacherTex';
import './teacherSolution.css';

export interface TeacherSolutionEditorProps {
  state: AppState;
  dispatch: (action: Action) => void;
  /** The capture waiting for presses on the drawing, if any (`useFormOperand`). */
  formOperand: FormOperandRequest | null;
  onStartFormOperand: (request: FormOperandRequest) => void;
  onCancelFormOperand: (owner?: string) => void;
  /** Back to the task. */
  onClose: () => void;
  /** Open the walkthrough with the teacher's steps. */
  onPresent: () => void;
}

let gestureSeed = 0;
const newGesture = (): string => `g${(gestureSeed += 1)}`;

/** An input that tells its edits apart: everything typed between focus and blur is one gesture, so one undo step. */
function TypedField(props: {
  value: string;
  label: string;
  multiline?: boolean;
  mono?: boolean;
  invalid?: boolean;
  maxLength: number;
  placeholder?: string;
  onChange: (value: string, gesture: string) => void;
  register?: (element: HTMLInputElement | HTMLTextAreaElement | null) => void;
  onCaret?: (element: HTMLInputElement | HTMLTextAreaElement) => void;
}): ReactNode {
  const gesture = useRef('');
  if (gesture.current === '') gesture.current = newGesture();
  const common = {
    value: props.value,
    maxLength: props.maxLength,
    placeholder: props.placeholder,
    'aria-label': props.label,
    spellCheck: false,
    autoComplete: 'off',
    className: `text-input${props.mono ? ' text-input--mono' : ''}${props.invalid ? ' is-invalid' : ''}`,
    'aria-invalid': props.invalid ? true : undefined,
    onFocus: () => {
      gesture.current = newGesture();
    },
    onBlur: (event: { currentTarget: HTMLInputElement | HTMLTextAreaElement }) => props.onCaret?.(event.currentTarget),
    onSelect: (event: { currentTarget: HTMLInputElement | HTMLTextAreaElement }) => props.onCaret?.(event.currentTarget),
  };
  return props.multiline ? (
    <textarea {...common} ref={props.register} rows={3} onChange={(event) => props.onChange(event.target.value, gesture.current)} />
  ) : (
    <input {...common} ref={props.register} type="text" onChange={(event) => props.onChange(event.target.value, gesture.current)} />
  );
}

export function TeacherSolutionEditor(props: TeacherSolutionEditorProps): ReactNode {
  const { state, dispatch, formOperand, onStartFormOperand, onCancelFormOperand } = props;
  const scene = state.scene;
  const steps = scene.teacherSolution?.steps ?? [];
  const solution = scene.teacherSolution;
  /* Steps the teacher has folded away; a fold is only a view and is not stored. */
  const [folded, setFolded] = useState<ReadonlySet<string>>(new Set());
  const unfinished = [...steps.flatMap((step) => step.lines), solution?.answer ?? ''].filter((line) => !texIsFinished(line)).length;

  const latest = useRef({ state, dispatch });
  latest.current = { state, dispatch };

  /* Formula fields: their elements, and where the caret was last, so a key of the keypad lands where the teacher left it. */
  const fields = useRef(new Map<string, HTMLInputElement | HTMLTextAreaElement>());
  const lastCaret = useRef<{ container: string; index: number; start: number; end: number } | null>(null);
  const pending = useRef<{ container: string; index: number; at: number } | null>(null);
  const fieldId = (container: string, index: number): string => `${container}:${index}`;

  useLayoutEffect(() => {
    const wanted = pending.current;
    if (!wanted) return;
    pending.current = null;
    const element = fields.current.get(fieldId(wanted.container, wanted.index));
    if (element && document.activeElement === element) element.setSelectionRange(wanted.at, wanted.at);
  });

  /* Captures this editor has started end with it. */
  const started = useRef(new Set<string>());
  useEffect(
    () => () => {
      for (const owner of started.current) onCancelFormOperand(owner);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the cancel handler is stable for the life of the route
    [],
  );
  const capture = (request: Omit<FormOperandRequest, 'keep'>): void => {
    started.current.add(request.owner);
    onStartFormOperand({ ...request, keep: true });
  };
  const activeOwner = formOperand?.owner ?? null;

  const lineOf = (container: string, index: number): string => {
    const current = latest.current.state.scene.teacherSolution;
    if (container === 'answer') return current?.answer ?? '';
    return current?.steps.find((step) => step.id === container)?.lines[index] ?? '';
  };

  const writeLine = (container: string, index: number, value: string, gesture?: string): void => {
    if (container === 'answer') dispatch({ type: 'teacher-answer', field: 'answer', value, gesture });
    else dispatch({ type: 'teacher-step-line', id: container, index, value, gesture });
  };

  /** A key of the keypad, or a point's name: at the caret of the line last worked in, else at the end of the last line. */
  const insertInto = (container: string, tex: string, caretAt?: number): void => {
    const current = latest.current.state.scene.teacherSolution;
    const count = container === 'answer' ? 1 : (current?.steps.find((step) => step.id === container)?.lines.length ?? 0);
    if (count === 0) {
      latest.current.dispatch({ type: 'teacher-step-line-add', id: container, value: tex });
      return;
    }
    const last = lastCaret.current?.container === container && lastCaret.current.index < count ? lastCaret.current : null;
    const index = last ? last.index : count - 1;
    const text = lineOf(container, index);
    const start = last ? last.start : text.length;
    const end = last ? last.end : text.length;
    const result = insertAtCaret(text, start, end, tex, caretAt);
    pending.current = { container, index, at: result.caret };
    lastCaret.current = { container, index, start: result.caret, end: result.caret };
    writeLine(container, index, result.value);
  };

  const rememberCaret = (container: string, index: number) => (element: HTMLInputElement | HTMLTextAreaElement) => {
    lastCaret.current = {
      container,
      index,
      start: element.selectionStart ?? element.value.length,
      end: element.selectionEnd ?? element.value.length,
    };
  };

  const pointCapture = (container: string): void => {
    const owner = `teacher-formula:${container}`;
    if (activeOwner === owner) {
      onCancelFormOperand(owner);
      return;
    }
    capture({
      owner,
      title: tr('Имя точки в формулу'),
      accepts: ['point'],
      pick: (selection) => {
        if (selection.kind !== 'point') return false;
        const point = latest.current.state.scene.points.find((candidate) => candidate.id === selection.id);
        if (!point) return false;
        insertInto(container, escapeName(point.name));
        return true;
      },
    });
  };

  const objectCapture = (step: TeacherStep, list: TeacherObjectList, at: number): void => {
    const owner = `teacher-objects:${step.id}:${list}`;
    if (activeOwner === owner) {
      onCancelFormOperand(owner);
      return;
    }
    capture({
      owner,
      title: list === 'show' ? tr('Шаг {{0}}: что подсвечивать', [at + 1]) : tr('Шаг {{0}}: что появляется', [at + 1]),
      accepts: teacherCaptureKinds(list),
      pick: (selection) => {
        const object = teacherObjectOf(selection);
        if (!object) return false;
        latest.current.dispatch({ type: 'teacher-step-object-add', id: step.id, list, object });
        return true;
      },
    });
  };

  const keys = texKeys();
  const keypad = (container: string): ReactNode => (
    <div className="teacher-keypad" role="group" aria-label={tr('Клавиши формул')}>
      {keys.map((key: TexKey) => (
        <Button
          key={key.id}
          ariaLabel={key.title}
          title={key.title}
          className="teacher-keypad__key"
          onClick={() => insertInto(container, key.tex, key.caret)}
        >
          {key.label}
        </Button>
      ))}
      <Button
        className="teacher-keypad__point"
        variant={activeOwner === `teacher-formula:${container}` ? 'primary' : 'default'}
        title={tr('Нажмите точку на чертеже: её имя встанет в формулу')}
        onClick={() => pointCapture(container)}
      >
        {activeOwner === `teacher-formula:${container}` ? tr('Остановить выбор') : tr('Имя точки с чертежа')}
      </Button>
    </div>
  );

  const objectList = (step: TeacherStep, list: TeacherObjectList, at: number): ReactNode => (
    <ObjectList
      key={list}
      step={step}
      list={list}
      scene={scene}
      active={activeOwner === `teacher-objects:${step.id}:${list}`}
      onCapture={() => objectCapture(step, list, at)}
      onAdd={(object) => dispatch({ type: 'teacher-step-object-add', id: step.id, list, object })}
      onRemove={(object) => dispatch({ type: 'teacher-step-object-remove', id: step.id, list, object })}
    />
  );

  const formulaRow = (container: string, index: number, value: string, label: string, remove?: () => void): ReactNode => {
    const finished = texIsFinished(value);
    return (
      <div className="teacher-line" key={index}>
        <div className="teacher-line__edit">
          <TypedField
            mono
            invalid={!finished}
            value={value}
            label={label}
            maxLength={container === 'answer' ? LIMITS.answer : LIMITS.line}
            register={(element) => {
              if (element) fields.current.set(fieldId(container, index), element);
              else fields.current.delete(fieldId(container, index));
            }}
            onCaret={rememberCaret(container, index)}
            onChange={(next, gesture) => writeLine(container, index, next, gesture)}
          />
          {remove ? (
            <Button size="sm" variant="ghost" onClick={remove}>
              {tr('Убрать строку')}
            </Button>
          ) : null}
        </div>
        <div className="teacher-line__preview" data-testid="teacher-line-preview">
          {value.trim() === '' ? (
            <span className="hint hint--tight">{tr('Здесь появится формула')}</span>
          ) : finished ? (
            <Formula tex={proseTex(value)} block fit verbatim />
          ) : (
            <span className="teacher-line__unfinished" role="alert">
              {tr('Формула не закончена: не закрыта скобка или у знака нет аргумента. Класс увидит её красной строкой.')}
            </span>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="panel task-panel teacher-editor" data-testid="teacher-solution-editor">
      <header className="teacher-editor__head">
        <Button variant="ghost" onClick={props.onClose}>
          {tr('‹ К задаче')}
        </Button>
        <h2>{tr('Решение учителя')}</h2>
        <Button variant="primary" className="teacher-editor__present" disabled={steps.length === 0} onClick={props.onPresent}>
          {tr('Показать моё решение')}
        </Button>
        {steps.length === 0 ? <span className="hint hint--tight teacher-editor__note">{tr('Добавьте хотя бы один шаг.')}</span> : null}
        {unfinished > 0 ? (
          <span className="teacher-line__unfinished teacher-editor__note" role="status" data-testid="teacher-unfinished">
            {tr('Незаконченных формул: {{0}}. Класс увидит их красной строкой.', [unfinished])}
          </span>
        ) : null}
      </header>
      <p className="hint hint--tight">
        {tr('Ваши шаги, формулы и ответ. Площадка показывает их классу и не проверяет: за верность отвечаете вы.')}
      </p>

      {steps.length === 0 ? (
        <p className="hint">{tr('Шагов пока нет. Добавьте первый: заголовок, пояснение, формулы и объекты на чертеже.')}</p>
      ) : null}

      <ol className="teacher-steps">
        {steps.map((step, at) => {
          const isFolded = folded.has(step.id);
          return (
            <li key={step.id} className="teacher-step" data-testid="teacher-step">
              <div className="teacher-step__bar">
                <h3>
                  {tr('Шаг {{0}}', [at + 1])}
                  {isFolded && step.title.trim() !== '' ? <span className="teacher-step__title"> · {step.title}</span> : null}
                </h3>
                <span className="teacher-step__moves">
                  <Button
                    size="sm"
                    ariaExpanded={!isFolded}
                    onClick={() =>
                      setFolded((before) => new Set(isFolded ? [...before].filter((id) => id !== step.id) : [...before, step.id]))
                    }
                  >
                    {isFolded ? tr('Развернуть шаг') : tr('Свернуть шаг')}
                  </Button>
                  <Button size="sm" disabled={at === 0} onClick={() => dispatch({ type: 'teacher-step-move', id: step.id, by: -1 })}>
                    {tr('Выше')}
                  </Button>
                  <Button
                    size="sm"
                    disabled={at === steps.length - 1}
                    onClick={() => dispatch({ type: 'teacher-step-move', id: step.id, by: 1 })}
                  >
                    {tr('Ниже')}
                  </Button>
                  <Button size="sm" variant="danger" onClick={() => dispatch({ type: 'teacher-step-remove', id: step.id })}>
                    {tr('Удалить шаг')}
                  </Button>
                </span>
              </div>

              {isFolded ? null : (
                <>
                  <label className="field">
                    <span className="field__label">{tr('Заголовок шага')}</span>
                    <TypedField
                      value={step.title}
                      label={tr('Заголовок шага {{0}}', [at + 1])}
                      maxLength={LIMITS.title}
                      placeholder={tr('Например: проведём диагональ грани')}
                      onChange={(value, gesture) => dispatch({ type: 'teacher-step-text', id: step.id, field: 'title', value, gesture })}
                    />
                  </label>
                  <label className="field">
                    <span className="field__label">{tr('Пояснение')}</span>
                    <TypedField
                      multiline
                      value={step.text}
                      label={tr('Пояснение шага {{0}}', [at + 1])}
                      maxLength={LIMITS.text}
                      onChange={(value, gesture) => dispatch({ type: 'teacher-step-text', id: step.id, field: 'text', value, gesture })}
                    />
                  </label>

                  <div className="teacher-formulas">
                    <span className="field__label">{tr('Формулы')}</span>
                    {step.lines.map((line, index) =>
                      formulaRow(step.id, index, line, tr('Формула {{0}} шага {{1}}', [index + 1, at + 1]), () =>
                        dispatch({ type: 'teacher-step-line-remove', id: step.id, index }),
                      ),
                    )}
                    <Button
                      disabled={step.lines.length >= LIMITS.lines}
                      onClick={() => dispatch({ type: 'teacher-step-line-add', id: step.id })}
                    >
                      {tr('Добавить строку')}
                    </Button>
                    {keypad(step.id)}
                  </div>

                  {objectList(step, 'show', at)}
                  {objectList(step, 'appears', at)}
                </>
              )}
            </li>
          );
        })}
      </ol>

      <Button disabled={steps.length >= LIMITS.steps} onClick={() => dispatch({ type: 'teacher-step-add' })}>
        {tr('Добавить шаг')}
      </Button>

      <section className="teacher-answer task-subsection" aria-labelledby="teacher-answer-heading">
        <h3 id="teacher-answer-heading">{tr('Ответ учителя')}</h3>
        <p className="hint hint--tight">{tr('Класс видит ответ только после того, как вы нажмёте «Показать ответ».')}</p>
        <div className="teacher-formulas">
          <span className="field__label">{tr('Ответ формулой')}</span>
          {formulaRow('answer', 0, solution?.answer ?? '', tr('Ответ учителя: формула'))}
          {keypad('answer')}
        </div>
        <label className="field">
          <span className="field__label">{tr('Ответ словами')}</span>
          <TypedField
            value={solution?.answerText ?? ''}
            label={tr('Ответ учителя: слова')}
            maxLength={LIMITS.answerText}
            onChange={(value, gesture) => dispatch({ type: 'teacher-answer', field: 'answerText', value, gesture })}
          />
        </label>
      </section>
      {solution ? (
        <Button variant="danger" onClick={() => dispatch({ type: 'teacher-solution-remove' })}>
          {tr('Удалить решение')}
        </Button>
      ) : null}
    </div>
  );
}

/** One list of a step's objects: what is in it now, an object that is gone marked as such, and the two ways to add. */
function ObjectList(props: {
  step: TeacherStep;
  list: TeacherObjectList;
  scene: AppState['scene'];
  active: boolean;
  onCapture: () => void;
  onAdd: (object: TeacherStepObject) => void;
  onRemove: (object: TeacherStepObject) => void;
}): ReactNode {
  const { step, list, scene } = props;
  const objects = step[list];
  const [byName, setByName] = useState(false);
  const heading = list === 'show' ? tr('Подсвечивать на этом шаге') : tr('Появляется на этом шаге');
  const hint =
    list === 'show'
      ? tr('Эти объекты выделяются цветом, пока шаг открыт.')
      : tr('Построения и отметки, которых нет на чертеже, пока шаг не показан. Вершины, рёбра и грани фигуры не появляются.');
  const choices = byName
    ? teacherObjectChoices(scene, list).filter((choice) => !objects.some((object) => teacherObjectKey(object) === choice.value))
    : [];
  return (
    <div className="teacher-objects" data-testid={`teacher-objects-${list}`}>
      <span className="field__label">{heading}</span>
      <p className="hint hint--tight">{hint}</p>
      {objects.length > 0 ? (
        <ul className="teacher-objects__list">
          {objects.map((object) => {
            const label = describeTeacherObject(scene, object);
            return (
              <li key={teacherObjectKey(object)} className={label === null ? 'is-gone' : undefined}>
                <span className="teacher-objects__name">
                  {label ?? tr('объект удалён')}
                  {list === 'appears' && label !== null && !mayAppear(scene, object) ? ` — ${tr('появиться не может')}` : ''}
                </span>
                <Button size="sm" variant="ghost" onClick={() => props.onRemove(object)}>
                  {label === null ? tr('Убрать из списка') : tr('Убрать')}
                </Button>
              </li>
            );
          })}
        </ul>
      ) : null}
      <div className="teacher-objects__add">
        <Button variant={props.active ? 'primary' : 'default'} onClick={props.onCapture}>
          {props.active ? tr('Остановить выбор') : tr('Добавить с чертежа')}
        </Button>
        <Button variant="ghost" ariaExpanded={byName} onClick={() => setByName(!byName)}>
          {tr('По имени')}
        </Button>
      </div>
      {byName ? (
        <OperandNamePicker
          options={choices}
          onPick={(value) => {
            const choice = choices.find((candidate) => candidate.value === value);
            if (choice) props.onAdd(choice.object);
          }}
        />
      ) : null}
    </div>
  );
}
