import { describe, expect, it } from 'vitest';
import { computeFigure, slotsToPoints, toSolvePoints } from '../model/figure';
import { locationOnSurface } from '../model/parallelLine';
import { planChord, planImage } from '../model/parallelPlans';
import { resolveScene } from '../model/resolveScene';
import { sectionId } from '../model/sceneObjects';
import { resolveSections } from '../model/sections';
import { vCross, vDot, vEq, vIsZero, vSub, type V3 } from '../math/vec3';
import { displayName } from '../math/format';
import { radIsZero } from '../math/rad';
import { planeFromPoints } from '../geometry/section';
import { lineConstruction, projectionConstruction } from '../solve/constructionTasks';
import { solve } from '../solve/solvers';
import type { Cue } from '../solve/types';
import { planParallelLine, planProjection } from './parallelConstructions';
import { planParallelSectionPair } from './sectionConstructions';
import { createInitialState, type Action, type AppState } from './store';
import { planTaskConstruction, taskConstructionHint } from './taskConstruction';
import { facesOf } from '../test/scenes';
import { run } from '../test/storeHarness';

/** A figure of the template with the midpoints of all its edges added: every line a teacher may name. */
function withEdgeMidpoints(templateId: string): AppState {
  const base = run(createInitialState(), { type: 'set-template', id: templateId });
  const faces = facesOf(base);
  const seen = new Set<string>();
  const midpoints: Action[] = [];
  for (const face of faces) {
    face.ids.forEach((a, index) => {
      const b = face.ids[(index + 1) % face.ids.length];
      const key = [a, b].sort().join('|');
      if (seen.has(key)) return;
      seen.add(key);
      midpoints.push({ type: 'add-derived-point', def: { kind: 'midpoint', a, b } });
    });
  }
  return run(base, ...midpoints);
}

function spread<T>(list: readonly T[], cap: number): T[] {
  if (list.length <= cap) return [...list];
  const index = list.map((_, i) => i);
  let seed = 20260930;
  const next = (): number => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = index.length - 1; i > 0; i -= 1) {
    const j = Math.floor(next() * (i + 1));
    [index[i], index[j]] = [index[j], index[i]];
  }
  return index
    .slice(0, cap)
    .sort((a, b) => a - b)
    .map((i) => list[i]);
}

const taskWith = (state: AppState, l1: readonly string[], l2: readonly string[]): AppState =>
  run(
    state,
    { type: 'set-task-kind', kind: 'construct-parallel-sections' },
    ...l1.map((id): Action => ({ type: 'slot-add-point', key: 'l1', id })),
    ...l2.map((id): Action => ({ type: 'slot-add-point', key: 'l2', id })),
  );

