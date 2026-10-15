import { describe, expect, it } from 'vitest';
import { planeFromPoints } from '../geometry/section';
import { radIsZero, radSign } from '../math/rad';
import { vCross, vDot, vEq, vIsZero, vSub, vTriple, type V3 } from '../math/vec3';
import { computeFigure, topologyEdgeKeys, type FigureFace } from '../model/figure';
import { lineThroughBody } from '../model/parallelLine';
import { resolveSections } from '../model/sections';
import { resolveScene } from '../model/resolveScene';
import { addPoint, canonicalEdgeKey } from '../model/sceneObjects';
import type { ResolvedScene, Scene } from '../model/types';
import { MOVED_ROUND_SECTION_TARGET, planParallelLine, planProjection, planSegmentAlong } from './parallelConstructions';
import { createInitialState, reducer, type AppState } from './store';
import { run } from '../test/storeHarness';
import { templateScene } from '../test/scenes';

/**
 * The lines and projections along a direction, swept: every probe point against every
 * direction through two vertices (and every face for a projection). The answer is checked with
 * exact arithmetic on what the plan builds — the new points lie on the surface, on the line
 * through the probe, with the definition their end calls for — and a refusal is checked against
 * its true cause.
 */
interface World {
  name: string;
  scene: Scene;
  resolved: ResolvedScene;
  faces: FigureFace[];
  vertices: string[];
  /** Vertices, the midpoints of all vertex pairs and points beyond the ends of the edges. */
  probes: string[];
}

function world(name: string, template: string, params: Record<string, string>, extra = true): World {
  let scene = templateScene(template, params);
  const faces0 = computeFigure(scene, resolveScene(scene)).faces;
  const vertices = scene.points.filter((point) => point.role === 'vertex').map((point) => point.id);
  const probes = [...vertices];
  if (extra) {
    for (let i = 0; i < vertices.length; i += 1) {
      for (let j = i + 1; j < vertices.length; j += 1) {
        const mid = addPoint(scene, { name: `m${i}_${j}`, role: 'aux', def: { kind: 'midpoint', a: vertices[i], b: vertices[j] } });
        scene = mid.scene;
        probes.push(mid.id);
      }
    }
    for (const key of topologyEdgeKeys(faces0)) {
      const [a, b] = key.split('|');
      const out = addPoint(scene, { name: `o${a}${b}`, role: 'aux', def: { kind: 'on-line', a, b, t: '3/2' } });
      scene = out.scene;
      probes.push(out.id);
    }
  }
  const resolved = resolveScene(scene);
  return { name, scene, resolved, faces: computeFigure(scene, resolved).faces, vertices, probes };
}

const WORLDS = [
  world('cube', 'cube', { a: '4' }),
  world('regular 4-pyramid', 'pyramid', { n: '4', a: '6', h: '6' }),
  world('regular 3-prism', 'prism', { n: '3', a: '4', h: '5' }),
];

const at = (w: { resolved: ResolvedScene }, id: string): V3 => {
  const position = w.resolved.byId.get(id)?.position;
  if (!position) throw new Error(`no position for ${id}`);
  return position;
};

function onSurface(faces: readonly FigureFace[], point: V3): boolean {
  return faces.some((face) => {
    const plane = planeFromPoints(face.positions[0], face.positions[1], face.positions[2]);
    if (!plane || !radIsZero(vDot(plane.normal, vSub(point, plane.point)))) return false;
    let positive = false;
    let negative = false;
    face.positions.forEach((from, index) => {
      const to = face.positions[(index + 1) % face.positions.length];
      const sign = radSign(vDot(vCross(vSub(to, from), vSub(point, from)), plane.normal));
      if (sign > 0) positive = true;
      if (sign < 0) negative = true;
    });
    return !(positive && negative);
  });
}

const directions = (w: World): [string, string][] => {
  const result: [string, string][] = [];
  for (let i = 0; i < w.vertices.length; i += 1) {
    for (let j = i + 1; j < w.vertices.length; j += 1) result.push([w.vertices[i], w.vertices[j]]);
  }
  return result;
};

