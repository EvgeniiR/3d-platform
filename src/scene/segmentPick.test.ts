import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { occluded, type Occluders } from '../geometry/visible';
import type { Vec } from '../geometry/vec';
import { pickRadiusPx } from '../input/gesture';
import { ON_LINE_PX, chooseSegment, markTakesPress, type PickSpan, type Project } from './segmentPick';

/**
 * Which line a press names is a property of the whole screen around the drawn lines, not of one
 * lucky point on one: two defects of the first kind reached manual testing — a press on a dashed
 * hidden segment 11 px from a solid edge named the edge, and a press 13 px from a hidden edge
 * named nothing. So the lines are swept: every edge of a cube and a hidden segment through its
 * body, seen from a grid of directions in perspective and in parallel projection, and around each
 * line a grid of pointer positions along and across it.
 */

const WIDTH = 800;
const HEIGHT = 600;

const cube: Record<string, Vec> = {
  A: [0, 0, 0],
  B: [4, 0, 0],
  C: [4, 4, 0],
  D: [0, 4, 0],
  A1: [0, 0, 4],
  B1: [4, 0, 4],
  C1: [4, 4, 4],
  D1: [0, 4, 4],
};
const EDGES = [
  ['A', 'B'],
  ['B', 'C'],
  ['C', 'D'],
  ['D', 'A'],
  ['A1', 'B1'],
  ['B1', 'C1'],
  ['C1', 'D1'],
  ['D1', 'A1'],
  ['A', 'A1'],
  ['B', 'B1'],
  ['C', 'C1'],
  ['D', 'D1'],
] as const;
const FACES = [
  ['A', 'B', 'C', 'D'],
  ['A1', 'B1', 'C1', 'D1'],
  ['A', 'B', 'B1', 'A1'],
  ['B', 'C', 'C1', 'B1'],
  ['C', 'D', 'D1', 'C1'],
  ['D', 'A', 'A1', 'D1'],
] as const;
const CENTRE: Vec = [2, 2, 2];
const solid: Occluders = {
  faces: FACES.map((ids) => ({ ids: [...ids], corners: ids.map((id) => cube[id]) })),
  centre: CENTRE,
  solids: [],
};
const edgeSpans: PickSpan[] = EDGES.map(([a, b]) => ({ id: `${a}${b}`, a: cube[a], b: cube[b] }));
/** A segment through the body: hidden over most of its length, and nearly parallel to an edge in some views. */
const inside: PickSpan = { id: 'C1M', a: cube.C1, b: [2, 0, 0] };
const spans: PickSpan[] = [...edgeSpans, inside];

interface View {
  name: string;
  project: Project;
  eye: { kind: 'point'; at: Vec } | { kind: 'parallel'; direction: Vec };
}

/** The camera on a sphere around the cube, as the scene's camera sees it. */
function views(): View[] {
  const out: View[] = [];
  for (const latitude of [-55, -20, 25, 50, 80]) {
    for (const longitude of [15, 70, 125, 200, 290]) {
      const phi = (latitude * Math.PI) / 180;
      const theta = (longitude * Math.PI) / 180;
      const direction: Vec = [Math.cos(phi) * Math.cos(theta), Math.cos(phi) * Math.sin(theta), Math.sin(phi)];
      const at: Vec = [CENTRE[0] + 16 * direction[0], CENTRE[1] + 16 * direction[1], CENTRE[2] + 16 * direction[2]];
      for (const kind of ['perspective', 'parallel'] as const) {
        const camera =
          kind === 'perspective'
            ? new THREE.PerspectiveCamera(40, WIDTH / HEIGHT, 0.5, 100)
            : new THREE.OrthographicCamera(-4.5 * (WIDTH / HEIGHT), 4.5 * (WIDTH / HEIGHT), 4.5, -4.5, 0.5, 100);
        camera.position.set(...at);
        camera.up.set(0, 0, 1);
        camera.lookAt(...CENTRE);
        camera.updateMatrixWorld();
        camera.updateProjectionMatrix();
        const forward = camera.getWorldDirection(new THREE.Vector3());
        const project: Project = (point) => {
          const world = new THREE.Vector3(...point);
          const projected = world.clone().project(camera);
          return {
            x: ((projected.x + 1) / 2) * WIDTH,
            y: ((1 - projected.y) / 2) * HEIGHT,
            // The depth the viewport reports: distance to the eye in perspective, along the ray otherwise.
            depth: kind === 'perspective' ? camera.position.distanceTo(world) : world.clone().sub(camera.position).dot(forward),
          };
        };
        out.push({
          name: `${kind} ${latitude}°/${longitude}°`,
          project,
          eye: kind === 'perspective' ? { kind: 'point', at } : { kind: 'parallel', direction: [forward.x, forward.y, forward.z] },
        });
      }
    }
  }
  return out;
}