describe('the press of “Construct parallel sections”', () => {
  const cube = run(createInitialState(), { type: 'set-template', id: 'cube' });
  const id = (state: AppState, name: string) => state.scene.points.find((point) => point.name === name)?.id ?? '';

  it('is offered once both lines are filled, not before', () => {
    const empty = run(cube, { type: 'set-task-kind', kind: 'construct-parallel-sections' });
    expect(planTaskConstruction(empty.scene, resolveScene(empty.scene), facesOf(empty), empty.taskKind, empty.slots)).toBeNull();
    const half = taskWith(cube, [id(cube, 'A'), id(cube, 'C')], [id(cube, 'B')]);
    expect(planTaskConstruction(half.scene, resolveScene(half.scene), facesOf(half), half.taskKind, half.slots)).toBeNull();
    const other = run(cube, { type: 'set-task-kind', kind: 'section' });
    expect(planTaskConstruction(other.scene, resolveScene(other.scene), facesOf(other), other.taskKind, other.slots)).toBeNull();
  });

  it('builds the two sections in one history step, refuses a second build and undoes at once', () => {
    const asked = taskWith(cube, [id(cube, 'A'), id(cube, 'C')], [id(cube, 'B'), id(cube, 'C1')]);
    const built = run(asked, { type: 'add-construction-from-task' });
    expect(built.scene.sections).toHaveLength(2);
    expect(built.message?.text).toContain('построены');
    const again = run(built, { type: 'add-construction-from-task' });
    expect(again.scene.sections).toHaveLength(2);
    expect(again.message?.text).toBe('Оба сечения уже построены');
    const plan = planTaskConstruction(built.scene, resolveScene(built.scene), facesOf(built), built.taskKind, built.slots);
    expect(plan && taskConstructionHint(built.scene, plan)).toMatch(/^Уже на чертеже: /);
    expect(run(built, { type: 'undo' }).scene.sections).toHaveLength(0);
  });

  it("says why in the drawing press's own words, and builds nothing", () => {
    const meeting = taskWith(cube, [id(cube, 'A'), id(cube, 'B')], [id(cube, 'B'), id(cube, 'C')]);
    const plan = planTaskConstruction(meeting.scene, resolveScene(meeting.scene), facesOf(meeting), meeting.taskKind, meeting.slots);
    expect(plan && taskConstructionHint(meeting.scene, plan)).toBe(
      'Прямые не скрещиваются: единственной пары параллельных плоскостей через них нет.',
    );
    expect(run(meeting, { type: 'add-construction-from-task' }).scene.sections).toHaveLength(0);
  });

  it.each(['cube', 'tetrahedron', 'pyramid', 'prism'])(
    '%s: the solver, the panel and the reducer answer alike for pairs of lines',
    (templateId) => {
      const state = withEdgeMidpoints(templateId);
      const ids = state.scene.points.map((point) => point.id);
      const lines: [string, string][] = [];
      for (let i = 0; i < ids.length; i += 1) for (let j = i + 1; j < ids.length; j += 1) lines.push([ids[i], ids[j]]);
      const pairs: [[string, string], [string, string]][] = [];
      for (let i = 0; i < lines.length; i += 1) for (let j = i + 1; j < lines.length; j += 1) pairs.push([lines[i], lines[j]]);
      const resolved = resolveScene(state.scene);
      const faces = facesOf(state);
      const figure = computeFigure(state.scene, resolved);
      const points = toSolvePoints(figure);
      let built = 0;
      let refused = 0;
      for (const [first, second] of spread(pairs, 200)) {
        const press = planParallelSectionPair(state.scene, resolved, faces, [first, second]);
        const read = slotsToPoints({ l1: first, l2: second }, points, resolved);
        const outcome = solve('construct-parallel-sections', {
          slots: read.slots,
          faces: faces.map((face) => face.positions),
          allPoints: points,
          scene: state.scene,
        });
        // One decision: the solver refuses exactly what the press refuses, and in the press's words.
        expect(outcome.ok, `${first} ${second}`).toBe(press.ok);
        if (!press.ok) {
          refused += 1;
          if (!outcome.ok) expect(outcome.error).toBe(press.reason);
          continue;
        }
        built += 1;
        if (!outcome.ok) continue;
        // The press builds the sections whose polygons the solution draws.
        const pressed = run(taskWith(state, first, second), { type: 'add-construction-from-task' });
        const drawn = outcome.solution.cues.filter((cue): cue is Extract<Cue, { kind: 'polygon' }> => cue.kind === 'polygon');
        const expected = press.sections.map((section) => sectionId(section.ref));
        expect(pressed.scene.sections.map((section) => section.id).sort()).toEqual(
          expected.filter((_, index) => !press.sections[index].plan.existing).sort(),
        );
        const geometry = resolveSections(pressed.scene, resolveScene(pressed.scene), facesOf(pressed));
        for (const [index, section] of expected.entries()) {
          const found = geometry.find((candidate) => candidate.id === section)?.geometry;
          const polygon: V3[] = found?.kind === 'polygon' ? found.polygon : [];
          expect(polygon.length).toBe(drawn[index].points.length);
          for (const corner of polygon) expect(drawn[index].points.some((other) => vEq(corner, other))).toBe(true);
        }
      }
      expect(built).toBeGreaterThan(5);
      expect(refused).toBeGreaterThan(5);
    },
  );
});

