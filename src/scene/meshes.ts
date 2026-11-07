/**
 * Three.js meshes and conversions the viewport's layers share: round solids as meshes, polygon fans,
 * and the plain-number to `Vector3` bridges.
 */

import * as THREE from 'three';
import type { Vec } from '../geometry/vec';
import type { V3 } from '../math/vec3';
import { vApprox } from '../math/vec3';
import { PALETTE } from './palette';
import type { BodySurface, RenderSolid } from './renderFigure';

/** A body's axis: from what to what it extends. A sphere has no axis, and it enters the frame by its radius. */
function solidAxis(solid: RenderSolid): { from: Vec; to: Vec } | null {
  if (solid.kind === 'sphere') return null;
  return solid.kind === 'cone' ? { from: solid.base, to: solid.apex } : { from: solid.base, to: solid.top };
}

/** The side of a round solid with caps (or open), standing along the Y axis from its middle: base at −Y. */
function lateralGeometry(solid: Exclude<RenderSolid, { kind: 'sphere' }>, height: number, segments: number, open: boolean) {
  if (solid.kind === 'cone') return new THREE.ConeGeometry(solid.radius, height, segments, 1, open);
  const topRadius = solid.kind === 'frustum' ? solid.topRadius : solid.radius;
  return new THREE.CylinderGeometry(topRadius, solid.radius, height, segments, 1, open);
}

/**
 * A translucent body. Transparency here is not decoration but a condition of the task: a sphere
 * inscribed in a cube must be visible together with the cube, not instead of it.
 */
export function solidMesh(solid: RenderSolid): THREE.Mesh | null {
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

  // The bases belong to the body, not only its side: without them a cylinder viewed along its axis
  // looked like a ring with a hole in the middle through which the background shows.
  const geometry = lateralGeometry(solid, height, 64, false);
  const mesh = new THREE.Mesh(geometry, material);
  // Three.js builds these bodies along the Y axis from the middle: we turn the axis into place
  // and put the middle between the ends.
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.clone().normalize());
  mesh.position.set(...axis.from).addScaledVector(direction, 0.5);
  return mesh;
}

/** Closed geometry for object selection; circular bases are part of a solid too. */
export function solidPickerMesh(solid: RenderSolid): THREE.Mesh | null {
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
  const geometry = lateralGeometry(solid, height, 48, false);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.normalize());
  mesh.position.set(...axis.from).addScaledVector(direction, height / 2);
  return mesh;
}

/** Visual hover for the exact analytic surface that would receive the next point. */
export function solidSurfaceMesh(solid: RenderSolid, surface: BodySurface): THREE.Mesh | null {
  if (solid.kind === 'sphere') return surface === 'sphere' ? solidMesh(solid) : null;
  if (surface === 'sphere' || (solid.kind === 'cone' && surface === 'top')) return null;

  const axis = solidAxis(solid) as { from: Vec; to: Vec };
  const from = new THREE.Vector3(...axis.from);
  const direction = new THREE.Vector3(...axis.to).sub(from);
  const height = direction.length();
  if (height < 1e-9 || solid.radius <= 0) return null;
  const material = new THREE.MeshBasicMaterial({ visible: false });

  if (surface === 'side') {
    const geometry = lateralGeometry(solid, height, 64, true);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.clone().normalize());
    mesh.position.copy(from).addScaledVector(direction, 0.5);
    return mesh;
  }

  const normal = direction
    .clone()
    .normalize()
    .multiplyScalar(surface === 'base' ? -1 : 1);
  const capRadius = surface === 'top' && solid.kind === 'frustum' ? solid.topRadius : solid.radius;
  const mesh = new THREE.Mesh(new THREE.CircleGeometry(capRadius, 64), material);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal);
  mesh.position.copy(surface === 'base' ? from : new THREE.Vector3(...axis.to));
  return mesh;
}

export function toVector(value: V3): THREE.Vector3 {
  const [x, y, z] = vApprox(value);
  return new THREE.Vector3(x, y, z);
}

export function toTriple(v: THREE.Vector3): [number, number, number] {
  return [v.x, v.y, v.z];
}

/** A triangular fan over the contour of a convex polygon. */
export function fanGeometry(corners: readonly Vec[]): THREE.BufferGeometry {
  const positions: number[] = [];
  for (let i = 1; i + 1 < corners.length; i += 1) {
    positions.push(...corners[0], ...corners[i], ...corners[i + 1]);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.computeVertexNormals();
  return geometry;
}

export function projectOnPlane(point: THREE.Vector3, origin: THREE.Vector3, normal: THREE.Vector3): THREE.Vector3 {
  const offset = point.clone().sub(origin);
  return point.clone().addScaledVector(normal, -offset.dot(normal));
}

export function basisFor(normal: THREE.Vector3): { u: THREE.Vector3; w: THREE.Vector3 } {
  const helper = Math.abs(normal.z) < 0.9 ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(1, 0, 0);
  const u = new THREE.Vector3().crossVectors(normal, helper).normalize();
  const w = new THREE.Vector3().crossVectors(normal, u).normalize();
  return { u, w };
}
