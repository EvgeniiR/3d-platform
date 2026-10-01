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

import { type CSSProperties, type ReactNode, useMemo, useRef, useState } from 'react';
import {
  faceAt,
  flatToSpace,
  oneSurfaceSegmentPerSource,
  spaceToFlat,
  surfaceCircles,
  surfaceMarks,
  surfaceSegments,
  type Pt2,
  type Unfolding,
  type Vec,
} from '../geometry/unfold';
import type { InteractionMode } from '../app/store';
import type { StatementReference } from '../app/document';
import { cssColor, PALETTE } from '../scene/palette';
import {
  solidNetHit,
  solidNetPoint,
  solidNetLevel,
  solidNetSegment,
  type NetMeasure,
  type NetSolid,
  type NetSurfacePosition,
  type SolidNet,
} from '../geometry/solidNet';
import type { RenderFigure } from '../scene/viewport';
import { labelScaleFactor, type LabelScale } from '../scene/view';
import {
  advanceGesture,
  beginGesture,
  capturePointer,
  isTap,
  pickRadiusPx,
  type GestureSession,
} from '../input/gesture';
import { Button, Switch } from './atoms';
import { baseSegmentId, FlatSegment, flatBoldClass, flatStyles, screenSegmentDistance, svgScreenPoint } from './flat';
import { useNativePointerStream } from './nativePointer';
import { useFlatView, useReadableFont, type ViewBox } from './flatFrame';
import { canonicalEdgeKey, canonicalFaceKey } from '../model/scene';
import { pickCircleOnScreen } from '../scene/circlePicking';
import { chooseFlatObject, segmentScreenHit } from './flatPicking';

import type { OperandKind, SceneObjectSelection } from '../app/selection';

export interface NetPanelProps {
  unfolding: Unfolding;
  /** Развёртки круглых тел: у них нет граней, и раскладываются они по-своему. */
  solidNets: readonly {
    id: string;
    net: SolidNet;
    solid: NetSolid;
    color: number;
    bold: boolean;
    labels: Partial<Record<NetMeasure['key'], string>>;
  }[];
  bodyPoints: readonly {
    id: string;
    name: string;
    role: 'vertex' | 'aux';
    bodyId: string;
    position: NetSurfacePosition;
    /** A hidden point still locates its visible dependent segments, but has no marker. */
    visible: boolean;
  }[];
  /** Reasons why a body cannot contribute a net, kept visible beside the nets that can. */
  solidWarnings: readonly string[];
  figure: RenderFigure;
  showLabels: boolean;
  showLengths: boolean;
  /**
   * Размер чертежа — тот же, что у объёмной сцены: «крупно» на развёртке и на сцене
   * означает одно и то же, потому что учитель просит об одном («не видно с задней
   * парты»), а не о каждом чертеже отдельно.
   */
  labelScale: LabelScale;
  mode: InteractionMode;
  referencePickActive?: boolean;
  taskPickActive?: boolean;
  /** The waiting field is a plane field: a section on the drawing answers it. */
  planePickActive?: boolean;
  onPickReference?: (reference: StatementReference) => void;
  /**
   * Everything selected right now, in the order it was chosen. The drawing marks every
   * member the same way; the order matters only to whoever reads the selection back.
   */
  selectedObjects?: readonly SceneObjectSelection[];
  /**
   * The kinds of object a press may name right now. Set while an action over several
   * objects waits for its next operand: what cannot answer the request does not take the
   * press (see `chooseFlatObject`). Absent in ordinary work, where the nearest drawn
   * thing wins.
   */
  wantedOperands?: readonly OperandKind[] | null;
  /** Объект под курсором в списке: подсвечивается иначе, чем выбранный. */
  hoveredObject?: SceneObjectSelection | null;
  /** Statement reference focus can name several points without selecting an object. */
  focusedPointIds?: readonly string[];
  focusedLineIds?: readonly string[];
  focusedFaceIds?: readonly string[];
  focusedBodyId?: string | null;
  focusFigure?: boolean;
  onSelectObject?: (selection: SceneObjectSelection, additive: boolean) => void;
  onPickNothing?: () => void;
  onContextObject?: (
    selection: SceneObjectSelection | null,
    clientX: number,
    clientY: number,
    fitView: () => void,
  ) => void;
  /**
   * Длина ребра в краткой записи — «4», «4√2»: подписаны сразу все рёбра, и приближение
   * у каждого стало бы шумом. Форму выбирает App, считает `segmentLength`. null — у ребра,
   * выродившегося в точку.
   */
  lengthOf: (a: string, b: string) => string | null;
  onPickCircle: (id: string, at: Vec) => void;
  onPreviewCircle: (id: string, at: Vec) => { at: Vec; label: string } | null;
  onPickPoint: (id: string) => void;
  onPickSegment: (ids: [string, string], at: Vec) => void;
  onPreviewSegment: (ids: [string, string], at: Vec) => { at: Vec; label: string } | null;
  onPickFace: (ids: string[], at: Vec) => void;
  onPickBody: (id: string, position: NetSurfacePosition) => void;
  onPreviewFace: (ids: string[], at: Vec) => { at: Vec; label: string } | null;
  onLengthsChange: (value: boolean) => void;
}

/**
 * Кадр вокруг всего листа: развёртка многогранника и развёртки круглых тел рядом с ней.
 * Тела уже разложены со своим сдвигом, поэтому здесь остаётся объединить границы.
 */
