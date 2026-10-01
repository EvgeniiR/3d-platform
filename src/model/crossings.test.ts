import { describe, expect, it } from 'vitest';
import { crossLines, crossPlane } from '../geometry/cross';
import { planeFromPoints } from '../geometry/section';
import { vApprox, vCross, vDot, vEq, vIsZero, vSub, type V3 } from '../math/vec3';
import { radToNumber } from '../math/rad';
import { computeFigure, faceBoundaryEdges, topologyEdgeKeys, type FigureFace } from './figure';
import { collectCrossings } from './crossings';
import { segmentClickToPlacement } from './onSegment';
import { addPoint, canonicalEdgeKey, resolveScene, sceneFromTemplate, segmentId, withSegment } from './scene';
import type { PointDef, ResolvedScene, Scene } from './types';

function fromTemplate(id: string, params: Record<string, string>): Scene {
  const built = sceneFromTemplate(id, params);
  if (!built.ok) throw new Error(built.error);
  return built.scene;
}

function cube(): Scene {
  return fromTemplate('cube', { a: '4' });
}

function named(scene: Scene, name: string): string {
  const point = scene.points.find((p) => p.name === name);
  if (!point) throw new Error(`there is no point ${name}`);
  return point.id;
}

/** The figure's edges: a segment may not be drawn along one, and constructions ask about it. */
function edgesOf(scene: Scene): Set<string> {
  const resolved = resolveScene(scene);
  return topologyEdgeKeys(computeFigure(scene, resolved).faces);
}

function facesOf(scene: Scene): readonly FigureFace[] {
  return computeFigure(scene, resolveScene(scene)).faces;
}

/** Nothing is off the drawing — what every sweep below works with unless it says otherwise. */
const DRAWN = new Set<string>();

/** The candidates on every line of the scene, keyed by the canonical pair of ends. */
function crossingsOf(scene: Scene, hiddenSegments: ReadonlySet<string> = DRAWN) {
  const resolved = resolveScene(scene);
  return collectCrossings(scene, resolved, computeFigure(scene, resolved).faces, hiddenSegments);
}

function onLineKey(scene: Scene, one: string, two: string): string {
  return canonicalEdgeKey(named(scene, one), named(scene, two));
}

function positionOf(resolved: ResolvedScene, id: string): V3 {
  const at = resolved.byId.get(id)?.position;
  if (!at) throw new Error(`point ${id} has no position`);
  return at;
}

// ─────────────────────────── the oracle ───────────────────────────

/**
 * The same candidates, computed the slow and obvious way: every pair of lines, every face
 * plane, no shortlist at all. `collectCrossings` may be faster than this; it may not know
 * less. The sweeps below compare the two over whole figures rather than over a chosen
 * example, because a shortlist's defect lives in the parameter — in which pair happens to
 * fall near its tolerance — and no single case shows it.
 */
