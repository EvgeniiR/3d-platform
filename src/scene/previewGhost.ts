/**
 * The ghost of what a click will create: the point in its place — snapping already taken into
 * account — its description, and, if a segment is started, a dotted line from its first end.
 */

import * as THREE from 'three';

import type { SceneGroups } from './groups';
import type { LineKit } from './lineKit';
import { makeLabel } from './lineKit';
import { PALETTE } from './palette';
import type { FacePreview } from './renderFigure';

export interface GhostHost {
  readonly groups: SceneGroups;
  readonly kit: LineKit;
  unit(): number;
  sceneCentre(): THREE.Vector3;
  invalidate(): void;
  /** Where a drawing point stands, for the anchor of the dotted line. */
  positionOf(id: string): THREE.Vector3 | null;
}

export class PreviewGhost {
  enabled = false;
  private anchor: string | null = null;
  /** The key of the ghost shown — so it is not rebuilt on every mouse-move frame. */
  private key: string | null = null;

  constructor(private readonly host: GhostHost) {}

  /** Whether to show under the cursor where a point or a segment will appear. */
  setEnabled(enabled: boolean): void {
    if (this.enabled === enabled) return;
    this.enabled = enabled;
    if (!enabled) this.show(null);
  }

  /** The point the future segment extends from; null — the segment has not been started. */
  setAnchor(id: string | null): void {
    if (this.anchor === id) return;
    this.anchor = id;
    // The ghost is recomputed on pointer movement, and the anchor changes without one:
    // a segment ends where the mouse already stood. Clearing the key alone is not enough —
    // the dashes to the former anchor would hang there until the next movement, and after
    // leaving the drawing tool for good: `show(null)` would meet an already empty
    // key and take nothing away.
    this.key = null;
    this.host.kit.clear(this.host.groups.preview);
  }

  show(preview: FacePreview | null): void {
    const at = preview?.at ?? null;
    const key = at ? `${at[0].toFixed(4)}|${at[1].toFixed(4)}|${at[2].toFixed(4)}|${preview?.label}|${this.anchor}` : null;
    if (key === this.key) return;
    this.key = key;
    this.host.invalidate();
    const { groups, kit } = this.host;
    kit.clear(groups.preview);
    if (!at) return;

    const unit = this.host.unit();
    const target = new THREE.Vector3(...at);
    const mesh = new THREE.Mesh(
      new THREE.SphereGeometry(Math.max(unit * 0.03, 0.035), 18, 12),
      new THREE.MeshBasicMaterial({
        color: PALETTE.aux,
        transparent: true,
        opacity: 0.55,
        depthTest: false,
      }),
    );
    mesh.position.copy(target);
    mesh.renderOrder = 12;
    groups.preview.add(mesh);

    // The label says not only where but what will result: «midpoint of AB», «centre of ABCD».
    if (preview?.label) {
      const offset = target.clone().sub(this.host.sceneCentre());
      if (offset.lengthSq() < 1e-9) offset.set(0, 0, 1);
      offset.normalize().multiplyScalar(unit * 0.09);
      groups.preview.add(makeLabel(preview.label, target.clone().add(offset), 'preview'));
    }

    const anchor = this.anchor ? this.host.positionOf(this.anchor) : null;
    if (anchor && anchor.distanceToSquared(target) > 1e-8) {
      groups.preview.add(kit.fatLine([anchor, target], PALETTE.drawn, 3, true, true));
    }
  }
}
