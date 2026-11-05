/**
 * Which body lies inside which, for the drawings (D-003, D-005).
 *
 * A body is drawn through the bodies that contain it: a cube inscribed in a sphere keeps its edges,
 * a sphere inside a cube keeps its outline, and a click inside the inner body's outline goes to the
 * inner body. So the visibility rule and the picker ask one record, worked out once for the figure
 * as it is drawn. The bodies are the figure (a convex polyhedron), the round solids and the
 * polyhedra on points; every pair is decided by exact-form predicates evaluated in numbers, with a
 * tolerance, and a surface resting on another counts as inside.
 */

import { solidContains, solidWithinSolid, type Solid } from './quadric';
import type { Vec } from './vec';
import { shellContains, solidWithinShell, type ConvexShell } from './visible';

/** The key of the figure, the polyhedron the scene is built around. */
export const FIGURE_KEY = 'figure';
export const bodyKey = (id: string): string => `body:${id}`;
export const polyhedronKey = (id: string): string => `polyhedron:${id}`;

/** Who contains whom. Two identical bodies contain each other, and then neither hides the other. */
export interface Containment {
  /** Per body key, the keys of the other bodies that contain it. A body no other contains has no entry. */
  readonly containers: Readonly<Record<string, readonly string[]>>;
  /** The tolerance the decisions were taken with: the same one answers whether a point is in a body. */
  readonly tolerance: number;
}

/** A scene without a body inside another. */
export const NO_CONTAINMENT: Containment = { containers: {}, tolerance: 1e-7 };

/** A body for the containment decision: a polyhedron by its faces and vertices, or a round solid. */
export type ContainmentBody =
  { key: string; kind: 'polyhedron'; shell: ConvexShell; vertices: readonly Vec[] } | { key: string; kind: 'round'; solid: Solid };

/** Whether `outer` contains the whole of `inner`, within `tolerance`. */
export function bodyContains(outer: ContainmentBody, inner: ContainmentBody, tolerance: number): boolean {
  if (outer.kind === 'round') {
    return inner.kind === 'round'
      ? solidWithinSolid(outer.solid, inner.solid, tolerance)
      : inner.vertices.every((vertex) => solidContains(outer.solid, vertex, tolerance));
  }
  return inner.kind === 'round'
    ? solidWithinShell(outer.shell, inner.solid, tolerance)
    : shellContains(outer.shell, inner.vertices, tolerance);
}

/** Every pair of the bodies decided once. */
export function containmentOf(bodies: readonly ContainmentBody[], tolerance: number): Containment {
  const containers: Record<string, string[]> = {};
  for (const inner of bodies) {
    const found = bodies.filter((outer) => outer.key !== inner.key && bodyContains(outer, inner, tolerance)).map((outer) => outer.key);
    if (found.length > 0) containers[inner.key] = found;
  }
  return { containers, tolerance };
}

/** The keys of the bodies that contain `key`. */
export function containersOf(containment: Containment, key: string): readonly string[] {
  return containment.containers[key] ?? [];
}

/** Whether `outer` contains `inner` and not the other way round (identical bodies are not nested). */
export function strictlyContains(containment: Containment, outer: string, inner: string): boolean {
  return containersOf(containment, inner).includes(outer) && !containersOf(containment, outer).includes(inner);
}