/**
 * The points a teacher names on a figure: every vertex, the midpoint of every edge and the centre of
 * every face, the centre of a cube, and the point dividing every lateral edge of a pyramid 1 : 2 from
 * its apex. Added as points of the scene, so a construction stands on real ones.
 */
function withNamedPoints(templateId: string): AppState {
  const base = withEdgeMidpoints(templateId);
  const faces = facesOf(base);
  const extra: Action[] = [];
  for (const face of faces) {
    if (face.ids.length === 4) extra.push({ type: 'add-derived-point', def: { kind: 'midpoint', a: face.ids[0], b: face.ids[2] } });
  }
  if (templateId === 'cube') {
    const id = (name: string) => base.scene.points.find((point) => point.name === name)?.id ?? '';
    extra.push({ type: 'add-derived-point', def: { kind: 'midpoint', a: id('A'), b: id('C1') } });
  }
  if (templateId === 'pyramid') {
    const apex = base.scene.points.find((point) => point.name === 'S')?.id ?? '';
    for (const point of base.scene.points) {
      if (point.role === 'vertex' && point.id !== apex)
        extra.push({ type: 'add-derived-point', def: { kind: 'ratio', a: apex, b: point.id, m: '1', n: '2' } });
    }
  }
  return run(base, ...extra);
}

const plain = (text: string): string => text.replace(/\s+/g, '');

describe('“Construct a line through a point parallel to a line”: the solver, the panel and the reducer answer alike', () => {
  it.each(['cube', 'tetrahedron', 'pyramid', 'prism'])(
    '%s: refuses what the planner refuses; the segment is the chord, named as the press names it',
    (templateId) => {
      const state = withNamedPoints(templateId);
      const ids = state.scene.points.map((point) => point.id);
      const vertices = state.scene.points.filter((point) => point.role === 'vertex').map((point) => point.id);
      const lines: [string, string][] = [];
      for (let i = 0; i < vertices.length; i += 1) for (let j = i + 1; j < vertices.length; j += 1) lines.push([vertices[i], vertices[j]]);
      const configs = ids.flatMap((point) => lines.map((line): [string, [string, string]] => [point, line]));
      const resolved = resolveScene(state.scene);
      const faces = facesOf(state);
      const figure = computeFigure(state.scene, resolved);
      const points = toSolvePoints(figure);
      let built = 0;
      let refused = 0;
      let pressed = 0;
      for (const [point, line] of spread(configs, 300)) {
        const read = slotsToPoints({ point: [point], line }, points, resolved);
        const input = { slots: read.slots, faces: faces.map((face) => face.positions), allPoints: points, scene: state.scene };
        const outcome = solve('construct-parallel-line', input);
        const chord = planChord(state.scene, resolved, faces, point, line);
        expect(outcome.ok, `${point} ${line}`).toBe(chord.ok);
        const asked = planTaskConstruction(state.scene, resolved, faces, 'construct-parallel-line', { point: [point], line });
        if (!chord.ok) {
          refused += 1;
          if (!outcome.ok) expect(outcome.error).toBe(chord.reason);
          // The press refuses in the same words.
          expect(asked?.plan.ok === false && asked.plan.reason).toBe(chord.reason);
          continue;
        }
        built += 1;
        const construction = lineConstruction(input);
        if (typeof construction === 'string') throw new Error(construction);
        const [first, second] = construction.ends;
        const direction = vSub(read.slots.line[1].position, read.slots.line[0].position);
        // Exactly parallel, through the point, both ends on the surface of the figure.
        expect(vIsZero(vCross(vSub(second.position, first.position), direction)), `${point} ${line}: parallel`).toBe(true);
        expect(vIsZero(vCross(vSub(construction.point.position, first.position), direction)), `${point} ${line}: through the point`).toBe(
          true,
        );
        expect(locationOnSurface(faces, first.position)).not.toBeNull();
        expect(locationOnSurface(faces, second.position)).not.toBeNull();
        // The names in the answer are the names the press gives the same points, whenever the press builds.
        const press = planParallelLine(state.scene, resolved, faces, point, line);
        if (!press.ok) {
          expect(['Эта прямая уже проведена'].includes(press.reason) || press.reason.startsWith('Эта прямая — ребро'), press.reason).toBe(
            true,
          );
          continue;
        }
        pressed += 1;
        const [one, two] = [displayName(first.name), displayName(second.name)];
        const shown = (name: string) => plain(construction.answerText.split(':')[0]).includes(plain(name));
        expect(shown(`${one}${two}`) || shown(`${two}${one}`), `${point} ${line}: ${construction.answerText}`).toBe(true);
        const pressed2 = press.message.match(/отрезок (\S+)$/)?.[1] ?? '';
        expect([`${one}${two}`, `${two}${one}`], press.message).toContain(pressed2);
        const reducerState = run(taskWithLine(state, point, line), { type: 'add-construction-from-task' });
        expect(reducerState.scene.points.length, 'the reducer builds what the press planned').toBe(press.scene.points.length);
        expect(reducerState.scene.segments.length).toBe(press.scene.segments.length);
        expect(construction.scene.points.length).toBe(press.scene.points.length);
      }
      expect(built).toBeGreaterThan(15);
      expect(refused).toBeGreaterThan(5);
      expect(pressed).toBeGreaterThan(10);
    },
  );
});

