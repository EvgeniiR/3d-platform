/**
 * The Three.js groups the viewport's layers draw into, in drawing order.
 *
 * One object owns them so a layer can be handed exactly the groups it draws into, and the folding
 * animation can hide the static drawing and give it back in one place.
 */

import * as THREE from 'three';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import type { ViewportFlags } from './view';

export class SceneGroups {
  readonly grid = new THREE.Group();
  readonly axes = new THREE.Group();
  readonly faces = new THREE.Group();
  /** The fill of a round body — also its opacity; switched off together with the faces. */
  readonly bodyFill = new THREE.Group();
  /** The outline of a round body: it is the drawing of the body and stays when the fill is removed. */
  readonly bodyOutline = new THREE.Group();
  /**
   * The section fill. A group of its own, not `faces`, precisely because the «Surface fill»
   * switch does not remove it: that switch is about the body's opacity, while a section is the
   * teacher's mark, and a wireframe with a filled section is an ordinary textbook drawing.
   */
  readonly sectionFill = new THREE.Group();
  readonly edges = new THREE.Group();
  /** The halo of the objects selected in the inspector. */
  readonly selection = new THREE.Group();
  /** The halo of what the cursor is over now: separate from the selection in the inspector. */
  readonly hover = new THREE.Group();
  readonly vertices = new THREE.Group();
  readonly labels = new THREE.Group();
  readonly cues = new THREE.Group();
  readonly markers = new THREE.Group();
  readonly preview = new THREE.Group();
  readonly pick = new THREE.Group();
  readonly fold = new THREE.Group();

  /** Every group, in the order they are added to the scene. */
  readonly all: readonly THREE.Group[] = [
    this.grid,
    this.axes,
    this.faces,
    this.bodyFill,
    this.bodyOutline,
    this.sectionFill,
    this.edges,
    this.selection,
    this.hover,
    this.vertices,
    this.labels,
    this.cues,
    this.markers,
    this.preview,
    this.pick,
    this.fold,
  ];

  /**
   * The drawing of the figure itself, which the folding animation replaces with a transformed copy.
   * A section lives on the faces being unfolded, not beside them like a round body — left in place
   * it would hang over a sheet that has moved out from under it.
   */
  private get staticDrawing(): readonly THREE.Group[] {
    return [
      this.faces,
      this.edges,
      this.selection,
      this.hover,
      this.vertices,
      this.labels,
      this.cues,
      this.markers,
      this.preview,
      this.sectionFill,
    ];
  }

  addTo(scene: THREE.Scene): void {
    scene.add(...this.all);
  }

  /**
   * While the figure is unfolded, a transformed copy is shown, not the model itself: there is
   * nothing to click or drag. A net is a planar layout, not the original spatial coordinate
   * system, so the 3D guides go too.
   */
  hideForFold(): void {
    for (const group of [...this.staticDrawing, this.grid, this.axes, this.pick]) group.visible = false;
  }

  /** Give the static drawing back, as the flags want it. */
  showAfterFold(flags: ViewportFlags): void {
    this.grid.visible = flags.grid;
    this.axes.visible = flags.axes;
    this.faces.visible = flags.faces;
    this.bodyFill.visible = flags.faces;
    this.bodyOutline.visible = true;
    this.labels.visible = flags.labels;
    for (const group of [
      this.edges,
      this.selection,
      this.hover,
      this.vertices,
      this.cues,
      this.markers,
      this.preview,
      this.sectionFill,
      this.pick,
    ]) {
      group.visible = true;
    }
    for (const child of [...this.bodyFill.children, ...this.bodyOutline.children]) child.visible = true;
  }
}

/** Clearing a group with release of geometries, materials and DOM labels. */
export function clearGroup(group: THREE.Group, lineMaterials?: Set<LineMaterial>): void {
  for (const child of [...group.children]) {
    group.remove(child);
    child.traverse((node) => {
      if (node instanceof CSS2DObject) node.element.remove();
      const withGeometry = node as Partial<THREE.Mesh>;
      withGeometry.geometry?.dispose();
      const material = withGeometry.material;
      if (!material) return;
      for (const single of Array.isArray(material) ? material : [material]) {
        if (single instanceof LineMaterial) lineMaterials?.delete(single);
        single.dispose();
      }
    });
  }
}