function boundsWithSolids(
  unfolding: Unfolding,
  solids: readonly { net: SolidNet }[],
): { min: Pt2; max: Pt2 } {
  let [minX, minY] = unfolding.faces.length > 0 ? unfolding.bounds.min : [Infinity, Infinity];
  let [maxX, maxY] = unfolding.faces.length > 0 ? unfolding.bounds.max : [-Infinity, -Infinity];
  for (const { net } of solids) {
    minX = Math.min(minX, net.bounds.min[0]);
    minY = Math.min(minY, net.bounds.min[1]);
    maxX = Math.max(maxX, net.bounds.max[0]);
    maxY = Math.max(maxY, net.bounds.max[1]);
  }
  return { min: [minX, minY], max: [maxX, maxY] };
}

/** Conventional symbols remain the fallback for a net without exact model labels. */
const MEASURE_LABEL: Record<NetMeasure['key'], string> = {
  circumference: '2πr',
  height: 'h',
  slant: 'l',
  angle: 'α',
};

/**
 * Сектор как путь SVG. Дуга рисуется настоящей дугой, а не ломаной: развёртку
 * увеличивают, и гранёная дуга выдала бы себя на первом же приближении.
 */
/** The arc a transverse cut leaves on a cone's sector: same sweep, smaller radius. */
function levelArcPath(level: { center: Pt2; radius: number; from: number; to: number }): string {
  const at = (angle: number): Pt2 => toSvg([
    level.center[0] + level.radius * Math.cos(angle),
    level.center[1] + level.radius * Math.sin(angle),
  ]);
  const [sx, sy] = at(level.from);
  const [ex, ey] = at(level.to);
  const large = level.to - level.from > Math.PI ? 1 : 0;
  // Ось Y перевёрнута, поэтому обход против часовой в математике идёт по часовой здесь.
  return `M ${sx} ${sy} A ${level.radius} ${level.radius} 0 ${large} 0 ${ex} ${ey}`;
}

function sectorPath(sector: SolidNet['sectors'][number]): string {
  const at = (angle: number): Pt2 => toSvg([
    sector.center[0] + sector.radius * Math.cos(angle),
    sector.center[1] + sector.radius * Math.sin(angle),
  ]);
  const [sx, sy] = at(sector.from);
  const [ex, ey] = at(sector.to);
  const [cx, cy] = toSvg(sector.center);
  const large = sector.to - sector.from > Math.PI ? 1 : 0;
  // Ось Y перевёрнута, поэтому обход против часовой в математике идёт по часовой здесь.
  return `M ${cx} ${cy} L ${sx} ${sy} A ${sector.radius} ${sector.radius} 0 ${large} 0 ${ex} ${ey} Z`;
}

/** Ось Y в SVG растёт вниз, в математике — вверх. Меняем знак в одном месте. */
function toSvg(at: Pt2): Pt2 {
  return [at[0], -at[1]];
}

/**
 * Тот ли это объект чертежа.
 *
 * Выделение и наведение спрашивают об одном и том же, поэтому предикат один: разойдись
 * они, курсор подсвечивал бы не то, что открывает щелчок.
 */
function isFace(selection: SceneObjectSelection | null | undefined, ids: readonly string[]): boolean {
  return selection?.kind === 'face'
    && [...selection.ids].sort().join('|') === [...ids].sort().join('|');
}

function isLine(selection: SceneObjectSelection | null | undefined, ids: readonly [string, string] | readonly string[]): boolean {
  if (selection?.kind !== 'segment' && selection?.kind !== 'edge') return false;
  const [a, b] = selection.pointIds;
  return (a === ids[0] && b === ids[1]) || (b === ids[0] && a === ids[1]);
}

function sameIds(first: readonly string[] | null | undefined, second: readonly string[]): boolean {
  return Boolean(first && first.length === second.length
    && [...first].sort().join('|') === [...second].sort().join('|'));
}

function sameLine(first: readonly string[] | null | undefined, second: readonly string[]): boolean {
  return Boolean(first && first.length === 2 && second.length === 2
    && ((first[0] === second[0] && first[1] === second[1])
      || (first[0] === second[1] && first[1] === second[0])));
}

function key(at: Pt2): string {
  return `${Math.round(at[0] * 1e6)}|${Math.round(at[1] * 1e6)}`;
}

