/**
 * The 3D scene on Three.js.
 *
 * It is responsible for three things: showing a polyhedron (faces, edges, labelled vertices),
 * letting the user pick vertices, edges and faces with the mouse, and highlighting what the
 * current solution step is about — vectors, normals, angle arcs, perpendiculars, sections.
 */

import * as THREE from 'three';
import './labels.css';
import { CSS2DRenderer } from 'three/addons/renderers/CSS2DRenderer.js';

import { pickRadiusPx } from '../input/gesture';
import { refitDecision } from './dragGuard';
import { leavesView } from './inView';
import { FRAME_MARGIN, type SideCover } from './frame';
import { continuationSpans, type ContinuationFrame } from '../geometry/continuation';
import {
  LABEL_SCALE_STEPS,
  type DragAxis,
  type LabelScale,
  type PickKind,
  type Projection,
  type StandardView,
  type ViewportFlags,
} from './view';
import { circlePath, pathSpans } from '../geometry/circle';
import { centroid, scale as scaleVec, type Vec } from '../geometry/vec';
import { CameraRig } from './cameraRig';
import { CueLayer } from './cues';
import { DashedLines } from './dashing';
import { FoldLayer, type FoldState } from './fold';
import { SceneGroups } from './groups';
import { Highlights, selectionKey } from './highlights';
import { PointerController, MOUSE_ROTATE_SPEED, type PointerCallbacks } from './pointerController';
import { ScenePicker } from './picker';
import { findPracticeSpot, type PracticeScreenPoint } from './practiceSpot';
import { PreviewGhost } from './previewGhost';
import { fanGeometry, solidMesh, solidPickerMesh, toTriple } from './meshes';
import { LabelLayer } from './labelLayer';
import { LineKit, makeLabel } from './lineKit';
import {
  axisExtents,
  axisHeadHeight,
  axisPickSpans,
  frameWithUnitVectors,
  axisNumbersDrawn,
  unitVectorsDrawn,
  unitVectorArrows,
  unitVectorLabelAnchor,
  unitVectorsLongEnough,
  type AxisExtent,
  type AxisFrame,
} from './axes';
import { boxRadius, figureUnit, isFigureless } from '../geometry/extent';
import { gridLinePositions, gridPlan, gridStep, tickMarks, type GridPlan } from '../geometry/gridScale';
import { decimalLabel } from '../i18n/numbers';
import { frontViewOffset } from './frontView';
import { renderedBox } from './gridCell';
import { CIRCLE_STEPS } from '../geometry/sceneVisibility';
import { outwardNormal } from '../geometry/visible';
import type { DragConstraint } from '../model/drag';
import type { Cue } from '../solve/types';
import type { PracticeTarget, RenderFigure, RenderSection, RenderSegment } from './renderFigure';
import type { SceneObjectSelection } from '../app/selection';
import { canvasIsDark, PALETTE } from './palette';
import { NO_CONTAINMENT } from '../geometry/containment';

const practiceKey = (target: PracticeTarget | null): string =>
  !target ? '' : target.kind === 'point' ? `p:${target.id}` : `l:${target.a}:${target.b}`;

export interface ViewportCallbacks extends PointerCallbacks {
  /**
   * What the open overlay drawers cover of the canvas now. The opening frame and the explicit
   * fit aim into what they leave (`setStandardView`); opening or closing a drawer never
   * moves the camera by itself.
   */
  fitCover?: () => SideCover;
  /**
   * Whether one unit is long enough on the screen for the unit vectors i, j, k to be drawn (`UNIT_VECTOR_LEAST_PX`):
   * the menu says so beside their switch while they are not.
   */
  onUnitVectorsLength?: (long: boolean) => void;
}

const EMPTY_FIGURE: RenderFigure = {
  points: [],
  segments: [],
  faces: [],
  circles: [],
  sections: [],
  bodies: [],
  marks: [],
  polyhedra: [],
  containment: NO_CONTAINMENT,
};

export class Viewport {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly labelRenderer: CSS2DRenderer;
  private readonly scene = new THREE.Scene();
  /** The camera, its controls and everything that decides where it stands (`cameraRig.ts`). */
  private readonly rig: CameraRig;
  /** The folding animation (`fold.ts`) draws into its own group and carries the camera along. */
  private readonly foldLayer: FoldLayer;
  /** Solid and dashed copies of every drawn line, worked out from the camera (`dashing.ts`). */
  private readonly dashing: DashedLines;
  /** The marks of the active solution step (`cues.ts`). */
  private readonly cueLayer: CueLayer;
  private readonly highlights: Highlights;
  /** The DOM labels and their layout on screen (`labelLayer.ts`). */
  private readonly labels: LabelLayer;

  private readonly groups = new SceneGroups();
  /** The faces and sections of the figure drawn, as the camera's default view judges them. */
  private faceCorners: readonly (readonly Vec[])[] = [];
  private sectionCorners: readonly (readonly Vec[])[] = [];
  private standingPoints: readonly [number, number, number][] = [];
  /**
   * The frame sphere continued lines stay inside, as it was when the figure was last built: the
   * dashes, the picker and both halos of a line read it, so they cannot disagree about where the
   * line ends while the frame moves under them (`continuationSpans`).
   */
  /** The sections of the figure last built, to tell that one has appeared (`setFigure`). */
  private sectionsKey = '';
  private lineFrame: ContinuationFrame = { centre: [0, 0, 0], radius: 1 };
  private practiceTarget: PracticeTarget | null = null;
  private practiceMarker: HTMLDivElement | null = null;
  private practiceSpotCache: { key: string; point: PracticeScreenPoint | null } | null = null;
  private pickRevision = 0;
  private readonly kit = new LineKit(() => ({
    drawScale: this.drawScale,
    unit: this.unit,
    width: this.width,
    height: this.height,
  }));

  private readonly picker: ScenePicker;
  private readonly ghost: PreviewGhost;
  private readonly pointer: PointerController;
  /** A camera frame deferred until the end of a point drag. */
  private pendingRefit = false;

  private figure: RenderFigure = EMPTY_FIGURE;
  /**
   * How large the readable parts of the drawing are. Kept as the factor it stands for,
   * because every use is a multiplication: `LABEL_SCALE_STEPS` is read once, here.
   */
  private labelScale: LabelScale = 'normal';
  private drawScale = LABEL_SCALE_STEPS.normal.factor;
  /** The cue colours the current cues were drawn in; a theme switch replaces the object. */
  private cuePalette = PALETTE.cue;
  private flags: ViewportFlags = {
    labels: true,
    axes: true,
    grid: true,
    faces: true,
    coords: false,
    dashed: true,
    unitVectors: false,
    axisNumbers: false,
  };
  private selectedIds: string[] = [];
  /**
   * The selected objects, in the order they were chosen. Every member is highlighted the
   * same way, so a third one draws like the second; the first member is additionally the
   * object the measurement label and the keyboard menu speak about, because each of those
   * can only speak about one.
   */
  private selectedObjects: readonly SceneObjectSelection[] = [];
  /** The finished measurement of the selected object; null — switched off or nothing to measure. */
  private measureText: string | null = null;
  /** Ends of the measured line: the label steps aside across it, never along it. */
  private measureSpan: [THREE.Vector3, THREE.Vector3] | null = null;
  private sceneRadius = 5;
  /** The drawing's screen unit; it follows the scene's radius except in a scene without a figure (`figureUnit`). */
  private sceneUnit = 5;
  private sceneCentre = new THREE.Vector3();
  private sceneBox = new THREE.Box3();
  /** The grid's half-sides and its cell, the scale for which the grid with the axes was built. */
  private gridHalf = { x: 0, y: 0 };
  private gridSpan = 0;
  private gridUnit = 1;
  /** The axis lengths the axes were built for, as a string: the rebuild decision is made on it. */
  private axesKey = '';
  /** The document's unit of length written after each axis letter («x, мм»); empty where the scale names none. */
  private axisUnit = '';
  /** A unit is long enough on the screen to draw i, j, k (`syncUnitVectorLength`). */
  private unitVectorsLong = true;
  /** How far each axis is drawn now, kept to rebuild what a press can hit when the axes are shown or hidden. */
  private axisExtent: AxisExtent[] = [];
  private frameHandle = 0;
  /**
   * Whether the coming frame has anything new to show.
   *
   * The scene stands still most of the time it is open — a figure on the board while the
   * teacher talks about it — and a frame drawn for an unchanged scene costs exactly as
   * much as a frame that shows something new: on software WebGL, where every browser
   * check runs, an untouched board kept about five cores busy drawing the same picture
   * sixty times a second. So the loop draws on request, and everything that changes what
   * is on screen asks for a frame through `invalidate`.
   */
  private needsRender = true;
  private readonly resizeObserver: ResizeObserver;
  /** Watches whether the drawing is on screen at all — see `syncLoop`. */
  private readonly screenObserver: IntersectionObserver;