describe('a line through a point parallel to a line', () => {
  for (const w of WORLDS) {
    it(`draws the chord, or refuses for a true cause, over ${w.name}`, () => {
      const stats = { ok: 0, onLine: 0, misses: 0, touches: 0, edge: 0 };
      for (const k of w.probes) {
        for (const line of directions(w)) {
          const label = `${w.name} ${k} ∥ ${line}`;
          const plan = planParallelLine(w.scene, w.resolved, w.faces, k, line);
          const kAt = at(w, k);
          const d = vSub(at(w, line[1]), at(w, line[0]));
          if (vIsZero(vCross(d, vSub(kAt, at(w, line[0]))))) {
            stats.onLine += 1;
            expect(plan.ok, label).toBe(false);
            if (!plan.ok) expect(plan.reason, label).toContain('лежит на прямой');
            continue;
          }
          const chord = lineThroughBody(w.faces, kAt, d);
          if (!chord.ok) {
            expect(plan.ok, label).toBe(false);
            if (plan.ok) continue;
            if (chord.reason === 'misses') {
              stats.misses += 1;
              expect(plan.reason, label).toContain('не проходит через фигуру');
            } else {
              stats.touches += 1;
              expect(plan.reason, label).toContain('касается фигуры только');
            }
            continue;
          }
          const [near, far] = chord.ends;
          if (!plan.ok) {
            // The only refusals of a real chord: an edge, or a line already drawn.
            stats.edge += 1;
            expect(plan.reason, label).toMatch(/^Эта прямая — ребро |^Эта прямая уже проведена$/);
            continue;
          }
          stats.ok += 1;
          const after = resolveScene(plan.scene);
          const added = plan.scene.points.slice(w.scene.points.length);
          // A new point lies on the surface and on the line through K, and stands where an end is.
          for (const point of added) {
            const position = after.byId.get(point.id)?.position;
            expect(position, `${label}: ${point.id} resolves`).toBeTruthy();
            expect(onSurface(w.faces, position as V3), `${label}: on the surface`).toBe(true);
            expect(vIsZero(vCross(vSub(position as V3, kAt), d)), `${label}: on the line`).toBe(true);
            expect(point.origin, label).toBe('segment');
            expect(['cross-lines', 'cross-plane'], label).toContain(point.def.kind);
            if (point.def.kind === 'cross-plane') expect(point.def.along, label).toEqual(line);
          }
          expect(added.length, label).toBeLessThanOrEqual(2);
          // The drawn segment: K … far end when K is before the chord, the chord otherwise.
          expect(plan.select?.kind, label).toBe('segment');
          if (plan.select?.kind !== 'segment') continue;
          const ends = plan.select.pointIds.map((id) => after.byId.get(id)!.position as V3);
          const before = radSign(vDot(d, vSub(near.at, kAt))) > 0;
          const behind = radSign(vDot(d, vSub(far.at, kAt))) < 0;
          const expected = before ? [kAt, far.at] : behind ? [near.at, kAt] : [near.at, far.at];
          expect(
            (vEq(ends[0], expected[0]) && vEq(ends[1], expected[1])) || (vEq(ends[0], expected[1]) && vEq(ends[1], expected[0])),
            `${label}: the segment's ends`,
          ).toBe(true);
          const drawnId = plan.select.id;
          expect(
            plan.scene.segments.some((segment) => segment.id === drawnId),
            label,
          ).toBe(true);
          // A vertex end is the vertex, never a point beside it.
          for (const end of [near, far]) {
            if (end.kind === 'vertex' && !vEq(end.at, kAt)) {
              expect(plan.select.pointIds, label).toContain(end.pointId);
            }
          }
        }
      }
      expect(stats.ok, JSON.stringify(stats)).toBeGreaterThan(50);
      expect(stats.onLine, JSON.stringify(stats)).toBeGreaterThan(5);
      expect(stats.misses, JSON.stringify(stats)).toBeGreaterThan(5);
      expect(stats.touches, JSON.stringify(stats)).toBeGreaterThan(0);
      expect(stats.edge, JSON.stringify(stats)).toBeGreaterThan(5);
    }, 120_000);
  }

  it('says the line is already drawn the second time, and offers nothing new', () => {
    const w = WORLDS[1];
    const id = (name: string) => w.scene.points.find((point) => point.name === name)!.id;
    const k = midOf(w, id('S'), id('B'));
    // K halfway up SB: the line through K parallel to SC ends on the base edge BC.
    const first = planParallelLine(w.scene, w.resolved, w.faces, k, [id('S'), id('C')]);
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    const scene = first.scene;
    const resolved = resolveScene(scene);
    const again = planParallelLine(scene, resolved, computeFigure(scene, resolved).faces, k, [id('S'), id('C')]);
    expect(again).toEqual({ ok: false, reason: 'Эта прямая уже проведена' });
  });

  it('draws a chord from a point on an edge to a point inside a face, the point itself being the end', () => {
    const bare = world('bare pyramid', 'pyramid', { n: '4', a: '6', h: '6' }, false);
    const id = (name: string) => bare.scene.points.find((point) => point.name === name)!.id;
    const third = addPoint(bare.scene, { name: 'K', role: 'aux', def: { kind: 'on-line', a: id('S'), b: id('B'), t: '1/3' } });
    const scene = third.scene;
    const resolved = resolveScene(scene);
    const faces = computeFigure(scene, resolved).faces;
    const plan = planParallelLine(scene, resolved, faces, third.id, [id('S'), id('D')]);
    expect(plan.ok).toBe(true);
    if (!plan.ok) return;
    const added = plan.scene.points.slice(scene.points.length);
    expect(added).toHaveLength(1);
    expect(added[0].def).toMatchObject({ kind: 'cross-plane', a: third.id, along: [id('S'), id('D')] });
    expect(plan.select).toMatchObject({ kind: 'segment', pointIds: expect.arrayContaining([third.id, added[0].id]) });
  });
});

