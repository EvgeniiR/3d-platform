/**
 * A library task's figure as the orthographic drawing takes it.
 *
 * Built straight from the scene `loadLibraryTask` produces, before any teacher edit: no
 * hidden objects, no custom face colours, and — because that loader never adds one — no
 * section. The taskbook preview (`TaskFigurePreview.tsx`) must not disclose an answer, and
 * staying this close to the loader is what keeps that true without a second rule to keep
 * in step with the first. Compare `libraryCorpus.testSupport.ts`, which builds the same
 * kind of input for the solver sweep and is test-only; this one is the production sibling.
 */

import { bodyKey, containmentOf, FIGURE_KEY, type ContainmentBody } from '../geometry/containment';
import { type ProjectionInput } from '../geometry/project';
import { centroid, type Vec } from '../geometry/vec';
import { displayName } from '../math/format';
import { radToNumber } from '../math/rad';
import { vApprox } from '../math/vec3';
import { resolveBodies, solidOfBody } from '../model/bodies';
import { resolveCircles } from '../model/circles';
import { computeFigure, faceBoundaryEdges } from '../model/figure';
import { resolveScene } from '../model/resolveScene';
import { canonicalEdgeKey } from '../model/sceneObjects';
import type { Scene } from '../model/types';

export function libraryProjectionInput(scene: Scene): ProjectionInput {
  const resolved = resolveScene(scene);
  const geometry = computeFigure(scene, resolved);
  const at = new Map(geometry.points.map((point) => [point.id, vApprox(point.position) as Vec]));

  const topologyEdges = faceBoundaryEdges(geometry.faces);
  const topologyKeys = new Set(topologyEdges.map(([a, b]) => canonicalEdgeKey(a, b)));
  const segments = [
    // A task's own construction — “Open problem” never adds one, only `task.drawn` does.
    ...scene.segments
      .filter((segment) => at.has(segment.a) && at.has(segment.b) && !topologyKeys.has(canonicalEdgeKey(segment.a, segment.b)))
      .map((segment) => ({
        id: segment.id,
        aId: segment.a,
        bId: segment.b,
        kind: segment.kind,
        a: at.get(segment.a)!,
        b: at.get(segment.b)!,
        extend: segment.extend,
      })),
    ...topologyEdges.map(([a, b]) => ({
      id: `topology-${a}|${b}`,
      aId: a,
      bId: b,
      kind: 'edge' as const,
      a: at.get(a)!,
      b: at.get(b)!,
    })),
  ];

  const circles = resolveCircles(scene, resolved).flatMap((circle) => {
    if (!circle.geometry) return [];
    const radius = Math.sqrt(Math.max(0, radToNumber(circle.geometry.radiusSq)));
    return radius <= 0
      ? []
      : [
          {
            id: circle.id,
            faceIds: circle.faceIds ?? [],
            center: vApprox(circle.geometry.center),
            normal: vApprox(circle.geometry.normal),
            radius,
          },
        ];
  });

  const bodies = resolveBodies(scene, resolved).flatMap((body) =>
    body.geometry ? [{ id: body.id, solid: solidOfBody(body.geometry, radToNumber(body.geometry.radiusSq)) }] : [],
  );

  // Which body lies in which, decided as the workspace's render model decides it.
  const vertices = geometry.points.filter((point) => point.role === 'vertex').map((point) => at.get(point.id)!);
  const largest = Math.max(1, ...[...at.values()].flatMap((point) => point.map(Math.abs)));
  const members: ContainmentBody[] = [
    ...(geometry.analysis.capabilities.faces
      ? [
          {
            key: FIGURE_KEY,
            kind: 'polyhedron' as const,
            shell: {
              faces: geometry.faces.map((face) => ({ ids: face.ids, corners: face.ids.map((id) => at.get(id)!) })),
              centre: centroid(vertices),
            },
            vertices,
          },
        ]
      : []),
    ...bodies.map((body) => ({ key: bodyKey(body.id), kind: 'round' as const, solid: body.solid })),
  ];

  return {
    // The one place a name reaches this drawing: every label it carries — vertices, an
    // extra point like M or a subscripted A₁ alike — goes through the same conversion the
    // 3D scene and the workspace's own flat drawings use (`App.tsx`).
    points: geometry.points.map((point) => ({ id: point.id, name: displayName(point.name), role: point.role, xyz: at.get(point.id)! })),
    segments,
    faces: geometry.faces.map((face) => ({ ids: [...face.ids], corners: face.positions.map((position) => vApprox(position)) })),
    circles,
    // Never a section here: this drawing previews a task before it is opened, and a
    // section is something a solution computes, not something the taskbook stores.
    sections: [],
    bodies,
    containment: containmentOf(members, 1e-7 * largest),
  };
}
