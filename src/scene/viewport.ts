/**
 * 3D-сцена на Three.js.
 *
 * Отвечает за три вещи: показать многогранник (грани, рёбра, подписанные вершины),
 * дать выбирать вершины, рёбра и грани мышью и подсветить то, о чём идёт речь
 * в текущем шаге решения — векторы, нормали, дуги углов, перпендикуляры, сечения.
 */

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { Line2 } from 'three/addons/lines/Line2.js';
import { LineGeometry } from 'three/addons/lines/LineGeometry.js';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js';
import { CSS2DObject, CSS2DRenderer } from 'three/addons/renderers/CSS2DRenderer.js';

import { beginGesture, gestureSlop, isTap, pickRadiusPx, type GestureSession } from '../input/gesture';
import { acceptsDelta, refitDecision, worldPerPixelAt } from './dragGuard';
import { choosePoint, type ScreenCandidate } from './screenPick';
// Описание вида живёт отдельно — его читает и сохраняемый документ, куда three.js не ходит.
export type { DragAxis, PickKind, StandardView, ViewportFlags } from './view';
import type { DragAxis, PickKind, StandardView, ViewportFlags } from './view';
import {
  foldTransforms,
  placeAt,
  surfaceCircleRing,
  type Pt2,
  type SurfaceCircle,
  type SurfaceMark,
  type SurfaceSegment,
  type Unfolding,
} from '../geometry/unfold';
import { arcMidpoint, circlePath, pathSpans } from '../geometry/circle';
import { centroid, type Vec } from '../geometry/vec';
import { occludedBySolid, solidCircles, solidSilhouette } from '../geometry/quadric';
import {
  edgeKey,
  frontFaces,
  occluded,
  splitByVisibility,
  visibleEdgeKeys,
  type Eye,
  type Occluders,
} from '../geometry/visible';
import { radToNumber } from '../math/rad';
import { type V3, vApprox } from '../math/vec3';
import type { DragConstraint } from '../model/drag';
import type { Cue } from '../solve/types';
import { PALETTE } from './palette';

export interface RenderPoint {
  id: string;
  name: string;
  xyz: [number, number, number];
  role: 'vertex' | 'aux';
  /** Точная запись координат — «(0; 4; 5/2)». Показывается в подписи и при наведении. */
  coords: string;
}

export interface RenderSegment {
  id: string;
  /** Идентификаторы концов — по ним щелчок по ребру заполняет условие задачи. */
  aId: string;
  bId: string;
  a: [number, number, number];
  b: [number, number, number];
  kind: 'edge' | 'drawn';
  /** Рисовать ли пунктирное продолжение за концами и пускать ли по нему щелчок. */
  extend?: boolean;
  /** Оформление, уже разобранное: имя цвета превращено в число там же, где собрана фигура. */
  color: number;
  bold?: boolean;
  /** Стрелка у конца b — отрезок нарисован вектором. */
  arrow?: boolean;
}

export interface RenderFace {
  ids: string[];
  corners: [number, number, number][];
}

/**
 * Окружность на грани, уже разложенная в замкнутую ломаную.
 *
 * Видимость ей достаётся от грани целиком: у выпуклого тела всё, что лежит в плоскости
 * обращённой к зрителю грани, видно, а всё остальное закрыто телом. Резать дугу на
 * куски, как произвольный отрезок, не нужно — отсюда и `faceIds` вместо геометрии.
 */
export interface RenderCircle {
  id: string;
  faceIds: string[];
  center: [number, number, number];
  /** Нормаль плоскости окружности — по ней строится и ломаная, и эллипс проекции. */
  normal: [number, number, number];
  radius: number;
  color: number;
  bold?: boolean;
}

/**
 * Круглое тело в числах. Форма та же, какой её видит геометрия видимости: одна запись
 * на оба применения, чтобы отрисовка и заслонение не разошлись в понимании тела.
 */
export type RenderSolid =
  | { kind: 'cylinder'; base: Vec; top: Vec; radius: number }
  | { kind: 'cone'; base: Vec; apex: Vec; radius: number }
  | { kind: 'sphere'; center: Vec; radius: number };

export interface RenderBody {
  id: string;
  solid: RenderSolid;
  color: number;
  bold?: boolean;
}

export interface RenderFigure {
  points: RenderPoint[];
  segments: RenderSegment[];
  faces: RenderFace[];
  circles: RenderCircle[];
  bodies: RenderBody[];
}

/** Что появится по щелчку: место и словесное описание — «середина AB», «центр ABCD». */
export interface FacePreview {
  at: [number, number, number];
  label: string;
}

/** Куда именно попал луч по грани — этого хватает, чтобы поставить там точку. */
export interface FacePickHit {
  corners: [number, number, number][];
  at: [number, number, number];
}

export interface BodyPickHit {
  at: [number, number, number];
}

export interface ViewportCallbacks {
  onPickPoint(id: string): void;
  onPickSegment(pointIds: [string, string], at: [number, number, number]): void;
  onPickFace(pointIds: string[], hit: FacePickHit): void;
  /** Щелчок по круглому телу: его можно вставить в условие или в поле задачи. */
  onPickBody(id: string, hit: BodyPickHit): void;
  onHoverPoint(id: string | null): void;
  /** Точку потащили — вызывается один раз, когда курсор ушёл дальше порога. */
  onDragStart(id: string): void;
  onDragMove(id: string, at: [number, number, number]): void;
  onDragEnd(): void;
  /** Жест оборван (Escape, pointercancel): точку нужно вернуть на место. */
  onDragCancel(): void;
  /**
   * Перенос замер или не начался, и почему. Молчать здесь нельзя: у доски замерший
   * жест неотличим от зависшей программы.
   */
  onDragStatus(status: DragFreezeReason | null): void;
  /**
   * Что и где появится, если щёлкнуть по этому месту грани. Считается той же функцией,
   * что и сам щелчок, поэтому подсветка не может разойтись с делом.
   */
  previewFace(pointIds: string[], hit: FacePickHit): FacePreview | null;
  /** То же для отрезка: что и где появится при щелчке по этому месту. */
  previewSegment(pointIds: string[], at: [number, number, number]): FacePreview | null;
}


/** Что рисуется при складывании: точки и отрезки поверхности в координатах развёртки. */
export interface FoldSurface {
  marks: readonly SurfaceMark[];
  segments: readonly SurfaceSegment[];
  circles: readonly SurfaceCircle[];
}

export interface FoldState {
  unfolding: Unfolding;
  surface: FoldSurface;
  /** Степень раскрытия: 0 — фигура, 1 — плоская развёртка. */
  t: number;
}

/** Отрезок общего буфера, принадлежащий одной грани. */
interface FoldSpan {
  face: number;
  start: number;
  count: number;
}

interface FoldBuffers {
  unfolding: Unfolding;
  surface: FoldSurface;
  spans: FoldSpan[];
  positions: Float32Array;
  edgePairs: { face: number; a: number; b: number }[];
  edgePositions: Float32Array;
  drawnPositions: Float32Array;
  rings: { circle: SurfaceCircle; ring: Pt2[] }[];
  ringPositions: Float32Array;
  mesh: THREE.Mesh;
  edges: THREE.LineSegments;
  drawn: THREE.LineSegments;
  circles: THREE.LineSegments;
}


/** Почему перенос замер: луч скользит по поверхности сноса или кадр вышел разрывным. */
export type DragFreezeReason = 'grazing' | 'discontinuous';

/**
 * Величины, замороженные на время жеста. Пока указатель не отпущен, перенос считается
 * в той же системе отсчёта, в которой начался: камера, поверхность сноса и размер сцены
 * не должны меняться от самого переноса.
 */
interface FrozenProjection {
  plane: THREE.Plane;
  worldPerPixel: number;
  sceneRadius: number;
}

/** Жизненный цикл жеста: candidate → active → (frozen ⇄ active) → commit | cancelled. */
interface DragSession {
  gesture: GestureSession<null>;
  id: string;
  constraint: DragConstraint;
  /** Направление переноса, прочитанное на нажатии. */
  vertical: boolean;
  /** Положение точки в момент захвата — от него отсчитываются все смещения. */
  startPosition: THREE.Vector3;
  /** Пересечение луча с замороженной плоскостью в момент захвата. */
  grab: THREE.Vector3;
  frozen: FrozenProjection;
  phase: 'active' | 'frozen';
  freezeReason: DragFreezeReason | null;
  /** Последнее принятое положение и соответствующая ему точка экрана. */
  last: THREE.Vector3;
  lastX: number;
  lastY: number;
  moved: boolean;
}

const EMPTY_FIGURE: RenderFigure = { points: [], segments: [], faces: [], circles: [], bodies: [] };

export class Viewport {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly labelRenderer: CSS2DRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera: THREE.PerspectiveCamera;
  private readonly controls: OrbitControls;

  private readonly gridGroup = new THREE.Group();
  private readonly axesGroup = new THREE.Group();
  private readonly facesGroup = new THREE.Group();
  private readonly bodiesGroup = new THREE.Group();
  private readonly edgesGroup = new THREE.Group();
  private readonly segmentSelectionGroup = new THREE.Group();
  /** Подсветка того, над чем сейчас курсор: отдельно от выбора в инспекторе. */
  private readonly segmentHoverGroup = new THREE.Group();
  private readonly faceHoverGroup = new THREE.Group();
  private readonly verticesGroup = new THREE.Group();
  private readonly labelsGroup = new THREE.Group();
  private readonly cuesGroup = new THREE.Group();
  private readonly markersGroup = new THREE.Group();
  private readonly previewGroup = new THREE.Group();
  private readonly pickGroup = new THREE.Group();
  private readonly foldGroup = new THREE.Group();

  private readonly lineMaterials = new Set<LineMaterial>();

  private readonly raycaster = new THREE.Raycaster();
  private readonly pointer = new THREE.Vector2();
  private pointerDown: GestureSession<null> | null = null;

  private previewEnabled = false;
  private previewAnchor: string | null = null;
  /** Ключ показанного призрака — чтобы не пересобирать его на каждый кадр движения мыши. */
  private previewKey: string | null = null;

  private dragEnabled = false;
  private dragAxis: DragAxis = 'plane';
  private draggable = new Map<string, DragConstraint>();
  private drag: DragSession | null = null;
  private dragStatus: DragFreezeReason | null = null;
  /**
   * Последним работали пальцем или пером. Именно последним, а не «устройство такое»:
   * к доске подключают и мышь, и media query о смене в середине урока не скажет.
   */
  private coarse = false;
  /** Кадр камеры, отложенный до конца жеста. */
  private pendingRefit = false;

  private figure: RenderFigure = EMPTY_FIGURE;
  private flags: ViewportFlags = {
    labels: true,
    axes: true,
    grid: true,
    faces: true,
    coords: false,
    dashed: true,
  };
  /** Сплошная и штриховая копии каждой линии: переключается видимость, а не материал. */
  private readonly lines: {
    segment: RenderSegment;
    from: Vec;
    to: Vec;
    solid: LineSegments2;
    dashed: LineSegments2;
    arrow: THREE.Mesh<THREE.ConeGeometry, THREE.MeshStandardMaterial> | null;
  }[] = [];
  /** Стороны многоугольников решения разделяются на видимые и закрытые части. */
  private readonly cueLines: { from: Vec; to: Vec; solid: LineSegments2; dashed: LineSegments2 }[] = [];
  /**
   * Очерк круглых тел. Он зависит от того, откуда смотрят, поэтому пересчитывается
   * вместе со штриховкой, а не собирается один раз с фигурой.
   */
  private readonly bodyOutlines: {
    body: RenderBody;
    solid: LineSegments2;
    dashed: LineSegments2;
  }[] = [];

