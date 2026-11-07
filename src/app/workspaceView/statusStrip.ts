/**
 * The line under the drawing: what is wanted next, in one precedence order.
 *
 * The order is the product rule, and it lives only here: errors of the scene first, then what
 * the teacher has started (notes, a capture, a request over several objects), then the figure's
 * own warning, then the sketch's vocabulary or the exact model's tool hints, then the
 * selection, and at the very end the task. The function is pure; the view turns the descriptor
 * into markup, and a message that depends on the solution is marked, not worded, here.
 */

import { tr } from '../../i18n/messages';
import { displayName } from '../../math/format';
import type { DragAxis } from '../../scene/view';
import { pointsProgress } from '../polyhedronConstructions';
import type { ContextStatus } from '../contextStatus';
import type { InteractionMode } from '../store';

type StripKind = 'default' | 'action' | 'warning' | 'error';

/** The line that says the task is solved; its words depend on the solution and are the view's. */
export const SOLVED_LINE = { solved: true } as const;

export interface StripStatus {
  mode: string | null;
  message: string | typeof SOLVED_LINE;
  kind: StripKind;
  /** An explanation surface may replace only the ordinary task guidance. */
  taskFallback?: true;
}

/** A point field waiting for its points. */
export interface WaitingField {
  label: string;
  count: number;
  chosenIds: readonly string[];
}

export interface StripInput {
  /** The first point of the scene whose coordinates cannot be resolved. */
  resolveError: { name: string; message: string } | null;
  /** The figure analysis is invalid; the message is its first issue's. */
  figureInvalid: { message: string | undefined } | null;
  templateError: string | null;
  notesEditing: boolean;
  statementPickActive: boolean;
  bodyTargetPickActive: boolean;
  /** The request over several objects that is waiting for the rest of them. */
  collecting: { title: string; prompt: string } | null;
  figureWarning: { message: string; incomplete: boolean } | null;
  /** Whose tool the strip follows: the sketch has a vocabulary of its own. */
  sketchFocused: boolean;
  /** The figure stands beside the flat drawing. */
  withFigure: boolean;
  mode: InteractionMode;
  faceSnap: boolean;
  dragAxis: DragAxis;
  /** How the points that can be moved travel, when it is known: the choice of horizontal or vertical is for the free ones only. */
  moveFreedom?: { free: boolean; plane: boolean; line: boolean };
  facesShown: boolean;
  /** The grid is a target of the tools that place a point: it is drawn and the scene holds no figure (`gridIsTarget`). */
  gridTarget: boolean;
  /** The scene holds a plane in space: it is a target of the tools that place a point and draw a line. */
  hasPlanes?: boolean;
  pendingSegmentStart: string | null;
  sketch: {
    relationPick: 'occlusion' | 'perpendicular' | null;
    pendingLineStart: boolean;
    pendingAnglePoints: number;
    selectionCount: number;
  };
  /** The field of the task that is waiting for its points, if one is. */
  waitingField: WaitingField | null;
  /** The sentence about the selection; asked only where the selection is what the strip speaks of. */
  selectionStatus: () => ContextStatus | null;
  task: {
    ready: boolean;
    pending?: boolean;
    methodUnavailable: boolean;
    /** A solution is on hand to read the answer from. */
    solutionReadable: boolean;
  };
  nameOf: (id: string) => string;
  /** The hint that sends the teacher to the control in the task panel, worded for the layout. */
  taskPanelHint: (action: string) => string;
  /** Both columns stand beside the drawing. */
  bothColumnsOpen: boolean;
}

const status = (mode: string | null, message: StripStatus['message'], kind: StripKind = 'default'): StripStatus => ({
  mode,
  message,
  kind,
});

/**
 * What to do next in a point field. `label` is null where the field's name already stands beside
 * the message (the capture bar's title): saying it again read «Секущая плоскость — Секущая
 * плоскость — выберите первую точку».
 */
export function nextPointPrompt(label: string | null, chosenIds: readonly string[], total: number, nameOf: (id: string) => string): string {
  const ordinal = [tr('первую'), tr('вторую'), tr('третью')][chosenIds.length] ?? tr('следующую');
  const chosen = chosenIds.map(nameOf);
  if (label === null) {
    return chosen.length === 0
      ? tr('Выберите {{0}} точку', [ordinal])
      : tr('Уже выбрано: {{0}}; укажите {{1}} точку из {{2}}', [chosen.join(', '), ordinal, total]);
  }
  return chosen.length === 0
    ? tr('{{0}} — выберите {{1}} точку', [label, ordinal])
    : tr('{{0}} — уже выбрано: {{1}}; укажите {{2}} точку из {{3}}', [label, chosen.join(', '), ordinal, total]);
}

