/**
 * The marks of the active solution step in the scene: points, segments, vectors, lines, planes,
 * polygons, section circles, angle marks and the words they carry.
 *
 * A cue arrives from the solution, not from the figure, and its geometry bakes in the current drawing
 * size, so a changed size builds the cues again. The sides of a cue polygon are cut by the visibility
 * rule like any line, so they are handed to the dashing layer.
 */

import * as THREE from 'three';
import { circlePath, pathSpans } from '../geometry/circle';
import { radToNumber } from '../math/rad';
import { vApprox, type V3 } from '../math/vec3';
import type { Cue } from '../solve/types';
import type { DashedLines } from './dashing';
import { angleMark } from './cueShapes';
import { ownsCueStroke, uniqueCues } from './cueStrokes';
import type { SceneGroups } from './groups';
import { makeLabel, type LineKit } from './lineKit';
import { basisFor, fanGeometry, projectOnPlane, solidMesh, toTriple, toVector } from './meshes';
import { PALETTE } from './palette';
import type { RenderFigure } from './renderFigure';

/** What the cue layer needs of the viewport that owns it. */
export interface CueHost {
  readonly groups: SceneGroups;
  readonly kit: LineKit;
  readonly dashing: DashedLines;
  figure(): RenderFigure;
  /** Whether the point labels are on: a cue does not letter a point the drawing already names. */
  labelsShown(): boolean;
  unit(): number;
  drawScale(): number;
  sceneRadius(): number;
  sceneCentre(): THREE.Vector3;
}

export class CueLayer {
  /** The cues drawn now. */
  private current: readonly Cue[] = [];

  constructor(private readonly host: CueHost) {}

  get cues(): readonly Cue[] {
    return this.current;
  }

  private get groups(): SceneGroups {
    return this.host.groups;
  }

  private get cueLines(): DashedLines['cueLines'] {
    return this.host.dashing.cueLines;
  }

  /** Draw exactly these cues, replacing the ones drawn before. */
  set(cues: readonly Cue[]): void {
    this.current = uniqueCues(cues);
    this.host.kit.clear(this.groups.cues);
    this.cueLines.length = 0;
    for (const [index, cue] of this.current.entries()) this.add(cue, index);
  }

  /**
   * Whether this point already carries such a label.
   *
   * A step's hint names a vertex that is labelled on the drawing from the very start:
   * a second letter in the same place must not appear — it reads as two different points.
   * The hint's own label stays for everything that is not yet on the drawing: the midpoint
   * of an unnamed segment, the centre of a section, the result of a construction.
   */
  private alreadyNamed(text: string, at: THREE.Vector3): boolean {
    if (!this.host.labelsShown()) return false;
    const near = Math.max(this.host.unit() * 0.02, 0.02) ** 2;
    return this.host.figure().points.some((point) => point.name === text && at.distanceToSquared(new THREE.Vector3(...point.xyz)) <= near);
  }

