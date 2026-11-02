/**
 * Where a step is looked at from, checked over the whole task library and every method a
 * task advertises — not on a picked example. Each view is compared with an oracle computed
 * here from the task's own data (the edge of a dihedral angle, the normal of a plane) and
 * with the step's own cues: the figure a true-shape view promises really lies across it.
 */
import { describe, expect, it } from 'vitest';
import { radIsZero, radSign } from '../math/rad';
import { type V3, v3int, vCross, vDot, vEq, vIsZero, vSub } from '../math/vec3';
import { LIBRARY } from '../tasks/library';
import { sweepSize } from '../test/deep.testSupport';
import { libraryInput, librarySolutions, sampledBook } from '../tasks/libraryCorpus.testSupport';
import { solve } from './solvers';
import { stepPlaneLabel } from './stepViews';
import type { Cue, Pt, StepView, TaskKind } from './types';
import { combos, planesOf, spread, world } from './worlds.testSupport';

const perpendicular = (u: V3, d: V3): boolean => radIsZero(vDot(u, d));
const parallel = (u: V3, d: V3): boolean => vIsZero(vCross(u, d));
const normalOf = (points: readonly Pt[]): V3 =>
  vCross(vSub(points[1].position, points[0].position), vSub(points[2].position, points[0].position));
const direction = (points: readonly Pt[]): V3 => vSub(points[1].position, points[0].position);

const CASES: ReturnType<typeof librarySolutions> = [];
// The default tier reads the first task of every (kind, body) cell of the book (`sampledBook`); `DEEP=1` reads all of it.
it.each(sampledBook().map((task) => task.id))('%s prepares every advertised view case', (id) => {
  const cases = librarySolutions(new Set([id]));
  expect(cases.length, id).toBeGreaterThan(0);
  CASES.push(...cases);
});

/**
 * A step that draws a planar figure — a lemma of the planar ratio engine, the textbook's
 * “auxiliary drawing” — is looked at across that figure's plane in any kind of task: every
 * point its cues name lies in the plane the view shows in true shape.
 */
function drawsItsPlane(step: { view?: StepView; cues: Cue[] }): boolean {
  const view = step.view;
  if (!view?.trueShape) return false;
  const points = step.cues.flatMap((cue): V3[] =>
    cue.kind === 'segment' ? [cue.from, cue.to] : cue.kind === 'polygon' ? [...cue.points] : cue.kind === 'point' ? [cue.at] : [],
  );
  return points.length >= 3 && points.every((p) => radIsZero(vDot(vSub(p, view.plane.through), view.direction)));
}

/** The direction the task itself says a view must run along, or across. */
function oracle(kind: TaskKind, slots: Record<string, Pt[]>, planes: Record<string, unknown> = {}): { along?: V3; inPlaneOf?: V3 } | null {
  // A plane given by parallelism is held whole; its exact normal is the direction to look along.
  const given = (planes.plane ?? null) as { plane: { normal: V3 } } | null;
  if ((kind === 'section' || kind === 'section-kind') && given && typeof given === 'object') return { along: given.plane.normal };
  switch (kind) {
    case 'dihedral-edge':
      return { along: direction(slots.edge) };
    case 'angle-planes':
      return { along: vCross(normalOf(slots.plane1), normalOf(slots.plane2)) };
    case 'angle-lines':
      return { along: vCross(direction(slots.l1), direction(slots.l2)) };
    case 'angle-line-plane':
      return { along: vCross(direction(slots.line), normalOf(slots.plane)) };
    case 'distance-point-plane':
      return { inPlaneOf: normalOf(slots.plane) };
    case 'distance-point-line':
      return { along: direction(slots.line) };
    case 'distance-skew-lines':
      return { along: direction(slots.l1) };
    case 'triangle-area':
      return { along: normalOf(slots.tri) };
    case 'section':
    case 'section-kind':
    case 'construct-section':
      return { along: normalOf(slots.plane) };
    default:
      return null;
  }
}

/** Every stroke the cues draw, as its two ends. */
function strokes(cues: readonly Cue[]): [V3, V3][] {
  return cues.flatMap((cue): [V3, V3][] =>
    (cue.kind === 'segment' || cue.kind === 'vector') && !vEq(cue.from, cue.to) ? [[cue.from, cue.to]] : [],
  );
}

