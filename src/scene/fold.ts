/**
 * The folding animation: the figure in an intermediate state between itself and its net.
 *
 * It owns its group, its buffers and its labels. The ordinary figure assembly is not reused:
 * it creates anew, on every call, a mesh and a material per face, an invisible picker per
 * face, two thick segments per edge and a sphere per point, which no school laptop sustains
 * sixty times a second. Folding rewrites two geometries for the whole figure in place and
 * moves labels. The camera is carried along and returned to the frame it recorded.
 */

import * as THREE from 'three';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import type { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import {
  coneFoldSidePoint,
  coneFoldSourcePlacement,
  coneFoldSurfacePoint,
  type ConeFoldComponent,
  type FoldPlan,
} from '../geometry/foldPlan';
import { FOLD_VIEW_MIN_NORMAL_SHARE, readableFoldDirection } from '../geometry/foldView';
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
import type { Vec } from '../geometry/vec';
import type { SceneGroups } from './groups';
import type { LineKit } from './lineKit';
import { syncParallelCamera } from './parallelCamera';
import { PALETTE } from './palette';
import type { Projection, ViewportFlags } from './view';
import { MIN_RADIUS } from '../geometry/extent';

/** What the fold needs of the viewport that owns it. */
export interface FoldHost {
  readonly groups: SceneGroups;
  readonly camera: THREE.PerspectiveCamera;
  readonly controls: OrbitControls;
  readonly parallelCamera: THREE.OrthographicCamera;
  /** The canvas: the fold publishes the sheet's facing on it for the browser suite. */
  readonly element: HTMLElement;
  readonly kit: LineKit;
  flags(): ViewportFlags;
  projection(): Projection;
  parallelReach(target: THREE.Vector3): number;
  fitDistance(radius: number): number;
  invalidate(): void;
  markLabelsDirty(): void;
  /** The fold carries the camera itself: a flight in progress ends and the canvas is aimed whole. */
  takeCamera(): void;
  /** The dashing is worked out again for the camera that was restored. */
  refreshDashes(): void;
}

/** What is drawn while folding: surface points and segments in the net's coordinates. */
interface FoldSurface {
  marks: readonly SurfaceMark[];
  segments: readonly SurfaceSegment[];
  circles: readonly SurfaceCircle[];
}

export interface FoldState {
  plan: FoldPlan;
  /** The degree of opening: 0 — the figure, 1 — the flat net. */
  t: number;
}

/** A stretch of the shared buffer belonging to one face. */
interface FoldSpan {
  face: number;
  start: number;
  count: number;
}

interface FoldBuffers {
  plan: FoldPlan;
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
  cones: ConeFoldBuffers[];
}

interface FoldDisk {
  surface: 'base' | 'top';
  samples: { u: number; v: number }[];
  positions: Float32Array;
  mesh: THREE.Mesh;
  outlinePositions: Float32Array;
  outline: THREE.LineSegments;
}

interface ConeFoldBuffers {
  component: ConeFoldComponent;
  /** Fixed source frame: the cone develops in place around its material apex. */
  matrix: THREE.Matrix4;
  sideSamples: { around: number; along: number }[];
  sidePositions: Float32Array;
  side: THREE.Mesh;
  outlineSamples: [number, number][];
  outlinePositions: Float32Array;
  outline: THREE.LineSegments;
  /** The lower base, and for a frustum the upper one: each a rigid disk hinged to the sheet. */
  disks: FoldDisk[];
  segmentPositions: Float32Array;
  segments: THREE.LineSegments;
  labels: CSS2DObject[];
}

export interface CameraFrame {
  position: THREE.Vector3;
  target: THREE.Vector3;
  near: number;
  far: number;
}

export class FoldLayer {
  /** The folding buffers: they live while the figure and its net have not changed. */
  private fold: FoldBuffers | null = null;
  private foldLabels: CSS2DObject[] = [];
  /** The authored 3D view is restored exactly when the net is folded back. */
  private foldCamera: CameraFrame | null = null;
  /** Optional minimal final frame, blended late instead of snapped onto the last frame. */
  private foldCameraTarget: CameraFrame | null = null;
  private foldCameraPrepared = false;
  private foldSheetNormal: THREE.Vector3 | null = null;

  constructor(private readonly host: FoldHost) {}

  private get groups(): SceneGroups {
    return this.host.groups;
  }

  /** Whether the figure is shown folded (or unfolded) now. */
  get active(): boolean {
    return this.fold !== null;
  }

  /** The view recorded for the figure that was folding is not restored over a new figure's fit. */
  forgetView(): void {
    this.foldCamera = null;
  }

  /**
   * The recorded frames the camera returns to. A resize that scales the camera's distance scales
   * them too, or the animation would undo the reframing the next frame.
   */
  recordedFrames(): CameraFrame[] {
    return [this.foldCamera, this.foldCameraTarget].filter((frame): frame is CameraFrame => frame !== null);
  }

  /**
   * Show the figure in an intermediate state between itself and its net.
   * `null` — return to the ordinary view.
   *
   * The path is deliberately separate and lean. The ordinary figure assembly creates anew, on
   * every call, a mesh and a material per face, an invisible picker per face, two thick
   * segments per edge and a sphere per point — no school laptop will sustain that sixty times a
   * second. Folding does not need so much: two geometries for the whole figure whose
   * coordinates are rewritten in place, and labels that only move.
   */
  set(state: FoldState | null): void {
    this.host.invalidate();
    // The fold carries the camera itself and returns it to the frame it recorded.
    if (state && state.t > 0) {
      this.host.takeCamera();
    }
    if (!state || state.t <= 0) {
      if (this.fold) this.clear();
      return;
    }

    if (this.fold?.plan !== state.plan) {
      if (this.fold) this.clear(false);
      if (!this.foldCamera) {
        this.foldCamera = {
          position: this.host.camera.position.clone(),
          target: this.host.controls.target.clone(),
          near: this.host.camera.near,
          far: this.host.camera.far,
        };
      }
      this.buildFold(state);
    }
    this.updateFold(state.t);
    if (!this.foldCameraPrepared) this.prepareFoldCamera();
    this.updateFoldCamera(state.t);

    // While the figure is unfolded, a transformed copy is shown, not the model itself:
    // there is nothing to click or drag, and the solution step's highlight does not apply to it.
    // Unsupported round solids stay as spatial context; cones represented by the plan
    // are replaced by their moving developable copies. A net is a planar layout, not the
    // original spatial coordinate system: leaving the 3D guides under it suggested
    // coordinates the unfolded vertices do not have.
    this.groups.hideForFold();
    this.hideBodies();
  }

  private clear(restoreView = true): void {
    this.host.kit.clear(this.groups.fold);
    for (const label of this.foldLabels) this.groups.fold.remove(label);
    this.foldLabels = [];
    this.fold = null;
    this.groups.fold.visible = false;
    this.foldCameraTarget = null;
    this.foldCameraPrepared = false;
    this.foldSheetNormal = null;
    delete this.host.element.dataset.foldSheetNormalShare;

    this.groups.showAfterFold(this.host.flags());

    if (restoreView && this.foldCamera) {
      this.host.camera.position.copy(this.foldCamera.position);
      this.host.controls.target.copy(this.foldCamera.target);
      this.host.camera.near = this.foldCamera.near;
      this.host.camera.far = this.foldCamera.far;
      this.host.camera.updateProjectionMatrix();
      this.host.controls.update();
      this.host.markLabelsDirty();
      this.foldCamera = null;
    }
    // The cone outline had been hidden child-by-child. Recompute its solid/dashed split
    // from the restored camera instead of leaving both line copies visible.
    this.host.refreshDashes();
  }

  /** The geometry for folding: buffers are allocated once per figure. */
  private buildFold(state: FoldState): void {
    const { plan } = state;
    const { unfolding, polyhedron: surface } = plan;

    // Faces as fans: n vertices give n − 2 triangles, and they all lie in a row,
    // so one face can be moved knowing only its stretch in the shared buffer.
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

    // The edges of each face as its own pairs. An edge shared by two faces is drawn twice,
    // but they coincide at any degree of opening, so one line is seen.
    const edgePairs: { face: number; a: number; b: number }[] = [];
    for (const [index, face] of unfolding.faces.entries()) {
      for (let i = 0; i < face.flat.length; i += 1) {
        edgePairs.push({ face: index, a: i, b: (i + 1) % face.flat.length });
      }
    }
    const edgePositions = new Float32Array(edgePairs.length * 6);
    const edgeGeometry = new THREE.BufferGeometry();
    edgeGeometry.setAttribute('position', new THREE.BufferAttribute(edgePositions, 3));
    const edges = new THREE.LineSegments(edgeGeometry, new THREE.LineBasicMaterial({ color: PALETTE.edge }));
    edges.frustumCulled = false;

    const drawnPositions = new Float32Array(surface.segments.length * 6);
    const drawnGeometry = new THREE.BufferGeometry();
    drawnGeometry.setAttribute('position', new THREE.BufferAttribute(drawnPositions, 3));
    const drawn = new THREE.LineSegments(drawnGeometry, new THREE.LineBasicMaterial({ color: PALETTE.drawn }));
    drawn.frustumCulled = false;

    // A circle travels with its face: the ring is computed once in the net's coordinates,
    // and folding moves its points by the same motion as the face.
    const rings = surface.circles.map((circle) => ({ circle, ring: surfaceCircleRing(circle) }));
    const ringPositions = new Float32Array(rings.reduce((total, item) => total + item.ring.length * 6, 0));
    const ringGeometry = new THREE.BufferGeometry();
    ringGeometry.setAttribute('position', new THREE.BufferAttribute(ringPositions, 3));
    const circles = new THREE.LineSegments(ringGeometry, new THREE.LineBasicMaterial({ color: PALETTE.drawn }));
    circles.frustumCulled = false;

    this.groups.fold.add(mesh, edges, drawn, circles);

    // A label per «face + point» pair: when unfolded, vertex A is seen three times,
    // and when folding, the three letters converge into one — that is how the motion explains
    // which face goes where.
    for (const mark of surface.marks) {
      const element = document.createElement('div');
      element.className = `scene-label scene-label--${mark.role}`;
      const name = document.createElement('span');
      name.className = 'scene-label__name';
      name.textContent = mark.name;
      element.append(name);
      const label = new CSS2DObject(element);
      label.center.set(0.5, 0.5);
      this.groups.fold.add(label);
      this.foldLabels.push(label);
    }

    const cones = plan.cones.map((component) => this.buildConeFold(component));

    this.fold = {
      plan,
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
      cones,
    };
    this.groups.fold.visible = true;
  }

  /** One rigid base disk with its outline. */
  private buildFoldDisk(surface: 'base' | 'top', color: number): FoldDisk {
    const steps = 72;
    const samples = [{ u: 0, v: 0 }];
    for (let index = 0; index < steps; index += 1) {
      const angle = (2 * Math.PI * index) / steps;
      samples.push({ u: Math.cos(angle), v: Math.sin(angle) });
    }
    const indices: number[] = [];
    for (let index = 0; index < steps; index += 1) {
      indices.push(0, index + 1, ((index + 1) % steps) + 1);
    }
    const positions = new Float32Array(samples.length * 3);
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

    const outlinePositions = new Float32Array(steps * 6);
    const outlineGeometry = new THREE.BufferGeometry();
    outlineGeometry.setAttribute('position', new THREE.BufferAttribute(outlinePositions, 3));
    const outline = new THREE.LineSegments(outlineGeometry, new THREE.LineBasicMaterial({ color }));
    outline.frustumCulled = false;
    return { surface, samples, positions, mesh, outlinePositions, outline };
  }

  /** Allocate one deformable side and the rigid base disks of a cone or a frustum. */
  private buildConeFold(component: ConeFoldComponent): ConeFoldBuffers {
    const sector = component.net.sectors[0];
    if (!sector) throw new Error('A cone fold component requires its sector');

    const source = coneFoldSourcePlacement(component);
    if (!source) throw new Error('A cone fold component requires a non-degenerate source frame');
    const sourceX = new THREE.Vector3(...source.ex);
    const sourceY = new THREE.Vector3(...source.ey);
    const sourceAxis = new THREE.Vector3(...source.ez);
    const sourceRotation = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(sourceX, sourceY, sourceAxis));
    const sourcePosition = new THREE.Vector3(...source.origin);

    const matrix = new THREE.Matrix4().compose(sourcePosition, sourceRotation, new THREE.Vector3(1, 1, 1));

    const aroundSteps = 72;
    const alongSteps = 12;
    const sideSamples: { around: number; along: number }[] = [];
    for (let along = 0; along <= alongSteps; along += 1) {
      for (let around = 0; around <= aroundSteps; around += 1) {
        sideSamples.push({
          around: (2 * Math.PI * around) / aroundSteps,
          along: along / alongSteps,
        });
      }
    }
    const sideIndices: number[] = [];
    for (let along = 0; along < alongSteps; along += 1) {
      for (let around = 0; around < aroundSteps; around += 1) {
        const a = along * (aroundSteps + 1) + around;
        const b = a + aroundSteps + 1;
        sideIndices.push(a, b, a + 1, a + 1, b, b + 1);
      }
    }
    const sidePositions = new Float32Array(sideSamples.length * 3);
    const sideGeometry = new THREE.BufferGeometry();
    sideGeometry.setAttribute('position', new THREE.BufferAttribute(sidePositions, 3));
    sideGeometry.setIndex(sideIndices);
    const side = new THREE.Mesh(
      sideGeometry,
      new THREE.MeshStandardMaterial({
        color: PALETTE.face,
        transparent: true,
        opacity: 0.35,
        side: THREE.DoubleSide,
        roughness: 0.9,
        metalness: 0,
      }),
    );
    side.frustumCulled = false;

    const outlineSamples: [number, number][] = [];
    for (let around = 0; around < aroundSteps; around += 1) {
      outlineSamples.push([(2 * Math.PI * around) / aroundSteps, 0], [(2 * Math.PI * (around + 1)) / aroundSteps, 0]);
    }
    // A frustum's sheet has a second boundary arc: the upper rim.
    if (component.topRadius !== undefined)
      for (let around = 0; around < aroundSteps; around += 1) {
        outlineSamples.push([(2 * Math.PI * around) / aroundSteps, 1], [(2 * Math.PI * (around + 1)) / aroundSteps, 1]);
      }
    outlineSamples.push([0, 0], [0, 1], [2 * Math.PI, 0], [2 * Math.PI, 1]);
    const outlinePositions = new Float32Array(outlineSamples.length * 3);
    const outlineGeometry = new THREE.BufferGeometry();
    outlineGeometry.setAttribute('position', new THREE.BufferAttribute(outlinePositions, 3));
    const outline = new THREE.LineSegments(outlineGeometry, new THREE.LineBasicMaterial({ color: component.color }));
    outline.frustumCulled = false;

    const disks = (component.topRadius === undefined ? (['base'] as const) : (['base', 'top'] as const)).map((surface) =>
      this.buildFoldDisk(surface, component.color),
    );

    const segmentPositions = new Float32Array(component.segments.length * 6);
    const segmentGeometry = new THREE.BufferGeometry();
    segmentGeometry.setAttribute('position', new THREE.BufferAttribute(segmentPositions, 3));
    const segments = new THREE.LineSegments(segmentGeometry, new THREE.LineBasicMaterial({ color: PALETTE.drawn }));
    segments.frustumCulled = false;

    const labels = component.marks.map((mark) => {
      const element = document.createElement('div');
      element.className = `scene-label scene-label--${mark.role}`;
      const name = document.createElement('span');
      name.className = 'scene-label__name';
      name.textContent = mark.name;
      element.append(name);
      const label = new CSS2DObject(element);
      label.center.set(0.5, 0.5);
      this.groups.fold.add(label);
      this.foldLabels.push(label);
      return label;
    });

    this.groups.fold.add(side, outline, segments);
    for (const disk of disks) this.groups.fold.add(disk.mesh, disk.outline);
    return {
      component,
      matrix,
      sideSamples,
      sidePositions,
      side,
      outlineSamples,
      outlinePositions,
      outline,
      disks,
      segmentPositions,
      segments,
      labels,
    };
  }

  hideBodies(): void {
    if (!this.fold) return;
    const ids = new Set(this.fold.plan.cones.map((cone) => cone.id));
    for (const child of [...this.groups.bodyFill.children, ...this.groups.bodyOutline.children]) {
      if (ids.has(child.userData.foldBodyId as string)) child.visible = false;
    }
  }

  /** Bounds of the final geometry, independent of the current scrubber position. */
  private finalFoldBox(): THREE.Box3 {
    const fold = this.fold;
    const box = new THREE.Box3();
    if (!fold) return box;
    const placements = foldTransforms(fold.unfolding, 1);
    for (const [faceIndex, face] of fold.unfolding.faces.entries()) {
      for (const at of face.flat) box.expandByPoint(new THREE.Vector3(...placeAt(placements[faceIndex], at)));
    }
    for (const cone of fold.cones) {
      for (const sample of cone.sideSamples) {
        const at = coneFoldSidePoint(cone.component, sample.around, sample.along, 1);
        if (at) box.expandByPoint(new THREE.Vector3(...at).applyMatrix4(cone.matrix));
      }
      for (const disk of cone.disks)
        for (const sample of disk.samples) {
          const at = coneFoldSurfacePoint(cone.component, { surface: disk.surface, ...sample }, 1);
          if (at) box.expandByPoint(new THREE.Vector3(...at).applyMatrix4(cone.matrix));
        }
    }
    return box;
  }

  private cameraFrameFitsBox(frame: CameraFrame, box: THREE.Box3): boolean {
    if (box.isEmpty()) return true;
    const probe = this.host.camera.clone();
    probe.position.copy(frame.position);
    probe.near = frame.near;
    probe.far = frame.far;
    probe.lookAt(frame.target);
    probe.updateProjectionMatrix();
    probe.updateMatrixWorld(true);
    // The frame must fit the drawing actually made from it: in parallel projection that is
    // the camera derived from the probe, which keeps the rig's frame at the target for every
    // depth, near and far.
    let seen: THREE.Camera = probe;
    if (this.host.projection() === 'parallel') {
      const derived = this.host.parallelCamera.clone();
      syncParallelCamera(probe, frame.target, this.host.parallelReach(frame.target), derived);
      seen = derived;
    }
    const points = [
      [box.min.x, box.min.y, box.min.z],
      [box.min.x, box.min.y, box.max.z],
      [box.min.x, box.max.y, box.min.z],
      [box.min.x, box.max.y, box.max.z],
      [box.max.x, box.min.y, box.min.z],
      [box.max.x, box.min.y, box.max.z],
      [box.max.x, box.max.y, box.min.z],
      [box.max.x, box.max.y, box.max.z],
    ];
    return points.every((point) => {
      const projected = new THREE.Vector3(...point).project(seen);
      return (
        Number.isFinite(projected.x) &&
        Number.isFinite(projected.y) &&
        Number.isFinite(projected.z) &&
        Math.abs(projected.x) <= 0.9 &&
        Math.abs(projected.y) <= 0.9 &&
        projected.z >= -1 &&
        projected.z <= 1
      );
    });
  }

  /** Prepare the smallest final camera change; a readable, framed view needs none. */
  private prepareFoldCamera(): void {
    const fold = this.fold;
    const source = this.foldCamera;
    if (!fold || !source) return;
    const box = this.finalFoldBox();
    if (box.isEmpty()) return;
    const sphere = box.getBoundingSphere(new THREE.Sphere());
    const direction = source.position.clone().sub(source.target);
    if (direction.lengthSq() < 1e-12) direction.set(0.95, -1.35, 0.85);
    const placements = foldTransforms(fold.unfolding, 1);
    const root = fold.unfolding.faces.findIndex((face) => face.parent === null);
    const firstConePlacement = fold.plan.cones[0] ? coneFoldSourcePlacement(fold.plan.cones[0]) : null;
    const sheetNormal =
      root >= 0 && placements[root]
        ? new THREE.Vector3(...placements[root].ez).normalize()
        : firstConePlacement
          ? new THREE.Vector3(...firstConePlacement.ez).normalize()
          : new THREE.Vector3(0, 0, 1);
    this.foldSheetNormal = sheetNormal;
    const readable = readableFoldDirection([direction.x, direction.y, direction.z], [sheetNormal.x, sheetNormal.y, sheetNormal.z]);
    direction.normalize();
    const adjusted = readable ? new THREE.Vector3(...readable) : direction.clone();
    const alreadyReadable = Math.abs(direction.dot(sheetNormal)) >= FOLD_VIEW_MIN_NORMAL_SHARE - 1e-9;
    if (alreadyReadable && this.cameraFrameFitsBox(source, box)) {
      this.foldCameraTarget = null;
      this.foldCameraPrepared = true;
      return;
    }

    // First try only the required tilt around the existing target and at the existing
    // distance. It changes less than recentering and refitting the whole drawing.
    const distance = source.position.distanceTo(source.target);
    const tilted: CameraFrame = {
      position: source.target.clone().addScaledVector(adjusted, distance),
      target: source.target.clone(),
      near: source.near,
      far: source.far,
    };
    if (this.cameraFrameFitsBox(tilted, box)) {
      this.foldCameraTarget = tilted;
      this.foldCameraPrepared = true;
      return;
    }

    const radius = Math.max(sphere.radius, MIN_RADIUS);
    this.foldCameraTarget = {
      position: sphere.center.clone().addScaledVector(adjusted, this.host.fitDistance(radius)),
      target: sphere.center.clone(),
      near: radius / 200,
      far: radius * 60,
    };
    this.foldCameraPrepared = true;
  }

  private applyCameraFrame(frame: CameraFrame): void {
    this.host.camera.position.copy(frame.position);
    this.host.controls.target.copy(frame.target);
    this.host.camera.near = frame.near;
    this.host.camera.far = frame.far;
    this.host.camera.updateProjectionMatrix();
    this.host.controls.update();
    this.host.markLabelsDirty();
  }

  /** Blend the optional correction late, with zero velocity at the final frame. */
  private updateFoldCamera(t: number): void {
    const source = this.foldCamera;
    if (!source) return;
    const target = this.foldCameraTarget;
    if (target) {
      const share = Math.max(0, Math.min(1, (t - 0.75) / 0.25));
      const eased = share ** 3 * (share * (share * 6 - 15) + 10);
      this.applyCameraFrame({
        position: source.position.clone().lerp(target.position, eased),
        target: source.target.clone().lerp(target.target, eased),
        near: source.near + (target.near - source.near) * eased,
        far: source.far + (target.far - source.far) * eased,
      });
    }
    if (t >= 1 - 1e-6 && this.foldSheetNormal) {
      const direction = this.host.camera.position.clone().sub(this.host.controls.target).normalize();
      this.host.element.dataset.foldSheetNormalShare = Math.abs(direction.dot(this.foldSheetNormal)).toFixed(6);
    }
  }

  /** The explicit fit command applies the already prepared final frame immediately. */
  fit(): void {
    if (!this.foldCameraPrepared) this.prepareFoldCamera();
    if (this.foldCameraTarget) this.applyCameraFrame(this.foldCameraTarget);
  }

  /** Recomputing the coordinates for a new degree of opening — without a single memory allocation. */
  private updateFold(t: number): void {
    const fold = this.fold;
    if (!fold) return;
    if (t < 1 - 1e-6) {
      delete this.host.element.dataset.foldSheetNormalShare;
    }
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
      label.visible = this.host.flags().labels;
    }

    const local = new THREE.Vector3();
    const world = new THREE.Vector3();
    const write = (target: Float32Array, offset: number, point: Vec | null, matrix: THREE.Matrix4): void => {
      if (!point) return;
      local.set(...point);
      world.copy(local).applyMatrix4(matrix);
      target[offset] = world.x;
      target[offset + 1] = world.y;
      target[offset + 2] = world.z;
    };

    for (const cone of fold.cones) {
      for (const [index, sample] of cone.sideSamples.entries()) {
        write(cone.sidePositions, index * 3, coneFoldSidePoint(cone.component, sample.around, sample.along, t), cone.matrix);
      }
      cone.side.geometry.attributes.position.needsUpdate = true;
      cone.side.geometry.computeVertexNormals();

      for (const [index, sample] of cone.outlineSamples.entries()) {
        write(cone.outlinePositions, index * 3, coneFoldSidePoint(cone.component, sample[0], sample[1], t), cone.matrix);
      }
      cone.outline.geometry.attributes.position.needsUpdate = true;

      for (const disk of cone.disks) {
        for (const [index, sample] of disk.samples.entries()) {
          write(disk.positions, index * 3, coneFoldSurfacePoint(cone.component, { surface: disk.surface, ...sample }, t), cone.matrix);
        }
        disk.mesh.geometry.attributes.position.needsUpdate = true;
        disk.mesh.geometry.computeVertexNormals();

        for (let index = 0; index < disk.samples.length - 1; index += 1) {
          const current = disk.samples[index + 1];
          const next = disk.samples[((index + 1) % (disk.samples.length - 1)) + 1];
          write(
            disk.outlinePositions,
            index * 6,
            coneFoldSurfacePoint(cone.component, { surface: disk.surface, ...current }, t),
            cone.matrix,
          );
          write(
            disk.outlinePositions,
            index * 6 + 3,
            coneFoldSurfacePoint(cone.component, { surface: disk.surface, ...next }, t),
            cone.matrix,
          );
        }
        disk.outline.geometry.attributes.position.needsUpdate = true;
      }

      for (const [index, segment] of cone.component.segments.entries()) {
        write(cone.segmentPositions, index * 6, coneFoldSurfacePoint(cone.component, segment.first, t), cone.matrix);
        write(cone.segmentPositions, index * 6 + 3, coneFoldSurfacePoint(cone.component, segment.second, t), cone.matrix);
      }
      cone.segments.geometry.attributes.position.needsUpdate = true;

      for (const [index, mark] of cone.component.marks.entries()) {
        const at = coneFoldSurfacePoint(cone.component, mark.position, t);
        const label = cone.labels[index];
        if (!at || !label) continue;
        local.set(...at).applyMatrix4(cone.matrix);
        label.position.copy(local);
        label.visible = this.host.flags().labels;
      }
    }
    this.hideBodies();
  }
}