function midOf(w: World, a: string, b: string): string {
  const found = w.scene.points.find(
    (point) => point.def.kind === 'midpoint' && [point.def.a, point.def.b].sort().join() === [a, b].sort().join(),
  );
  if (!found) throw new Error('no midpoint');
  return found.id;
}

describe('the projection of a point along a direction', () => {
  for (const w of WORLDS) {
    it(`lands in the face plane along the line, or refuses for a true cause, over ${w.name}`, () => {
      const stats = { ok: 0, parallel: 0, inPlane: 0, reused: 0 };
      for (const k of w.probes) {
        for (const line of directions(w)) {
          const d = vSub(at(w, line[1]), at(w, line[0]));
          for (const face of w.faces) {
            const label = `${w.name} ${k} along ${line} onto ${face.ids}`;
            const plane = planeFromPoints(face.positions[0], face.positions[1], face.positions[2])!;
            const plan = planProjection(w.scene, w.resolved, w.faces, { kind: 'point', id: k }, line, { kind: 'face', refs: face.ids });
            if (radIsZero(vDot(plane.normal, d))) {
              stats.parallel += 1;
              expect(plan.ok, label).toBe(false);
              if (!plan.ok) expect(plan.reason, label).toMatch(/параллельна плоскости .+: проекции вдоль неё нет$/);
              continue;
            }
            const kAt = at(w, k);
            if (radIsZero(vDot(plane.normal, vSub(kAt, plane.point)))) {
              stats.inPlane += 1;
              expect(plan.ok, label).toBe(false);
              if (!plan.ok) expect(plan.reason, label).toMatch(/^Точка .+ лежит в плоскости .+: её проекция — она сама$/);
              continue;
            }
            expect(plan.ok, label).toBe(true);
            if (!plan.ok || plan.select?.kind !== 'point') continue;
            const after = resolveScene(plan.scene);
            const image = after.byId.get(plan.select.id)!.position as V3;
            expect(radIsZero(vDot(plane.normal, vSub(image, plane.point))), `${label}: in the plane`).toBe(true);
            expect(vIsZero(vCross(vSub(image, kAt), d)), `${label}: along the line`).toBe(true);
            const standing = w.scene.points.some((point) => vEq(at(w, point.id), image));
            if (standing) {
              stats.reused += 1;
              expect(plan.done, label).toBe(true);
              expect(plan.scene, label).toBe(w.scene);
            } else {
              stats.ok += 1;
              expect(plan.done, label).toBe(false);
              expect(plan.scene.points.length, label).toBe(w.scene.points.length + 1);
            }
          }
        }
      }
      expect(stats.ok, JSON.stringify(stats)).toBeGreaterThan(100);
      expect(stats.parallel, JSON.stringify(stats)).toBeGreaterThan(50);
      expect(stats.inPlane, JSON.stringify(stats)).toBeGreaterThan(50);
      expect(stats.reused, JSON.stringify(stats)).toBeGreaterThan(20);
    }, 240_000);
  }
});