/** The distance from a pointer to a drawn segment, worked out here independently of the code under test. */
function distanceTo(project: Project, span: PickSpan, at: readonly [number, number]): number {
  const a = project(span.a);
  const b = project(span.b);
  if (!a || !b) return Infinity;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const length = dx * dx + dy * dy;
  const share = length === 0 ? 0 : Math.max(0, Math.min(1, ((at[0] - a.x) * dx + (at[1] - a.y) * dy) / length));
  return Math.hypot(a.x + share * dx - at[0], a.y + share * dy - at[1]);
}

/** Pointer positions around a line: along it (not at its ends) and across it, 1 px apart, out to 28 px. */
function around(project: Project, span: PickSpan): [number, number][] {
  const a = project(span.a);
  const b = project(span.b);
  if (!a || !b) return [];
  const length = Math.hypot(b.x - a.x, b.y - a.y);
  if (length < 40) return [];
  const along: [number, number] = [(b.x - a.x) / length, (b.y - a.y) / length];
  const across: [number, number] = [-along[1], along[0]];
  const at: [number, number][] = [];
  for (const share of [0.3, 0.5, 0.7]) {
    for (let offset = -28; offset <= 28; offset += 1) {
      at.push([a.x + (b.x - a.x) * share + across[0] * offset, a.y + (b.y - a.y) * share + across[1] * offset]);
    }
  }
  return at.filter(([x, y]) => x >= 0 && x <= WIDTH && y >= 0 && y <= HEIGHT);
}