  private add(cue: Cue, index: number): void {
    const owns = (from: V3, to: V3) => ownsCueStroke(this.current, index, from, to);
    const color = PALETTE.cue[cue.color];
    switch (cue.kind) {
      case 'body': {
        const body = this.host.figure().bodies.find((candidate) => candidate.id === cue.id);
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
        this.groups.cues.add(mesh);
        break;
      }
      case 'point': {
        const at = toVector(cue.at);
        const mesh = new THREE.Mesh(
          new THREE.SphereGeometry(Math.max(this.host.unit() * 0.024, 0.028) * this.host.drawScale(), 20, 14),
          new THREE.MeshStandardMaterial({ color, roughness: 0.4, depthTest: false }),
        );
        mesh.position.copy(at);
        mesh.renderOrder = 11;
        this.groups.cues.add(mesh);
        if (cue.label && !this.alreadyNamed(cue.label, at)) {
          this.groups.cues.add(makeLabel(cue.label, at, 'cue', cue.color));
        }
        break;
      }
      case 'circle': {
        // The section disc: the same polyline as for a face's circle, but over everything —
        // it is the result of the solution, and the body it cuts must not hide it.
        const radius = Math.sqrt(Math.max(0, radToNumber(cue.radiusSq)));
        const path = circlePath(vApprox(cue.center), vApprox(cue.normal), radius);
        if (path.length >= 3) {
          const spans = pathSpans(path).map(([from, to]) => [new THREE.Vector3(...from), new THREE.Vector3(...to)] as const);
          this.groups.cues.add(this.host.kit.fatSegments(spans, color, 3.6, false, true));
        }
        if (cue.label) this.groups.cues.add(makeLabel(cue.label, toVector(cue.center), 'cue', cue.color));
        break;
      }
      case 'segment': {
        const from = toVector(cue.from);
        const to = toVector(cue.to);
        if (owns(cue.from, cue.to)) this.groups.cues.add(this.host.kit.fatLine([from, to], color, 3.6, cue.dashed, true));
        if (cue.label) {
          this.groups.cues.add(makeLabel(cue.label, from.clone().add(to).multiplyScalar(0.5), 'cue', cue.color));
        }
        break;
      }
      case 'vector': {
        const from = toVector(cue.from);
        const to = toVector(cue.to);
        const direction = to.clone().sub(from);
        if (direction.lengthSq() === 0 || !Number.isFinite(direction.lengthSq()) || !owns(cue.from, cue.to)) break;
        const head = Math.min(this.host.unit() * 0.08 * this.host.drawScale(), direction.length() * 0.3);
        const unit = direction.clone().normalize();
        this.groups.cues.add(this.host.kit.fatLine([from, to.clone().addScaledVector(unit, -head * 0.9)], color, 3.6, false, true));
        this.groups.cues.add(this.host.kit.arrowHead(to, unit, color, head, true));
        if (cue.label) {
          this.groups.cues.add(makeLabel(cue.label, from.clone().addScaledVector(direction, 0.55), 'cue', cue.color));
        }
        break;
      }
      case 'line': {
        const through = toVector(cue.through);
        const direction = toVector(cue.direction);
        if (direction.lengthSq() < 1e-12) break;
        direction.normalize().multiplyScalar(this.host.sceneRadius() * 2.2);
        this.groups.cues.add(this.host.kit.fatLine([through.clone().sub(direction), through.clone().add(direction)], color, 3, true, true));
        if (cue.label) {
          this.groups.cues.add(makeLabel(cue.label, through.clone().addScaledVector(direction, 0.5), 'cue', cue.color));
        }
        break;
      }
      case 'plane': {
        const normal = toVector(cue.plane.normal).normalize();
        const origin = toVector(cue.plane.point);
        const centre = projectOnPlane(this.host.sceneCentre(), origin, normal);
        const { u, w } = basisFor(normal);
        const size = this.host.sceneRadius() * 1.3;
        const corners = [
          centre.clone().addScaledVector(u, size).addScaledVector(w, size),
          centre.clone().addScaledVector(u, -size).addScaledVector(w, size),
          centre.clone().addScaledVector(u, -size).addScaledVector(w, -size),
          centre.clone().addScaledVector(u, size).addScaledVector(w, -size),
        ];
        this.groups.cues.add(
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
        this.groups.cues.add(this.host.kit.fatLine([...corners, corners[0]], color, 1.6, true));
        if (cue.outline && cue.outline.length >= 3) {
          const outline = cue.outline.map(toVector);
          for (let side = 0; side < outline.length; side++) {
            const next = (side + 1) % outline.length;
            if (owns(cue.outline[side], cue.outline[next]))
              this.groups.cues.add(this.host.kit.fatLine([outline[side], outline[next]], color, 3, false, true));
          }
        }
        if (cue.label) this.groups.cues.add(makeLabel(cue.label, corners[0], 'cue', cue.color));
        break;
      }
      case 'polygon': {
        const points = cue.points.map(toVector);
        if (points.length < 2) break;
        for (let index = 0; index < points.length; index += 1) {
          const from = points[index];
          const to = points[(index + 1) % points.length];
          if (!owns(cue.points[index], cue.points[(index + 1) % points.length])) continue;
          const solid = this.host.kit.fatSegments([[from, to]], color, 3.4, false, true);
          const dashed = this.host.kit.fatSegments([[from, to]], color, 3.4, true, true, 1.65);
          this.groups.cues.add(solid, dashed);
          this.cueLines.push({
            from: toTriple(from),
            to: toTriple(to),
            solid,
            dashed,
          });
        }
        if (cue.filled && points.length >= 3) {
          this.groups.cues.add(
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
          const centre = points.reduce((acc, p) => acc.add(p), new THREE.Vector3()).multiplyScalar(1 / points.length);
          this.groups.cues.add(makeLabel(cue.label, centre, 'cue', cue.color));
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
    const mark = angleMark(cue, this.host.sceneRadius());
    if (!mark) return;
    const points = mark.stroke.map((at) => new THREE.Vector3(...at));
    this.groups.cues.add(this.host.kit.fatLine(points, color, mark.sector ? 2.8 : 2.6, false, true));

    if (mark.sector) {
      const [x, y, z] = mark.vertex;
      const positions: number[] = [];
      for (let i = 0; i + 1 < points.length; i += 1) {
        positions.push(x, y, z, points[i].x, points[i].y, points[i].z, points[i + 1].x, points[i + 1].y, points[i + 1].z);
      }
      const sector = new THREE.BufferGeometry();
      sector.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      sector.computeVertexNormals();
      this.groups.cues.add(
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
    }

    if (cue.label) {
      const anchor = new THREE.Vector3(...mark.label.anchor);
      const outward = anchor
        .clone()
        .sub(new THREE.Vector3(...mark.vertex))
        .normalize()
        .multiplyScalar(mark.label.offset);
      this.groups.cues.add(makeLabel(cue.label, anchor.add(outward), 'cue', cue.color));
    }
  }

  // ──────────────────────────── building blocks ────────────────────────────
}