function sketchStatus(input: StripInput): StripStatus {
  const { sketch, mode } = input;
  if (sketch.relationPick) {
    return status(
      sketch.relationPick === 'occlusion' ? tr('Линия за плоскостью') : tr('Перпендикуляр к плоскости'),
      sketch.relationPick === 'occlusion'
        ? tr('Щёлкайте плоскости на холсте; выбранные контуры подсвечены. Затем нажмите «Готово»')
        : tr('Щёлкните нужную плоскость на холсте и нажмите «Готово»'),
      'action',
    );
  }
  if (mode === 'pan') {
    // An unfinished construction survives «Обзор» (`keepsPendingConstruction` in the store), and
    // the strip has to say so: otherwise a teacher who went to look at another corner of the
    // sheet decides the work is lost and starts over.
    if (sketch.pendingLineStart) {
      return status(null, tr('Тащите лист мышью или пальцем; начатая ломаная ждёт — вернитесь к «Линии», чтобы продолжить'), 'action');
    }
    if (sketch.pendingAnglePoints > 0) {
      return status(
        null,
        tr('Тащите лист мышью или пальцем; начатая пометка угла ждёт — вернитесь к «Пометке угла», чтобы продолжить'),
        'action',
      );
    }
    return status(tr('Обзор'), tr('Тащите лист мышью или пальцем — чертёж при этом не меняется'), 'action');
  }
  // With «фигура рядом» (figure alongside) on, there are two drawings on screen, and the tool
  // shared by them does its own thing on each: a click on the sketch canvas places a sketch
  // point, a click on a face places a figure point. The hint must name both, otherwise it
  // describes half of the screen and is silent about what the teacher will see by poking the
  // wrong place.
  if (mode === 'points') {
    return status(
      tr('Точка'),
      input.withFigure
        ? tr('Щелчок по холсту наброска ставит точку наброска, по грани фигуры — точку фигуры')
        : tr('Щёлкните по холсту, чтобы поставить точку наброска'),
      'action',
    );
  }
  if (mode === 'draw') {
    return sketch.pendingLineStart
      ? status(null, tr('Укажите следующую точку; «Завершить ломаную» или Escape остановит построение'), 'action')
      : status(tr('Линия'), tr('Щёлкните начальную точку, затем ведите ломаную следующими щелчками'));
  }
  if (mode === 'blob') {
    return status(tr('Облако'), tr('Протяните от угла до угла — облако плоскости впишется в этот прямоугольник'), 'action');
  }
  if (mode === 'label') return status(tr('Надпись'), tr('Щёлкните по холсту, чтобы поставить надпись'), 'action');
  if (mode === 'pencil') {
    return status(tr('Карандаш'), tr('Ведите мышью или пальцем — штрих останется таким, как нарисован'), 'action');
  }
  if (mode === 'circle') {
    return status(tr('Окружность'), tr('Протяните от центра — получится эллипс, а вблизи круга ровная окружность'), 'action');
  }
  if (mode === 'angle') {
    const picked = sketch.pendingAnglePoints;
    if (picked === 0) return status(tr('Угол'), tr('Щёлкните по точке наброска — она станет вершиной угла'), 'action');
    return status(
      null,
      picked === 1 ? tr('Вершина отмечена — щёлкните точку на одной стороне') : tr('Теперь точку на второй стороне'),
      'action',
    );
  }
  if (sketch.selectionCount > 1) {
    return status(
      tr('Группа'),
      tr('Выбрано объектов: {{0}}; тяните любой из них, чтобы двигать вместе', [sketch.selectionCount]),
      'action',
    );
  }
  if (sketch.selectionCount === 1) {
    return status(tr('Набросок'), tr('Быстрые пометки — под чертежом, все свойства — на панели справа'), 'action');
  }
  return status(null, tr('Выберите инструмент на панели инструментов слева от чертежа'));
}

