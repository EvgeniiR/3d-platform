/**
 * Арбитраж указателя: одно место, где решается «это щелчок или протяжка».
 *
 * Раньше пороги жили по отдельности в трёх местах — в объёмной сцене и в двух плоских
 * чертежах, — и расходились: на развёртке дрожание пальца в 8 px уже считалось
 * панорамой, а на фигуре ещё нет. Правило должно быть одно, иначе один и тот же жест
 * означает у доски разное в зависимости от того, на какой чертёж смотрит учитель.
 *
 * Модуль намеренно без React и без three.js: его импортируют и панели, и сцена.
 */

export type PointerKind = 'mouse' | 'coarse';

/**
 * Пороги, отделяющие щелчок от протяжки, в CSS-пикселях.
 *
 * Палец на интерактивной доске гуляет на 8–12 px даже при аккуратном касании, поэтому
 * порог щелчка обязан быть строго больше верхней границы этого разброса. Порог протяжки
 * меньше порога щелчка: начатое движение подхватывается раньше, чем касание перестаёт
 * считаться щелчком.
 */
export const GESTURE_SLOP: Record<PointerKind, { click: number; drag: number }> = {
  mouse: { click: 5, drag: 4 },
  coarse: { click: 14, drag: 10 },
};

/** Экранный радиус выбора объекта, в CSS-пикселях. */
const PICK_RADIUS: Record<PointerKind, number> = { mouse: 10, coarse: 20 };

/**
 * Сколько палец стоит на месте, чтобы касание стало долгим нажатием.
 *
 * Долгое нажатие открывает то же меню, что и правый щелчок: у интерактивной доски
 * правой кнопки нет. Своего порога смещения у жеста нет намеренно — им служит порог
 * протяжки того же указателя (`gestureSlop(pointerType, 'drag')`): палец, ушедший
 * дальше, уже вращает сцену, а два разных числа оставили бы промежуток, в котором
 * жест перестал быть нажатием и ещё не стал поворотом.
 */
export const LONG_PRESS_MS = 500;

/** Перо ведёт себя как палец: точность у него выше, но опоры на стекло нет. */
export function pointerKind(pointerType: string): PointerKind {
  return pointerType === 'mouse' ? 'mouse' : 'coarse';
}

export function gestureSlop(pointerType: string, threshold: 'click' | 'drag'): number {
  return GESTURE_SLOP[pointerKind(pointerType)][threshold];
}

export function pickRadiusPx(pointerType: string): number {
  return PICK_RADIUS[pointerKind(pointerType)];
}

/** Ровно то, что нужно жесту от события: подходит и PointerEvent, и React.PointerEvent. */
export interface PointerSample {
  clientX: number;
  clientY: number;
  pointerId: number;
  pointerType: string;
}

export type GesturePhase = 'candidate' | 'moving' | 'done';

export interface GestureSession<T> {
  readonly pointerId: number;
  readonly pointerType: string;
  readonly startX: number;
  readonly startY: number;
  readonly startTime: number;
  /** Что жест держит на время своей жизни: viewBox панели, замороженная проекция сцены. */
  readonly payload: T;
  phase: GesturePhase;
}

export function beginGesture<T>(event: PointerSample, payload: T, now = Date.now()): GestureSession<T> {
  return {
    pointerId: event.pointerId,
    pointerType: event.pointerType,
    startX: event.clientX,
    startY: event.clientY,
    startTime: now,
    payload,
    phase: 'candidate',
  };
}

export type GestureMove =
  | { kind: 'below-slop' }
  | { kind: 'started'; dx: number; dy: number }
  | { kind: 'moving'; dx: number; dy: number };

/**
 * Смещение указателя от начала жеста — с вычтенным радиусом порога.
 *
 * Без вычитания чертёж в момент срабатывания прыгал бы ровно на величину порога:
 * палец прошёл 12 px «незаметно», а панорама начиналась сразу с 12 px. Здесь в момент
 * перехода смещение равно нулю, а дальше растёт один к одному с пальцем. Возврат пальца
 * в точку нажатия возвращает и чертёж, а не уводит его в обратную сторону.
 */
export function advanceGesture<T>(
  session: GestureSession<T>,
  event: PointerSample,
  threshold: 'click' | 'drag',
): GestureMove {
  const rawX = event.clientX - session.startX;
  const rawY = event.clientY - session.startY;
  const length = Math.hypot(rawX, rawY);
  const slop = gestureSlop(session.pointerType, threshold);

  if (session.phase === 'candidate' && length < slop) return { kind: 'below-slop' };

  const started = session.phase === 'candidate';
  session.phase = 'moving';

  // length > 0 гарантировано: либо мы прошли порог выше, либо жест уже двигался и
  // нулевое смещение даёт нулевой сдвиг без деления.
  const scale = length > 0 ? Math.max(0, (length - slop) / length) : 0;
  const dx = rawX * scale;
  const dy = rawY * scale;
  return started ? { kind: 'started', dx, dy } : { kind: 'moving', dx, dy };
}

/** Жест закончился щелчком: указатель так и не ушёл дальше порога. */
export function isTap<T>(session: GestureSession<T>, event: PointerSample): boolean {
  if (session.phase === 'moving') return false;
  const length = Math.hypot(event.clientX - session.startX, event.clientY - session.startY);
  return length < gestureSlop(session.pointerType, 'click');
}

/**
 * Захват берётся на устойчивом элементе, а не на том, что оказалось под пальцем:
 * иначе жест теряется, как только палец сходит с дочерней фигуры на соседнюю.
 */
export function capturePointer(element: Element, event: PointerSample): void {
  try {
    element.setPointerCapture?.(event.pointerId);
  } catch {
    // Синтетический или уже завершившийся pointer не участвует в active-pointer
    // таблице браузера. Сам жест всё ещё можно обработать без capture.
  }
}

export function releasePointer(element: Element, session: GestureSession<unknown>): void {
  if (element.hasPointerCapture?.(session.pointerId)) element.releasePointerCapture(session.pointerId);
}
