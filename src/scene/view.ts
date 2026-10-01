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

export type StandardView = 'iso' | 'top' | 'bottom' | 'front' | 'side';

/** Куда ведёт перенос свободной точки: по горизонтали или по высоте. */
export type DragAxis = 'plane' | 'vertical';

/**
 * How the 3D scene is drawn: in perspective, as the eye sees it, or in the parallel
 * projection a school textbook draws in — parallel lines stay parallel, midpoints stay
 * midpoints. A code, saved with the lesson (`PresentationState.projection`).
 */
export type Projection = 'perspective' | 'parallel';
export const PROJECTIONS: readonly Projection[] = ['perspective', 'parallel'];

/**
 * Что перехватывает щелчок. Круглое тело стоит последним: точка, ребро и грань на нём
 * или рядом с ним должны выигрывать — тело крупное и иначе съело бы всё под собой.
 *
 * У сечения две нарисованные части и потому два вида цели под одним именем: контур —
 * тонкая цель с приоритетом линии, заливка — область, соревнующаяся глубиной. Внутри
 * замкнутого тела щелчок по заливке достаётся поэтому ближней грани, и это верно
 * (D-073): до самого сечения ведёт каталог объектов.
 */
export type PickKind = 'point' | 'segment' | 'circle' | 'section' | 'face' | 'body';

/**
 * How large the readable parts of a drawing are: the letters, the point markers, the
 * line widths and the arrowheads.
 *
 * One setting rather than three, because the cause is one — «не видно с последней
 * парты». Enlarging only the letters would leave them standing over hairlines, so the
 * step multiplies everything a person reads from a distance. It is a presentation
 * choice like the switches beside it: saved with the lesson, never applied on its own
 * when presentation starts, because a teacher who prepared one drawing must not meet
 * another in front of the class.
 */
export type LabelScale = 'normal' | 'large' | 'huge';

/** The steps in the order the control offers them, and the order the factors grow in. */
export const LABEL_SCALES: readonly LabelScale[] = ['normal', 'large', 'huge'];

export interface LabelScaleStep {
  /**
   * Multiplies every readable size: label text and the offsets that keep labels off
   * their own markers, point markers, line widths, arrowheads. It multiplies and never
   * replaces, so a bold line stays bolder than a plain one at every step.
   */
  readonly factor: number;
  /**
   * Opacity of the chip behind a label. A larger translucent block reads worse, not
   * better — the drawing shows through more of it — so the enlarged steps let less
   * through.
   */
  readonly veil: number;
}

/**
 * The single table of steps. The scene, both flat drawings, the stylesheet and the
 * tests read it from here; there is no second copy of these numbers anywhere. The top
 * step is close to double, which is what the last row of a classroom needs.
 */
export const LABEL_SCALE_STEPS: Readonly<Record<LabelScale, LabelScaleStep>> = {
  normal: { factor: 1.12, veil: 0.88 },
  large: { factor: 1.6, veil: 0.95 },
  huge: { factor: 2, veil: 0.95 },
};

export function labelScaleFactor(scale: LabelScale): number {
  return LABEL_SCALE_STEPS[scale].factor;
}
