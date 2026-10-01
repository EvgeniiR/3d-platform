/**
 * Объёмная сцена. Постоянного места по вертикали ей ничто не отнимает: координаты
 * точки под курсором и уточнения инструмента лежат плавающими группами поверх
 * холста, а виды камеры, вкладки и переключатели показа стоят в общих полосах
 * центральной колонки. Холст поэтому не меняет размер ни при смене режима, ни при
 * появлении формы — а значит, щелчок попадает туда, куда целились.
 */

import { type ReactNode, useLayoutEffect, useEffect, useImperativeHandle, useRef, useState, type RefObject } from 'react';
import type { FoldPlan } from '../geometry/foldPlan';
import type { Vec } from '../geometry/vec';
import { sceneCover } from './drawerCover';
import { measuredLabel, type MeasureScale } from '../math/dimension';
import {
  Viewport,
  type DragAxis,
  type DragFreezeReason,
  type BodyPreview,
  type BodyPickHit,
  type FacePickHit,
  type FacePreview,
  type LabelScale,
  type Projection,
  type PickKind,
  type PracticeTarget,
  type RenderFigure,
  type ScenePickHit,
  type StandardView,
  type ViewportFlags,
} from '../scene/viewport';
import { tryParseExact } from '../math/parse';
import type { DragConstraint } from '../model/drag';
import type { Cue } from '../solve/types';
import type { InteractionMode } from '../app/store';
import { selectionKey, type OperandKind, type SceneObjectSelection } from '../app/selection';
import { Button, Segmented, Switch, TextInput } from './atoms';
import { NotesButton, NotesIcon, SceneInk, type NotesController } from './SceneInk';
import type { InkSession } from './sceneInk';

/** Что сцена сообщает наружу — общей строке состояния под чертежами и рельсу. */
export interface SceneReport {
  /** Фигура хоть немного раскрыта: щелчки по ней в этом состоянии не работают. */
  unfolded: boolean;
  /** Раскрыта больше чем наполовину — тогда кнопка рельса складывает обратно. */
  folded: boolean;
  freeze: DragFreezeReason | null;
  /** Идёт перенос точки: Escape в это время принадлежит жесту. */
  dragging: boolean;
}

/**
 * Рельс инструментов и панель вкладок живут снаружи сцены, а камера и раскрытие —
 * внутри неё: вот мостик. Через него же не поднимаются наверх кадры анимации.
 */
export interface SceneController {
  toggleFold: () => void;
  setStandardView: (view: StandardView) => void;
  fitView: () => void;
  /** Fly the camera to look along a direction — a solution step's viewpoint («Взглянуть …»). */
  flyAlong: (direction: Vec, options?: { up?: Vec | null; aim?: Vec | null }) => void;
  /** Fly to the school view of a face — «Сделать эту грань передней». Nothing while unfolded. */
  turnToFace: (ids: readonly string[]) => void;
  /** Вернуть клавиши чертежу: после закрытого меню фокус принадлежит холсту. */
  focusCanvas: () => void;
}

