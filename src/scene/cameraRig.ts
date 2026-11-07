/**
 * The camera of the scene: the orbit rig, the parallel camera derived from it, and everything that
 * decides where the rig stands — standard views, fitting, flights to a step's viewpoint, the screen
 * shift beside a drawer, the automatic frame, and reframing when the container changes shape.
 *
 * One perspective camera, the rig, is what `OrbitControls`, fitting, flights and the fold drive in
 * both projections. In parallel projection an orthographic camera is derived from the rig on every
 * draw and pick (`view()`); the shared visibility rule is asked with `eye()`. The numbers that decide
 * where the camera stands live in `frame.ts`, `flight.ts`, `autoFrame.ts` and `parallelCamera.ts`,
 * apart from the scene; this class holds their state and applies them. See «The camera frame» in
 * `docs/architecture/scene.md`.
 */

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import type { Vec } from '../geometry/vec';
import type { Eye } from '../geometry/visible';
import { AutoFrame } from './autoFrame';
import { readableCueDirection } from './cueView';
import { cueFramePoints, cueFrameRadius, CueFramePreparation, openingFramePoints } from './cueFrame';
import { worldPerPixelAt, worldPerPixelParallel } from './dragGuard';
import { applyScreenShift, planFlight, type Flight } from './flight';
import {
  fitDistance as frameFitDistance,
  parallelHalfHeight,
  projectionSwitchScale,
  reframeScale,
  stripFrame,
  type SideCover,
} from './frame';
import { ISO_READABLE, isometricDirection, planeNormals } from './isoView';
import { eyeOf, syncParallelCamera } from './parallelCamera';
import type { Cue } from '../solve/types';
import type { Projection, StandardView } from './view';
import { MIN_RADIUS } from '../geometry/extent';

/** What the rig frames: the figure's box and the faces and sections its default view must show well. */
interface RigSubject {
  centre: THREE.Vector3;
  box: THREE.Box3;
  /** The radius of the sphere around the figure. */
  radius: number;
  /** The cell of the grid: the parallel camera keeps it between its near and far planes. */
  gridSpan: number;
  faces: readonly (readonly Vec[])[];
  sections: readonly (readonly Vec[])[];
}

/** What the rig needs of the viewport that owns it. */
export interface RigHost {
  /** The canvas the orbit controls listen to. */
  readonly element: HTMLElement;
  size(): { width: number; height: number };
  subject(): RigSubject;
  /** What the open overlay drawers cover of the canvas now (see `setStandardView`). */
  fitCover(): SideCover | undefined;
  /** The fold carries the camera itself: the frame is not made again while it is on. */
  folded(): boolean;
  /** A point being dragged keeps the frame; a refit waits for the end of the gesture. */
  dragging(): boolean;
  /** Asks for a frame. */
  invalidate(): void;
  markLabelsDirty(): void;
  /** The frames the fold recorded: a reframing scales them too, or the animation would undo it. */
  recordedFoldFrames(): { position: THREE.Vector3; target: THREE.Vector3 }[];
}

/** The camera stands no nearer than this many near planes from the orbit centre. */
const NEAREST_SHARE = 4;
/** The camera stands no farther than this share of the far plane from the orbit centre, so the figure stays inside it. */
const FARTHEST_SHARE = 0.4;