const stateOf = (w: World): AppState => ({ ...createInitialState(), scene: w.scene });

describe('the reducer builds what the planners planned, in one history step', () => {
  it('adds the chord and its ends as one undoable step, and selects the segment', () => {
    const w = WORLDS[1];
    const id = (name: string) => w.scene.points.find((point) => point.name === name)!.id;
    const k = midOf(w, id('S'), id('B'));
    const state = stateOf(w);
    const after = run(state, { type: 'add-parallel-line', point: k, line: [id('S'), id('D')] });
    expect(after.scene.segments.length).toBe(state.scene.segments.length + 1);
    expect(after.created?.kind).toBe('segment');
    expect(reducer(after, { type: 'undo' }).scene).toEqual(state.scene);
  });

  it('hands over the point that already stands at a projection and builds nothing', () => {
    const w = WORLDS[0];
    const id = (name: string) => w.scene.points.find((point) => point.name === name)!.id;
    const state = stateOf(w);
    const face = w.faces.find((f) => ['B', 'C', 'C1', 'B1'].every((name) => f.ids.includes(id(name))))!;
    const after = run(state, {
      type: 'project-along',
      subject: { kind: 'point', id: id('A1') },
      along: [id('A'), id('B')],
      onto: { kind: 'face', refs: face.ids },
    });
    expect(after.scene).toBe(state.scene);
    expect(after.created).toEqual({ kind: 'point', id: id('B1') });
  });

  it('projects a segment and a section, and builds the segment between two lines, each as one undoable step', () => {
    const w = WORLDS[0];
    const id = (name: string) => w.scene.points.find((point) => point.name === name)!.id;
    const state = stateOf(w);
    const face = w.faces.find((f) => ['B', 'C', 'C1', 'B1'].every((name) => f.ids.includes(id(name))))!;
    // A₁D along AB onto BB₁C₁C: an image for each end, joined.
    const segment = run(state, {
      type: 'project-along',
      subject: { kind: 'segment', ends: [id('A1'), id('D')] },
      along: [id('A'), id('B')],
      onto: { kind: 'face', refs: face.ids },
    });
    expect(segment.scene.segments.length).toBe(state.scene.segments.length + 1);
    expect(segment.created?.kind).toBe('segment');
    expect(reducer(segment, { type: 'undo' }).scene).toEqual(state.scene);

    const cut = run(state, { type: 'add-section', plane: { refs: [id('A'), id('C'), id('B1')] } });
    const section = run(cut, {
      type: 'project-along',
      subject: { kind: 'section', id: cut.scene.sections[0].id },
      along: [id('A'), id('B')],
      onto: { kind: 'face', refs: face.ids },
    });
    expect(section.scene.segments.length).toBeGreaterThan(cut.scene.segments.length);
    expect(reducer(section, { type: 'undo' }).scene).toEqual(cut.scene);

    const between = run(state, {
      type: 'add-segment-along',
      first: [id('A'), id('B')],
      second: [id('C'), id('C1')],
      along: [id('A'), id('D1')],
    });
    expect(between.scene.segments.length).toBe(state.scene.segments.length + 1);
    expect(reducer(between, { type: 'undo' }).scene).toEqual(state.scene);
  });

  it('ignores a dispatch whose objects are gone', () => {
    const state = stateOf(WORLDS[0]);
    expect(reducer(state, { type: 'add-parallel-line', point: 'nope', line: ['A', 'B'] })).toBe(state);
  });
});