/** The one line under the drawing. */
/**
 * What the transfer tool says about dragging. A point on a plane or a line travels along it and the choice of horizontal
 * or vertical does not touch it, so the hint names that where such points are the ones that can be moved.
 */
function moveHint(input: StripInput): string {
  const base = tr('Перетащите точку в кружке');
  const freedom = input.moveFreedom;
  const bound = freedom ? freedom.plane || freedom.line : false;
  if (freedom && bound && !freedom.free) {
    return `${base}${freedom.plane && freedom.line ? tr(' — она движется по своей плоскости или прямой') : freedom.plane ? tr(' — она движется по своей плоскости') : tr(' — она движется по своей прямой')}`;
  }
  const free = `${base}${input.dragAxis === 'vertical' ? tr(' вверх или вниз') : tr(' по горизонтали')}`;
  return bound ? `${free}${tr('; точка на плоскости или прямой движется по ней')}` : free;
}

export function stripStatus(input: StripInput): StripStatus {
  if (input.resolveError) {
    return status(
      tr('Ошибка'),
      `${tr('Координаты точки ')}${displayName(input.resolveError.name)}: ${input.resolveError.message}`,
      'error',
    );
  }
  if (input.figureInvalid) return status(tr('Ошибка'), input.figureInvalid.message ?? '', 'error');
  // The current scene remains usable while a template value is being corrected, but its exact
  // refusal must stay visible even when the figure editor is closed. Actual errors in the scene
  // above still take precedence because they describe what is on the drawing now.
  if (input.templateError) return status(tr('Ошибка'), input.templateError, 'error');
  if (input.notesEditing) {
    return status(tr('Рисовать поверх'), tr('Пишите поверх фигуры; нажмите «К фигуре», чтобы вернуться к инструментам сцены'), 'action');
  }
  if (input.statementPickActive) {
    return status(tr('Условие'), tr('Выберите на чертеже точку, линию, грань или круглое тело для вставки'), 'action');
  }
  if (input.bodyTargetPickActive) return status(tr('Тело'), tr('Выберите круглое тело на любом видимом чертеже'), 'action');
  if (input.collecting) {
    return status(input.collecting.title, tr('{{0}}. Подойдёт любой видимый чертёж', [input.collecting.prompt]), 'action');
  }
  if (input.figureWarning) {
    return status(tr('Фигура'), input.figureWarning.message, input.figureWarning.incomplete ? 'action' : 'warning');
  }
  // The hints of the exact model («click a face», a transfer without a figure beside it) do not
  // suit a sketch: it has its own vocabulary of tools, and the task-type switches have no effect
  // here at all. While focus is switched to «Построение» (Construction), the rail and the column
  // are narrower than the figure — the strip must follow them, not the tab.
  if (input.sketchFocused) return sketchStatus(input);
  if (input.mode === 'points') {
    return status(
      tr('Точка'),
      `${
        input.gridTarget
          ? input.hasPlanes
            ? tr('Нажмите на ось, сетку или плоскость: точка встанет на ось, в плоскость Oxy или на плоскость')
            : tr('Нажмите на ось или сетку: точка встанет на ось или в плоскость Oxy')
          : input.facesShown
            ? input.hasPlanes
              ? tr('Нажмите на грань, линию, окружность, круглое тело или плоскость')
              : tr('Нажмите на грань, линию, окружность или круглое тело')
            : tr('Каркас: ставьте точки на линиях, окружностях и очерках тел')
      }${input.faceSnap ? '' : tr(' · привязка выключена')}`,
    );
  }
  if (input.mode === 'move' && !input.withFigure) {
    return status(tr('Перенос'), tr('Недоступно без фигуры рядом — включите «фигура рядом» или переключитесь на «Фигура»'), 'warning');
  }
  if (input.mode === 'move') {
    return status(tr('Перенос'), `${moveHint(input)}${input.faceSnap ? '' : tr(' · привязка выключена')}`);
  }
  if (input.mode === 'draw') {
    return input.pendingSegmentStart
      ? status(
          null,
          `${tr('Отрезок начат в ')}${input.nameOf(input.pendingSegmentStart)}${tr(' — укажите второй конец щелчком или координатами')}`,
          'action',
        )
      : status(
          tr('Отрезок'),
          input.gridTarget
            ? input.hasPlanes
              ? tr('Нажмите на две точки, оси, плоскость или сетку')
              : tr('Нажмите на две точки, оси или сетку')
            : input.facesShown
              ? input.hasPlanes
                ? tr('Нажмите на две точки, линии, грань или плоскость')
                : tr('Нажмите на две точки, линии или грань')
              : tr('Каркас: выбирайте точки, линии и очерки тел; залитых поверхностей нет'),
        );
  }
  if (input.waitingField) {
    const field = input.waitingField;
    return status(tr('Выбор'), nextPointPrompt(field.label, field.chosenIds, field.count, input.nameOf), 'action');
  }
  if (input.mode === 'select') {
    const contextual = input.selectionStatus();
    if (contextual) return status(contextual.mode, contextual.message, 'action');
  }
  if (input.task.ready) {
    if (input.task.pending) return { ...status(null, tr('Подготавливаем решение…')), taskFallback: true };
    if (input.task.methodUnavailable) return status(null, input.taskPanelHint(tr('Выберите доступный метод')), 'warning');
    // The task is already solved — calling to press «Разбор решения» is dishonest, on the lesson
    // screen too. A stale answer does not come through here: the edit that made it stale
    // cleared `solved` with it, so the strip falls to the «Разбор решения» line below.
    if (input.task.solutionReadable) return { ...status(null, SOLVED_LINE), taskFallback: true };
    return { ...status(null, input.taskPanelHint(tr('«Разбор решения»'))), taskFallback: true };
  }
  return status(
    null,
    input.bothColumnsOpen
      ? tr('Выберите, что хотите построить или найти — вкладку «Построение» или «Задача» справа')
      : tr('Выберите задачу или построение'),
  );
}