function referenceCrossings(scene: Scene, faces: readonly FigureFace[]): Map<string, string[]> {
  const resolved = resolveScene(scene);
  const lines: { key: string; a: string; b: string; from: V3; to: V3 }[] = [];
  const place = (a: string, b: string): void => {
    const from = resolved.byId.get(a)?.position;
    const to = resolved.byId.get(b)?.position;
    if (!from || !to || vEq(from, to)) return;
    lines.push({ key: canonicalEdgeKey(a, b), a, b, from, to });
  };
  for (const segment of scene.segments) place(segment.a, segment.b);
  for (const [a, b] of faceBoundaryEdges(faces)) place(a, b);

  const result = new Map<string, string[]>();
  const add = (key: string, at: V3, def: PointDef): void => {
    const list = result.get(key) ?? [];
    list.push(JSON.stringify({ at: vApprox(at), def }));
    result.set(key, list);
  };
  const share = (line: { from: V3; to: V3 }, at: V3): number => {
    const leg = vSub(line.to, line.from);
    return radToNumber(vDot(vSub(at, line.from), leg)) / radToNumber(vDot(leg, leg));
  };
  const inSpan = (line: { from: V3; to: V3 }, at: V3): boolean => {
    const t = share(line, at);
    return Number.isFinite(t) && t >= -3 && t <= 4;
  };
  const atEnd = (line: { from: V3; to: V3 }, at: V3): boolean => vEq(at, line.from) || vEq(at, line.to);

  for (let i = 0; i < lines.length; i += 1) {
    for (let j = i + 1; j < lines.length; j += 1) {
      const one = lines[i];
      const two = lines[j];
      const outcome = crossLines(one.from, vSub(one.to, one.from), two.from, vSub(two.to, two.from));
      if (!outcome.ok) continue;
      if (atEnd(one, outcome.at) || atEnd(two, outcome.at)) continue;
      if (!inSpan(one, outcome.at) || !inSpan(two, outcome.at)) continue;
      const def: PointDef = { kind: 'cross-lines', a: one.a, b: one.b, c: two.a, d: two.b };
      add(one.key, outcome.at, def);
      add(two.key, outcome.at, def);
    }
  }
  for (const line of lines) {
    for (const face of faces) {
      if (face.ids.length < 3) continue;
      const plane = planeFromPoints(face.positions[0], face.positions[1], face.positions[2]);
      if (!plane) continue;
      const outcome = crossPlane(line.from, vSub(line.to, line.from), plane);
      if (!outcome.ok) continue;
      if (atEnd(line, outcome.at)) continue;
      if (!inSpan(line, outcome.at)) continue;
      add(line.key, outcome.at, { kind: 'cross-plane', a: line.a, b: line.b, refs: [...face.ids] });
    }
  }
  return result;
}

function sortedEntries(map: ReadonlyMap<string, readonly { at: unknown; def: PointDef }[]>): [string, string[]][] {
  return [...map.entries()]
    .map(([key, list]) => [key, list.map((item) => JSON.stringify(item)).sort()] as [string, string[]])
    .sort(([one], [two]) => (one < two ? -1 : 1));
}

function sortedReference(map: ReadonlyMap<string, readonly string[]>): [string, string[]][] {
  return [...map.entries()]
    .map(([key, list]) => [key, [...list].sort()] as [string, string[]])
    .sort(([one], [two]) => (one < two ? -1 : 1));
}

/** Is the point exactly on the line through these two ends? */
function onLineExactly(resolved: ResolvedScene, at: V3, a: string, b: string): boolean {
  const from = positionOf(resolved, a);
  const to = positionOf(resolved, b);
  return vIsZero(vCross(vSub(at, from), vSub(to, from)));
}

/** Every candidate offered must resolve to a point exactly on each line it names. */
function expectCandidatesExact(scene: Scene): void {
  const resolved = resolveScene(scene);
  const map = collectCrossings(scene, resolved, computeFigure(scene, resolved).faces, DRAWN);
  for (const [key, list] of map) {
    const [first, second] = key.split('|');
    for (const candidate of list) {
      const def = candidate.def;
      const probe = addPoint(scene, { name: '#probe', role: 'aux', def });
      const at = resolveScene(probe.scene).byId.get(probe.id)?.position;
      expect(at, `candidate on ${key} must resolve`).toBeTruthy();
      // The candidate is offered as a place on this very line, so it must lie on it —
      // and on whatever it says it crosses.
      expect(onLineExactly(resolved, at as V3, first, second)).toBe(true);
      if (def.kind === 'cross-lines' && def.b !== undefined) {
        expect(onLineExactly(resolved, at as V3, def.a, def.b)).toBe(true);
        expect(onLineExactly(resolved, at as V3, def.c, def.d)).toBe(true);
      } else if (def.kind === 'cross-plane') {
        const face = computeFigure(scene, resolved).faces
          .find((candidate) => candidate.ids.join('|') === def.refs.join('|'));
        const plane = face ? planeFromPoints(face.positions[0], face.positions[1], face.positions[2]) : null;
        expect(plane).toBeTruthy();
        expect(radToNumber(vDot((plane as { normal: V3 }).normal, vSub(at as V3, (plane as { point: V3 }).point)))).toBe(0);
      }
      // The approximate position the click compares against is the exact point itself.
      expect(candidate.at).toEqual(vApprox(at as V3));
    }
  }
}

// ─────────────────────────── the figures swept ───────────────────────────