  /** Окружности граней: ломаная целиком либо сплошная, либо штриховая. */
  private readonly circleLines: {
    faceKey: string;
    spans: [Vec, Vec][];
    solid: LineSegments2;
    dashed: LineSegments2;
  }[] = [];
  /** Откуда смотрели, когда последний раз считали видимость рёбер. */
  private dashedFrom: THREE.Vector3 | null = null;
  private selectedIds: string[] = [];
  private selectedSegmentId: string | null = null;
  private hoveredId: string | null = null;
  /** Отрезок и грань под курсором — не то же самое, что выбор в инспекторе. */
  private hoveredSegmentId: string | null = null;
  private hoveredFaceKey: string | null = null;
  /** Порядок разбора попаданий: что ближе к началу, то и выигрывает щелчок. */
  private pickOrder: readonly PickKind[] = ['point', 'segment', 'face', 'body'];
  private sceneRadius = 5;
  private sceneCentre = new THREE.Vector3();
  /** Клетка и масштаб, под которые построены сетка с осями. */
  private gridSpan = 0;
  private gridUnit = 1;
  /** Подписи точек живут между перестройками: пересоздавать DOM каждый кадр незачем. */
  private readonly pointLabels = new Map<string, CSS2DObject>();
  private originLabel: CSS2DObject | null = null;
  /** Раскладка DOM-подписей нужна после движения камеры или геометрии, но не каждый кадр. */
  private labelsDirty = true;
  /** Размер сцены на момент последней подгонки камеры. */
  private fittedRadius = 0;
  /** Буферы складывания: живут, пока фигура и её развёртка не сменились. */
  private fold: FoldBuffers | null = null;
  private foldLabels: CSS2DObject[] = [];

  private frameHandle = 0;
  private readonly resizeObserver: ResizeObserver;

  constructor(
    private readonly container: HTMLElement,
    private readonly callbacks: ViewportCallbacks,
  ) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setClearColor(PALETTE.background, 1);
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.touchAction = 'none';
    container.appendChild(this.renderer.domElement);

    this.labelRenderer = new CSS2DRenderer();
    this.labelRenderer.domElement.className = 'viewport-labels';
    container.appendChild(this.labelRenderer.domElement);

    this.camera = new THREE.PerspectiveCamera(42, 1, 0.05, 2000);
    this.camera.up.set(0, 0, 1); // в школьной системе координат вверх смотрит Oz
    this.camera.position.set(12, -16, 11);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.rotateSpeed = 0.75;
    this.controls.addEventListener('change', this.markLabelsDirty);

    this.scene.add(new THREE.HemisphereLight(0xffffff, 0xb8c4d4, 1.2));
    const keyLight = new THREE.DirectionalLight(0xffffff, 0.5);
    keyLight.position.set(1, -1.4, 2.2);
    this.scene.add(keyLight);
    this.scene.add(
      this.gridGroup,
      this.axesGroup,
      this.facesGroup,
      this.bodiesGroup,
      this.edgesGroup,
      this.faceHoverGroup,
      this.segmentSelectionGroup,
      this.segmentHoverGroup,
      this.verticesGroup,
      this.labelsGroup,
      this.cuesGroup,
      this.markersGroup,
      this.previewGroup,
      this.pickGroup,
      this.foldGroup,
    );