  constructor(
    private readonly container: HTMLElement,
    private readonly callbacks: ViewportCallbacks,
  ) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setClearColor(PALETTE.background, 1);
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.touchAction = 'none';
    // The canvas can take focus but is not in the Tab order: the scene's keys are listened to by
    // the window, and focus is needed only to return it here after a closed menu.
    this.renderer.domElement.tabIndex = -1;
    container.appendChild(this.renderer.domElement);

    this.labelRenderer = new CSS2DRenderer();
    this.labelRenderer.domElement.className = 'viewport-labels';
    this.applyLabelScale();
    container.appendChild(this.labelRenderer.domElement);

    this.rig = new CameraRig(
      {
        element: this.renderer.domElement,
        size: () => ({ width: this.width, height: this.height }),
        subject: () => ({
          centre: this.sceneCentre,
          box: this.sceneBox,
          radius: this.sceneRadius,
          gridSpan: this.gridSpan,
          faces: this.faceCorners,
          sections: this.sectionCorners,
        }),
        fitCover: () => this.callbacks.fitCover?.(),
        folded: () => this.foldLayer.active,
        dragging: () => this.pointer.dragging,
        invalidate: () => this.invalidate(),
        markLabelsDirty: this.markLabelsDirty,
        recordedFoldFrames: () => this.foldLayer.recordedFrames(),
      },
      MOUSE_ROTATE_SPEED,
    );

    this.scene.add(new THREE.HemisphereLight(0xffffff, 0xb8c4d4, 1.2));
    const keyLight = new THREE.DirectionalLight(0xffffff, 0.5);
    keyLight.position.set(1, -1.4, 2.2);
    this.scene.add(keyLight);
    this.groups.addTo(this.scene);

    this.dashing = new DashedLines({
      kit: this.kit,
      figure: () => this.figure,
      dashed: () => this.flags.dashed,
      eye: () => this.rig.eye(),
      unit: () => this.unit,
      outlinesChanged: () => this.highlights.refreshOutline(),
    });

    this.highlights = new Highlights({
      groups: this.groups,
      kit: this.kit,
      dashing: this.dashing,
      figure: () => this.figure,
      unit: () => this.unit,
      drawScale: () => this.drawScale,
      fillShown: () => this.flags.faces,
      lineSpan: (segment, from, to) => this.lineSpan(segment, from, to),
      pointSelected: (id) => this.selectedIds.includes(id),
      axisSpan: (axis) => {
        const span = this.picker.axisSpans.find((candidate) => candidate.id === axis);
        return span ? [span.a, span.b] : null;
      },
    });

    this.cueLayer = new CueLayer({
      groups: this.groups,
      kit: this.kit,
      dashing: this.dashing,
      figure: () => this.figure,
      labelsShown: () => this.flags.labels,
      unit: () => this.unit,
      drawScale: () => this.drawScale,
      sceneRadius: () => this.sceneRadius,
      sceneCentre: () => this.sceneCentre,
    });

    this.labels = new LabelLayer({
      groups: this.groups,
      root: () => this.labelRenderer.domElement,
      figure: () => this.figure,
      flags: () => this.flags,
      cues: () => this.cueLayer.cues,
      sceneCentre: () => this.sceneCentre,
      unit: () => this.unit,
      drawScale: () => this.drawScale,
      view: () => this.rig.view(),
      gaze: () => this.rig.camera.getWorldDirection(new THREE.Vector3()),
    });

    this.foldLayer = new FoldLayer({
      groups: this.groups,
      camera: this.rig.camera,
      controls: this.rig.controls,
      parallelCamera: this.rig.derivedCamera,
      element: this.renderer.domElement,
      kit: this.kit,
      flags: () => this.flags,
      projection: () => this.rig.projection,
      parallelReach: (target) => this.rig.parallelReach(target),
      fitDistance: (radius) => this.rig.fitDistance(radius),
      invalidate: () => this.invalidate(),
      markLabelsDirty: this.markLabelsDirty,
      takeCamera: () => {
        this.rig.stopFlight();
        this.rig.aimAtWholeCanvas();
      },
      refreshDashes: () => this.dashing.refresh(),
    });

    this.picker = new ScenePicker({
      element: this.renderer.domElement,
      pickGroup: this.groups.pick,
      figure: () => this.figure,
      fillShown: () => this.flags.faces,
      unit: () => this.unit,
      view: () => this.rig.view(),
      projection: () => this.rig.projection,
      eyePosition: () => this.rig.camera.position,
      bodyOutlines: () => this.dashing.bodyOutlines,
      folded: () => this.foldLayer.active,
    });

    this.ghost = new PreviewGhost({
      groups: this.groups,
      kit: this.kit,
      unit: () => this.unit,
      sceneCentre: () => this.sceneCentre,
      invalidate: () => this.invalidate(),
      positionOf: (id) => this.positionOf(id),
    });

