/**
 * Развёртка многогранника — плоский чертёж рядом с 3D-сценой.
 *
 * Рисуется в SVG, а не вторым видом на three.js: линии и подписи остаются чёткими
 * при любом увеличении (важно для доски), второй контекст WebGL не отъедает памяти
 * и кадров на школьном ноутбуке, а проверять такой чертёж можно по элементам,
 * а не по пикселям.
 *
 * Щелчок никакой своей математики не заводит: точка развёртки переводится обратно
 * в пространство (`flatToSpace`) и уходит в то же действие `pick-face`, что и щелчок
 * по 3D-сцене. Поэтому привязка к вершинам, серединам рёбер и четвертям работает
 * здесь сама собой, а поставленная точка сразу появляется и на фигуре.
 */

import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import {
  faceAt,
  flatToSpace,
  placesOf,
  spaceToFlat,
  type Pt2,
  type Unfolding,
  type Vec,
} from '../geometry/unfold';
import type { InteractionMode } from '../app/store';
import { cssColor, PALETTE } from '../scene/palette';
import type { RenderFigure } from '../scene/viewport';
import { Button, Switch } from './atoms';

export interface NetPanelProps {
  unfolding: Unfolding;
  figure: RenderFigure;
  showLabels: boolean;
  showLengths: boolean;
  mode: InteractionMode;
  /** Точная длина ребра — «4», «4√2»; null, если через наши радикалы не выражается. */
  lengthOf: (a: string, b: string) => string | null;
  onPickFace: (ids: string[], at: Vec) => void;
  onPreviewFace: (ids: string[], at: Vec) => { at: Vec; label: string } | null;
  onLengthsChange: (value: boolean) => void;
}

interface ViewBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Порог, отличающий щелчок от перетаскивания холста, в пикселях экрана. */
const SLOP = 6;

/** Ось Y в SVG растёт вниз, в математике — вверх. Меняем знак в одном месте. */
function toSvg(at: Pt2): Pt2 {
  return [at[0], -at[1]];
}

function key(at: Pt2): string {
  return `${Math.round(at[0] * 1e6)}|${Math.round(at[1] * 1e6)}`;
}