/** A figure with every non-edge vertex pair drawn: the densest arrangement of lines. */
function allDiagonals(scene: Scene): Scene {
  const edges = edgesOf(scene);
  const ids = scene.points.filter((point) => point.role === 'vertex').map((point) => point.id);
  let next = scene;
  for (let i = 0; i < ids.length; i += 1) {
    for (let j = i + 1; j < ids.length; j += 1) next = withSegment(next, edges, ids[i], ids[j]);
  }
  return next;
}

/**
 * Points along the edges at shares that are not the figure's own, and lines between them.
 * They are what puts crossings *outside* the drawn ends — the trace-method case, and the
 * one the shortlist has the most opportunity to lose.
 */
function ratioWeb(scene: Scene, shares: readonly [string, string][]): Scene {
  const edges = [...edgesOf(scene)].map((key) => key.split('|') as [string, string]);
  let next = scene;
  const made: string[] = [];
  for (const [index, [m, n]] of shares.entries()) {
    const edge = edges[index % edges.length];
    const added = addPoint(next, {
      name: `W${index}`,
      role: 'aux',
      def: { kind: 'ratio', a: edge[0], b: edge[1], m, n },
    });
    next = added.scene;
    made.push(added.id);
  }
  const keys = edgesOf(next);
  for (let i = 0; i < made.length; i += 1) {
    for (let j = i + 1; j < made.length; j += 1) next = withSegment(next, keys, made[i], made[j]);
  }
  for (const id of made) {
    const vertex = next.points.find((point) => point.role === 'vertex');
    if (vertex) next = withSegment(next, keys, id, vertex.id);
  }
  return next;
}

