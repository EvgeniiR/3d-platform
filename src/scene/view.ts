/**
 * Описание вида сцены — без самой сцены.
 *
 * Эти типы входят в сохраняемый документ, а `viewport.ts` тянет за собой three.js:
 * держать их там значило бы затаскивать WebGL в тесты сохранения. Здесь их читают
 * и документ, и состояние, и сам viewport, который их же и реэкспортирует.
 */

/** Выключатели чертежа: что именно нарисовано в сцене. */
export interface ViewportFlags {
  labels: boolean;
  axes: boolean;
  grid: boolean;
  faces: boolean;
  /** Показывать ли координаты прямо в подписи точки. */
  coords: boolean;
  /** Рисовать ли закрытые телом линии штриховыми, как на чертеже. */
  dashed: boolean;
}

export type StandardView = 'iso' | 'top' | 'front' | 'side';

/** Куда ведёт перенос свободной точки: по горизонтали или по высоте. */
export type DragAxis = 'plane' | 'vertical';

export type PickKind = 'point' | 'segment' | 'face';