/** The figures of a step that lie across `d`, each as the points that define its plane. */
/** Every polygon of the cues lies in the plane of the first one (a step with one polygon qualifies). */
function polygonsShareAPlane(cues: readonly Cue[]): boolean {
  const polygons = cues.flatMap((cue) => (cue.kind === 'polygon' && cue.points.length >= 3 ? [cue.points] : []));
  if (polygons.length === 0) return false;
  const [a, b, c] = polygons[0];
  const n = vCross(vSub(b, a), vSub(c, a));
  // An angle the step marks on another plane (the right angles of the faces whose diagonals are equal) is a figure of that
  // plane too: the step has no face-on look, as with a projection of the section.
  const angles = cues.every(
    (cue) => cue.kind !== 'angle' || (perpendicular(vSub(cue.toward1, cue.at), n) && perpendicular(vSub(cue.toward2, cue.at), n)),
  );
  return !vIsZero(n) && angles && polygons.every((points) => points.every((p) => perpendicular(vSub(p, a), n)));
}

function figuresAcross(cues: readonly Cue[], d: V3): V3[][] {
  const figures: V3[][] = [];
  for (const cue of cues) {
    if (cue.kind === 'angle' && perpendicular(vSub(cue.toward1, cue.at), d) && perpendicular(vSub(cue.toward2, cue.at), d))
      figures.push([cue.at, cue.toward1, cue.toward2]);
    if (cue.kind === 'polygon' && cue.points.length >= 3 && cue.points.every((p) => perpendicular(vSub(p, cue.points[0]), d)))
      figures.push([...cue.points]);
    if (cue.kind === 'circle' && parallel(cue.normal, d)) figures.push([cue.center]);
  }
  const across = strokes(cues).filter(([from, to]) => perpendicular(vSub(to, from), d));
  for (const [index, one] of across.entries()) {
    for (const other of across.slice(index + 1)) {
      const shared = one.some((p) => other.some((q) => vEq(p, q)));
      if (shared && !parallel(vSub(one[1], one[0]), vSub(other[1], other[0]))) figures.push([...one, ...other]);
    }
  }
  return figures;
}

/** The camera stands at −direction, on the side of the opening view (see `stepViews.ts`). */
function onCameraSide(view: StepView): boolean {
  for (const side of [v3int(19, -27, 17), v3int(0, 0, 1), v3int(0, -1, 0), v3int(1, 0, 0)]) {
    const sign = radSign(vDot(view.direction, side));
    if (sign !== 0) return sign < 0;
  }
  return true;
}