describe('collecting intersection points', () => {
  it('finds where two face diagonals cross', () => {
    const base = cube();
    const edges = edgesOf(base);
    const withDiagonals = withSegment(
      withSegment(base, edges, named(base, 'A'), named(base, 'B1')),
      edges,
      named(base, 'B'),
      named(base, 'A1'),
    );

    const list = crossingsOf(withDiagonals).get(onLineKey(base, 'A', 'B1')) ?? [];
    const lines = list.filter((c) => c.def.kind === 'cross-lines');
    expect(lines.length).toBeGreaterThan(0);
    // The centre of face ABB1A1: (2; 0; 2).
    expect(lines.some((c) => c.at[0] === 2 && c.at[1] === 0 && c.at[2] === 2)).toBe(true);
  });

  it('does not call the common end of two segments a find', () => {
    const base = cube();
    const edges = edgesOf(base);
    const withTwo = withSegment(
      withSegment(base, edges, named(base, 'A'), named(base, 'B1')),
      edges,
      named(base, 'A'),
      named(base, 'C'),
    );
    for (const list of crossingsOf(withTwo).values()) {
      expect(list.some((c) => c.def.kind === 'cross-lines')).toBe(false);
    }
  });

  it('finds where a segment meets the plane of a face', () => {
    const base = cube();
    // A segment running down and across from above the base — it meets the base plane.
    const above = addPoint(base, { name: 'P', role: 'aux', def: { kind: 'coords', x: '1', y: '1', z: '4' } });
    const below = addPoint(above.scene, { name: 'Q', role: 'aux', def: { kind: 'coords', x: '3', y: '1', z: '-2' } });
    const scene = withSegment(below.scene, edgesOf(below.scene), above.id, below.id);

    const list = crossingsOf(scene).get(canonicalEdgeKey(above.id, below.id)) ?? [];
    expect(list.some((c) => c.def.kind === 'cross-plane')).toBe(true);
  });

  /**
   * A topology edge is never in `Scene.segments`, so before it took part in the collection
   * the place where a drawn line crosses an edge offered nothing at all — and it is that
   * place a trace construction starts from.
   */
  it('offers the crossing of a drawn line and an edge on both of them', () => {
    const base = cube();
    // Q lies in the face ABB1A1; the line AQ meets the line A1B1 at (34/5; 0; 4).
    const q = addPoint(base, { name: 'Q', role: 'aux', def: { kind: 'coords', x: '17/5', y: '0', z: '2' } });
    const scene = withSegment(q.scene, edgesOf(q.scene), named(base, 'A'), q.id);
    const map = crossingsOf(scene);

    const edgeKey = onLineKey(base, 'A1', 'B1');
    const edgeCandidates = (map.get(edgeKey) ?? []).filter((c) => c.def.kind === 'cross-lines');
    expect(edgeCandidates).toHaveLength(1);
    expect(edgeCandidates[0].at).toEqual([34 / 5, 0, 4]);

    const drawnCandidates = (map.get(canonicalEdgeKey(named(base, 'A'), q.id)) ?? [])
      .filter((c) => c.def.kind === 'cross-lines');
    const shared = drawnCandidates.find((c) => c.at[0] === 34 / 5 && c.at[2] === 4);
    expect(shared).toBeDefined();
    // One and the same construction, whichever line it is asked for.
    expect(shared?.def).toEqual(edgeCandidates[0].def);
    // The drawn line also crosses the line of edge BB1 on its way, and says so.
    expect(drawnCandidates.some((c) => c.at[0] === 4)).toBe(true);
  });

  /**
   * A line that is not on the drawing is not a click target either (D-055, D-073), and a
   * candidate is a click target: snapping to the crossing with an invisible line would
   * name, in the ghost label, a line the class cannot see.
   */
  it('leaves a line that is off the drawing out of the pass', () => {
    const base = cube();
    const edges = edgesOf(base);
    const scene = withSegment(
      withSegment(base, edges, named(base, 'A'), named(base, 'B1')),
      edges,
      named(base, 'B'),
      named(base, 'A1'),
    );
    const first = canonicalEdgeKey(named(base, 'A'), named(base, 'B1'));
    const second = canonicalEdgeKey(named(base, 'B'), named(base, 'A1'));
    const crossing = (map: ReadonlyMap<string, readonly { def: PointDef }[]>, key: string) =>
      (map.get(key) ?? []).filter((candidate) => candidate.def.kind === 'cross-lines');

    expect(crossing(crossingsOf(scene), first)).toHaveLength(1);
    // Hiding the second diagonal takes the crossing off both of them: the line that is
    // gone offers nothing, and the one still drawn no longer points at it.
    const withoutSecond = crossingsOf(scene, new Set([segmentId(named(base, 'B'), named(base, 'A1'))]));
    expect(crossing(withoutSecond, first)).toHaveLength(0);
    expect(withoutSecond.get(second)).toBeUndefined();
  });

  /**
   * The defect the milestone is about: the continuation of an edge is drawn exactly so the
   * intersection beyond the vertex can be taken, and a click there used to snap to the
   * nearest quarter — 1¾ of the edge instead of the crossing at 1,7.
   */
  it('snaps a click on an edge continuation to the crossing rather than to a quarter', () => {
    const base = cube();
    const q = addPoint(base, { name: 'Q', role: 'aux', def: { kind: 'coords', x: '17/5', y: '0', z: '2' } });
    const scene = withSegment(q.scene, edgesOf(q.scene), named(base, 'A'), q.id);
    const resolved = resolveScene(scene);
    const a1 = named(base, 'A1');
    const b1 = named(base, 'B1');
    const hit = {
      a: a1,
      b: b1,
      from: vApprox(positionOf(resolved, a1)),
      to: vApprox(positionOf(resolved, b1)),
      at: [6.9, 0, 4] as [number, number, number],
    };

    const withoutCandidates = segmentClickToPlacement(hit, { snap: true });
    expect(withoutCandidates?.spot).toEqual({ kind: 'new', def: { kind: 'on-line', a: a1, b: b1, t: '7/4' } });

    const placement = segmentClickToPlacement(
      { ...hit, crossings: crossingsOf(scene).get(canonicalEdgeKey(a1, b1)) },
      { snap: true },
    );
    expect(placement?.spot).toMatchObject({ kind: 'new', def: { kind: 'cross-lines' } });
    expect(placement?.at).toEqual([34 / 5, 0, 4]);
  });

  /**
   * Two edges of a convex polyhedron never cross strictly inside both of their lengths:
   * either they share a vertex or they are skew. So an edge-to-edge crossing is worth
   * collecting only on the continuations — which is exactly where the trace method works.
   */
  it('finds where two edges of a regular hexagonal prism meet beyond their ends', () => {
    const scene = fromTemplate('prism', { n: '6', a: '2', h: '5' });
    const map = crossingsOf(scene);
    const candidates = map.get(onLineKey(scene, 'A', 'B')) ?? [];
    const meetings = candidates.filter((candidate) => candidate.def.kind === 'cross-lines');
    expect(meetings.length).toBeGreaterThan(0);
    // Every one of them lies beyond the edge itself: inside, an edge meets nothing.
    const resolved = resolveScene(scene);
    const from = vApprox(positionOf(resolved, named(scene, 'A')));
    const to = vApprox(positionOf(resolved, named(scene, 'B')));
    const leg = [0, 1, 2].map((axis) => to[axis] - from[axis]);
    const lengthSq = leg.reduce((sum, value) => sum + value * value, 0);
    for (const meeting of meetings) {
      const share = [0, 1, 2]
        .reduce((sum, axis) => sum + (meeting.at[axis] - from[axis]) * leg[axis], 0) / lengthSq;
      expect(share < 0 || share > 1).toBe(true);
    }
  });
});