export function NetPanel(props: NetPanelProps): ReactNode {
  const { unfolding, figure } = props;
  const selectedObjects = props.selectedObjects ?? [];
  const svgRef = useRef<SVGSVGElement>(null);
  const [preview, setPreview] = useState<{ at: Pt2; label: string } | null>(null);
  const drag = useRef<GestureSession<ViewBox> | null>(null);

  /**
   * Развёртка в её собственных координатах — запасной кадр на случай, когда холста ещё
   * нет и мерить нечего. Посадку по холсту считает `useFlatView`: она отводит место под
   * плавающие кнопки, а доля от размера листа о них не знает.
   */
  const measuredContent = useMemo<ViewBox | null>(() => {
    if (unfolding.faces.length === 0 && props.solidNets.length === 0) return null;
    const bounds = boundsWithSolids(unfolding, props.solidNets);
    const min = [...bounds.min];
    const max = [...bounds.max];
    for (const circle of surfaceCircles(unfolding, figure.circles)) {
      for (let axis = 0; axis < 2; axis += 1) {
        min[axis] = Math.min(min[axis], circle.at[axis] - circle.radius);
        max[axis] = Math.max(max[axis], circle.at[axis] + circle.radius);
      }
    }
    for (const mark of surfaceMarks(unfolding, figure.points.map((point) => ({ ...point, at: point.xyz })))) {
      for (let axis = 0; axis < 2; axis += 1) {
        min[axis] = Math.min(min[axis], mark.at[axis]);
        max[axis] = Math.max(max[axis], mark.at[axis]);
      }
    }
    const w = Math.max(max[0] - min[0], 1e-6);
    const h = Math.max(max[1] - min[1], 1e-6);
    const pad = Math.max(w, h) * 0.08;
    // Верх кадра — это максимальный y развёртки, потому что ось перевёрнута.
    return { x: min[0] - pad, y: -max[1] - pad, w: w + pad * 2, h: h + pad * 2 };
  }, [unfolding, props.solidNets, figure.circles, figure.points]);

  // A new point or tool may change the render record without changing the sheet's
  // extent. Keep that case from resetting the teacher's zoom and panning.
  const content = useMemo(() => measuredContent, [measuredContent?.x, measuredContent?.y, measuredContent?.w, measuredContent?.h]);

  // Фигуру поменяли — показываем развёртку целиком. Масштаб, выставленный руками,
  // при этом теряется намеренно: развёртка другая, и старый кадр к ней не относится.
  const view = useFlatView(svgRef, content);
  const { box, setBox, fit } = view;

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
    if (count > 0) return total / count;
    // Граней нет — мерой служит сам лист развёртки тела: подписи должны быть соразмерны
    // тому, что подписывают, а не единице, оставшейся от пустого многогранника.
    const box = boundsWithSolids(unfolding, props.solidNets);
    const size = Math.max(box.max[0] - box.min[0], box.max[1] - box.min[1]);
    return Number.isFinite(size) && size > 0 ? size / 4 : 1;
  }, [unfolding, props.solidNets]);

  // Ступень размера идёт в величины, из которых выведено всё читаемое: подпись, ореол,
  // точка, стрелка и отметка. The smallest text — at 0.72 of the font — never draws under a
  // readable size on screen, and the fit is redone when that raises the font.
  const step = labelScaleFactor(props.labelScale);
  const font = useReadableFont(svgRef, view, unit * 0.16 * step, 0.72);

  /**
   * Окружности граней. Развёртка грани — движение, поэтому окружность остаётся
   * окружностью того же радиуса: переносится только центр.
   */
  const circles = useMemo(() => {
    const style = new Map(figure.circles.map((circle) => [circle.id, circle]));
    return surfaceCircles(
      unfolding,
      figure.circles.map((circle) => ({
        id: circle.id,
        faceIds: circle.faceIds,
        center: circle.center as Vec,
        radius: circle.radius,
      })),
    ).map((circle) => ({ ...circle, style: style.get(circle.id) }));
  }, [figure.circles, unfolding]);

  /**
   * Сечения на развёртке.
   *
   * Каждая сторона сечения — хорда внутри одной грани, а разворачивание грани это
   * движение: хорда ложится на лист как есть. Поэтому здесь нет никакого отдельного
   * механизма — те же `surfaceSegments`, которыми на развёртку попадает проведённый
   * отрезок, лежащий в грани. Замкнутого контура на листе не получается и получиться не
   * может: грани разъехались, и сечение читается как набор хорд по ним — ровно так его
   * и чертят, разворачивая коробку.
   */
  const sectionChords = useMemo(() => {
    const style = new Map(figure.sections.map((section) => [section.id, section]));
    const sides = figure.sections.flatMap((section) => section.sides.map((side, index) => ({
      id: `${section.id}#${index}`,
      a: side.a as Vec,
      b: side.b as Vec,
    })));
    return surfaceSegments(unfolding, sides).map((piece) => ({
      ...piece,
      sectionId: piece.sourceId.slice(0, piece.sourceId.lastIndexOf('#')),
    })).map((piece) => ({ ...piece, style: style.get(piece.sectionId) }));
  }, [figure.sections, unfolding]);

  /**
   * Круглое сечение на развёртке.
   *
   * Окружность на одной высоте идёт вокруг всего тела, и разворачивание её распрямляет:
   * у цилиндра лист — прямоугольник, и разрез становится прямой поперёк него; у конуса
   * лист — сектор, и разрез становится дугой того же радиуса. Ровно так и чертят
   * развёрнутую жестянку. Механизм тот же, что у самой развёртки: `solidNetLevel`
   * считает по её же примитивам, а не по второй карте поверхности.
   */
  const sectionLevels = useMemo(() => figure.sections.flatMap((section) => {
    const circle = section.circle;
    if (!circle || circle.solid.kind === 'sphere') return [];
    const sheet = props.solidNets.find((candidate) => candidate.id === circle.bodyId);
    if (!sheet) return [];
    const solid = circle.solid;
    const far = solid.kind === 'cylinder' ? solid.top : solid.apex;
    const axis = [far[0] - solid.base[0], far[1] - solid.base[1], far[2] - solid.base[2]];
    const along = axis[0] * axis[0] + axis[1] * axis[1] + axis[2] * axis[2];
    if (along <= 0) return [];
    const offset = [
      circle.center[0] - solid.base[0],
      circle.center[1] - solid.base[1],
      circle.center[2] - solid.base[2],
    ];
    const t = (offset[0] * axis[0] + offset[1] * axis[1] + offset[2] * axis[2]) / along;
    const level = solidNetLevel(sheet.net, sheet.solid, t);
    return level ? [{ id: section.id, level, style: section }] : [];
  }), [figure.sections, props.solidNets]);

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

  /** Точки модели и отрезки на поверхности — то же самое считает и складывание в сцене. */
  const marks = useMemo(
    () =>
      surfaceMarks(
        unfolding,
        figure.points.map((point) => ({
          id: point.id,
          name: point.name,
          role: point.role,
          at: point.xyz as Vec,
          faceIds: point.faceIds,
        })),
      ),
    [figure.points, unfolding],
  );

  const bodyMarks = useMemo(() => props.bodyPoints.flatMap((point) => {
    if (!point.visible) return [];
    const sheet = props.solidNets.find((item) => item.id === point.bodyId);
    const at = sheet ? solidNetPoint(sheet.net, sheet.solid, point.position) : null;
    return at ? [{ id: point.id, name: point.name, role: point.role, at }] : [];
  }), [props.bodyPoints, props.solidNets]);
  const allMarks = useMemo(() => [...marks, ...bodyMarks], [marks, bodyMarks]);

  const bodyDrawn = useMemo(() => {
    const points = new Map(props.bodyPoints.map((point) => [point.id, point]));
    return figure.segments.flatMap((segment) => {
      if (segment.kind !== 'drawn') return [];
      const first = points.get(segment.aId);
      const second = points.get(segment.bId);
      if (!first || !second || first.bodyId !== second.bodyId || first.position.surface !== second.position.surface) return [];
      const sheet = props.solidNets.find((item) => item.id === first.bodyId);
      if (!sheet) return [];
      const mapped = solidNetSegment(sheet.net, sheet.solid, first.position, second.position);
      if (!mapped) return [];
      const [a, b] = mapped;
      return [{ id: segment.id, sourceId: segment.id, face: -1, a, b }];
    });
  }, [figure.segments, props.bodyPoints, props.solidNets]);
  /** Оформление отрезков — то же, что в сцене: цвет и жирность задаются один раз. */
  const styles = useMemo(() => flatStyles(figure.segments), [figure.segments]);
  /** Цвет закраски по канонической грани — один источник со сценой и с проекцией. */
  const faceColors = useMemo(
    () => new Map(figure.faces.flatMap((face) => (
      face.color === undefined ? [] : [[canonicalFaceKey(face.ids), face.color] as const]
    ))),
    [figure.faces],
  );

  const drawn = useMemo(() => {
    const segments = figure.segments
      .filter((segment) => segment.kind === 'drawn')
      .map((segment) => ({ id: segment.id, a: segment.a as Vec, b: segment.b as Vec, faceIds: segment.faceIds }));
    return surfaceSegments(unfolding, segments);
  }, [figure.segments, unfolding]);
  const allDrawn = useMemo(() => [...drawn, ...bodyDrawn], [drawn, bodyDrawn]);

  /**
   * The sheet decides only where a label goes. Its value still comes from the shared exact
   * model measurement supplied by App. Copies on seams remain drawn but share one label.
   */
  const drawnLengths = useMemo(() => {
    const source = new Map(figure.segments.map((segment) => [segment.id, segment]));
    return oneSurfaceSegmentPerSource(allDrawn).flatMap((part) => {
      const segment = source.get(part.sourceId);
      if (!segment) return [];
      const text = props.lengthOf(segment.aId, segment.bId);
      return text ? [{ ...part, text }] : [];
    });
  }, [allDrawn, figure.segments, props.lengthOf]);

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

  const referenceAt = (
    event: Pick<PointerEvent, 'clientX' | 'clientY' | 'pointerType' | 'target'>,
    allowBodies = true,
  ): StatementReference | null => {
    const svg = svgRef.current;
    if (!svg) return null;
    const pointer: Pt2 = [event.clientX, event.clientY];
    const radius = pickRadiusPx(event.pointerType);

    let nearestPoint: { id: string; distance: number } | null = null;
    for (const mark of allMarks) {
      const screen = svgScreenPoint(svg, toSvg(mark.at));
      if (!screen) continue;
      const distance = Math.hypot(pointer[0] - screen[0], pointer[1] - screen[1]);
      if (distance <= radius && (!nearestPoint || distance < nearestPoint.distance)) nearestPoint = { id: mark.id, distance };
    }
    if (nearestPoint) return { kind: 'point', pointId: nearestPoint.id };

    const lineCandidates: { a: string; b: string; distance: number }[] = [];
    const considerLine = (a: string, b: string, from: Pt2, to: Pt2) => {
      const screenFrom = svgScreenPoint(svg, toSvg(from));
      const screenTo = svgScreenPoint(svg, toSvg(to));
      if (!screenFrom || !screenTo) return;
      const distance = screenSegmentDistance(pointer, screenFrom, screenTo);
      if (distance <= radius) lineCandidates.push({ a, b, distance });
    };
    for (const line of lines) considerLine(line.ids[0], line.ids[1], line.a, line.b);
    for (const part of allDrawn) {
      const source = figure.segments.find((segment) => segment.id === baseSegmentId(part.id));
      if (source) considerLine(source.aId, source.bId, part.a, part.b);
    }
    lineCandidates.sort((one, two) => one.distance - two.distance);
    const nearestLine = lineCandidates[0];
    if (nearestLine) return { kind: 'line', a: nearestLine.a, b: nearestLine.b };

    const bodyId = allowBodies && event.target instanceof Element
      ? event.target.closest<SVGGElement>('[data-body-id]')?.dataset.bodyId
      : undefined;
    if (bodyId) return { kind: 'body', bodyId };

    const spot = at(event);
    const index = spot ? faceAt(unfolding, spot) : null;
    return index === null ? null : { kind: 'face', refs: [...unfolding.faces[index].ids] };
  };

  const circleAt = (event: Pick<PointerEvent, 'clientX' | 'clientY' | 'pointerType'>) => {
    const svg = svgRef.current;
    if (!svg || props.taskPickActive || props.referencePickActive) return null;
    return pickCircleOnScreen(figure.circles, [event.clientX, event.clientY], (point, circle) => {
      const surface = circles.find((item) => item.id === circle.id);
      const flat = surface ? spaceToFlat(unfolding.faces[surface.face], point) : null;
      return flat ? svgScreenPoint(svg, toSvg(flat)) : null;
    }, pickRadiusPx(event.pointerType));
  };

  /** Ближайшая хорда сечения под указателем — та же тонкая цель, что и линия. */
  const sectionAt = (event: Pick<PointerEvent, 'clientX' | 'clientY' | 'pointerType'>) => {
    const svg = svgRef.current;
    if (!svg || (props.taskPickActive && !props.planePickActive) || props.referencePickActive) return null;
    const pointer: Pt2 = [event.clientX, event.clientY];
    const radius = pickRadiusPx(event.pointerType);
    let nearest: { id: string; distance: number } | null = null;
    // Хорды многогранника и распрямлённое круглое сечение — одна и та же тонкая цель:
    // нарисованное обязано браться щелчком (D-073).
    const strokes: { id: string; a: Pt2; b: Pt2 }[] = sectionChords
      .map((chord) => ({ id: chord.sectionId, a: chord.a, b: chord.b }));
    for (const { id, level } of sectionLevels) {
      if (level.kind === 'line') {
        strokes.push({ id, a: level.from, b: level.to });
        continue;
      }
      const steps = 24;
      for (let index = 0; index < steps; index += 1) {
        const at = (k: number): Pt2 => {
          const angle = level.from + (level.to - level.from) * (k / steps);
          return [
            level.center[0] + level.radius * Math.cos(angle),
            level.center[1] + level.radius * Math.sin(angle),
          ];
        };
        strokes.push({ id, a: at(index), b: at(index + 1) });
      }
    }
    for (const chord of strokes) {
      const from = svgScreenPoint(svg, toSvg(chord.a));
      const to = svgScreenPoint(svg, toSvg(chord.b));
      if (!from || !to) continue;
      const distance = screenSegmentDistance(pointer, from, to);
      if (distance <= radius && (!nearest || distance < nearest.distance)) nearest = { id: chord.id, distance };
    }
    return nearest;
  };

  const lineAt = (event: Pick<PointerEvent, 'clientX' | 'clientY'>, reference: Extract<StatementReference, { kind: 'line' }>) => {
    const svg = svgRef.current;
    if (!svg) return null;
    const source = figure.segments.find((segment) => (segment.aId === reference.a && segment.bId === reference.b)
      || (segment.bId === reference.a && segment.aId === reference.b));
    if (!source) return null;
    const candidates = unfolding.faces.flatMap((face, faceIndex) => {
      const a = spaceToFlat(face, source.a);
      const b = spaceToFlat(face, source.b);
      return a && b ? [{ a, b, spaceA: source.a, spaceB: source.b, face: faceIndex }] : [];
    });
    let nearest: { at: Vec; distance: number; face: number } | null = null;
    for (const candidate of candidates) {
      const from = svgScreenPoint(svg, toSvg(candidate.a));
      const to = svgScreenPoint(svg, toSvg(candidate.b));
      if (!from || !to) continue;
      const hit = segmentScreenHit([event.clientX, event.clientY], from, to, candidate.spaceA, candidate.spaceB);
      if (!nearest || hit.distance < nearest.distance) nearest = { ...hit, face: candidate.face };
    }
    return nearest ? { ids: [source.aId, source.bId] as [string, string], at: nearest.at, distance: nearest.distance, face: nearest.face } : null;
  };

  const objectAt = (event: Pick<PointerEvent, 'clientX' | 'clientY' | 'pointerType' | 'target'>): SceneObjectSelection | null => {
    const reference = referenceAt(event, !props.taskPickActive);
    const picked = chooseFlatObject(
      reference,
      circleAt(event),
      sectionAt(event),
      reference?.kind === 'line' ? lineAt(event, reference) : null,
      props.wantedOperands ?? null,
    );
    if (!picked) return null;
    if (picked.kind === 'face') return { kind: 'face', ids: [...picked.refs] };
    if (picked.kind !== 'line') return picked;
    const segment = figure.segments.find((candidate) => (
      (candidate.aId === picked.a && candidate.bId === picked.b)
      || (candidate.aId === picked.b && candidate.bId === picked.a)
    ));
    if (!segment) return null;
    return segment.kind === 'edge'
      ? {
          kind: 'edge',
          key: canonicalEdgeKey(segment.aId, segment.bId),
          pointIds: [segment.aId, segment.bId],
        }
      : { kind: 'segment', id: segment.id, pointIds: [segment.aId, segment.bId] };
  };

  const placing = props.mode === 'points' || props.mode === 'draw';

  const bodyTargetAt = (spot: Pt2) => {
    for (const sheet of props.solidNets) {
      const position = solidNetHit(sheet.net, sheet.solid, spot);
      if (position) return { id: sheet.id, position };
    }
    return null;
  };

  const handleMove = (event: PointerEvent): void => {
    const held = drag.current;
    if (held) {
      const move = advanceGesture(held, event, 'click');
      if (move.kind === 'below-slop') return;
      const box = svgRef.current?.getBoundingClientRect();
      if (!box) return;
      setBox({
        ...held.payload,
        x: held.payload.x - (move.dx * held.payload.w) / box.width,
        y: held.payload.y - (move.dy * held.payload.h) / box.height,
      });
      setPreview(null);
      return;
    }

    if (!placing) return;
    const reference = referenceAt(event, false);
    const circle = circleAt(event);
    const line = reference?.kind === 'line' ? lineAt(event, reference) : null;
    if (reference?.kind === 'point') {
      const distance = (point: Pt2) => {
        const screen = svgRef.current ? svgScreenPoint(svgRef.current, toSvg(point)) : null;
        return screen ? Math.hypot(screen[0] - event.clientX, screen[1] - event.clientY) : Infinity;
      };
      const mark = allMarks.filter((item) => item.id === reference.pointId)
        .sort((first, second) => distance(first.at) - distance(second.at))[0];
      setPreview(mark ? { at: mark.at, label: 'существующая точка' } : null);
      return;
    }
    if (line && (!circle || line.distance <= circle.distance + 0.01)) {
      const shown = line ? props.onPreviewSegment(line.ids, line.at) : null;
      const flat = shown ? spaceToFlat(unfolding.faces[line.face], shown.at) : null;
      setPreview(shown && flat ? { at: flat, label: shown.label } : null);
      return;
    }
    if (circle) {
      const shown = props.onPreviewCircle(circle.id, circle.at);
      const surface = circles.find((item) => item.id === circle.id);
      const flat = shown && surface ? spaceToFlat(unfolding.faces[surface.face], shown.at) : null;
      setPreview(shown && flat ? { at: flat, label: shown.label } : null);
      return;
    }
    const spot = at(event);
    const body = spot ? bodyTargetAt(spot) : null;
    if (body && spot) {
      setPreview({ at: spot, label: 'точка на поверхности тела' });
      return;
    }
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

  const handleUp = (event: PointerEvent): void => {
    const held = drag.current;
    drag.current = null;
    if (!held || !isTap(held, event)) return;
    if (props.referencePickActive) {
      const reference = referenceAt(event);
      if (reference) props.onPickReference?.(reference);
      return;
    }
    if (props.mode === 'select') {
      const selection = objectAt(event);
      if (!selection) {
        props.onPickNothing?.();
        return;
      }
      props.onSelectObject?.(selection, event.ctrlKey || event.metaKey);
      if (selection?.kind === 'face') {
        const spot = at(event);
        const target = spot ? targetAt(spot) : null;
        if (target) props.onPickFace(target.ids, target.space);
      }
      return;
    }
    if (props.mode === 'move') return;
    if (placing && !props.taskPickActive) {
      const reference = referenceAt(event, false);
      if (reference?.kind === 'point') { props.onPickPoint(reference.pointId); return; }
      const circle = circleAt(event);
      const line = reference?.kind === 'line' ? lineAt(event, reference) : null;
      if (line && (!circle || line.distance <= circle.distance + 0.01)) {
        props.onPickSegment(line.ids, line.at); return;
      }
      if (circle) { props.onPickCircle(circle.id, circle.at); return; }
    }
    const spot = at(event);
    const body = spot ? bodyTargetAt(spot) : null;
    if (body && placing) {
      props.onPickBody(body.id, body.position);
      return;
    }
    const target = spot ? targetAt(spot) : null;
    if (target) props.onPickFace(target.ids, target.space);
  };

  const zoom = (factor: number, around?: Pt2): void => {
    setBox((current) => {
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

  useNativePointerStream(svgRef, unfolding.faces.length > 0 || props.solidNets.length > 0, {
    down: (event) => {
      if (event.button !== 0) return;
      if (!box || !svgRef.current) return;
      capturePointer(svgRef.current, event);
      drag.current = beginGesture(event, box);
    },
    move: handleMove,
    up: handleUp,
    cancel: () => {
      drag.current = null;
      setPreview(null);
    },
    lostCapture: () => {
      drag.current = null;
      setPreview(null);
    },
    leave: () => setPreview(null),
  });

  if (unfolding.faces.length === 0 && props.solidNets.length === 0) {
    return (
      <div className="net-panel">
        <p className="net-empty">
          {props.solidWarnings[0] ?? unfolding.warning ?? 'Развёртка появится, когда у фигуры будут грани'}
        </p>
      </div>
    );
  }

  // Всё читаемое на развёртке выведено из одного размера: подпись, точка, стрелка
  // вектора и ореол подписи. Поэтому ступень применяется здесь одна, а не к каждому.
  /** Ореол подписи: в единицах чертежа, иначе он перекрыл бы сам чертёж. */
  const halo = font * 0.22;
  /** Толщина линий задана в стилях, в экранных пикселях: ступень идёт туда множителем. */
  const lineStyle = { '--flat-line': String(step) } as CSSProperties;

  return (
    <div className="net-panel">
      {unfolding.warning ? <p className="net-warning">{unfolding.warning}</p> : null}
      {props.solidWarnings.map((warning) => <p className="net-warning" key={warning}>{warning}</p>)}

      {/* Название чертежа не повторяем: его называет вкладка над колонкой. Масштаб
          и подписи стоят поверх холста теми же группами, что и у объёмной сцены. */}
      <div className="flat-stage">
      <svg
        ref={svgRef}
        className={`net-svg${placing || props.referencePickActive ? ' net-svg--placing' : ''}`}
        style={lineStyle}
        viewBox={box ? `${box.x} ${box.y} ${box.w} ${box.h}` : undefined}
        preserveAspectRatio="xMidYMid meet"
        role="graphics-document"
        aria-roledescription="интерактивный чертёж"
        aria-label="Развёртка многогранника. Управляется мышью или пальцем; точки и построения доступны также через панели «Дополнительные точки» и «Линии» слева."
        data-testid="net"
        onWheel={(event) => zoom(event.deltaY > 0 ? 1.1 : 1 / 1.1, at(event) ?? undefined)}
        onContextMenu={(event) => {
          event.preventDefault();
          props.onContextObject?.(
            objectAt({
              clientX: event.clientX,
              clientY: event.clientY,
              pointerType: 'mouse',
              target: event.target,
            }),
            event.clientX,
            event.clientY,
            fit,
          );
        }}
      >
        {/* Закрашенная грань на развёртке отвечает на «где эта грань на листе»: цвет
            приходит тем же полем `RenderFace.color`, что и в сцене. */}
        <g>
          {unfolding.faces.map((face) => {
            const painted = faceColors.get(canonicalFaceKey(face.ids));
            return (
              <polygon
                key={face.ids.join()}
                className={`net-face${painted === undefined ? '' : ' net-face--painted'}`}
                data-selected={selectedObjects.some((selection) => isFace(selection, face.ids))}
                data-hovered={isFace(props.hoveredObject, face.ids)}
                data-focused={Boolean(props.focusFigure || sameIds(props.focusedFaceIds, face.ids))}
                data-testid="net-face"
                data-painted={painted === undefined ? undefined : 'true'}
                points={face.flat.map((p) => toSvg(p).join(',')).join(' ')}
                fill={cssColor(painted ?? PALETTE.face)}
              />
            );
          })}
        </g>

        <g>
          {lines.map((line) => (
            <line
              key={key([(line.a[0] + line.b[0]) / 2, (line.a[1] + line.b[1]) / 2])}
              className={line.count > 1 ? 'net-fold' : 'net-cut'}
              data-line-a={line.ids[0]}
              data-line-b={line.ids[1]}
              data-selected={selectedObjects.some((selection) => isLine(selection, line.ids))}
              data-hovered={isLine(props.hoveredObject, line.ids)}
              data-focused={Boolean(props.focusFigure || sameLine(props.focusedLineIds, line.ids))}
              x1={toSvg(line.a)[0]}
              y1={toSvg(line.a)[1]}
              x2={toSvg(line.b)[0]}
              y2={toSvg(line.b)[1]}
              stroke={cssColor(PALETTE.edge)}
              vectorEffect="non-scaling-stroke"
            />
          ))}
        </g>

        {/* Круглое сечение на листе: прямая у цилиндра, дуга у конуса. */}
        <g>
          {sectionLevels.map(({ id, level, style }) => (
            <g
              key={`level-${id}`}
              data-testid="net-section"
              data-section-id={id}
              data-selected={selectedObjects.some((selection) => selection.kind === 'section' && selection.id === id)}
              data-hovered={props.hoveredObject?.kind === 'section' && props.hoveredObject.id === id}
            >
              {level.kind === 'line' ? (
                <line
                  className={`net-drawn${flatBoldClass(style.bold)}`}
                  x1={toSvg(level.from)[0]}
                  y1={toSvg(level.from)[1]}
                  x2={toSvg(level.to)[0]}
                  y2={toSvg(level.to)[1]}
                  stroke={cssColor(style.color)}
                  vectorEffect="non-scaling-stroke"
                />
              ) : (
                <path
                  className={`net-drawn${flatBoldClass(style.bold)}`}
                  d={levelArcPath(level)}
                  fill="none"
                  stroke={cssColor(style.color)}
                  vectorEffect="non-scaling-stroke"
                />
              )}
            </g>
          ))}
        </g>
        {/* Развёртка круглого тела: боковая поверхность и основания. */}
        <g>
          {props.solidNets.map(({ id, net, color, bold, labels }) => (
            <g
              key={id}
              data-testid="net-solid"
              data-body-id={id}
              data-selected={selectedObjects.some((selection) => selection.kind === 'body' && selection.id === id)}
              data-hovered={props.hoveredObject?.kind === 'body' && props.hoveredObject.id === id}
              data-focused={props.focusedBodyId === id}
            >
              {net.rects.map((rect, index) => (
                <rect
                  key={`${id}-rect-${index}`}
                  className={`net-drawn${flatBoldClass(bold)}`}
                  data-testid="net-solid-rect"
                  x={rect.at[0]}
                  y={-(rect.at[1] + rect.height)}
                  width={rect.width}
                  height={rect.height}
                  fill={cssColor(PALETTE.face)}
                  fillOpacity={0.22}
                  stroke={cssColor(color)}
                  vectorEffect="non-scaling-stroke"
                />
              ))}
              {net.sectors.map((sector, index) => (
                <path
                  key={`${id}-sector-${index}`}
                  className={`net-drawn${flatBoldClass(bold)}`}
                  data-testid="net-solid-sector"
                  d={sectorPath(sector)}
                  fill={cssColor(PALETTE.face)}
                  fillOpacity={0.22}
                  stroke={cssColor(color)}
                  vectorEffect="non-scaling-stroke"
                />
              ))}
              {net.circles.map((circle, index) => (
                <circle
                  key={`${id}-circle-${index}`}
                  className={`net-drawn${flatBoldClass(bold)}`}
                  data-testid="net-solid-circle"
                  cx={toSvg(circle.center)[0]}
                  cy={toSvg(circle.center)[1]}
                  r={circle.radius}
                  fill={cssColor(PALETTE.face)}
                  fillOpacity={0.22}
                  stroke={cssColor(color)}
                  vectorEffect="non-scaling-stroke"
                />
              ))}
              {props.showLengths
                ? net.measures.map((measure) => (
                    <text
                      key={`${id}-${measure.key}`}
                      className="net-length"
                      data-testid="net-solid-measure"
                      x={toSvg(measure.at)[0]}
                      y={toSvg(measure.at)[1]}
                      fontSize={font * 0.72}
                      strokeWidth={halo}
                      textAnchor="middle"
                      dominantBaseline="middle"
                    >
                      {labels[measure.key] ?? MEASURE_LABEL[measure.key]}
                    </text>
                  ))
                : null}
            </g>
          ))}
        </g>

        <g>
          {circles.map((circle) => (
            <circle
              key={circle.id}
              className={`net-drawn${flatBoldClass(circle.style?.bold)}`}
              data-testid="net-circle"
              data-circle-id={circle.id}
              data-selected={selectedObjects.some((selection) => selection.kind === 'circle' && selection.id === circle.id)}
              data-hovered={props.hoveredObject?.kind === 'circle' && props.hoveredObject.id === circle.id}
              cx={toSvg(circle.at)[0]}
              cy={toSvg(circle.at)[1]}
              r={circle.radius}
              fill="none"
              stroke={circle.style ? cssColor(circle.style.color) : undefined}
              vectorEffect="non-scaling-stroke"
            />
          ))}
        </g>

        {/* Сечение на развёртке: хорды по граням, которые оно пересекает. */}
        <g>
          {sectionChords.map((chord) => (
            <line
              key={chord.id}
              className={`net-drawn${flatBoldClass(chord.style?.bold)}`}
              data-testid="net-section"
              data-section-id={chord.sectionId}
              data-selected={selectedObjects.some((selection) => selection.kind === 'section' && selection.id === chord.sectionId)}
              data-hovered={props.hoveredObject?.kind === 'section' && props.hoveredObject.id === chord.sectionId}
              x1={toSvg(chord.a)[0]}
              y1={toSvg(chord.a)[1]}
              x2={toSvg(chord.b)[0]}
              y2={toSvg(chord.b)[1]}
              stroke={chord.style ? cssColor(chord.style.color) : undefined}
              vectorEffect="non-scaling-stroke"
            />
          ))}
        </g>

        <g>
          {allDrawn.map((segment) => (
            <FlatSegment
              key={segment.id}
              className={`net-drawn${selectedObjects.some((selection) => selection.kind === 'segment' && selection.id === baseSegmentId(segment.id)) ? ' is-selected' : ''}`}
              a={toSvg(segment.a)}
              b={toSvg(segment.b)}
              style={styles.get(baseSegmentId(segment.id))}
              head={font * 0.42}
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
            {drawnLengths.map((segment) => {
              const middle = toSvg([
                (segment.a[0] + segment.b[0]) / 2,
                (segment.a[1] + segment.b[1]) / 2,
              ]);
              return (
                <text
                  key={`drawn-len-${segment.sourceId}`}
                  className="net-length"
                  data-testid="net-drawn-length"
                  data-segment-id={segment.sourceId}
                  x={middle[0]}
                  y={middle[1]}
                  fontSize={font * 0.72}
                  strokeWidth={halo}
                  textAnchor="middle"
                  dominantBaseline="middle"
                >
                  {segment.text}
                </text>
              );
            })}
          </g>
        ) : null}

        <g>
          {allMarks.map((mark, index) => {
            const spot = toSvg(mark.at);
            return (
              <g
                key={`${mark.id}-${index}`}
                data-selected={selectedObjects.some((selection) => selection.kind === 'point' && selection.id === mark.id)}
                data-hovered={props.hoveredObject?.kind === 'point' && props.hoveredObject.id === mark.id}
                data-focused={Boolean(props.focusFigure || props.focusedPointIds?.includes(mark.id))}
              >
                <circle
                  data-testid="net-point"
                  data-point-id={mark.id}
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

        <div className="canvas-overlay canvas-overlay--top">
          <div className="overlay-group overlay-group--plain" />
          <div className="overlay-group net-control-group">
            <Button size="sm" onClick={() => zoom(1 / 1.25)} ariaLabel="Приблизить развёртку" title="Приблизить">
              +
            </Button>
            <Button size="sm" onClick={() => zoom(1.25)} ariaLabel="Отдалить развёртку" title="Отдалить">
              −
            </Button>
            <Button size="sm" onClick={fit} title="Показать развёртку целиком">
              вписать
            </Button>
            <Switch
              checked={props.showLengths}
              onChange={props.onLengthsChange}
              label="длины"
              title="Подписывать длины рёбер и проведённых по поверхности отрезков"
            />
          </div>
        </div>
      </div>
    </div>
  );
}
