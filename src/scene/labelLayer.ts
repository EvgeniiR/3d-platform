/**
 * The DOM labels of the scene: point names, the coordinate origin, the measure of the selected line.
 *
 * Labels are CSS2D objects whose elements the browser lays out; this layer keeps them in step with the
 * figure and, only when the camera or the geometry moved, hands their boxes to the pure solver
 * (`labelPlacement.ts`) and writes the offsets it returns. Cue labels are created by the cue layer and
 * only laid out here.
 */

import * as THREE from 'three';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { radIsZero } from '../math/rad';
import type { Cue } from '../solve/types';
import type { SceneGroups } from './groups';
import { measureOffsets, placeLabels, type Box, type LabelRequest, type Offset } from './labelPlacement';
import { makeLabel } from './lineKit';
import type { RenderFigure, RenderPoint } from './renderFigure';
import type { ViewportFlags } from './view';

/** What the label layer needs of the viewport that owns it. */
export interface LabelHost {
  readonly groups: SceneGroups;
  /** The element the CSS2D renderer lays the labels out in. */
  root(): HTMLElement;
  figure(): RenderFigure;
  flags(): ViewportFlags;
  cues(): readonly Cue[];
  sceneCentre(): THREE.Vector3;
  unit(): number;
  drawScale(): number;
  /** The camera the scene is drawn through. */
  view(): THREE.Camera;
  /** The direction the rig looks along. */
  gaze(): THREE.Vector3;
}

const boxOf = (rect: DOMRect): Box => ({ left: rect.left, top: rect.top, width: rect.width, height: rect.height });

export class LabelLayer {
  /** The DOM labels' layout is needed after camera or geometry movement, but not every frame. */
  dirty = true;
  /** Point labels live between rebuilds: there is no need to recreate the DOM every frame. */
  private readonly pointLabels = new Map<string, CSS2DObject>();
  /** The axis letter at the origin; a named construction there replaces it. */
  private originLabel: CSS2DObject | null = null;
  /** The finished measurement of the selected object; its label steps aside across the line, never along it. */
  private measureLabel: CSS2DObject | null = null;
  private measureSpan: [THREE.Vector3, THREE.Vector3] | null = null;
  /** Retaining a valid offset prevents labels jumping during small camera moves. */
  private offsets = new WeakMap<HTMLElement, Offset>();

  constructor(private readonly host: LabelHost) {}

  private get groups(): SceneGroups {
    return this.host.groups;
  }

  /** The drawing size changed: an offset chosen for a small chip puts a large one back on its own marker. */
  forgetOffsets(): void {
    this.offsets = new WeakMap();
  }

  setOriginLabel(label: CSS2DObject | null): void {
    this.originLabel = label;
  }

  /** The measure of the selected object: `anchor` is where its number stands, `span` the line it measures (if any). */
  setMeasure(text: string | null, anchor: THREE.Vector3 | null, span: [THREE.Vector3, THREE.Vector3] | null): void {
    this.measureSpan = span;
    if (text === null || !anchor) {
      if (this.measureLabel) {
        this.groups.labels.remove(this.measureLabel);
        this.measureLabel.element.remove();
        this.measureLabel = null;
        this.dirty = true;
      }
      return;
    }
    if (!this.measureLabel) {
      this.measureLabel = makeLabel(text, anchor, 'measure');
      this.groups.labels.add(this.measureLabel);
    } else {
      this.measureLabel.element.textContent = text;
      this.measureLabel.position.copy(anchor);
    }
    this.dirty = true;
  }

  /** Forget every point label (the viewport is being disposed). */
  dispose(): void {
    this.pointLabels.clear();
  }

  /**
   * Point labels are updated in place: a label element is DOM, and recreating
   * it on every drag frame costs more than moving it.
   */
  syncPoints(): void {
    const alive = new Set<string>();
    for (const point of this.host.figure().points) {
      alive.add(point.id);
      const at = new THREE.Vector3(...point.xyz);
      const offset = at.clone().sub(this.host.sceneCentre());
      if (offset.lengthSq() < 1e-9) offset.set(0, 0, 1);
      at.addScaledVector(offset.normalize(), this.host.unit() * 0.06);

      const variant = point.role === 'vertex' ? 'vertex' : 'aux';
      const existing = this.pointLabels.get(point.id) ?? this.createPointLabel(point.id);
      existing.position.copy(at);
      const className = `scene-label scene-label--${variant}`;
      if (existing.element.className !== className) existing.element.className = className;

      const [nameNode, coordsNode] = existing.element.children as unknown as HTMLElement[];
      if (nameNode.textContent !== point.name) nameNode.textContent = point.name;
      const coords = this.host.flags().coords ? point.coords : '';
      if (coordsNode.textContent !== coords) coordsNode.textContent = coords;
      coordsNode.hidden = coords === '';
    }

    this.syncOrigin();

    for (const [id, label] of this.pointLabels) {
      if (alive.has(id)) continue;
      this.groups.labels.remove(label);
      label.element.remove();
      this.pointLabels.delete(id);
    }
    this.dirty = true;
  }

  /** A named construction at the origin replaces the axis label while that cue is shown. */
  syncOrigin(): void {
    if (!this.originLabel) return;
    const originOccupied =
      this.host
        .figure()
        .points.some((point) => Math.abs(point.xyz[0]) < 1e-9 && Math.abs(point.xyz[1]) < 1e-9 && Math.abs(point.xyz[2]) < 1e-9) ||
      this.host
        .cues()
        .some((cue) => cue.kind === 'point' && !!cue.label && radIsZero(cue.at.x) && radIsZero(cue.at.y) && radIsZero(cue.at.z));
    this.originLabel.element.dataset.suppressed = String(originOccupied);
    // Cue labels remain visible when ordinary point labels are switched off, so this
    // cannot depend on the optional screen-space label layout running afterward.
    this.originLabel.element.style.visibility = originOccupied ? 'hidden' : '';
  }