export interface ScenePanelProps {
  practiceTarget?: PracticeTarget | null;
  allowPracticePick?: (hit: { kind: string; id?: string; pointIds?: readonly string[] }) => boolean;
  /** Stops a request over several objects while the fixed lesson hides its floating strip. */
  onStopPracticeCapture?: (() => void) | null;
  onPracticeMiss?: () => void;
  active?: boolean;
  /** Changes whenever a drawer opens or closes, or presentation starts or ends: an untouched automatic frame follows it. */
  drawers?: string;
  /**
   * The width of the task column beside the drawing, 0 where it is a drawer or closed (their
   * width is part of `drawers`). A change from one width to another — the teacher moved the
   * handle — refits an automatic frame once for the new canvas.
   */
  panelWidth?: number;
  /** False while the drawer that changed was opened by a press on the drawing: the camera then stays where it is. */
  followDrawers?: boolean;
  /** What shape the workspace gives the canvas; a change of it fits an untouched camera once. */
  layout?: string;
  /** Opens live, screen-fixed temporary notes without changing presentation mode. */
  onOpenNotes: (frame: { width: number; height: number }) => void;
  /** Notes session is workspace-owned and survives this panel being unmounted. */
  notes: InkSession;
  onNotesChange: (change: (current: InkSession) => InkSession) => void;
  notesController: RefObject<NotesController | null>;
  onCloseNotes: () => void;
  /** Через него рельс дотягивается до раскрытия, не поднимая кадры анимации наверх. */
  controller: RefObject<SceneController | null>;
  /** Состояние сцены для общей строки состояния: меняется редко, не покадрово. */
  onReport: (report: SceneReport) => void;
  figure: RenderFigure;
  /** Every developable component that moves under the one fold control. */
  foldPlan: FoldPlan;
  cues: readonly Cue[];
  /** Non-disclosing extents of the prepared explanation. */
  framingCues: readonly Cue[];
  /** The cues of each step, in order: those near the figure join the opening frame, the rest widen it when shown. */
  framingSteps: readonly (readonly Cue[])[];
  /** The cues of the steps revealed so far: one that reaches past the frame widens an automatic camera. */
  revealedCues: readonly Cue[];
  selection: readonly string[];
  /**
   * Everything selected right now, in the order it was chosen: the drawing highlights
   * every member, and the first one is the object the length label stands beside.
   */
  selectedObjects: readonly SceneObjectSelection[];
  /**
   * The kinds of object a press may name right now, while an action over several objects
   * waits for its next operand. Absent in ordinary work.
   */
  wantedOperands?: readonly OperandKind[] | null;
  /**
   * The finished size of the selected object — the very string that stands first in the
   * inspector; null when the switch is off or there is nothing to measure.
   */
  measure: string | null;
  flags: ViewportFlags;
  /** Размер читаемых частей чертежа; не флаг — см. `PresentationState.labelScale`. */
  labelScale: LabelScale;
  /** Как рисуется сцена: перспектива или параллельная проекция; см. `PresentationState.projection`. */
  projection: Projection;
  refitToken: number;
  mode: InteractionMode;
  /** Временный выбор ссылки для условия не меняет основной режим построения. */
  referencePickActive?: boolean;
  /** A task target is waiting for a round solid from the drawing. */
  bodyPickActive?: boolean;
  /** A point, line, or plane slot is waiting; unrelated circles and bodies must not intercept it. */
  taskPickActive?: boolean;
  /** The waiting field is a plane field: a section on the drawing answers it (`pick-section`). */
  planePickActive?: boolean;
  /** Какие точки можно двигать мышью и по какой поверхности каждая едет. */
  draggable: ReadonlyMap<string, DragConstraint>;
  /** Куда ведёт перенос свободной точки — выбирается кнопкой, без клавиатуры. */
  dragAxis: DragAxis;
  /** Первый конец начатого отрезка: от него тянется подсветка будущего отрезка. */
  segmentStart: string | null;
  /** Отрезок начат — можно задать второй конец координатами. */
  awaitingSegmentEnd: boolean;
  /** Притягивать ли щелчок к вершинам, серединам и сетке четвертей. */
  faceSnap: boolean;
  onFaceSnapChange: (value: boolean) => void;
  /** Доступен ли расчёт невидимых линий для проверенной поверхности. */
  dashedAvailable: boolean;
  onPickPoint: (id: string, additive: boolean) => void;
  onHoverPoint: (id: string | null) => void;
  onPickSegment: (ids: [string, string], at: [number, number, number], additive: boolean, polyhedronId?: string) => void;
  onPickCircle: (id: string, at: [number, number, number], additive: boolean) => void;
  onPickSection: (id: string, additive: boolean) => void;
  onPickFace: (ids: string[], hit: FacePickHit, additive: boolean) => void;
  onPickBody: (id: string, hit: BodyPickHit, additive: boolean) => void;
  /** A click that missed everything: no object of the drawing was under the pointer. */
  onPickNothing: () => void;
  onContextObject: (
    selection: SceneObjectSelection | null,
    /** Место щелчка, когда по нему можно построить точку: грань, круглое тело, линия. */
    hit: ScenePickHit | null,
    clientX: number,
    clientY: number,
  ) => void;
  onDragStart: (id: string) => void;
  onDragMove: (id: string, at: [number, number, number]) => void;
  onDragEnd: () => void;
  /** Жест оборван: точка возвращается туда, где её взяли. */
  onDragCancel: () => void;
  /** Exact placement promised by a circle contour click. */
  onPreviewCircle: (id: string, at: [number, number, number]) => FacePreview | null;
  /** Exact placement promised by a face click. */
  onPreviewFace: (ids: string[], hit: FacePickHit) => FacePreview | null;
  /** То же для отрезка: где и что появится при щелчке по нему. */
  onPreviewSegment: (ids: string[], at: [number, number, number]) => FacePreview | null;
  /** The same promise for a snapped point on a round-solid surface. */
  onPreviewBody: (id: string, hit: BodyPickHit) => BodyPreview | null;
  onDragAxisChange: (axis: DragAxis) => void;
  onFinishSegmentAt: (x: string, y: string, z: string) => void;
  onCancelSegment: () => void;
  onFlagChange: (key: keyof ViewportFlags, value: boolean) => void;
  /** Единица длины a включена — координатные поля показывают коэффициент, не число. */
  scale: MeasureScale;
}