describe('the viewpoint of a solution step', () => {
  it('runs along what the task names, over every library task and method', () => {
    let viewed = 0;
    for (const { task, method, input, faces, solution } of CASES) {
      if (task.kind === 'segment-plane-ratio' || task.kind === 'segment-plane-length') {
        // The look of the coordinate steps runs along the plane (swept over every figure below); the trace steps
        // stand on the face they argue on, like a section's.
        const given = input.planes?.plane;
        const normal = typeof given === 'object' ? given.plane.normal : normalOf(input.slots.plane);
        for (const step of solution.steps) {
          if (step.view && method === 'coordinate')
            expect(normal && perpendicular(step.view.direction, normal), `${task.id} / ${step.id}: along the plane`).toBe(true);
        }
        continue;
      }
      const expected = oracle(task.kind, input.slots, input.planes);
      for (const [index, step] of solution.steps.entries()) {
        const where = `${task.id} / ${method} / ${step.id}`;
        const view = step.view;
        if (!view) continue;
        viewed += 1;
        if (expected === null && drawsItsPlane(step)) continue;
        if (expected === null && task.kind.startsWith('construct-')) {
          // The construction has no line of its own to look along; its trace steps stand on the face they argue on, and only they; the step that names a diagonal section stands on that section's plane.
          const onFace = faces.some((corners) =>
            parallel(view.direction, vCross(vSub(corners[1], corners[0]), vSub(corners[2], corners[0]))),
          );
          const onSection =
            (step.id === 'aux-plane' && step.title.startsWith('Диагональное сечение')) || step.id.startsWith('traces-section-');
          expect(method === 'traces' && (onFace || onSection), `${where}: a construction's step stands on a face of the figure`).toBe(true);
        } else if (expected === null && task.kind === 'segment-ratio' && method === 'synthetic') {
          // A ratio argued in one plane (a face, a diagonal section, a median plane) is drawn across that plane, in true shape (D-060).
          expect(view.trueShape && view.plane, `${where}: a planar step of a ratio stands on its plane`).toBeTruthy();
        } else expect(expected, `${where}: this kind of task has no viewpoint`).not.toBeNull();
        expect(vIsZero(view.direction), where).toBe(false);
        expect(view.along.trim().length, where).toBeGreaterThan(0);
        expect(onCameraSide(view), `${where}: looks from the side of the opening view`).toBe(true);
        if (expected?.inPlaneOf)
          expect(perpendicular(view.direction, expected.inPlaneOf), `${where}: the plane is seen edge-on`).toBe(true);
        // A look along a line aims the camera at a point of that very line or plane.
        const aim = view.aim;
        const slots = input.slots;
        const onLine = (p: V3, line: readonly Pt[]) => parallel(vSub(p, line[0].position), direction(line));
        const inPlane = (p: V3, plane: readonly Pt[]) => perpendicular(vSub(p, plane[0].position), normalOf(plane));
        switch (task.kind) {
          case 'dihedral-edge':
            expect(aim && onLine(aim, slots.edge), `${where}: aimed at the edge`).toBe(true);
            break;
          case 'angle-planes':
            expect(aim && inPlane(aim, slots.plane1) && inPlane(aim, slots.plane2), `${where}: aimed at the common line`).toBe(true);
            break;
          case 'angle-line-plane':
            expect(aim && inPlane(aim, slots.plane), `${where}: aimed in the plane`).toBe(true);
            break;
          case 'distance-point-plane':
            expect(aim && inPlane(aim, slots.plane), `${where}: aimed in the plane`).toBe(true);
            break;
          case 'distance-point-line':
            if (view.trueShape) {
              const requested = slots.point[0].position;
              const direct = strokes(step.cues).some(
                ([from, to]) => (vEq(from, requested) && onLine(to, slots.line)) || (vEq(to, requested) && onLine(from, slots.line)),
              );
              if (index === solution.steps.length - 1 || direct) {
                expect(
                  [slots.point[0], ...slots.line].every((point) => perpendicular(vSub(point.position, view.plane.through), view.direction)),
                  `${where}: the distance triangle contains the point and target line`,
                ).toBe(true);
              } else {
                // An auxiliary right-triangle lemma has its own exact plane before the requested distance is transferred.
                expect(
                  figuresAcross(step.cues, view.direction).some(
                    (points) =>
                      points.length >= 3 &&
                      points.slice(2).some((point) => !parallel(vSub(points[1], points[0]), vSub(point, points[0]))) &&
                      points.every((point) => perpendicular(vSub(point, view.plane.through), view.direction)),
                  ),
                  `${where}: the auxiliary figure lies in its own nondegenerate plane`,
                ).toBe(true);
              }
            } else expect(aim && onLine(aim, slots.line), `${where}: aimed at the line`).toBe(true);
            break;
          case 'distance-skew-lines':
            expect(aim && onLine(aim, slots.l1), `${where}: aimed at the first line`).toBe(true);
            break;
          default:
            expect(aim, `${where}: a plane faces the camera from anywhere`).toBeUndefined();
        }
        if (expected?.along) {
          const given = input.planes?.plane;
          const planeTask = ['triangle-area', 'section', 'section-kind', 'construct-section'].includes(task.kind);
          const targetOrigin =
            typeof given === 'object'
              ? given.plane.point
              : task.kind === 'triangle-area'
                ? slots.tri[0].position
                : ['section', 'section-kind', 'construct-section'].includes(task.kind)
                  ? slots.plane[0]?.position
                  : undefined;
          // Trace steps carry completed section sides as context beside their own face.
          // Only a declared angle or polygon promises a complete figure in true shape.
          const figures = step.cues.filter((cue) => cue.kind !== 'segment' && cue.kind !== 'vector');
          const showsTaskFigure =
            targetOrigin &&
            figuresAcross(figures, expected.along).some(
              (points) =>
                points.length >= 3 &&
                points.slice(2).some((point) => !parallel(vSub(points[1], points[0]), vSub(point, points[0]))) &&
                points.every((point) => perpendicular(vSub(point, targetOrigin), expected.along!)),
            );
          // A geometric auxiliary lemma can stand on its carrier face or its own plane.
          // A step drawing the actual task figure must still face that figure's plane.
          const face =
            !showsTaskFigure && (method === 'traces' || (method === 'synthetic' && planeTask)) && !parallel(view.direction, expected.along)
              ? faces.find((corners) => parallel(view.direction, vCross(vSub(corners[1], corners[0]), vSub(corners[2], corners[0]))))
              : undefined;
          const planar =
            !showsTaskFigure &&
            view.trueShape &&
            ((planeTask && (method === 'synthetic' || method === 'traces' || drawsItsPlane(step))) ||
              task.kind === 'distance-point-line') &&
            figuresAcross(step.cues, view.direction).some((points) =>
              points.every((point) => perpendicular(vSub(point, view.plane.through), view.direction)),
            );
          expect(parallel(view.direction, expected.along) || face !== undefined || planar, `${where}: along the task's own line`).toBe(
            true,
          );
        }
      }
    }
    expect(viewed).toBeGreaterThan(sweepSize(40, 150));
  });

  it('keeps its promise to the cues: a true-shape plane holds the step figure, a look shows the distance whole', () => {
    for (const { task, method, input, solution } of CASES) {
      for (const [index, step] of solution.steps.entries()) {
        const view = step.view;
        if (!view) continue;
        const where = `${task.id} / ${method} / ${step.id}`;
        const d = view.direction;
        if (view.trueShape) {
          expect(view.plane.name.trim().length, where).toBeGreaterThan(0);
          const figures = figuresAcross(step.cues, d);
          // The plane of the flat drawing passes through a figure the step draws.
          expect(
            figures.some((points) => points.every((p) => perpendicular(vSub(p, view.plane.through), d))),
            `${where}: the plane holds a figure of the step`,
          ).toBe(true);
          // Nothing the step calls a figure is drawn distorted on it.
          for (const cue of step.cues) {
            if (cue.kind === 'angle')
              expect(
                perpendicular(vSub(cue.toward1, cue.at), d) && perpendicular(vSub(cue.toward2, cue.at), d),
                `${where}: angle in true size`,
              ).toBe(true);
            if (cue.kind === 'polygon')
              expect(
                cue.points.every((p) => perpendicular(vSub(p, cue.points[0]), d)),
                `${where}: polygon in true shape`,
              ).toBe(true);
          }
        } else {
          const finitePerpendicular = strokes(step.cues).some(([from, to]) => perpendicular(vSub(to, from), d));
          if (!finitePerpendicular && task.kind === 'distance-point-plane' && index === solution.steps.length - 1) {
            const plane = input.slots.plane,
              normal = normalOf(plane),
              aim = view.aim;
            // A final distance transfer names the actual carrier and its exact foot without fabricating a new segment.
            expect(
              step.cues.some(
                (cue) =>
                  (cue.kind === 'plane' &&
                    parallel(cue.plane.normal, normal) &&
                    perpendicular(vSub(cue.plane.point, plane[0].position), normal)) ||
                  (cue.kind === 'polygon' && plane.every((point) => cue.points.some((at) => vEq(at, point.position)))),
              ),
              `${where}: the transferred distance retains its requested plane`,
            ).toBe(true);
            expect(aim, `${where}: the transfer has an exact foot`).toBeDefined();
            expect(perpendicular(vSub(aim!, plane[0].position), normal), where).toBe(true);
            expect(parallel(vSub(input.slots.point[0].position, aim!), normal), where).toBe(true);
            expect(perpendicular(d, normal), `${where}: the requested plane is edge-on`).toBe(true);
          } else expect(finitePerpendicular, `${where}: something at its true length`).toBe(true);
        }
      }
    }
  });

  it('is given to every step that draws the angle, the figure or the distance of its task', () => {
    for (const { task, method, input, solution } of CASES) {
      const expected = oracle(task.kind, input.slots, input.planes);
      if (!expected) continue;
      for (const [index, step] of solution.steps.entries()) {
        const where = `${task.id} / ${method} / ${step.id}`;
        const axis = expected.along;
        if (['dihedral-edge', 'angle-planes', 'angle-lines', 'angle-line-plane'].includes(task.kind) && axis && !vIsZero(axis)) {
          const angles = step.cues.filter((cue) => cue.kind === 'angle');
          const acrossAll =
            angles.length > 0 &&
            figuresAcross(angles, axis).length === angles.length &&
            step.cues.every((cue) => cue.kind !== 'polygon' || cue.points.every((p) => perpendicular(vSub(p, cue.points[0]), axis)));
          if (acrossAll) expect(step.view?.trueShape, `${where}: draws the angle across its axis`).toBe(true);
        }
        if (task.kind.startsWith('distance-') && index === solution.steps.length - 1) {
          expect(step.view, `${where}: the concluding step is read along its subject`).toBeDefined();
        }
        if (
          (task.kind === 'triangle-area' || task.kind === 'section' || task.kind === 'section-kind' || task.kind === 'construct-section') &&
          index === solution.steps.length - 1 &&
          polygonsShareAPlane(step.cues)
        ) {
          // A concluding step that also draws a projection of the figure onto another plane has no face-on look:
          // the projection would be distorted on it.
          expect(step.view?.trueShape, `${where}: the area is read face on`).toBe(true);
        }
      }
    }
  });

  it('looks from one place whatever order the task names its points in', () => {
    const permutations = <T>(xs: readonly T[]): T[][] =>
      xs.length === 0 ? [[]] : xs.flatMap((x, i) => permutations(xs.filter((_, j) => j !== i)).map((rest) => [x, ...rest]));
    let compared = 0;
    for (const task of LIBRARY.filter((candidate) =>
      ['dihedral-edge', 'angle-planes', 'angle-lines', 'angle-line-plane', 'distance-skew-lines'].includes(candidate.kind),
    )) {
      const { input } = libraryInput(task);
      const baseline = solve(task.kind, { ...input, method: 'coordinate' });
      if (!baseline.ok) throw new Error(baseline.error);
      const reference = baseline.solution.steps.find((step) => step.view)?.view;
      if (!reference) continue;
      let variants: Record<string, Pt[]>[] = [{}];
      for (const [key, points] of Object.entries(input.slots)) {
        // A dihedral angle is oriented by its faces, so only the edge and the planes may be reordered.
        const orders = task.kind === 'dihedral-edge' && key !== 'edge' ? [points] : permutations(points);
        variants = variants.flatMap((partial) => orders.map((order) => ({ ...partial, [key]: order })));
      }
      for (const slots of variants) {
        const outcome = solve(task.kind, { ...input, slots, method: 'coordinate' });
        if (!outcome.ok) throw new Error(outcome.error);
        for (const step of outcome.solution.steps) {
          if (!step.view) continue;
          expect(parallel(step.view.direction, reference.direction), task.id).toBe(true);
          expect(radSign(vDot(step.view.direction, reference.direction)), `${task.id}: the same side`).toBe(1);
          compared += 1;
        }
      }
    }
    expect(compared).toBeGreaterThan(sweepSize(25, 100));
  });

  it('leaves equations, volumes and surface areas without a viewpoint, but for a planar figure a step draws', () => {
    const unviewed: readonly TaskKind[] = [
      'segment-length',
      'segment-ratio',
      'lines-position',
      'prove-lines-parallel',
      'prove-line-plane-parallel',
      'prove-planes-parallel',
      'prove-lines-skew',
      'prove-segments-concurrent',
      'plane-equation',
      'tetrahedron-volume',
      'solid-volume',
      'solid-surface-area',
      'polyhedron-kind',
    ];
    for (const { task, solution } of CASES) {
      if (!unviewed.includes(task.kind)) continue;
      expect(
        solution.steps.filter((step) => step.view && !drawsItsPlane(step)).map((step) => step.id),
        task.id,
      ).toEqual([]);
    }
  });

  /**
   * The base list of the flat drawing names a step's plane «шаг N · …». The list is at most
   * 200 px wide at 13 px, room for about 22 characters of such a name beside its arrow, and
   * narrower beside an open drawer, where it gives way first — so the entry is kept to a
   * name, never a phrase that the list would cut at its end.
   */
  it('names every step plane by one short rule, and the list entry fits', () => {
    const BUDGET = 22;
    let named = 0;
    for (const { task, method, solution } of CASES) {
      for (const [index, step] of solution.steps.entries()) {
        if (!step.view?.trueShape) continue;
        const where = `${task.id} / ${method} / ${step.id}`;
        const { short } = step.view.plane;
        // The letters of named points, an angle in school notation, or a plane given by parallelism.
        expect(short, where).toMatch(/^(?:[A-Z][₀-₉]*)+$|^∠|^\(.+\)$/u);
        if (short.startsWith('∠')) {
          expect(['dihedral-edge', 'angle-planes', 'angle-lines', 'angle-line-plane'], where).toContain(task.kind);
        }
        const label = stepPlaneLabel(index + 1, step.view.plane);
        expect(label, where).toBe(`шаг ${index + 1} · ${short}`);
        expect([...label].length, `${where}: «${label}»`).toBeLessThanOrEqual(BUDGET);
        named += 1;
      }
    }
    expect(named).toBeGreaterThan(sweepSize(25, 100));
  });
});