describe('the words of the refusals', () => {
  it('names a moved section of a round solid as not a plane to project onto', () => {
    expect(MOVED_ROUND_SECTION_TARGET).toBe(
      'Верните плоскость сечения на место кнопкой «Вернуть»: перенос сечения круглого тела точкой не задаётся',
    );
  });
});

/* ─────────────────────────────── the segment between two lines ─────────────────────────────── */

describe('the segment between two lines parallel to a third', () => {
  /** The edges, and — on the tetrahedron — the medians of its faces from every vertex to the opposite edges' midpoints. */
  const edgeLines = (w: World): [string, string][] => {
    const lines = [...topologyEdgeKeys(w.faces)].map((key) => key.split('|') as [string, string]);
    for (const point of w.scene.points) {
      if (point.def.kind !== 'midpoint') continue;
      for (const vertex of w.vertices) {
        if (vertex !== point.def.a && vertex !== point.def.b) lines.push([vertex, point.id]);
      }
    }
    return lines;
  };
  /** The tetrahedron with the midpoints of its edges, so that medians of faces are lines too. */
  function tetrahedron(): World {
    const bare = world('tetrahedron', 'tetrahedron', { a: '4' }, false);
    let scene = bare.scene;
    for (const key of topologyEdgeKeys(bare.faces)) {
      const [a, b] = key.split('|');
      scene = addPoint(scene, { name: `m${a}${b}`, role: 'aux', def: { kind: 'midpoint', a, b } }).scene;
    }
    const resolved = resolveScene(scene);
    return { ...bare, scene, resolved, faces: computeFigure(scene, resolved).faces };
  }
  const SOLIDS = [tetrahedron(), world('cube', 'cube', { a: '4' }, false)];

  for (const w of SOLIDS) {
    it(`builds P, Q and PQ ∥ the direction, or refuses for a true cause, over ${w.name}`, () => {
      const stats = { ok: 0, skew: 0, coplanarDirection: 0, parallelPlane: 0, inPlane: 0, meet: 0, same: 0, edge: 0 };
      const lines = edgeLines(w);
      for (const first of lines) {
        for (const second of lines) {
          for (const along of lines) {
            const label = `${w.name} ${first} ${second} ∥ ${along}`;
            const plan = planSegmentAlong(w.scene, w.resolved, w.faces, first, second, along);
            if (canonicalEdgeKey(first[0], first[1]) === canonicalEdgeKey(second[0], second[1])) {
              stats.same += 1;
              expect(plan.ok, label).toBe(false);
              continue;
            }
            const [a, b, c, d, e, f] = [...first, ...second, ...along].map((id) => at(w, id));
            const normal = vCross(vSub(d, c), vSub(f, e));
            if (vIsZero(normal)) {
              stats.skew += 1;
              expect(plan.ok, label).toBe(false);
              if (!plan.ok) expect(plan.reason, label).toContain('параллельны');
              continue;
            }
            if (radIsZero(vDot(normal, vSub(e, c)))) {
              stats.coplanarDirection += 1;
              expect(plan.ok, label).toBe(false);
              if (!plan.ok) expect(plan.reason, label).toContain('лежит в плоскости');
              continue;
            }
            if (radIsZero(vDot(normal, vSub(b, a)))) {
              const inside = radIsZero(vDot(normal, vSub(a, c)));
              stats[inside ? 'inPlane' : 'parallelPlane'] += 1;
              expect(plan.ok, label).toBe(false);
              if (!plan.ok) expect(plan.reason, label).toContain(inside ? 'лежит в плоскости' : 'параллельна плоскости');
              continue;
            }
            // The lines AB and CD meet exactly when they are coplanar and not parallel; then P = Q.
            const meet = radIsZero(vTriple(vSub(b, a), vSub(d, c), vSub(c, a)));
            if (meet) {
              stats.meet += 1;
              expect(plan.ok, label).toBe(false);
              if (!plan.ok) expect(plan.reason, label).toContain('вырождается в точку');
              continue;
            }
            stats.ok += 1;
            expect(plan.ok, label).toBe(true);
            if (!plan.ok || plan.select === null) continue;
            const after = resolveScene(plan.scene);
            if (plan.select.kind === 'point') {
              // PQ is an edge of the figure: the hull draws it, so only P is handed over.
              stats.edge += 1;
              const p = after.byId.get(plan.select.id)!.position as V3;
              expect(vIsZero(vCross(vSub(p, a), vSub(b, a))), `${label}: P on the first line`).toBe(true);
              continue;
            }
            expect(plan.select.kind, label).toBe('segment');
            if (plan.select.kind !== 'segment') continue;
            const [p, q] = plan.select.pointIds.map((id) => after.byId.get(id)!.position as V3);
            expect(vIsZero(vCross(vSub(p, a), vSub(b, a))), `${label}: P on the first line`).toBe(true);
            expect(vIsZero(vCross(vSub(q, c), vSub(d, c))), `${label}: Q on the second line`).toBe(true);
            expect(vIsZero(vCross(vSub(q, p), vSub(f, e))), `${label}: PQ ∥ the direction`).toBe(true);
            expect(vEq(p, q), label).toBe(false);
            expect(radIsZero(vDot(normal, vSub(p, c))), `${label}: P in the plane through the second line`).toBe(true);
            // Nothing but points and a segment was added.
            expect(plan.scene.points.length - w.scene.points.length, label).toBeLessThanOrEqual(2);
          }
        }
      }
      expect(stats.ok, JSON.stringify(stats)).toBeGreaterThan(20);
      expect(stats.skew, JSON.stringify(stats)).toBeGreaterThan(5);
      expect(stats.coplanarDirection, JSON.stringify(stats)).toBeGreaterThan(5);
      expect(stats.meet, JSON.stringify(stats)).toBeGreaterThan(5);
    }, 300_000);
  }

  it('builds the median-parallel segment of the tetrahedron problem', () => {
    const w = SOLIDS[0];
    const id = (name: string) => w.scene.points.find((point) => point.name === name)!.id;
    // Two medians of the faces ABC and ABD drawn as segments, and a third median as the direction.
    let scene = w.scene;
    const mid = (a: string, b: string, name: string) => {
      const added = addPoint(scene, { name, role: 'aux', def: { kind: 'midpoint', a: id(a), b: id(b) } });
      scene = added.scene;
      return added.id;
    };
    const mBC = mid('B', 'C', 'P1');
    const mBD = mid('B', 'D', 'P2');
    const mAC = mid('A', 'C', 'P3');
    const resolved = resolveScene(scene);
    const faces = computeFigure(scene, resolved).faces;
    // AP1 and DP3 are skew medians of two faces; the direction is a third median, B-P3.
    const plan = planSegmentAlong(scene, resolved, faces, [id('A'), mBC], [id('D'), mAC], [id('C'), mBD]);
    expect(plan.ok, plan.ok ? '' : plan.reason).toBe(true);
    if (!plan.ok) return;
    expect(plan.scene.segments.length).toBe(scene.segments.length + 1);
    const added = plan.scene.points.slice(scene.points.length);
    expect(added.map((point) => point.def.kind).sort()).toEqual(['cross-lines', 'cross-plane']);
    expect(added.find((point) => point.def.kind === 'cross-plane')!.def).toMatchObject({ form: 'parallel-line' });
  });
});