/**
 * Что вообще ловит щелчок в каждом режиме. Перечислено ровно то, на что режим
 * отвечает делом: иначе невидимый цилиндр ребра или вершина перехватывали щелчок,
 * предназначенный грани, и он молча пропадал.
 */
const PICK_ORDER: Record<InteractionMode, readonly PickKind[]> = {
  // «Обзор» is the sketch's hand: there the whole gesture goes into moving the sheet. It has
  // no button in the 3D scene's own rail, yet the scene does see the mode — with «фигура
  // рядом» on it stands on screen beside the sketch and receives the same shared `mode`.
  // There is nothing here for it to pick: the tool moves the sheet next door, it does not
  // build on the figure.
  pan: [],
  // A section is selected, not built upon: it appears here and nowhere else. Its outline
  // takes a click like a line; its fill competes with the faces below by depth.
  select: ['point', 'segment', 'circle', 'section', 'body', 'face'],
  // Existing points and straight lines keep priority at shared locations. A circle
  // contour precedes the face beneath it, including beyond the face polygon.
  points: ['point', 'segment', 'circle', 'face', 'body'],
  draw: ['point', 'segment', 'circle', 'face', 'body'],
  move: ['point'],
  // Only the sketch page's own flat SVG (`SketchPanel.tsx`) ever sees these modes — the
  // 3D scene is never shown while it is open (see `withFigure` in `App.tsx`) — so there is
  // nothing for a click here to pick.
  blob: [],
  label: [],
  pencil: [],
  circle: [],
  angle: [],
};
const REFERENCE_PICK_ORDER: readonly PickKind[] = ['point', 'segment', 'body', 'face'];
const TASK_PICK_ORDER: readonly PickKind[] = ['point', 'segment', 'face'];
// A plane field also takes a section: it names the plane the section lies in.
const TASK_PLANE_PICK_ORDER: readonly PickKind[] = ['point', 'segment', 'section', 'face'];

/** Which drawn thing answers a request for an operand of this kind. */
const OPERAND_PICK: Record<OperandKind, PickKind> = {
  point: 'point',
  line: 'segment',
  face: 'face',
  circle: 'circle',
  section: 'section',
};

/**
 * What may take a press while an action over several objects waits for its next operand.
 *
 * Only what can answer the request, in the ordinary order of thin targets — and a point
 * always, because hitting a vertex and being told «нужна прямая» is honest, while letting
 * the press fall through would hand it to one of the edges meeting there, chosen by
 * nothing the teacher can see. The same thought the other captures above are built on: a
 * mode that has asked for a solid lets nothing but solids be pressed.
 */
function operandPickOrder(wanted: readonly OperandKind[]): readonly PickKind[] {
  const kinds = new Set<PickKind>(['point', ...wanted.map((kind) => OPERAND_PICK[kind])]);
  return PICK_ORDER.select.filter((kind) => kinds.has(kind));
}

