/**
 * The building blocks every layer of the viewport draws with: thick lines, a set of segments whose
 * visible pieces change with the camera, an arrowhead and a CSS label.
 *
 * Lines are `Line2` / `LineSegments2` because a WebGL line is one pixel wide. Their materials need
 * the canvas size, so the kit keeps the set and the viewport resizes them together.
 */

import * as THREE from 'three';
import { Line2 } from 'three/addons/lines/Line2.js';
import { LineGeometry } from 'three/addons/lines/LineGeometry.js';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import type { Vec } from '../geometry/vec';
import { clearGroup } from './groups';

/** What decides how a line is drawn: the readable-size factor, the scene's unit and the canvas size. */
export interface LineMetrics {
  /** The factor of `LABEL_SCALE_STEPS` the drawing is scaled by for readability from the back row. */
  drawScale: number;
  /** The scene's characteristic size: dash lengths and arrowheads follow it. */
  unit: number;
  width: number;
  height: number;
}

export class LineKit {
  private readonly materials = new Set<LineMaterial>();

  constructor(private readonly metrics: () => LineMetrics) {}

  /** The canvas changed shape: every line's material learns the new size. */
  resize(width: number, height: number): void {
    for (const material of this.materials) material.resolution.set(width, height);
  }

  /** Clearing a group with release of geometries, materials and DOM labels. */
  clear(group: THREE.Group): void {
    clearGroup(group, this.materials);
  }

  /**
   * A thick line. The solution's hints are drawn over the figure (onTop):
   * otherwise a vector coinciding with an already constructed segment sinks under it.
   */
  fatLine(points: THREE.Vector3[], color: number, width: number, dashed = false, onTop = false, dashScale = 1): Line2 {
    const geometry = new LineGeometry();
    geometry.setPositions(points.flatMap((p) => [p.x, p.y, p.z]));
    const line = new Line2(geometry, this.material(color, width, dashed, onTop, dashScale));
    if (dashed) line.computeLineDistances();
    if (onTop) line.renderOrder = 10;
    return line;
  }

  /** A set of independent thick segments with one material. */
  fatSegments(
    spans: readonly (readonly [THREE.Vector3, THREE.Vector3])[],
    color: number,
    width: number,
    dashed = false,
    onTop = false,
    dashScale = 1,
  ): LineSegments2 {
    const geometry = new LineSegmentsGeometry();
    geometry.setPositions(spans.flatMap(([from, to]) => [from.x, from.y, from.z, to.x, to.y, to.z]));
    const line = new LineSegments2(geometry, this.material(color, width, dashed, onTop, dashScale));
    if (dashed) line.computeLineDistances();
    if (onTop) line.renderOrder = 10;
    return line;
  }

  private material(color: number, width: number, dashed: boolean, onTop: boolean, dashScale: number): LineMaterial {
    const { drawScale, unit, width: canvasWidth, height: canvasHeight } = this.metrics();
    const material = new LineMaterial({
      color,
      // Every caller passes the width the drawing is designed at; the step that makes
      // the drawing readable from the back row is applied once, here, so a bold line
      // stays exactly as much bolder than a plain one as it was.
      linewidth: width * drawScale,
      dashed,
      dashSize: unit * 0.055 * dashScale,
      gapSize: unit * 0.035 * dashScale,
      depthTest: !onTop,
    });
    material.resolution.set(canvasWidth, canvasHeight);
    this.materials.add(material);
    return material;
  }

  /** Updates the line's visible pieces after a camera rotation. */
  setLineSegments(line: LineSegments2, spans: readonly (readonly [Vec, Vec])[]): void {
    if (spans.length === 0) {
      line.visible = false;
      return;
    }
    /*
     * A fat line whose number of pieces changes needs a geometry of its own for each number.
     * three.js records how many instances a geometry may draw the first time it is drawn
     * (`_maxInstanceCount`) and never raises it, so a line first drawn with 48 pieces and later
     * given 96 draws 48: a hidden base circle of a cylinder, seen along its axis after an
     * isometric view had hidden half of it, came out as half a circle with a stray stub. The
     * old geometry is released with the replacement.
     */
    if (line.geometry.instanceCount !== spans.length) {
      const old = line.geometry;
      line.geometry = new LineSegmentsGeometry();
      old.dispose();
    }
    line.geometry.setPositions(spans.flatMap(([from, to]) => [...from, ...to]));
    line.visible = true;
    if (line.material.dashed) line.computeLineDistances();
  }

  arrowHead(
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
}

/** A CSS label at a place in space; `variant` and `colorKey` pick its look in `labels.css`. */
export function makeLabel(text: string, position: THREE.Vector3, variant: string, colorKey?: string): CSS2DObject {
  const element = document.createElement('div');
  element.className = `scene-label scene-label--${variant}${colorKey ? ` scene-label--cue-${colorKey}` : ''}`;
  element.textContent = text;
  const object = new CSS2DObject(element);
  object.position.copy(position);
  object.center.set(0.5, 0.5);
  return object;
}