describe('the shortlist loses nothing', () => {
  const figures: [string, () => Scene][] = [
    ['cube with every diagonal drawn', () => allDiagonals(cube())],
    ['box with every diagonal drawn', () => allDiagonals(fromTemplate('box', { a: '4', b: '3', c: '5' }))],
    ['tetrahedron with a web of ratio points', () => ratioWeb(
      fromTemplate('tetrahedron', { a: '3' }),
      [['1', '2'], ['1', '3'], ['2', '3'], ['1', '4'], ['3', '4'], ['2', '5']],
    )],
    ['hexagonal prism', () => fromTemplate('prism', { n: '6', a: '2', h: '5' })],
    ['hexagonal prism with a web of ratio points', () => ratioWeb(
      fromTemplate('prism', { n: '6', a: '2', h: '5' }),
      [['1', '2'], ['2', '3'], ['1', '4'], ['3', '5'], ['1', '6'], ['5', '2']],
    )],
    ['square pyramid with a web of ratio points', () => ratioWeb(
      fromTemplate('pyramid', { n: '4', a: '4', h: '6' }),
      [['1', '2'], ['1', '3'], ['2', '5'], ['3', '4'], ['1', '5'], ['4', '5']],
    )],
    ['octahedron with every diagonal drawn', () => allDiagonals(fromTemplate('octahedron', { a: '2' }))],
  ];

  it.each(figures)('offers exactly what the exhaustive pass finds: %s', (_name, build) => {
    const scene = build();
    const faces = facesOf(scene);
    const resolved = resolveScene(scene);
    const offered = sortedEntries(collectCrossings(scene, resolved, faces, DRAWN));
    expect(offered).toEqual(sortedReference(referenceCrossings(scene, faces)));
    // A sweep that compared two empty answers would prove nothing.
    expect(offered.reduce((count, [, list]) => count + list.length, 0)).toBeGreaterThan(3);
  });

  it.each(figures)('offers only points that lie exactly on the lines they name: %s', (_name, build) => {
    expectCandidatesExact(build());
  });

  /**
   * The continuation is presentation, not geometry: the span a candidate is looked for in
   * does not depend on it. That is why a click on a dashed continuation finds the crossing
   * that is visibly there — the candidate was already collected before the line was
   * continued, and continuing it only stretched the picker over it.
   */
  it('collects the same candidates whether or not the lines are continued', () => {
    const plain = allDiagonals(cube());
    const continued: Scene = {
      ...plain,
      segments: plain.segments.map((segment) => ({ ...segment, extend: true as const })),
      edgeStyles: [...edgesOf(plain)].map((key) => ({ key, extend: true as const })),
    };
    expect(sortedEntries(crossingsOf(continued))).toEqual(sortedEntries(crossingsOf(plain)));
  });
});

