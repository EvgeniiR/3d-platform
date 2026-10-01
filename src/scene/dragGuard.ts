/**
 * Непрерывность переноса точки.
 *
 * Луч мыши, идущий вдоль поверхности сноса, переводит один пиксель дрожания в десятки
 * мировых единиц, и точка уезжает разрывным скачком: в аудите очередное движение
 * указателя примерно на 11 px сдвинуло координату с 3678 до 5931. Абсолютный предел
 * координаты здесь не годится — учитель имеет право увести точку сколь угодно далеко,
 * просто не одним кадром. Поэтому ограничивается не координата, а шаг: мировое смещение
 * за кадр соотносится с экранным смещением за тот же кадр.
 *
 * Модуль без three.js: величины приходят числами, чтобы правило проверялось без WebGL.
 */

export interface ContinuityLimits {
  /** Мировых единиц на экранный пиксель у точки захвата. */
  worldPerPixel: number;
  /** Радиус сцены на момент захвата. */
  sceneRadius: number;
}

/** Пол в пикселях: pointermove приходит и с нулевым смещением, а луч всё равно чуть двигается. */
export const DRAG_PIXEL_FLOOR = 1;

/**
 * Запас на косую плоскость. Масштаб меряется один раз, в точке захвата, а по мере ухода
 * указателя к горизонту растёт: угол падения луча может упасть с прямого до принятой
 * границы скольжения (косинус 0,12), а это уже больше восьмикратного роста. Двенадцать
 * покрывают его вместе с ростом расстояния и всё ещё на три порядка меньше разрыва,
 * ради которого правило вводится.
 */
export const DRAG_SCALE_SLACK = 12;

/** Ни один кадр не сдвигает точку больше, чем на эту долю радиуса сцены. */
export const DRAG_RADIUS_CAP = 0.75;

/** Сколько мира допустимо пройти за кадр при таком экранном смещении. */
export function continuityBudget(screenDelta: number, limits: ContinuityLimits): number {
  return Math.min(
    limits.worldPerPixel * (screenDelta + DRAG_PIXEL_FLOOR) * DRAG_SCALE_SLACK,
    limits.sceneRadius * DRAG_RADIUS_CAP,
  );
}

export function acceptsDelta(worldDelta: number, screenDelta: number, limits: ContinuityLimits): boolean {
  if (!Number.isFinite(worldDelta) || !Number.isFinite(screenDelta)) return false;
  return worldDelta <= continuityBudget(screenDelta, limits);
}

export interface RefitInput {
  /** Кадр запрошен явно: новая сцена, загруженный документ, кнопка вида. */
  requested: boolean;
  /** Текущий радиус сцены и радиус, под который камера подбиралась в прошлый раз. */
  sceneRadius: number;
  fittedRadius: number;
  /** Идёт ли сейчас перенос точки. */
  dragging: boolean;
}

/** Насколько сцена должна вырасти или сжаться, чтобы кадр стоило подбирать заново. */
export const REFIT_GROWTH = 1.35;
export const REFIT_SHRINK = 0.7;

export type RefitDecision = 'now' | 'later' | 'no';

/**
 * Двигать ли камеру.
 *
 * Пока точку тащат — никогда: перенос считается в том же кадре, в котором начался,
 * а камера, подстроившаяся под выросшую фигуру, сама разгоняет то движение, из-за
 * которого фигура и выросла. Отложенный кадр не теряется — он случится на отпускании.
 */
export function refitDecision({ requested, sceneRadius, fittedRadius, dragging }: RefitInput): RefitDecision {
  const ratio = fittedRadius > 0 ? sceneRadius / fittedRadius : Infinity;
  if (!(requested || ratio > REFIT_GROWTH || ratio < REFIT_SHRINK)) return 'no';
  return dragging ? 'later' : 'now';
}

export interface GrabGeometry {
  /** Расстояние от камеры до точки захвата. */
  distance: number;
  /** Косинус угла между лучом и нормалью поверхности сноса. */
  cosIncidence: number;
  /** Вертикальное поле зрения камеры, в радианах. */
  fov: number;
  /** Высота канваса в CSS-пикселях. */
  height: number;
}

/**
 * Сколько мира приходится на один экранный пиксель у точки захвата.
 *
 * Сдвиг указателя на пиксель поворачивает луч на `2·tg(fov/2)/height` радиан; на
 * расстоянии `distance` это даёт такую же дугу в мире. Косой луч растягивает её вдоль
 * поверхности сноса — отсюда деление на косинус угла падения. Скользящий луч сюда не
 * доходит: такой жест отвергается раньше, поэтому знаменатель ограничен снизу.
 */
export function worldPerPixelAt({ distance, cosIncidence, fov, height }: GrabGeometry): number {
  if (height <= 0) return Infinity;
  const perPixel = (2 * Math.tan(fov / 2)) / height;
  return (distance * perPixel) / Math.max(Math.abs(cosIncidence), 1e-3);
}

/**
 * World units per screen pixel in parallel projection. Unlike `worldPerPixelAt` it does
 * not depend on the distance: the parallel camera draws every depth at one scale, so the
 * frame's half-height in the world over the canvas's height is the answer, stretched by
 * the same oblique-ray factor.
 */
export function worldPerPixelParallel({
  halfHeight,
  cosIncidence,
  height,
}: {
  halfHeight: number;
  cosIncidence: number;
  height: number;
}): number {
  if (height <= 0) return Infinity;
  return ((2 * halfHeight) / height) / Math.max(Math.abs(cosIncidence), 1e-3);
}