describe('the viewpoint of a plane-and-segment solution', () => {
  // The default tier takes 20 planes and 6 segments per figure; `DEEP=1` takes 60 and 12.
  const FIGURES = [
    world('cube', { a: '6' }, [
      { name: 'M', a: 'A', b: 'B' },
      { name: 'T', a: 'A', b: 'C1', m: '1', n: '2' },
    ]),
    world('pyramid', { n: '4', a: '6', h: '4', origin: 'center' }, [{ name: 'M', a: 'S', b: 'C' }]),
    world('tetrahedron', { a: '6' }, [{ name: 'M', a: 'A', b: 'B' }]),
  ];

  it('looks along the plane and across the segment, aimed at where they meet, on the steps that draw the segment', () => {
    let viewed = 0;
    for (const w of FIGURES) {
      for (const { label, given } of spread(planesOf(w), sweepSize(20, 60))) {
        for (const [from, to] of spread(combos(w.points, 2), sweepSize(6, 12))) {
          for (const kind of ['segment-plane-ratio', 'segment-plane-length'] as const) {
            const outcome = solve(kind, { ...w.input, slots: { plane: given.through, from: [from], to: [to] }, planes: { plane: given } });
            if (!outcome.ok) continue;
            const where = `${label} ${from.name}${to.name} ${kind}`;
            const n = given.plane.normal;
            const u = vSub(to.position, from.position);
            for (const step of outcome.solution.steps) {
              const draws = strokes(step.cues).some(([p, q]) => parallel(vSub(p, from.position), u) && parallel(vSub(q, from.position), u));
              expect(step.view !== undefined, `${where} / ${step.id}: a view exactly where the segment is drawn`).toBe(draws);
              const view = step.view;
              if (!view) continue;
              viewed += 1;
              expect(view.trueShape, where).toBe(false);
              // The plane is edge-on: the look lies in it, and the segment is across the look.
              expect(perpendicular(view.direction, n), `${where}: the plane is seen edge-on`).toBe(true);
              expect(vIsZero(view.direction), where).toBe(false);
              // The segment is at its true length unless it is itself perpendicular to the plane.
              if (!parallel(u, n)) expect(perpendicular(view.direction, u), `${where}: the segment is at its true length`).toBe(true);
              expect(onCameraSide(view), where).toBe(true);
              // Aimed at the point the line meets the plane: on both.
              expect(
                view.aim && perpendicular(vSub(view.aim, given.plane.point), n) && parallel(vSub(view.aim, from.position), u),
                `${where}: aimed at the meeting`,
              ).toBe(true);
            }
          }
        }
      }
    }
    expect(viewed).toBeGreaterThan(sweepSize(60, 500));
  });
});