/* ───────────────────────────── the projection of a segment and a section ───────────────────────────── */

describe('the projection of a segment along a direction', () => {
  for (const w of WORLDS.map((one) =>
    world(
      one.name,
      one.name === 'cube' ? 'cube' : one.name.includes('pyramid') ? 'pyramid' : 'prism',
      one.name === 'cube' ? { a: '4' } : one.name.includes('pyramid') ? { n: '4', a: '6', h: '6' } : { n: '3', a: '4', h: '5' },
      false,
    ),
  )) {
    it(`has images in the plane, each on the line through its end, over ${w.name}`, () => {
      const stats = { ok: 0, point: 0, parallel: 0 };
      const segments = directions(w);
      for (const ends of segments) {
        for (const along of directions(w)) {
          for (const face of w.faces) {
            const label = `${w.name} ${ends} along ${along} onto ${face.ids}`;
            const plane = planeFromPoints(face.positions[0], face.positions[1], face.positions[2])!;
            const d = vSub(at(w, along[1]), at(w, along[0]));
            const plan = planProjection(w.scene, w.resolved, w.faces, { kind: 'segment', ends }, along, { kind: 'face', refs: face.ids });
            if (radIsZero(vDot(plane.normal, d))) {
              stats.parallel += 1;
              expect(plan.ok, label).toBe(false);
              continue;
            }
            // The segment collapses exactly when its direction is the projecting one.
            const collapses = vIsZero(vCross(vSub(at(w, ends[1]), at(w, ends[0])), d));
            if (collapses) {
              stats.point += 1;
              expect(plan.ok, label).toBe(false);
              if (!plan.ok) expect(plan.reason, label).toContain('проектируется в точку');
              continue;
            }
            expect(plan.ok, label).toBe(true);
            if (!plan.ok) continue;
            stats.ok += 1;
            const after = resolveScene(plan.scene);
            // Every new point is an image of an end: in the plane, on the line through it.
            const added = plan.scene.points.slice(w.scene.points.length);
            for (const point of added) {
              expect(point.def.kind, label).toBe('cross-plane');
              const position = after.byId.get(point.id)!.position as V3;
              expect(radIsZero(vDot(plane.normal, vSub(position, plane.point))), `${label}: in the plane`).toBe(true);
              const from = point.def.kind === 'cross-plane' ? at(w, point.def.a) : position;
              expect(vIsZero(vCross(vSub(position, from), d)), `${label}: along the direction`).toBe(true);
            }
            expect(added.length, label).toBeLessThanOrEqual(2);
          }
        }
      }
      expect(stats.ok, JSON.stringify(stats)).toBeGreaterThan(100);
      expect(stats.point, JSON.stringify(stats)).toBeGreaterThan(5);
    }, 240_000);
  }
});