    this.pointer = new PointerController({
      element: this.renderer.domElement,
      callbacks: this.callbacks,
      picker: this.picker,
      highlights: this.highlights,
      ghost: this.ghost,
      rig: this.rig,
      figure: () => this.figure,
      looping: () => this.looping,
      sceneRadius: () => this.sceneRadius,
      primarySelection: () => this.primarySelection,
      positionOf: (id) => this.positionOf(id),
      rebuildMarkers: () => this.rebuildMarkers(),
      invalidate: () => this.invalidate(),
      dragReleased: () => {
        // The camera frame was deferred while the gesture ran: now it can be fitted.
        if (!this.pendingRefit) return;
        this.pendingRefit = false;
        this.resetView();
      },
    });

    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(container);
    // A narrow centre hides the figure behind the flat drawing with `display: none`, and
    // the panel stays mounted while hidden. Nothing there is worth a frame.
    this.screenObserver = new IntersectionObserver((entries) => {
      const onScreen = entries.at(-1)?.isIntersecting ?? this.onScreen;
      if (this.onScreen === onScreen) return;
      this.onScreen = onScreen;
      this.syncLoop();
    });
    this.screenObserver.observe(container);
    this.syncLoop();
  }

  dispose(): void {
    this.looping = false;
    cancelAnimationFrame(this.frameHandle);
    this.pointer.dispose();
    this.resizeObserver.disconnect();
    this.screenObserver.disconnect();
    this.rig.dispose();
    for (const group of this.groups.all) this.clear(group);
    this.labels.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
    this.labelRenderer.domElement.remove();
  }

  // ───────────────────────────── public API ─────────────────────────────

  setFigure(figure: RenderFigure, options: { refit: boolean }): void {
    this.invalidate();
    // The clear colour is set once in the constructor otherwise; a theme switch rebuilds
    // the figure it is fed with (`App`'s `figure` memo depends on the theme), so this is
    // the one place already guaranteed to run again and pick up the repainted `PALETTE`.
    this.renderer.setClearColor(PALETTE.background, 1);
    this.figure = figure;
    // Where the drawn points are, for the one question asked of all of them at once: how
    // far a continued line has to run. Kept beside the figure rather than gathered per
    // line, because every line asks it and the answer changes only with the figure.
    this.standingPoints = figure.points.map((point) => point.xyz);
    this.faceCorners = figure.faces.map((face) => face.corners);
    // A plane in space never moves the view: its window is a drawing convention, not a section across a figure (scene.md).
    const cuts = figure.sections.filter((section) => !section.window);
    this.sectionCorners = cuts.map((section) => section.corners);
    const sectionsBefore = this.sectionsKey;
    this.sectionsKey = cuts.map((section) => section.id).join('|');
    this.updateBounds();
    const framing = this.rig.framingSphere();
    this.lineFrame = { centre: toTriple(framing.centre), radius: framing.radius * FRAME_MARGIN * 0.95 };
    this.rebuildGridAndAxes();
    this.syncGridPicking();
    this.rebuildFigure();
    // The step colours change with the theme too, but the cues themselves do not: redraw
    // them here, where the theme switch already arrives, rather than waiting for the
    // solution to change.
    if (this.cuePalette !== PALETTE.cue) {
      this.cuePalette = PALETTE.cue;
      this.setCues(this.cueLayer.cues);
    }
    // Compare with the size the camera was last fitted to: while coordinate edits are small
    // the frame does not twitch, and if the figure has grown or shrunk noticeably — fit
    // again. During a drag — only after it.
    // A section built across the figure while the camera is still the automatic frame: if the line
    // of sight lays it nearly edge-on it reads as a sliver, so the frame is made again with the section
    // judged like a face (`isometricDirection`). A camera the teacher has taken is never moved.
    if (this.sectionsKey !== sectionsBefore && this.rig.reframeForSection()) return;
    const decision = refitDecision({
      requested: options.refit,
      sceneRadius: this.sceneRadius,
      fittedRadius: this.rig.fitted,
      dragging: this.pointer.dragging,
      followsSize: !this.figureless,
    });
    if (decision === 'no') return;
    if (decision === 'later') {
      this.pendingRefit = true;
      return;
    }
    this.rig.forgetFraming();
    // A new figure arriving while the old one is still folding back: the view recorded
    // for the old figure must not be restored over this fresh fit when the fold clears.
    this.foldLayer.forgetView();
    this.resetView();
  }

  setCues(cues: readonly Cue[]): void {
    this.invalidate();
    this.cueLayer.set(cues);
    this.labels.syncOrigin();
    // Cue labels are DOM elements and join the same screen-space layout as point and
    // axis labels. A changed solution therefore invalidates layout even when neither
    // the camera nor the figure moved.
    this.labels.dirty = true;
    this.dashing.refresh();
  }

  /** Only a solution step, never a hover or projection guide, may turn the automatic camera. */
  revealCues(cues: readonly Cue[]): void {
    this.invalidate();
    this.rig.revealCues(cues);
  }

  setSelection(pointIds: readonly string[]): void {
    this.invalidate();
    this.selectedIds = [...pointIds];
    this.rebuildMarkers();
  }

  /**
   * The selected object gets a noticeable halo over the figure. Hover is suppressed on the
   * object that is now selected: both highlights on one line would only get in each
   * other's way.
   */
  setSelectedObjects(selections: readonly SceneObjectSelection[]): void {
    this.invalidate();
    this.selectedObjects = [...selections];
    this.highlights.setSelection(selections);
    this.rebuildMeasure();
  }

  /** The member a single-object answer is about: the one chosen first. */
  private get primarySelection(): SceneObjectSelection | null {
    return this.selectedObjects[0] ?? null;
  }

  /**
   * The number standing at the selected object: the length of a line, the area of a face.
   *
   * The drawing does not measure anything of its own. The exact value and its notation
   * arrive already written by `selectionMeasure`, from the same call the inspector
   * makes, so the label at the line and the row in the column are one text. Here only
   * its place is decided.
   */
  setMeasure(text: string | null): void {
    this.invalidate();
    if (this.measureText === text) return;
    this.measureText = text;
    this.rebuildMeasure();
  }

  /** Return focus to the canvas: a closed menu gives the keys back to the drawing. */
  focus(): void {
    this.invalidate();
    this.renderer.domElement.focus({ preventScroll: true });
  }

  /** Which objects intercept a press before the rest (`PointerController.setPickOrder`). */
  setPickOrder(order: readonly PickKind[], strayIsMiss = false, pickRoutes = true): void {
    this.invalidate();
    this.pointer.setPickOrder(order, strayIsMiss, pickRoutes);
  }

  /** Whether point dragging is enabled. In other modes pressing on a point rotates the camera. */
  setDragEnabled(enabled: boolean): void {
    this.invalidate();
    this.pointer.setDragEnabled(enabled);
  }

  /** Which points can be moved and along which surface each one travels. */
  setDraggable(constraints: ReadonlyMap<string, DragConstraint>): void {
    this.invalidate();
    this.pointer.setDraggable(constraints);
  }

  /** Where dragging a free point leads: horizontally or in height. */
  setDragAxis(axis: DragAxis): void {
    this.invalidate();
    this.pointer.setDragAxis(axis);
  }

  /** Whether to show under the cursor where a point or a segment will appear. */
  setPreviewEnabled(enabled: boolean): void {
    this.invalidate();
    this.ghost.setEnabled(enabled);
  }

  /** The point the future segment extends from; null — the segment has not been started. */
  setPreviewAnchor(id: string | null): void {
    this.invalidate();
    this.ghost.setAnchor(id);
  }

  setFlags(flags: Partial<ViewportFlags>): void {
    this.invalidate();
    const showedUnitVectors = this.unitVectorsShown;
    const showedNumbers = axisNumbersDrawn(this.flags);
    const showedCoords = this.flags.coords;
    const showedFaces = this.flags.faces;
    const showedAxes = this.flags.axes;
    this.flags = { ...this.flags, ...flags };
    this.groups.grid.visible = this.flags.grid;
    this.groups.axes.visible = this.flags.axes;
    this.syncGridPicking();
    if (showedAxes !== this.flags.axes) {
      this.syncAxisPicking();
      this.highlights.rebuild();
    }
    if (showedUnitVectors !== this.unitVectorsShown || showedNumbers !== axisNumbersDrawn(this.flags)) this.rebuildGridAndAxes();
    this.groups.faces.visible = this.flags.faces;
    this.groups.bodyFill.visible = this.flags.faces;
    this.groups.labels.visible = this.flags.labels;
    if (showedCoords !== this.flags.coords) this.labels.syncPoints();
    // The body's highlight changes shape with the fill: with it — the surface, without it — the outline.
    if (showedFaces !== this.flags.faces) this.highlights.rebuild();
    this.labels.dirty = true;
    this.dashing.apply();
  }

  /** The unit of length the axes are marked in, written beside each axis letter; empty for none. */
  setAxisUnit(unit: string): void {
    this.invalidate();
    if (this.axisUnit === unit) return;
    this.axisUnit = unit;
    this.rebuildGridAndAxes();
    this.labels.dirty = true;
  }

  /**
   * How large the drawing's readable parts are: letters, markers, line widths, arrows.
   *
   * Not a flag: `setFlags` takes booleans, and a size is a step on a scale. Every size
   * is baked into geometry that was built for the old step, so the figure, the scenery
   * and the cues are all rebuilt. The remembered label offsets go with them — an offset
   * chosen for a small chip puts a large one back on its own marker.
   */
  setLabelScale(scale: LabelScale): void {
    this.invalidate();
    if (this.labelScale === scale) return;
    this.labelScale = scale;
    this.drawScale = LABEL_SCALE_STEPS[scale].factor;
    this.applyLabelScale();
    this.labels.forgetOffsets();
    this.rebuildGridAndAxes();
    this.rebuildFigure();
    this.setCues(this.cueLayer.cues);
  }

  private applyLabelScale(): void {
    const step = LABEL_SCALE_STEPS[this.labelScale];
    const host = this.labelRenderer.domElement;
    host.dataset.labelScale = this.labelScale;
    host.style.setProperty('--scene-label-scale', String(step.factor));
    host.style.setProperty('--scene-label-veil', String(step.veil));
  }

  setFramingCues(cues: readonly Cue[], steps: readonly (readonly Cue[])[] = []): void {
    this.invalidate();
    this.rig.setFramingCues(cues, steps);
  }

  /**
   * The camera follows a construction: the figure is fitted (as «Вписать фигуру» does) when some
   * of the points it created are off the canvas, and nothing moves when all are in view.
   */
  fitToShow(pointIds: readonly string[]): void {
    this.invalidate();
    const view = this.rig.view();
    const spots = this.figure.points
      .filter((point) => pointIds.includes(point.id))
      .map((point) => new THREE.Vector3(...point.xyz).project(view));
    if (leavesView(spots)) this.fitView();
  }

  /** Fit the current figure without changing document or presentation state. */
  fitView(): void {
    this.invalidate();
    const windows = this.figure.sections.filter((section) => section.window).flatMap((section) => section.corners);
    this.rig.fitView(this.cueLayer.cues, this.foldLayer.active ? () => this.foldLayer.fit() : null, windows);
  }

  /** The frame widens for steps that draw farther out than it reaches (`CameraRig.widenFor`). */
  widenFor(cues: readonly Cue[]): void {
    this.invalidate();
    this.rig.widenFor(cues);
  }

  resetView(): void {
    this.invalidate();
    this.rig.resetView();
  }

  /** The isometry and the four looks along an axis (`CameraRig.setStandardView`). */
  setStandardView(view: StandardView, automatic = false, intoDrawers = false): void {
    this.invalidate();
    this.rig.setStandardView(view, automatic, intoDrawers);
  }

  /** Fly the camera round to look along `direction` — the viewpoint of a solution step (`CameraRig.flyAlong`). */
  flyAlong(direction: Vec, options: { up?: Vec | null; aim?: Vec | null; cover?: (() => SideCover) | null } = {}): void {
    this.invalidate();
    this.rig.flyAlong(direction, options);
  }

  /** A drawer opened or closed by the teacher's own control: an untouched automatic frame follows it. */
  refitToDrawers(follow = true): void {
    this.invalidate();
    this.rig.refitToDrawers(follow);
  }

  /**
   * The canvas changed shape on purpose — the walkthrough card takes its right side or gives it back.
   * The container is measured here, not left to its `ResizeObserver`, so the frame is fitted to the
   * new aspect instead of to the old one and then rescaled.
   */
  refitToLayout(): void {
    this.invalidate();
    this.resize();
    this.rig.refitToLayout();
  }

  /** Perspective or the textbook's parallel projection — a drawing convention saved with the lesson. */
  setProjection(projection: Projection): void {
    this.invalidate();
    if (!this.rig.setProjection(projection)) return;
    // The eye changes kind, so every hidden line and a round body's outline is worked out
    // again — the outline even with dashing off, which is why this is not left to the loop.
    this.dashing.invalidate();
    this.labels.dirty = true;
    this.dashing.apply();
  }
  /**
   * Fly to the school view of a face (`frontViewOffset`): the face in front, its top and
   * side neighbours visible, the figure centred. Nothing while the figure is unfolded.
   */
  turnToFace(ids: readonly string[], options: { cover?: (() => SideCover) | null } = {}): void {
    this.invalidate();
    if (this.foldLayer.active) return;
    const key = [...ids].sort().join('|');
    const face = this.figure.faces.find((candidate) => [...candidate.ids].sort().join('|') === key);
    if (!face) return;
    const centre = centroid(this.figure.points.filter((p) => p.role === 'vertex').map((p) => p.xyz as Vec));
    const normal = outwardNormal(face.corners as Vec[], centre);
    if (!normal) return;
    const current = toTriple(this.rig.camera.position.clone().sub(this.rig.controls.target));
    const offset = frontViewOffset(normal, current);
    if (!offset) return;
    this.flyAlong(scaleVec(offset, -1), { aim: toTriple(this.sceneCentre), cover: options.cover });
  }

  // ────────────────────────────── construction ──────────────────────────────

  /**
   * The figure's box together with the bodies — the common source of truth for the camera
   * (`updateBounds`) and for the grid with the axes (`rebuildGridAndAxes`). Previously each of
   * them had its own copy of this computation with its own fallback for the empty scene — they
   * diverged, and a transition to a figure without points and bodies gave either an orbit
   * centre away from the origin or axes one cell long. The empty and boundary cases (the
   * origin inside the box) are decided by `resolveFigureBox` — in numbers, without three.js,
   * and therefore checked by sweeping over figures in
   * `axes.test.ts`.
   */
  private figureBox(): THREE.Box3 {
    const resolved = renderedBox(this.figure);
    return new THREE.Box3(new THREE.Vector3(...resolved.min), new THREE.Vector3(...resolved.max));
  }

  /** The scene holds no figure (`isFigureless`): its frame is the lesson's room, grown only by what leaves it. */
  private get figureless(): boolean {
    return isFigureless(this.figure.points, this.figure.bodies.length);
  }

  private updateBounds(): void {
    const box = this.figureBox();
    const bounds = { min: box.min.toArray(), max: box.max.toArray() };
    this.sceneBox = box;
    this.sceneCentre = box.getCenter(new THREE.Vector3());
    this.sceneRadius = boxRadius(bounds);
    this.sceneUnit = figureUnit(bounds, this.figureless);
  }

  /** The scene's characteristic size — the thickness and the size of arrows and labels depend on it. */
  private get unit(): number {
    return this.sceneUnit;
  }

  /** The unit vectors i, j, k are on the drawing: their switch is on, the axes are shown (the scale rule is `drawnFlags`) and a unit is long enough on the screen. */
  private get unitVectorsShown(): boolean {
    return unitVectorsDrawn(this.flags) && this.unitVectorsLong;
  }

  /** How many pixels one unit of the frame takes at the origin, in the camera drawn now. */
  private pixelsPerUnit(): number {
    const view = this.rig.view();
    const height = this.container.clientHeight;
    if (view instanceof THREE.OrthographicCamera) return height / (view.top - view.bottom);
    const distance = Math.max(view.position.length(), 1e-9);
    return height / (2 * Math.tan((this.rig.camera.fov * Math.PI) / 360) * distance);
  }

  /** Draws the unit vectors again, or stops drawing them, as the camera makes a unit longer or shorter than a readable arrow. */
  private syncUnitVectorLength(): void {
    const pixels = this.pixelsPerUnit();
    const long = unitVectorsLongEnough(this.unitVectorsLong, pixels);
    if (long === this.unitVectorsLong || !(pixels > 0)) return;
    this.unitVectorsLong = long;
    this.callbacks.onUnitVectorsLength?.(long);
    if (unitVectorsDrawn(this.flags)) this.rebuildGridAndAxes();
  }

  /** The axes as they are clicked: the drawn spans while the axes are shown, none while they are hidden (D-073). */
  /** The grid as it is pressed: a target while it is drawn and the scene holds no figure; a hidden grid is no active area. */
  private syncGridPicking(): void {
    this.picker.gridHalf = this.flags.grid && this.figureless ? this.gridHalf : null;
  }

  private syncAxisPicking(): void {
    this.picker.axisSpans = axisPickSpans(this.axisExtent, this.flags.axes);
  }

  /** The grid: lines of the plane z = 0 at every multiple of the cell, in one geometry. */
  private gridLines(plan: GridPlan): THREE.LineSegments {
    const positions: number[] = [];
    for (const x of gridLinePositions(plan.halfX, plan.step)) positions.push(x, -plan.halfY, 0, x, plan.halfY, 0);
    for (const y of gridLinePositions(plan.halfY, plan.step)) positions.push(-plan.halfX, y, 0, plan.halfX, y, 0);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    const material = new THREE.LineBasicMaterial({ color: PALETTE.grid, transparent: true, opacity: 0.55 });
    return new THREE.LineSegments(geometry, material);
  }

  private rebuildGridAndAxes(): void {
    // The same box as the camera's (`figureBox`) — round bodies measure the axes on a par with
    // vertices, and an empty scene gives a box symmetric about the origin instead of one
    // degenerate to a point, because of which the axes collapsed to a single cell.
    const box = this.figureBox();
    // The cell of the grid and the step of the marks on the axes: one rule of the figure's size (`gridScale.ts`).
    const step = gridStep(this.sceneRadius, this.figureless);
    const plan = gridPlan({ min: box.min.toArray(), max: box.max.toArray() }, step);

    // The axis runs from the figure's edge to the figure's edge with a small overshoot: the arrow
    // stands beyond the body, not inside it, and falls in the «fit to view» frame together with
    // its letter. The rule itself lives in `axes.ts` — in numbers, without a scene, and is
    // therefore checked by sweeping over figures.
    const unitVectors = this.unitVectorsShown;
    const frame: AxisFrame = frameWithUnitVectors(
      {
        min: [box.min.x, box.min.y, box.min.z],
        max: [box.max.x, box.max.y, box.max.z],
        centre: [this.sceneCentre.x, this.sceneCentre.y, this.sceneCentre.z],
        radius: this.sceneRadius,
        unit: this.unit,
        step,
      },
      unitVectors,
    );
    this.axisExtent = axisExtents(frame);
    this.syncAxisPicking();
    const labelGap = this.unit * 0.1;
    const axes: {
      dir: THREE.Vector3;
      color: number;
      label: string;
      tick: THREE.Vector3;
      forward: number;
      backward: number;
      headHeight: number;
    }[] = [
      { dir: new THREE.Vector3(1, 0, 0), color: PALETTE.axisX, label: 'x', tick: new THREE.Vector3(0, 0, 1) },
      { dir: new THREE.Vector3(0, 1, 0), color: PALETTE.axisY, label: 'y', tick: new THREE.Vector3(0, 0, 1) },
      { dir: new THREE.Vector3(0, 0, 1), color: PALETTE.axisZ, label: 'z', tick: new THREE.Vector3(1, 0, 0) },
    ].map((axis, index) => {
      const coordinate = index as 0 | 1 | 2;
      const span = this.axisExtent[coordinate];
      return {
        ...axis,
        forward: span.forward,
        backward: span.backward,
        headHeight: axisHeadHeight(frame, coordinate, span.forward, this.drawScale),
      };
    });

    // While a point is dragged the scene bounds breathe every frame, and a grid with ticks
    // and arrows costs more than everything else together. We rebuild it only when the cell
    // changed, the scale moved noticeably, or an axis grew by half a division.
    const numbers = axisNumbersDrawn(this.flags);
    const key = `${this.axisUnit}|${step}|${plan.halfX}|${plan.halfY}|${this.drawScale}|${unitVectors}|${numbers}|${axes.map((axis) => `${axis.forward}:${axis.backward}:${axis.headHeight < this.unit * 0.07 * this.drawScale ? axis.headHeight.toFixed(3) : 'full'}`).join(',')}`;
    if (this.axesKey === key && Math.abs(this.unit / this.gridUnit - 1) < 0.02) return;
    this.gridHalf = { x: plan.halfX, y: plan.halfY };
    this.gridSpan = Math.max(plan.halfX, plan.halfY);
    this.gridUnit = this.unit;
    this.axesKey = key;

    this.clear(this.groups.grid);
    this.clear(this.groups.axes);
    this.labels.setOriginLabel(null);

    this.groups.grid.add(this.gridLines(plan));

    for (const axis of axes) {
      const end = axis.dir.clone().multiplyScalar(axis.forward);
      const start = axis.dir.clone().multiplyScalar(-axis.backward);
      // Where an axis runs along the figure's own edge (a cube standing on the origin) it is drawn
      // faint over the stretch the figure occupies, and in full only outside it: the arrow then
      // grows out of the figure's corner instead of making the edge itself read as a vector.
      const index = axis.label === 'x' ? 0 : axis.label === 'y' ? 1 : 2;
      const through = Math.min(axis.forward, Math.max(box.max.getComponent(index), 0));
      if (through > 1e-6 && through < axis.forward) {
        this.groups.axes.add(this.kit.fatLine([start, new THREE.Vector3()], axis.color, 1.7));
        const inside = this.kit.fatLine([new THREE.Vector3(), axis.dir.clone().multiplyScalar(through)], axis.color, 1.4);
        inside.material.transparent = true;
        inside.material.opacity = 0.35;
        this.groups.axes.add(inside);
        this.groups.axes.add(this.kit.fatLine([axis.dir.clone().multiplyScalar(through), end], axis.color, 1.7));
      } else {
        this.groups.axes.add(this.kit.fatLine([start, end], axis.color, 1.7));
      }
      if (axis.headHeight > 0) this.groups.axes.add(this.kit.arrowHead(end, axis.dir, axis.color, axis.headHeight));
      const label = makeLabel(
        this.axisUnit ? `${axis.label}, ${this.axisUnit}` : axis.label,
        end.clone().addScaledVector(axis.dir, labelGap),
        'axis',
      );
      label.element.dataset.axisLabel = axis.label;
      this.groups.axes.add(label);

      // The marks at the multiples of the grid's step as one geometry — so that the scale is visible but the scene stays light.
      const ticks: number[] = [];
      const half = this.unit * 0.02;
      for (const k of tickMarks(axis.backward, axis.forward, step)) {
        const at = axis.dir.clone().multiplyScalar(k);
        const from = at.clone().addScaledVector(axis.tick, -half);
        const to = at.clone().addScaledVector(axis.tick, half);
        ticks.push(from.x, from.y, from.z, to.x, to.y, to.z);
      }
      const tickGeometry = new THREE.BufferGeometry();
      tickGeometry.setAttribute('position', new THREE.Float32BufferAttribute(ticks, 3));
      this.groups.axes.add(new THREE.LineSegments(tickGeometry, new THREE.LineBasicMaterial({ color: axis.color })));
      if (numbers) this.addTickNumbers(axis, step);
    }

    if (unitVectors) this.addUnitVectors(axes.map((axis) => axis.color));

    const originLabel = makeLabel('O', new THREE.Vector3(-this.unit * 0.075, -this.unit * 0.075, -this.unit * 0.04), 'axis');
    originLabel.element.dataset.axisLabel = 'O';
    // The origin is read from the back desk together with the vertices, so its label
    // is as dense as theirs — not a faded axis letter.
    originLabel.element.classList.add('scene-label--origin');
    this.groups.axes.add(originLabel);
    this.labels.setOriginLabel(originLabel);
    this.labels.syncOrigin();
    this.groups.axes.visible = this.flags.axes;
    this.groups.grid.visible = this.flags.grid;

    // The grid and axes are decoration: a drawn segment lying on a coordinate axis must
    // remain visible over it. So they are drawn first and do not write depth.
    for (const group of [this.groups.grid, this.groups.axes]) {
      group.traverse((node) => {
        node.renderOrder = -1;
        const material = (node as Partial<THREE.Mesh>).material;
        if (!material) return;
        for (const single of Array.isArray(material) ? material : [material]) single.depthWrite = false;
      });
    }
  }

  /**
   * The numbers on the ticks of one axis, as labels that stand beside their ticks: below a horizontal
   * axis, left of the vertical one. The ticks are few by construction (`tickMarks`); the label layer thins
   * what is left to the room on screen (`LabelLayer.layout`).
   */
  private addTickNumbers(
    axis: { dir: THREE.Vector3; label: string; forward: number; backward: number; headHeight: number },
    step: number,
  ): void {
    for (const k of tickMarks(axis.backward, axis.forward, step)) {
      // The number of a tick under the arrowhead would be written over it.
      if (axis.forward - k < axis.headHeight) continue;
      const label = makeLabel(decimalLabel(String(k)), axis.dir.clone().multiplyScalar(k), 'tick');
      if (axis.label === 'z') label.center.set(1.6, 0.5);
      else label.center.set(0.5, 1.35);
      label.element.dataset.tickAxis = axis.label;
      label.element.dataset.tickValue = String(k);
      this.groups.axes.add(label);
    }
  }

  /**
   * i, j, k: the frame's own unit vectors, bold arrows from O along the axes in the axes' colours,
   * the letter with an arrow over it beside each tip. Drawn into the axes group, so they go
   * with the axes and are not scene objects (D-102).
   */
  private addUnitVectors(colors: readonly number[]): void {
    const head = Math.min(this.unit * 0.09 * this.drawScale, 0.4);
    for (const [index, arrow] of unitVectorArrows().entries()) {
      const from = new THREE.Vector3(...arrow.from);
      const to = new THREE.Vector3(...arrow.to);
      const direction = to.clone().sub(from);
      this.groups.axes.add(this.kit.fatLine([from, to.clone().addScaledVector(direction, -head * 0.5)], colors[index], 3.4));
      this.groups.axes.add(this.kit.arrowHead(to, direction, colors[index], head));
      const label = makeLabel(arrow.name, new THREE.Vector3(...unitVectorLabelAnchor(arrow, head * 0.9, head * 0.6)), 'axis');
      label.element.dataset.unitVector = arrow.name;
      label.element.dataset.unitAxis = arrow.axis;
      label.element.classList.add('scene-label--vector');
      this.groups.axes.add(label);
    }
  }

  private rebuildFigure(): void {
    this.pickRevision++;
    this.clear(this.groups.faces);
    this.clear(this.groups.sectionFill);
    this.clear(this.groups.edges);
    this.clear(this.groups.vertices);
    this.clear(this.groups.pick);
    this.picker.segmentSpans.length = 0;
    this.picker.markSpans.length = 0;

    for (const face of this.figure.faces) {
      if (face.corners.length < 3) continue;
      const geometry = fanGeometry(face.corners);
      // A filled face takes its own colour and a noticeably denser fill: the point of the
      // fill is «this face», and it must be visible from the back desk.
      const material = new THREE.MeshStandardMaterial({
        color: face.color ?? PALETTE.face,
        transparent: true,
        opacity: face.color === undefined ? 0.2 : 0.45,
        side: THREE.DoubleSide,
        roughness: 0.9,
        metalness: 0,
        depthWrite: false,
      });
      this.groups.faces.add(new THREE.Mesh(geometry, material));

      // Double-sided on purpose: the vertex order of the template's faces is not consistent in
      // one direction, and a single-sided material made some faces invisible to the ray — a click
      // on them hit nothing. Which face is nearer is resolved below, by distance.
      const pickMesh = new THREE.Mesh(geometry.clone(), new THREE.MeshBasicMaterial({ visible: false, side: THREE.DoubleSide }));
      pickMesh.userData = { kind: 'face', ids: face.ids, corners: face.corners };
      this.groups.pick.add(pickMesh);
    }

    // A polyhedron on points is drawn as a body: translucent faces in `groups.faces`, so that
    // "Fill surfaces" and folding treat them like the figure's. The pickers retain each face and its owner; `picker.ts` lets them in only while the fill is shown.
    for (const polyhedron of this.figure.polyhedra) {
      for (const face of polyhedron.faces) {
        if (face.corners.length < 3) continue;
        const geometry = fanGeometry(face.corners);
        this.groups.faces.add(
          new THREE.Mesh(
            geometry,
            new THREE.MeshStandardMaterial({
              color: polyhedron.fill,
              transparent: true,
              opacity: 0.2,
              side: THREE.DoubleSide,
              roughness: 0.9,
              metalness: 0,
              depthWrite: false,
            }),
          ),
        );
        const area = new THREE.Mesh(geometry.clone(), new THREE.MeshBasicMaterial({ visible: false, side: THREE.DoubleSide }));
        area.userData = { kind: 'polyhedron', id: polyhedron.id, ids: [...face.ids] };
        this.groups.pick.add(area);
      }
    }

    for (const segment of this.figure.segments) {
      const from = new THREE.Vector3(...segment.a);
      const to = new THREE.Vector3(...segment.b);
      const isDrawn = segment.kind === 'drawn';
      // A side of a polyhedron on points is a body's edge: the thin line of the figure's own.
      const width = (isDrawn && segment.polyhedron === undefined ? 4.4 : 2.4) * (segment.bold ? 1.85 : 1);

      // A vector ends in an arrowhead, so the line does not reach the end. For an edge it
      // does: the edge's end is a vertex where other edges meet, and a shortened line would
      // leave a hole in the wireframe. An edge is drawn whole, and the arrowhead is
      // placed right at the vertex.
      const direction = to.clone().sub(from);
      const head =
        segment.arrow && direction.lengthSq() > 1e-12 ? Math.min(this.unit * 0.075 * this.drawScale, direction.length() * 0.28) : 0;
      const tip = head > 0 && isDrawn ? to.clone().addScaledVector(direction.clone().normalize(), -head * 0.9) : to;
      const arrow = head > 0 ? this.kit.arrowHead(to, direction.clone().normalize(), segment.color, head) : null;
      if (arrow) this.groups.edges.add(arrow);

      // Solid and dashed copies are built at once, and visibility is toggled:
      // a material's `dashed` is a define in the shader, and changing it on every camera
      // turn would mean rebuilding the program several times per revolution.
      const solid = this.kit.fatSegments([[from, tip]], segment.color, width);
      const dashed = this.kit.fatSegments([[from, tip]], segment.color, width, true, false, 1.65);
      this.groups.edges.add(solid);
      this.groups.edges.add(dashed);
      this.dashing.lines.push({ segment, from: toTriple(from), to: toTriple(tip), solid, dashed, arrow });

      // The extension is drawn dotted beyond both ends — that is how it is drawn on a board,
      // to find an intersection outside the figure. The dotted line can be clicked: the picker
      // is stretched to the same length. The dashes carry the line's own thickness: “Make the
      // line bold” has to make a line bold, not the middle of one.
      const [tail, beyond] = this.lineSpan(segment, from, to);
      if (tail !== from || beyond !== to) {
        this.groups.edges.add(this.kit.fatLine([tail, from], segment.color, width, true));
        this.groups.edges.add(this.kit.fatLine([to, beyond], segment.color, width, true));
      }
      this.picker.segmentSpans.push({
        id: segment.id,
        a: toTriple(tail),
        b: toTriple(beyond),
        ...(segment.routePoint === undefined ? {} : { route: true as const }),
      });
    }

    this.clear(this.groups.bodyFill);
    this.clear(this.groups.bodyOutline);
    for (const body of this.figure.bodies) {
      const mesh = solidMesh(body.solid);
      if (mesh) {
        mesh.userData.foldBodyId = body.id;
        this.groups.bodyFill.add(mesh);
        // A separate invisible mesh for the ray: the visible one has depth writing off and
        // transparency on, and the picker needs only the shape.
        const picker = solidPickerMesh(body.solid);
        if (picker) {
          picker.userData = { kind: 'body', id: body.id };
          this.groups.pick.add(picker);
        }
      }
      // The outline — the bases plus the silhouette generators — is drawn as lines over the surface:
      // it is what reads as the drawing, while the translucent mesh only gives the body volume.
      // The pieces themselves are assigned by `applyDashed`, when it is known where one looks from.
      const width = 3.4 * (body.bold ? 1.85 : 1);
      const solid = this.kit.fatSegments([], body.color, width);
      const dashed = this.kit.fatSegments([], body.color, width, true, false, 1.2);
      solid.userData.foldBodyId = body.id;
      dashed.userData.foldBodyId = body.id;
      this.groups.bodyOutline.add(solid);
      this.groups.bodyOutline.add(dashed);
      this.dashing.bodyOutlines.push({ body, solid, dashed, spans: [] });
    }

    // Section: the outline through the ordinary visibility pipeline plus a translucent fill.
    //
    // The fill deliberately does not obey the «Surface fill» switch. That switch is about the
    // body's opacity, while a section is the teacher's own mark: a wireframe figure with a
    // filled section is exactly how a textbook draws it. What is drawn stays clickable (D-073),
    // so together with the fill its picker stays in place.
    const planar: (RenderSection & { kind?: 'polygon' })[] = [...this.figure.sections, ...(this.figure.polygons ?? [])];
    for (const section of planar) {
      const kind = section.kind ?? 'section';
      const width = 3.6 * (section.bold ? 1.85 : 1);
      // A round section arrives as a centre, a normal and a radius — like a face's circle, and
      // for the same reason: a polyline is a way to draw, not what a circle is. It is built here,
      // and the fill is by the same fan as for a polygon.
      const path = section.circle ? circlePath(section.circle.center, section.circle.normal, section.circle.radius, CIRCLE_STEPS) : null;
      const corners = path ?? section.corners;
      // An oblique section: the chords across a base are its sides, and the sampled spans of its curve
      // are drawn beside them, each with the point of the curve its visibility is asked at.
      const sides: { a: Vec; b: Vec; mid?: Vec }[] = path
        ? pathSpans(path).map(([a, b]) => ({ a, b }))
        : [...section.sides, ...(section.curve?.spans ?? []).map((span) => ({ a: span.from, b: span.to, mid: span.mid }))];
      for (const side of sides) {
        const from = new THREE.Vector3(...side.a);
        const to = new THREE.Vector3(...side.b);
        if (from.distanceToSquared(to) < 1e-12) continue;
        const solid = this.kit.fatSegments([[from, to]], section.color, width);
        const dashed = this.kit.fatSegments([[from, to]], section.color, width, true, false, 1.65);
        this.groups.edges.add(solid, dashed);
        this.dashing.sectionLines.push({
          from: toTriple(from),
          to: toTriple(to),
          solid,
          dashed,
          ...(section.circle === undefined ? {} : { arc: section.circle }),
          ...(section.curve === undefined || side.mid === undefined
            ? {}
            : { surface: { solid: section.curve.solid, bodyId: section.curve.bodyId, mid: side.mid } }),
        });
        this.groups.pick.add(this.sectionPicker(from, to, section.id, section.window === true, kind));
      }
      if (corners.length >= 3) {
        this.groups.sectionFill.add(
          new THREE.Mesh(
            fanGeometry(corners),
            new THREE.MeshBasicMaterial({
              color: section.color,
              transparent: true,
              // Planes stand in numbers around one figure, so each of them is a lighter wash than a section.
              // On the dark canvas a wash of orange over navy only darkens it into a slab: the window adds light instead.
              opacity: section.window ? (canvasIsDark() ? 0.16 : 0.1) : 0.22,
              blending: section.window && canvasIsDark() ? THREE.AdditiveBlending : THREE.NormalBlending,
              side: THREE.DoubleSide,
              depthWrite: false,
            }),
          ),
        );
        const area = new THREE.Mesh(fanGeometry(corners), new THREE.MeshBasicMaterial({ visible: false, side: THREE.DoubleSide }));
        area.userData = { kind, id: section.id, area: true, ...(section.window ? { window: true } : {}) };
        this.groups.pick.add(area);
      }
    }

    // A teacher's mark is a few short strokes beside the lines it speaks of, solid and heavier than the edges
    // even where it stands on a hidden line: a tick that sinks between the dashes of its edge cannot be read.
    // Each link of a stroke is a thin target of the picker: only what is drawn here can be pressed (D-073).
    for (const mark of this.figure.marks) {
      for (const stroke of mark.strokes) {
        for (let index = 0; index + 1 < stroke.length; index += 1) {
          const from = new THREE.Vector3(...stroke[index]);
          const to = new THREE.Vector3(...stroke[index + 1]);
          if (from.distanceToSquared(to) < 1e-12) continue;
          this.groups.edges.add(this.kit.fatSegments([[from, to]], mark.color, 4.2));
          this.picker.markSpans.push({ id: mark.id, a: toTriple(from), b: toTriple(to) });
        }
      }
    }

    for (const circle of this.figure.circles) {
      const path = circlePath(circle.center, circle.normal, circle.radius, CIRCLE_STEPS);
      if (path.length < 3) continue;
      const spans = pathSpans(path);
      const width = 3.4 * (circle.bold ? 1.85 : 1);
      const toPair = ([from, to]: readonly [Vec, Vec]) => [new THREE.Vector3(...from), new THREE.Vector3(...to)] as const;
      const solid = this.kit.fatSegments(spans.map(toPair), circle.color, width);
      const dashed = this.kit.fatSegments(spans.map(toPair), circle.color, width, true, false, 1.2);
      this.groups.edges.add(solid);
      this.groups.edges.add(dashed);
      this.dashing.circleLines.push({ circle, spans, solid, dashed });
      for (const [from, to] of spans) {
        this.groups.pick.add(this.circlePicker(new THREE.Vector3(...from), new THREE.Vector3(...to), circle.id));
      }
    }

    // The dot and the sphere that takes a click at it keep their ratio: a marker
    // enlarged for the back row that answered only its former, smaller area would be
    // teaching the class to aim beside it.
    const vertexRadius = this.unit * 0.017 * this.drawScale;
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
      this.groups.vertices.add(mesh);

      const picker = new THREE.Mesh(new THREE.SphereGeometry(vertexRadius * 2.8, 10, 8), new THREE.MeshBasicMaterial({ visible: false }));
      picker.position.copy(position);
      picker.userData = { kind: 'point', id: point.id };
      this.groups.pick.add(picker);
    }

    this.labels.syncPoints();
    this.groups.labels.visible = this.flags.labels;
    this.groups.faces.visible = this.flags.faces;
    this.groups.bodyFill.visible = this.flags.faces;
    this.dashing.refresh();
    this.rebuildMarkers();
    this.highlights.rebuild();
    this.rebuildMeasure();
  }

  /**
   * Where the number stands: at the middle of the line, at the centre of the face,
   * lifted off the object away from the centre of the drawing by the same rule that
   * keeps a vertex name off its vertex. It shares `labelsGroup` with those names, so
   * the screen-space layout moves it out of their way and the camera never turns it
   * over: a CSS2D label always faces the viewer.
   */
  private rebuildMeasure(): void {
    const anchor = this.measureText === null ? null : this.measureAnchor();
    this.labels.setMeasure(this.measureText, anchor, anchor ? this.measureSpan : null);
  }

  private measureAnchor(): THREE.Vector3 | null {
    const selection = this.primarySelection;
    this.measureSpan = null;
    if (!selection) return null;
    if (selection.kind === 'face') {
      const at = this.highlights.anchorOf(selectionKey(selection));
      if (!at) return null;
      // The centre of a face lies on the face: the same step out of the figure that
      // keeps a vertex name off its vertex lifts the area off the surface it measures.
      const offset = at.clone().sub(this.sceneCentre);
      if (offset.lengthSq() < 1e-9) offset.set(0, 0, 1);
      return at.addScaledVector(offset.normalize(), this.unit * 0.1);
    }
    const segmentId = selection.kind === 'segment' ? selection.id : selection.kind === 'edge' ? `topology-${selection.key}` : null;
    if (!segmentId) return null;
    const segment = this.figure.segments.find((candidate) => candidate.id === segmentId);
    if (!segment) return null;
    const from = new THREE.Vector3(...segment.a);
    const to = new THREE.Vector3(...segment.b);
    if (from.distanceToSquared(to) < 1e-12) return null;
    // The anchor does not move the label off the line — the layout does. Across the line
    // is measured on screen, the only place that knows where the line points at this camera.
    this.measureSpan = [from, to];
    return from.clone().add(to).multiplyScalar(0.5);
  }

  /**
   * Show the figure in an intermediate state between itself and its net (`FoldLayer`).
   * `null` — return to the ordinary view.
   */
  setFold(state: FoldState | null): void {
    this.invalidate();
    this.foldLayer.set(state);
  }

  setPracticeTarget(target: PracticeTarget | null): void {
    this.invalidate();
    if (practiceKey(this.practiceTarget) === practiceKey(target)) return;
    this.practiceTarget = target;
    if (target && !this.practiceMarker) {
      this.practiceMarker = document.createElement('div');
      this.practiceMarker.className = 'practice-point-target';
      this.practiceMarker.setAttribute('aria-hidden', 'true');
      // Beside the label layer rather than inside it: the labels are a layer of their own
      // and everything in it stays under the strips that float over the drawing. The one
      // mark that may never be hidden is the one saying where to press — a request asking
      // for the top edge of a box stands exactly over that edge.
      this.container.appendChild(this.practiceMarker);
    }
    if (this.practiceMarker) this.practiceMarker.hidden = !target;
    if (!target) this.pointer.focusPoint(null);
    this.rebuildMarkers();
    this.ghost.show(null);
  }

  private rebuildMarkers(): void {
    this.clear(this.groups.markers);
    const radius = this.unit * 0.032 * this.drawScale;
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
      // The drag halo is the largest: without an explicit order it would cover the narrower
      // selection and hover halos placed later in the same frame.
      mesh.renderOrder = order;
      this.groups.markers.add(mesh);
    };
    // An interactive board has no cursor, so in drag mode it shows without hover
    // which points can be grabbed at all. Under a finger the halo is drawn out to the real
    // hit zone: promising less than is picked up teaches the user to aim wrong.
    if (this.pointer.dragEnabled) {
      for (const id of this.pointer.draggable.keys()) add(id, PALETTE.draggable, 0.34, 1, 2.4, this.pointer.coarse);
    }
    const asked = this.practiceTarget;
    if (asked?.kind === 'point') add(asked.id, PALETTE.practice, 0.55, 4, 1.6, this.pointer.coarse);
    // The whole line identifies the object; a ring is added only where the picker
    // verifies a press. Named selection stays available when no location is verified.
    if (asked?.kind === 'line') {
      const from = this.positionOf(asked.a);
      const to = this.positionOf(asked.b);
      if (from && to) this.groups.markers.add(this.kit.fatLine([from, to], PALETTE.practice, 7, false, true));
    }
    for (const id of this.selectedIds) add(id, PALETTE.selection, 0.4, 2);
  }

  /**
   * How far to extend a segment beyond each end: to the edge of the frame, but not infinitely —
   * otherwise the dotted line runs out of the canvas, or drags the camera away and gets in the way
   * of looking at the figure itself. And in any case — up to the points that stand on this line: the
   * cutting plane's trace is built just beyond the end, and a dotted line that stops short of it says
   * the point does not lie on the line (`continuationSpans`).
   */
  private extensionSpans(from: THREE.Vector3, to: THREE.Vector3): [number, number] {
    const length = to.distanceTo(from);
    if (length < 1e-6) return [0, 0];
    return continuationSpans(
      toTriple(from),
      toTriple(to),
      this.standingPoints,
      Math.max(this.sceneRadius * 1.2 - length / 2, length * 0.5),
      this.lineFrame,
    );
  }

  /**
   * The whole line as the drawing shows it: a continued one reaches past both ends.
   *
   * Everything that answers for the line asks here — the dashes, the click picker, the
   * selection halo and the hover halo — so that what is drawn, what takes a press and
   * what lights up under it are one and the same object. A halo over the middle alone
   * answered a teacher who pointed at the dashes by lighting up somewhere else.
   *
   * The ends themselves come back when there is no continuation, so the caller can tell
   * the two cases apart without measuring anything.
   */
  private lineSpan(segment: RenderSegment, from: THREE.Vector3, to: THREE.Vector3): [THREE.Vector3, THREE.Vector3] {
    const [before, after] = segment.extend ? this.extensionSpans(from, to) : [0, 0];
    if (before <= 0 && after <= 0) return [from, to];
    const way = to.clone().sub(from).normalize();
    return [from.clone().addScaledVector(way, -before), to.clone().addScaledVector(way, after)];
  }

  /** A thin target along a section side — the same as for a line, and with the same priority. */
  private sectionPicker(from: THREE.Vector3, to: THREE.Vector3, id: string, window: boolean, kind: 'section' | 'polygon'): THREE.Mesh {
    const direction = to.clone().sub(from);
    const length = Math.max(direction.length(), 1e-4);
    const mesh = new THREE.Mesh(
      new THREE.CylinderGeometry(this.unit * 0.035, this.unit * 0.035, length, 8, 1, true),
      new THREE.MeshBasicMaterial({ visible: false }),
    );
    mesh.position.copy(from).addScaledVector(direction, 0.5);
    if (direction.lengthSq() > 1e-12) {
      mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.clone().normalize());
    }
    // A window's side is also searched on the screen (`ScenePicker.pickWindowEdge`), where its drawn line is.
    mesh.userData = { kind, id, ...(window ? { window: true, span: [toTriple(from), toTriple(to)] } : {}) };
    return mesh;
  }

  private circlePicker(from: THREE.Vector3, to: THREE.Vector3, id: string): THREE.Mesh {
    const direction = to.clone().sub(from);
    const length = Math.max(direction.length(), 1e-4);
    const mesh = new THREE.Mesh(
      new THREE.CylinderGeometry(this.unit * 0.035, this.unit * 0.035, length, 8, 1, true),
      new THREE.MeshBasicMaterial({ visible: false }),
    );
    mesh.position.copy(from).addScaledVector(direction, 0.5);
    if (direction.lengthSq() > 1e-12) {
      mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.clone().normalize());
    }
    mesh.userData = { kind: 'circle', id };
    return mesh;
  }

  private positionOf(id: string): THREE.Vector3 | null {
    const point = this.figure.points.find((p) => p.id === id);
    return point ? new THREE.Vector3(...point.xyz) : null;
  }

  /** A ring promises a real ordinary press, including the pointer's current priority. */
  private practiceSpot(target: PracticeTarget): PracticeScreenPoint | null {
    const view = this.rig.view();
    const rect = this.renderer.domElement.getBoundingClientRect();
    const screen = (world: THREE.Vector3): PracticeScreenPoint | null => {
      const at = world.project(view);
      return at.z < -1 || at.z > 1 ? null : [((at.x + 1) * rect.width) / 2, ((1 - at.y) * rect.height) / 2];
    };
    if (target.kind === 'point') {
      const point = this.positionOf(target.id);
      return point ? screen(point) : null;
    }
    const canvas = this.renderer.domElement;
    const accepts = (at: PracticeScreenPoint): boolean => {
      const clientX = rect.left + at[0];
      const clientY = rect.top + at[1];
      // The canvas, rather than a drawer or an overlay button, receives this press.
      if (document.elementFromPoint(clientX, clientY) !== canvas) return false;
      const hit = this.picker.pick({ clientX, clientY, pointerType: this.pointer.coarse ? 'touch' : 'mouse' }, this.pointer.pickOrder);
      return (
        hit?.kind === 'segment' &&
        ((hit.pointIds[0] === target.a && hit.pointIds[1] === target.b) || (hit.pointIds[0] === target.b && hit.pointIds[1] === target.a))
      );
    };
    const key = [
      practiceKey(target),
      this.pickRevision,
      rect.left,
      rect.top,
      rect.width,
      rect.height,
      this.pointer.coarse,
      this.pointer.pickOrder.join(','),
      this.foldLayer.active,
      this.flags.faces,
      ...view.matrixWorld.elements,
      ...view.projectionMatrix.elements,
    ].join('|');
    if (this.practiceSpotCache?.key === key) {
      const cached = this.practiceSpotCache.point;
      // An overlay may move without moving the camera. Never leave its cached ring active.
      return cached && accepts(cached) ? cached : null;
    }
    let point: PracticeScreenPoint | null = null;
    for (const segment of this.figure.segments) {
      if (!((segment.aId === target.a && segment.bId === target.b) || (segment.bId === target.a && segment.aId === target.b))) continue;
      const span = this.picker.segmentSpans.find((candidate) => candidate.id === segment.id);
      if (!span) continue;
      const from = screen(new THREE.Vector3(...span.a));
      const to = screen(new THREE.Vector3(...span.b));
      if (from && to) point = findPracticeSpot(from, to, rect.width, rect.height, accepts);
      if (point) break;
    }
    this.practiceSpotCache = { key, point };
    return point;
  }

  /** How much world a screen radius takes at the distance of this point. */
  private screenRadiusInWorld(at: THREE.Vector3, pixels: number): number {
    return pixels * this.rig.worldPerPixel(at, 1, this.height);
  }

  // ─────────────────────────────── utility ───────────────────────────────

  private get width(): number {
    return Math.max(this.container.clientWidth, 1);
  }

  private get height(): number {
    return Math.max(this.container.clientHeight, 1);
  }

  private resize(): void {
    if (!this.looping || !this.container.isConnected) return;
    this.invalidate();
    const width = this.width;
    const height = this.height;
    // updateStyle is left on: otherwise the canvas stretches to the size
    // in physical pixels and breaks the column layout.
    this.renderer.setSize(width, height);
    this.labelRenderer.setSize(width, height);
    this.rig.setAspect(width, height);
    this.kit.resize(width, height);
    this.labels.dirty = true;
  }

  private markLabelsDirty = (): void => {
    this.labels.dirty = true;
  };

  /** Clearing a group with release of geometries, materials and DOM labels. */
  private clear(group: THREE.Group): void {
    this.kit.clear(group);
  }

  /** Whether the owner shows this scene: the practice board is mounted beside the ordinary one. */
  private active = true;
  /** Whether the drawing is on screen: a hidden canvas is drawn for nobody. */
  private onScreen = true;
  /** Whether frames are being asked for at all — `active` and `onScreen` together. */
  private looping = false;

  setActive(active: boolean): void {
    this.invalidate();
    if (this.active === active) return;
    this.active = active;
    this.syncLoop();
  }

  /**
   * Ask for one drawn frame.
   *
   * The loop draws only what has changed (see `needsRender`), so everything that changes
   * the drawing says so here. Three families do, and together they cover every way the
   * scene can change: the public API — uniformly, on entry, whether or not that
   * particular call moves a pixel; the pointer and keyboard handlers; and the hover
   * helpers the frame's own hover step runs. Camera movement needs no call of its own:
   * `OrbitControls` answers each `update` with whether it moved the camera, which covers
   * the inertia that keeps going after the hand has let go.
   *
   * `handlePointerMove` is deliberately absent from that list. A pointer crossing the
   * drawing without touching anything must not cost a frame, and everything it does
   * change goes through the hover step of `PointerController` or the preview ghost, which
   * do call this.
   */
  invalidate(): void {
    this.needsRender = true;
    // Public scene updates and React commits include layout/overlay changes, even
    // when they leave the camera alone. A new receiving area gets a fresh search.
    this.practiceSpotCache = null;
  }

  /**
   * Start or stop the frame loop to match the two reasons for having one.
   *
   * Both conditions are held by other people — the owner mounts a second board for
   * practice and hands frames to one of them, and the layout hides the figure when the
   * centre is too narrow for two drawings — so neither may overwrite the other's answer.
   * A resumed loop measures the container first: it may well have changed shape while
   * nobody was drawing it.
   */
  private syncLoop(): void {
    const looping = this.active && this.onScreen;
    if (this.looping === looping) return;
    this.looping = looping;
    if (looping) {
      this.invalidate();
      this.resize();
      this.animate();
      return;
    }
    cancelAnimationFrame(this.frameHandle);
    this.frameHandle = 0;
    this.pointer.suspend();
  }

  private animate = (): void => {
    if (!this.looping) return;
    this.frameHandle = requestAnimationFrame(this.animate);
    // Hover is resolved once per frame rather than once per movement: there is nothing
    // to answer a movement with in between two frames.
    this.pointer.applyPendingHover();
    // A flight to a step's viewpoint draws every frame while it runs, and only then.
    if (this.rig.flying) this.rig.advanceFlight(performance.now());
    // The orbit keeps going after the hand has let go, and `update` answers whether that
    // inertia moved the camera in this frame.
    if (this.rig.controls.update()) this.needsRender = true;
    // Labels are laid out inside the frame, so an unfinished layout is a frame to draw.
    if (this.labels.dirty) this.needsRender = true;
    if (!this.needsRender) return;
    this.needsRender = false;
    this.syncUnitVectorLength();
    // Dashing depends on where one looks from, so it is checked every frame —
    // but the recomputation itself runs only if the camera has moved.
    if (this.flags.dashed) this.dashing.apply();
    else this.dashing.follow();
    if (this.foldLayer.active) this.foldLayer.hideBodies();
    const view = this.rig.view();
    this.renderer.render(this.scene, view);
    this.labelRenderer.render(this.scene, view);
    this.labels.layout();
    if (this.practiceMarker && this.practiceTarget) {
      const asked = this.practiceTarget;
      const at = this.practiceSpot(asked);
      this.practiceMarker.hidden = !at;
      if (at) {
        this.practiceMarker.style.left = `${at[0]}px`;
        this.practiceMarker.style.top = `${at[1]}px`;
        this.practiceMarker.dataset.point = practiceKey(asked);
      }
    }
  };
}