/** The bar of the running capture: the title, the instruction and the count. */
export interface CaptureRequest {
  title: string;
  message: string;
  progress?: string;
}

export interface CaptureInput {
  statementPickActive: boolean;
  bodyTargetPickActive: boolean;
  /** The label of the field the task is waiting a body for. */
  activeFieldLabel: string | null;
  collecting: { title: string; prompt: string; total: number; atLeast: number | undefined; chosenCount: number } | null;
  /** The field waiting for its points, with how many points the scene could give it. */
  waitingField: WaitingField | null;
  sceneHasPoints: number;
  bodies: readonly { kind: string }[];
  taskKind: string;
  nameOf: (id: string) => string;
}

export function captureRequestOf(input: CaptureInput): CaptureRequest | null {
  if (input.statementPickActive) {
    return { title: tr('Вставка в условие'), message: tr('Выберите точку, линию, грань или тело на любом чертеже') };
  }
  if (input.bodyTargetPickActive) {
    return { title: input.activeFieldLabel ?? tr('Тело'), message: tr('Выберите тело на любом чертеже') };
  }
  const collecting = input.collecting;
  if (collecting) {
    return {
      title: collecting.title,
      message: tr('{{0}}. Подойдёт любой видимый чертёж', [collecting.prompt]),
      progress:
        collecting.atLeast === undefined
          ? tr('{{0}} из {{1}}', [collecting.chosenCount, collecting.total])
          : pointsProgress(collecting.chosenCount, collecting.atLeast),
    };
  }
  const field = input.waitingField;
  if (!field) return null;
  /**
   * There may physically be too few points in the scene: a fresh cylinder has two — the
   * centres of the bases — while a cutting plane needs three. A silent «0 of 3» in that
   * position suggests looking for something that does not exist, so the hint says where to
   * get the points.
   */
  const short = input.sceneHasPoints < field.count && input.bodies.length > 0;
  const onlyBody = input.bodies.length === 1 ? input.bodies[0] : null;
  const bodyPointHint =
    onlyBody?.kind === 'sphere'
      ? tr('Добавьте верхнюю и нижнюю точки в свойствах шара, затем поставьте ещё одну точку на поверхности.')
      : input.taskKind === 'section' && onlyBody
        ? tr(
            'Откройте свойства тела и нажмите «Построить поперечное сечение» либо «Построить осевое сечение», а затем «Найти площадь этого сечения».',
          )
        : tr('Поставьте недостающие точки на поверхности круглого тела.');
  return {
    title: field.label,
    message: short ? bodyPointHint : nextPointPrompt(null, field.chosenIds, field.count, input.nameOf),
    progress: tr('{{0}} из {{1}}', [field.chosenIds.length, field.count]),
  };
}