    this.renderer.domElement.addEventListener('pointerdown', this.handlePointerDown);
    this.renderer.domElement.addEventListener('pointerup', this.handlePointerUp);
    this.renderer.domElement.addEventListener('pointermove', this.handlePointerMove);
    this.renderer.domElement.addEventListener('pointerleave', this.handlePointerLeave);
    this.renderer.domElement.addEventListener('pointercancel', this.handlePointerCancel);
    this.renderer.domElement.addEventListener('lostpointercapture', this.handlePointerCancel);
    window.addEventListener('keydown', this.handleKeyDown);

    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(container);
    this.resize();
    this.animate();
  }

  dispose(): void {
    cancelAnimationFrame(this.frameHandle);
    this.resizeObserver.disconnect();
    this.renderer.domElement.removeEventListener('pointerdown', this.handlePointerDown);
    this.renderer.domElement.removeEventListener('pointerup', this.handlePointerUp);
    this.renderer.domElement.removeEventListener('pointermove', this.handlePointerMove);
    this.renderer.domElement.removeEventListener('pointerleave', this.handlePointerLeave);
    this.renderer.domElement.removeEventListener('pointercancel', this.handlePointerCancel);
    this.renderer.domElement.removeEventListener('lostpointercapture', this.handlePointerCancel);
    window.removeEventListener('keydown', this.handleKeyDown);
    this.controls.removeEventListener('change', this.markLabelsDirty);
    this.controls.dispose();
    for (const group of [
      this.gridGroup,
      this.axesGroup,
      this.facesGroup,
      this.bodiesGroup,
      this.edgesGroup,
      this.faceHoverGroup,
      this.segmentSelectionGroup,
      this.segmentHoverGroup,
      this.verticesGroup,
      this.labelsGroup,
      this.cuesGroup,
      this.markersGroup,
      this.previewGroup,
      this.pickGroup,
    ]) {
      this.clear(group);
    }
    this.pointLabels.clear();
    this.renderer.dispose();
    this.renderer.domElement.remove();
    this.labelRenderer.domElement.remove();
  }

  // ───────────────────────────── публичный API ─────────────────────────────

  setFigure(figure: RenderFigure, options: { refit: boolean }): void {
    this.figure = figure;
    this.updateBounds();
    this.rebuildGridAndAxes();
    this.rebuildFigure();
    // Сравниваем с размером, под который камера подбиралась в прошлый раз: пока
    // правки координат мелкие, кадр не дёргается, а если фигура выросла или
    // сжалась заметно — подбираем заново. Во время переноса — только после него.
    const decision = refitDecision({
      requested: options.refit,
      sceneRadius: this.sceneRadius,
      fittedRadius: this.fittedRadius,
      dragging: this.drag !== null,
    });
    if (decision === 'no') return;
    if (decision === 'later') {
      this.pendingRefit = true;
      return;
    }
    this.resetView();
  }

  setCues(cues: readonly Cue[]): void {
    this.clear(this.cuesGroup);
    this.cueLines.length = 0;
    for (const cue of cues) this.addCue(cue);
    this.dashedFrom = null;
    this.applyDashed();
  }

  setSelection(pointIds: readonly string[]): void {
    this.selectedIds = [...pointIds];
    this.rebuildMarkers();
  }

  /** Выбранный в инспекторе отрезок получает заметный ореол поверх фигуры. */
  setSelectedSegment(id: string | null): void {
    if (this.selectedSegmentId === id) return;
    this.selectedSegmentId = id;
    this.rebuildSegmentSelection();
    // Ореол наведения гасится на том же отрезке, что теперь выбран: обе подсветки
    // на одной линии только мешали бы друг другу.
    this.rebuildSegmentHover();
  }

  /**
   * Какие объекты перехватывают щелчок раньше остальных.
   * Когда точку ставят по грани, невидимый цилиндр ребра не должен съедать клик у края грани.
   */
  setPickOrder(order: readonly PickKind[]): void {
    this.pickOrder = [...order];
  }

  /** Включено ли перетаскивание точек. В остальных режимах зажатие на точке вращает камеру. */
  setDragEnabled(enabled: boolean): void {
    if (this.dragEnabled === enabled) return;
    this.dragEnabled = enabled;
    if (!enabled) this.cancelDrag();
    this.rebuildMarkers();
  }

  /** Какие точки можно двигать и по какой поверхности каждая едет. */
  setDraggable(constraints: ReadonlyMap<string, DragConstraint>): void {
    this.draggable = new Map(constraints);
    if (this.drag && !this.draggable.has(this.drag.id)) this.cancelDrag();
    this.rebuildMarkers();
  }

  /**
   * Куда ведёт перенос свободной точки: по горизонтали или по высоте.
   * Задаётся кнопкой на экране, чтобы работать без клавиатуры; Shift на время меняет
   * выбор на противоположный — привычная мышиная скоропись.
   */
  setDragAxis(axis: DragAxis): void {
    this.dragAxis = axis;
  }

  /** Показывать ли под курсором, где появится точка или отрезок. */
  setPreviewEnabled(enabled: boolean): void {
    if (this.previewEnabled === enabled) return;
    this.previewEnabled = enabled;
    if (!enabled) this.showPreview(null);
  }

  /** От какой точки тянется будущий отрезок; null — отрезок ещё не начат. */
  setPreviewAnchor(id: string | null): void {
    if (this.previewAnchor === id) return;
    this.previewAnchor = id;
    this.previewKey = null;
  }

  setFlags(flags: Partial<ViewportFlags>): void {
    const showedCoords = this.flags.coords;
    const showedFaces = this.flags.faces;
    this.flags = { ...this.flags, ...flags };
    this.gridGroup.visible = this.flags.grid;
    this.axesGroup.visible = this.flags.axes;
    this.facesGroup.visible = this.flags.faces;
    this.labelsGroup.visible = this.flags.labels;
    if (showedCoords !== this.flags.coords) this.syncPointLabels();
    this.labelsDirty = true;
    // Скрытая поверхность не должна оставаться активной областью щелчка. Заодно
    // убираем призрак точки, рассчитанный по грани до выключения её показа.
    if (showedFaces && !this.flags.faces) this.showPreview(null);
    this.applyDashed();
  }

  resetView(): void {
    const radius = Math.max(this.sceneRadius, 1);
    this.camera.near = Math.max(0.02, radius / 200);
    this.camera.far = radius * 60;
    this.camera.updateProjectionMatrix();
    this.fittedRadius = this.sceneRadius;
    this.setStandardView('iso');
  }

  /** Расстояние, при котором фигура целиком помещается в кадр с небольшим полем. */
  private fitDistance(): number {
    const radius = Math.max(this.sceneRadius, 1) * 1.25;
    const vertical = THREE.MathUtils.degToRad(this.camera.fov) / 2;
    const horizontal = Math.atan(Math.tan(vertical) * Math.max(this.camera.aspect, 0.2));
    return Math.max(radius / Math.sin(vertical), radius / Math.sin(horizontal));
  }

  /** Стандартные виды: изометрия, сверху, спереди, сбоку. */
  setStandardView(view: StandardView): void {
    const distance = this.fitDistance();
    const directions: Record<StandardView, THREE.Vector3> = {
      iso: new THREE.Vector3(0.95, -1.35, 0.85).normalize(),
      top: new THREE.Vector3(0.0001, -0.0001, 1),
      front: new THREE.Vector3(0, -1, 0.0001),
      side: new THREE.Vector3(1, 0.0001, 0.0001),
    };
    this.camera.position.copy(this.sceneCentre).addScaledVector(directions[view], distance);
    this.controls.target.copy(this.sceneCentre);
    this.controls.update();
  }

  // ────────────────────────────── построение ──────────────────────────────

  private updateBounds(): void {
    const box = new THREE.Box3();
    for (const p of this.figure.points) box.expandByPoint(new THREE.Vector3(...p.xyz));
    // Круглое тело в кадр входит целиком, а не одной своей осью: у сцены с единственным
    // шаром иначе не было бы размера вовсе, и камера встала бы вплотную к его центру.
    for (const body of this.figure.bodies) {
      for (const at of solidExtent(body.solid)) box.expandByPoint(new THREE.Vector3(...at));
    }
    if (box.isEmpty()) box.set(new THREE.Vector3(0, 0, 0), new THREE.Vector3(4, 4, 4));
    box.expandByPoint(new THREE.Vector3(0, 0, 0));
    this.sceneCentre = box.getCenter(new THREE.Vector3());
    this.sceneRadius = Math.max(box.getSize(new THREE.Vector3()).length() / 2, 1);
  }

  /** Характерный размер сцены — от него зависят толщина, размер стрелок и подписей. */
  private get unit(): number {
    return this.sceneRadius;
  }

  private rebuildGridAndAxes(): void {
    const box = new THREE.Box3();
    for (const p of this.figure.points) box.expandByPoint(new THREE.Vector3(...p.xyz));
    box.expandByPoint(new THREE.Vector3(0, 0, 0));
    const size = box.getSize(new THREE.Vector3());
    const span = Math.max(4, Math.ceil(Math.max(size.x, size.y)) + 2);

    // При перетаскивании точки границы сцены дышат каждый кадр, а сетка со штрихами
    // и стрелками стоит дороже всего остального вместе взятого. Перестраиваем её,
    // только когда клетка сменилась или масштаб уехал заметно.
    if (this.gridSpan === span && Math.abs(this.unit / this.gridUnit - 1) < 0.02) return;
    this.gridSpan = span;
    this.gridUnit = this.unit;

    this.clear(this.gridGroup);
    this.clear(this.axesGroup);
    this.originLabel = null;

    const grid = new THREE.GridHelper(span * 2, span * 2, PALETTE.grid, PALETTE.grid);
    grid.rotation.x = Math.PI / 2;
    const gridMaterial = grid.material as THREE.LineBasicMaterial;
    gridMaterial.transparent = true;
    gridMaterial.opacity = 0.55;
    this.gridGroup.add(grid);

    const axisLength = span + 1;
    const axes: { dir: THREE.Vector3; color: number; label: string; tick: THREE.Vector3 }[] = [
      { dir: new THREE.Vector3(1, 0, 0), color: PALETTE.axisX, label: 'x', tick: new THREE.Vector3(0, 0, 1) },
      { dir: new THREE.Vector3(0, 1, 0), color: PALETTE.axisY, label: 'y', tick: new THREE.Vector3(0, 0, 1) },
      { dir: new THREE.Vector3(0, 0, 1), color: PALETTE.axisZ, label: 'z', tick: new THREE.Vector3(1, 0, 0) },
    ];

    for (const axis of axes) {
      const end = axis.dir.clone().multiplyScalar(axisLength);
      const start = axis.dir.clone().multiplyScalar(-axisLength * 0.22);
      this.axesGroup.add(this.fatLine([start, end], axis.color, 1.7));
      this.axesGroup.add(this.arrowHead(end, axis.dir, axis.color, this.unit * 0.07));
      const label = this.label(axis.label, end.clone().addScaledVector(axis.dir, this.unit * 0.1), 'axis');
      label.element.dataset.axisLabel = axis.label;
      this.axesGroup.add(label);

      // Единичные штрихи одной геометрией — чтобы масштаб был виден, но сцена осталась лёгкой.
      const ticks: number[] = [];
      const half = this.unit * 0.02;
      for (let k = 1; k <= axisLength; k += 1) {
        const at = axis.dir.clone().multiplyScalar(k);
        const from = at.clone().addScaledVector(axis.tick, -half);
        const to = at.clone().addScaledVector(axis.tick, half);
        ticks.push(from.x, from.y, from.z, to.x, to.y, to.z);
      }
      const tickGeometry = new THREE.BufferGeometry();
      tickGeometry.setAttribute('position', new THREE.Float32BufferAttribute(ticks, 3));
      this.axesGroup.add(new THREE.LineSegments(tickGeometry, new THREE.LineBasicMaterial({ color: axis.color })));
    }

    this.originLabel = this.label(
      'O',
      new THREE.Vector3(-this.unit * 0.075, -this.unit * 0.075, -this.unit * 0.04),
      'axis',
    );
    this.originLabel.element.dataset.axisLabel = 'O';
    this.axesGroup.add(this.originLabel);
    this.axesGroup.visible = this.flags.axes;
    this.gridGroup.visible = this.flags.grid;
  }

  private rebuildFigure(): void {
    this.clear(this.facesGroup);
    this.clear(this.edgesGroup);
    this.clear(this.verticesGroup);
    this.clear(this.pickGroup);

    for (const face of this.figure.faces) {
      if (face.corners.length < 3) continue;
      const geometry = fanGeometry(face.corners);
      const material = new THREE.MeshStandardMaterial({
        color: PALETTE.face,
        transparent: true,
        opacity: 0.2,
        side: THREE.DoubleSide,
        roughness: 0.9,
        metalness: 0,
        depthWrite: false,
      });
      this.facesGroup.add(new THREE.Mesh(geometry, material));

      // Двусторонний намеренно: обход вершин у граней шаблона не выдержан в одну сторону,
      // и односторонний материал делал часть граней невидимой для луча — щелчок по ним
      // не попадал никуда. Какая грань ближе, разбирается ниже, по расстоянию.
      const pickMesh = new THREE.Mesh(
        geometry.clone(),
        new THREE.MeshBasicMaterial({ visible: false, side: THREE.DoubleSide }),
      );
      pickMesh.userData = { kind: 'face', ids: face.ids, corners: face.corners };
      this.pickGroup.add(pickMesh);
    }

    this.lines.length = 0;
    for (const segment of this.figure.segments) {
      const from = new THREE.Vector3(...segment.a);
      const to = new THREE.Vector3(...segment.b);
      const isDrawn = segment.kind === 'drawn';
      const width = (isDrawn ? 4.4 : 2.4) * (segment.bold ? 1.85 : 1);

      // Вектор упирается в стрелку, поэтому линия не доходит до конца.
      const direction = to.clone().sub(from);
      const head = segment.arrow && direction.lengthSq() > 1e-12
        ? Math.min(this.unit * 0.075, direction.length() * 0.28)
        : 0;
      const tip = head > 0 ? to.clone().addScaledVector(direction.clone().normalize(), -head * 0.9) : to;
      const arrow = head > 0
        ? this.arrowHead(to, direction.clone().normalize(), segment.color, head)
        : null;
      if (arrow) this.edgesGroup.add(arrow);

      // Сплошная и штриховая копии строятся сразу, а переключается видимость:
      // `dashed` у материала — это define в шейдере, и менять его на каждом повороте
      // камеры значило бы пересобирать программу по нескольку раз за оборот.
      const solid = this.fatSegments([[from, tip]], segment.color, width);
      const dashed = this.fatSegments([[from, tip]], segment.color, width, true, false, 1.65);
      this.edgesGroup.add(solid);
      this.edgesGroup.add(dashed);
      this.lines.push({ segment, from: toTriple(from), to: toTriple(tip), solid, dashed, arrow });

      // Продолжение рисуется пунктиром за обоими концами — так его и проводят на доске,
      // чтобы найти пересечение за пределами фигуры. По пунктиру можно щёлкать: пикер
      // растягивается на ту же длину.
      const span = segment.extend ? this.extensionSpan(from, to) : 0;
      if (span > 0) {
        const step = to.clone().sub(from).normalize().multiplyScalar(span);
        const tail = from.clone().sub(step);
        const beyond = to.clone().add(step);
        this.edgesGroup.add(this.fatLine([tail, from], segment.color, 2, true));
        this.edgesGroup.add(this.fatLine([to, beyond], segment.color, 2, true));
        this.pickGroup.add(this.segmentPicker(tail, beyond, segment));
      } else {
        this.pickGroup.add(this.segmentPicker(from, to, segment));
      }
    }

    this.clear(this.bodiesGroup);
    this.bodyOutlines.length = 0;
    for (const body of this.figure.bodies) {
      const mesh = solidMesh(body.solid);
      if (mesh) {
        this.bodiesGroup.add(mesh);
        // Отдельный невидимый меш для луча: у видимого выключена запись глубины и
        // включена прозрачность, а пикеру нужна только форма.
        const picker = solidPickerMesh(body.solid);
        if (!picker) continue;
        picker.userData = { kind: 'body', id: body.id };
        this.pickGroup.add(picker);
      }
      // Очерк — основания плюс образующие силуэта — рисуется линиями поверх поверхности:
      // именно он читается как чертёж, а полупрозрачный меш только даёт телу объём.
      // Сами куски назначает `applyDashed`, когда известно, откуда смотрят.
      const width = 3.4 * (body.bold ? 1.85 : 1);
      const solid = this.fatSegments([], body.color, width);
      const dashed = this.fatSegments([], body.color, width, true, false, 1.2);
      this.bodiesGroup.add(solid);
      this.bodiesGroup.add(dashed);
      this.bodyOutlines.push({ body, solid, dashed });
    }

    this.circleLines.length = 0;
    for (const circle of this.figure.circles) {
      const path = circlePath(circle.center, circle.normal, circle.radius);
      if (path.length < 3) continue;
      const spans = pathSpans(path);
      const width = 3.4 * (circle.bold ? 1.85 : 1);
      const toPair = ([from, to]: readonly [Vec, Vec]) =>
        [new THREE.Vector3(...from), new THREE.Vector3(...to)] as const;
      const solid = this.fatSegments(spans.map(toPair), circle.color, width);
      const dashed = this.fatSegments(spans.map(toPair), circle.color, width, true, false, 1.2);
      this.edgesGroup.add(solid);
      this.edgesGroup.add(dashed);
      this.circleLines.push({ faceKey: faceKey(circle.faceIds), spans, solid, dashed });
    }

    const vertexRadius = Math.max(this.unit * 0.017, 0.02);
    for (const point of this.figure.points) {
      const position = new THREE.Vector3(...point.xyz);
      const isVertex = point.role === 'vertex';
      const geometry = new THREE.SphereGeometry(isVertex ? vertexRadius : vertexRadius * 0.9, 18, 12);
      const material = new THREE.MeshStandardMaterial({
        color: isVertex ? PALETTE.vertex : PALETTE.aux,
        roughness: 0.5,
      });
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.copy(position);
      this.verticesGroup.add(mesh);

      const picker = new THREE.Mesh(
        new THREE.SphereGeometry(vertexRadius * 2.8, 10, 8),
        new THREE.MeshBasicMaterial({ visible: false }),
      );
      picker.position.copy(position);
      picker.userData = { kind: 'point', id: point.id };
      this.pickGroup.add(picker);
    }

    this.syncPointLabels();
    this.labelsGroup.visible = this.flags.labels;
    this.facesGroup.visible = this.flags.faces;
    this.dashedFrom = null;
    this.applyDashed();
    this.rebuildMarkers();
    this.rebuildSegmentSelection();
    this.rebuildSegmentHover();
    this.rebuildFaceHover();
  }

  private rebuildSegmentSelection(): void {
    this.clear(this.segmentSelectionGroup);
    if (!this.selectedSegmentId) return;
    const segment = this.figure.segments.find((candidate) => candidate.id === this.selectedSegmentId);
    if (!segment) return;
    const from = new THREE.Vector3(...segment.a);
    const to = new THREE.Vector3(...segment.b);
    if (from.distanceToSquared(to) < 1e-12) return;
    const halo = this.fatLine([from, to], PALETTE.selection, segment.bold ? 8 : 6.5, false, true);
    halo.material.opacity = 0.36;
    halo.material.transparent = true;
    this.segmentSelectionGroup.add(halo);
  }

  /**
   * Ореол под курсором на отрезке — отдельный от выбора в инспекторе и тоньше его,
   * чтобы «наведено» и «выбрано» не читались одинаково, если совпали на одном отрезке.
   */
  private rebuildSegmentHover(): void {
    this.clear(this.segmentHoverGroup);
    if (!this.hoveredSegmentId || this.hoveredSegmentId === this.selectedSegmentId) return;
    const segment = this.figure.segments.find((candidate) => candidate.id === this.hoveredSegmentId);
    if (!segment) return;
    const from = new THREE.Vector3(...segment.a);
    const to = new THREE.Vector3(...segment.b);
    if (from.distanceToSquared(to) < 1e-12) return;
    const halo = this.fatLine([from, to], PALETTE.hover, segment.bold ? 6 : 5, false, true);
    halo.material.opacity = 0.4;
    halo.material.transparent = true;
    this.segmentHoverGroup.add(halo);
  }

  /**
   * Заливка грани под курсором. Обычная заливка (`PALETTE.face` при 20% непрозрачности)
   * сама почти сливается с фоном сцены — наведение без этого никак не было видно.
   */
  private rebuildFaceHover(): void {
    this.clear(this.faceHoverGroup);
    if (!this.hoveredFaceKey) return;
    const face = this.figure.faces.find((candidate) => faceKey(candidate.ids) === this.hoveredFaceKey);
    if (!face || face.corners.length < 3) return;
    const mesh = new THREE.Mesh(
      fanGeometry(face.corners),
      new THREE.MeshBasicMaterial({
        color: PALETTE.hover,
        transparent: true,
        opacity: 0.3,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    this.faceHoverGroup.add(mesh);
  }

  /**
   * Что закрыто телом, а что видно. Правило общее с выносным чертежом
   * (`geometry/visible.ts`), поэтому ребро, штриховое на чертеже, не окажется
   * сплошным в сцене рядом с ним.
   *
   * Пересчитывается только когда камера действительно сдвинулась: рёбрам хватает
   * обращённости граней, а произвольные линии режутся по границам заслонения.
   */
  private applyDashed(): void {
    if (
      this.lines.length === 0
      && this.cueLines.length === 0
      && this.circleLines.length === 0
      && this.bodyOutlines.length === 0
    ) return;

    if (!this.flags.dashed) {
      for (const line of this.lines) {
        this.setLineSegments(line.solid, [[line.from, line.to]]);
        line.dashed.visible = false;
        if (line.arrow) line.arrow.material.opacity = 1;
      }
      for (const line of this.cueLines) {
        this.setLineSegments(line.solid, [[line.from, line.to]]);
        line.dashed.visible = false;
      }
      for (const circle of this.circleLines) {
        this.setLineSegments(circle.solid, circle.spans);
        circle.dashed.visible = false;
      }
      // Очерк тела зависит от камеры и без штриховки: пунктира не будет, но сам он
      // обязан стоять на месте, поэтому считается тем же кодом.
      this.updateBodyOutlines(false);
      this.dashedFrom = null;
      return;
    }

    const eyeAt = this.camera.position;
    if (this.dashedFrom && this.dashedFrom.distanceToSquared(eyeAt) < (this.unit * 1e-3) ** 2) return;
    this.dashedFrom = eyeAt.clone();

    const faces = this.figure.faces.map((face) => ({ ids: face.ids, corners: face.corners as Vec[] }));
    const centre = centroid(this.figure.points.filter((p) => p.role === 'vertex').map((p) => p.xyz as Vec));
    const eye: Eye = { kind: 'point', at: [eyeAt.x, eyeAt.y, eyeAt.z] };
    const solids = this.figure.bodies.map((body) => body.solid);
    const scene: Occluders = { faces, centre, solids };
    const front = frontFaces(faces, centre, eye);
    const visible = visibleEdgeKeys(faces, front);

    for (const line of this.lines) {
      const { segment } = line;
      // Ребро самого многогранника решается обращённостью его граней, но круглое тело
      // рядом может закрыть и его — тогда ребро режется общим правилом, как построение.
      if (segment.kind === 'edge' && solids.length === 0) {
        const shown = faces.length === 0 || visible.has(edgeKey(segment.aId, segment.bId));
        this.setLineSegments(line.solid, shown ? [[line.from, line.to]] : []);
        this.setLineSegments(line.dashed, shown ? [] : [[line.from, line.to]]);
      } else {
        const spans = splitByVisibility(scene, eye, line.from, line.to);
        this.setLineSegments(
          line.solid,
          spans.filter((span) => !span.hidden).map((span) => [span.from, span.to]),
        );
        this.setLineSegments(
          line.dashed,
          spans.filter((span) => span.hidden).map((span) => [span.from, span.to]),
        );
      }
      if (line.arrow) line.arrow.material.opacity = occluded(scene, eye, segment.b) ? 0.45 : 1;
    }

    for (const line of this.cueLines) {
      const spans = splitByVisibility(scene, eye, line.from, line.to);
      this.setLineSegments(
        line.solid,
        spans.filter((span) => !span.hidden).map((span) => [span.from, span.to]),
      );
      this.setLineSegments(
        line.dashed,
        spans.filter((span) => span.hidden).map((span) => [span.from, span.to]),
      );
    }

    // Окружность целиком лежит в плоскости своей грани, а у выпуклого тела обращённая
    // грань видна вся: значит и окружность либо вся видна, либо вся закрыта.
    const frontKeys = new Set(faces.filter((_, index) => front[index]).map((face) => faceKey(face.ids)));
    for (const circle of this.circleLines) {
      const shown = (faces.length === 0 || frontKeys.has(circle.faceKey))
        && !solids.some((solid) => occludedBySolid(solid, eye, circle.spans[0][0]));
      this.setLineSegments(circle.solid, shown ? circle.spans : []);
      this.setLineSegments(circle.dashed, shown ? [] : circle.spans);
    }

    this.updateBodyOutlines(true);
  }

  /**
   * Очерк круглых тел под текущую камеру.
   *
   * Образующие силуэта — это край тела, они видны всегда. Окружности оснований телом
   * закрыты наполовину, и разделить их аналитически нечем: граница проходит там, где
   * окружность касается силуэта. Поэтому окружность идёт ломаной, и каждый её кусок
   * спрашивает общее правило видимости — то же самое, что режет произвольный отрезок.
   */
  private updateBodyOutlines(dashed: boolean): void {
    if (this.bodyOutlines.length === 0) return;
    const eyeAt = this.camera.position;
    const eye: Eye = { kind: 'point', at: [eyeAt.x, eyeAt.y, eyeAt.z] };
    const faces = this.figure.faces.map((face) => ({ ids: face.ids, corners: face.corners as Vec[] }));
    const centre = centroid(this.figure.points.filter((p) => p.role === 'vertex').map((p) => p.xyz as Vec));
    const solids = this.figure.bodies.map((body) => body.solid);

    for (const outline of this.bodyOutlines) {
      const own = outline.body.solid;
      const others = solids.filter((solid) => solid !== own);
      const scene: Occluders = { faces, centre, solids: others };
      const visible: [Vec, Vec][] = [];
      const covered: [Vec, Vec][] = [];

      const silhouette = solidSilhouette(own, eye);
      for (const [from, to] of silhouette.segments) visible.push([from, to]);

      for (const circle of [...solidCircles(own), ...silhouette.circles]) {
        const path = circlePath(circle.center, circle.normal, circle.radius);
        for (const [from, to] of pathSpans(path)) {
          const middle = arcMidpoint(circle.center, circle.radius, from, to);
          const hidden = occludedBySolid(own, eye, middle) || occluded(scene, eye, middle);
          (hidden ? covered : visible).push([from, to]);
        }
      }

      this.setLineSegments(outline.solid, dashed ? visible : [...visible, ...covered]);
      this.setLineSegments(outline.dashed, dashed ? covered : []);
    }
  }

  /**
   * Подписи точек обновляются на месте: элемент подписи — это DOM, и пересоздавать
   * его на каждый кадр перетаскивания дороже, чем подвинуть.
   */
  private syncPointLabels(): void {
    const alive = new Set<string>();
    for (const point of this.figure.points) {
      alive.add(point.id);
      const at = new THREE.Vector3(...point.xyz);
      const offset = at.clone().sub(this.sceneCentre);
      if (offset.lengthSq() < 1e-9) offset.set(0, 0, 1);
      at.addScaledVector(offset.normalize(), this.unit * 0.06);

      const variant = point.role === 'vertex' ? 'vertex' : 'aux';
      const existing = this.pointLabels.get(point.id) ?? this.createPointLabel(point.id);
      existing.position.copy(at);
      const className = `scene-label scene-label--${variant}`;
      if (existing.element.className !== className) existing.element.className = className;

      const [nameNode, coordsNode] = existing.element.children as unknown as HTMLElement[];
      if (nameNode.textContent !== point.name) nameNode.textContent = point.name;
      const coords = this.flags.coords ? point.coords : '';
      if (coordsNode.textContent !== coords) coordsNode.textContent = coords;
      coordsNode.hidden = coords === '';
    }

    const originOccupied = this.figure.points.some(
      (point) => Math.abs(point.xyz[0]) < 1e-9 && Math.abs(point.xyz[1]) < 1e-9 && Math.abs(point.xyz[2]) < 1e-9,
    );
    if (this.originLabel) this.originLabel.element.dataset.suppressed = String(originOccupied);

    for (const [id, label] of this.pointLabels) {
      if (alive.has(id)) continue;
      this.labelsGroup.remove(label);
      label.element.remove();
      this.pointLabels.delete(id);
    }
    this.labelsDirty = true;
  }

  /** Подпись точки состоит из имени и координат — второе показывается по переключателю. */
  private createPointLabel(id: string): CSS2DObject {
    const element = document.createElement('div');
    element.dataset.pointLabel = id;
    const name = document.createElement('span');
    name.className = 'scene-label__name';
    const coords = document.createElement('span');
    coords.className = 'scene-label__coords';
    coords.hidden = true;
    element.append(name, coords);

    const object = new CSS2DObject(element);
    object.center.set(0.5, 0.5);
    this.pointLabels.set(id, object);
    this.labelsGroup.add(object);
    return object;
  }

  /**
   * Показать фигуру в промежуточном состоянии между собой и своей развёрткой.
   * `null` — вернуться к обычному виду.
   *
   * Путь намеренно отдельный и тощий. Обычная сборка фигуры на каждый вызов создаёт
   * заново меш и материал на грань, невидимый пикер на грань, по два толстых отрезка
   * на ребро и сферу на точку — шестьдесят раз в секунду этого не выдержит ни один
   * школьный ноутбук. Складыванию столько и не нужно: две геометрии на всю фигуру,
   * координаты которых переписываются на месте, и подписи, которые только двигаются.
   */
  setFold(state: FoldState | null): void {
    if (!state || state.t <= 0) {
      if (this.fold) this.clearFold();
      return;
    }

    if (this.fold?.unfolding !== state.unfolding || this.fold?.surface !== state.surface) {
      this.buildFold(state);
    }
    this.updateFold(state.t);

    // Пока фигура раскрыта, показывается преобразованная копия, а не сама модель:
    // щёлкать и тащить не по чему, и подсветка шага решения к ней не относится.
    // The hinge animation belongs to polyhedron faces. Round solids have their own net
    // beside it and stay in place as spatial context instead of disappearing mid-fold.
    for (const group of [this.facesGroup, this.edgesGroup, this.faceHoverGroup, this.segmentSelectionGroup, this.segmentHoverGroup, this.verticesGroup, this.labelsGroup, this.cuesGroup, this.markersGroup, this.previewGroup]) {
      group.visible = false;
    }
    this.pickGroup.visible = false;
  }

  private clearFold(): void {
    this.clear(this.foldGroup);
    for (const label of this.foldLabels) this.foldGroup.remove(label);
    this.foldLabels = [];
    this.fold = null;
    this.foldGroup.visible = false;

    this.facesGroup.visible = this.flags.faces;
    this.bodiesGroup.visible = true;
    this.labelsGroup.visible = this.flags.labels;
    for (const group of [this.edgesGroup, this.faceHoverGroup, this.segmentSelectionGroup, this.segmentHoverGroup, this.verticesGroup, this.cuesGroup, this.markersGroup, this.previewGroup]) {
      group.visible = true;
    }
    this.pickGroup.visible = true;
  }

  /** Геометрия под складывание: буферы выделяются один раз на фигуру. */
  private buildFold(state: FoldState): void {
    this.clearFold();
    const { unfolding, surface } = state;

    // Грани веером: у каждой n вершин дают n − 2 треугольника, и все они лежат подряд,
    // поэтому одну грань можно двигать, зная только её отрезок в общем буфере.
    const spans: FoldSpan[] = [];
    let vertices = 0;
    const indices: number[] = [];
    for (const [index, face] of unfolding.faces.entries()) {
      const count = face.flat.length;
      spans.push({ face: index, start: vertices, count });
      for (let i = 1; i + 1 < count; i += 1) {
        indices.push(vertices, vertices + i, vertices + i + 1);
      }
      vertices += count;
    }

    const positions = new Float32Array(vertices * 3);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setIndex(indices);
    const mesh = new THREE.Mesh(
      geometry,
      new THREE.MeshStandardMaterial({
        color: PALETTE.face,
        transparent: true,
        opacity: 0.35,
        side: THREE.DoubleSide,
        roughness: 0.9,
        metalness: 0,
      }),
    );
    mesh.frustumCulled = false;

    // Рёбра каждой грани — своими парами. Общее ребро двух граней рисуется дважды,
    // но они совпадают при любом раскрытии, так что видно одну линию.
    const edgePairs: { face: number; a: number; b: number }[] = [];
    for (const [index, face] of unfolding.faces.entries()) {
      for (let i = 0; i < face.flat.length; i += 1) {
        edgePairs.push({ face: index, a: i, b: (i + 1) % face.flat.length });
      }
    }
    const edgePositions = new Float32Array(edgePairs.length * 6);
    const edgeGeometry = new THREE.BufferGeometry();
    edgeGeometry.setAttribute('position', new THREE.BufferAttribute(edgePositions, 3));
    const edges = new THREE.LineSegments(
      edgeGeometry,
      new THREE.LineBasicMaterial({ color: PALETTE.edge }),
    );
    edges.frustumCulled = false;

    const drawnPositions = new Float32Array(surface.segments.length * 6);
    const drawnGeometry = new THREE.BufferGeometry();
    drawnGeometry.setAttribute('position', new THREE.BufferAttribute(drawnPositions, 3));
    const drawn = new THREE.LineSegments(
      drawnGeometry,
      new THREE.LineBasicMaterial({ color: PALETTE.drawn }),
    );
    drawn.frustumCulled = false;

    // Окружность едет вместе со своей гранью: кольцо считается один раз в координатах
    // развёртки, а складывание переносит его точки тем же движением, что и грань.
    const rings = surface.circles.map((circle) => ({ circle, ring: surfaceCircleRing(circle) }));
    const ringPositions = new Float32Array(rings.reduce((total, item) => total + item.ring.length * 6, 0));
    const ringGeometry = new THREE.BufferGeometry();
    ringGeometry.setAttribute('position', new THREE.BufferAttribute(ringPositions, 3));
    const circles = new THREE.LineSegments(
      ringGeometry,
      new THREE.LineBasicMaterial({ color: PALETTE.drawn }),
    );
    circles.frustumCulled = false;

    this.foldGroup.add(mesh, edges, drawn, circles);

    // Подпись на каждую пару «грань + точка»: при раскрытии вершина A видна трижды,
    // при складывании три буквы съезжаются в одну — этим движение и объясняет,
    // какая грань куда уходит.
    for (const mark of surface.marks) {
      const element = document.createElement('div');
      element.className = `scene-label scene-label--${mark.role}`;
      const name = document.createElement('span');
      name.className = 'scene-label__name';
      name.textContent = mark.name;
      element.append(name);
      const label = new CSS2DObject(element);
      label.center.set(0.5, 0.5);
      this.foldGroup.add(label);
      this.foldLabels.push(label);
    }

    // Камеру складывание не трогает: кадр остаётся таким, каким его выставили. Развёртка
    // ложится на место фигуры и потому из кадра не уезжает — за этим следит `unfold.ts`.
    this.fold = {
      unfolding,
      surface,
      spans,
      positions,
      edgePairs,
      edgePositions,
      drawnPositions,
      rings,
      ringPositions,
      mesh,
      edges,
      drawn,
      circles,
    };
    this.foldGroup.visible = true;
  }

  /** Пересчёт координат под новую степень раскрытия — без единого выделения памяти. */
  private updateFold(t: number): void {
    const fold = this.fold;
    if (!fold) return;
    const placements = foldTransforms(fold.unfolding, t);

    for (const span of fold.spans) {
      const face = fold.unfolding.faces[span.face];
      for (let i = 0; i < span.count; i += 1) {
        const [x, y, z] = placeAt(placements[span.face], face.flat[i]);
        const at = (span.start + i) * 3;
        fold.positions[at] = x;
        fold.positions[at + 1] = y;
        fold.positions[at + 2] = z;
      }
    }
    fold.mesh.geometry.attributes.position.needsUpdate = true;
    fold.mesh.geometry.computeVertexNormals();

    for (const [index, pair] of fold.edgePairs.entries()) {
      const face = fold.unfolding.faces[pair.face];
      const from = placeAt(placements[pair.face], face.flat[pair.a]);
      const to = placeAt(placements[pair.face], face.flat[pair.b]);
      fold.edgePositions.set(from, index * 6);
      fold.edgePositions.set(to, index * 6 + 3);
    }
    fold.edges.geometry.attributes.position.needsUpdate = true;

    for (const [index, segment] of fold.surface.segments.entries()) {
      fold.drawnPositions.set(placeAt(placements[segment.face], segment.a), index * 6);
      fold.drawnPositions.set(placeAt(placements[segment.face], segment.b), index * 6 + 3);
    }
    fold.drawn.geometry.attributes.position.needsUpdate = true;

    let ringAt = 0;
    for (const { circle, ring } of fold.rings) {
      for (let index = 0; index < ring.length; index += 1) {
        fold.ringPositions.set(placeAt(placements[circle.face], ring[index]), ringAt);
        fold.ringPositions.set(placeAt(placements[circle.face], ring[(index + 1) % ring.length]), ringAt + 3);
        ringAt += 6;
      }
    }
    fold.circles.geometry.attributes.position.needsUpdate = true;

    for (const [index, mark] of fold.surface.marks.entries()) {
      const label = this.foldLabels[index];
      if (!label) continue;
      const [x, y, z] = placeAt(placements[mark.face], mark.at);
      label.position.set(x, y, z);
      label.visible = this.flags.labels;
    }
  }

  private rebuildMarkers(): void {
    this.clear(this.markersGroup);
    const radius = Math.max(this.unit * 0.032, 0.035);
    const add = (id: string, color: number, opacity: number, order: number, scale = 1, matchTouchZone = false) => {
      const point = this.figure.points.find((p) => p.id === id);
      if (!point) return;
      const drawn = matchTouchZone
        ? Math.max(radius * scale, this.screenRadiusInWorld(new THREE.Vector3(...point.xyz), pickRadiusPx('touch')))
        : radius * scale;
      const mesh = new THREE.Mesh(
        new THREE.SphereGeometry(drawn, 20, 14),
        new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false }),
      );
      mesh.position.set(...point.xyz);
      // Ореол переноса — самый крупный: без явного порядка он перекрывал бы более
      // узкие ореолы выбора и наведения, поставленные позже в тот же кадр.
      mesh.renderOrder = order;
      this.markersGroup.add(mesh);
    };
    // На интерактивной доске курсора нет, поэтому в режиме переноса видно без наведения,
    // за какие точки вообще можно взяться. Под пальцем ореол дорисовывается до реальной
    // зоны попадания: обещать меньше, чем берётся, — значит учить целиться мимо.
    if (this.dragEnabled) {
      for (const id of this.draggable.keys()) add(id, PALETTE.draggable, 0.34, 1, 2.4, this.coarse);
    }
    for (const id of this.selectedIds) add(id, PALETTE.selection, 0.4, 2);
    if (this.hoveredId && !this.selectedIds.includes(this.hoveredId)) add(this.hoveredId, PALETTE.hover, 0.45, 3);
  }

  // ──────────────────────────────── подсказки ────────────────────────────────

  private addCue(cue: Cue): void {
    const color = PALETTE.cue[cue.color];
    switch (cue.kind) {
      case 'body': {
        const body = this.figure.bodies.find((candidate) => candidate.id === cue.id);
        if (!body) break;
        const mesh = solidMesh(body.solid);
        if (!mesh) break;
        mesh.material = new THREE.MeshBasicMaterial({
          color,
          transparent: true,
          opacity: 0.3,
          side: THREE.DoubleSide,
          depthTest: false,
          depthWrite: false,
        });
        mesh.renderOrder = 10;
        this.cuesGroup.add(mesh);
        break;
      }
      case 'point': {
        const at = toVector(cue.at);
        const mesh = new THREE.Mesh(
          new THREE.SphereGeometry(Math.max(this.unit * 0.024, 0.028), 20, 14),
          new THREE.MeshStandardMaterial({ color, roughness: 0.4, depthTest: false }),
        );
        mesh.position.copy(at);
        mesh.renderOrder = 11;
        this.cuesGroup.add(mesh);
        if (cue.label) this.cuesGroup.add(this.label(cue.label, at, 'cue', cue.color));
        break;
      }
      case 'circle': {
        // Круг сечения: та же ломаная, что и у окружности грани, но поверх всего —
        // это результат решения, и его не должно закрывать тело, которое он рассекает.
        const radius = Math.sqrt(Math.max(0, radToNumber(cue.radiusSq)));
        const path = circlePath(vApprox(cue.center), vApprox(cue.normal), radius);
        if (path.length >= 3) {
          const spans = pathSpans(path).map(([from, to]) =>
            [new THREE.Vector3(...from), new THREE.Vector3(...to)] as const);
          this.cuesGroup.add(this.fatSegments(spans, color, 3.6, false, true));
        }
        if (cue.label) this.cuesGroup.add(this.label(cue.label, toVector(cue.center), 'cue', cue.color));
        break;
      }
      case 'segment': {
        const from = toVector(cue.from);
        const to = toVector(cue.to);
        this.cuesGroup.add(this.fatLine([from, to], color, 3.6, cue.dashed, true));
        if (cue.label) {
          this.cuesGroup.add(this.label(cue.label, from.clone().add(to).multiplyScalar(0.5), 'cue', cue.color));
        }
        break;
      }
      case 'vector': {
        const from = toVector(cue.from);
        const to = toVector(cue.to);
        const direction = to.clone().sub(from);
        if (direction.lengthSq() < 1e-12) break;
        const head = Math.min(this.unit * 0.08, direction.length() * 0.3);
        const unit = direction.clone().normalize();
        this.cuesGroup.add(this.fatLine([from, to.clone().addScaledVector(unit, -head * 0.9)], color, 3.6, false, true));
        this.cuesGroup.add(this.arrowHead(to, unit, color, head, true));
        if (cue.label) {
          this.cuesGroup.add(this.label(cue.label, from.clone().addScaledVector(direction, 0.55), 'cue', cue.color));
        }
        break;
      }
      case 'line': {
        const through = toVector(cue.through);
        const direction = toVector(cue.direction);
        if (direction.lengthSq() < 1e-12) break;
        direction.normalize().multiplyScalar(this.sceneRadius * 2.2);
        this.cuesGroup.add(
          this.fatLine([through.clone().sub(direction), through.clone().add(direction)], color, 3, true, true),
        );
        if (cue.label) {
          this.cuesGroup.add(
            this.label(cue.label, through.clone().addScaledVector(direction, 0.5), 'cue', cue.color),
          );
        }
        break;
      }
      case 'plane': {
        const normal = toVector(cue.plane.normal).normalize();
        const origin = toVector(cue.plane.point);
        const centre = projectOnPlane(this.sceneCentre, origin, normal);
        const { u, w } = basisFor(normal);
        const size = this.sceneRadius * 1.3;
        const corners = [
          centre.clone().addScaledVector(u, size).addScaledVector(w, size),
          centre.clone().addScaledVector(u, -size).addScaledVector(w, size),
          centre.clone().addScaledVector(u, -size).addScaledVector(w, -size),
          centre.clone().addScaledVector(u, size).addScaledVector(w, -size),
        ];
        this.cuesGroup.add(
          new THREE.Mesh(
            fanGeometry(corners.map(toTriple)),
            new THREE.MeshBasicMaterial({
              color,
              transparent: true,
              opacity: 0.12,
              side: THREE.DoubleSide,
              depthWrite: false,
            }),
          ),
        );
        this.cuesGroup.add(this.fatLine([...corners, corners[0]], color, 1.6, true));
        if (cue.outline && cue.outline.length >= 3) {
          const outline = cue.outline.map(toVector);
          this.cuesGroup.add(this.fatLine([...outline, outline[0]], color, 3, false, true));
        }
        if (cue.label) this.cuesGroup.add(this.label(cue.label, corners[0], 'cue', cue.color));
        break;
      }
      case 'polygon': {
        const points = cue.points.map(toVector);
        if (points.length < 2) break;
        for (let index = 0; index < points.length; index += 1) {
          const from = points[index];
          const to = points[(index + 1) % points.length];
          const solid = this.fatSegments([[from, to]], color, 3.4, false, true);
          const dashed = this.fatSegments([[from, to]], color, 3.4, true, true, 1.65);
          this.cuesGroup.add(solid, dashed);
          this.cueLines.push({
            from: toTriple(from),
            to: toTriple(to),
            solid,
            dashed,
          });
        }
        if (cue.filled && points.length >= 3) {
          this.cuesGroup.add(
            new THREE.Mesh(
              fanGeometry(points.map(toTriple)),
              new THREE.MeshBasicMaterial({
                color,
                transparent: true,
                opacity: 0.22,
                side: THREE.DoubleSide,
                depthWrite: false,
              }),
            ),
          );
        }
        if (cue.label) {
          const centre = points
            .reduce((acc, p) => acc.add(p), new THREE.Vector3())
            .multiplyScalar(1 / points.length);
          this.cuesGroup.add(this.label(cue.label, centre, 'cue', cue.color));
        }
        break;
      }
      case 'angle':
        this.addAngleCue(cue, color);
        break;
      default:
        break;
    }
  }

  private addAngleCue(cue: Extract<Cue, { kind: 'angle' }>, color: number): void {
    const at = toVector(cue.at);
    const first = toVector(cue.toward1).sub(at);
    const second = toVector(cue.toward2).sub(at);
    if (first.lengthSq() < 1e-12 || second.lengthSq() < 1e-12) return;

    const radius = Math.min(first.length(), second.length(), this.sceneRadius) * 0.32;
    const d1 = first.clone().normalize();
    const d2 = second.clone().normalize();
    const cos = THREE.MathUtils.clamp(d1.dot(d2), -1, 1);
    const axis = new THREE.Vector3().crossVectors(d1, d2);
    if (axis.lengthSq() < 1e-14) return;
    axis.normalize();

    if (Math.abs(cos) < 1e-9) {
      // Прямой угол принято отмечать уголком, а не дугой.
      const size = radius * 0.75;
      const corner1 = at.clone().addScaledVector(d1, size);
      const corner2 = at.clone().addScaledVector(d2, size);
      const opposite = at.clone().addScaledVector(d1, size).addScaledVector(d2, size);
      this.cuesGroup.add(this.fatLine([corner1, opposite, corner2], color, 2.6, false, true));
      if (cue.label) this.cuesGroup.add(this.label(cue.label, opposite, 'cue', cue.color));
      return;
    }

    const angle = Math.acos(cos);
    const steps = 40;
    const arc: THREE.Vector3[] = [];
    for (let i = 0; i <= steps; i += 1) {
      const rotated = d1.clone().applyAxisAngle(axis, (angle * i) / steps);
      arc.push(at.clone().addScaledVector(rotated, radius));
    }
    this.cuesGroup.add(this.fatLine(arc, color, 2.8, false, true));

    const positions: number[] = [];
    for (let i = 0; i + 1 < arc.length; i += 1) {
      positions.push(at.x, at.y, at.z, arc[i].x, arc[i].y, arc[i].z, arc[i + 1].x, arc[i + 1].y, arc[i + 1].z);
    }
    const sector = new THREE.BufferGeometry();
    sector.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    sector.computeVertexNormals();
    this.cuesGroup.add(
      new THREE.Mesh(
        sector,
        new THREE.MeshBasicMaterial({
          color,
          transparent: true,
          opacity: 0.2,
          side: THREE.DoubleSide,
          depthWrite: false,
        }),
      ),
    );

    if (cue.label) {
      const middle = arc[Math.floor(arc.length / 2)];
      const outward = middle.clone().sub(at).normalize().multiplyScalar(radius * 0.5);
      this.cuesGroup.add(this.label(cue.label, middle.clone().add(outward), 'cue', cue.color));
    }
  }

  // ──────────────────────────── строительные блоки ────────────────────────────

  /**
   * Толстая линия. Подсказки решения рисуются поверх фигуры (onTop):
   * иначе вектор, совпадающий с уже построенным отрезком, тонет под ним.
   */
  private fatLine(
    points: THREE.Vector3[],
    color: number,
    width: number,
    dashed = false,
    onTop = false,
    dashScale = 1,
  ): Line2 {
    const geometry = new LineGeometry();
    geometry.setPositions(points.flatMap((p) => [p.x, p.y, p.z]));
    const material = new LineMaterial({
      color,
      linewidth: width,
      dashed,
      dashSize: this.unit * 0.055 * dashScale,
      gapSize: this.unit * 0.035 * dashScale,
      depthTest: !onTop,
    });
    material.resolution.set(this.width, this.height);
    const line = new Line2(geometry, material);
    if (dashed) line.computeLineDistances();
    if (onTop) line.renderOrder = 10;
    this.lineMaterials.add(material);
    return line;
  }

  /** Набор независимых толстых отрезков с одним материалом. */
  private fatSegments(
    spans: readonly (readonly [THREE.Vector3, THREE.Vector3])[],
    color: number,
    width: number,
    dashed = false,
    onTop = false,
    dashScale = 1,
  ): LineSegments2 {
    const geometry = new LineSegmentsGeometry();
    geometry.setPositions(spans.flatMap(([from, to]) => [from.x, from.y, from.z, to.x, to.y, to.z]));
    const material = new LineMaterial({
      color,
      linewidth: width,
      dashed,
      dashSize: this.unit * 0.055 * dashScale,
      gapSize: this.unit * 0.035 * dashScale,
      depthTest: !onTop,
    });
    material.resolution.set(this.width, this.height);
    const line = new LineSegments2(geometry, material);
    if (dashed) line.computeLineDistances();
    if (onTop) line.renderOrder = 10;
    this.lineMaterials.add(material);
    return line;
  }

  /** Обновляет видимые куски линии после поворота камеры. */
  private setLineSegments(
    line: LineSegments2,
    spans: readonly (readonly [Vec, Vec])[],
  ): void {
    if (spans.length === 0) {
      line.visible = false;
      return;
    }
    line.geometry.setPositions(spans.flatMap(([from, to]) => [...from, ...to]));
    line.visible = true;
    if (line.material.dashed) line.computeLineDistances();
  }

  private arrowHead(
    tip: THREE.Vector3,
    direction: THREE.Vector3,
    color: number,
    height: number,
    onTop = false,
  ): THREE.Mesh<THREE.ConeGeometry, THREE.MeshStandardMaterial> {
    const mesh = new THREE.Mesh(
      new THREE.ConeGeometry(height * 0.38, height, 20),
      new THREE.MeshStandardMaterial({
        color,
        roughness: 0.45,
        depthTest: !onTop,
        transparent: true,
      }),
    );
    if (onTop) mesh.renderOrder = 11;
    const unit = direction.clone().normalize();
    mesh.position.copy(tip).addScaledVector(unit, -height / 2);
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), unit);
    return mesh;
  }

  private label(text: string, position: THREE.Vector3, variant: string, colorKey?: string): CSS2DObject {
    const element = document.createElement('div');
    element.className = `scene-label scene-label--${variant}${colorKey ? ` scene-label--cue-${colorKey}` : ''}`;
    element.textContent = text;
    const object = new CSS2DObject(element);
    object.position.copy(position);
    object.center.set(0.5, 0.5);
    return object;
  }

  /**
   * Разводит подписи уже в экранных координатах. Вершины важнее вспомогательных
   * точек, а оси уступают им обеим. Если длинная строка координат не помещается,
   * скрывается только она — математическое имя точки остаётся на чертеже.
   */
  private layoutLabels(): void {
    if (!this.labelsDirty || !this.flags.labels) return;
    this.labelsDirty = false;

    const host = this.labelRenderer.domElement.getBoundingClientRect();
    if (host.width <= 0 || host.height <= 0) return;
    const occupied: DOMRect[] = [];
    const pointEntries = this.figure.points
      .map((point) => ({ point, label: this.pointLabels.get(point.id) }))
      .filter((entry): entry is { point: RenderPoint; label: CSS2DObject } => entry.label !== undefined)
      .sort((a, b) => Number(a.point.role !== 'vertex') - Number(b.point.role !== 'vertex'));

    const overlaps = (box: DOMRect): boolean => occupied.some((other) => (
      box.left < other.right + 3
      && box.right + 3 > other.left
      && box.top < other.bottom + 3
      && box.bottom + 3 > other.top
    ));
    const inside = (box: DOMRect): boolean => (
      box.left >= host.left + 4
      && box.right <= host.right - 4
      && box.top >= host.top + 4
      && box.bottom <= host.bottom - 4
    );
    const candidates = (element: HTMLElement): [number, number][] => {
      const box = element.getBoundingClientRect();
      const dx = Math.sign(box.left + box.width / 2 - (host.left + host.width / 2)) || 1;
      const dy = Math.sign(box.top + box.height / 2 - (host.top + host.height / 2)) || -1;
      return [
        [dx * 7, dy * 5],
        [dx * 15, dy * 11],
        [-dy * 17, dx * 13],
        [dy * 17, -dx * 13],
        [dx * 24, dy * 18],
      ];
    };
    const tryPlace = (element: HTMLElement, offsets: readonly [number, number][]): DOMRect | null => {
      for (const [x, y] of offsets) {
        element.style.translate = `${x}px ${y}px`;
        const box = element.getBoundingClientRect();
        if (inside(box) && !overlaps(box)) return box;
      }
      return null;
    };

    for (const { label } of pointEntries) {
      const element = label.element;
      element.style.visibility = '';
      element.style.translate = '';
      element.classList.remove('scene-label--compact');
      let placed = tryPlace(element, candidates(element));
      const coords = element.querySelector<HTMLElement>('.scene-label__coords');
      if (!placed && coords && !coords.hidden) {
        element.classList.add('scene-label--compact');
        placed = tryPlace(element, candidates(element));
      }
      if (!placed) {
        const fallback = candidates(element).at(-1) ?? [0, 0];
        element.style.translate = `${fallback[0]}px ${fallback[1]}px`;
        placed = element.getBoundingClientRect();
      }
      occupied.push(placed);
    }

    for (const element of this.labelRenderer.domElement.querySelectorAll<HTMLElement>('.scene-label--axis')) {
      element.style.translate = '';
      if (element.dataset.suppressed === 'true') {
        element.style.visibility = 'hidden';
        continue;
      }
      element.style.visibility = '';
      const placed = tryPlace(element, [[0, 0], ...candidates(element)]);
      if (placed) occupied.push(placed);
      else element.style.visibility = 'hidden';
    }
  }

  /**
   * Насколько продлевать отрезок за концы: до края сцены, но не бесконечно —
   * иначе пунктир уводит камеру и мешает смотреть на саму фигуру.
   */
  private extensionSpan(from: THREE.Vector3, to: THREE.Vector3): number {
    const length = to.distanceTo(from);
    if (length < 1e-6) return 0;
    return Math.max(this.sceneRadius * 1.2 - length / 2, length * 0.5);
  }

  /** Невидимый цилиндр вокруг отрезка — чтобы по ребру можно было щёлкнуть мышью. */
  private segmentPicker(from: THREE.Vector3, to: THREE.Vector3, segment: RenderSegment): THREE.Mesh {
    const direction = to.clone().sub(from);
    const length = Math.max(direction.length(), 1e-4);
    // Отрезок теперь полноценная мишень для щелчка, а не только способ выбрать ребро
    // в условии задачи: тонкий цилиндр в 3 пикселя мышью не поймать, а пальцем тем более.
    const radius = Math.max(this.unit * 0.035, 0.035);
    const mesh = new THREE.Mesh(
      new THREE.CylinderGeometry(radius, radius, length, 8, 1, true),
      new THREE.MeshBasicMaterial({ visible: false }),
    );
    mesh.position.copy(from).addScaledVector(direction, 0.5);
    if (direction.lengthSq() > 1e-12) {
      mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.clone().normalize());
    }
    mesh.userData = { kind: 'segment', ids: [segment.aId, segment.bId], segmentId: segment.id };
    return mesh;
  }

  // ───────────────────────────── взаимодействие ─────────────────────────────

  private handlePointerDown = (event: PointerEvent): void => {
    this.notePointerKind(event);
    // Прошлый отказ объяснён и больше не актуален: следующее нажатие начинает всё заново.
    this.setDragStatus(null);
    // Перетаскивание перехватывает нажатие раньше орбиты, но только на самой точке:
    // с любого другого места сцена по-прежнему вращается.
    if (this.dragEnabled && event.button === 0 && this.startDrag(event)) return;
    this.pointerDown = beginGesture(event, null);
  };

  private handlePointerUp = (event: PointerEvent): void => {
    if (this.drag) {
      this.endDrag();
      return;
    }

    const start = this.pointerDown;
    this.pointerDown = null;
    if (!start || !isTap(start, event)) return;

    const hit = this.pick(event, this.pickOrder);
    if (!hit) return;
    // Касание не даёт наведения, поэтому щелчок по точке сам показывает её координаты.
    if (hit.kind === 'point') this.focusPoint(hit.id);
    if (hit.kind === 'point') this.callbacks.onPickPoint(hit.id);
    else if (hit.kind === 'body') this.callbacks.onPickBody(hit.id, { at: hit.at });
    else if (hit.kind === 'segment') {
      this.callbacks.onPickSegment(hit.pointIds as [string, string], hit.at);
    }
    else this.callbacks.onPickFace(hit.pointIds, { corners: hit.corners, at: hit.at });
  };

  /** Ореол «за это можно взяться» рисуется под тот указатель, которым сейчас работают. */
  private notePointerKind(event: PointerEvent): void {
    const coarse = event.pointerType !== 'mouse';
    if (this.coarse === coarse) return;
    this.coarse = coarse;
    this.rebuildMarkers();
  }

  private handlePointerMove = (event: PointerEvent): void => {
    this.notePointerKind(event);
    if (this.drag) {
      this.moveDrag(event);
      return;
    }
    if (this.pointerDown) return;
    const hit = this.pick(event, this.pickOrder);
    const id = hit && hit.kind === 'point' ? hit.id : null;
    const grabbable = id !== null && this.dragEnabled && this.draggable.has(id);
    this.renderer.domElement.style.cursor = grabbable ? 'grab' : hit ? 'pointer' : 'default';
    this.focusPoint(id);
    // Каждый кадр попадает ровно в один вид — грань, ребро или точку, — поэтому
    // подсветка отрезка и грани гасится, если куратор навёлся на что-то другое.
    this.focusSegment(hit?.kind === 'segment' ? hit.segmentId : null);
    this.focusFace(hit?.kind === 'face' ? faceKey(hit.pointIds) : null);
    this.updatePreview(hit);
  };

  /**
   * Призрак того, что появится по щелчку: точка на своём месте — уже с учётом привязки —
   * и, если отрезок начат, пунктир до неё. Место считает та же функция, что и щелчок.
   */
  private updatePreview(hit: ReturnType<Viewport['pick']>): void {
    if (!this.previewEnabled) return;
    let preview: FacePreview | null = null;
    if (hit?.kind === 'face') {
      preview = this.callbacks.previewFace(hit.pointIds, { corners: hit.corners, at: hit.at });
    } else if (hit?.kind === 'segment') {
      preview = this.callbacks.previewSegment(hit.pointIds, hit.at);
    } else if (hit?.kind === 'point') {
      const position = this.positionOf(hit.id);
      const point = this.figure.points.find((p) => p.id === hit.id);
      if (position && point) preview = { at: [position.x, position.y, position.z], label: point.name };
    }
    this.showPreview(preview);
  }

  private showPreview(preview: FacePreview | null): void {
    const at = preview?.at ?? null;
    const key = at
      ? `${at[0].toFixed(4)}|${at[1].toFixed(4)}|${at[2].toFixed(4)}|${preview?.label}|${this.previewAnchor}`
      : null;
    if (key === this.previewKey) return;
    this.previewKey = key;
    this.clear(this.previewGroup);
    if (!at) return;

    const target = new THREE.Vector3(...at);
    const mesh = new THREE.Mesh(
      new THREE.SphereGeometry(Math.max(this.unit * 0.03, 0.035), 18, 12),
      new THREE.MeshBasicMaterial({
        color: PALETTE.aux,
        transparent: true,
        opacity: 0.55,
        depthTest: false,
      }),
    );
    mesh.position.copy(target);
    mesh.renderOrder = 12;
    this.previewGroup.add(mesh);

    // Подпись говорит не только где, но и что получится: «середина AB», «центр ABCD».
    if (preview?.label) {
      const offset = target.clone().sub(this.sceneCentre);
      if (offset.lengthSq() < 1e-9) offset.set(0, 0, 1);
      offset.normalize().multiplyScalar(this.unit * 0.09);
      this.previewGroup.add(this.label(preview.label, target.clone().add(offset), 'preview'));
    }

    const anchor = this.previewAnchor ? this.positionOf(this.previewAnchor) : null;
    if (anchor && anchor.distanceToSquared(target) > 1e-8) {
      this.previewGroup.add(this.fatLine([anchor, target], PALETTE.drawn, 3, true, true));
    }
  }

  /** Точка, о которой сейчас идёт речь: под курсором, под пальцем или в переносе. */
  private focusPoint(id: string | null): void {
    if (id === this.hoveredId) return;
    this.hoveredId = id;
    this.rebuildMarkers();
    this.callbacks.onHoverPoint(id);
  }

  private focusSegment(id: string | null): void {
    if (id === this.hoveredSegmentId) return;
    this.hoveredSegmentId = id;
    this.rebuildSegmentHover();
  }

  private focusFace(key: string | null): void {
    if (key === this.hoveredFaceKey) return;
    this.hoveredFaceKey = key;
    this.rebuildFaceHover();
  }

  private handlePointerLeave = (event: PointerEvent): void => {
    if (this.drag) return;
    this.showPreview(null);
    this.focusSegment(null);
    this.focusFace(null);
    // Палец «уходит» с экрана сразу после касания, а прочитать координаты нужно уже
    // после того, как точку отпустили. Поэтому гасим показ координат только для мыши.
    if (event.pointerType === 'mouse') this.focusPoint(null);
  };

  private handlePointerCancel = (): void => {
    this.cancelDrag();
  };

  /** Escape отменяет начатый перенос — путь у доски дублируется кнопкой «Отменить». */
  private handleKeyDown = (event: KeyboardEvent): void => {
    if (event.key !== 'Escape' || !this.drag) return;
    this.cancelDrag();
  };

  // ────────────────────────────── перетаскивание ──────────────────────────────

  /**
   * Нажатие пришлось на перетаскиваемую точку? Тогда захватываем указатель и глушим орбиту.
   *
   * Жест не начинается, пока луч не лёг на поверхность сноса: раньше в этом случае
   * захват брался с нулевым смещением, и первый же принятый кадр телепортировал точку
   * туда, куда попал луч.
   */
  private startDrag(event: PointerEvent): boolean {
    const hit = this.pick(event, ['point']);
    if (!hit || hit.kind !== 'point') return false;
    const constraint = this.draggable.get(hit.id);
    if (!constraint) return false;
    const position = this.positionOf(hit.id);
    if (!position) return false;

    const vertical = this.verticalDrag(event.shiftKey);
    const plane = this.dragPlane(constraint, position, vertical);
    this.aim(event);
    const grab = this.rayOnPlane(plane);
    if (!grab) {
      this.setDragStatus('grazing');
      return false;
    }

    const rect = this.renderer.domElement.getBoundingClientRect();
    this.drag = {
      gesture: beginGesture(event, null),
      id: hit.id,
      constraint,
      vertical,
      startPosition: position.clone(),
      grab,
      frozen: {
        plane,
        worldPerPixel: worldPerPixelAt({
          distance: this.camera.position.distanceTo(grab),
          cosIncidence: this.raycaster.ray.direction.dot(plane.normal),
          fov: THREE.MathUtils.degToRad(this.camera.fov),
          height: Math.max(rect.height, 1),
        }),
        sceneRadius: this.sceneRadius,
      },
      phase: 'active',
      freezeReason: null,
      last: position.clone(),
      lastX: event.clientX,
      lastY: event.clientY,
      moved: false,
    };
    this.controls.enabled = false;
    this.renderer.domElement.setPointerCapture(event.pointerId);
    this.renderer.domElement.style.cursor = 'grabbing';
    // Во время переноса координаты видно в углу сцены — это и есть обратная связь на доске.
    this.focusPoint(hit.id);
    this.setDragStatus(null);
    return true;
  }

  /**
   * Кадр переноса.
   *
   * Плоскость сноса и радиус сцены взяты один раз, на захвате. Пересчитывать их по
   * текущему положению точки нельзя: плоскость гналась бы за точкой, которую сама же
   * и ведёт, и разгоняла бы её — так и получались скачки на тысячи единиц.
   */
  private moveDrag(event: PointerEvent): void {
    const drag = this.drag;
    if (!drag) return;

    this.aim(event);
    const at = this.rayOnPlane(drag.frozen.plane);
    if (!at) {
      this.freezeDrag('grazing');
      return;
    }

    const target = drag.startPosition.clone().add(at.sub(drag.grab));
    // По высоте точка ходит строго вверх и вниз: x и y остаются прежними.
    if (drag.constraint.kind === 'space' && drag.vertical) {
      target.x = drag.startPosition.x;
      target.y = drag.startPosition.y;
    }

    const screenDelta = Math.hypot(event.clientX - drag.lastX, event.clientY - drag.lastY);
    if (!acceptsDelta(target.distanceTo(drag.last), screenDelta, drag.frozen)) {
      this.freezeDrag('discontinuous');
      return;
    }

    if (!drag.moved) {
      if (Math.hypot(event.clientX - drag.gesture.startX, event.clientY - drag.gesture.startY) <
        gestureSlop(event.pointerType, 'drag')) {
        return;
      }
      drag.moved = true;
      this.callbacks.onDragStart(drag.id);
    }

    drag.last.copy(target);
    drag.lastX = event.clientX;
    drag.lastY = event.clientY;
    if (drag.phase === 'frozen') this.setDragStatus(null);
    drag.phase = 'active';
    this.callbacks.onDragMove(drag.id, [target.x, target.y, target.z]);
  }

  /**
   * Кадр отвергнут: точку не двигаем и меряем следующий кадр от последнего принятого
   * состояния. Молча замирать нельзя — на доске это выглядит как зависшая программа.
   */
  private freezeDrag(reason: DragFreezeReason): void {
    const drag = this.drag;
    if (!drag || (drag.phase === 'frozen' && drag.freezeReason === reason)) return;
    drag.phase = 'frozen';
    this.setDragStatus(reason);
  }

  private setDragStatus(status: DragFreezeReason | null): void {
    if (this.drag) this.drag.freezeReason = status;
    if (this.dragStatus === status) return;
    this.dragStatus = status;
    this.callbacks.onDragStatus(status);
  }

  private endDrag(): void {
    const drag = this.drag;
    if (!drag) return;
    this.releaseDrag(drag);
    if (drag.moved) this.callbacks.onDragEnd();
  }

  /** Жест оборван: точка возвращается на место, а не остаётся там, где её застали. */
  private cancelDrag(): void {
    const drag = this.drag;
    if (!drag) return;
    this.releaseDrag(drag);
    if (drag.moved) this.callbacks.onDragCancel();
  }

  private releaseDrag(drag: DragSession): void {
    this.drag = null;
    this.setDragStatus(null);
    this.controls.enabled = true;
    this.renderer.domElement.style.cursor = 'default';
    if (this.renderer.domElement.hasPointerCapture(drag.gesture.pointerId)) {
      this.renderer.domElement.releasePointerCapture(drag.gesture.pointerId);
    }
    // Кадр камеры откладывался, пока шёл жест: теперь можно подогнать.
    if (this.pendingRefit) {
      this.pendingRefit = false;
      this.resetView();
    }
  }

  /**
   * Shift на время меняет выбранное направление переноса на противоположное.
   * Читается один раз, на нажатии: сменить поверхность сноса посреди жеста — значит
   * заново взять захват в кадре, который жест уже сдвинул.
   */
  private verticalDrag(shift: boolean): boolean {
    return (this.dragAxis === 'vertical') !== shift;
  }

  /** Поверхность сноса в виде плоскости: по ней и ведём луч мыши. */
  private dragPlane(constraint: DragConstraint, position: THREE.Vector3, vertical: boolean): THREE.Plane {
    if (constraint.kind === 'plane') {
      const normal = new THREE.Vector3(...constraint.normal).normalize();
      return new THREE.Plane().setFromNormalAndCoplanarPoint(normal, new THREE.Vector3(...constraint.origin));
    }

    if (constraint.kind === 'line') {
      const from = new THREE.Vector3(...constraint.from);
      const direction = new THREE.Vector3(...constraint.to).sub(from).normalize();
      // Плоскость, содержащая прямую и развёрнутая к камере: ведём по ней, а на саму
      // прямую точку спроецирует уже модель.
      const toCamera = this.camera.position.clone().sub(from);
      const normal = toCamera.addScaledVector(direction, -toCamera.dot(direction));
      if (normal.lengthSq() < 1e-12) normal.set(0, 0, 1);
      return new THREE.Plane().setFromNormalAndCoplanarPoint(normal.normalize(), from);
    }

    if (vertical) {
      // Вертикаль: плоскость через точку, повёрнутая к камере, но стоящая отвесно.
      const toCamera = this.camera.position.clone().sub(position);
      toCamera.z = 0;
      if (toCamera.lengthSq() < 1e-12) toCamera.set(0, -1, 0);
      return new THREE.Plane().setFromNormalAndCoplanarPoint(toCamera.normalize(), position);
    }
    return new THREE.Plane().setFromNormalAndCoplanarPoint(new THREE.Vector3(0, 0, 1), position);
  }

  /**
   * Точка пересечения луча мыши с плоскостью.
   * Скользящий луч (вид сверху при сносе по вертикали) отбрасываем: он уводит точку
   * на километры от одного пикселя дрожания.
   */
  private rayOnPlane(plane: THREE.Plane): THREE.Vector3 | null {
    if (Math.abs(this.raycaster.ray.direction.dot(plane.normal)) < 0.12) return null;
    return this.raycaster.ray.intersectPlane(plane, new THREE.Vector3());
  }

  private positionOf(id: string): THREE.Vector3 | null {
    const point = this.figure.points.find((p) => p.id === id);
    return point ? new THREE.Vector3(...point.xyz) : null;
  }

  /** Наводим луч по положению указателя. */
  private aim(event: PointerEvent): void {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointer.set(
      ((event.clientX - rect.left) / rect.width) * 2 - 1,
      -((event.clientY - rect.top) / rect.height) * 2 + 1,
    );
    this.raycaster.setFromCamera(this.pointer, this.camera);
  }

  private pick(
    event: PointerEvent,
    kinds: readonly PickKind[],
  ):
    | { kind: 'point'; id: string }
    | { kind: 'segment'; pointIds: string[]; segmentId: string; at: [number, number, number] }
    | { kind: 'face'; pointIds: string[]; corners: [number, number, number][]; at: [number, number, number] }
    | { kind: 'body'; id: string; at: [number, number, number] }
    | null {
    // Пока фигура раскрыта, на экране её преобразованная копия, а пикеры остались
    // от сложенной. Щёлкать по ним нельзя: попадёшь не туда, куда целился.
    if (this.fold) return null;

    this.aim(event);
    // «Грани» — не только заливка, но и режим взаимодействия. В каркасном виде
    // поверхность не перехватывает луч: поэтому нельзя случайно поставить точку
    // в её внутренность, зато становятся доступны рёбра и вершины за ней.
    const enabledKinds = this.flags.faces ? kinds : kinds.filter((kind) => kind !== 'face');
    const hits = this.raycaster
      .intersectObjects(this.pickGroup.children, false)
      .filter((hit) => enabledKinds.includes(hit.object.userData.kind as PickKind));

    // Точку ищем по экрану: её зона не должна сжиматься вместе с отдалением фигуры.
    // Остальное разбирает рейкаст — у ребра и грани есть настоящая протяжённость.
    if (enabledKinds.includes('point')) {
      const id = this.pickPointOnScreen(event, hits);
      if (id !== null) return { kind: 'point', id };
    }
    if (hits.length === 0) return null;

    // Порядок видов разбирает только то, что лежит рядом: вершина в паре сантиметров
    // от грани должна выигрывать у неё, а вершина на другом конце фигуры — нет.
    // Иначе луч, прошедший сквозь ближнюю грань, цеплялся бы за дальнюю вершину.
    const reach = hits[0].distance + Math.max(this.unit * 0.12, 0.1);
    const near = hits.filter((h) => h.distance <= reach);
    for (const kind of kinds) {
      // In reference mode a transparent round solid intentionally wins over the face in
      // front of it. Otherwise an inscribed sphere could be seen but never named.
      const canReachThroughFace = kind === 'body' && kinds.indexOf('body') < kinds.indexOf('face');
      const hit = (canReachThroughFace ? hits : near).find((h) => h.object.userData.kind === kind);
      if (!hit) continue;
      if (kind === 'point') return { kind: 'point', id: hit.object.userData.id as string };
      if (kind === 'body') {
        return { kind: 'body', id: hit.object.userData.id as string, at: [hit.point.x, hit.point.y, hit.point.z] };
      }
      if (kind === 'segment') {
        return {
          kind: 'segment',
          pointIds: hit.object.userData.ids as string[],
          segmentId: hit.object.userData.segmentId as string,
          at: [hit.point.x, hit.point.y, hit.point.z],
        };
      }
      return {
        kind: 'face',
        pointIds: hit.object.userData.ids as string[],
        corners: hit.object.userData.corners as [number, number, number][],
        at: [hit.point.x, hit.point.y, hit.point.z],
      };
    }
    return null;
  }

  /** Сколько мира занимает экранный радиус на удалении этой точки. */
  private screenRadiusInWorld(at: THREE.Vector3, pixels: number): number {
    return (
      pixels *
      worldPerPixelAt({
        distance: this.camera.position.distanceTo(at),
        cosIncidence: 1,
        fov: THREE.MathUtils.degToRad(this.camera.fov),
        height: this.height,
      })
    );
  }

  /**
   * Точка под указателем по экранному расстоянию.
   *
   * Закрытость определяется тем же рейкастом: если ближайшая грань лежит между зрителем
   * и точкой, точка закрыта телом и уступает открытым. Полностью её при этом не убираем —
   * иначе в каркасном виде и на просвет вершину было бы не взять вовсе.
   */
  private pickPointOnScreen(event: PointerEvent, hits: readonly THREE.Intersection[]): string | null {
    const rect = this.renderer.domElement.getBoundingClientRect();
    const at: [number, number] = [event.clientX - rect.left, event.clientY - rect.top];
    const nearestFace = hits.find((hit) => hit.object.userData.kind === 'face')?.distance ?? Infinity;

    const candidates: ScreenCandidate[] = [];
    for (const point of this.figure.points) {
      const position = new THREE.Vector3(...point.xyz);
      const distance = this.camera.position.distanceTo(position);
      const projected = position.clone().project(this.camera);
      // За спиной камеры и вне кадра точек не выбираем: там нет и зоны попадания.
      if (projected.z > 1 || Math.abs(projected.x) > 1.2 || Math.abs(projected.y) > 1.2) continue;
      candidates.push({
        id: point.id,
        x: ((projected.x + 1) / 2) * rect.width,
        y: ((1 - projected.y) / 2) * rect.height,
        depth: distance,
        occluded: this.flags.faces && distance > nearestFace + Math.max(this.unit * 0.02, 0.02),
      });
    }

    return choosePoint(candidates, at, pickRadiusPx(event.pointerType));
  }

  // ─────────────────────────────── служебное ───────────────────────────────

  private get width(): number {
    return Math.max(this.container.clientWidth, 1);
  }

  private get height(): number {
    return Math.max(this.container.clientHeight, 1);
  }

  private resize(): void {
    const width = this.width;
    const height = this.height;
    // updateStyle оставляем включённым: иначе canvas растягивается до размера
    // в физических пикселях и ломает раскладку колонок.
    this.renderer.setSize(width, height);
    this.labelRenderer.setSize(width, height);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    for (const material of this.lineMaterials) material.resolution.set(width, height);
    this.labelsDirty = true;
  }

  private markLabelsDirty = (): void => {
    this.labelsDirty = true;
  };

  /** Очистка группы с освобождением геометрий, материалов и DOM-подписей. */
  private clear(group: THREE.Group): void {
    for (const child of [...group.children]) {
      group.remove(child);
      child.traverse((node) => {
        if (node instanceof CSS2DObject) node.element.remove();
        const withGeometry = node as Partial<THREE.Mesh>;
        withGeometry.geometry?.dispose();
        const material = withGeometry.material;
        if (!material) return;
        for (const single of Array.isArray(material) ? material : [material]) {
          if (single instanceof LineMaterial) this.lineMaterials.delete(single);
          single.dispose();
        }
      });
    }
  }

  private animate = (): void => {
    this.frameHandle = requestAnimationFrame(this.animate);
    this.controls.update();
    // Штриховка зависит от того, откуда смотрят, поэтому проверяется каждый кадр —
    // но сам пересчёт идёт, только если камера сдвинулась.
    if (this.flags.dashed) this.applyDashed();
    this.renderer.render(this.scene, this.camera);
    this.labelRenderer.render(this.scene, this.camera);
    this.layoutLabels();
  };
}