describe('the projection of a section along a direction', () => {
  const cube = world('cube', 'cube', { a: '4' }, false);
  const id = (name: string) => cube.scene.points.find((point) => point.name === name)!.id;
  const stateWithSection = (names: string[]): AppState => run(stateOf(cube), { type: 'add-section', plane: { refs: names.map(id) } });

  it('lettering the corners, then projecting each: the images lie in the plane and along the direction', () => {
    const state = stateWithSection(['A', 'C', 'B1']);
    const [cut] = state.scene.sections;
    let checked = 0;
    for (const along of directions(cube)) {
      for (const face of cube.faces) {
        const resolved = resolveScene(state.scene);
        const faces = computeFigure(state.scene, resolved).faces;
        const plane = planeFromPoints(face.positions[0], face.positions[1], face.positions[2])!;
        const d = vSub(at(cube, along[1]), at(cube, along[0]));
        const plan = planProjection(state.scene, resolved, faces, { kind: 'section', id: cut.id }, along, { kind: 'face', refs: face.ids });
        const normal = vCross(vSub(at(cube, id('C')), at(cube, id('A'))), vSub(at(cube, id('B1')), at(cube, id('A'))));
        if (radIsZero(vDot(plane.normal, d))) {
          expect(plan.ok).toBe(false);
          continue;
        }
        if (radIsZero(vDot(normal, d))) {
          expect(plan.ok).toBe(false);
          if (!plan.ok) expect(plan.reason).toContain('оно проектируется в отрезок');
          continue;
        }
        expect(plan.ok, `${along} onto ${face.ids}`).toBe(true);
        if (!plan.ok) continue;
        checked += 1;
        const after = resolveScene(plan.scene);
        const polygon = resolveSections(plan.scene, after, computeFigure(plan.scene, after).faces)[0].geometry;
        expect(polygon?.kind).toBe('polygon');
        const corners = polygon?.kind === 'polygon' ? polygon.polygon.length : 0;
        // Every corner has a letter now, and an image that lies where the projection puts it.
        const images = plan.scene.points.filter((point) => point.def.kind === 'cross-plane' && point.def.along !== undefined);
        for (const image of images) {
          const position = after.byId.get(image.id)!.position as V3;
          expect(radIsZero(vDot(plane.normal, vSub(position, plane.point)))).toBe(true);
          const from = image.def.kind === 'cross-plane' ? (after.byId.get(image.def.a)!.position as V3) : position;
          expect(vIsZero(vCross(vSub(position, from), d))).toBe(true);
        }
        expect(images.length).toBeLessThanOrEqual(corners);
        // The image sides are drawn, and the press is one scene.
        expect(plan.scene.segments.length).toBeGreaterThan(state.scene.segments.length);
        expect(plan.done).toBe(false);
      }
    }
    expect(checked).toBeGreaterThan(30);
  });

  it('refuses a section that lies in the plane it is projected onto', () => {
    const state = stateWithSection(['A', 'B', 'C']);
    const [cut] = state.scene.sections;
    const resolved = resolveScene(state.scene);
    const faces = computeFigure(state.scene, resolved).faces;
    const base = faces.find((face) => ['A', 'B', 'C', 'D'].every((name) => face.ids.includes(id(name))))!;
    const plan = planProjection(state.scene, resolved, faces, { kind: 'section', id: cut.id }, [id('A'), id('A1')], {
      kind: 'face',
      refs: base.ids,
    });
    expect(plan.ok).toBe(false);
    if (!plan.ok) expect(plan.reason).toMatch(/лежит в плоскости .+: его проекция — оно само$/);
  });

  it('projects onto a moved section of the polyhedron by the plane it stands on now', () => {
    const start = stateWithSection(['A', 'C', 'B1']);
    const [cut] = start.scene.sections;
    const moved = run(start, { type: 'set-section-shift', id: cut.id, shift: '1/8' });
    const resolved = resolveScene(moved.scene);
    const faces = computeFigure(moved.scene, resolved).faces;
    const polygon = resolveSections(moved.scene, resolved, faces)[0].geometry;
    expect(polygon?.kind).toBe('polygon');
    if (polygon?.kind !== 'polygon') return;
    const plane = planeFromPoints(polygon.polygon[0], polygon.polygon[1], polygon.polygon[2])!;
    let built = 0;
    for (const along of directions(cube)) {
      const d = vSub(at(cube, along[1]), at(cube, along[0]));
      const plan = planProjection(moved.scene, resolved, faces, { kind: 'point', id: id('D1') }, along, { kind: 'section', id: cut.id });
      if (radIsZero(vDot(plane.normal, d))) {
        expect(plan.ok).toBe(false);
        continue;
      }
      expect(plan.ok, `${along}`).toBe(true);
      if (!plan.ok || plan.select?.kind !== 'point') continue;
      const image = resolveScene(plan.scene).byId.get(plan.select.id)!.position as V3;
      expect(radIsZero(vDot(plane.normal, vSub(image, plane.point))), `${along}: in the moved plane`).toBe(true);
      built += 1;
    }
    expect(built).toBeGreaterThan(10);
  });

  it('refuses to project onto a moved section of a round solid', () => {
    let state = run(createInitialState(), { type: 'set-template', id: 'cylinder' });
    state = run(state, { type: 'add-axial-section', bodyId: state.scene.bodies[0].id });
    // The reducer does not move a round solid's cut, but a file can carry one.
    state = { ...state, scene: { ...state.scene, sections: [{ ...state.scene.sections[0], shift: '1/4' }] } };
    const [cut] = state.scene.sections;
    const before = state.scene.points.length;
    state = run(
      state,
      { type: 'add-derived-point', def: { kind: 'coords', x: '1/3', y: '1/5', z: '1/7' } },
      { type: 'add-derived-point', def: { kind: 'coords', x: '1/2', y: '1/3', z: '1/5' } },
      { type: 'add-derived-point', def: { kind: 'coords', x: '1/2', y: '1/3', z: '3/5' } },
    );
    const [p, q, r] = state.scene.points.slice(before).map((point) => point.id);
    expect(r).toBeTruthy();
    const plan = planProjection(state.scene, resolveScene(state.scene), [], { kind: 'point', id: p }, [q, r], {
      kind: 'section',
      id: cut.id,
    });
    expect(plan).toEqual({ ok: false, reason: MOVED_ROUND_SECTION_TARGET });
  });
});
