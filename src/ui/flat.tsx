/**
 * Общее для двух плоских чертежей — развёртки и выносного чертежа.
 *
 * Оформление отрезка задаётся один раз в модели, а показать его должны оба чертежа
 * одинаково: красный жирный вектор остаётся красным жирным вектором везде. Чтобы
 * не расходиться, рисуются они одним кодом.
 */

import type { ReactNode } from 'react';
import type { Pt2 } from '../geometry/vec';
import { cssColor } from '../scene/palette';

/** Оформление отрезка, уже разобранное: цвет — готовая строка CSS. */
export interface FlatStyle {
  color: string;
  bold?: boolean;
  arrow?: boolean;
  /**
   * Ребро многогранника, а не проведённое построение.
   *
   * Нужно ровно одному правилу: линия вектора не доходит до конца, освобождая место
   * острию, а у ребра конец — это вершина, где сходятся другие рёбра, и укороченная
   * линия оставила бы в каркасе дыру. Ребро рисуется целиком, остриё ставится в вершину.
   */
  edge?: boolean;
}

/** Экранная геометрия для выбора объектов на SVG-чертежах. */
export function svgScreenPoint(svg: SVGSVGElement, at: Pt2): Pt2 | null {
  const matrix = svg.getScreenCTM();
  if (!matrix) return null;
  const point = new DOMPoint(at[0], at[1]).matrixTransform(matrix);
  return [point.x, point.y];
}

export function screenSegmentDistance(point: Pt2, from: Pt2, to: Pt2): number {
  const dx = to[0] - from[0];
  const dy = to[1] - from[1];
  const lengthSq = dx * dx + dy * dy;
  if (lengthSq < 1e-12) return Math.hypot(point[0] - from[0], point[1] - from[1]);
  const t = Math.max(0, Math.min(1, ((point[0] - from[0]) * dx + (point[1] - from[1]) * dy) / lengthSq));
  return Math.hypot(point[0] - (from[0] + dx * t), point[1] - (from[1] + dy * t));
}

/**
 * Оформление построений фигуры. Ключ — идентификатор объекта в модели, и окружности
 * стоят в том же справочнике, что отрезки: оба чертежа спрашивают об оформлении
 * одинаково, а красная жирная линия остаётся красной жирной везде.
 */
export function flatStyles(
  segments: readonly { id: string; kind?: 'edge' | 'drawn'; color: number; bold?: boolean; arrow?: boolean }[],
  circles: readonly { id: string; color: number; bold?: boolean }[] = [],
): Map<string, FlatStyle> {
  return new Map([
    ...segments.map((segment): [string, FlatStyle] => [
      segment.id,
      {
        color: cssColor(segment.color),
        bold: segment.bold,
        arrow: segment.arrow,
        edge: segment.kind === 'edge',
      },
    ]),
    ...circles.map((circle): [string, FlatStyle] => [
      circle.id,
      { color: cssColor(circle.color), bold: circle.bold },
    ]),
  ]);
}

/**
 * Отрезок на поверхности показывается по кускам — по одному на грань, — и его
 * идентификатор получает пометку грани. Оформление берётся по исходному отрезку.
 */
export function baseSegmentId(id: string): string {
  const at = id.indexOf('@');
  return at < 0 ? id : id.slice(0, at);
}

/** Треугольник стрелки на конце `b`. Точки уже в координатах SVG. */
function arrowPoints(a: Pt2, b: Pt2, size: number): string {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const length = Math.hypot(dx, dy);
  if (length < 1e-9) return '';
  const head = Math.min(size, length * 0.4);
  const ux = dx / length;
  const uy = dy / length;
  const baseX = b[0] - ux * head;
  const baseY = b[1] - uy * head;
  const wing = head * 0.36;
  return [
    `${b[0]},${b[1]}`,
    `${baseX - uy * wing},${baseY + ux * wing}`,
    `${baseX + uy * wing},${baseY - ux * wing}`,
  ].join(' ');
}

/**
 * A bold line of a flat drawing — a class, never an attribute.
 *
 * Both drawings keep their widths in the stylesheet, in screen pixels stepped by
 * `--flat-line`, and an SVG presentation attribute loses to any CSS rule:
 * `stroke-width="4.5"` on a line already classed `.proj-drawn` did exactly nothing, and
 * «Сделать прямую жирной» never reached a flat drawing at all. Both panels wear the same
 * class, so a bold line stays bold everywhere.
 */
export function flatBoldClass(bold: boolean | undefined): string {
  return bold ? ' flat-bold' : '';
}

/**
 * Отрезок чертежа со своим оформлением. У вектора линия не доходит до конца:
 * иначе она торчала бы из стрелки остриём наружу.
 */
export function FlatSegment({
  className,
  a,
  b,
  style,
  head,
}: {
  className: string;
  a: Pt2;
  b: Pt2;
  style: FlatStyle | undefined;
  /** Длина стрелки в единицах чертежа. */
  head: number;
}): ReactNode {
  const color = style?.color;
  const classes = `${className}${flatBoldClass(style?.bold)}`;
  if (!style?.arrow) {
    return (
      <line
        className={classes}
        x1={a[0]}
        y1={a[1]}
        x2={b[0]}
        y2={b[1]}
        stroke={color}
        vectorEffect="non-scaling-stroke"
      />
    );
  }

  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const length = Math.hypot(dx, dy) || 1;
  const cut = style.edge ? 0 : Math.min(head, length * 0.4) * 0.85;
  const tip: Pt2 = [b[0] - (dx / length) * cut, b[1] - (dy / length) * cut];

  return (
    <g>
      <line
        className={classes}
        x1={a[0]}
        y1={a[1]}
        x2={tip[0]}
        y2={tip[1]}
        stroke={color}
        vectorEffect="non-scaling-stroke"
      />
      <polygon data-testid="flat-arrow" points={arrowPoints(a, b, head)} fill={color} />
    </g>
  );
}