describe('which line a press names', () => {
  const all = views();

  it('a line is reached exactly as far as the pointer kind reaches, solid or dashed', () => {
    for (const pointerType of ['mouse', 'touch']) {
      const radius = pickRadiusPx(pointerType);
      for (const { name, project } of all) {
        for (const span of spans) {
          for (const at of around(project, span)) {
            const nearest = Math.min(...spans.map((other) => distanceTo(project, other, at)));
            const chosen = chooseSegment(spans, project, at, radius);
            if (nearest > radius + 1e-9)
              expect(chosen, `${pointerType}, ${name}, ${span.id} at ${at}: a miss named ${chosen?.id}`).toBeNull();
            else if (nearest < radius - 1e-9)
              expect(chosen, `${pointerType}, ${name}, ${span.id} at ${at}: nothing named within reach`).not.toBeNull();
          }
        }
      }
    }
  });

  it('the line under the pointer wins over a line that is merely near it', () => {
    // The first defect: the press was on the hidden segment, and the solid edge beside it won.
    const radius = pickRadiusPx('touch');
    for (const { name, project } of all) {
      for (const span of spans) {
        for (const at of around(project, span)) {
          const nearest = Math.min(...spans.map((other) => distanceTo(project, other, at)));
          const chosen = chooseSegment(spans, project, at, radius);
          if (!chosen) continue;
          const own = distanceTo(project, spans.find((other) => other.id === chosen.id) as PickSpan, at);
          expect(
            Math.max(0, own - ON_LINE_PX),
            `${name}, ${span.id} at ${at}: ${chosen.id} named at ${own.toFixed(1)} px while another line is at ${nearest.toFixed(1)} px`,
          ).toBeLessThanOrEqual(Math.max(0, nearest - ON_LINE_PX) + 1e-9);
        }
      }
    }
  });

  it('where a visible and a hidden edge are both under the pointer, the visible one is named', () => {
    const radius = pickRadiusPx('mouse');
    let crossings = 0;
    for (const { name, project, eye } of all) {
      const vertices = Object.values(cube).map((vertex) => project(vertex) as { x: number; y: number });
      const hiddenEdge = (span: PickSpan): boolean =>
        occluded(solid, eye, [(span.a[0] + span.b[0]) / 2, (span.a[1] + span.b[1]) / 2, (span.a[2] + span.b[2]) / 2]);
      for (const span of edgeSpans) {
        for (const at of around(project, span)) {
          // Near a vertex the lines meet and are equally far: the choice there is a point's.
          if (vertices.some((vertex) => Math.hypot(vertex.x - at[0], vertex.y - at[1]) < 14)) continue;
          const under = edgeSpans.filter((other) => distanceTo(project, other, at) <= ON_LINE_PX);
          if (!under.some(hiddenEdge) || under.every(hiddenEdge)) continue;
          crossings += 1;
          const chosen = chooseSegment(edgeSpans, project, at, radius);
          const named = edgeSpans.find((other) => other.id === chosen?.id) as PickSpan;
          expect(hiddenEdge(named), `${name}, near ${span.id} at ${at}: hidden ${named.id} named over a visible edge`).toBe(false);
        }
      }
    }
    expect(crossings, 'the sweep met no crossing of a visible and a hidden edge').toBeGreaterThan(50);
  });

  it('a press on the hidden segment 11 px from a solid edge names the hidden segment', () => {
    // A flat drawing of the defect: the solid edge lies in front, the hidden segment 11 px away.
    const project: Project = ([x, y, z]) => ({ x, y, depth: 10 + z });
    const edge: PickSpan = { id: 'B1C1', a: [0, 100, 0], b: [300, 100, 0] };
    const hidden: PickSpan = { id: 'C1M', a: [0, 111, 5], b: [300, 111, 5] };
    expect(chooseSegment([edge, hidden], project, [150, 111], pickRadiusPx('touch'))?.id).toBe('C1M');
    expect(chooseSegment([hidden, edge], project, [150, 111], pickRadiusPx('mouse'))?.id).toBe('C1M');
    // Both under the stroke: the nearer to the viewer wins.
    expect(chooseSegment([edge, hidden], project, [150, 105.5], pickRadiusPx('mouse'))?.id).toBe('B1C1');
  });

  it('a press 13 px from a hidden edge is a miss for a mouse and a hit for a finger', () => {
    const project: Project = ([x, y, z]) => ({ x, y, depth: 10 + z });
    const hidden: PickSpan = { id: 'C1M', a: [0, 100, 5], b: [300, 100, 5] };
    expect(chooseSegment([hidden], project, [150, 113], pickRadiusPx('mouse'))).toBeNull();
    expect(chooseSegment([hidden], project, [150, 113], pickRadiusPx('touch'))?.id).toBe('C1M');
  });

  it('a line that has no place on the screen is not a candidate', () => {
    const project: Project = ([x]) => (x > 100 ? null : { x, y: 0, depth: 1 });
    expect(chooseSegment([{ id: 'far', a: [0, 0, 0], b: [200, 0, 0] }], project, [10, 0], 20)).toBeNull();
  });
});

describe('a mark that stands across the line it speaks of', () => {
  it('yields the press to the line within its stroke and takes it everywhere farther along the mark, at any distance', () => {
    expect(markTakesPress(null)).toBe(true);
    for (let distance = 0; distance <= 40; distance += 0.25) {
      expect(markTakesPress(distance), `${distance} px from the line`).toBe(distance > ON_LINE_PX);
    }
  });
});
