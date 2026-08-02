/** Сборка площадки: три колонки, общее состояние, автосохранение. */

import { type ReactNode, useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { formatNumber, radIsSimpleRational, radToPlain, vecToPlain } from '../math/format';
import { dimensionalPlain, GLOBAL_SCALE } from '../math/dimension';
import { tryParseExact } from '../math/parse';
import { radIsZero } from '../math/rad';
import { vApprox, vDot, vLen, vSub, type V3 } from '../math/vec3';
import { footOnPlane } from '../geometry/section';
import { unfoldFigure } from '../geometry/unfold';
import {
  baseExists,
  defaultBase,
  project,
  projectVisibilitySpans,
  spaceToFlat,
  type ProjectionBase,
} from '../geometry/project';
import { type DragConstraint, dragConstraintFor } from '../model/drag';
import { capabilityError, computeFigure, faceBoundaryEdges, slotsToPoints, toSolvePoints } from '../model/figure';
import { collectCrossings } from '../model/crossings';
import { faceClickToPlacement, type FaceSpot, type Vec } from '../model/onFace';
import { segmentClickToPlacement, type SegmentCrossing } from '../model/onSegment';
import { projectionLabels, projectionPlaneOf } from '../model/projection';
import {
  definitionRefs,
  describeDefinition,
  edgeName,
  faceEdges,
  pointName,
  resolveScene,
} from '../model/scene';
import type { PointDef, Scene } from '../model/types';
import { cssColor, PALETTE, segmentColor } from '../scene/palette';
import type { FacePickHit, FacePreview, RenderFigure } from '../scene/viewport';
import { solve } from '../solve/solvers';
import { getTaskSpec, type Cue, type SolveOutcome } from '../solve/types';
import { FigurePanel } from '../ui/FigurePanel';
import { ConfirmModal, HelpModal, LibraryModal } from '../ui/Modals';
import { NetPanel } from '../ui/NetPanel';
import { ProjectionPanel, type ProjectionOverlay } from '../ui/ProjectionPanel';
import { flatStyles } from '../ui/flat';
import { ScenePanel } from '../ui/ScenePanel';
import { TaskPanel } from '../ui/TaskPanel';
import { Button, Segmented, Switch, TextInput } from '../ui/atoms';
import {
  decodeStateFromHash,
  downloadJson,
  encodeStateToUrl,
  loadLocal,
  readSavedStateFile,
  saveLocal,
} from './persist';
import { canRedo, canUndo, createInitialState, describeLoss, reducer, toSavedState } from './store';

/**
 * Координаты, записанные не рациональным числом: √3, (1+√5)/2 и подобные.
 * Их перетаскивание затирает, поэтому о них предупреждаем отдельно.
 */
function exactAxes(def: Extract<PointDef, { kind: 'coords' }>): string[] {
  return (['x', 'y', 'z'] as const)
    .filter((axis) => {
      const parsed = tryParseExact(def[axis]);
      return parsed.ok && !radIsSimpleRational(parsed.value);
    })
    .map((axis) => def[axis]);
}

/** База выносного чертежа в строке для списка выбора и обратно. */
function parseBaseKey(value: string): ProjectionBase | null {
  if (value.startsWith('v:')) return { kind: 'vertex', id: value.slice(2) };
  if (value.startsWith('f:')) return { kind: 'face', ids: value.slice(2).split(',') };
  return null;
}

/**
 * Короткая подпись призрака: что появится по щелчку. Название грани не пишем —
 * она и так под курсором, а длинная подпись перекрывала бы чертёж.
 */
function previewLabel(scene: Scene, spot: FaceSpot): string {
  if (spot.kind === 'existing') return pointName(scene, spot.id);
  const def = spot.def;
  if (def.kind === 'on-face') {
    const { along, across } = faceEdges(scene, def.refs);
    return `${def.u} по ${along}, ${def.v} по ${across}`;
  }
  if (def.kind === 'ratio') return `${edgeName(scene, def.a, def.b)}, ${def.m} : ${def.n}`;
  return describeDefinition(scene, def);
}

export function App(): ReactNode {
  const [state, dispatch] = useReducer(reducer, undefined, createInitialState);
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [resetAsk, setResetAsk] = useState<string | null>(null);
  const [leftOpen, setLeftOpen] = useState(true);
  const [rightOpen, setRightOpen] = useState(true);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Восстановление работы: сначала ссылка, затем последняя сессия в браузере.
  useEffect(() => {
    const fromHash = decodeStateFromHash(location.hash);
    if (fromHash) {
      dispatch({ type: 'apply-saved', saved: fromHash });
      dispatch({ type: 'set-message', message: 'Задача открыта по ссылке' });
      return;
    }
    const local = loadLocal();
    if (local) dispatch({ type: 'apply-saved', saved: local });
  }, []);

  // Отмена с клавиатуры. В полях ввода не перехватываем: там нужен родной откат браузера.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        dispatch({ type: 'cancel-segment' });
        return;
      }
      if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== 'z') return;
      const target = event.target;
      if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) return;
      event.preventDefault();
      dispatch({ type: event.shiftKey ? 'redo' : 'undo' });
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const resolved = useMemo(() => resolveScene(state.scene), [state.scene]);
  const geometry = useMemo(() => computeFigure(state.scene, resolved), [state.scene, resolved]);
  const points = useMemo(() => toSolvePoints(geometry), [geometry]);
  const sectionBlocked = capabilityError(geometry.analysis, 'sections');

  // Отложенно: во время перетаскивания состояние меняется каждый кадр, и сериализовать
  // всю задачу на каждый из них незачем.
  useEffect(() => {
    const timer = setTimeout(() => saveLocal(toSavedState(state)), 300);
    return () => clearTimeout(timer);
  }, [state]);

  useEffect(() => {
    if (!state.message) return undefined;
    const timer = setTimeout(() => dispatch({ type: 'set-message', message: null }), 4000);
    return () => clearTimeout(timer);
  }, [state.message]);

  const figure = useMemo<RenderFigure>(() => {
    const validIds = new Set(geometry.points.map((p) => p.id));
    const positionById = new Map(geometry.points.map((p) => [p.id, vApprox(p.position)]));
    const at = (id: string) => positionById.get(id) as [number, number, number];

    // Единственное место, где имя цвета превращается в число: и сцена, и оба плоских
    // чертежа получают готовое оформление и о палитре не знают.
    const segments = state.scene.segments
      .filter((s) => validIds.has(s.a) && validIds.has(s.b))
      .map((s) => ({
        id: s.id,
        kind: s.kind,
        aId: s.a,
        bId: s.b,
        a: at(s.a),
        b: at(s.b),
        extend: s.extend,
        color: segmentColor(s.kind, s.color),
        bold: s.bold,
        arrow: s.arrow,
      }));

    // У фигуры, набранной вручную, рёбер в модели нет — рисуем каркас по граням.
    if (geometry.facesSource === 'hull') {
      const known = new Set(segments.map((s) => (s.aId < s.bId ? `${s.aId}|${s.bId}` : `${s.bId}|${s.aId}`)));
      for (const [a, b] of faceBoundaryEdges(geometry.faces)) {
        const key = a < b ? `${a}|${b}` : `${b}|${a}`;
        if (known.has(key)) continue;
        segments.push({
          id: `hull-${key}`,
          kind: 'edge' as const,
          aId: a,
          bId: b,
          a: at(a),
          b: at(b),
          extend: undefined,
          color: segmentColor('edge'),
          bold: undefined,
          arrow: undefined,
        });
      }
    }

    return {
      points: geometry.points.map((p) => ({
        id: p.id,
        name: p.name,
        role: p.role,
        xyz: at(p.id),
        coords: state.symbolicScale
          ? `(${[p.position.x, p.position.y, p.position.z]
              .map((coordinate) => dimensionalPlain(radToPlain(coordinate), 1, GLOBAL_SCALE))
              .join('; ')})`
          : vecToPlain(p.position),
      })),
      segments,
      faces: geometry.faces.map((face) => ({
        ids: face.ids,
        corners: face.positions.map((position) => vApprox(position)),
      })),
    };
  }, [geometry, state.scene.segments, state.symbolicScale]);

  // Развёртка: считается от граней фигуры и только при их изменении. Изометрия граней
  // математически точна, но экранная раскладка численная: нормали и двугранные углы
  // не всегда выражаются в Σcᵢ√rᵢ. Определение поставленной точки остаётся точным.
  const unfolding = useMemo(() => {
    const built = unfoldFigure(
        geometry.faces.map((face) => ({
          ids: [...face.ids],
          corners: face.positions.map((position) => vApprox(position) as Vec),
        })),
      );
    const blocked = capabilityError(geometry.analysis, 'unfolding');
    return blocked ? { ...built, warning: blocked } : built;
  }, [geometry.faces, geometry.analysis]);

  /** Вершины грани по их идентификаторам — этого ждёт действие `pick-face`. */
  const cornersOf = useCallback(
    (ids: readonly string[]): [number, number, number][] | null => {
      const corners: [number, number, number][] = [];
      for (const id of ids) {
        const position = resolved.byId.get(id)?.position;
        if (!position) return null;
        corners.push(vApprox(position));
      }
      return corners;
    },
    [resolved],
  );

  /** Длина ребра для подписи на развёртке: точная, а где корень не выражается — с «≈». */
  const lengthOf = useCallback(
    (a: string, b: string): string | null => {
      const from = resolved.byId.get(a)?.position;
      const to = resolved.byId.get(b)?.position;
      if (!from || !to) return null;
      const leg = vSub(to, from);
      const exact = vLen(leg);
      if (exact) {
        const text = radToPlain(exact);
        return state.symbolicScale ? dimensionalPlain(text, 1, GLOBAL_SCALE) : text;
      }
      const [dx, dy, dz] = vApprox(leg);
      const text = `≈ ${formatNumber(Math.hypot(dx, dy, dz))}`;
      return state.symbolicScale ? dimensionalPlain(text, 1, GLOBAL_SCALE) : text;
    },
    [resolved, state.symbolicScale],
  );

  /**
   * Выносной чертёж. База переживает правку фигуры, пока в ней есть то, относительно
   * чего чертёж построен; исчезла — берём первую грань, чтобы панель не опустела.
   */
  const projectionBase = useMemo<ProjectionBase | null>(() => {
    const chosen = state.projectionBase;
    if (chosen && baseExists(figure, chosen)) return chosen;
    return defaultBase(figure);
  }, [figure, state.projectionBase]);

  const projection = useMemo(() => {
    const built = project(figure, projectionBase ?? { kind: 'face', ids: [] });
    const blocked = capabilityError(geometry.analysis, 'projection');
    return blocked ? { ...built, warning: blocked } : built;
  }, [figure, projectionBase, geometry.analysis]);

  // Что на чертеже можно подписать, решает точная арифметика: проекция сокращает
  // длины и углы, и подписать сокращённое настоящим значением значило бы соврать.
  const projectionText = useMemo(() => {
    const labels = projectionBase ? projectionLabels(geometry, projectionBase) : null;
    if (!labels || !state.symbolicScale) return labels;
    return {
      ...labels,
      heightOf(id: string) {
        const value = labels.heightOf(id);
        return value === null ? null : dimensionalPlain(value, 1, GLOBAL_SCALE);
      },
    };
  }, [geometry, projectionBase, state.symbolicScale]);

  const baseOptions = useMemo(() => {
    const nameOf = (id: string) => resolved.byId.get(id)?.name ?? '?';
    return [
      ...figure.faces.map((face) => ({
        value: `f:${face.ids.join(',')}`,
        label: face.ids.map(nameOf).join(''),
        group: 'Грани',
      })),
      ...figure.points
        .filter((point) => point.role === 'vertex')
        .map((point) => ({ value: `v:${point.id}`, label: point.name, group: 'Вершины' })),
    ];
  }, [figure, resolved]);

  const baseKey = projectionBase
    ? projectionBase.kind === 'vertex'
      ? `v:${projectionBase.id}`
      : `f:${projectionBase.ids.join(',')}`
    : '';

  // Что можно двигать мышью: карта готовых ограничений для сцены.
  const draggable = useMemo<ReadonlyMap<string, DragConstraint>>(() => {
    const map = new Map<string, DragConstraint>();
    if (state.mode !== 'move') return map;
    const positionOf = (id: string): Vec | null => {
      const position = resolved.byId.get(id)?.position;
      return position ? vApprox(position) : null;
    };
    for (const point of state.scene.points) {
      const self = positionOf(point.id);
      if (!self) continue;
      const refs: Vec[] = [];
      for (const refId of definitionRefs(point.def)) {
        const at = positionOf(refId);
        if (!at) break;
        refs.push(at);
      }
      const constraint = dragConstraintFor(point.def, self, refs);
      if (constraint) map.set(point.id, constraint);
    }
    return map;
  }, [state.mode, state.scene.points, resolved]);

  // Точки пересечения, к которым притягивается щелчок. Считаются точно и потому только
  // там, где по фигуре щёлкают: в режиме переноса и в выборе объектов они не нужны.
  const crossings = useMemo<ReadonlyMap<string, SegmentCrossing[]>>(() => {
    if (state.mode !== 'points' && state.mode !== 'draw') return new Map();
    return collectCrossings(state.scene, resolved, geometry.faces);
  }, [state.mode, state.scene, resolved, geometry.faces]);

  /** Отрезок сцены по паре концов — нужен и щелчку, и подсветке. */
  const segmentBetween = useCallback(
    (ids: readonly string[]) =>
      state.scene.segments.find(
        (s) => (s.a === ids[0] && s.b === ids[1]) || (s.a === ids[1] && s.b === ids[0]),
      ),
    [state.scene.segments],
  );

  // Где окажется точка при щелчке по грани. Отвечаем сразу, не через состояние:
  // подсветка идёт за курсором, и гонять на каждое движение мыши перерисовку страницы
  // незачем. Место считает та же функция, что и сам щелчок, — разойтись они не могут.
  const previewFace = useCallback(
    (ids: string[], hit: FacePickHit): FacePreview | null => {
      const placement = faceClickToPlacement(
        { ids, corners: hit.corners, at: hit.at },
        { snap: state.faceSnap },
      );
      if (!placement) return null;
      return { at: [...placement.at], label: previewLabel(state.scene, placement.spot) };
    },
    [state.faceSnap, state.scene],
  );

  const previewSegment = useCallback(
    (ids: string[], at: [number, number, number]): FacePreview | null => {
      const from = resolved.byId.get(ids[0])?.position;
      const to = resolved.byId.get(ids[1])?.position;
      if (!from || !to) return null;
      const segment = segmentBetween(ids);
      const placement = segmentClickToPlacement(
        {
          a: ids[0],
          b: ids[1],
          from: vApprox(from),
          to: vApprox(to),
          at,
          crossings: segment ? crossings.get(segment.id) : undefined,
        },
        { snap: state.faceSnap },
      );
      if (!placement) return null;
      return { at: [...placement.at], label: previewLabel(state.scene, placement.spot) };
    },
    [crossings, resolved, segmentBetween, state.faceSnap, state.scene],
  );

  // Кадры перетаскивания приходят чаще, чем нужно перерисовывать: копим последний и
  // отдаём его один раз за кадр.
  const pendingDrag = useRef<{ id: string; at: [number, number, number] } | null>(null);
  const dragFrame = useRef(0);
  useEffect(() => () => cancelAnimationFrame(dragFrame.current), []);

  const handleDragMove = useCallback((id: string, at: [number, number, number]) => {
    pendingDrag.current = { id, at };
    if (dragFrame.current) return;
    dragFrame.current = requestAnimationFrame(() => {
      dragFrame.current = 0;
      const pending = pendingDrag.current;
      pendingDrag.current = null;
      if (pending) dispatch({ type: 'drag-move', id: pending.id, at: pending.at });
    });
  }, []);

  // Про затирание точных координат предупреждаем один раз за сеанс: дальше человек знает.
  const warnedAboutExact = useRef(false);
  const handleDragStart = (id: string) => {
    dispatch({ type: 'drag-start', id });
    const point = state.scene.points.find((p) => p.id === id);
    if (warnedAboutExact.current || !point || point.def.kind !== 'coords') return;
    const exact = exactAxes(point.def);
    if (exact.length === 0) return;
    warnedAboutExact.current = true;
    dispatch({
      type: 'set-message',
      message: `Координаты точки ${point.name} были точными (${exact.join(', ')}) — перетаскивание заменит их числами сетки`,
    });
  };

  // Пока точку тащат, решение не пересчитываем: решатели тяжёлые, а подсказки
  // всё равно относятся к прежнему положению.
  const lastOutcome = useRef<SolveOutcome | null>(null);
  const outcome = useMemo<SolveOutcome | null>(() => {
    if (!state.solved) return null;
    if (state.dragging) return lastOutcome.current;
    const { slots } = slotsToPoints(state.slots, points);
    return solve(state.taskKind, {
      slots,
      faces: geometry.faces.map((face) => face.positions),
      surfaceError: sectionBlocked,
      allPoints: points,
      scale: state.symbolicScale ? GLOBAL_SCALE : null,
    });
  }, [state.solved, state.dragging, state.slots, state.taskKind, state.symbolicScale, points, geometry, sectionBlocked]);
  lastOutcome.current = outcome;

  const solution = outcome?.ok ? outcome.solution : null;

  const cues = useMemo<readonly Cue[]>(() => {
    if (!solution) return [];
    if (state.revealed === 0) return solution.cues;
    if (state.activeStep === null) return solution.cues;
    return solution.steps[state.activeStep]?.cues ?? solution.cues;
  }, [solution, state.activeStep, state.revealed]);

  /** Решение видно и на чертеже: сечение, векторы и отмеченные точки падают на него. */
  const projectionOverlay = useMemo<ProjectionOverlay[]>(() => {
    const flat = (points: readonly V3[]) => points.map((at) => spaceToFlat(projection, vApprox(at)));
    const shapes: ProjectionOverlay[] = [];

    for (const [index, cue] of cues.entries()) {
      const id = `cue-${index}`;
      const color = cssColor(PALETTE.cue[cue.color]);
      if (cue.kind === 'point') {
        shapes.push({ id, kind: 'point', at: flat([cue.at]), color });
      } else if (cue.kind === 'vector') {
        shapes.push({ id, kind: 'segment', at: flat([cue.from, cue.to]), color });
      } else if (cue.kind === 'segment') {
        shapes.push({ id, kind: 'segment', at: flat([cue.from, cue.to]), color, dashed: cue.dashed });
      } else if (cue.kind === 'polygon') {
        shapes.push({ id, kind: 'polygon', at: flat(cue.points), color, filled: cue.filled });
        for (let side = 0; side < cue.points.length; side += 1) {
          const from = vApprox(cue.points[side]);
          const to = vApprox(cue.points[(side + 1) % cue.points.length]);
          for (const [piece, span] of projectVisibilitySpans(projection, from, to).entries()) {
            shapes.push({
              id: `${id}-side-${side}-${piece}`,
              kind: 'segment',
              at: [span.a, span.b],
              color,
              hidden: span.hidden,
            });
          }
        }
      }
    }
    return shapes;
  }, [cues, projection]);

  /**
   * Лучи проецирования показываются в сцене, а не на чертеже: при ортогональной
   * проекции луч идёт вдоль взгляда и на плоском чертеже сходится в точку. Зато
   * в сцене видно главное — где стоит плоскость чертежа и куда падает фигура.
   */
  const projectionCues = useMemo<Cue[]>(() => {
    // Подсказки идут в сцену — считать их, когда сцены рядом с чертежом нет, незачем.
    const shown = state.centerView === 'projection' && state.withFigure;
    const plane = shown && projectionBase ? projectionPlaneOf(geometry, projectionBase) : null;
    if (!plane) return [];

    const outline =
      projection.baseFace === null ? undefined : geometry.faces[projection.baseFace]?.positions;
    const marks: Cue[] = [{ kind: 'plane', plane, outline, color: 'aux' }];

    for (const point of geometry.points) {
      if (radIsZero(vDot(plane.normal, vSub(point.position, plane.point)))) continue;
      const foot = footOnPlane(point.position, plane);
      if (!foot) continue;
      marks.push({ kind: 'segment', from: point.position, to: foot, color: 'aux', dashed: true });
      marks.push({ kind: 'point', at: foot, color: 'aux' });
    }
    return marks;
  }, [geometry, projection, projectionBase, state.centerView, state.withFigure]);

  /** Плоскость чертежа и лучи идут в сцену вместе с подсветкой шага решения. */
  const sceneCues = useMemo<readonly Cue[]>(
    () => (projectionCues.length > 0 ? [...cues, ...projectionCues] : cues),
    [cues, projectionCues],
  );

  /** Какой плоский чертёж на экране и стоит ли рядом с ним сцена — два разных вопроса. */
  const flatPanel = state.centerView === 'figure' ? null : state.centerView;
  const withFigure = state.centerView === 'figure' || state.withFigure;
  const layout = flatPanel && withFigure ? 'both' : state.centerView;

  const selection = useMemo(() => {
    const ids = Object.values(state.slots).flat();
    if (state.pendingSegmentStart) ids.push(state.pendingSegmentStart);
    return [...new Set(ids)];
  }, [state.slots, state.pendingSegmentStart]);

  const spec = getTaskSpec(state.taskKind);
  const activeSlotSpec = spec.slots.find((slot) => slot.key === state.activeSlot);
  const nameOf = (id: string) => points.find((p) => p.id === id)?.name ?? '?';

  const status: ReactNode = (() => {
    if (resolved.errors.length > 0) {
      return (
        <span className="status status--error">
          Ошибка в координатах точки {resolved.errors[0].name}: {resolved.errors[0].message}
        </span>
      );
    }
    if (geometry.analysis.status === 'invalid') {
      return <span className="status status--error">{geometry.analysis.issues[0]?.message}</span>;
    }
    if (state.mode === 'points') {
      return (
        <span className="status">
          {state.flags.faces
            ? 'Щёлкните по грани или линии, чтобы поставить точку'
            : 'Каркасный режим: ставьте точки на рёбра и отрезки; грани не выбираются'}
          {state.faceSnap ? '' : ' (привязка выключена)'}
        </span>
      );
    }
    if (state.mode === 'move') {
      return (
        <span className="status">
          Возьмите точку в кружке и перетащите
          {state.dragAxis === 'vertical' ? ' — она пойдёт вверх и вниз' : ' — она пойдёт по горизонтали'}
          {state.faceSnap ? '' : ' (привязка выключена)'}
        </span>
      );
    }
    if (state.mode === 'draw') {
      return state.pendingSegmentStart ? (
        <span className="status status--action">
          Начало отрезка — точка {nameOf(state.pendingSegmentStart)}: укажите второй конец щелчком или координатами
        </span>
      ) : (
        <span className="status">
          {state.flags.faces
            ? 'Режим построения отрезков: щёлкните по двум точкам, линиям или грани'
            : 'Каркасный режим: выбирайте точки, рёбра и отрезки; грани не выбираются'}
        </span>
      );
    }
    if (activeSlotSpec) {
      const chosen = state.slots[state.activeSlot ?? '']?.length ?? 0;
      if (chosen < activeSlotSpec.count) {
        return (
          <span className="status status--action">
            Указывайте точки: {activeSlotSpec.label.toLowerCase()} ({chosen} из {activeSlotSpec.count})
          </span>
        );
      }
    }
    return <span className="status">Условие заполнено — нажмите «Решить» в правой колонке</span>;
  })();

  const openFile = async (file: File) => {
    try {
      const saved = await readSavedStateFile(file);
      dispatch({ type: 'apply-saved', saved });
      dispatch({ type: 'set-message', message: `Открыто: ${saved.scene.title}` });
    } catch (error) {
      dispatch({
        type: 'set-message',
        message: error instanceof Error ? error.message : 'Не удалось открыть файл',
      });
    }
  };

  const copyLink = async () => {
    const url = encodeStateToUrl(toSavedState(state));
    // На встроенной странице адрес менять нельзя — тогда остаётся только буфер обмена.
    let addressUpdated = true;
    try {
      history.replaceState(null, '', url);
    } catch {
      addressUpdated = false;
    }
    try {
      await navigator.clipboard.writeText(url);
      dispatch({ type: 'set-message', message: 'Ссылка на задачу скопирована' });
    } catch {
      dispatch({
        type: 'set-message',
        message: addressUpdated
          ? 'Ссылка в адресной строке — скопируйте её вручную'
          : 'Не удалось скопировать ссылку. Сохраните задачу в файл',
      });
    }
  };

  /**
   * «Новая задача» — заготовка остаётся, всё построенное на ней уходит. Спрашиваем,
   * только если есть что терять: на чистой сцене нажатие проходит молча.
   */
  const startNewTask = (): void => {
    const lost = [
      describeLoss({
        points: state.scene.points.filter((p) => p.role === 'aux').length,
        segments: state.scene.segments.filter((s) => s.kind === 'drawn').length,
        slots: Object.values(state.slots).reduce((sum, ids) => sum + ids.length, 0),
      }),
      state.statement ? 'текст задания' : '',
      state.figureEdited ? 'правки вершин' : '',
    ]
      .filter((part) => part !== '')
      .join(', ');
    if (lost === '') dispatch({ type: 'reset-figure' });
    else setResetAsk(lost);
  };

  return (
    <div className="app">
      {resetAsk ? (
        <ConfirmModal
          title="Начать новую задачу?"
          lost={resetAsk}
          confirmLabel="Начать новую"
          onConfirm={() => dispatch({ type: 'reset-figure' })}
          onClose={() => setResetAsk(null)}
        />
      ) : null}

      <header className="topbar">
        <div className="topbar__brand">
          <span className="topbar__title">Координатно-векторный метод</span>
          <span className="topbar__subtitle">стереометрия, 10–11 класс</span>
        </div>

        <div className="topbar__scene">
          <TextInput
            value={state.scene.title}
            onChange={(title) => dispatch({ type: 'set-scene-title', title })}
            ariaLabel="Название задачи"
          />
        </div>

        <div className="topbar__actions">
          <Button variant="primary" onClick={() => setLibraryOpen(true)}>
            Задачник
          </Button>
          <Button onClick={startNewTask} title="Оставить заготовку, убрать построенное и очистить условие">
            Новая задача
          </Button>
          <Button onClick={() => downloadJson(toSavedState(state), state.scene.title || 'задача')}>Сохранить</Button>
          <Button onClick={() => fileInputRef.current?.click()}>Открыть</Button>
          <Button onClick={copyLink}>Ссылка</Button>
          <Button variant="ghost" onClick={() => setHelpOpen(true)}>
            Справка
          </Button>
        </div>
      </header>

      {state.message ? <div className="toast">{state.message}</div> : null}

      <main className={`workspace${leftOpen ? '' : ' workspace--left-closed'}${rightOpen ? '' : ' workspace--right-closed'}`}>
        {leftOpen ? (
          <aside className="column column--left">
            <div className="column__head">
              <span>Фигура</span>
              <button type="button" className="column__collapse" onClick={() => setLeftOpen(false)} title="Свернуть колонку">
                ‹
              </button>
            </div>
            <div className="column__scroll">
              <FigurePanel state={state} resolved={resolved} figureAnalysis={geometry.analysis} dispatch={dispatch} />
            </div>
          </aside>
        ) : (
          <button type="button" className="column-stub" onClick={() => setLeftOpen(true)} title="Показать колонку «Фигура»">
            Фигура ›
          </button>
        )}

        <section className="column column--center">
          {/* Общая панель: режим работы, отмена и выбор вида. Одна на оба чертежа —
              на развёртке ставят точки теми же режимами, что и на фигуре. */}
          <div className="center-toolbar">
            <Segmented
              value={state.mode}
              onChange={(mode) => dispatch({ type: 'set-mode', mode })}
              options={[
                { value: 'select', label: 'Выбор объектов', title: 'Щелчок по вершине, ребру или грани заполняет условие задачи' },
                { value: 'points', label: 'Ставить точки', title: 'Щелчок по грани ставит на ней точку' },
                { value: 'draw', label: 'Строить отрезки', title: 'Щелчок по двум точкам проводит между ними отрезок' },
                { value: 'move', label: 'Двигать точки', title: 'Перетаскивайте точки мышью или пальцем' },
              ]}
            />

            <div className="center-toolbar__history">
              <Button
                size="sm"
                onClick={() => dispatch({ type: 'undo' })}
                disabled={!canUndo(state)}
                title="Отменить последнее изменение (Ctrl+Z)"
              >
                ↶ Отменить
              </Button>
              <Button
                size="sm"
                onClick={() => dispatch({ type: 'redo' })}
                disabled={!canRedo(state)}
                title="Вернуть отменённое (Ctrl+Shift+Z)"
              >
                ↷ Вернуть
              </Button>
            </div>

            {state.mode === 'select' ? null : (
              <Switch
                checked={state.faceSnap}
                onChange={(value) => dispatch({ type: 'set-face-snap', value })}
                label="привязка"
                title="Притягивать щелчок по грани к её вершинам, серединам рёбер, центру и сетке четвертей"
              />
            )}

            {/*
              Лента отвечает на один вопрос — на что смотрим, — и её подсветка всегда
              говорит правду. Сколько панелей на экране, решает соседний переключатель:
              это другая ось, и смешивать их в одной ленте нельзя.
            */}
            <div className="center-toolbar__view">
              <Segmented
                value={state.centerView}
                onChange={(view) => dispatch({ type: 'set-center-view', view })}
                options={[
                  { value: 'figure', label: 'Фигура', title: 'Только объёмный чертёж' },
                  { value: 'net', label: 'Развёртка', title: 'Плоская развёртка многогранника' },
                  {
                    value: 'projection',
                    label: 'Проекция',
                    title: 'Выносной чертёж: вид на выбранную грань или из выбранной вершины',
                  },
                ]}
              />

              {/* Рядом с самой фигурой ставить нечего — при ней переключателя нет. */}
              {state.centerView === 'figure' ? null : (
                <Switch
                  checked={state.withFigure}
                  onChange={(value) => dispatch({ type: 'set-with-figure', value })}
                  label="фигура рядом"
                  title="Показывать объёмную фигуру рядом с плоским чертежом"
                />
              )}
            </div>
          </div>

          <div className={`center-views center-views--${layout}`}>
            {withFigure ? (
              <ScenePanel
                figure={figure}
                unfolding={unfolding}
                cues={sceneCues}
                selection={selection}
                selectedSegmentId={state.selectedSegmentId}
                flags={state.flags}
                refitToken={state.refitToken}
                mode={state.mode}
                draggable={draggable}
                dragAxis={state.dragAxis}
                onDragAxisChange={(axis) => dispatch({ type: 'set-drag-axis', axis })}
                awaitingSegmentEnd={state.mode === 'draw' && state.pendingSegmentStart !== null}
                status={status}
                dashedAvailable={geometry.analysis.capabilities.visibility}
                onPickPoint={(id) => dispatch({ type: 'pick-point', id })}
                onPickSegment={(ids, at) => {
                  const segment = segmentBetween(ids);
                  dispatch({ type: 'pick-segment', ids, at, crossings: segment ? crossings.get(segment.id) : undefined });
                }}
                onPickFace={(ids, hit) => dispatch({ type: 'pick-face', ids, hit })}
                segmentStart={state.mode === 'draw' ? state.pendingSegmentStart : null}
                onPreviewFace={previewFace}
                onPreviewSegment={previewSegment}
                onDragStart={handleDragStart}
                onDragMove={handleDragMove}
                onDragEnd={() => dispatch({ type: 'drag-end' })}
                onFinishSegmentAt={(x, y, z) => dispatch({ type: 'finish-segment-at', x, y, z })}
                onCancelSegment={() => dispatch({ type: 'cancel-segment' })}
                onFlagChange={(key, value) => dispatch({ type: 'set-flag', key, value })}
              />
            ) : null}

            {flatPanel === 'net' ? (
              <NetPanel
                unfolding={unfolding}
                figure={figure}
                mode={state.mode}
                showLabels={state.flags.labels}
                showLengths={state.netLengths}
                lengthOf={lengthOf}
                onPickFace={(ids, at) => {
                  const corners = cornersOf(ids);
                  if (corners) dispatch({ type: 'pick-face', ids, hit: { corners, at: [...at] } });
                }}
                onPreviewFace={(ids, at) => {
                  const corners = cornersOf(ids);
                  return corners ? previewFace(ids, { corners, at: [...at] }) : null;
                }}
                onLengthsChange={(value) => dispatch({ type: 'set-net-lengths', value })}
              />
            ) : null}

            {flatPanel === 'projection' ? (
              <ProjectionPanel
                projection={projection}
                baseKey={baseKey}
                baseOptions={baseOptions}
                onBaseChange={(value) =>
                  dispatch({ type: 'set-projection-base', base: parseBaseKey(value) })
                }
                labels={projectionText}
                styles={flatStyles(figure.segments)}
                overlay={projectionOverlay}
                mode={state.mode}
                showLabels={state.flags.labels}
                showLengths={state.projectionLengths}
                showHeights={state.projectionHeights}
                dashed={state.flags.dashed}
                lengthOf={lengthOf}
                onLengthsChange={(value) => dispatch({ type: 'set-projection-lengths', value })}
                onHeightsChange={(value) => dispatch({ type: 'set-projection-heights', value })}
                onPickFace={(ids, at) => {
                  const corners = cornersOf(ids);
                  if (corners) dispatch({ type: 'pick-face', ids, hit: { corners, at: [...at] } });
                }}
                onPreviewFace={(ids, at) => {
                  const corners = cornersOf(ids);
                  return corners ? previewFace(ids, { corners, at: [...at] }) : null;
                }}
              />
            ) : null}
          </div>
        </section>

        {rightOpen ? (
          <aside className="column column--right">
            <div className="column__head">
              <span>Задача и решение</span>
              <button type="button" className="column__collapse" onClick={() => setRightOpen(false)} title="Свернуть колонку">
                ›
              </button>
            </div>
            <div className="column__scroll">
              <TaskPanel
                state={state}
                points={points}
                outcome={outcome}
                solveBlocked={state.taskKind === 'section' ? sectionBlocked : null}
                dispatch={dispatch}
              />
            </div>
          </aside>
        ) : (
          <button type="button" className="column-stub" onClick={() => setRightOpen(true)} title="Показать колонку «Задача»">
            ‹ Задача
          </button>
        )}
      </main>

      <input
        ref={fileInputRef}
        type="file"
        accept="application/json,.json"
        className="hidden-input"
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) void openFile(file);
          event.target.value = '';
        }}
      />

      {libraryOpen ? (
        <LibraryModal
          onClose={() => setLibraryOpen(false)}
          currentId={state.libraryTaskId}
          onPick={(task) => dispatch({ type: 'load-library-task', task })}
        />
      ) : null}
      {helpOpen ? <HelpModal onClose={() => setHelpOpen(false)} /> : null}
    </div>
  );
}