/**
 * A candidate captures a click within a fifth of the line's length (`CROSSING_TOLERANCE` in
 * `onSegment.ts`), which is what lets a teacher aim at a crossing at all. Now that the
 * figure's own edges collect candidates, that tolerance reaches every edge of every
 * drawing — so a click meant for a place *on* an edge must not be pulled to a crossing
 * standing just past its vertex.
 *
 * On a convex polyhedron it cannot be: a face plane never cuts an edge between its ends,
 * and two edges meet only at a shared vertex, which is discarded. What is left is a
 * distance, and the sweep below measures it over the whole template library rather than
 * arguing about it. The nearest one is more than half an edge away.
 */
describe('a click inside an edge is out of reach of the candidates beyond it', () => {
  const library: [string, Record<string, string>][] = [
    ['cube', { a: '4' }],
    ['box', { a: '4', b: '3', c: '5' }],
    ['prism', { n: '3', a: '2', h: '5' }],
    ['prism', { n: '4', a: '2', h: '5' }],
    ['prism', { n: '6', a: '2', h: '5' }],
    ['prism', { n: '8', a: '2', h: '5' }],
    ['prism', { n: '12', a: '2', h: '5' }],
    ['pyramid', { n: '3', a: '4', h: '6' }],
    ['pyramid', { n: '4', a: '4', h: '6' }],
    ['pyramid', { n: '6', a: '4', h: '6' }],
    ['pyramid', { n: '8', a: '4', h: '6' }],
    ['pyramid', { n: '12', a: '4', h: '6' }],
    ['tetrahedron', { a: '3' }],
    ['octahedron', { a: '2' }],
  ];

  it.each(library)('keeps every candidate a fifth of a length clear of %s %j', (id, params) => {
    const scene = fromTemplate(id, params);
    const resolved = resolveScene(scene);
    const map = collectCrossings(scene, resolved, computeFigure(scene, resolved).faces, DRAWN);
    for (const [key, list] of map) {
      const [one, two] = key.split('|');
      const from = vApprox(positionOf(resolved, one));
      const to = vApprox(positionOf(resolved, two));
      const leg = [0, 1, 2].map((axis) => to[axis] - from[axis]);
      const lengthSq = leg.reduce((sum, value) => sum + value * value, 0);
      for (const candidate of list) {
        const t = [0, 1, 2]
          .reduce((sum, axis) => sum + (candidate.at[axis] - from[axis]) * leg[axis], 0) / lengthSq;
        const outside = t < 0 ? -t : t > 1 ? t - 1 : 0;
        expect(outside === 0 || outside > 0.2, `${id} ${key} at share ${t}`).toBe(true);
      }
    }
  });
});

describe('the cost of the eager pass', () => {
  /**
   * The budget is a guard against a change of order, not a benchmark. The largest figure
   * the platform supports has 40 vertices; this one is a grid on a paraboloid, so every
   * point is a hull vertex — 71 edges and 33 faces, more lines than any school drawing.
   * The whole pass measured about 13 ms on the machine this was written on (21 ms on the
   * first, cold call) and about 38 ms with the shortlist removed. The budget below is
   * generous by an order of magnitude on purpose: a loaded or much slower runner must not
   * fail the build, while dropping the shortlist, or moving the face planes back inside
   * the loop, would be caught.
   */
  it('stays within its budget on a forty-vertex figure', () => {
    let scene: Scene = fromTemplate('empty', {});
    let count = 0;
    for (let x = -2; x <= 2; x += 1) {
      for (let y = -3; y <= 4; y += 1) {
        count += 1;
        scene = addPoint(scene, {
          name: `V${count}`,
          role: 'vertex',
          def: { kind: 'coords', x: String(x), y: String(y), z: String(x * x + y * y) },
        }).scene;
      }
    }
    const resolved = resolveScene(scene);
    const figure = computeFigure(scene, resolved);
    expect(scene.points).toHaveLength(40);
    expect(figure.analysis.status).toBe('valid');
    expect(faceBoundaryEdges(figure.faces).length).toBeGreaterThan(60);

    // The best of several runs, because the first one also pays for a cold JIT and says
    // more about the machine than about the work.
    let best = Number.POSITIVE_INFINITY;
    let map = new Map();
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const started = performance.now();
      map = collectCrossings(scene, resolved, figure.faces, DRAWN);
      best = Math.min(best, performance.now() - started);
    }
    expect(map.size).toBeGreaterThan(0);
    expect(best).toBeLessThan(100);
  });
});