export function NetPanel(props: NetPanelProps): ReactNode {
  const { unfolding, figure } = props;
  const svgRef = useRef<SVGSVGElement>(null);
  const [view, setView] = useState<ViewBox | null>(null);
  const [preview, setPreview] = useState<{ at: Pt2; label: string } | null>(null);
  const drag = useRef<{ x: number; y: number; view: ViewBox; moved: boolean } | null>(null);

  const positions = useMemo(
    () => new Map(figure.points.map((point) => [point.id, point.xyz as Vec])),
    [figure.points],
  );

  /** Кадр, в который вписывается вся развёртка. */
  const fitted = useMemo<ViewBox | null>(() => {
    if (unfolding.faces.length === 0) return null;
    const { min, max } = unfolding.bounds;
    const w = Math.max(max[0] - min[0], 1e-6);
    const h = Math.max(max[1] - min[1], 1e-6);
    const pad = Math.max(w, h) * 0.08;
    // Верх кадра — это максимальный y развёртки, потому что ось перевёрнута.
    return { x: min[0] - pad, y: -max[1] - pad, w: w + pad * 2, h: h + pad * 2 };
  }, [unfolding]);

  // Фигуру поменяли — показываем развёртку целиком. Масштаб, выставленный руками,
  // при этом теряется намеренно: развёртка другая, и старый кадр к ней не относится.
  useEffect(() => setView(fitted), [fitted]);

  /**
   * Единица оформления — средняя длина ребра, а не размер всего чертежа: подписи
   * должны быть соразмерны граням, которые подписывают, иначе на развёртке
   * восьмиугольной призмы они наползут друг на друга.
   */
  const unit = useMemo(() => {
    let total = 0;
    let count = 0;
    for (const face of unfolding.faces) {
      for (let i = 0; i < face.flat.length; i += 1) {
        const a = face.flat[i];
        const b = face.flat[(i + 1) % face.flat.length];
        total += Math.hypot(a[0] - b[0], a[1] - b[1]);
        count += 1;
      }
    }
    return count > 0 ? total / count : 1;
  }, [unfolding]);

  /**
   * Линии чертежа. Ребро, попавшее на развёртку дважды, — это сгиб: две грани легли
   * по разные стороны от него. Попавшее один раз — разрез, внешний контур.
   * Считается по месту на плоскости, а не по дереву: именно так развёртку и читают.
   */
  const lines = useMemo(() => {
    const map = new Map<string, { a: Pt2; b: Pt2; ids: [string, string]; count: number }>();
    for (const face of unfolding.faces) {
      for (let i = 0; i < face.flat.length; i += 1) {
        const j = (i + 1) % face.flat.length;
        const a = face.flat[i];
        const b = face.flat[j];
        const middle: Pt2 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
        const known = map.get(key(middle));
        if (known) known.count += 1;
        else map.set(key(middle), { a, b, ids: [face.ids[i], face.ids[j]], count: 1 });
      }
    }
    return [...map.values()];
  }, [unfolding]);

  /** Точки модели: каждая показывается на всех гранях, которым принадлежит. */
  const marks = useMemo(() => {
    const result: { id: string; name: string; role: 'vertex' | 'aux'; at: Pt2 }[] = [];
    for (const point of figure.points) {
      for (const place of placesOf(unfolding, point.xyz as Vec)) {
        result.push({ id: point.id, name: point.name, role: point.role, at: place.flat });
      }
    }
    return result;
  }, [figure.points, unfolding]);

  /**
   * Построенные отрезки — но только те их части, что лежат на поверхности.
   * Диагональ внутри куба на развёртке не появляется вовсе, и это правильно;
   * а стороны сечения появляются целиком, потому что каждая лежит в своей грани.
   */
  const drawn = useMemo(() => {
    const result: { id: string; a: Pt2; b: Pt2 }[] = [];
    for (const segment of figure.segments) {
      if (segment.kind !== 'drawn') continue;
      const from = positions.get(segment.aId);
      const to = positions.get(segment.bId);
      if (!from || !to) continue;
      for (const [index, face] of unfolding.faces.entries()) {
        const a = placesOf(unfolding, from).find((place) => place.face === index);
        const b = placesOf(unfolding, to).find((place) => place.face === index);
        if (a && b) result.push({ id: `${segment.id}-${face.ids.join()}`, a: a.flat, b: b.flat });
      }
    }
    return result;
  }, [figure.segments, positions, unfolding]);

  const at = (event: { clientX: number; clientY: number }): Pt2 | null => {
    const svg = svgRef.current;
    const matrix = svg?.getScreenCTM();
    if (!svg || !matrix) return null;
    const user = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse());
    return [user.x, -user.y];
  };

  /** Грань под точкой и место в пространстве — общая часть щелчка и подсветки. */
  const targetAt = (spot: Pt2): { ids: string[]; space: Vec } | null => {
    const index = faceAt(unfolding, spot);
    if (index === null) return null;
    const face = unfolding.faces[index];
    return { ids: face.ids, space: flatToSpace(face, spot) };
  };

  const placing = props.mode === 'points' || props.mode === 'draw';

  const handleMove = (event: React.PointerEvent<SVGSVGElement>): void => {
    const held = drag.current;
    if (held) {
      const dx = event.clientX - held.x;
      const dy = event.clientY - held.y;
      if (!held.moved && Math.hypot(dx, dy) < SLOP) return;
      held.moved = true;
      const box = svgRef.current?.getBoundingClientRect();
      if (!box) return;
      setView({
        ...held.view,
        x: held.view.x - (dx * held.view.w) / box.width,
        y: held.view.y - (dy * held.view.h) / box.height,
      });
      setPreview(null);
      return;
    }

    if (!placing) return;
    const spot = at(event);
    const target = spot ? targetAt(spot) : null;
    if (!target) {
      setPreview(null);
      return;
    }
    const shown = props.onPreviewFace(target.ids, target.space);
    if (!shown) {
      setPreview(null);
      return;
    }
    // Подсветку возвращает та же функция, что и щелчок, — но в координатах пространства.
    // Переводим обратно на развёртку, иначе кружок уехал бы от курсора.
    const index = faceAt(unfolding, spot as Pt2);
    const flat = index === null ? null : spaceToFlat(unfolding.faces[index], shown.at, 1e-6);
    setPreview(flat ? { at: flat, label: shown.label } : null);
  };

  const handleUp = (event: React.PointerEvent<SVGSVGElement>): void => {
    const held = drag.current;
    drag.current = null;
    if (!held || held.moved || props.mode === 'move') return;
    const spot = at(event);
    const target = spot ? targetAt(spot) : null;
    if (target) props.onPickFace(target.ids, target.space);
  };

  const zoom = (factor: number, around?: Pt2): void => {
    setView((current) => {
      if (!current) return current;
      const center = around ?? [current.x + current.w / 2, current.y + current.h / 2];
      const w = current.w * factor;
      const h = current.h * factor;
      return {
        x: center[0] - ((center[0] - current.x) * w) / current.w,
        y: center[1] - ((center[1] - current.y) * h) / current.h,
        w,
        h,
      };
    });
  };

  if (unfolding.faces.length === 0) {
    return (
      <div className="net-panel">
        <p className="net-empty">
          {unfolding.warning ?? 'Развёртка появится, когда у фигуры будут грани'}
        </p>
      </div>
    );
  }

  const box = view ?? fitted;
  const font = unit * 0.16;
  /** Ореол подписи: в единицах чертежа, иначе он перекрыл бы сам чертёж. */
  const halo = font * 0.22;

  return (
    <div className="net-panel">
      <div className="net-toolbar">
        <span className="net-toolbar__title">Развёртка</span>
        <div className="net-toolbar__zoom">
          <Button size="sm" onClick={() => zoom(1 / 1.25)} ariaLabel="Приблизить развёртку" title="Приблизить">
            +
          </Button>
          <Button size="sm" onClick={() => zoom(1.25)} ariaLabel="Отдалить развёртку" title="Отдалить">
            −
          </Button>
          <Button size="sm" onClick={() => setView(fitted)} title="Показать развёртку целиком">
            вписать
          </Button>
        </div>
        <Switch
          checked={props.showLengths}
          onChange={props.onLengthsChange}
          label="длины"
          title="Подписывать длины рёбер — по ним считают площадь поверхности"
        />
      </div>

      {unfolding.warning ? <p className="net-warning">{unfolding.warning}</p> : null}

      <svg
        ref={svgRef}
        className={`net-svg${placing ? ' net-svg--placing' : ''}`}
        viewBox={box ? `${box.x} ${box.y} ${box.w} ${box.h}` : undefined}
        preserveAspectRatio="xMidYMid meet"
        role="img"
        aria-label="Развёртка многогранника"
        data-testid="net"
        onPointerDown={(event) => {
          if (!box) return;
          (event.target as Element).setPointerCapture?.(event.pointerId);
          drag.current = { x: event.clientX, y: event.clientY, view: box, moved: false };
        }}
        onPointerMove={handleMove}
        onPointerUp={handleUp}
        onPointerLeave={() => {
          drag.current = null;
          setPreview(null);
        }}
        onWheel={(event) => zoom(event.deltaY > 0 ? 1.1 : 1 / 1.1, at(event) ?? undefined)}
      >
        <g>
          {unfolding.faces.map((face) => (
            <polygon
              key={face.ids.join()}
              className="net-face"
              data-testid="net-face"
              points={face.flat.map((p) => toSvg(p).join(',')).join(' ')}
              fill={cssColor(PALETTE.face)}
            />
          ))}
        </g>

        <g>
          {lines.map((line) => (
            <line
              key={key([(line.a[0] + line.b[0]) / 2, (line.a[1] + line.b[1]) / 2])}
              className={line.count > 1 ? 'net-fold' : 'net-cut'}
              x1={toSvg(line.a)[0]}
              y1={toSvg(line.a)[1]}
              x2={toSvg(line.b)[0]}
              y2={toSvg(line.b)[1]}
              stroke={cssColor(PALETTE.edge)}
              vectorEffect="non-scaling-stroke"
            />
          ))}
        </g>

        <g>
          {drawn.map((segment) => (
            <line
              key={segment.id}
              className="net-drawn"
              x1={toSvg(segment.a)[0]}
              y1={toSvg(segment.a)[1]}
              x2={toSvg(segment.b)[0]}
              y2={toSvg(segment.b)[1]}
              stroke={cssColor(PALETTE.drawn)}
              vectorEffect="non-scaling-stroke"
            />
          ))}
        </g>

        {props.showLengths ? (
          <g>
            {lines.map((line) => {
              const text = props.lengthOf(line.ids[0], line.ids[1]);
              if (!text) return null;
              const middle = toSvg([(line.a[0] + line.b[0]) / 2, (line.a[1] + line.b[1]) / 2]);
              return (
                <text
                  key={`len-${key(middle)}`}
                  className="net-length"
                  data-testid="net-length"
                  x={middle[0]}
                  y={middle[1]}
                  fontSize={font * 0.72}
                  strokeWidth={halo}
                  textAnchor="middle"
                  dominantBaseline="middle"
                >
                  {text}
                </text>
              );
            })}
          </g>
        ) : null}

        <g>
          {marks.map((mark, index) => {
            const spot = toSvg(mark.at);
            return (
              <g key={`${mark.id}-${index}`}>
                <circle
                  cx={spot[0]}
                  cy={spot[1]}
                  r={font * (mark.role === 'vertex' ? 0.22 : 0.26)}
                  fill={cssColor(mark.role === 'vertex' ? PALETTE.vertex : PALETTE.aux)}
                />
                {props.showLabels ? (
                  <text
                    className="net-name"
                    data-testid="net-name"
                    x={spot[0] + font * 0.3}
                    y={spot[1] - font * 0.3}
                    fontSize={font}
                    strokeWidth={halo}
                    fill={cssColor(mark.role === 'vertex' ? PALETTE.vertex : PALETTE.aux)}
                  >
                    {mark.name}
                  </text>
                ) : null}
              </g>
            );
          })}
        </g>

        {preview ? (
          <g className="net-preview" data-testid="net-preview">
            <circle
              cx={toSvg(preview.at)[0]}
              cy={toSvg(preview.at)[1]}
              r={font * 0.4}
              fill="none"
              stroke={cssColor(PALETTE.hover)}
              vectorEffect="non-scaling-stroke"
            />
            <text
              x={toSvg(preview.at)[0] + font * 0.5}
              y={toSvg(preview.at)[1] + font}
              fontSize={font * 0.8}
              strokeWidth={halo}
              fill={cssColor(PALETTE.hover)}
            >
              {preview.label}
            </text>
          </g>
        ) : null}
      </svg>
    </div>
  );
}