const taskWithLine = (state: AppState, point: string, line: readonly string[]): AppState =>
  run(
    state,
    { type: 'set-task-kind', kind: 'construct-parallel-line' },
    { type: 'slot-add-point', key: 'point', id: point },
    ...line.map((id): Action => ({ type: 'slot-add-point', key: 'line', id })),
  );

describe('“Construct the projection of a point”: the solver, the panel and the reducer answer alike', () => {
  it.each(['cube', 'tetrahedron', 'pyramid', 'prism'])(
    "%s: the image lies in the plane on the line through the point, and the names are the press's",
    (templateId) => {
      const state = withNamedPoints(templateId);
      const ids = state.scene.points.map((point) => point.id);
      const vertices = state.scene.points.filter((point) => point.role === 'vertex').map((point) => point.id);
      const resolved = resolveScene(state.scene);
      const faces = facesOf(state);
      const figure = computeFigure(state.scene, resolved);
      const points = toSolvePoints(figure);
      const lines: [string, string][] = [];
      for (let i = 0; i < vertices.length; i += 1) for (let j = i + 1; j < vertices.length; j += 1) lines.push([vertices[i], vertices[j]]);
      const planes: string[][] = [];
      // The faces of the figure (three of their corners) and the planes of other point triples.
      for (const face of faces) planes.push(face.ids.slice(0, 3));
      for (let i = 0; i < vertices.length; i += 1)
        for (let j = i + 1; j < vertices.length; j += 1)
          for (let k = j + 1; k < vertices.length; k += 1) planes.push([vertices[i], vertices[j], vertices[k]]);
      const configs = spread(planes, 40).flatMap((plane) =>
        spread(lines, 12).flatMap((line) => spread(ids, 10).map((point): [string, [string, string], string[]] => [point, line, plane])),
      );
      let built = 0;
      let itself = 0;
      let refused = 0;
      for (const [point, direction, plane] of spread(configs, 300)) {
        const read = slotsToPoints({ point: [point], direction, plane }, points, resolved);
        const input = {
          slots: read.slots,
          planes: read.planes,
          faces: faces.map((face) => face.positions),
          allPoints: points,
          scene: state.scene,
        };
        const outcome = solve('construct-projection', input);
        const image = planImage(state.scene, point, direction, { refs: plane });
        expect(outcome.ok, `${point} ${direction} ${plane}`).toBe(image.ok);
        const asked = planTaskConstruction(state.scene, resolved, faces, 'construct-projection', { point: [point], direction, plane });
        if (!image.ok) {
          refused += 1;
          if (!outcome.ok) expect(outcome.error).toBe(image.reason);
          expect(asked?.plan.ok === false && asked.plan.reason).toBe(image.reason);
          continue;
        }
        const construction = projectionConstruction(input);
        if (typeof construction === 'string') throw new Error(construction);
        const normal = planeFromPoints(read.slots.plane[0].position, read.slots.plane[1].position, read.slots.plane[2].position)!.normal;
        const inPlane = radIsZero(vDot(normal, vSub(read.slots.point[0].position, read.slots.plane[0].position)));
        expect(construction.inPlane, 'itself iff the point is in the plane').toBe(inPlane);
        // The image lies in the plane, on the line through the point along the direction.
        expect(radIsZero(vDot(normal, vSub(construction.image.position, read.slots.plane[0].position)))).toBe(true);
        const along = vSub(read.slots.direction[1].position, read.slots.direction[0].position);
        expect(vIsZero(vCross(vSub(construction.image.position, read.slots.point[0].position), along))).toBe(true);
        if (inPlane) {
          itself += 1;
          expect(asked?.plan.ok).toBe(false);
          expect(construction.answerText).toContain('её проекция — она сама');
          continue;
        }
        built += 1;
        // The press names the image as the answer does.
        const press = planProjection(state.scene, resolved, faces, { kind: 'point', id: point }, direction, { kind: 'plane', refs: plane });
        expect(press.ok, `${point} ${direction} ${plane}`).toBe(true);
        if (!press.ok) continue;
        const shown = construction.image.name.replace(/\s/g, '');
        const pressName =
          press.select?.kind === 'point'
            ? press.scene.points.find((candidate) => candidate.id === (press.select as { id: string }).id)?.name
            : undefined;
        expect(pressName, `${point} ${direction} ${plane}`).toBe(shown);
      }
      expect(built).toBeGreaterThan(20);
      expect(refused + itself).toBeGreaterThan(3);
    },
  );

  it('the panel builds the image in one undoable step and refuses a second build', () => {
    const cube = run(createInitialState(), { type: 'set-template', id: 'cube' });
    const corner = (name: string) => cube.scene.points.find((point) => point.name === name)?.id ?? '';
    const state = run(cube, { type: 'add-derived-point', def: { kind: 'midpoint', a: corner('A'), b: corner('C1') } });
    const id = (name: string) => state.scene.points.find((point) => point.name === name)?.id ?? '';
    const centre = state.scene.points[state.scene.points.length - 1].id;
    const asked = run(
      state,
      { type: 'set-task-kind', kind: 'construct-projection' },
      { type: 'slot-add-point', key: 'point', id: centre },
      { type: 'slot-add-point', key: 'direction', id: id('A') },
      { type: 'slot-add-point', key: 'direction', id: id('B') },
      { type: 'slot-add-point', key: 'plane', id: id('B') },
      { type: 'slot-add-point', key: 'plane', id: id('C') },
      { type: 'slot-add-point', key: 'plane', id: id('C1') },
    );
    const before = asked.scene.points.length;
    const built = run(asked, { type: 'add-construction-from-task' });
    expect(built.scene.points.length).toBe(before + 1);
    const plan = planTaskConstruction(built.scene, resolveScene(built.scene), facesOf(built), built.taskKind, built.slots);
    expect(plan && taskConstructionHint(built.scene, plan)).toMatch(/^Уже на чертеже: /);
    expect(run(built, { type: 'add-construction-from-task' }).scene.points.length).toBe(before + 1);
    expect(run(built, { type: 'undo' }).scene.points.length).toBe(before);
  });
});