export function ScenePanel(props: ScenePanelProps): ReactNode {
  const hostRef = useRef<HTMLDivElement>(null);
  const viewportRef = useRef<Viewport | null>(null);
  const latest = useRef(props);
  latest.current = props;
  const suspendNotes = () => {
    const current = latest.current;
    const suspended = current.notesController.current?.run({ kind: 'suspend' });
    if (suspended === undefined) current.onNotesChange((notes) => ({ ...notes, editing: false }));
  };
  const lastRefit = useRef(-1);
  // Наведение живёт в самой панели: гонять его через общее состояние незачем,
  // а перерисовывать всю страницу на каждое движение мыши тем более.
  const [focused, setFocused] = useState<string | null>(null);
  // Замерший перенос — тоже состояние вида, а не работы: приходит покадрово.
  const [dragFreeze, setDragFreeze] = useState<DragFreezeReason | null>(null);
  const [dragging, setDragging] = useState(false);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return undefined;
    const viewport = new Viewport(host, {
      fitCover: () => sceneCover(host),
      allowPracticePick: (hit) => latest.current.allowPracticePick?.(hit) ?? true,
      onPracticeMiss: () => latest.current.onPracticeMiss?.(),
      onPickPoint: (id, additive) => latest.current.onPickPoint(id, additive),
      onPickSegment: (ids, at, additive, polyhedronId) => latest.current.onPickSegment(ids, at, additive, polyhedronId),
      onPickCircle: (id, at, additive) => latest.current.onPickCircle(id, at, additive),
      onPickSection: (id, additive) => latest.current.onPickSection(id, additive),
      onPickFace: (ids, hit, additive) => latest.current.onPickFace(ids, hit, additive),
      onPickBody: (id, hit, additive) => latest.current.onPickBody(id, hit, additive),
      onPickNothing: () => latest.current.onPickNothing(),
      onContextObject: (selection, hit, clientX, clientY) =>
        latest.current.onContextObject(selection, hit, clientX, clientY),
      onHoverPoint: (id) => {
        setFocused(id);
        latest.current.onHoverPoint(id);
      },
      onDragStart: (id) => latest.current.onDragStart(id),
      onDragMove: (id, at) => latest.current.onDragMove(id, at),
      onDragEnd: () => latest.current.onDragEnd(),
      onDragCancel: () => latest.current.onDragCancel(),
      onDragStatus: (status) => setDragFreeze(status),
      onDragActive: (active) => setDragging(active),
      previewCircle: (id, at) => latest.current.onPreviewCircle(id, at),
      previewFace: (ids, hit) => latest.current.onPreviewFace(ids, hit),
      previewSegment: (ids, at) => latest.current.onPreviewSegment(ids, at),
      previewBody: (id, hit) => latest.current.onPreviewBody(id, hit),
    });
    viewportRef.current = viewport;
    return () => {
      suspendNotes();
      latest.current.onHoverPoint(null);
      viewport.dispose();
      viewportRef.current = null;
    };
  }, []);

  /**
   * The scene draws on request, and this is the standing request behind all of the ones
   * below.
   *
   * Every effect in this panel tells the scene something, and every one of them has to
   * ask for a frame; so will the one written next. A forgotten request does not show up
   * as a red test — it shows up as a drawing frozen on the teacher's board. An effect
   * with no dependency list runs after every commit of this panel, which is after every
   * such conversation, and costs one frame per re-render — against the frame sixty times
   * a second that all of this is for.
   */
  useEffect(() => {
    viewportRef.current?.invalidate();
  });

  // A drawer opened or closed: the automatic frame, if the teacher has not moved the camera,
  // stands in what the drawers leave. On mount nothing is framed yet, so nothing happens.
  useEffect(() => {
    viewportRef.current?.refitToDrawers(props.followDrawers ?? true);
  }, [props.drawers]);

  // The workspace changed the canvas's own shape («Разбор» in or out): one fit, not a stream
  // of them, so the frame is not chasing the canvas during an interaction.
  useEffect(() => {
    viewportRef.current?.refitToLayout();
  }, [props.layout]);

  // The column beside the drawing was widened or narrowed: the canvas changed shape, once,
  // after the handle was let go (the width is committed at the end of the drag). Opening or
  // closing the column (0 on one side) is not this effect's business.
  const lastPanelWidth = useRef(props.panelWidth ?? 0);
  useEffect(() => {
    const before = lastPanelWidth.current;
    const now = props.panelWidth ?? 0;
    lastPanelWidth.current = now;
    if (before > 0 && now > 0 && before !== now) viewportRef.current?.refitToLayout();
  }, [props.panelWidth]);

  useEffect(() => {
    const refit = lastRefit.current !== props.refitToken;
    lastRefit.current = props.refitToken;
    viewportRef.current?.setFigure(props.figure, { refit });
  }, [props.figure, props.refitToken]);

  useEffect(() => {
    viewportRef.current?.setFramingCues(props.framingCues, props.framingSteps);
  }, [props.framingCues, props.framingSteps, props.refitToken]);

  useEffect(() => {
    viewportRef.current?.widenFor(props.revealedCues);
  }, [props.revealedCues, props.framingCues, props.refitToken]);

  useEffect(() => {
    viewportRef.current?.setCues(props.cues);
  }, [props.cues]);

  // The lesson rebuilds its answer on every render, so the scene is told about it by what
  // it says rather than by the identity of the object that says it.
  const practiceTargetKey = props.practiceTarget
    ? props.practiceTarget.kind === 'point' ? `p:${props.practiceTarget.id}` : `l:${props.practiceTarget.a}:${props.practiceTarget.b}`
    : '';
  useEffect(() => { viewportRef.current?.setPracticeTarget(props.practiceTarget ?? null); }, [practiceTargetKey]);

  // The point ids the task data, an unfinished segment and a statement reference stand on
  // — not the chosen objects, which `selectedObjectsKey` below writes out.
  const pickedPointsKey = props.selection.join(',');
  useEffect(() => {
    viewportRef.current?.setSelection(pickedPointsKey === '' ? [] : pickedPointsKey.split(','));
  }, [pickedPointsKey]);

  // The whole selection written out, and never only its first members: a key that stopped
  // at the second one would leave a third selected object undrawn until some other change
  // happened to wake the scene up. The array itself is deliberately not a dependency —
  // what is selected is fully said by this text, while the array's identity is not.
  const selectedObjectsKey = props.selectedObjects.map(selectionKey).join(' ');
  useEffect(() => {
    viewportRef.current?.setSelectedObjects(props.selectedObjects);
  }, [selectedObjectsKey]);

  useEffect(() => {
    viewportRef.current?.setMeasure(props.measure);
  }, [props.measure, selectedObjectsKey]);

  useEffect(() => {
    viewportRef.current?.setFlags(props.flags);
  }, [props.flags]);

  useEffect(() => {
    viewportRef.current?.setLabelScale(props.labelScale);
  }, [props.labelScale]);

  useEffect(() => {
    viewportRef.current?.setProjection(props.projection);
  }, [props.projection]);

  useEffect(() => {
    const wanted = props.wantedOperands ?? null;
    const transientPick = props.referencePickActive || props.bodyPickActive || props.taskPickActive || wanted !== null;
    viewportRef.current?.setPickOrder(
      props.bodyPickActive
        ? ['body']
        : props.referencePickActive
          ? REFERENCE_PICK_ORDER
          : props.taskPickActive
            ? props.planePickActive ? TASK_PLANE_PICK_ORDER : TASK_PICK_ORDER
            : wanted
              ? operandPickOrder(wanted)
              : PICK_ORDER[props.mode],
      wanted !== null,
    );
    viewportRef.current?.setDragEnabled(!transientPick && props.mode === 'move');
    viewportRef.current?.setPreviewEnabled(!transientPick && (props.mode === 'points' || props.mode === 'draw'));
  }, [props.bodyPickActive, props.mode, props.referencePickActive, props.taskPickActive, props.planePickActive, props.wantedOperands]);

  useEffect(() => {
    viewportRef.current?.setPreviewAnchor(props.segmentStart);
  }, [props.segmentStart]);

  useEffect(() => {
    viewportRef.current?.setDraggable(props.draggable);
  }, [props.draggable]);

  useEffect(() => {
    viewportRef.current?.setDragAxis(props.dragAxis);
  }, [props.dragAxis]);

  /**
   * Степень раскрытия живёт здесь, а не в общем состоянии: это вид, а не работа,
   * и гонять шестьдесят кадров в секунду через редьюсер незачем.
   */
  const [foldT, setFoldT] = useState(0);
  /**
   * Ползунок раскрытия показан. Это не то же самое, что «фигура раскрыта»: увести
   * ползунок в ноль — обычное движение показа, и пропадать из-под пальца на нуле
   * он не должен. Убирает его возврат к работе, а не значение.
   */
  const [foldOpen, setFoldOpen] = useState(false);
  const foldPlay = useRef(0);
  const foldPlanKey = useRef(props.foldPlan.key);

  const activeFoldT = foldPlanKey.current === props.foldPlan.key ? foldT : 0;

  useEffect(() => {
    viewportRef.current?.setFold(
      activeFoldT > 0 ? { plan: props.foldPlan, t: activeFoldT } : null,
    );
  }, [activeFoldT, props.foldPlan]);

  // Replacing fold geometry closes the demonstration immediately. Comparing the key
  // during render makes the old progress inactive before effects get a chance to run.
  useEffect(() => {
    if (foldPlanKey.current === props.foldPlan.key) return;
    cancelAnimationFrame(foldPlay.current);
    foldPlanKey.current = props.foldPlan.key;
    viewportRef.current?.setFold(null);
    setFoldT(0);
    setFoldOpen(false);
  }, [props.foldPlan.key]);

  // Взялись за работу — фигура складывается сама. Иначе учитель у доски остаётся
  // с раскрытой фигурой, по которой ничего не ставится, и не знает почему.
  useEffect(() => {
    cancelAnimationFrame(foldPlay.current);
    setFoldT(0);
    setFoldOpen(false);
  }, [props.mode]);

  useEffect(() => () => cancelAnimationFrame(foldPlay.current), []);

  /** Плавный проигрыш до цели: за него и любят такие показы у доски. */
  const playFold = (to: number): void => {
    cancelAnimationFrame(foldPlay.current);
    // Системная настройка reduced-motion — фигура сразу оказывается в целевом
    // состоянии, без промежуточного движения по сгибам.
    if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      setFoldT(to);
      return;
    }
    const from = activeFoldT;
    const started = performance.now();
    const duration = 1200 * Math.max(0.25, Math.abs(to - from));
    const step = (now: number) => {
      const share = Math.min(1, (now - started) / duration);
      // Сглаживание на обоих концах: движение начинается и заканчивается мягко.
      const eased = share < 0.5 ? 2 * share * share : 1 - (-2 * share + 2) ** 2 / 2;
      setFoldT(from + (to - from) * eased);
      if (share < 1) foldPlay.current = requestAnimationFrame(step);
    };
    foldPlay.current = requestAnimationFrame(step);
  };

  // Кнопка раскрытия стоит в рельсе снаружи, а кадры анимации остаются здесь:
  // гонять шестьдесят перерисовок страницы в секунду ради ползунка незачем.
  useLayoutEffect(() => {
    viewportRef.current?.setActive(props.active !== false);
    if (props.active === false) {
      cancelAnimationFrame(foldPlay.current);
      if (latest.current.notes.editing) suspendNotes();
    }
  }, [props.active]);

  // Responsive layouts may keep the panel mounted while its paired figure is hidden.
  // A zero-sized host cannot provide a usable notes surface, so leave note editing
  // before the top-right controls disappear; completed notes remain in the session.
  useEffect(() => {
    const host = hostRef.current;
    if (!host || typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      if ((width <= 0 || height <= 0) && latest.current.notes.editing) suspendNotes();
    });
    observer.observe(host);
    return () => observer.disconnect();
  }, []);

  useImperativeHandle(props.controller, () => ({
    toggleFold: () => {
      foldPlanKey.current = props.foldPlan.key;
      setFoldOpen(true);
      playFold(activeFoldT > 0.5 ? 0 : 1);
    },
    setStandardView: (view: StandardView) => viewportRef.current?.setStandardView(view),
    fitView: () => viewportRef.current?.fitView(),
    // The flight aims into what an overlay drawer leaves of the canvas, read off the page.
    flyAlong: (direction: Vec, options?: { up?: Vec | null; aim?: Vec | null }) => viewportRef.current?.flyAlong(direction, {
      ...options,
      cover: () => sceneCover(hostRef.current),
    }),
    turnToFace: (ids: readonly string[]) => viewportRef.current?.turnToFace(ids, {
      cover: () => sceneCover(hostRef.current),
    }),
    focusCanvas: () => viewportRef.current?.focus(),
  }));

  // Строка состояния — общая для сцены и плоских чертежей, поэтому то, что о себе
  // знает только сцена, она сообщает наружу. Значения булевы: пока ползунок едет,
  // ни одно из них не меняется, и страница не перерисовывается.
  const unfolded = activeFoldT > 0;
  const folded = activeFoldT > 0.5;
  const { onReport } = props;
  useEffect(() => {
    onReport({ unfolded, folded, freeze: dragFreeze, dragging });
  }, [onReport, unfolded, folded, dragFreeze, dragging]);

  // Сцену убрали с экрана — рассказывать о ней больше нечего. Отдельным эффектом,
  // чтобы сброс случался ровно при размонтировании, а не на каждое изменение.
  useEffect(() => () => onReport({ unfolded: false, folded: false, freeze: null, dragging: false }), [onReport]);

  const focusedPoint = focused === null ? null : props.figure.points.find((point) => point.id === focused);

  return (
    <div className="scene-panel">
      <div className="viewport" ref={hostRef}>
        {props.notes.visible && hostRef.current ? <SceneInk host={hostRef.current} session={props.notes} onChange={props.onNotesChange} controller={props.notesController} /> : null}
        <div className="canvas-overlay canvas-overlay--top">
          {/* Координаты той точки, о которой сейчас идёт речь: под курсором, под пальцем
              или в переносе. В углу, чтобы не засорять сам чертёж. */}
          <div className="overlay-group overlay-group--plain">
            {focusedPoint ? (
              <div className="scene-readout" data-testid="point-readout">
                <span className="scene-readout__name">{focusedPoint.name}</span>
                <span className="scene-readout__coords">{focusedPoint.coords}</span>
              </div>
            ) : null}
          </div>
        {!props.allowPracticePick ? <div className="overlay-group overlay-group--plain scene-ink-launch">
          {props.notes.editing ? <NotesButton className="btn hit-target btn--default btn--md" onClick={() => props.onCloseNotes()}>К фигуре</NotesButton> : <NotesButton className="btn hit-target btn--default btn--md" onClick={() => { const box = hostRef.current?.getBoundingClientRect(); props.onOpenNotes({ width: box?.width ?? 1, height: box?.height ?? 1 }); }} aria-pressed={false}><NotesIcon />Пометки</NotesButton>}
          {props.notes.visible && !props.notes.editing && props.notes.history.present.length > 0 ? <NotesButton className="btn hit-target btn--ghost btn--sm" onClick={() => props.onNotesChange((current) => ({ ...current, visible: false }))}>Скрыть пометки</NotesButton> : null}
          {!props.notes.visible && props.notes.history.present.length > 0 ? <NotesButton className="btn hit-target btn--ghost btn--sm" onClick={() => props.onNotesChange((current) => ({ ...current, visible: true }))}>Показать пометки</NotesButton> : null}
        </div> : null}
        </div>

        <div className="canvas-overlay canvas-overlay--bottom">
          {/*
            Уточнения текущего инструмента. Раскрытая фигура щелчков не принимает,
            поэтому вместо них тут стоит ползунок раскрытия: показывать настройки
            того, чем сейчас всё равно не поработаешь, незачем.
          */}
          <div className="overlay-group overlay-group--wrap">
            {foldOpen ? (
              <input
                type="range"
                className="fold-range"
                min={0}
                max={100}
                value={Math.round(activeFoldT * 100)}
                onChange={(event) => {
                  cancelAnimationFrame(foldPlay.current);
                  foldPlanKey.current = props.foldPlan.key;
                  setFoldT(Number(event.target.value) / 100);
                }}
                aria-label="Степень раскрытия фигуры"
              />
            ) : props.onStopPracticeCapture ? (
              /*
               * The way out of a running request, where the fixed lesson can show it.
               *
               * Its own strip hangs over the drawing, and the lesson asks the teacher to
               * press an object *on* the drawing — on a laptop the strip lands over the
               * very edge the step names. The lesson's card already carries the request in
               * words, so in the lesson the strip stays away and only its button comes
               * here, beside the one that cancels an unfinished segment.
               */
              <Button practiceTarget="capture-stop" onClick={props.onStopPracticeCapture}>Остановить выбор</Button>
            ) : props.awaitingSegmentEnd && props.allowPracticePick ? (
              <Button practiceTarget="cancel-segment" onClick={props.onCancelSegment}>Отменить отрезок</Button>
            ) : props.awaitingSegmentEnd ? (
              <SegmentEndForm
                onSubmit={props.onFinishSegmentAt}
                onCancel={props.onCancelSegment}
                scale={props.scale}
              />
            ) : (
              <>
                {props.mode === 'select' || props.allowPracticePick ? null : (
                  <Switch
                    checked={props.faceSnap}
                    onChange={props.onFaceSnapChange}
                    label="К характерным точкам"
                    title={
                      'Щелчок притягивается к именуемой точке: вершина, середина ребра, центр грани, узел сетки. '
                      + 'Поэтому с ней можно ставить точки и на то, чего не видно, — на отрезок за фигурой, внутри '
                      + 'шара: результат назван и виден в списке. Без привязки точка встаёт ровно туда, куда '
                      + 'щёлкнули, и остаётся безымянной.'
                    }
                  />
                )}
                {props.mode === 'move' ? (
                  <Segmented
                    value={props.dragAxis}
                    onChange={props.onDragAxisChange}
                    options={[
                      { value: 'plane', label: 'по горизонтали', title: 'Точка ходит по плоскости, высота не меняется' },
                      { value: 'vertical', label: 'вверх и вниз', title: 'Точка меняет только высоту' },
                    ]}
                  />
                ) : null}
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

/** Второй конец отрезка — точка в пространстве, которой ещё нет в сцене. */
function SegmentEndForm({
  onSubmit,
  onCancel,
  scale,
}: {
  onSubmit: (x: string, y: string, z: string) => void;
  onCancel: () => void;
  scale: MeasureScale;
}): ReactNode {
  const [coords, setCoords] = useState({ x: '0', y: '0', z: '0' });
  const invalid = (['x', 'y', 'z'] as const).filter((axis) => !tryParseExact(coords[axis]).ok);

  const submit = () => {
    if (invalid.length > 0) return;
    onSubmit(coords.x, coords.y, coords.z);
    setCoords({ x: '0', y: '0', z: '0' });
  };

  return (
    <div className="segment-end">
      <span className="segment-end__label">…в точку с координатами</span>
      {(['x', 'y', 'z'] as const).map((axis) => (
        <TextInput
          key={axis}
          value={coords[axis]}
          onChange={(value) => setCoords((prev) => ({ ...prev, [axis]: value }))}
          onEnter={submit}
          placeholder={measuredLabel(axis, scale)}
          ariaLabel={`Координата ${measuredLabel(axis, scale)} второго конца отрезка`}
          mono
          width="70px"
          invalid={!tryParseExact(coords[axis]).ok}
        />
      ))}
      <Button size="sm" variant="primary" onClick={submit} disabled={invalid.length > 0}>
        провести
      </Button>
      {/* Отменить начатый отрезок можно и клавишей Esc, но на доске клавиатуры нет. */}
      <Button size="sm" variant="ghost" onClick={onCancel} title="Отменить начатый отрезок (Esc)">
        отменить
      </Button>
    </div>
  );
}