// ───────────────────────────── вспомогательные ─────────────────────────────

/** Ось тела: от чего к чему оно тянется. У шара оси нет, и в кадр он входит радиусом. */
function solidAxis(solid: RenderSolid): { from: Vec; to: Vec } | null {
  if (solid.kind === 'sphere') return null;
  return solid.kind === 'cylinder'
    ? { from: solid.base, to: solid.top }
    : { from: solid.base, to: solid.apex };
}

/** Точки, которых хватает, чтобы тело целиком попало в кадр. */
function solidExtent(solid: RenderSolid): Vec[] {
  const r = solid.radius;
  if (solid.kind === 'sphere') {
    const [x, y, z] = solid.center;
    return [[x - r, y - r, z - r], [x + r, y + r, z + r]];
  }
  const axis = solidAxis(solid) as { from: Vec; to: Vec };
  return [axis.from, axis.to].flatMap(([x, y, z]) => [
    [x - r, y - r, z - r] as Vec,
    [x + r, y + r, z + r] as Vec,
  ]);
}

/**
 * Полупрозрачное тело. Прозрачность здесь не оформление, а условие задачи: шар,
 * вписанный в куб, должен быть виден вместе с кубом, а не вместо него.
 */
function solidMesh(solid: RenderSolid): THREE.Mesh | null {
  const material = new THREE.MeshStandardMaterial({
    color: PALETTE.face,
    transparent: true,
    opacity: 0.24,
    side: THREE.DoubleSide,
    roughness: 0.85,
    metalness: 0,
    depthWrite: false,
  });

  if (solid.kind === 'sphere') {
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(solid.radius, 48, 32), material);
    mesh.position.set(...solid.center);
    return mesh;
  }

  const axis = solidAxis(solid) as { from: Vec; to: Vec };
  const direction = new THREE.Vector3(...axis.to).sub(new THREE.Vector3(...axis.from));
  const height = direction.length();
  if (height < 1e-9 || solid.radius <= 0) return null;

  const geometry = solid.kind === 'cylinder'
    ? new THREE.CylinderGeometry(solid.radius, solid.radius, height, 64, 1, true)
    : new THREE.ConeGeometry(solid.radius, height, 64, 1, true);
  const mesh = new THREE.Mesh(geometry, material);
  // Оба тела three.js строит вдоль оси Y от середины: поворачиваем ось на место
  // и ставим середину между концами.
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.clone().normalize());
  mesh.position.set(...axis.from).addScaledVector(direction, 0.5);
  return mesh;
}