  /** A point's label consists of the name and the coordinates — the latter is shown by a switch. */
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
    this.groups.labels.add(object);
    return object;
  }

  /**
   * Places labels in screen coordinates. Vertices outrank auxiliary points, solution cues move around
   * both, and axes yield to all mathematical labels. If a long coordinate row does not fit, only that
   * row is removed; the point name remains.
   */
  layout(): void {
    if (!this.dirty) return;
    // Cleared even with the labels switched off: while the flag stands, the frame counts
    // as unfinished and the loop never comes to rest. `setFlags` sets it again when the
    // labels are switched back on.
    this.dirty = false;
    if (!this.host.flags().labels) return;

    const root = this.host.root();
    const canvas = root.getBoundingClientRect();
    if (canvas.width <= 0 || canvas.height <= 0) return;
    const step = this.host.drawScale();

    /** The chip where it sits with no offset of its own. */
    const measure = (element: HTMLElement): Box => {
      element.style.translate = '';
      return boxOf(element.getBoundingClientRect());
    };
    const requests: LabelRequest[] = [];
    const elements = new Map<string, HTMLElement>();
    const track = (id: string, element: HTMLElement): void => {
      elements.set(id, element);
    };

    const pointEntries = this.host
      .figure()
      .points.map((point) => ({ point, label: this.pointLabels.get(point.id) }))
      .filter((entry): entry is { point: RenderPoint; label: CSS2DObject } => entry.label !== undefined)
      .sort((a, b) => Number(a.point.role !== 'vertex') - Number(b.point.role !== 'vertex'));
    for (const { point, label } of pointEntries) {
      const element = label.element;
      element.style.visibility = '';
      element.classList.remove('scene-label--compact');
      const coords = element.querySelector<HTMLElement>('.scene-label__coords');
      track(`point:${point.id}`, element);
      requests.push({
        kind: 'point',
        id: `point:${point.id}`,
        base: measure(element),
        previous: this.offsets.get(element),
        ...(coords && !coords.hidden
          ? {
              compactBase: () => {
                element.classList.add('scene-label--compact');
                return measure(element);
              },
            }
          : {}),
      });
    }

    // The size of the selected object goes before the solution cues: it is written because the
    // teacher has just pointed at that very line, and a cue of a step running beside it must give
    // way rather than sit on the number.
    if (this.measureLabel) {
      const element = this.measureLabel.element;
      element.style.visibility = '';
      const preferred = this.measurePreferred(canvas, element);
      track('measure', element);
      requests.push({ kind: 'anchored', id: 'measure', base: measure(element), previous: this.offsets.get(element), preferred });
    }

    // Labels such as d, phi, or ABC carry the explanation of the active solution step.
    let cueIndex = 0;
    for (const element of root.querySelectorAll<HTMLElement>('.scene-label--cue')) {
      element.style.visibility = '';
      const id = `cue:${cueIndex}`;
      cueIndex += 1;
      track(id, element);
      requests.push({ kind: 'anchored', id, base: measure(element), previous: this.offsets.get(element) });
    }

    // An axis pointing at the viewer degenerates to a point: its letter would land in the middle
    // of the figure and read as a label for whatever is under it. In such a view it is not placed.
    const gaze = this.host.gaze();
    const headOn = new Set((['x', 'y', 'z'] as const).filter((_, index) => Math.abs(gaze.getComponent(index)) > 0.97));
    let axisIndex = 0;
    for (const element of root.querySelectorAll<HTMLElement>('.scene-label--axis')) {
      element.style.translate = '';
      if (element.dataset.suppressed === 'true' || headOn.has(element.dataset.axisLabel as 'x' | 'y' | 'z')) {
        element.style.visibility = 'hidden';
        continue;
      }
      element.style.visibility = '';
      const id = `axis:${axisIndex}`;
      axisIndex += 1;
      track(id, element);
      requests.push({ kind: 'axis', id, base: measure(element) });
    }

    for (const result of placeLabels(boxOf(canvas), step, requests)) {
      const element = elements.get(result.id);
      if (!element) continue;
      if (result.hidden) {
        element.style.translate = '';
        element.style.visibility = 'hidden';
        continue;
      }
      const [x, y] = result.offset;
      element.style.translate = `${x}px ${y}px`;
      this.offsets.set(element, result.offset);
      element.classList.toggle('scene-label--displaced', result.leader !== null);
      if (result.leader) {
        element.style.setProperty('--label-leader-x', `${result.leader.x}px`);
        element.style.setProperty('--label-leader-y', `${result.leader.y}px`);
        element.style.setProperty('--label-leader-length', `${result.leader.length}px`);
        element.style.setProperty('--label-leader-angle', `${result.leader.angle}rad`);
      }
    }
  }

  /** The offsets that put the measure across its line, from where the line points on screen now. */
  private measurePreferred(canvas: DOMRect, element: HTMLElement): Offset[] {
    const span = this.measureSpan;
    if (!span) return [];
    const view = this.host.view();
    const toScreen = (point: THREE.Vector3): Offset => {
      const ndc = point.clone().project(view);
      return [(ndc.x * 0.5 + 0.5) * canvas.width, (-ndc.y * 0.5 + 0.5) * canvas.height];
    };
    const box = element.getBoundingClientRect();
    return measureOffsets(canvas, toScreen(span[0]), toScreen(span[1]), box, this.host.drawScale());
  }
}