export class CameraRig {
  /**
   * The orbit rig: the perspective camera `OrbitControls` moves, and the one every distance
   * rule — the fit, a resize, a flight, the fold — talks about. It is not necessarily the
   * camera the scene is seen through: drawing and picking go through `view()`, and the
   * shared visibility rule is asked with `eye()`.
   */
  readonly camera = new THREE.PerspectiveCamera(42, 1, 0.05, 2000);
  /**
   * The camera of the parallel projection, derived from the rig by `view()` each time the
   * scene is drawn or picked with (`syncParallelCamera`): the rig's orientation and view
   * offset, and the rig's frame at the orbit centre.
   */
  private readonly parallelCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.01, 100);
  readonly controls: OrbitControls;
  /** How the scene is drawn now — see `setProjection`. */
  projection: Projection = 'perspective';

  private framingPoints: ReturnType<typeof cueFramePoints> = [];
  /** What the steps revealed so far added to the frame beyond the opening one; only grows. */
  private widenedPoints: ReturnType<typeof cueFramePoints> = [];
  private readonly framePreparation = new CueFramePreparation();
  /** Whether the camera is still the automatic framing, and for which drawer cover (`refitToDrawers`). */
  private readonly autoFrame = new AutoFrame();
  /** The scene size at the last camera fit. */
  private fittedRadius = 0;
  private cameraGesture: { position: THREE.Vector3; target: THREE.Vector3 } | null = null;
  /**
   * The camera's flight to a step's viewpoint while it lasts (`flyAlong`). The frame loop
   * advances it and asks for frames only while it runs (D-094); every other way of setting
   * the camera — a gesture, a standard view, the fit, the fold — ends it.
   */
  private flight: { plan: Flight; started: number; reach: number } | null = null;
  /**
   * How far right of the canvas middle the orbit centre is drawn, in CSS pixels: non-zero
   * only after a flight that aimed beside an overlay drawer (`flyAlong`).
   */
  private screenShift = 0;
  private screenShiftY = 0;
  /**
   * What the drawers cover of the canvas, read afresh, for as long as the camera stays aimed
   * into what they leave: a canvas that changes shape is aimed again (`resize`).
   */
  private aimCover: (() => SideCover) | null = null;

  constructor(
    private readonly host: RigHost,
    rotateSpeed: number,
  ) {
    this.camera.up.set(0, 0, 1); // in the school coordinate system Oz points up
    this.camera.position.set(12, -16, 11);
    this.parallelCamera.up.set(0, 0, 1);

    this.controls = new OrbitControls(this.camera, host.element);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.rotateSpeed = rotateSpeed;
    // Every update, whoever asks (a fit, a flight, the fold, the orbit's own inertia), clamps against the planes of
    // the figure as it is now: a refit to a figure ten times larger must not be pulled back by the old planes.
    const update = this.controls.update.bind(this.controls);
    this.controls.update = (deltaTime?: number | null): boolean => {
      this.syncDepth();
      return update(deltaTime);
    };
    this.controls.addEventListener('change', this.onChange);
    this.controls.addEventListener('start', this.beginGesture);
    this.controls.addEventListener('change', this.trackGesture);
    this.controls.addEventListener('end', this.endGesture);
  }

  dispose(): void {
    this.controls.removeEventListener('change', this.onChange);
    this.controls.dispose();
  }

  private readonly onChange = (): void => this.host.markLabelsDirty();

  private readonly beginGesture = (): void => {
    // A hand on the orbit takes the camera over: a flight in progress stops where it is.
    this.flight = null;
    this.cameraGesture = { position: this.camera.position.clone(), target: this.controls.target.clone() };
  };

  private readonly trackGesture = (): void => {
    if (
      this.cameraGesture &&
      (this.camera.position.distanceToSquared(this.cameraGesture.position) > 1e-16 ||
        this.controls.target.distanceToSquared(this.cameraGesture.target) > 1e-16)
    ) {
      this.framePreparation.chooseView();
      this.autoFrame.touched();
    }
  };

  private readonly endGesture = (): void => {
    this.trackGesture();
    this.cameraGesture = null;
  };

  // ─────────────────────────────── the camera ───────────────────────────────

  /**
   * The camera the scene is drawn and picked through, brought up to date with the rig: the
   * rig itself in perspective, the camera derived from it in parallel projection. Taken
   * once per method, not per point — deriving it rebuilds its matrices.
   */
  view(): THREE.Camera {
    if (this.projection === 'perspective') {
      this.camera.updateMatrixWorld();
      return this.camera;
    }
    syncParallelCamera(this.camera, this.controls.target, this.parallelReach(), this.parallelCamera);
    return this.parallelCamera;
  }

  /**
   * The radius around `target` that holds everything drawn: the figure and the grid, plus
   * however far the orbit centre has wandered off the figure. The parallel camera keeps it
   * all between its near and far planes (`parallelDepth`).
   */
  parallelReach(target: THREE.Vector3 = this.controls.target): number {
    const subject = this.host.subject();
    return Math.max(subject.radius, subject.gridSpan, MIN_RADIUS) + target.distanceTo(subject.centre);
  }

  /** The eye the shared visibility rule is asked with — the one the drawing is made from. */
  eye(): Eye {
    return eyeOf(this.projection, this.camera);
  }

  /** The derived camera, for the fold's probe of a frame it has not applied. */
  get derivedCamera(): THREE.OrthographicCamera {
    return this.parallelCamera;
  }

  /**
   * A direction from `at` towards the viewer, not normalised: to the rig in perspective,
   * against the view in parallel projection, where the viewer is at infinity.
   */
  towardEye(at: THREE.Vector3): THREE.Vector3 {
    if (this.projection === 'perspective') return this.camera.position.clone().sub(at);
    return new THREE.Vector3(0, 0, 1).applyQuaternion(this.camera.quaternion);
  }

  /**
   * World units one screen pixel spans at `at`, on a surface the ray meets at
   * `cosIncidence`. In perspective it grows with the distance to the rig; in parallel
   * projection it is the same at every depth — the rig's frame at the orbit centre.
   */
  worldPerPixel(at: THREE.Vector3, cosIncidence: number, height: number): number {
    if (this.projection === 'perspective') {
      return worldPerPixelAt({
        distance: this.camera.position.distanceTo(at),
        cosIncidence,
        fov: THREE.MathUtils.degToRad(this.camera.fov),
        height,
      });
    }
    return worldPerPixelParallel({
      halfHeight: parallelHalfHeight(this.camera.position.distanceTo(this.controls.target), this.camera.fov),
      cosIncidence,
      height,
    });
  }

  // ───────────────────────────────── framing ─────────────────────────────────

  /** Whether the camera is still the automatic framing. */
  get isAutomatic(): boolean {
    return this.autoFrame.isAutomatic;
  }

  /** Whether the frame may be made again by itself now: an automatic camera, no fold, no drag. */
  private get mayReframe(): boolean {
    return this.autoFrame.isAutomatic && !this.host.folded() && !this.host.dragging();
  }

  /** The figure was rebuilt: forget what the steps widened the frame by, and prepare the opening frame afresh. */
  forgetFraming(): void {
    this.framingPoints = [];
    this.widenedPoints = [];
    this.framePreparation.reset();
  }

  /** The size the frame was last fitted to, to tell a noticeable growth of the figure from a small edit. */
  get fitted(): number {
    return this.fittedRadius;
  }

  /**
   * Prepare an untouched default view before any step is revealed: the figure, the
   * solution's own cues and the steps that stay near the figure (`openingFramePoints`). A
   * step that reaches farther widens it when it is revealed (`widenFor`).
   */
  setFramingCues(cues: readonly Cue[], steps: readonly (readonly Cue[])[] = []): void {
    const subject = this.host.subject();
    const toTriple = (v: THREE.Vector3): [number, number, number] => [v.x, v.y, v.z];
    this.framingPoints = openingFramePoints(toTriple(subject.centre), subject.radius, cueFramePoints(cues), steps.map(cueFramePoints));
    if (!this.host.folded() && this.framePreparation.prepare(this.framingPoints.length > 0, this.framingRadius())) this.resetView();
  }

  /**
   * Steps are revealed that draw farther out than the frame reaches: the frame widens for
   * them, once, and never back. Only an automatic camera is widened (`AutoFrame`): a view the
   * teacher chose, a step's flight or a folded figure stay where they are, so a far copy may
   * then be cut by the canvas — «вписать» (`fitView`) counts the cues on screen.
   */
  widenFor(cues: readonly Cue[]): void {
    const points = cueFramePoints(cues);
    if (points.length === 0) return;
    const before = this.framingSphere().radius;
    const grown = this.framingSphere([...this.widenedPoints, ...points]).radius;
    if (grown <= before * (1 + 1e-6)) return;
    this.widenedPoints = [...this.widenedPoints, ...points];
    const prepared = this.framePreparation.prepare(true, this.framingRadius());
    if (prepared && this.mayReframe) this.resetView();
  }

  /** «Вписать»: everything on screen, the cues shown now and the windows of planes counting even where `widenFor` made no room for them. */
  fitView(shown: readonly Cue[], foldFit: (() => void) | null, windows: readonly (readonly [number, number, number])[] = []): void {
    this.flight = null;
    this.aimAtWholeCanvas();
    // The windows of planes in space count here too: they never move the automatic frame, and «вписать» is where they come into view.
    this.widenedPoints = [...this.widenedPoints, ...cueFramePoints(shown), ...windows];
    if (foldFit) foldFit();
    else this.resetView();
    this.framePreparation.chooseView();
  }

  /** Does the camera see some section of the figure closer to edge-on than a face may be shown? */
  sectionEdgeOn(): boolean {
    const sight = this.camera.position.clone().sub(this.controls.target).normalize();
    return planeNormals(this.host.subject().sections).some(
      (normal) => Math.abs(normal[0] * sight.x + normal[1] * sight.y + normal[2] * sight.z) < ISO_READABLE,
    );
  }

  /** A section built across the figure while the camera is still the automatic frame and sees it edge-on: frame again. */
  reframeForSection(): boolean {
    if (!this.mayReframe || !this.sectionEdgeOn()) return false;
    this.resetView();
    return true;
  }

  /**
   * Keeps the camera planes on the figure and the camera between them, every frame: a figure that grows or shrinks
   * by an edit or a drag takes its planes with it, and a camera outside them draws nothing — zooming out past the far
   * plane made the figure vanish and zooming in past the near plane cut it away. The distance limits are shares of
   * the planes, so they hold at any size; a folded figure keeps the planes its own frames set.
   */
  syncDepth(): void {
    if (!this.host.folded()) {
      const radius = Math.max(this.framingRadius(), MIN_RADIUS);
      if (this.camera.near !== radius / 200 || this.camera.far !== radius * 60) {
        this.camera.near = radius / 200;
        this.camera.far = radius * 60;
        this.camera.updateProjectionMatrix();
      }
    }
    this.controls.minDistance = this.camera.near * NEAREST_SHARE;
    this.controls.maxDistance = this.camera.far * FARTHEST_SHARE;
  }

  resetView(): void {
    const subject = this.host.subject();
    const radius = Math.max(this.framingRadius(), MIN_RADIUS);
    this.camera.near = radius / 200;
    this.camera.far = radius * 60;
    this.camera.updateProjectionMatrix();
    this.fittedRadius = subject.radius;
    this.setStandardView('iso', true, true);
  }

  /**
   * The sphere the automatic frame fits: the figure and the cues. Before any step reached past
   * the opening frame it is the figure's own sphere with the near cues inside it. Once steps
   * have widened it, it is centred on the box round the figure and everything they drew, not
   * on the figure: one far construction then costs the room on its own side only, and the
   * figure keeps about a quarter more of the canvas.
   */
  framingSphere(widened: readonly (readonly [number, number, number])[] = this.widenedPoints): {
    centre: THREE.Vector3;
    radius: number;
  } {
    const subject = this.host.subject();
    if (widened.length === 0) {
      const centre = subject.centre.clone();
      return { centre, radius: cueFrameRadius([centre.x, centre.y, centre.z], subject.radius, this.framingPoints) };
    }
    const box = subject.box.clone();
    for (const point of [...this.framingPoints, ...widened]) box.expandByPoint(new THREE.Vector3(...point));
    const centre = box.getCenter(new THREE.Vector3());
    const { min, max } = subject.box;
    const corners = [min.x, max.x].flatMap((x) => [min.y, max.y].flatMap((y) => [min.z, max.z].map((z) => [x, y, z] as const)));
    // The farthest of the figure's corners and the cue points from that centre.
    const reach = [...corners, ...this.framingPoints, ...widened].reduce(
      (far, point) => Math.max(far, centre.distanceTo(new THREE.Vector3(...point))),
      0,
    );
    return { centre, radius: Math.max(reach, 1e-6) };
  }

  /** The distance at which the figure fits the frame entirely with a small margin. */
  framingRadius(): number {
    return this.framingSphere().radius;
  }

  fitDistance(radius = this.framingRadius()): number {
    return frameFitDistance(radius, this.camera.fov, this.camera.aspect, this.projection);
  }

  /**
   * The standard views: the isometry and the four looks along an axis.
   *
   * A view along an axis aims a ten-thousandth off that axis rather than exactly at it.
   * Exactly along `Oz` the direction would coincide with `camera.up`, and the orientation
   * of the frame would be undefined — the camera is built by `lookAt`, which returns a
   * degenerate basis on two collinear vectors. The deflection is invisible on screen, and
   * it decides the rotation: the bottom view comes out an exact mirror of the top one
   * instead of a random turn of it.
   */
  setStandardView(view: StandardView, automatic = false, intoDrawers = false): void {
    this.flight = null;
    this.aimAtWholeCanvas();
    if (!automatic) this.framePreparation.chooseView();
    /*
     * The opening frame and the explicit fit (`intoDrawers`) stand the figure in what the
     * overlay drawers leave of the canvas, the way a flat drawing is fitted and a step's
     * flight is aimed (`stripFrame`): on a notebook screen the open task drawer takes a third
     * of the canvas, and a figure fitted to the whole of it had its right third under the
     * panel. The cover is kept as the aim, so a canvas that changes shape is aimed again; a
     * drawer that opens or closes afterwards moves nothing. The standard views the teacher
     * picks keep aiming at the whole canvas, as before.
     */
    const cover = intoDrawers ? (this.host.fitCover() ?? null) : null;
    const { width, height } = this.host.size();
    const strip = cover ? stripFrame(this.camera.fov, width, height, cover, this.projection) : null;
    if (cover) this.autoFrame.framed(cover);
    else this.autoFrame.touched();
    if (cover && strip) {
      this.aimCover = () => this.host.fitCover() ?? cover;
      this.setScreenShift(strip.shift, strip.shiftY);
    }
    const distance = this.fitDistance() * (strip?.scale ?? 1);
    const subject = this.host.subject();
    const directions: Record<StandardView, THREE.Vector3> = {
      // Turned about the vertical when the standard direction leaves a face, or a section, edge-on (`isoView.ts`).
      iso: new THREE.Vector3(...isometricDirection(subject.faces, subject.sections)),
      top: new THREE.Vector3(0.0001, -0.0001, 1),
      bottom: new THREE.Vector3(0.0001, -0.0001, -1),
      front: new THREE.Vector3(0, -1, 0.0001),
      side: new THREE.Vector3(1, 0.0001, 0.0001),
    };
    const target = this.framingSphere().centre;
    this.camera.position.copy(target).addScaledVector(directions[view], distance);
    this.controls.target.copy(target);
    this.controls.update();
  }

  /**
   * Fly the camera round to look along `direction` — the viewpoint of a solution step
   * («Взглянуть …»).
   *
   * The camera orbits the point it looks at, over `FLIGHT_MS` with a slow start and end
   * (`planFlight`); a reader who asked the system for reduced motion gets the end at once.
   * Where the step looks along a line (`aim`), the centre of the orbit slides onto that line
   * so that it is seen end-on, and the camera draws back just enough to keep the figure as
   * far inside the frame as it was. Like a standard view it is the teacher's choice of
   * camera, so a step revealed afterwards does not refit the frame over it. A gesture on
   * the orbit ends the flight where it stands.
   *
   * `cover` reads what overlay drawers take of the canvas's width, in CSS pixels from each
   * edge. The flight then aims at the middle of the rest (`stripFrame`): the orbit centre is
   * drawn off the canvas middle by the camera's principal point (`screenShift`), and the
   * camera stands farther where the rest is narrower than the frame. A canvas that changes
   * shape afterwards is aimed again by the same reading. The ordinary fit, the standard views
   * and the fold keep aiming at the whole canvas, and put the centre back.
   */
  flyAlong(
    direction: Vec,
    options: { up?: Vec | null; aim?: Vec | null; cover?: (() => SideCover) | null; automatic?: boolean } = {},
  ): void {
    if (!options.automatic) {
      this.autoFrame.touched();
      this.framePreparation.chooseView();
    }
    const reducedMotion = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;
    this.aimCover = options.cover ?? null;
    const { width, height } = this.host.size();
    const strip = this.aimCover ? stripFrame(this.camera.fov, width, height, this.aimCover(), this.projection) : null;
    const subject = this.host.subject();
    const plan = planFlight(
      {
        position: this.camera.position.toArray(),
        target: this.controls.target.toArray(),
        shift: this.screenShift,
        shiftY: this.screenShiftY,
      },
      direction,
      {
        up: options.up,
        aim: options.aim,
        figure: { centre: subject.centre.toArray(), radius: Math.max(subject.radius, 1e-6) },
        reducedMotion,
        strip,
      },
    );
    this.flight = plan ? { plan, started: performance.now(), reach: 1 } : null;
    if (this.flight) this.advanceFlight(this.flight.started);
  }

  /** A newly revealed plane turns only an untouched automatic camera. Teacher choices win. */
  revealCues(cues: readonly Cue[]): void {
    if (!this.mayReframe) return;
    const direction = readableCueDirection(cues, this.camera.position.clone().sub(this.controls.target).toArray());
    if (direction) this.flyAlong(direction.map((value) => -value) as unknown as Vec, { automatic: true, cover: this.aimCover });
  }

  /** The viewpoint of a flight in progress is no longer wanted (the fold takes the camera). */
  stopFlight(): void {
    this.flight = null;
  }

  /** Whether a flight is in progress: the frame loop advances it. */
  get flying(): boolean {
    return this.flight !== null;
  }

  /**
   * Draw the orbit centre `shift` CSS pixels right of and `shiftY` below the canvas middle (`applyScreenShift`).
   * Only a flight beside a drawer sets it; everything that frames the figure anew sets it
   * back to zero.
   */
  private setScreenShift(shift: number, shiftY = 0): void {
    if (shift === this.screenShift && shiftY === this.screenShiftY) return;
    this.screenShift = shift;
    this.screenShiftY = shiftY;
    const { width, height } = this.host.size();
    applyScreenShift(this.camera, shift, width, height, shiftY);
    this.host.markLabelsDirty();
  }

  /**
   * A drawer opened or closed by the teacher's own control (`follow`): an untouched automatic frame is made again for what the drawers
   * now leave (the rule lives in `AutoFrame`). A camera the teacher moved, a folded figure and
   * a point being dragged are left alone.
   */
  refitToDrawers(follow = true): void {
    const cover = this.host.fitCover();
    if (!cover || this.host.folded() || this.host.dragging() || !this.autoFrame.needsRefit(cover)) return;
    // A drawer opened by a press on the drawing: the camera stays under the teacher's hand,
    // and the cover it now has is taken as the one the frame was made for.
    if (!follow) {
      this.autoFrame.adopt(cover);
      return;
    }
    this.resetView();
  }

  /**
   * The canvas changed shape on purpose and was measured by the caller: an untouched automatic
   * frame is made again once for the new shape; a camera the teacher has moved, a folded figure
   * and a point being dragged are left alone, as for a drawer. Unlike a drawer this cannot ask
   * `AutoFrame.needsRefit`: the cover does not change, the canvas does.
   */
  refitToLayout(): void {
    if (!this.mayReframe) return;
    this.resetView();
  }

  /** Back to the middle of the whole canvas, where everything but a flight aims. */
  aimAtWholeCanvas(): void {
    this.aimCover = null;
    this.setScreenShift(0);
  }

  /**
   * One frame of the flight. A container resized in the middle of it keeps the reach it was
   * just given (`keepFrameReach` scales `reach`) instead of being pulled back to the
   * distance the flight had planned. Returns whether the flight is still running.
   */
  advanceFlight(now: number): void {
    const flight = this.flight;
    if (!flight) return;
    const elapsed = now - flight.started;
    const pose = flight.plan.poseAt(elapsed);
    this.setScreenShift(pose.shift ?? 0, pose.shiftY ?? 0);
    this.controls.target.set(...pose.target);
    this.camera.position
      .set(...pose.position)
      .sub(this.controls.target)
      .multiplyScalar(flight.reach)
      .add(this.controls.target);
    this.controls.update();
    this.host.markLabelsDirty();
    this.host.invalidate();
    if (flight.plan.done(elapsed)) this.flight = null;
  }

  /**
   * Perspective or the textbook's parallel projection — a drawing convention saved with the
   * lesson. The switch keeps the frame's reach, so a fitted figure stays fitted, and keeps
   * the teacher's direction, orbit centre and flight: only the rig's distance changes
   * (`projectionSwitchScale`), since the parallel frame is the rig's frame at the centre.
   * Returns false when nothing changed.
   */
  setProjection(projection: Projection): boolean {
    if (this.projection === projection) return false;
    const scale = projectionSwitchScale(this.camera.fov, this.camera.aspect, this.projection, projection);
    this.projection = projection;
    this.scaleDistance(scale);
    return true;
  }

  // ───────────────────────────────── the canvas ─────────────────────────────────

  /** The canvas now has this shape (`Viewport`'s resize measured it and sized the renderers). */
  setAspect(width: number, height: number): void {
    const previousAspect = this.camera.aspect;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    // The principal point is written in pixels of the canvas it was aimed for: a canvas that
    // changed shape is aimed again into what the drawers leave of it now — a figure put
    // beside a flat drawing, clear of the drawer, is drawn in the middle of its own half.
    if (this.aimCover && !this.flight) {
      const strip = stripFrame(this.camera.fov, width, height, this.aimCover(), this.projection);
      this.screenShift = strip?.shift ?? 0;
      this.screenShiftY = strip?.shiftY ?? 0;
    }
    applyScreenShift(this.camera, this.screenShift, width, height, this.screenShiftY);
    this.keepFrameReach(previousAspect);
  }

  /**
   * Keep the reach of the frame when the container changes shape.
   *
   * The camera holds its vertical angle and derives the horizontal one from the container's
   * proportions. So a panel that grew narrower — a flat drawing opened beside the figure, a
   * column folded away, a resized window — used to keep the figure's height on screen and
   * cut it off at the sides: the vertex names went past the edge, and by default the teacher
   * saw a clipped drawing.
   *
   * The camera is pushed back by exactly the ratio the frame narrowed by (`reframeScale`),
   * which preserves the reach — the radius the frame covers around the point it looks at —
   * instead of restoring the opening isometry. A scene zoomed in or turned by hand stays
   * zoomed in and turned: only the distance changes, the direction and the target are left
   * alone. A container that only grows wider does not move the camera at all, because there
   * the frame is already held by the vertical angle.
   *
   * Moving a camera changes no DOM box, so this cannot wake its own `ResizeObserver`: there
   * is no «reframe — measure — reframe» loop to fall into.
   */
  private keepFrameReach(previousAspect: number): void {
    this.scaleDistance(reframeScale(this.camera.fov, previousAspect, this.camera.aspect, this.projection));
  }

  /**
   * Move the rig `scale` times as far from the orbit centre, along the direction it looks
   * from — and every recorded frame that the camera is going to return to with it: the
   * fold's frames and the reach of a flight in progress.
   */
  private scaleDistance(scale: number): void {
    if (!Number.isFinite(scale) || Math.abs(scale - 1) < 1e-6) return;
    // The fold frames are recorded in the same world coordinates and the animation returns
    // to them every frame: a recording left behind would undo the reframing right after it.
    for (const frame of this.host.recordedFoldFrames()) {
      const recorded = frame.position.clone().sub(frame.target);
      if (recorded.lengthSq() < 1e-12) continue;
      frame.position.copy(frame.target).addScaledVector(recorded, scale);
    }
    if (this.flight) this.flight.reach *= scale;
    const offset = this.camera.position.clone().sub(this.controls.target);
    if (offset.lengthSq() < 1e-12) return;
    this.camera.position.copy(this.controls.target).addScaledVector(offset, scale);
    this.controls.update();
  }
}