/** Closed geometry for object selection; circular bases are part of a solid too. */
function solidPickerMesh(solid: RenderSolid): THREE.Mesh | null {
  const material = new THREE.MeshBasicMaterial({ visible: false, side: THREE.DoubleSide });
  if (solid.kind === 'sphere') {
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(solid.radius, 32, 20), material);
    mesh.position.set(...solid.center);
    return mesh;
  }
  const axis = solidAxis(solid) as { from: Vec; to: Vec };
  const direction = new THREE.Vector3(...axis.to).sub(new THREE.Vector3(...axis.from));
  const height = direction.length();
  if (height < 1e-9 || solid.radius <= 0) return null;
  const geometry = solid.kind === 'cylinder'
    ? new THREE.CylinderGeometry(solid.radius, solid.radius, height, 48, 1, false)
    : new THREE.ConeGeometry(solid.radius, height, 48, 1, false);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.normalize());
  mesh.position.set(...axis.from).addScaledVector(direction, height / 2);
  return mesh;
}

function toVector(value: V3): THREE.Vector3 {
  const [x, y, z] = vApprox(value);
  return new THREE.Vector3(x, y, z);
}

function toTriple(v: THREE.Vector3): [number, number, number] {
  return [v.x, v.y, v.z];
}

/** Ключ грани по вершинам — им же помечен пикер грани в userData. */
function faceKey(ids: readonly string[]): string {
  return ids.join('|');
}

/** Треугольный веер по контуру выпуклого многоугольника. */
function fanGeometry(corners: readonly [number, number, number][]): THREE.BufferGeometry {
  const positions: number[] = [];
  for (let i = 1; i + 1 < corners.length; i += 1) {
    positions.push(...corners[0], ...corners[i], ...corners[i + 1]);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.computeVertexNormals();
  return geometry;
}

function projectOnPlane(point: THREE.Vector3, origin: THREE.Vector3, normal: THREE.Vector3): THREE.Vector3 {
  const offset = point.clone().sub(origin);
  return point.clone().addScaledVector(normal, -offset.dot(normal));
}

function basisFor(normal: THREE.Vector3): { u: THREE.Vector3; w: THREE.Vector3 } {
  const helper = Math.abs(normal.z) < 0.9 ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(1, 0, 0);
  const u = new THREE.Vector3().crossVectors(normal, helper).normalize();
  const w = new THREE.Vector3().crossVectors(normal, u).normalize();
  return { u, w };
}
